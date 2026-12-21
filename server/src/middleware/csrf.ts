import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { secureCookies } from '../config/env';
import { ForbiddenError } from '../core/AppError';

/**
 * Stateless double-submit CSRF protection. A random token is stored in a
 * JS-readable cookie; the client echoes it in the `x-csrf-token` header on every
 * state-changing request. Same-origin policy prevents cross-site readers.
 */
export const CSRF_COOKIE = 'gcc_csrf';
const CSRF_HEADER = 'x-csrf-token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function issueCsrfToken(res: Response): string {
  const token = randomBytes(32).toString('hex');
  res.cookie(CSRF_COOKIE, token, {
    httpOnly: false, // intentionally readable so client JS can echo it back
    secure: secureCookies,
    sameSite: 'lax',
    path: '/',
  });
  return token;
}

/** Constant-time comparison (no early exit that would leak how many chars matched). */
function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }
  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.get(CSRF_HEADER);
  if (!cookieToken || !headerToken || !safeEqual(cookieToken, headerToken)) {
    throw new ForbiddenError('Неверный или отсутствующий CSRF-токен');
  }
  next();
}
