import { payStatuses } from './paymentWatch.service';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { nextStart, schoolNow } from '../lib/schoolTime';
import { ForbiddenError, NotFoundError } from '../core/AppError';
import { avatarUrl } from '../utils/dto';
import { BUCKETS, downloadDisposition, presignGet } from '../lib/storage';
import { getStreak } from './activity.service';
import { getMyAchievements } from './achievement.service';
import { resetPassword } from './user.service';

const weekdayOf = (d: Date) => (d.getUTCDay() + 6) % 7;

/** Next calendar date (UTC midnight) a booking occurs on, or null if it is a past trial. */
function nextOccurrence(b: { kind: string; weekday: number | null; date: Date | null; skipDates?: Date[] }): Date | null {
  // Calendar date only: a class later today still counts as today.
  return nextStart({ ...b, startMin: 0, durationMin: 0 }, { ...schoolNow(), minutes: -1 });
}

// ── Clients list (manager/admin) ──
export async function listClients(search?: string) {
  const where: Prisma.UserWhereInput = { role: 'STUDENT' };
  const q = search?.trim();
  if (q) {
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { surname: { contains: q, mode: 'insensitive' } },
      { login: { contains: q, mode: 'insensitive' } },
      { phone: { contains: q } },
      { email: { contains: q, mode: 'insensitive' } },
    ];
  }
  const students = await prisma.user.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 200, // bounded list; narrow with ?search=
    select: {
      id: true,
      name: true,
      surname: true,
      login: true,
      phone: true,
      email: true,
      level: true,
      coins: true,
      balance: true,
      createdAt: true,
      _count: { select: { enrollments: true } },
      childLinks: {
        select: { parent: { select: { id: true, name: true, surname: true, phone: true } } },
      },
    },
  });
  const pay = await payStatuses(students.map((s) => s.id));
  return students.map((s) => ({
    id: s.id,
    // UNPAID → red «Занимается без оплаты», LOW → «Пакет заканчивается».
    pay: pay.get(s.id) ?? null,
    name: s.name,
    surname: s.surname,
    login: s.login,
    phone: s.phone,
    email: s.email,
    level: s.level,
    coins: s.coins,
    balance: s.balance,
    courseCount: s._count.enrollments,
    parents: s.childLinks.map((l) => ({
      id: l.parent.id,
      name: l.parent.name,
      surname: l.parent.surname,
      phone: l.parent.phone,
    })),
    createdAt: s.createdAt,
  }));
}

/** Unlock a trial enrollment → full access (manager/admin, or auto after a purchase). */
export async function unlockEnrollment(enrollmentId: string) {
  const e = await prisma.enrollment.findUnique({
    where: { id: enrollmentId },
    select: { id: true, access: true, studentId: true },
  });
  if (!e) throw new NotFoundError('Запись на курс не найдена');
  if (e.access === 'FULL') return { ok: true, alreadyFull: true };
  await prisma.enrollment.update({ where: { id: enrollmentId }, data: { access: 'FULL', unlockedAt: new Date() } });
  // Unlocking alone does not make the lead «Купили» — only a payment or a package does
  // (billing.service → markLeadPaid). Without one the student shows up as «занимается без оплаты».
  return { ok: true, alreadyFull: false };
}

