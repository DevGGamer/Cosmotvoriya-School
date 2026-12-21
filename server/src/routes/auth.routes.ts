import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { validate } from '../middleware/validate';
import { authLimiter, loginAccountLimiter } from '../middleware/rateLimit';
import { AUTH_COOKIE, authCookieOptions, requireAuth, revokeSession, signToken } from '../middleware/auth';
import { csrfProtection, issueCsrfToken } from '../middleware/csrf';
import { loginSchema } from '../schemas/auth.schema';
import { authenticate } from '../services/auth.service';

export const authRouter = Router();

/** Issue a CSRF token (sets the readable cookie + returns it for the header). */
authRouter.get('/csrf', (_req, res) => {
  const csrfToken = issueCsrfToken(res);
  res.json({ csrfToken });
});

authRouter.post(
  '/login',
  authLimiter,
  csrfProtection,
  validate({ body: loginSchema }),
  loginAccountLimiter,
  asyncHandler(async (req, res) => {
    const user = await authenticate(req.body.login, req.body.password);
    const remember = req.body.remember === true;
    res.cookie(AUTH_COOKIE, signToken(user, remember), authCookieOptions(remember));
    // tokenVersion is an internal session-revocation counter — keep it out of the response DTO.
    const { tokenVersion: _tv, ...dto } = user;
    res.json({ user: dto });
  }),
);

authRouter.post(
  '/logout',
  csrfProtection,
  asyncHandler(async (req, res) => {
    await revokeSession(req);
    res.clearCookie(AUTH_COOKIE, { path: '/' });
    res.json({ ok: true });
  }),
);

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});
