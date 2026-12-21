import bcrypt from 'bcryptjs';
import { QUEUED_TX, prisma } from '../lib/prisma';
import { BadRequestError, ConflictError, NotFoundError } from '../core/AppError';
import { lockTeacherSchedule, validateBookingSlots } from './schedule.service';
import { logger } from '../lib/logger';
import { generateRandomPassword } from '../utils/password';
import { slugify, randomSuffix } from '../utils/slug';
import { notifyNewLead } from './message.service';
import { notifyMany } from './notification.service';
import { notifyTeacherBooking } from './teacherNotify.service';
import { sendAccessToParent } from './access.service';
import { schoolInstant, schoolNow } from '../lib/schoolTime';

/** Task every new lead gets: the speed of the first call decides the conversion. */
export const TASK_FIRST_CALL = 'Позвонить по новой заявке';

/**
 * When the first call is due: 15 minutes from now in working hours (09:00–21:00 Moscow),
 * otherwise 09:15 of the next working morning — a lead at 2 a.m. is not «late» at 2:15.
 */
export function firstCallDue(at: Date = new Date()): Date {
  const now = schoolNow(at);
  if (now.minutes >= 9 * 60 && now.minutes < 21 * 60 - 15) return new Date(at.getTime() + 15 * 60_000);
  const day = new Date(now.day);
  if (now.minutes >= 9 * 60) day.setUTCDate(day.getUTCDate() + 1);
  return schoolInstant(day, 9 * 60 + 15);
}

/** The lead left «Новые» (called, converted…): its first-call task is done. */
const closeFirstCall = (leadId: string) =>
  prisma.leadTask.updateMany({ where: { leadId, title: TASK_FIRST_CALL, done: false }, data: { done: true } });
import type {
  LeadSubmitInput,
  LeadUpdateInput,
  LeadNoteInput,
  LeadTaskCreateInput,
  LeadConvertInput,
} from '../schemas/lead.schema';

/** Public submission. Honeypot-filled requests are silently accepted (not stored). */
export async function submitLead(input: LeadSubmitInput) {
  if (input.website && input.website.trim() !== '') {
    logger.warn('Lead honeypot triggered — ignoring');
    return { ok: true };
  }
  const lead = await prisma.lead.create({
    data: {
      name: input.name,
      phone: input.phone || null,
      email: input.email || null,
      childName: input.childName || null,
      childAge: input.childAge ?? null,
      message: input.message || null,
      courseSlug: input.courseSlug || null,
      source: input.source || 'Сайт',
      consentAt: new Date(), // proof of the 152-ФЗ consent checkbox
      tasks: { create: { title: TASK_FIRST_CALL, dueAt: firstCallDue() } },
    },
  });
  // Best-effort manager notification — never block or fail the submission.
  notifyNewLead(lead).catch((err) => logger.error({ err }, 'notifyNewLead failed'));
  prisma.user
    .findMany({ where: { role: { in: ['MANAGER', 'ADMIN'] } }, select: { id: true } })
    .then((staff) =>
      notifyMany(
        staff.map((s) => s.id),
        { type: 'lead_new', title: 'Новая заявка', body: `${lead.name}${lead.phone ? ' · ' + lead.phone : ''}`, link: '/dashboard/leads' },
      ),
    )
    .catch((err) => logger.error({ err }, 'lead notify failed'));
  return { ok: true };
}

const ownerSelect = { select: { id: true, name: true, surname: true } };

/** Pipeline list — leads with owner + counts + the next pending task. */
/** Stages where a lead waits for the manager's next move; a lead here with no open task can stall. */
const MOVING_STAGES = new Set(['NEW', 'CONTACTED', 'TRIAL_DONE', 'TRIAL_MISSED']);
export const STUCK_DAYS = 3;

/**
 * Days a lead has sat without a move: no open task and nothing happened (stage change, note,
 * task) for STUCK_DAYS or more. null — the lead is fine.
 */
export function stuckDays(
  l: { status: string; updatedAt: Date; lastNoteAt?: Date | null; lastTaskAt?: Date | null; hasOpenTask: boolean },
  now = new Date(),
): number | null {
  if (!MOVING_STAGES.has(l.status) || l.hasOpenTask) return null;
  const last = Math.max(l.updatedAt.getTime(), l.lastNoteAt?.getTime() ?? 0, l.lastTaskAt?.getTime() ?? 0);
  const days = Math.floor((now.getTime() - last) / 86_400_000);
  return days >= STUCK_DAYS ? days : null;
}

