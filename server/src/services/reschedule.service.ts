import { prisma, QUEUED_TX } from '../lib/prisma';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../core/AppError';
import { fmtDay, fmtMin, isDated, nextStart, occursOn, schoolNow } from '../lib/schoolTime';
import { notify, notifyMany, parentIdsOf } from './notification.service';
import { getDayAvailability, lockTeacherSchedule, validateBookingSlots } from './schedule.service';
import { notifyTeacherBooking } from './teacherNotify.service';
import type { RescheduleCreateInput } from '../schemas/reschedule.schema';

/**
 * A parent can't make a lesson: they pick one of the teacher's free windows in the coming week,
 * the teacher or a manager confirms. A weekly lesson moved this way skips that one date and gets a
 * one-off (ONCE) booking at the new time; a trial or a one-off lesson simply moves.
 */

const DAYS_AHEAD = 7;
const MIN_NOTICE_MIN = 120; // a new time at least 2 hours from now

const iso = (d: Date) => d.toISOString().slice(0, 10);
const parseDate = (s: string) => new Date(`${s}T00:00:00Z`);
const fullName = (u: { name: string; surname: string }) => `${u.name} ${u.surname}`.trim();

async function assertParentOf(parentId: string, studentId: string) {
  const link = await prisma.parentStudent.findUnique({
    where: { parentId_studentId: { parentId, studentId } },
    select: { parentId: true },
  });
  if (!link) throw new ForbiddenError('Нет доступа к этому ученику');
}

async function bookingOfChild(parentId: string, childId: string, bookingId: string) {
  await assertParentOf(parentId, childId);
  const b = await prisma.classBooking.findUnique({
    where: { id: bookingId },
    include: {
      course: { select: { title: true } },
      teacher: { select: { id: true, name: true, surname: true } },
      student: { select: { name: true, surname: true } },
    },
  });
  if (!b || b.studentId !== childId) throw new NotFoundError('Занятие не найдено');
  return b;
}

/** The teacher's free starts for the coming week, fit for this lesson's length. */
async function freeWindows(teacherId: string, durationMin: number, skip?: { date: string; startMin: number }) {
  const now = schoolNow();
  const out: { date: string; starts: number[] }[] = [];
  for (let i = 0; i < DAYS_AHEAD; i++) {
    const day = new Date(now.day);
    day.setUTCDate(day.getUTCDate() + i);
    const date = iso(day);
    const t = (await getDayAvailability(date, durationMin)).find((x) => x.teacher.id === teacherId);
    const starts = (t?.freeStarts ?? []).filter(
      (m) => (i > 0 || m >= now.minutes + MIN_NOTICE_MIN) && !(skip && skip.date === date && skip.startMin === m),
    );
    if (starts.length) out.push({ date, starts });
  }
  return out;
}

/** What the parent sees after «Не сможем»: which lesson moves and where it can go. */
export async function rescheduleOptions(parentId: string, childId: string, bookingId: string) {
  const b = await bookingOfChild(parentId, childId, bookingId);
  const from = nextStart(b);
  if (!from) throw new BadRequestError('Это занятие уже прошло');
  const pending = await prisma.rescheduleRequest.findFirst({
    where: { bookingId, fromDate: from, status: 'PENDING' },
    select: { id: true, toDate: true, toStartMin: true },
  });
  return {
    booking: {
      id: b.id,
      course: b.course.title,
      teacher: fullName(b.teacher),
      date: iso(from),
      startMin: b.startMin,
      durationMin: b.durationMin,
    },
    pending: pending ? { id: pending.id, date: iso(pending.toDate), startMin: pending.toStartMin } : null,
    days: await freeWindows(b.teacherId, b.durationMin, { date: iso(from), startMin: b.startMin }),
  };
}

export async function requestReschedule(parentId: string, childId: string, input: RescheduleCreateInput) {
  const b = await bookingOfChild(parentId, childId, input.bookingId);
  const fromDate = parseDate(input.fromDate);
  const next = nextStart(b);
  if (!next || next.getTime() !== fromDate.getTime() || !occursOn(b, fromDate)) {
    throw new BadRequestError('Перенести можно только ближайшее занятие');
  }
  const free = await freeWindows(b.teacherId, b.durationMin);
  if (!free.some((d) => d.date === input.toDate && d.starts.includes(input.toStartMin))) {
    throw new BadRequestError('Это время уже занято — выберите другое');
  }
  const dup = await prisma.rescheduleRequest.findFirst({
    where: { bookingId: b.id, fromDate, status: 'PENDING' },
    select: { id: true },
  });
  if (dup) throw new ConflictError('Просьба о переносе этого занятия уже отправлена');

  const req = await prisma.rescheduleRequest.create({
    data: {
      bookingId: b.id,
      studentId: b.studentId,
      teacherId: b.teacherId,
      requestedById: parentId,
      fromDate,
      toDate: parseDate(input.toDate),
      toStartMin: input.toStartMin,
      note: input.note?.trim() || null,
    },
  });

  const managers = await prisma.user.findMany({ where: { role: { in: ['MANAGER', 'ADMIN'] } }, select: { id: true } });
  await notifyMany([b.teacherId, ...managers.map((m) => m.id)], {
    type: 'reschedule_request',
    title: `Просят перенести занятие: ${fullName(b.student)}`,
    body: `${b.course.title}: ${fmtDay(fromDate)} ${fmtMin(b.startMin)} → ${fmtDay(req.toDate)} ${fmtMin(req.toStartMin)}${req.note ? `. «${req.note}»` : ''}`,
    link: '/dashboard',
  });
  return { id: req.id, status: req.status };
}

