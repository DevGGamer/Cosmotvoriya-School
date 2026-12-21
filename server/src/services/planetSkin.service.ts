import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { ForbiddenError } from '../core/AppError';
import { REWARD_SKINS, isFreeSkin } from '../config/planetSkins';
import type { SystemStyleInput } from '../schemas/project.schema';

type Db = Prisma.TransactionClient | typeof prisma;

/** Looks the student may use (planet types, star styles, backdrops): free ones plus those bought or awarded. */
export async function ownedPlanetSkins(userId: string): Promise<string[]> {
  const rows = await prisma.userPlanetSkin.findMany({ where: { userId }, select: { skin: true } });
  const owned = new Set<string>(rows.map((r) => r.skin));
  return REWARD_SKINS.filter((s) => isFreeSkin(s) || owned.has(s));
}

/**
 * Where each locked type can be obtained, so the editor can say «в магазине · 150 монет» or
 * «за достижение «…»» instead of a bare lock.
 */
export async function planetSkinSources() {
  const [items, achievements] = await Promise.all([
    prisma.shopItem.findMany({ where: { active: true, planetSkin: { not: null } }, select: { id: true, planetSkin: true, cost: true } }),
    prisma.achievement.findMany({ where: { active: true, planetSkin: { not: null } }, select: { name: true, description: true, planetSkin: true } }),
  ]);
  const out: Record<string, { shop?: { itemId: string; cost: number }; achievement?: string; achievementHint?: string | null }> = {};
  for (const i of items) (out[i.planetSkin!] ??= {}).shop ??= { itemId: i.id, cost: i.cost };
  for (const a of achievements) {
    const o = (out[a.planetSkin!] ??= {});
    if (o.achievement) continue;
    o.achievement = a.name;
    o.achievementHint = a.description; // «Пройдено 10 уроков» says what to do, the name alone does not
  }
  return out;
}

export async function myPlanetSkins(userId: string) {
  const [owned, sources, user] = await Promise.all([
    ownedPlanetSkins(userId),
    planetSkinSources(),
    prisma.user.findUnique({ where: { id: userId }, select: { systemStar: true, systemBackdrop: true } }),
  ]);
  return { owned, sources, system: systemOf(user) };
}

/** Stored system look with the free defaults filled in. */
export const systemOf = (u: { systemStar: string | null; systemBackdrop: string | null } | null) => ({
  star: u?.systemStar ?? 'star',
  backdrop: u?.systemBackdrop ?? 'bg-space',
});

/** «Моя система» → Оформление: only looks the student owns. */
export async function setSystemStyle(userId: string, input: SystemStyleInput) {
  for (const key of [input.star, input.backdrop])
    if (!(await ownsPlanetSkin(userId, key))) throw new ForbiddenError('Этот стиль ещё закрыт: он есть в магазине или за достижение');
  const user = await prisma.user.update({
    where: { id: userId },
    data: { systemStar: input.star, systemBackdrop: input.backdrop },
    select: { systemStar: true, systemBackdrop: true },
  });
  return systemOf(user);
}

export async function ownsPlanetSkin(userId: string, skin: string, db: Db = prisma) {
  if (isFreeSkin(skin)) return true;
  return !!(await db.userPlanetSkin.findUnique({ where: { userId_skin: { userId, skin } }, select: { id: true } }));
}

/** Unlock a type for a student; repeat calls are no-ops. Returns whether it was new. */
export async function unlockPlanetSkin(userId: string, skin: string, source: 'SHOP' | 'ACHIEVEMENT' | 'GRANT', db: Db = prisma) {
  if (isFreeSkin(skin)) return false;
  const res = await db.userPlanetSkin.createMany({ data: [{ userId, skin, source }], skipDuplicates: true });
  return res.count === 1;
}
