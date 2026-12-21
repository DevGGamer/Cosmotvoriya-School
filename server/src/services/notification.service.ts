import { prisma } from '../lib/prisma';
import { logger } from '../lib/logger';
import { deliverToTelegram } from './telegram.service';

interface NotifyInput {
  type: string;
  title: string;
  body?: string | null;
  link?: string | null;
}

/** Create one in-app notification. Best-effort — never throws to the caller. */
export async function notify(userId: string, input: NotifyInput) {
  try {
    await prisma.notification.create({
      data: { userId, type: input.type, title: input.title, body: input.body ?? null, link: input.link ?? null },
    });
    // Mirror to Telegram when the user switched that topic on (fire-and-forget).
    void deliverToTelegram(userId, input);
  } catch (err) {
    logger.error({ err }, 'notify failed');
  }
}

/** Fan-out the same notification to many users. */
export async function notifyMany(userIds: string[], input: NotifyInput) {
  const ids = [...new Set(userIds)].filter(Boolean);
  if (ids.length === 0) return;
  try {
    await prisma.notification.createMany({
      data: ids.map((userId) => ({
        userId,
        type: input.type,
        title: input.title,
        body: input.body ?? null,
        link: input.link ?? null,
      })),
    });
    for (const id of ids) void deliverToTelegram(id, input);
  } catch (err) {
    logger.error({ err }, 'notifyMany failed');
  }
}

export function listNotifications(userId: string) {
  return prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 30 });
}

export function unreadCount(userId: string) {
  return prisma.notification.count({ where: { userId, read: false } });
}

export async function markRead(userId: string, id: string) {
  await prisma.notification.updateMany({ where: { id, userId }, data: { read: true } });
  return { ok: true };
}

export async function markAllRead(userId: string) {
  await prisma.notification.updateMany({ where: { userId, read: false }, data: { read: true } });
  return { ok: true };
}

/** Parents of a student (for notifying them about their child). */
export async function parentIdsOf(studentId: string): Promise<string[]> {
  const links = await prisma.parentStudent.findMany({ where: { studentId }, select: { parentId: true } });
  return links.map((l) => l.parentId);
}
