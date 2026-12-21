import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma';
import { UnauthorizedError } from '../core/AppError';
import type { AuthUser } from '../middleware/auth';

const GENERIC_ERROR = 'Неверный логин или пароль';

/**
 * Verify credentials. Generic error + always performing a bcrypt operation
 * equalizes timing to mitigate user enumeration.
 */
/** Hash of a random string at the same cost (12) as real passwords — for unknown logins. */
const DUMMY_HASH = bcrypt.hashSync(`dummy-${Math.random()}`, 12);

export async function authenticate(
  login: string,
  password: string,
): Promise<AuthUser & { tokenVersion: number }> {
  const user = await prisma.user.findUnique({ where: { login } });

  if (!user) {
    await bcrypt.compare(password, DUMMY_HASH); // same cost as a real check: missing and existing logins take equal time
    throw new UnauthorizedError(GENERIC_ERROR);
  }

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) throw new UnauthorizedError(GENERIC_ERROR);

  return { id: user.id, login: user.login, role: user.role, tokenVersion: user.tokenVersion };
}
