import { randomBytes } from 'node:crypto';
import { BRAND } from '../config/brand';
import type { Prisma } from '@prisma/client';
import { QUEUED_TX, prisma } from '../lib/prisma';
import { BadRequestError, ForbiddenError, NotFoundError } from '../core/AppError';
import { randomSuffix } from '../utils/slug';
import { notifyTeacherBooking } from './teacherNotify.service';
import { isDated, isSkipped, schoolNow } from '../lib/schoolTime';
import type {
  AvailabilityInput,
  BookingCreateInput,
  BookingUpdateInput,
  TrialOutcomeInput,
} from '../schemas/schedule.schema';

interface Viewer {
  id: string;
  role: string;
}

// Monday=0 .. Sunday=6 (JS getUTCDay: Sun=0..Sat=6).
const weekdayOf = (d: Date) => (d.getUTCDay() + 6) % 7;
const parseDate = (s: string) => new Date(`${s}T00:00:00Z`);

const bookingInclude = {
  // Colours and look of the course planet: the schedule paints each lesson in its course's colours.
  course: { select: { id: true, slug: true, title: true, icon: true, colorFrom: true, colorTo: true, planetType: true } },
  // The lesson room — shown to the people of that very lesson (student, parent, teacher, manager).
  teacher: { select: { id: true, name: true, surname: true, meetingUrl: true } },
  student: { select: { id: true, name: true, surname: true } },
} satisfies Prisma.ClassBookingInclude;

function toDto(b: Prisma.ClassBookingGetPayload<{ include: typeof bookingInclude }>) {
  return {
    id: b.id,
    kind: b.kind,
    weekday: b.weekday,
    date: b.date ? b.date.toISOString().slice(0, 10) : null,
    startMin: b.startMin,
    durationMin: b.durationMin,
    seriesId: b.seriesId,
    course: b.course,
    teacher: b.teacher,
    student: b.student,
  };
}

// ── Teacher availability (рабочее время) ──
export function getAvailability(teacherId: string) {
  return prisma.teacherSlot.findMany({
    where: { teacherId },
    orderBy: [{ weekday: 'asc' }, { startMin: 'asc' }],
    select: { id: true, weekday: true, startMin: true, endMin: true },
  });
}

export async function setAvailability(teacherId: string, input: AvailabilityInput) {
  await prisma.$transaction([
    prisma.teacherSlot.deleteMany({ where: { teacherId } }),
    prisma.teacherSlot.createMany({
      data: input.slots.map((s) => ({ teacherId, weekday: s.weekday, startMin: s.startMin, endMin: s.endMin })),
    }),
  ]);
  return getAvailability(teacherId);
}

async function childIds(parentId: string): Promise<string[]> {
  const links = await prisma.parentStudent.findMany({ where: { parentId }, select: { studentId: true } });
  return links.map((l) => l.studentId);
}

// ── Week view (role-scoped) ──
export async function getWeek(viewer: Viewer, weekStart: string, teacherId?: string) {
  let where: Prisma.ClassBookingWhereInput;
  let slots: { id: string; weekday: number; startMin: number; endMin: number }[] = [];
  let scopeTeacher: string | null = null;

  if (viewer.role === 'TEACHER') {
    where = { teacherId: viewer.id };
    scopeTeacher = viewer.id;
  } else if (viewer.role === 'ADMIN' || viewer.role === 'MANAGER') {
    if (!teacherId) return { slots: [], bookings: [], needTeacher: true };
    where = { teacherId };
    scopeTeacher = teacherId;
  } else if (viewer.role === 'STUDENT') {
    where = { studentId: viewer.id };
  } else if (viewer.role === 'PARENT') {
    where = { studentId: { in: await childIds(viewer.id) } };
  } else {
    where = { id: '__none__' };
  }

  if (scopeTeacher) slots = await getAvailability(scopeTeacher);

  const all = await prisma.classBooking.findMany({ where, include: bookingInclude, orderBy: { startMin: 'asc' } });
  const start = parseDate(weekStart);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 7);

  const bookings = all
    .filter((b) => b.kind === 'REGULAR' || (b.date != null && b.date >= start && b.date < end))
    .map((b) => ({
      ...toDto(b),
      // Dates in this week the weekly lesson does not happen (moved to a one-off date).
      skipDates: b.skipDates.filter((d) => d >= start && d < end).map((d) => d.toISOString().slice(0, 10)),
    }));

  return { slots, bookings, needTeacher: false };
}

