import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { requireAuth } from '../middleware/auth';
import { csrfProtection } from '../middleware/csrf';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../schemas/user.schema';
import { listNotifications, unreadCount, markRead, markAllRead } from '../services/notification.service';

export const notificationRouter = Router();
notificationRouter.use(requireAuth);

notificationRouter.get('/', asyncHandler(async (req, res) => res.json(await listNotifications(req.user!.id))));
notificationRouter.get(
  '/unread-count',
  asyncHandler(async (req, res) => res.json({ count: await unreadCount(req.user!.id) })),
);
notificationRouter.post(
  '/read-all',
  csrfProtection,
  asyncHandler(async (req, res) => res.json(await markAllRead(req.user!.id))),
);
notificationRouter.post(
  '/:id/read',
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await markRead(req.user!.id, req.params.id))),
);
