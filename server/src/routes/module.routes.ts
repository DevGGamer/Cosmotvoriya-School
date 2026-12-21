import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { requireAuth, requireRole } from '../middleware/auth';
import { csrfProtection } from '../middleware/csrf';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../schemas/user.schema';
import { lessonSchema, moduleSchema, reorderSchema } from '../schemas/course.schema';
import { addLesson, deleteModule, reorderLessons, updateModule } from '../services/course.service';

export const moduleRouter = Router();
moduleRouter.use(requireAuth, requireRole('ADMIN', 'METHODOLOGIST'), csrfProtection);

moduleRouter.put(
  '/:id',
  validate({ params: idParamSchema, body: moduleSchema }),
  asyncHandler(async (req, res) => res.json(await updateModule(req.params.id, req.body))),
);

moduleRouter.delete(
  '/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await deleteModule(req.params.id, req.user!.role);
    res.json({ ok: true });
  }),
);

moduleRouter.post(
  '/:id/lessons',
  validate({ params: idParamSchema, body: lessonSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await addLesson(req.params.id, req.body))),
);

moduleRouter.post(
  '/:id/lessons/reorder',
  validate({ params: idParamSchema, body: reorderSchema }),
  asyncHandler(async (req, res) => {
    await reorderLessons(req.params.id, req.body.ids);
    res.json({ ok: true });
  }),
);
