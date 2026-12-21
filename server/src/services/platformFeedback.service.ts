import type { Role } from '@prisma/client';
import {
  FEEDBACK_ALERT_RATING,
  FEEDBACK_EVERY_DAYS,
  FEEDBACK_FIRST_AFTER_DAYS,
  FEEDBACK_OPTIONS,
  FEEDBACK_SNOOZE_DAYS,
  feedbackRoles,
} from '../config/platformFeedback';
import { telegramRoles } from '../config/telegram';
import { ConflictError, ForbiddenError } from '../core/AppError';
import { prisma } from '../lib/prisma';
import { telegramEnabled } from '../lib/telegram';
import { notifyMany } from './notification.service';

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);

const ROLE_LABEL: Partial<Record<Role, string>> = { STUDENT: 'Ученик', PARENT: 'Родитель' };

/**
 * Should the cabinet ask «Как вам платформа?» now?
 * - students and parents only;
 * - FEEDBACK_FIRST_AFTER_DAYS have passed since the course started (the student's own course,
 *   or a child's for a parent; a trial does not count until it is unlocked);
 * - FEEDBACK_EVERY_DAYS have passed since the last answer, «Позже» is not in force;
 * - the Telegram offer is not pending (never two popups on one visit).
 */
/**
 * The survey is due: FEEDBACK_FIRST_AFTER_DAYS since the course started (the student's own course,
 * or a child's for a parent; a trial counts from its unlock) and FEEDBACK_EVERY_DAYS since the
 * user's last answer. Checked both for showing the window and for accepting an answer.
 */
async function surveyDue(userId: string, role: Role, db: Pick<typeof prisma, 'parentStudent' | 'enrollment' | 'platformFeedback'> = prisma) {
  const studentIds =
    role === 'STUDENT'
      ? [userId]
      : (await db.parentStudent.findMany({ where: { parentId: userId }, select: { studentId: true } })).map(
          (l) => l.studentId,
        );
  const [enrollments, last] = await Promise.all([
    db.enrollment.findMany({
      where: { studentId: { in: studentIds }, access: 'FULL' },
      select: { startDate: true, unlockedAt: true },
    }),
    db.platformFeedback.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
  ]);
  const started = enrollments.map((e) => (e.unlockedAt ?? e.startDate).getTime());
  if (started.length === 0 || Math.min(...started) > daysAgo(FEEDBACK_FIRST_AFTER_DAYS).getTime()) return false;
  if (last && last.createdAt > daysAgo(FEEDBACK_EVERY_DAYS)) return false;
  return true;
}

export async function getFeedbackPrompt(userId: string, role: Role) {
  const options = FEEDBACK_OPTIONS[role] ?? [];
  const no = { show: false, options };
  if (!feedbackRoles(role)) return no;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { feedbackSnoozeUntil: true, telegramPromptedAt: true },
  });
  if (!user) return no;
  if (user.feedbackSnoozeUntil && user.feedbackSnoozeUntil > new Date()) return no;

  const [due, tgLink] = await Promise.all([
    surveyDue(userId, role),
    prisma.telegramLink.findUnique({ where: { userId }, select: { userId: true } }),
  ]);
  if (!due) return no;
  const telegramPending = telegramEnabled() && telegramRoles(role) && !tgLink && !user.telegramPromptedAt;
  if (telegramPending) return no;

  return { show: true, options };
}

export async function snoozeFeedback(userId: string, role: Role) {
  if (!feedbackRoles(role)) throw new ForbiddenError('Опрос только для учеников и родителей');
  await prisma.user.update({
    where: { id: userId },
    data: { feedbackSnoozeUntil: new Date(Date.now() + FEEDBACK_SNOOZE_DAYS * DAY) },
  });
  return { ok: true };
}

