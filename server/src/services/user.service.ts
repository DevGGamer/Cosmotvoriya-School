import type { Prisma, Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { NotFoundError, ValidationError } from '../core/AppError';
import { PERSONAL_PASSWORD_MESSAGE, weakPasswordReason } from '../utils/passwordPolicy';
import { BUCKETS, removeObject } from '../lib/storage';
import { generateRandomPassword, hashPassword } from '../utils/password';
import type { CreateUserInput, UpdateUserInput } from '../schemas/user.schema';


const emptyToNull = (v: string | null | undefined): string | null => (v ? v : null);
const toDate = (v: string | null | undefined): Date | null => (v ? new Date(v) : null);

// Relations needed to build role-specific DTOs.
const userInclude = {
  enrollments: true, // as student: their enrolled courses
  childLinks: true, // as student: ParentStudent rows where this user is the student
  parentLinks: true, // as parent: ParentStudent rows where this user is the parent
  teacherAssignments: true, // as teacher: course assignments
} satisfies Prisma.UserInclude;

type UserWithRelations = Prisma.UserGetPayload<{ include: typeof userInclude }>;

function baseDTO(u: UserWithRelations) {
  return {
    id: u.id,
    login: u.login,
    name: u.name,
    surname: u.surname,
    email: u.email,
    phone: u.phone,
    birthDate: u.birthDate,
    role: u.role.toLowerCase(),
    level: u.level,
    coins: u.coins,
    balance: u.balance,
    createdAt: u.createdAt,
  };
}

/** Role-specific DTO matching the admin panel's expected shapes. */
function buildUserDTO(u: UserWithRelations) {
  const base = baseDTO(u);
  switch (u.role) {
    case 'STUDENT':
      return {
        ...base,
        parent_id: u.childLinks[0]?.parentId ?? null,
        courses: u.enrollments.map((e) => ({
          course_id: e.courseId,
          teacher_id: e.teacherId,
          start_date: e.startDate,
        })),
      };
    case 'PARENT':
      return { ...base, children: u.parentLinks.map((l) => l.studentId) };
    case 'TEACHER':
      return { ...base, courses: u.teacherAssignments.map((a) => a.courseId) };
    default:
      return base;
  }
}

async function getUserRaw(id: string): Promise<UserWithRelations> {
  const user = await prisma.user.findUnique({ where: { id }, include: userInclude });
  if (!user) throw new NotFoundError('Пользователь не найден');
  return user;
}

/**
 * Recreate the relations relevant to a user's (possibly new) role.
 * Stale relations from a previous role are cleared so role changes stay clean.
 */
async function syncRelations(userId: string, role: Role, input: CreateUserInput | UpdateUserInput) {
  // Clear relations that don't belong to the current role.
  if (role !== 'STUDENT') {
    await prisma.enrollment.deleteMany({ where: { studentId: userId } });
    await prisma.parentStudent.deleteMany({ where: { studentId: userId } });
  }
  if (role !== 'PARENT') {
    await prisma.parentStudent.deleteMany({ where: { parentId: userId } });
  }
  if (role !== 'TEACHER') {
    await prisma.teacherAssignment.deleteMany({ where: { teacherId: userId } });
  }

  if (role === 'STUDENT') {
    if (input.parent_id !== undefined) {
      await prisma.parentStudent.deleteMany({ where: { studentId: userId } });
      if (input.parent_id) {
        await prisma.parentStudent.create({
          data: { parentId: input.parent_id, studentId: userId },
        });
      }
    }
    if (input.courses !== undefined) {
      const rows = (input.courses as Array<Record<string, string>>)
        .filter((c) => c && c.course_id)
        .map((c) => ({
          studentId: userId,
          courseId: c.course_id,
          teacherId: c.teacher_id || null,
          startDate: c.start_date ? new Date(c.start_date) : new Date(),
        }));
      await prisma.enrollment.deleteMany({ where: { studentId: userId } });
      if (rows.length) await prisma.enrollment.createMany({ data: rows, skipDuplicates: true });
    }
  } else if (role === 'PARENT') {
    if (input.children !== undefined) {
      await prisma.parentStudent.deleteMany({ where: { parentId: userId } });
      const rows = input.children.map((studentId) => ({ parentId: userId, studentId }));
      if (rows.length) await prisma.parentStudent.createMany({ data: rows, skipDuplicates: true });
    }
  } else if (role === 'TEACHER') {
    if (input.courses !== undefined) {
      const rows = (input.courses as string[])
        .filter((c) => typeof c === 'string')
        .map((courseId) => ({ teacherId: userId, courseId }));
      await prisma.teacherAssignment.deleteMany({ where: { teacherId: userId } });
      if (rows.length)
        await prisma.teacherAssignment.createMany({ data: rows, skipDuplicates: true });
    }
  }
}

export async function listUsers() {
  const users = await prisma.user.findMany({
    orderBy: { createdAt: 'desc' },
    include: userInclude,
  });
  return users.map(buildUserDTO);
}

export async function getUser(id: string) {
  return buildUserDTO(await getUserRaw(id));
}

export async function listTeachers() {
  const teachers = await prisma.user.findMany({
    where: { role: 'TEACHER' },
    orderBy: { surname: 'asc' },
    include: userInclude,
  });
  return teachers.map(buildUserDTO);
}

/** A password the admin typed must not be built from the account's own login or name. */
function assertNotPersonal(password: string | undefined, personal: (string | null | undefined)[]) {
  if (password && weakPasswordReason(password, personal) === PERSONAL_PASSWORD_MESSAGE) {
    throw new ValidationError(PERSONAL_PASSWORD_MESSAGE);
  }
}

export async function createUser(input: CreateUserInput) {
  assertNotPersonal(input.password, [input.login, input.name, input.surname, input.email]);
  const generated = input.password ? null : generateRandomPassword();
  const passwordHash = await hashPassword(input.password || generated!);

  const user = await prisma.user.create({
    data: {
      login: input.login,
      passwordHash,
      name: input.name,
      surname: input.surname,
      email: emptyToNull(input.email),
      phone: emptyToNull(input.phone),
      birthDate: toDate(input.birthDate),
      role: input.role,
    },
  });

  await syncRelations(user.id, input.role, input);
  return { user: await getUser(user.id), generatedPassword: generated ?? undefined };
}

export async function updateUser(id: string, input: UpdateUserInput) {
  const existing = await prisma.user.findUnique({
    where: { id },
    select: { role: true, login: true, name: true, surname: true, email: true },
  });
  if (!existing) throw new NotFoundError('Пользователь не найден');
  assertNotPersonal(input.password, [
    input.login ?? existing.login,
    input.name ?? existing.name,
    input.surname ?? existing.surname,
    input.email || existing.email,
  ]);

  const data: Prisma.UserUpdateInput = {};
  if (input.login !== undefined) data.login = input.login;
  if (input.name !== undefined) data.name = input.name;
  if (input.surname !== undefined) data.surname = input.surname;
  if (input.role !== undefined) data.role = input.role;
  if (input.email !== undefined) data.email = emptyToNull(input.email);
  if (input.phone !== undefined) data.phone = emptyToNull(input.phone);
  if (input.birthDate !== undefined) data.birthDate = toDate(input.birthDate);
  if (input.password) {
    data.passwordHash = await hashPassword(input.password);
    // A new password set by the admin logs out every session, same as a reset.
    data.tokenVersion = { increment: 1 };
  }

  await prisma.user.update({ where: { id }, data });

  const role = (input.role ?? existing.role) as Role;
  await syncRelations(id, role, input);
  return getUser(id);
}

export async function removeUser(id: string) {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new NotFoundError('Пользователь не найден');
  if (user.avatarKey) {
    try {
      await removeObject(BUCKETS.users, user.avatarKey);
    } catch {
      // non-fatal: orphaned avatar is acceptable
    }
  }
  await prisma.user.delete({ where: { id } });
}

/**
 * Generate a new password, store its hash, return plaintext to the admin.
 * Every session is logged out (tokenVersion) and, unless the reset itself came from the bot,
 * the user's Telegram link is removed too: a chat linked by someone who once had the account
 * must not be able to keep requesting new passwords.
 */
export async function resetPassword(id: string, opts: { keepTelegram?: boolean } = {}) {
  const newPassword = generateRandomPassword();
  const passwordHash = await hashPassword(newPassword);
  await prisma.$transaction([
    prisma.user.update({ where: { id }, data: { passwordHash, tokenVersion: { increment: 1 } } }),
    ...(opts.keepTelegram ? [] : [prisma.telegramLink.deleteMany({ where: { userId: id } })]),
  ]);
  // Provide both casings for frontend compatibility.
  return { newPassword, new_password: newPassword };
}
