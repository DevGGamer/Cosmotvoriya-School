import { prisma } from '../lib/prisma';

/** UTC day index (days since epoch) for a date. */
function dayNum(d: Date): number {
  return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 86_400_000);
}

function todayUtc(): Date {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()));
}

/** Record today's activity for streak tracking (idempotent). */
export async function trackActivity(userId: string): Promise<void> {
  const activityDate = todayUtc();
  await prisma.userActivity.upsert({
    where: { userId_activityDate: { userId, activityDate } },
    create: { userId, activityDate },
    update: {},
  });
}

/** Count consecutive active days ending today (or yesterday). */
export async function getStreak(userId: string): Promise<number> {
  const rows = await prisma.userActivity.findMany({
    where: { userId },
    orderBy: { activityDate: 'desc' },
    select: { activityDate: true },
  });
  if (rows.length === 0) return 0;

  const today = dayNum(new Date());
  let streak = 0;
  let expected = today;

  for (const { activityDate } of rows) {
    const dn = dayNum(activityDate);
    if (streak === 0) {
      // The streak is "current" only if the latest activity is today or yesterday.
      if (dn === today || dn === today - 1) {
        streak = 1;
        expected = dn - 1;
      } else {
        break;
      }
    } else if (dn === expected) {
      streak += 1;
      expected -= 1;
    } else if (dn < expected) {
      break; // gap — streak ended
    }
  }
  return streak;
}
