import { prisma } from '../lib/prisma';
import { logger } from '../lib/logger';
import { notify, notifyMany, parentIdsOf } from './notification.service';

/**
 * «Деньги сходятся» (UX audit, stage 3): who studies without a paid package, whose package is
 * about to run out, and the reminders that follow from it. Pure reads + idempotent writes, so
 * the periodic watch can run any number of times.
 */

/** Lessons left at which the parent is told to renew. */
export const LOW_LESSONS = 2;

export const TASK_UNPAID = 'Занимается без оплаты — оформить пакет';
export const TASK_LOW = 'Пакет заканчивается — предложить продление';
export const TASK_RENEW = 'Родитель просит продлить обучение';

/**
 * UNPAID — has weekly classes in the schedule but no lessons left in any package;
 * LOW — 1..LOW_LESSONS lessons left; OK — more left; NONE — no schedule and no lessons.
 */
export type PayState = 'OK' | 'LOW' | 'UNPAID' | 'NONE';
export interface PayStatus {
  remaining: number;
  scheduled: boolean;
  state: PayState;
}

export async function payStatuses(studentIds?: string[]): Promise<Map<string, PayStatus>> {
  const byStudent = studentIds ? { studentId: { in: studentIds } } : {};
  const [packages, regular] = await Promise.all([
    prisma.lessonPackage.findMany({ where: byStudent, select: { studentId: true, totalLessons: true, usedLessons: true } }),
    prisma.classBooking.groupBy({ by: ['studentId'], where: { ...byStudent, kind: 'REGULAR' }, _count: { _all: true } }),
  ]);
  const remaining = new Map<string, number>();
  for (const p of packages) {
    remaining.set(p.studentId, (remaining.get(p.studentId) ?? 0) + Math.max(0, p.totalLessons - p.usedLessons));
  }
  const scheduled = new Set(regular.map((r) => r.studentId));
  const ids = new Set([...(studentIds ?? []), ...remaining.keys(), ...scheduled]);
  const out = new Map<string, PayStatus>();
  for (const id of ids) {
    const left = remaining.get(id) ?? 0;
    const sched = scheduled.has(id);
    const state: PayState =
      sched && left === 0 ? 'UNPAID' : left > 0 && left <= LOW_LESSONS ? 'LOW' : left > 0 ? 'OK' : 'NONE';
    out.set(id, { remaining: left, scheduled: sched, state });
  }
  return out;
}

/**
 * Open task on the student's lead for its manager — created once while it stays open.
 * `created` is false when there is no lead or such an open task already exists.
 */
export async function ensureLeadTask(
  studentId: string,
  title: string,
): Promise<{ created: boolean; ownerId: string | null }> {
  const lead = await prisma.lead.findFirst({
    where: { studentId },
    orderBy: { createdAt: 'desc' },
    select: { id: true, ownerId: true },
  });
  if (!lead) return { created: false, ownerId: null };
  const open = await prisma.leadTask.findFirst({ where: { leadId: lead.id, title, done: false }, select: { id: true } });
  if (open) return { created: false, ownerId: lead.ownerId };
  await prisma.leadTask.create({ data: { leadId: lead.id, title, dueAt: new Date() } });
  return { created: true, ownerId: lead.ownerId };
}

export async function staffToNotify(ownerId: string | null): Promise<string[]> {
  if (ownerId) return [ownerId];
  const staff = await prisma.user.findMany({ where: { role: { in: ['MANAGER', 'ADMIN'] } }, select: { id: true } });
  return staff.map((s) => s.id);
}

const studentName = async (id: string) => {
  const u = await prisma.user.findUnique({ where: { id }, select: { name: true, surname: true } });
  return u ? `${u.name} ${u.surname}`.trim() : 'Ученик';
};

/**
 * A package dropped to LOW_LESSONS or fewer: tell the parents once (with a link to renew) and
 * give the manager a task. Topping back up (an attendance removed) re-arms the warning.
 */
export async function checkPackageLow(packageId: string) {
  const p = await prisma.lessonPackage.findUnique({
    where: { id: packageId },
    select: { id: true, studentId: true, totalLessons: true, usedLessons: true, lowNotifiedAt: true },
  });
  if (!p) return;
  const left = p.totalLessons - p.usedLessons;
  if (left > LOW_LESSONS) {
    if (p.lowNotifiedAt) await prisma.lessonPackage.update({ where: { id: p.id }, data: { lowNotifiedAt: null } });
    return;
  }
  if (left <= 0 || p.lowNotifiedAt) return;
  // Conditional claim: of concurrent callers only one sends the warning.
  const { count } = await prisma.lessonPackage.updateMany({
    where: { id: p.id, lowNotifiedAt: null },
    data: { lowNotifiedAt: new Date() },
  });
  if (count === 0) return;

  const name = await studentName(p.studentId);
  await notifyMany(await parentIdsOf(p.studentId), {
    type: 'package_low',
    title: `Осталось ${left} ${left === 1 ? 'занятие' : 'занятия'}`,
    body: `У ${name} заканчивается пакет занятий. Продлите обучение, чтобы занятия по расписанию продолжались.`,
    link: `/dashboard/children/${p.studentId}`,
  });
  const task = await ensureLeadTask(p.studentId, TASK_LOW);
  await notifyMany(await staffToNotify(task.ownerId), {
    type: 'package_low',
    title: 'Пакет заканчивается',
    body: `${name}: осталось ${left}`,
    link: `/dashboard/clients/${p.studentId}`,
  });
}

/** Periodic watch: UNPAID students get a manager task (once while it is open); low packages get warned. */
export async function runPaymentWatch() {
  const statuses = await payStatuses();
  for (const [studentId, st] of statuses) {
    if (st.state !== 'UNPAID') continue;
    // No lead to hang the task on → nothing to create; the red badge in «Клиенты» still shows it.
    const task = await ensureLeadTask(studentId, TASK_UNPAID);
    if (!task.created) continue; // notify once per open task, not every run
    for (const to of await staffToNotify(task.ownerId)) {
      await notify(to, {
        type: 'unpaid',
        title: 'Занимается без оплаты',
        body: `${await studentName(studentId)}: занятия в расписании, а оплаченных занятий нет`,
        link: `/dashboard/clients/${studentId}`,
      });
    }
  }
  const low = await prisma.lessonPackage.findMany({ where: { lowNotifiedAt: null }, select: { id: true, totalLessons: true, usedLessons: true } });
  for (const p of low) {
    const left = p.totalLessons - p.usedLessons;
    if (left > 0 && left <= LOW_LESSONS) await checkPackageLow(p.id);
  }
}

/** Starts the watch: shortly after boot, then every 6 hours. Errors are logged, never thrown. */
export function startPaymentWatch() {
  const run = () => runPaymentWatch().catch((err) => logger.error({ err }, 'payment watch failed'));
  setTimeout(run, 30_000).unref();
  setInterval(run, 6 * 60 * 60 * 1000).unref();
}
