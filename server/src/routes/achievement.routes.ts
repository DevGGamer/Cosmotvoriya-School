import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { requireAuth, requireRole } from '../middleware/auth';
import { csrfProtection } from '../middleware/csrf';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../schemas/user.schema';
import {
  achievementCreateSchema,
  achievementUpdateSchema,
  grantSchema,
} from '../schemas/achievement.schema';
import {
  listAchievementsAdmin,
  createAchievement,
  updateAchievement,
  deleteAchievement,
  grantAchievementToUser,
  revokeAchievementFromUser,
} from '../services/achievement.service';

export const achievementRouter = Router();
const MANAGE = requireRole('ADMIN');

achievementRouter.get(
  '/',
  requireAuth,
  MANAGE,
  asyncHandler(async (_req, res) => res.json(await listAchievementsAdmin())),
);

achievementRouter.post(
  '/',
  requireAuth,
  MANAGE,
  csrfProtection,
  validate({ body: achievementCreateSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await createAchievement(req.body))),
);

achievementRouter.put(
  '/:id',
  requireAuth,
  MANAGE,
  csrfProtection,
  validate({ params: idParamSchema, body: achievementUpdateSchema }),
  asyncHandler(async (req, res) => res.json(await updateAchievement(req.params.id, req.body))),
);

achievementRouter.delete(
  '/:id',
  requireAuth,
  MANAGE,
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await deleteAchievement(req.params.id))),
);

// Manual award / revoke to a specific student.
achievementRouter.post(
  '/:id/grant',
  requireAuth,
  MANAGE,
  csrfProtection,
  validate({ params: idParamSchema, body: grantSchema }),
  asyncHandler(async (req, res) => res.json(await grantAchievementToUser(req.params.id, req.body.userId))),
);

achievementRouter.delete(
  '/:id/grant/:userId',
  requireAuth,
  MANAGE,
  csrfProtection,
  asyncHandler(async (req, res) => res.json(await revokeAchievementFromUser(req.params.id, req.params.userId))),
);