export async function submitFeedback(
  userId: string,
  role: Role,
  input: { rating: number; liked: string[]; pain?: string },
) {
  if (!feedbackRoles(role)) throw new ForbiddenError('Опрос только для учеников и родителей');
  const allowed = new Set((FEEDBACK_OPTIONS[role] ?? []).map((o) => o.key));
  const liked = [...new Set(input.liked)].filter((k) => allowed.has(k));
  const pain = input.pain?.trim() || null;

  const saved = await prisma.$transaction(async (tx) => {
    // Per-user lock: two parallel answers (double click, two tabs) can't both pass the check.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'platform_feedback:' + userId}))`;
    // Same rule as the window: only when the survey is due (not «any time through the API»).
    if (!(await surveyDue(userId, role, tx))) throw new ConflictError('Спасибо, ответ уже получен');
    const row = await tx.platformFeedback.create({
      data: { userId, role, rating: input.rating, liked, pain },
      select: { id: true, createdAt: true },
    });
    await tx.user.update({ where: { id: userId }, data: { feedbackSnoozeUntil: null } });
    return row;
  });

  if (input.rating <= FEEDBACK_ALERT_RATING) {
    const admins = await prisma.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
    await notifyMany(
      admins.map((a) => a.id),
      {
        type: 'platform_feedback',
        title: `Низкая оценка платформы: ${input.rating} из 5 (${(ROLE_LABEL[role] ?? '').toLowerCase()})`,
        body: pain ?? undefined,
        link: '/dashboard/platform-feedback',
      },
    );
  }
  return { ok: true, id: saved.id };
}

/** Admin: averages, what people like, and the latest answers with their words. */
export async function getFeedbackSummary(filter: { role?: 'STUDENT' | 'PARENT'; days?: number }) {
  const where = {
    ...(filter.role ? { role: filter.role } : {}),
    ...(filter.days ? { createdAt: { gte: daysAgo(filter.days) } } : {}),
  };
  const [agg, byRating, rows, recent] = await Promise.all([
    prisma.platformFeedback.aggregate({ where, _avg: { rating: true }, _count: { _all: true } }),
    prisma.platformFeedback.groupBy({ by: ['rating'], where, _count: { _all: true } }),
    prisma.platformFeedback.findMany({ where, select: { role: true, liked: true } }),
    prisma.platformFeedback.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        role: true,
        rating: true,
        liked: true,
        pain: true,
        createdAt: true,
        user: { select: { id: true, name: true, surname: true } },
      },
    }),
  ]);

  const total = agg._count._all;
  const ratingCounts = [5, 4, 3, 2, 1].map((r) => ({
    rating: r,
    count: byRating.find((b) => b.rating === r)?._count._all ?? 0,
  }));

  // «Что удобно»: share of answers in that role that ticked the option.
  const likedStats = (['STUDENT', 'PARENT'] as const)
    .filter((r) => !filter.role || filter.role === r)
    .map((r) => {
      const ofRole = rows.filter((x) => x.role === r);
      return {
        role: r,
        answers: ofRole.length,
        options: (FEEDBACK_OPTIONS[r] ?? [])
          .map((o) => ({ key: o.key, label: o.label, count: ofRole.filter((x) => x.liked.includes(o.key)).length }))
          .sort((a, b) => b.count - a.count),
      };
    });

  const labelOf = (role: Role, key: string) => FEEDBACK_OPTIONS[role]?.find((o) => o.key === key)?.label ?? key;

  return {
    total,
    avgRating: agg._avg.rating ? Math.round(agg._avg.rating * 10) / 10 : null,
    ratingCounts,
    likedStats,
    recent: recent.map((f) => ({
      id: f.id,
      role: f.role.toLowerCase(),
      rating: f.rating,
      liked: f.liked.map((k) => labelOf(f.role, k)),
      pain: f.pain,
      createdAt: f.createdAt,
      user: { id: f.user.id, name: [f.user.name, f.user.surname].filter(Boolean).join(' ') },
    })),
    rules: { firstAfterDays: FEEDBACK_FIRST_AFTER_DAYS, everyDays: FEEDBACK_EVERY_DAYS, snoozeDays: FEEDBACK_SNOOZE_DAYS },
  };
}
