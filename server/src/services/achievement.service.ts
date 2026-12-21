import type { AchievementTrigger } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { unlockPlanetSkin } from './planetSkin.service';
import { NotFoundError } from '../core/AppError';
import { slugify } from '../utils/slug';
import { getStreak } from './activity.service';
import { notify } from './notification.service';
import type { AchievementCreateInput, AchievementUpdateInput } from '../schemas/achievement.schema';

export interface EarnedAchievement {
  id: string;
  code: string;
  name: string;
  icon: string | null;
  coinsReward: number;
}

/** All active achievements with an `earned` flag for the given user (student view). */
export async function getMyAchievements(userId: string) {
  const [all, earned] = await Promise.all([
    prisma.achievement.findMany({ where: { active: true }, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] }),
    prisma.userAchievement.findMany({ where: { userId }, select: { achievementId: true, createdAt: true } }),
  ]);
  const earnedMap = new Map(earned.map((e) => [e.achievementId, e.createdAt]));
  const list = all.map((a) => ({
    id: a.id,
    code: a.code,
    name: a.name,
    description: a.description,
    icon: a.icon,
    triggerType: a.triggerType,
    threshold: a.threshold,
    planetSkin: a.planetSkin,
    earned: earnedMap.has(a.id),
    earnedAt: earnedMap.get(a.id) ?? null,
  }));
  return { total: all.length, earned: earned.length, achievements: list };
}

/** Current value of each measurable metric for a user. */
async function computeMetrics(userId: string): Promise<Record<AchievementTrigger, number>> {
  const [user, doneRows, assignmentsSubmitted, streak, graded, enrollments, projectsUploaded] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { level: true, coins: true } }),
    prisma.lessonProgress.findMany({ where: { studentId: userId }, select: { lessonId: true } }),
    prisma.submission.count({ where: { studentId: userId } }),
    getStreak(userId),
    prisma.submission.findMany({
      where: { studentId: userId, feedback: { isNot: null } },
      select: { feedback: { select: { grade: true } }, assignment: { select: { maxGrade: true } } },
    }),
    prisma.enrollment.findMany({
      where: { studentId: userId },
      select: { course: { select: { modules: { select: { lessons: { select: { id: true } } } } } } },
    }),
    prisma.project.count({ where: { studentId: userId } }),
  ]);

  const doneIds = new Set(doneRows.map((r) => r.lessonId));
  const perfectScores = graded.filter((s) => s.feedback && s.feedback.grade >= s.assignment.maxGrade).length;
  const coursesCompleted = enrollments.filter((e) => {
    const ids = e.course.modules.flatMap((m) => m.lessons.map((l) => l.id));
    return ids.length > 0 && ids.every((id) => doneIds.has(id));
  }).length;

  return {
    MANUAL: 0,
    LESSONS_COMPLETED: doneIds.size,
    COURSES_COMPLETED: coursesCompleted,
    ASSIGNMENTS_SUBMITTED: assignmentsSubmitted,
    PERFECT_SCORES: perfectScores,
    PROJECTS_UPLOADED: projectsUploaded,
    STREAK_DAYS: streak,
    LEVEL_REACHED: user?.level ?? 1,
    COINS_EARNED: user?.coins ?? 0,
  };
}

/**
 * Grant any auto-triggered achievements the user now qualifies for.
 * Idempotent; awards bonus coins; returns the newly earned ones for celebration.
 * Call after meaningful actions (lesson completed, homework submitted/graded, project uploaded).
 */
export async function evaluateAchievements(userId: string): Promise<EarnedAchievement[]> {
  const achievements = await prisma.achievement.findMany({
    where: { active: true, triggerType: { not: 'MANUAL' } },
  });
  if (achievements.length === 0) return [];

  const earned = new Set(
    (await prisma.userAchievement.findMany({ where: { userId }, select: { achievementId: true } })).map(
      (e) => e.achievementId,
    ),
  );
  const pending = achievements.filter((a) => !earned.has(a.id));
  if (pending.length === 0) return [];

  const metrics = await computeMetrics(userId);
  const newly: EarnedAchievement[] = [];
  let coinsBonus = 0;
  for (const a of pending) {
    if (metrics[a.triggerType] >= a.threshold) {
      try {
        await prisma.userAchievement.create({ data: { userId, achievementId: a.id } });
        coinsBonus += a.coinsReward;
        if (a.planetSkin) await unlockPlanetSkin(userId, a.planetSkin, 'ACHIEVEMENT');
        newly.push({ id: a.id, code: a.code, name: a.name, icon: a.icon, coinsReward: a.coinsReward });
      } catch {
        // unique violation under a race — already earned, ignore
      }
    }
  }
  if (coinsBonus > 0) {
    await prisma.user.update({ where: { id: userId }, data: { coins: { increment: coinsBonus } } });
  }
  for (const a of newly) {
    await notify(userId, {
      type: 'achievement',
      title: 'Новое достижение 🏆',
      body: a.coinsReward > 0 ? `${a.name} (+${a.coinsReward} монет)` : a.name,
      link: '/dashboard/achievements',
    });
  }
  return newly;
}

