import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { AUTH_COOKIE, authCookieOptions, isRememberedSession, requireAuth, signToken } from '../middleware/auth';
import { passwordChangeLimiter } from '../middleware/rateLimit';
import { csrfProtection } from '../middleware/csrf';
import { imageUpload } from '../middleware/upload';
import { validate } from '../middleware/validate';
import { updateProfileSchema, changePasswordSchema } from '../schemas/profile.schema';
import { getProfile, updateProfile, changePassword } from '../services/profile.service';

export const profileRouter = Router();

profileRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(await getProfile(req.user!.id));
  }),
);

profileRouter.put(
  '/',
  requireAuth,
  csrfProtection,
  imageUpload.single('avatar'),
  validate({ body: updateProfileSchema }),
  asyncHandler(async (req, res) => {
    res.json(await updateProfile(req.user!.id, req.body, req.file));
  }),
);

profileRouter.put(
  '/password',
  requireAuth,
  csrfProtection,
  passwordChangeLimiter,
  validate({ body: changePasswordSchema }),
  asyncHandler(async (req, res) => {
    const user = await changePassword(req.user!.id, req.body);
    // Re-issue the cookie with the new token version so this device stays logged in
    // (other sessions are invalidated by the version bump).
    const remember = isRememberedSession(req); // keep the device's «Запомнить меня» choice
    res.cookie(AUTH_COOKIE, signToken(user, remember), authCookieOptions(remember));
    res.json({ ok: true });
  }),
);
