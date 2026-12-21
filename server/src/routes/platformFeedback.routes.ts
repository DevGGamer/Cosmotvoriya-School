import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { requireAuth, requireRole } from '../middleware/auth';
import { csrfProtection } from '../middleware/csrf';
import { validate } from '../middleware/validate';
import { platformFeedbackQuerySchema, platformFeedbackSchema } from '../schemas/platformFeedback.schema';
import {
  getFeedbackPrompt,
  getFeedbackSummary,
  snoozeFeedback,
  submitFeedback,
} from '../services/platformFeedback.service';

/** «Как вам платформа?»: students and parents answer now and then, the admin reads the results. */
export const platformFeedbackRouter = Router();

const ASK = requireRole('STUDENT', 'PARENT');

platformFeedbackRouter.get(
  '/prompt',
  requireAuth,
  asyncHandler(async (req, res) => res.json(await getFeedbackPrompt(req.user!.id, req.user!.role))),
);

platformFeedbackRouter.post(
  '/',
  requireAuth,
  ASK,
  csrfProtection,
  validate({ body: platformFeedbackSchema }),
  asyncHandler(async (req, res) => res.json(await submitFeedback(req.user!.id, req.user!.role, req.body))),
);

platformFeedbackRouter.post(
  '/later',
  requireAuth,
  ASK,
  csrfProtection,
  asyncHandler(async (req, res) => res.json(await snoozeFeedback(req.user!.id, req.user!.role))),
);

platformFeedbackRouter.get(
  '/summary',
  requireAuth,
  requireRole('ADMIN'),
  validate({ query: platformFeedbackQuerySchema }),
  asyncHandler(async (req, res) => res.json(await getFeedbackSummary(req.query as never))),
);