export async function listLeads() {
  const leads = await prisma.lead.findMany({
    orderBy: { createdAt: 'desc' },
    take: 500, // bound the board; older leads via search/filter (future server-side)
    include: {
      owner: ownerSelect,
      tasks: { where: { done: false }, orderBy: { dueAt: 'asc' }, take: 1 },
      notes: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } },
      _count: { select: { notes: true, tasks: true } },
    },
  });
  const lastTasks = await prisma.leadTask.groupBy({
    by: ['leadId'],
    where: { leadId: { in: leads.map((l) => l.id) } },
    _max: { createdAt: true },
  });
  const lastTaskAt = new Map(lastTasks.map((t) => [t.leadId, t._max.createdAt]));
  return leads.map((l) => ({
    ...l,
    nextTask: l.tasks[0] ?? null,
    noteCount: l._count.notes,
    stuckDays: stuckDays({
      status: l.status,
      updatedAt: l.updatedAt,
      lastNoteAt: l.notes[0]?.createdAt,
      lastTaskAt: lastTaskAt.get(l.id),
      hasOpenTask: l.tasks.length > 0,
    }),
    tasks: undefined,
    notes: undefined,
    _count: undefined,
  }));
}

export async function getLead(id: string) {
  const lead = await prisma.lead.findUnique({
    where: { id },
    include: {
      owner: ownerSelect,
      notes: { orderBy: { createdAt: 'desc' } },
      tasks: { orderBy: [{ done: 'asc' }, { dueAt: 'asc' }] },
    },
  });
  if (!lead) throw new NotFoundError('Заявка не найдена');

  // Trial lesson outcome + teacher feedback (so the manager sees how the trial went).
  let trial: {
    outcome: string;
    feedback: string | null;
    date: string | null;
    startMin: number;
    teacher: string | null;
  } | null = null;
  if (lead.studentId) {
    const b = await prisma.classBooking.findFirst({
      where: { studentId: lead.studentId, kind: 'TRIAL' },
      orderBy: { createdAt: 'desc' },
      include: { teacher: { select: { name: true, surname: true } } },
    });
    if (b) {
      trial = {
        outcome: b.trialOutcome ?? 'PENDING',
        feedback: b.trialFeedback,
        date: b.date ? b.date.toISOString().slice(0, 10) : null,
        startMin: b.startMin,
        teacher: b.teacher ? `${b.teacher.name} ${b.teacher.surname}`.trim() : null,
      };
    }
  }
  const stuck = stuckDays({
    status: lead.status,
    updatedAt: lead.updatedAt,
    lastNoteAt: lead.notes[0]?.createdAt,
    lastTaskAt: lead.tasks.reduce<Date | null>((m, t) => (!m || t.createdAt > m ? t.createdAt : m), null),
    hasOpenTask: lead.tasks.some((t) => !t.done),
  });
  return { ...lead, trial, stuckDays: stuck };
}

export async function updateLead(id: string, input: LeadUpdateInput) {
  if (input.status === 'CONVERTED') {
    // «Купили» means money received: the lead's student must have a payment or a package.
    const lead = await prisma.lead.findUnique({ where: { id }, select: { studentId: true } });
    if (!lead) throw new NotFoundError('Заявка не найдена');
    const paid = lead.studentId
      ? (await prisma.payment.count({ where: { studentId: lead.studentId } })) +
        (await prisma.lessonPackage.count({ where: { studentId: lead.studentId } }))
      : 0;
    if (!paid) {
      throw new ConflictError('«Купили» — только после оплаты: добавьте пакет или платёж в карточке клиента');
    }
  }
  if (input.ownerId) {
    const owner = await prisma.user.findFirst({
      where: { id: input.ownerId, role: { in: ['MANAGER', 'ADMIN'] } },
      select: { id: true },
    });
    if (!owner) throw new BadRequestError('Ответственный должен быть менеджером или администратором');
  }
  try {
    if (input.status && input.status !== 'NEW') await closeFirstCall(id);
    return await prisma.lead.update({
      where: { id },
      data: {
        ...(input.read !== undefined ? { read: input.read } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.ownerId !== undefined ? { ownerId: input.ownerId || null } : {}),
        ...(input.source !== undefined ? { source: input.source || null } : {}),
      },
      include: { owner: ownerSelect },
    });
  } catch {
    throw new NotFoundError('Заявка не найдена');
  }
}

