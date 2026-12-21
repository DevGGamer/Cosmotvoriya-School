import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { requireAuth, requireRole } from '../middleware/auth';
import { csrfProtection } from '../middleware/csrf';
import { validate } from '../middleware/validate';
import { moderateSchema } from '../schemas/showcase.schema';
import { listModeration, moderateProject, moderateReview } from '../services/showcase.service';

/** What goes on the public site: students' projects (methodologist) and parents' reviews (manager). */
export const moderationRouter = Router();

moderationRouter.get(
  '/',
  requireAuth,
  requireRole('ADMIN', 'METHODOLOGIST', 'MANAGER'),
  asyncHandler(async (req, res) => res.json(await listModeration(req.user!.role))),
);

moderationRouter.patch(
  '/projects/:id',
  requireAuth,
  requireRole('ADMIN', 'METHODOLOGIST'),
  csrfProtection,
  validate({ body: moderateSchema }),
  asyncHandler(async (req, res) =>
    res.json(await moderateProject(req.params.id, req.body.status, req.body.note, req.user!.id)),
  ),
);

moderationRouter.patch(
  '/reviews/:id',
  requireAuth,
  requireRole('ADMIN', 'MANAGER'),
  csrfProtection,
  validate({ body: moderateSchema }),
  asyncHandler(async (req, res) => res.json(await moderateReview(req.params.id, req.body.status, req.user!.id))),
);
