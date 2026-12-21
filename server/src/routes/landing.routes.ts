import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { requireAuth, requireRole } from '../middleware/auth';
import { csrfProtection } from '../middleware/csrf';
import { validate } from '../middleware/validate';
import { keyParamSchema, landingUpdateSchema } from '../schemas/landing.schema';
import { listSections, upsertSection } from '../services/landing.service';

export const landingRouter = Router();

// Landing CMS — methodologist edits site content; admin too.
landingRouter.use(requireAuth, requireRole('ADMIN', 'METHODOLOGIST'));

landingRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json(await listSections());
  }),
);

landingRouter.put(
  '/:key',
  csrfProtection,
  validate({ params: keyParamSchema, body: landingUpdateSchema }),
  asyncHandler(async (req, res) => {
    res.json(await upsertSection(req.params.key, req.body));
  }),
);