export async function deleteLead(id: string) {
  try {
    await prisma.lead.delete({ where: { id } });
  } catch {
    throw new NotFoundError('Заявка не найдена');
  }
}

// ── Notes ──
export async function addNote(leadId: string, input: LeadNoteInput, authorId: string) {
  const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { id: true } });
  if (!lead) throw new NotFoundError('Заявка не найдена');
  const u = await prisma.user.findUnique({ where: { id: authorId }, select: { name: true, surname: true } });
  const authorName = u ? `${u.name} ${u.surname}`.trim() : 'Менеджер';
  return prisma.leadNote.create({ data: { leadId, authorId, authorName, text: input.text } });
}
export async function deleteNote(noteId: string) {
  await prisma.leadNote.deleteMany({ where: { id: noteId } });
  return { ok: true };
}

// ── Tasks / reminders ──
export async function addTask(leadId: string, input: LeadTaskCreateInput) {
  const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { id: true } });
  if (!lead) throw new NotFoundError('Заявка не найдена');
  return prisma.leadTask.create({
    data: { leadId, title: input.title, dueAt: input.dueAt ? new Date(input.dueAt) : null },
  });
}
export async function setTaskDone(taskId: string, done: boolean) {
  await prisma.leadTask.updateMany({ where: { id: taskId }, data: { done } });
  return { ok: true };
}
export async function deleteTask(taskId: string) {
  await prisma.leadTask.deleteMany({ where: { id: taskId } });
  return { ok: true };
}

// ── Convert lead → client (parent + student + optional enrollment) ──
async function uniqueLogin(base: string): Promise<string> {
  const root = slugify(base).replace(/-/g, '') || 'user';
  let login = root.length >= 3 ? root : root + randomSuffix();
  // eslint-disable-next-line no-await-in-loop
  while (await prisma.user.findUnique({ where: { login }, select: { id: true } })) {
    login = `${root}${randomSuffix()}`;
  }
  return login;
}