// ── Client 360 (manager/admin) ──
export async function getClient360(studentId: string) {
  const student = await prisma.user.findUnique({
    where: { id: studentId },
    include: {
      childLinks: {
        select: {
          parent: { select: { id: true, name: true, surname: true, phone: true, email: true } },
        },
      },
    },
  });
  if (!student || student.role !== 'STUDENT') throw new NotFoundError('Клиент не найден');

  const [enrollments, completed, bookingsRaw, projectsRaw, achData, lead, streak, avatar] =
    await Promise.all([
      prisma.enrollment.findMany({
        where: { studentId },
        orderBy: { createdAt: 'desc' },
        include: {
          teacher: { select: { id: true, name: true, surname: true } },
          course: {
            select: {
              id: true,
              slug: true,
              title: true,
              icon: true,
              colorFrom: true,
              colorTo: true,
              planetType: true,
              modules: { select: { lessons: { select: { id: true } } } },
            },
          },
        },
      }),
      prisma.lessonProgress.findMany({ where: { studentId }, select: { lessonId: true } }),
      prisma.classBooking.findMany({
        where: { studentId },
        include: {
          course: { select: { id: true, slug: true, title: true } },
          teacher: { select: { id: true, name: true, surname: true } },
        },
      }),
      prisma.project.findMany({ where: { studentId }, orderBy: { createdAt: 'desc' } }),
      getMyAchievements(studentId),
      prisma.lead.findFirst({
        where: { studentId },
        orderBy: { createdAt: 'desc' },
        include: { owner: { select: { id: true, name: true, surname: true } } },
      }),
      getStreak(studentId),
      avatarUrl(student.avatarKey),
    ]);

  const doneSet = new Set(completed.map((p) => p.lessonId));

  const enrollmentDtos = enrollments.map((e) => {
    const lessons = e.course.modules.flatMap((m) => m.lessons);
    const total = lessons.length;
    const done = lessons.filter((l) => doneSet.has(l.id)).length;
    return {
      enrollmentId: e.id,
      courseId: e.course.id,
      slug: e.course.slug,
      title: e.course.title,
      icon: e.course.icon,
      colorFrom: e.course.colorFrom,
      colorTo: e.course.colorTo,
      planetType: e.course.planetType,
      teacher: e.teacher ? `${e.teacher.name} ${e.teacher.surname}`.trim() : null,
      access: e.access,
      startDate: e.startDate,
      totalLessons: total,
      completedLessons: done,
      progress: total ? Math.round((done / total) * 100) : 0,
    };
  });

  const upcomingLessons = bookingsRaw
    .map((b) => ({ b, next: nextOccurrence(b) }))
    .filter((x): x is { b: (typeof bookingsRaw)[number]; next: Date } => x.next != null)
    .sort((a, c) => a.next.getTime() - c.next.getTime() || a.b.startMin - c.b.startMin)
    .slice(0, 6)
    .map(({ b, next }) => ({
      id: b.id,
      kind: b.kind,
      courseId: b.course.id,
      courseSlug: b.course.slug,
      courseTitle: b.course.title,
      teacher: `${b.teacher.name} ${b.teacher.surname}`.trim(),
      teacherId: b.teacher.id,
      date: next.toISOString().slice(0, 10),
      weekday: b.weekday,
      startMin: b.startMin,
      durationMin: b.durationMin,
    }));

  const projects = await Promise.all(
    projectsRaw.map(async (p) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      linkUrl: p.linkUrl,
      fileName: p.fileName,
      fileUrl: p.fileKey
        ? await presignGet(BUCKETS.projects, p.fileKey, 3600, downloadDisposition(p.fileName ?? 'project')).catch(
            () => null,
          )
        : null,
      createdAt: p.createdAt,
    })),
  );

  const earnedAchievements = achData.achievements
    .filter((a) => a.earned)
    .map((a) => ({ id: a.id, name: a.name, icon: a.icon, earnedAt: a.earnedAt }));

  return {
    student: {
      id: student.id,
      login: student.login,
      name: student.name,
      surname: student.surname,
      email: student.email,
      phone: student.phone,
      birthDate: student.birthDate,
      level: student.level,
      coins: student.coins,
      balance: student.balance,
      avatar,
      createdAt: student.createdAt,
    },
    parents: student.childLinks.map((l) => l.parent),
    enrollments: enrollmentDtos,
    upcomingLessons,
    achievements: { earned: achData.earned, total: achData.total, items: earnedAchievements },
    projects,
    pay: (await payStatuses([studentId])).get(studentId) ?? null,
    lead: lead
      ? {
          id: lead.id,
          source: lead.source,
          status: lead.status,
          createdAt: lead.createdAt,
          owner: lead.owner ? `${lead.owner.name} ${lead.owner.surname}`.trim() : null,
        }
      : null,
    stats: {
      coursesActive: enrollmentDtos.length,
      lessonsCompleted: doneSet.size,
      streak,
      projectsCount: projectsRaw.length,
      achievementsCount: achData.earned,
    },
  };
}

/**
 * Kids forget passwords; the manager is who the family calls. A manager may reset a student's
 * or parent's password (never staff — that stays with the admin). The new password is shown
 * once; every existing session of that user is logged out (tokenVersion bump).
 */
export async function resetClientPassword(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, login: true } });
  if (!user) throw new NotFoundError('Пользователь не найден');
  if (user.role !== 'STUDENT' && user.role !== 'PARENT') {
    throw new ForbiddenError('Сбросить можно только пароль ученика или родителя');
  }
  const { newPassword } = await resetPassword(userId);
  return { login: user.login, newPassword };
}
