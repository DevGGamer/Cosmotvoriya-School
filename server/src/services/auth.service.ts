import { prisma } from '../lib/prisma';
import { UnauthorizedError } from '../core/AppError';
import type { AuthUser } from '../middleware/auth';
import { logger } from '../lib/logger';
import { burnPasswordCheck, hashPassword, verifyPassword } from '../utils/password';

const GENERIC_ERROR = 'Неверный логин или пароль';

/**
 * Verify credentials. Generic error + always performing a password check
 * equalizes timing to mitigate user enumeration.
 */
export async function authenticate(
  login: string,
  password: string,
): Promise<AuthUser & { tokenVersion: number }> {
  const user = await prisma.user.findUnique({ where: { login } });

  if (!user) {
    await burnPasswordCheck(password); // same cost as a real check: missing and existing logins take equal time
    throw new UnauthorizedError(GENERIC_ERROR);
  }

  const { ok, needsRehash } = await verifyPassword(password, user.passwordHash);
  if (!ok) throw new UnauthorizedError(GENERIC_ERROR);

  // Old bcrypt hash (or argon2 with weaker settings): store a current one now that we know the
  // password. Only if the hash is still the one we checked — a password change in between wins.
  // tokenVersion stays: it is the same password, sessions remain valid.
  if (needsRehash) {
    try {
      await prisma.user.updateMany({
        where: { id: user.id, passwordHash: user.passwordHash },
        data: { passwordHash: await hashPassword(password) },
      });
    } catch (err) {
      logger.warn({ err, userId: user.id }, 'password rehash failed');
    }
  }

  return { id: user.id, login: user.login, role: user.role, tokenVersion: user.tokenVersion };
}
