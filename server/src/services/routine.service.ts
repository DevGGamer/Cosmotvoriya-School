import { prisma } from '../lib/prisma';
import { logger } from '../lib/logger';
import { sendMail } from '../lib/mailer';
import { BRAND } from '../config/brand';
import { fmtDay, fmtMin, isDated, isSkipped, nextStart, schoolInstant, schoolNow } from '../lib/schoolTime';
import { notify, notifyMany, parentIdsOf } from './notification.service';
import { ensureLeadTask, staffToNotify } from './paymentWatch.service';
import { TASK_FIRST_CALL } from './lead.service';

/**
 * Этап 4 «Меньше рутины»: what the school no longer does by hand.
 *  - class reminders 24 h and 15 min before, to the student and the parents (with the room link);
 *  - a Friday report to parents: lessons, grades, achievements, next week's classes;
 *  - «пропал»: 7 days without study → a soft nudge to the student, 14 days → a churn-risk task
 *    for the manager.
 * Each send is claimed first in ReminderLog by a unique key, so restarts and overlapping runs
 * never send twice. Every notification also goes to Telegram if the user enabled that topic.
 */

export const TASK_CHURN = 'Риск оттока — ученик не занимается 2 недели';
const DAY_MS = 86_400_000;

/** Claim a one-time send. true = this call owns it. */
async function claim(key: string) {
  const res = await prisma.reminderLog.createMany({ data: [{ key }], skipDuplicates: true });
  return res.count === 1;
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

// ── Class reminders ──
export async function runClassReminders(at: Date = new Date()) {
  const now = schoolNow(at);
  const bookings = await prisma.classBooking.findMany({
    where: { OR: [{ kind: 'REGULAR' }, { kind: { in: ['TRIAL', 'ONCE'] }, date: { gte: now.day } }] },
    include: {
      course: { select: { title: true } },
      teacher: { select: { meetingUrl: true } },
      student: { select: { name: true } },
    },
  });
  let sent = 0;
  for (const b of bookings) {
    const day = nextStart(b, now);
    if (!day) continue;
    const startsAt = schoolInstant(day, b.startMin);
    const minutes = (startsAt.getTime() - at.getTime()) / 60_000;
    // 24 h window (skipped when the class was booked less than an hour ahead) and 15 min window.
    const which = minutes <= 20 && minutes > -5 ? '15' : minutes <= 24 * 60 && minutes > 60 ? '24' : null;
    if (!which) continue;
    const cancelled = await prisma.attendance.findFirst({
      where: { studentId: b.studentId, date: day, status: 'CANCELLED' },
      select: { id: true },
    });
    if (cancelled) continue;
    if (!(await claim(`cls${which}:${b.id}:${isoDay(day)}`))) continue;

    const when = which === '15' ? `через 15 минут, в ${fmtMin(b.startMin)}` : `${fmtDay(day)} в ${fmtMin(b.startMin)}`;
    const room = b.teacher.meetingUrl ? `\nСсылка на занятие: ${b.teacher.meetingUrl}` : '';
    const course = b.course.title + (b.kind === 'TRIAL' ? ' (пробное)' : '');
    await notify(b.studentId, {
      type: 'class_reminder',
      title: which === '15' ? 'Занятие через 15 минут' : `Занятие ${when}`,
      body: `${course}${room}`,
      link: '/dashboard',
    });
    await notifyMany(await parentIdsOf(b.studentId), {
      type: 'class_reminder',
      title: `${b.student.name}: занятие ${when}`,
      body: `${course}${room}`,
      link: `/dashboard/children/${b.studentId}`,
    });
    // Teacher: only the 15-minute nudge (a day-ahead note per class would be noise).
    if (which === '15') {
      await notify(b.teacherId, {
        type: 'class_reminder',
        title: `Через 15 минут: ${b.student.name}`,
        body: `${course} · ${fmtMin(b.startMin)}${b.teacher.meetingUrl ? `\nКомната: ${b.teacher.meetingUrl}` : ''}`,
        link: '/dashboard',
      });
    }
    sent++;
  }
  return { sent };
}

// ── Friday report to parents ──
export async function buildChildWeek(studentId: string, at: Date = new Date()) {
  const since = new Date(at.getTime() - 7 * DAY_MS);
  const [lessons, graded, achievements, bookings] = await Promise.all([
    prisma.lessonProgress.findMany({
      where: { studentId, completedAt: { gte: since } },
      select: { lesson: { select: { title: true } } },
    }),
    prisma.submissionFeedback.findMany({
      where: { submission: { studentId }, reviewedAt: { gte: since } },
      select: {
        grade: true,
        comments: true,
        submission: { select: { assignment: { select: { title: true, maxGrade: true } } } },
      },
    }),
    prisma.userAchievement.findMany({
      where: { userId: studentId, createdAt: { gte: since } },
      select: { achievement: { select: { name: true } } },
    }),
    prisma.classBooking.findMany({ where: { studentId }, include: { course: { select: { title: true } } } }),
  ]);
  // Next week: the 7 days after the report day.
  const now = schoolNow(at);
  const next = bookings
    .flatMap((b) => {
      if (isDated(b.kind)) return b.date && b.date > now.day && b.date.getTime() <= now.day.getTime() + 7 * DAY_MS ? [{ b, day: b.date }] : [];
      if (b.weekday == null) return [];
      const d = new Date(now.day);
      d.setUTCDate(d.getUTCDate() + (((b.weekday - now.weekday + 7) % 7) || 7));
      return isSkipped(b, d) ? [] : [{ b, day: d }];
    })
    .sort((x, y) => x.day.getTime() - y.day.getTime() || x.b.startMin - y.b.startMin);

  const firstComment = (c: unknown) => (Array.isArray(c) ? String(c[0] ?? '') : typeof c === 'string' ? c : '').slice(0, 140);
  return {
    lessons: lessons.map((l) => l.lesson.title),
    grades: graded.map((g) => ({
      title: g.submission.assignment.title,
      grade: g.grade,
      max: g.submission.assignment.maxGrade,
      comment: firstComment(g.comments),
    })),
    achievements: achievements.map((a) => a.achievement.name),
    nextClasses: next.map(({ b, day }) => `${fmtDay(day)}, ${fmtMin(b.startMin)} — ${b.course.title}`),
  };
}

const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10;
  const m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
};

