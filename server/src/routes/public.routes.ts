import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { csrfProtection } from '../middleware/csrf';
import { leadLimiter } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import { leadSubmitSchema } from '../schemas/lead.schema';
import { getPublicLanding } from '../services/landing.service';
import { getPublicCourseBySlug, listPublicCourses } from '../services/course.service';
import { submitLead } from '../services/lead.service';
import { publicShowcase } from '../services/showcase.service';
import { z } from 'zod';

export const publicRouter = Router();

// Landing content (visible sections as a { key: content } map).
publicRouter.get(
  '/landing',
  asyncHandler(async (_req, res) => {
    res.json(await getPublicLanding());
  }),
);

// Published course cards (marketing facet only).
publicRouter.get(
  '/courses',
  asyncHandler(async (_req, res) => {
    res.json(await listPublicCourses());
  }),
);

publicRouter.get(
  '/courses/:slug',
  validate({ params: z.object({ slug: z.string().min(1) }) }),
  asyncHandler(async (req, res) => {
    res.json(await getPublicCourseBySlug(req.params.slug));
  }),
);

// Approved student projects (parent consent + methodologist) and parent reviews (manager).
publicRouter.get(
  '/showcase',
  asyncHandler(async (_req, res) => {
    res.json(await publicShowcase());
  }),
);

// Lead submission from the public site (rate-limited + CSRF + honeypot).
publicRouter.post(
  '/leads',
  leadLimiter,
  csrfProtection,
  validate({ body: leadSubmitSchema }),
  asyncHandler(async (req, res) => {
    res.status(201).json(await submitLead(req.body));
  }),
);
