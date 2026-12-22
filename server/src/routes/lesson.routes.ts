import fs from 'node:fs/promises';
import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { BadRequestError } from '../core/AppError';
import { requireAuth, requireRole } from '../middleware/auth';
import { csrfProtection } from '../middleware/csrf';
import { materialUpload, videoUpload } from '../middleware/upload';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../schemas/user.schema';
import { lessonGuideSchema, lessonSchema } from '../schemas/course.schema';
import {
  completeLesson,
  deleteLesson,
  getLessonForStudent,
  getLessonVideoUrls,
  updateLesson,
  uploadLessonVideo,
} from '../services/course.service';
import { addGuideFile, getLessonGuide, removeGuideFile, saveLessonGuide } from '../services/lessonGuide.service';

export const lessonRouter = Router();
const EDIT = requireRole('ADMIN', 'METHODOLOGIST');

// ── Student ──
lessonRouter.get(
  '/:id',
  requireAuth,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await getLessonForStudent(req.user!.id, req.params.id))),
);

lessonRouter.post(
  '/:id/complete',
  requireAuth,
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await completeLesson(req.user!.id, req.params.id))),
);

// ── Methodologist / admin ──
lessonRouter.put(
  '/:id',
  requireAuth,
  EDIT,
  csrfProtection,
  validate({ params: idParamSchema, body: lessonSchema }),
  asyncHandler(async (req, res) => res.json(await updateLesson(req.params.id, req.body))),
);

lessonRouter.delete(
  '/:id',
  requireAuth,
  EDIT,
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await deleteLesson(req.params.id, req.user!.role);
    res.json({ ok: true });
  }),
);

// Teacher's guide: read by the teachers of the course, written by the methodologist.
lessonRouter.get(
  '/:id/guide',
  requireAuth,
  requireRole('ADMIN', 'METHODOLOGIST', 'TEACHER'),
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await getLessonGuide(req.user!.id, req.user!.role, req.params.id))),
);

lessonRouter.put(
  '/:id/guide',
  requireAuth,
  EDIT,
  csrfProtection,
  validate({ params: idParamSchema, body: lessonGuideSchema }),
  asyncHandler(async (req, res) => res.json(await saveLessonGuide(req.params.id, req.body.content))),
);

// Pictures and files of the guide: one per request, temp file on disk.
lessonRouter.post(
  '/:id/guide/files',
  requireAuth,
  EDIT,
  csrfProtection,
  validate({ params: idParamSchema }),
  materialUpload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new BadRequestError('Файл не получен');
    try {
      res.status(201).json(await addGuideFile(req.params.id, req.file));
    } finally {
      await fs.rm(req.file.path, { force: true });
    }
  }),
);

lessonRouter.delete(
  '/guide-files/:id',
  requireAuth,
  EDIT,
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await removeGuideFile(req.params.id))),
);

// Builder: watch the uploaded story / teaching videos.
lessonRouter.get(
  '/:id/videos',
  requireAuth,
  EDIT,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await getLessonVideoUrls(req.params.id))),
);

lessonRouter.post(
  '/:id/video',
  requireAuth,
  EDIT,
  csrfProtection,
  videoUpload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new BadRequestError('Файл не получен');
    const kind = req.query.kind === 'story' || req.body?.kind === 'story' ? 'story' : 'teaching';
    try {
      res.json(await uploadLessonVideo(req.params.id, req.file, kind));
    } finally {
      await fs.rm(req.file.path, { force: true }); // temp file from disk storage
    }
  }),
);
