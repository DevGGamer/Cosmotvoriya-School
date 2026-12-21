import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { requireAuth, requireRole } from '../middleware/auth';
import { csrfProtection } from '../middleware/csrf';
import { validate } from '../middleware/validate';
import { createUserSchema, idParamSchema, updateUserSchema } from '../schemas/user.schema';
import {
  createUser,
  getUser,
  listUsers,
  removeUser,
  resetPassword,
  updateUser,
} from '../services/user.service';

export const userRouter = Router();

// Admin-only across the board.
userRouter.use(requireAuth, requireRole('ADMIN'));

userRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json(await listUsers());
  }),
);

userRouter.get(
  '/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await getUser(req.params.id));
  }),
);

userRouter.post(
  '/',
  csrfProtection,
  validate({ body: createUserSchema }),
  asyncHandler(async (req, res) => {
    res.status(201).json(await createUser(req.body));
  }),
);

userRouter.put(
  '/:id',
  csrfProtection,
  validate({ params: idParamSchema, body: updateUserSchema }),
  asyncHandler(async (req, res) => {
    res.json(await updateUser(req.params.id, req.body));
  }),
);

userRouter.delete(
  '/:id',
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await removeUser(req.params.id);
    res.json({ ok: true });
  }),
);

userRouter.post(
  '/:id/reset-password',
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    res.json(await resetPassword(req.params.id));
  }),
);