export async function convertLead(leadId: string, input: LeadConvertInput, createdById?: string) {
  const lead = await prisma.lead.findUnique({ where: { id: leadId } });
  if (!lead) throw new NotFoundError('Заявка не найдена');
  if (lead.studentId) throw new ConflictError('Заявка уже сконвертирована: ученик создан');
  if (input.courseId) {
    const course = await prisma.course.findUnique({ where: { id: input.courseId }, select: { id: true } });
    if (!course) throw new NotFoundError('Курс не найден');
  }
  if (input.teacherId) {
    const teacher = await prisma.user.findFirst({ where: { id: input.teacherId, role: 'TEACHER' }, select: { id: true } });
    if (!teacher) throw new BadRequestError('Преподаватель не найден');
  }

  // Slow work (logins, bcrypt) before the transaction, so the lead lock is held briefly.
  const withParent = input.createParent !== false && Boolean(input.parentName || lead.name);
  const sLogin = await uniqueLogin(input.studentName || lead.childName || lead.name);
  const sPwd = generateRandomPassword();
  const sHash = await bcrypt.hash(sPwd, 12);
  const parentCreds = withParent
    ? await (async () => {
        const login = await uniqueLogin(input.parentName || lead.name);
        const password = generateRandomPassword();
        return { login, password, hash: await bcrypt.hash(password, 12) };
      })()
    : null;

  const created = await prisma.$transaction(async (tx) => {
    // Row lock on the lead: concurrent converts (double click, two managers) queue here,
    // and every one after the first sees studentId set and stops — one lead, one student.
    await tx.$queryRaw`SELECT id FROM "Lead" WHERE id = ${leadId} FOR UPDATE`;
    const fresh = await tx.lead.findUnique({ where: { id: leadId }, select: { studentId: true } });
    if (!fresh) throw new NotFoundError('Заявка не найдена');
    if (fresh.studentId) throw new ConflictError('Заявка уже сконвертирована: ученик создан');

    const created: {
      student: { login: string; password: string; name: string };
      parent?: { login: string; password: string; name: string };
      trialBooked?: boolean;
    } = { student: { login: '', password: '', name: '' } };

    // Student account
    const student = await tx.user.create({
      data: {
        login: sLogin,
        passwordHash: sHash,
        name: input.studentName,
        surname: input.studentSurname || '—',
        role: 'STUDENT',
      },
    });
    created.student = { login: sLogin, password: sPwd, name: `${student.name} ${student.surname}`.trim() };

    // Optional parent account + link
    let parentId: string | null = null;
    if (parentCreds) {
      const parent = await tx.user.create({
        data: {
          login: parentCreds.login,
          passwordHash: parentCreds.hash,
          name: input.parentName || lead.name,
          surname: input.parentSurname || '—',
          role: 'PARENT',
          phone: lead.phone || null,
          email: lead.email || null,
        },
      });
      parentId = parent.id;
      await tx.parentStudent.create({ data: { parentId: parent.id, studentId: student.id } });
      created.parent = {
        login: parentCreds.login,
        password: parentCreds.password,
        name: `${parent.name} ${parent.surname}`.trim(),
      };
    }

    // Optional enrollment — TRIAL (locked course) or FULL.
    if (input.courseId) {
      const access: 'TRIAL' | 'FULL' = input.trial ? 'TRIAL' : 'FULL';
      await tx.enrollment.create({
        data: { studentId: student.id, courseId: input.courseId, teacherId: input.teacherId || null, access },
      });

      // Book the trial lesson — under the teacher's schedule lock, with the same working-hours
      // and overlap checks as a manual booking. A taken slot doesn't fail the conversion:
      // the client is created and trialBooked=false tells the manager to pick another time.
      if (input.trial && input.teacherId && input.trialDate && input.trialStartMin != null) {
        await lockTeacherSchedule(tx, input.teacherId);
        const durationMin = input.trialDurationMin ?? 60;
        try {
          await validateBookingSlots(
            {
              teacherId: input.teacherId,
              studentId: student.id,
              courseId: input.courseId,
              kind: 'TRIAL',
              date: input.trialDate,
              startMin: input.trialStartMin,
              durationMin,
            },
            tx,
          );
          await tx.classBooking.create({
            data: {
              teacherId: input.teacherId,
              studentId: student.id,
              courseId: input.courseId,
              kind: 'TRIAL',
              date: new Date(input.trialDate),
              startMin: input.trialStartMin,
              durationMin,
              trialOutcome: 'PENDING',
              createdById: createdById ?? null,
            },
          });
          created.trialBooked = true;
        } catch (err) {
          if (!(err instanceof BadRequestError)) throw err; // DB errors abort the conversion
          created.trialBooked = false;
        }
      }
    }

    // Trial booking → «записан на пробное»; otherwise «аккаунт создан». «Купили» comes only
    // with the first payment or package (billing.service → markLeadPaid).
    const newStatus = input.trial && input.courseId ? 'TRIAL_BOOKED' : 'ACCOUNT_CREATED';
    await tx.lead.update({
      where: { id: leadId },
      data: { status: newStatus, studentId: student.id, parentId },
    });

    return { ...created, studentId: student.id };
  }, QUEUED_TX);

  const { studentId, ...result } = created;
  await closeFirstCall(leadId);
  let access = undefined as Awaited<ReturnType<typeof sendAccessToParent>> | undefined;
  if (input.sendAccess !== false) {
    const teacher =
      result.trialBooked && input.teacherId
        ? await prisma.user.findUnique({ where: { id: input.teacherId }, select: { name: true, surname: true } })
        : null;
    access = await sendAccessToParent({
      email: lead.email,
      greetName: result.parent?.name || lead.name,
      studentId,
      student: result.student,
      parent: result.parent,
      trial:
        result.trialBooked && input.trialDate && input.trialStartMin != null
          ? { date: new Date(input.trialDate), startMin: input.trialStartMin, teacherName: teacher ? `${teacher.name} ${teacher.surname}`.trim() : null }
          : null,
      createdById,
    }).catch(() => ({ sent: false, to: lead.email, reason: 'failed' as const }));
  }
  if (result.trialBooked && input.teacherId && input.courseId && input.trialDate && input.trialStartMin != null) {
    void notifyTeacherBooking({
      teacherId: input.teacherId,
      studentId,
      courseId: input.courseId,
      change: 'new',
      slots: [{ kind: 'TRIAL', date: new Date(input.trialDate), weekday: null, startMin: input.trialStartMin }],
    });
  }
  return { ...result, access };
}

/** Managers (+admins) that can own a lead. */
export function listLeadOwners() {
  return prisma.user.findMany({
    where: { role: { in: ['MANAGER', 'ADMIN'] } },
    orderBy: { surname: 'asc' },
    select: { id: true, name: true, surname: true },
  });
}