// ── Day availability: all teachers + their free slots on a given date (manager booking) ──
export async function getDayAvailability(dateStr: string, durationMin = 60) {
  const date = parseDate(dateStr);
  const wd = weekdayOf(date);
  const [teachers, slots, bookings] = await Promise.all([
    prisma.user.findMany({
      where: { role: 'TEACHER' },
      orderBy: { surname: 'asc' },
      select: { id: true, name: true, surname: true, meetingUrl: true },
    }),
    prisma.teacherSlot.findMany({ where: { weekday: wd } }),
    prisma.classBooking.findMany({
      where: {
        OR: [
          { kind: 'REGULAR', weekday: wd, NOT: { skipDates: { has: date } } },
          { kind: { in: ['TRIAL', 'ONCE'] }, date },
        ],
      },
      select: { teacherId: true, startMin: true, durationMin: true },
    }),
  ]);

  const ranges = new Map<string, { startMin: number; endMin: number }[]>();
  for (const s of slots) {
    const a = ranges.get(s.teacherId) ?? [];
    a.push({ startMin: s.startMin, endMin: s.endMin });
    ranges.set(s.teacherId, a);
  }
  const busy = new Map<string, { start: number; end: number }[]>();
  for (const b of bookings) {
    const a = busy.get(b.teacherId) ?? [];
    a.push({ start: b.startMin, end: b.startMin + b.durationMin });
    busy.set(b.teacherId, a);
  }

  return teachers
    .map((t) => {
      const work = (ranges.get(t.id) ?? []).sort((a, b) => a.startMin - b.startMin);
      if (work.length === 0) return null; // не работает в этот день
      const occupied = busy.get(t.id) ?? [];
      const free: number[] = [];
      for (const r of work) {
        for (let m = r.startMin; m + durationMin <= r.endMin; m += 30) {
          const clash = occupied.some((o) => m < o.end && o.start < m + durationMin);
          if (!clash) free.push(m);
        }
      }
      return {
        teacher: t,
        ranges: work,
        freeStarts: [...new Set(free)].sort((a, b) => a - b),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
}

// ── Booking (manager/admin) ──
const overlaps = (aS: number, aE: number, bS: number, bE: number) => aS < bE && bS < aE;

type Cand = { weekday: number; date: Date | null; startMin: number };

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * Serialise every write to one teacher's schedule (transaction-scoped Postgres advisory
 * lock, released on commit/rollback). Without it, "check overlaps → insert" lets two
 * concurrent requests both see a free slot and double-book the teacher.
 * Lock order when combined with other locks: lead first, then teacher.
 */
export async function lockTeacherSchedule(tx: Prisma.TransactionClient, teacherId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`schedule:${teacherId}`}))`;
}

/** Working-hours + overlap validation. Call inside lockTeacherSchedule's transaction (pass tx). */
export async function validateBookingSlots(
  input: BookingCreateInput,
  db: Db = prisma,
  excludeId?: string,
): Promise<{ cands: Cand[]; dur: number }> {
  const dur = input.durationMin ?? 60;
  const [slots, existing] = await Promise.all([
    db.teacherSlot.findMany({ where: { teacherId: input.teacherId } }),
    db.classBooking.findMany({ where: { teacherId: input.teacherId, ...(excludeId ? { id: { not: excludeId } } : {}) } }),
  ]);

  let cands: Cand[];
  if (input.kind === 'REGULAR') {
    cands = (input.slots ?? []).map((s) => ({ weekday: s.weekday, date: null, startMin: s.startMin }));
  } else {
    const d = parseDate(input.date!);
    cands = [{ weekday: weekdayOf(d), date: d, startMin: input.startMin! }];
  }
  if (cands.length === 0) throw new BadRequestError('Не выбраны слоты');

  // 1) within working hours
  for (const c of cands) {
    const end = c.startMin + dur;
    const inHours = slots.some((s) => s.weekday === c.weekday && c.startMin >= s.startMin && end <= s.endMin);
    if (!inHours) throw new BadRequestError('Слот вне рабочего времени преподавателя');
  }

  // 2) no overlap with existing bookings of this teacher
  const wdOf = (b: { weekday: number | null; date: Date | null }) =>
    b.weekday ?? (b.date ? weekdayOf(b.date) : -1);
  const conflict = (c: Cand, b: (typeof existing)[number]) => {
    if (wdOf(c) !== wdOf(b)) return false;
    if (c.date && b.date && c.date.getTime() !== b.date.getTime()) return false; // both one-off, different dates
    if (c.date && isSkipped(b, c.date)) return false; // the weekly lesson is moved away that day
    return overlaps(c.startMin, c.startMin + dur, b.startMin, b.startMin + b.durationMin);
  };
  for (const c of cands) {
    if (existing.some((b) => conflict(c, b))) throw new BadRequestError('Слот пересекается с другим занятием');
  }
  // 3) candidates must not overlap each other
  for (let i = 0; i < cands.length; i++)
    for (let j = i + 1; j < cands.length; j++) {
      const a = cands[i];
      const b = cands[j];
      if (a.weekday === b.weekday && overlaps(a.startMin, a.startMin + dur, b.startMin, b.startMin + dur))
        throw new BadRequestError('Выбранные слоты пересекаются между собой');
    }

  return { cands, dur };
}

export async function createBooking(input: BookingCreateInput, createdById: string) {
  const [teacher, student, course] = await Promise.all([
    prisma.user.findFirst({ where: { id: input.teacherId, role: 'TEACHER' }, select: { id: true } }),
    prisma.user.findFirst({ where: { id: input.studentId, role: 'STUDENT' }, select: { id: true } }),
    prisma.course.findUnique({ where: { id: input.courseId }, select: { id: true } }),
  ]);
  if (!teacher) throw new NotFoundError('Преподаватель не найден');
  if (!student) throw new NotFoundError('Ученик не найден');
  if (!course) throw new NotFoundError('Курс не найден');

  const result = await prisma.$transaction(async (tx) => {
    await lockTeacherSchedule(tx, input.teacherId);
    const { cands, dur } = await validateBookingSlots(input, tx);
    const seriesId = input.kind === 'REGULAR' && cands.length > 1 ? randomSuffix() : null;
    await tx.classBooking.createMany({
      data: cands.map((c) => ({
        teacherId: input.teacherId,
        studentId: input.studentId,
        courseId: input.courseId,
        kind: input.kind,
        durationMin: dur,
        startMin: c.startMin,
        weekday: input.kind === 'REGULAR' ? c.weekday : null,
        date: input.kind === 'TRIAL' ? c.date : null,
        seriesId,
        createdById,
      })),
    });
    return { ok: true, count: cands.length, cands };
  }, QUEUED_TX);
  void notifyTeacherBooking({
    teacherId: input.teacherId,
    studentId: input.studentId,
    courseId: input.courseId,
    change: 'new',
    slots: result.cands.map((c) => ({
      kind: input.kind,
      date: input.kind === 'TRIAL' ? c.date : null,
      weekday: input.kind === 'REGULAR' ? c.weekday : null,
      startMin: c.startMin,
    })),
  });
  return { ok: true, count: result.count };
}

// Brief lists for the manager booking dialog.
export function listTeachersBrief() {
  return prisma.user.findMany({
    where: { role: 'TEACHER' },
    orderBy: { surname: 'asc' },
    select: { id: true, name: true, surname: true },
  });
}
export function listStudentsBrief() {
  return prisma.user.findMany({
    where: { role: 'STUDENT' },
    orderBy: { surname: 'asc' },
    select: { id: true, name: true, surname: true },
  });
}

/** Reschedule / reassign a booking (manager) — re-validates working hours + overlaps (excluding itself). */
export async function updateBooking(id: string, input: BookingUpdateInput) {
  const existing = await prisma.classBooking.findUnique({ where: { id } });
  if (!existing) throw new NotFoundError('Занятие не найдено');

  const teacherId = input.teacherId || existing.teacherId;
  const courseId = input.courseId || existing.courseId;
  const durationMin = input.durationMin ?? existing.durationMin;
  const startMin = input.startMin ?? existing.startMin;

  let date = existing.date;
  let weekday = existing.weekday;
  if (isDated(existing.kind)) {
    if (input.date) date = parseDate(input.date);
    weekday = null;
  } else {
    if (input.weekday != null) weekday = input.weekday;
    date = null;
  }

  if (input.teacherId) {
    const t = await prisma.user.findFirst({ where: { id: input.teacherId, role: 'TEACHER' }, select: { id: true } });
    if (!t) throw new NotFoundError('Преподаватель не найден');
  }
  if (input.courseId) {
    const c = await prisma.course.findUnique({ where: { id: input.courseId }, select: { id: true } });
    if (!c) throw new NotFoundError('Курс не найден');
  }

  const candWeekday = isDated(existing.kind) ? (date ? weekdayOf(date) : 0) : weekday ?? 0;

  await prisma.$transaction(async (tx) => {
    // Lock the TARGET teacher's schedule: check + move happen as one step.
    await lockTeacherSchedule(tx, teacherId);
    const [slots, others] = await Promise.all([
      tx.teacherSlot.findMany({ where: { teacherId } }),
      tx.classBooking.findMany({ where: { teacherId, id: { not: id } } }),
    ]);

    const end = startMin + durationMin;
    const inHours = slots.some((s) => s.weekday === candWeekday && startMin >= s.startMin && end <= s.endMin);
    if (!inHours) throw new BadRequestError('Слот вне рабочего времени преподавателя');

    const wdOf = (b: { weekday: number | null; date: Date | null }) => b.weekday ?? (b.date ? weekdayOf(b.date) : -1);
    const conflict = others.some((b) => {
      if (wdOf(b) !== candWeekday) return false;
      if (date && b.date && date.getTime() !== b.date.getTime()) return false;
      if (date && isSkipped(b, date)) return false;
      return overlaps(startMin, end, b.startMin, b.startMin + b.durationMin);
    });
    if (conflict) throw new BadRequestError('Слот пересекается с другим занятием');

    await tx.classBooking.update({
      where: { id },
      data: { teacherId, courseId, startMin, durationMin, date, weekday },
    });

    // Trial reassigned to another teacher → move the trial course off the old teacher.
    if (existing.kind === 'TRIAL' && input.teacherId && input.teacherId !== existing.teacherId) {
      await tx.enrollment.updateMany({
        where: { studentId: existing.studentId, courseId },
        data: { teacherId },
      });
    }
  }, QUEUED_TX);

  const slot = { kind: existing.kind, date, weekday, startMin };
  const base = { studentId: existing.studentId, courseId };
  if (teacherId !== existing.teacherId) {
    void notifyTeacherBooking({ ...base, teacherId, change: 'new', slots: [slot] });
    void notifyTeacherBooking({
      ...base,
      teacherId: existing.teacherId,
      change: 'handed_over',
      slots: [{ kind: existing.kind, date: existing.date, weekday: existing.weekday, startMin: existing.startMin }],
    });
  } else if (
    startMin !== existing.startMin ||
    weekday !== existing.weekday ||
    (date?.getTime() ?? null) !== (existing.date?.getTime() ?? null)
  ) {
    void notifyTeacherBooking({ ...base, teacherId, change: 'moved', slots: [slot] });
  }
  return { ok: true };
}

// ── Trial lessons (teacher): list + set outcome/feedback ──
export async function getTeacherTrials(teacherId: string) {
  const bookings = await prisma.classBooking.findMany({
    where: { teacherId, kind: 'TRIAL' },
    orderBy: [{ trialOutcome: 'asc' }, { date: 'asc' }],
    include: {
      course: { select: { id: true, title: true, icon: true } },
      student: { select: { id: true, name: true, surname: true } },
    },
  });
  if (bookings.length === 0) return [];

  // Hide trials whose course is already purchased (enrollment FULL) — the kid is now a
  // permanent student, not a trial; also prevents re-setting an outcome on a converted lead.
  const studentIds = [...new Set(bookings.map((b) => b.studentId))];
  const fullEnrollments = await prisma.enrollment.findMany({
    where: { studentId: { in: studentIds }, access: 'FULL' },
    select: { studentId: true, courseId: true },
  });
  const fullSet = new Set(fullEnrollments.map((e) => `${e.studentId}:${e.courseId}`));

  return bookings
    .filter((b) => !fullSet.has(`${b.studentId}:${b.courseId}`))
    .map((b) => ({
    id: b.id,
    date: b.date ? b.date.toISOString().slice(0, 10) : null,
    startMin: b.startMin,
    durationMin: b.durationMin,
    outcome: b.trialOutcome ?? 'PENDING',
    feedback: b.trialFeedback,
    course: b.course,
    student: b.student,
  }));
}

export async function setTrialOutcome(
  bookingId: string,
  teacherId: string,
  input: TrialOutcomeInput,
  isAdmin = false,
) {
  const b = await prisma.classBooking.findUnique({
    where: { id: bookingId },
    select: { id: true, teacherId: true, studentId: true, kind: true },
  });
  if (!b || b.kind !== 'TRIAL') throw new NotFoundError('Пробное занятие не найдено');
  if (!isAdmin && b.teacherId !== teacherId) throw new ForbiddenError('Это не ваше занятие');

  await prisma.classBooking.update({
    where: { id: bookingId },
    data: { trialOutcome: input.outcome, trialFeedback: input.feedback || null },
  });
  // Propagate to the originating lead's funnel stage.
  const status = input.outcome === 'ATTENDED' ? 'TRIAL_DONE' : 'TRIAL_MISSED';
  // A lead that has already paid stays «Купили».
  await prisma.lead.updateMany({ where: { studentId: b.studentId, status: { not: 'CONVERTED' } }, data: { status } });
  return { ok: true };
}

export async function deleteBooking(id: string) {
  const b = await prisma.classBooking.findUnique({ where: { id }, select: { seriesId: true } });
  if (!b) throw new NotFoundError('Занятие не найдено');
  // Deleting one of a recurring series removes the whole series.
  if (b.seriesId) await prisma.classBooking.deleteMany({ where: { seriesId: b.seriesId } });
  else await prisma.classBooking.delete({ where: { id } });
  return { ok: true };
}

// ── iCal feed (private subscription URL) ──
/** New private link: the old one stops working at once (e.g. it was shared by mistake). */
export async function rotateCalendarToken(userId: string): Promise<string> {
  const token = randomBytes(24).toString('hex');
  await prisma.user.update({ where: { id: userId }, data: { calendarToken: token } });
  return token;
}

export async function ensureCalendarToken(userId: string): Promise<string> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { calendarToken: true } });
  if (u?.calendarToken) return u.calendarToken;
  const token = randomBytes(24).toString('hex');
  await prisma.user.update({ where: { id: userId }, data: { calendarToken: token } });
  return token;
}

const pad = (n: number) => String(n).padStart(2, '0');
const icsEscape = (s: string) => s.replace(/([\\;,])/g, '\\$1').replace(/\r?\n|\r/g, '\\n');
function thisMonday(): Date {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d;
}
const fmtLocal = (base: Date, min: number) =>
  `${base.getUTCFullYear()}${pad(base.getUTCMonth() + 1)}${pad(base.getUTCDate())}T${pad(Math.floor(min / 60))}${pad(min % 60)}00`;

/** Build an iCalendar feed for the owner of `token` (null if token unknown). */
export async function buildIcs(token: string): Promise<string | null> {
  const user = await prisma.user.findUnique({ where: { calendarToken: token }, select: { id: true, role: true } });
  if (!user) return null;

  let where: Prisma.ClassBookingWhereInput;
  if (user.role === 'STUDENT') where = { studentId: user.id };
  else if (user.role === 'PARENT') where = { studentId: { in: await childIds(user.id) } };
  else where = { teacherId: user.id };

  const bookings = await prisma.classBooking.findMany({ where, include: bookingInclude });
  const monday = thisMonday();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${BRAND}//Schedule//RU`,
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${BRAND} — занятия`,
  ];
  for (const b of bookings) {
    let base: Date;
    if (b.kind === 'REGULAR') {
      base = new Date(monday);
      base.setUTCDate(base.getUTCDate() + (b.weekday ?? 0));
    } else if (b.date) {
      base = new Date(b.date);
    } else {
      continue;
    }
    const endMin = Math.min(b.startMin + b.durationMin, 1439);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${b.id}@pixelverse`,
      `DTSTAMP:${fmtLocal(monday, 0)}Z`,
      `DTSTART:${fmtLocal(base, b.startMin)}`,
      `DTEND:${fmtLocal(base, endMin)}`,
      ...(b.kind === 'REGULAR' ? ['RRULE:FREQ=WEEKLY', ...b.skipDates.map((d) => `EXDATE:${fmtLocal(d, b.startMin)}`)] : []),
      `SUMMARY:${icsEscape(b.course.title)}${b.kind === 'TRIAL' ? ' (пробное)' : ''}`,
      `DESCRIPTION:${icsEscape(`Преподаватель: ${b.teacher.name} ${b.teacher.surname} • Ученик: ${b.student.name} ${b.student.surname}`)}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

// ── Trial suggestions: three ready options for the manager ──
export type TrialOption = {
  teacherId: string;
  teacherName: string;
  date: string;
  startMin: number;
  reasons: string[];
};

/**
 * Three options for a trial lesson within the next `days` days: preferably different teachers,
 * ranked by whether they teach the course and by their trial→purchase conversion, each at their
 * nearest free time that suits a child (weekdays from 15:00, weekends from 10:00, at least
 * 3 hours from now). The manager still picks — this only saves the scrolling.
 */
export async function suggestTrialSlots(opts: { courseId?: string; durationMin?: number; days?: number; now?: Date }) {
  const durationMin = opts.durationMin ?? 60;
  const days = opts.days ?? 7;
  const now = schoolNow(opts.now);
  const earliest = now.minutes + 180;

  const [assigned, trialEnrollments] = await Promise.all([
    opts.courseId
      ? prisma.teacherAssignment.findMany({ where: { courseId: opts.courseId }, select: { teacherId: true } })
      : Promise.resolve([]),
    prisma.enrollment.findMany({
      where: { teacherId: { not: null }, OR: [{ access: 'TRIAL' }, { unlockedAt: { not: null } }] },
      select: { teacherId: true, unlockedAt: true },
    }),
  ]);
  const teachesCourse = new Set(assigned.map((a) => a.teacherId));
  const conv = new Map<string, { trials: number; bought: number }>();
  for (const e of trialEnrollments) {
    const m = conv.get(e.teacherId!) ?? { trials: 0, bought: 0 };
    m.trials++;
    if (e.unlockedAt) m.bought++;
    conv.set(e.teacherId!, m);
  }
  const rate = (id: string) => {
    const m = conv.get(id);
    return m && m.trials >= 2 ? m.bought / m.trials : null; // one trial says nothing
  };

  // Every suitable free start per teacher, in time order.
  const byTeacher = new Map<string, { name: string; slots: { date: string; startMin: number }[] }>();
  for (let i = 0; i < days; i++) {
    const day = new Date(now.day);
    day.setUTCDate(day.getUTCDate() + i);
    const iso = day.toISOString().slice(0, 10);
    const weekend = weekdayOf(day) >= 5;
    const from = weekend ? 10 * 60 : 15 * 60;
    for (const t of await getDayAvailability(iso, durationMin)) {
      const fits = t.freeStarts.filter((m) => m >= from && (i > 0 || m >= earliest));
      if (!fits.length) continue;
      const e = byTeacher.get(t.teacher.id) ?? { name: `${t.teacher.name} ${t.teacher.surname}`.trim(), slots: [] };
      for (const m of fits) e.slots.push({ date: iso, startMin: m });
      byTeacher.set(t.teacher.id, e);
    }
  }

  const ranked = [...byTeacher.entries()].sort(([a, ea], [b, eb]) => {
    const course = Number(teachesCourse.has(b)) - Number(teachesCourse.has(a));
    if (course) return course;
    const r = (rate(b) ?? -1) - (rate(a) ?? -1);
    if (r) return r;
    const first = (e: typeof ea) => `${e.slots[0].date}${String(e.slots[0].startMin).padStart(4, '0')}`;
    return first(ea).localeCompare(first(eb));
  });

  const describe = (id: string, slotIdx: number) => {
    const reasons: string[] = [];
    if (teachesCourse.has(id)) reasons.push('ведёт этот курс');
    const r = rate(id);
    if (r !== null) reasons.push(`конверсия пробных ${Math.round(r * 100)}%`);
    reasons.push(slotIdx === 0 ? 'ближайшее окно' : 'другое время');
    return reasons;
  };

  // One option per teacher first; if there are fewer than three teachers, add their next windows
  // on other days so the options differ meaningfully.
  const out: TrialOption[] = [];
  for (const [id, e] of ranked) {
    if (out.length === 3) break;
    out.push({ teacherId: id, teacherName: e.name, ...e.slots[0], reasons: describe(id, 0) });
  }
  for (const [id, e] of ranked) {
    for (const s of e.slots) {
      if (out.length === 3) break;
      if (out.some((o) => o.teacherId === id && o.date === s.date)) continue;
      out.push({ teacherId: id, teacherName: e.name, ...s, reasons: describe(id, 1) });
    }
  }
  return out;
}