export async function runWeeklyReports(at: Date = new Date(), force = false) {
  const now = schoolNow(at);
  // Friday (weekday 4) from 18:00 school time; the key keeps it to one report a week.
  if (!force && (now.weekday !== 4 || now.minutes < 18 * 60)) return { sent: 0 };
  const links = await prisma.parentStudent.findMany({
    include: {
      parent: { select: { id: true, email: true, name: true } },
      student: { select: { id: true, name: true } },
    },
  });
  let sent = 0;
  for (const l of links) {
    const w = await buildChildWeek(l.student.id, at);
    const empty = !w.lessons.length && !w.grades.length && !w.achievements.length && !w.nextClasses.length;
    if (empty) continue;
    if (!(await claim(`report:${l.parent.id}:${l.student.id}:${isoDay(now.day)}`))) continue;

    const head = `${w.lessons.length} ${plural(w.lessons.length, 'урок', 'урока', 'уроков')}, ${w.grades.length} ${plural(w.grades.length, 'оценка', 'оценки', 'оценок')}`;
    const lines = [
      w.lessons.length ? `Пройдено: ${w.lessons.join(', ')}` : 'На этой неделе новых уроков не было.',
      ...w.grades.map((g) => `Оценка «${g.title}»: ${g.grade}/${g.max}${g.comment ? ` — ${g.comment}` : ''}`),
      ...(w.achievements.length ? [`Достижения: ${w.achievements.join(', ')}`] : []),
      w.nextClasses.length ? `Занятия на следующей неделе:\n${w.nextClasses.map((c) => `• ${c}`).join('\n')}` : 'На следующей неделе занятий нет.',
    ];
    const body = lines.join('\n');
    await notify(l.parent.id, {
      type: 'weekly_report',
      title: `Неделя: ${l.student.name} — ${head}`,
      body,
      link: `/dashboard/children/${l.student.id}`,
    });
    if (l.parent.email) {
      await sendMail({
        to: l.parent.email,
        subject: `${BRAND}: неделя ${l.student.name} — ${head}`,
        text: `Здравствуйте, ${l.parent.name}!\n\n${body}\n\nПодробнее — в личном кабинете.`,
      });
    }
    sent++;
  }
  return { sent };
}

