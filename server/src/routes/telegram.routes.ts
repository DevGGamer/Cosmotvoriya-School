import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../core/asyncHandler';
import { requireAuth, requireRole } from '../middleware/auth';
import { csrfProtection } from '../middleware/csrf';
import { validate } from '../middleware/validate';
import {
  createConnectLink,
  disconnectTelegram,
  getTelegramStatus,
  markTelegramPrompted,
  setTelegramTopics,
} from '../services/telegram.service';

/** Telegram bot from the cabinet: status, connect link, topics, disconnect (students and parents). */
export const telegramRouter = Router();

const topicsSchema = z.object({ topics: z.array(z.string().max(32)).max(10) });
const who = requireRole('STUDENT', 'PARENT', 'TEACHER');

telegramRouter.get('/', requireAuth, who, asyncHandler(async (req, res) => res.json(await getTelegramStatus(req.user!.id, req.user!.role))));

telegramRouter.post(
  '/connect',
  requireAuth,
  who,
  csrfProtection,
  validate({ body: topicsSchema }),
  asyncHandler(async (req, res) => res.json(await createConnectLink(req.user!.id, req.user!.role, req.body.topics))),
);

telegramRouter.put(
  '/topics',
  requireAuth,
  who,
  csrfProtection,
  validate({ body: topicsSchema }),
  asyncHandler(async (req, res) => res.json(await setTelegramTopics(req.user!.id, req.user!.role, req.body.topics))),
);

telegramRouter.post('/prompted', requireAuth, who, csrfProtection, asyncHandler(async (req, res) => res.json(await markTelegramPrompted(req.user!.id))));

telegramRouter.delete('/', requireAuth, who, csrfProtection, asyncHandler(async (req, res) => res.json(await disconnectTelegram(req.user!.id))));
