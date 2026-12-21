import { prisma } from '../lib/prisma';
import { BadRequestError, ConflictError, NotFoundError } from '../core/AppError';
import { notify, notifyMany } from './notification.service';
import type { ShopItemInput, RedemptionStatusInput } from '../schemas/shop.schema';
import { isFreeSkin } from '../config/planetSkins';
import { ownsPlanetSkin, unlockPlanetSkin } from './planetSkin.service';

// ── Student-facing ──
export function listShopItems() {
  return prisma.shopItem.findMany({
    where: { active: true },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
  });
}

export function listMyRedemptions(userId: string) {
  return prisma.redemption.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 30 });
}

/**
 * Redeem an item for coins. Race-safe: the balance and stock guards are atomic
 * conditional updates inside a transaction, so concurrent redeems can't overspend
 * coins or oversell stock.
 */
export async function redeemItem(userId: string, itemId: string) {
  const item = await prisma.shopItem.findUnique({ where: { id: itemId } });
  if (!item || !item.active) throw new NotFoundError('Товар недоступен');
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, surname: true } });
  if (!user) throw new NotFoundError('Пользователь не найден');

  const skin = item.planetSkin && !isFreeSkin(item.planetSkin) ? item.planetSkin : null;
  if (skin && (await ownsPlanetSkin(userId, skin))) throw new ConflictError('Этот вид планеты у вас уже есть');

  const coins = await prisma.$transaction(async (tx) => {
    // Decrement coins only if the balance is sufficient (atomic guard).
    const paid = await tx.user.updateMany({
      where: { id: userId, coins: { gte: item.cost } },
      data: { coins: { decrement: item.cost } },
    });
    if (paid.count === 0) throw new BadRequestError('Недостаточно монет');

    // Reserve one unit only if in stock (atomic guard, limited items only).
    if (item.stock != null) {
      const reserved = await tx.shopItem.updateMany({
        where: { id: item.id, stock: { gt: 0 } },
        data: { stock: { decrement: 1 } },
      });
      if (reserved.count === 0) throw new BadRequestError('Товар закончился');
    }

    // A planet look is unlocked right away; the unique (user, skin) row makes a double purchase
    // roll back with its coins.
    if (skin && !(await unlockPlanetSkin(userId, skin, 'SHOP', tx))) {
      throw new ConflictError('Этот вид планеты у вас уже есть');
    }
    await tx.redemption.create({
      data: { userId, itemId: item.id, itemName: item.name, cost: item.cost, status: skin ? 'FULFILLED' : 'PENDING' },
    });
    const u = await tx.user.findUnique({ where: { id: userId }, select: { coins: true } });
    return u?.coins ?? 0;
  });

  if (skin) return { ok: true, coins, planetSkin: skin };

  // Notify admins about the new redemption to fulfill (best-effort, outside the tx).
  const admins = await prisma.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
  await notifyMany(
    admins.map((a) => a.id),
    { type: 'shop_redeemed', title: 'Покупка в магазине', body: `${user.name} ${user.surname} → «${item.name}»`.trim(), link: '/dashboard/shop-admin' },
  );

  return { ok: true, coins };
}

// ── Admin ──
export function listShopItemsAdmin() {
  return prisma.shopItem
    .findMany({ orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], include: { _count: { select: { redemptions: true } } } })
    .then((items) => items.map((i) => ({ ...i, redeemedCount: i._count.redemptions, _count: undefined })));
}

const itemData = (input: ShopItemInput) => ({
  name: input.name,
  description: input.description || null,
  icon: input.icon || null,
  cost: input.cost,
  stock: input.stock ?? null,
  planetSkin: input.planetSkin ?? null,
  active: input.active,
  order: input.order,
});

export function createShopItem(input: ShopItemInput) {
  return prisma.shopItem.create({ data: itemData(input) });
}
export async function updateShopItem(id: string, input: ShopItemInput) {
  try {
    return await prisma.shopItem.update({ where: { id }, data: itemData(input) });
  } catch {
    throw new NotFoundError('Товар не найден');
  }
}
export async function deleteShopItem(id: string) {
  await prisma.shopItem.deleteMany({ where: { id } });
  return { ok: true };
}

export function listRedemptions() {
  return prisma.redemption.findMany({
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: { user: { select: { name: true, surname: true, login: true } } },
  });
}

export async function setRedemptionStatus(id: string, input: RedemptionStatusInput) {
  const r = await prisma.redemption.findUnique({ where: { id } });
  if (!r) throw new NotFoundError('Заявка не найдена');
  if (input.status === r.status) return { ok: true }; // repeat click — nothing to do

  // Only PENDING → FULFILLED | CANCELLED. A finished request is final: a refunded purchase
  // must not be handed out afterwards, and a handed-out one must not be refunded.
  if (input.status === 'PENDING') throw new ConflictError('Заявку нельзя вернуть в ожидание');

  // The conditional update is the lock: of N concurrent requests exactly one moves the
  // request out of PENDING, and only that one applies the side effects (refund, stock).
  const moved = await prisma.$transaction(async (tx) => {
    const res = await tx.redemption.updateMany({ where: { id, status: 'PENDING' }, data: { status: input.status } });
    if (res.count === 0) return false;
    if (input.status === 'CANCELLED') {
      await tx.user.updateMany({ where: { id: r.userId }, data: { coins: { increment: r.cost } } });
      // Put the reserved unit back for limited items (stock = null means unlimited).
      if (r.itemId) {
        await tx.shopItem.updateMany({ where: { id: r.itemId, stock: { not: null } }, data: { stock: { increment: 1 } } });
      }
    }
    return true;
  });

  if (!moved) {
    const current = await prisma.redemption.findUnique({ where: { id }, select: { status: true } });
    if (current?.status === input.status) return { ok: true }; // a concurrent click already did it
    throw new ConflictError('Заявка уже обработана');
  }
  if (input.status === 'FULFILLED') {
    await notify(r.userId, { type: 'shop_fulfilled', title: 'Награда выдана 🎁', body: r.itemName, link: '/dashboard/shop' });
  }
  return { ok: true };
}