// ── «Пропал»: no study for 7 / 14 days ──
/** Students with full access and the day of their last study activity (lesson, homework, visit). */
export async function lastActivity() {
  const enrolled = await prisma.enrollment.findMany({
    where: { access: 'FULL' },
    select: { studentId: true, createdAt: true },
  });
  const ids = [...new Set(enrolled.map((e) => e.studentId))];
  if (!ids.length) return new Map<string, Date>();
  const [lp, sub, act] = await Promise.all([
    prisma.lessonProgress.groupBy({ by: ['studentId'], where: { studentId: { in: ids } }, _max: { completedAt: true } }),
    prisma.submission.groupBy({ by: ['studentId'], where: { studentId: { in: ids } }, _max: { submittedAt: true } }),
    prisma.userActivity.groupBy({ by: ['userId'], where: { userId: { in: ids } }, _max: { activityDate: true } }),
  ]);
  const last = new Map<string, Date>();
  const bump = (id: string, d: Date | null | undefined) => {
    if (d && (!last.has(id) || d > last.get(id)!)) last.set(id, d);
  };
  for (const e of enrolled) bump(e.studentId, e.createdAt);
  for (const r of lp) bump(r.studentId, r._max.completedAt);
  for (const r of sub) bump(r.studentId, r._max.submittedAt);
  for (const r of act) bump(r.userId, r._max.activityDate);
  return last;
}

/** Students idle for 14+ days — the manager's churn-risk list. */
export async function churnRisk(at: Date = new Date()) {
  const last = await lastActivity();
  const idle = [...last].filter(([, d]) => at.getTime() - d.getTime() >= 14 * DAY_MS);
  if (!idle.length) return [];
  const people = await prisma.user.findMany({
    where: { id: { in: idle.map(([id]) => id) } },
    select: { id: true, name: true, surname: true },
  });
  return people
    .map((p) => ({ id: p.id, name: `${p.name} ${p.surname}`.trim(), days: Math.floor((at.getTime() - last.get(p.id)!.getTime()) / DAY_MS) }))
    .sort((a, b) => b.days - a.days);
}

export async function runChurnWatch(at: Date = new Date()) {
  const last = await lastActivity();
  let nudged = 0;
  let flagged = 0;
  for (const [studentId, d] of last) {
    const days = Math.floor((at.getTime() - d.getTime()) / DAY_MS);
    const since = isoDay(d);
    if (days >= 7 && (await claim(`away7:${studentId}:${since}`))) {
      await notify(studentId, {
        type: 'come_back',
        title: 'Тебя ждёт следующий урок',
        body: 'Неделю не было уроков — загляни, планета курса ждёт исследователя.',
        link: '/dashboard',
      });
      nudged++;
    }
    if (days >= 14 && (await claim(`away14:${studentId}:${since}`))) {
      const task = await ensureLeadTask(studentId, TASK_CHURN);
      const u = await prisma.user.findUnique({ where: { id: studentId }, select: { name: true, surname: true } });
      await notifyMany(await staffToNotify(task.ownerId), {
        type: 'churn_risk',
        title: 'Риск оттока',
        body: `${u?.name ?? ''} ${u?.surname ?? ''}`.trim() + ` не занимается ${days} дн.`,
        link: `/dashboard/clients/${studentId}`,
      });
      flagged++;
    }
  }
  return { nudged, flagged };
}

/** Every 5 minutes: reminders; reports and churn checks are cheap and guarded by keys. */
// ── New lead not called in time → escalate ──
/**
 * A first-call task past its due time while the lead still sits in «Новые»: the lead's manager
 * (or every manager when nobody owns it) and the admins hear about it once.
 */
export async function runFirstCallWatch(at: Date = new Date()) {
  const late = await prisma.leadTask.findMany({
    where: { title: TASK_FIRST_CALL, done: false, dueAt: { lt: at }, lead: { status: 'NEW' } },
    include: { lead: { select: { id: true, name: true, phone: true, ownerId: true, createdAt: true } } },
  });
  let sent = 0;
  for (const t of late) {
    if (!(await claim(`firstcall:${t.id}`))) continue;
    const admins = await prisma.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
    const to = [...new Set([...(await staffToNotify(t.lead.ownerId)), ...admins.map((a) => a.id)])];
    const waited = Math.max(1, Math.round((at.getTime() - t.lead.createdAt.getTime()) / 60_000));
    await notifyMany(to, {
      type: 'lead_overdue',
      title: 'Заявке ещё не позвонили',
      body: `${t.lead.name}${t.lead.phone ? ' · ' + t.lead.phone : ''} — ждёт ${waited < 120 ? `${waited} мин` : `${Math.round(waited / 60)} ч`}`,
      link: '/dashboard/leads',
    });
    sent++;
  }
  return { sent };
}

export function startRoutines() {
  const tick = async () => {
    try {
      await runClassReminders();
      await runWeeklyReports();
      await runFirstCallWatch();
      const now = schoolNow();
      if (now.minutes >= 10 * 60 && now.minutes < 21 * 60) await runChurnWatch(); // not at night
    } catch (err) {
      logger.error({ err }, 'routines failed');
    }
  };
  setTimeout(() => void tick(), 45_000).unref();
  setInterval(() => void tick(), 5 * 60_000).unref();
}