// ── Manual grant / revoke (admin/teacher) ──
export async function grantAchievementToUser(achievementId: string, userId: string) {
  const a = await prisma.achievement.findUnique({
    where: { id: achievementId },
    select: { id: true, coinsReward: true, planetSkin: true },
  });
  if (!a) throw new NotFoundError('Достижение не найдено');
  const existing = await prisma.userAchievement.findUnique({
    where: { userId_achievementId: { userId, achievementId } },
    select: { id: true },
  });
  if (existing) return { ok: true, already: true };
  await prisma.userAchievement.create({ data: { userId, achievementId } });
  if (a.planetSkin) await unlockPlanetSkin(userId, a.planetSkin, 'ACHIEVEMENT');
  if (a.coinsReward > 0)
    await prisma.user.update({ where: { id: userId }, data: { coins: { increment: a.coinsReward } } });
  return { ok: true, already: false };
}

export async function revokeAchievementFromUser(achievementId: string, userId: string) {
  const removed = await prisma.userAchievement.deleteMany({ where: { achievementId, userId } });
  // Take back the planet look it gave (not one the student bought in the shop).
  const a = await prisma.achievement.findUnique({ where: { id: achievementId }, select: { planetSkin: true } });
  if (removed.count && a?.planetSkin) {
    await prisma.userPlanetSkin.deleteMany({ where: { userId, skin: a.planetSkin, source: 'ACHIEVEMENT' } });
  }
  return { ok: true };
}

// ── Admin CRUD ──
async function uniqueCode(base: string): Promise<string> {
  const root = slugify(base);
  let code = root;
  let n = 1;
  // eslint-disable-next-line no-await-in-loop
  while (await prisma.achievement.findUnique({ where: { code }, select: { id: true } })) {
    code = `${root}-${n++}`;
  }
  return code;
}

export async function listAchievementsAdmin() {
  const items = await prisma.achievement.findMany({
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    include: { _count: { select: { users: true } } },
  });
  return items.map((a) => ({
    id: a.id,
    code: a.code,
    name: a.name,
    description: a.description,
    icon: a.icon,
    triggerType: a.triggerType,
    threshold: a.threshold,
    coinsReward: a.coinsReward,
    planetSkin: a.planetSkin,
    active: a.active,
    order: a.order,
    earnedCount: a._count.users,
  }));
}

export async function createAchievement(input: AchievementCreateInput) {
  const code = await uniqueCode(input.code || input.name);
  return prisma.achievement.create({
    data: {
      code,
      name: input.name,
      description: input.description || null,
      icon: input.icon || null,
      triggerType: input.triggerType,
      threshold: input.threshold,
      coinsReward: input.coinsReward,
      planetSkin: input.planetSkin ?? null,
      active: input.active,
      order: input.order,
    },
  });
}

export async function updateAchievement(id: string, input: AchievementUpdateInput) {
  try {
    return await prisma.achievement.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        ...(input.icon !== undefined ? { icon: input.icon || null } : {}),
        ...(input.triggerType !== undefined ? { triggerType: input.triggerType } : {}),
        ...(input.threshold !== undefined ? { threshold: input.threshold } : {}),
        ...(input.coinsReward !== undefined ? { coinsReward: input.coinsReward } : {}),
        ...(input.planetSkin !== undefined ? { planetSkin: input.planetSkin } : {}),
        ...(input.active !== undefined ? { active: input.active } : {}),
        ...(input.order !== undefined ? { order: input.order } : {}),
      },
    });
  } catch {
    throw new NotFoundError('Достижение не найдено');
  }
}

export async function deleteAchievement(id: string) {
  try {
    await prisma.achievement.delete({ where: { id } });
  } catch {
    throw new NotFoundError('Достижение не найдено');
  }
}
