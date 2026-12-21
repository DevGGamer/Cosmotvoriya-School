import type { User } from '@prisma/client';
import { BUCKETS, presignGet } from '../lib/storage';

/** Browser-reachable presigned avatar URL, or null if the user has no avatar. */
export async function avatarUrl(avatarKey: string | null): Promise<string | null> {
  if (!avatarKey) return null;
  try {
    return await presignGet(BUCKETS.users, avatarKey);
  } catch {
    return null;
  }
}

/** Safe user projection (never exposes passwordHash). */
export function publicUser(user: User) {
  return {
    id: user.id,
    login: user.login,
    name: user.name,
    surname: user.surname,
    email: user.email,
    phone: user.phone,
    birthDate: user.birthDate,
    role: user.role.toLowerCase(),
    level: user.level,
    coins: user.coins,
    balance: user.balance,
    createdAt: user.createdAt,
  };
}
