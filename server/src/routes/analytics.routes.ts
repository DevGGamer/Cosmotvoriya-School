import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { requireAuth, requireRole } from '../middleware/auth';
import { getCrmAnalytics } from '../services/analytics.service';

export const analyticsRouter = Router();

// CRM analytics — manager/admin only.
analyticsRouter.use(requireAuth, requireRole('ADMIN', 'MANAGER'));

analyticsRouter.get(
  '/crm',
  asyncHandler(async (_req, res) => res.json(await getCrmAnalytics())),
);
