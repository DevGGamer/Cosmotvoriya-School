import { prisma } from '../lib/prisma';
import { BadRequestError, NotFoundError, ValidationError } from '../core/AppError';
import { weakPasswordReason } from '../utils/passwordPolicy';
import { BUCKETS, IMAGE_MIMES, processImageToWebp, putObject, sniffMime } from '../lib/storage';
import { avatarUrl } from '../utils/dto';
import type { UpdateProfileInput, ChangePasswordInput } from '../schemas/profile.schema';
import { getStreak, trackActivity } from './activity.service';
import { hashPassword, verifyPassword } from '../utils/password';

/**
 * Change own password (verifies current). Bumps tokenVersion → invalidates all
 * existing sessions; the caller re-issues a fresh cookie so the current device stays in.
 */
export async function changePassword(userId: string, input: ChangePasswordInput) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true, login: true, name: true, surname: true, email: true },
  });
  if (!user) throw new NotFoundError('Пользователь не найден');
  const { ok } = await verifyPassword(input.currentPassword, user.passwordHash);
  if (!ok) throw new BadRequestError('Текущий пароль неверный');
  // The schema already rejected common passwords; here the ones built from this account's data.
  const weak = weakPasswordReason(input.newPassword, [user.login, user.name, user.surname, user.email]);
  if (weak) throw new ValidationError(weak);
  // A changed password also unlinks Telegram: the bot can issue new passwords, so a chat
  // linked by whoever had the account before must not survive the change.
  const [user2] = await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(input.newPassword), tokenVersion: { increment: 1 } },
      select: { id: true, login: true, role: true, tokenVersion: true },
    }),
    prisma.telegramLink.deleteMany({ where: { userId } }),
  ]);
  return user2;
}

export async function getProfile(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new NotFoundError('Пользователь не найден');

  await trackActivity(userId);

  const [achievements, streak, avatar] = await Promise.all([
    prisma.userAchievement.count({ where: { userId } }),
    getStreak(userId),
    avatarUrl(user.avatarKey),
  ]);

  return {
    user: {
      id: user.id,
      login: user.login,
      name: user.name,
      surname: user.surname,
      email: user.email,
      phone: user.phone,
      birthDate: user.birthDate,
      meetingUrl: user.meetingUrl,
      role: user.role.toLowerCase(),
      avatar,
    },
    stats: {
      achievements,
      streak,
      coins: user.coins,
      balance: user.balance,
      level: user.level,
    },
  };
}

export async function updateProfile(
  userId: string,
  data: UpdateProfileInput,
  avatarFile?: Express.Multer.File,
) {
  if (avatarFile) {
    const mime = sniffMime(avatarFile.buffer);
    if (!mime || !IMAGE_MIMES.has(mime)) {
      throw new BadRequestError('Неподдерживаемый формат изображения');
    }
    const webp = await processImageToWebp(avatarFile.buffer);
    const key = `${userId}/avatar.webp`;
    await putObject(BUCKETS.users, key, webp, 'image/webp');
    await prisma.user.update({ where: { id: userId }, data: { avatarKey: key } });
  }

  await prisma.user.update({
    where: { id: userId },
    data: {
      name: data.name,
      surname: data.surname,
      email: data.email ? data.email : null,
      phone: data.phone ? data.phone : null,
      birthDate: data.birthDate ? new Date(data.birthDate) : null,
      meetingUrl: data.meetingUrl ? data.meetingUrl : null,
    },
  });

  return getProfile(userId);
}
