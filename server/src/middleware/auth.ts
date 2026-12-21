import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { env, secureCookies } from '../config/env';
import { prisma } from '../lib/prisma';
import { asyncHandler } from '../core/asyncHandler';
import { ForbiddenError, UnauthorizedError } from '../core/AppError';

export interface AuthUser {
  id: string;
  login: string;
  role: Role;
}

/** JWT payload — auth identity + token version (for revocation). */
interface TokenPayload extends AuthUser {
  tv: number;
  /** Session id: «Выйти» revokes exactly this session (RevokedSession). */
  jti?: string;
  /** «Запомнить меня» was ticked at login: long-lived token + persistent cookie. */
  rm?: true;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/** Name of the httpOnly cookie holding the JWT. */
export const AUTH_COOKIE = 'gcc_token';

/** Session length when «Запомнить меня» is ticked. Revocation still works via tokenVersion. */
const REMEMBER_MS = 1000 * 60 * 60 * 24 * 30;
const DEFAULT_MS = 1000 * 60 * 60 * 24;

export function signToken(user: AuthUser & { tokenVersion: number }, remember = false): string {
  const payload: TokenPayload = { id: user.id, login: user.login, role: user.role, tv: user.tokenVersion };
  if (remember) payload.rm = true;
  const expiresIn = (remember ? '30d' : env.JWT_EXPIRES_IN) as unknown as jwt.SignOptions['expiresIn'];
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn, jwtid: randomUUID() });
}

/** Cookie options for the auth token — hardened against XSS/CSRF. */
export function authCookieOptions(remember = false) {
  return {
    httpOnly: true,
    secure: secureCookies,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: remember ? REMEMBER_MS : DEFAULT_MS, // ceiling; JWT exp is the real authority
  };
}

/** Whether the current (already verified) session was created with «Запомнить меня». */
export function isRememberedSession(req: Request): boolean {
  const token = req.cookies?.[AUTH_COOKIE];
  if (!token) return false;
  const decoded = jwt.decode(token) as TokenPayload | null;
  return decoded?.rm === true;
}

/**
 * Verify the JWT signature, then validate it against the DB: the user must still
 * exist and the token version must match (bumped on password change/reset → instant
 * revocation). Returns the FRESH role from the DB, so role changes take effect at once.
 */
async function readUser(req: Request): Promise<AuthUser | null> {
  const token = req.cookies?.[AUTH_COOKIE];
  if (!token) return null;
  let payload: TokenPayload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload & TokenPayload;
  } catch {
    return null;
  }
  if (!payload?.id) return null;
  const [user, revoked] = await Promise.all([
    prisma.user.findUnique({
      where: { id: payload.id },
      select: { id: true, login: true, role: true, tokenVersion: true },
    }),
    payload.jti ? prisma.revokedSession.findUnique({ where: { jti: payload.jti }, select: { jti: true } }) : null,
  ]);
  if (!user) return null; // deleted
  if (revoked) return null; // logged out («Выйти»)
  if (user.tokenVersion !== payload.tv) return null; // revoked (password change/reset)
  return { id: user.id, login: user.login, role: user.role };
}

/** Require a valid session. Attaches `req.user` (fresh from DB) or throws 401. */
export const requireAuth = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const user = await readUser(req);
  if (!user) throw new UnauthorizedError('Требуется авторизация');
  req.user = user;
  next();
});

/** Attach `req.user` if a valid session exists, but never block the request. */
export const optionalAuth = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const user = await readUser(req);
  if (user) req.user = user;
  next();
});

/** Require one of the given roles. Must run after `requireAuth`. */
export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) throw new UnauthorizedError('Требуется авторизация');
    if (!roles.includes(req.user.role)) throw new ForbiddenError('Недостаточно прав');
    next();
  };
}

/**
 * «Выйти»: revoke this very session on the server (a copied cookie stops working too),
 * not just drop the cookie in the browser. Expired revocations are swept on the way.
 */
export async function revokeSession(req: Request): Promise<void> {
  const token = req.cookies?.[AUTH_COOKIE];
  if (!token) return;
  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload;
  } catch {
    return; // invalid or expired — nothing to revoke
  }
  if (!payload.jti || !payload.exp) return;
  const expiresAt = new Date(payload.exp * 1000);
  await prisma.$transaction([
    prisma.revokedSession.upsert({ where: { jti: payload.jti }, create: { jti: payload.jti, expiresAt }, update: {} }),
    prisma.revokedSession.deleteMany({ where: { expiresAt: { lt: new Date() } } }),
  ]);
}