export async function cancelReschedule(parentId: string, id: string) {
  const r = await prisma.rescheduleRequest.findUnique({ where: { id }, select: { studentId: true } });
  if (!r) throw new NotFoundError('Просьба не найдена');
  await assertParentOf(parentId, r.studentId);
  const res = await prisma.rescheduleRequest.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'CANCELLED' } });
  if (res.count === 0) throw new ConflictError('Просьба уже рассмотрена');
  return { ok: true };
}

/** Pending requests: a teacher sees theirs, a manager or admin — all. */
export async function listRescheduleRequests(viewer: { id: string; role: string }) {
  const rows = await prisma.rescheduleRequest.findMany({
    // The booking's current teacher (a trial may have moved to another teacher after the request).
    where: { status: 'PENDING', ...(viewer.role === 'TEACHER' ? { booking: { teacherId: viewer.id } } : {}) },
    orderBy: { createdAt: 'asc' },
    take: 100,
    include: {
      booking: {
        include: {
          course: { select: { title: true } },
          student: { select: { id: true, name: true, surname: true } },
          teacher: { select: { name: true, surname: true } },
        },
      },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    student: { id: r.booking.student.id, name: fullName(r.booking.student) },
    teacher: fullName(r.booking.teacher),
    course: r.booking.course.title,
    kind: r.booking.kind,
    from: { date: iso(r.fromDate), startMin: r.booking.startMin },
    to: { date: iso(r.toDate), startMin: r.toStartMin },
    durationMin: r.booking.durationMin,
    note: r.note,
    createdAt: r.createdAt,
  }));
}

export async function decideReschedule(viewer: { id: string; role: string }, id: string, approve: boolean) {
  const r = await prisma.rescheduleRequest.findUnique({ where: { id }, include: { booking: true } });
  if (!r) throw new NotFoundError('Просьба не найдена');
  if (viewer.role === 'TEACHER' && r.booking.teacherId !== viewer.id) throw new ForbiddenError('Это не ваше занятие');
  const b = r.booking;

  await prisma.$transaction(async (tx) => {
    const won = await tx.rescheduleRequest.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: approve ? 'APPROVED' : 'DECLINED', decidedById: viewer.id, decidedAt: new Date() },
    });
    if (won.count === 0) throw new ConflictError('Просьба уже рассмотрена');
    if (!approve) return;

    await lockTeacherSchedule(tx, b.teacherId);
    const fresh = await tx.classBooking.findUniqueOrThrow({ where: { id: b.id } });
    if (!occursOn(fresh, r.fromDate)) throw new ConflictError('Расписание этого занятия уже изменилось');

    if (fresh.kind === 'REGULAR') {
      // The weekly lesson does not happen on that date any more…
      await tx.classBooking.update({ where: { id: b.id }, data: { skipDates: { push: r.fromDate } } });
    }
    // …and the new time must be free (the lesson itself excluded when it simply moves).
    await validateBookingSlots(
      {
        teacherId: b.teacherId,
        studentId: b.studentId,
        courseId: b.courseId,
        kind: 'TRIAL',
        date: iso(r.toDate),
        startMin: r.toStartMin,
        durationMin: b.durationMin,
      },
      tx,
      isDated(fresh.kind) ? b.id : undefined,
    ).catch(() => {
      throw new ConflictError('Это время уже занято — отклоните просьбу, родитель выберет другое');
    });

    if (fresh.kind === 'REGULAR') {
      await tx.classBooking.create({
        data: {
          teacherId: b.teacherId,
          studentId: b.studentId,
          courseId: b.courseId,
          kind: 'ONCE',
          date: r.toDate,
          startMin: r.toStartMin,
          durationMin: b.durationMin,
          movedFromId: b.id,
          createdById: viewer.id,
        },
      });
    } else {
      await tx.classBooking.update({ where: { id: b.id }, data: { date: r.toDate, startMin: r.toStartMin } });
    }
  }, QUEUED_TX);

  const course = await prisma.course.findUnique({ where: { id: b.courseId }, select: { title: true } });
  const parents = await parentIdsOf(b.studentId);
  await notifyMany([...new Set([r.requestedById, ...parents, b.studentId])], {
    type: 'schedule_change',
    title: approve ? 'Занятие перенесено' : 'Перенос не подтверждён',
    body: approve
      ? `${course?.title ?? 'Занятие'}: теперь ${fmtDay(r.toDate)} в ${fmtMin(r.toStartMin)} (вместо ${fmtDay(r.fromDate)})`
      : `${course?.title ?? 'Занятие'} ${fmtDay(r.fromDate)} в ${fmtMin(b.startMin)} остаётся в силе. Свяжитесь со школой, чтобы подобрать другое время.`,
    link: '/dashboard/schedule',
  });
  if (approve && viewer.id !== b.teacherId) {
    void notifyTeacherBooking({
      teacherId: b.teacherId,
      studentId: b.studentId,
      courseId: b.courseId,
      slots: [{ kind: 'ONCE', date: r.toDate, weekday: null, startMin: r.toStartMin }],
      change: 'moved',
    });
  }
  if (!approve && viewer.role !== 'TEACHER') await notify(b.teacherId, { type: 'schedule_change', title: 'Перенос отклонён', body: `${course?.title ?? ''} ${fmtDay(r.fromDate)}` }).catch(() => {});
  return { ok: true, status: approve ? 'APPROVED' : 'DECLINED' };
}
