import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { BadRequestError } from '../core/AppError';
import { requireAuth, requireRole } from '../middleware/auth';
import { csrfProtection } from '../middleware/csrf';
import { docUpload, imageUpload } from '../middleware/upload';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../schemas/user.schema';
import { courseCreateSchema, courseReturnSchema, courseUpdateSchema, moduleSchema, reorderSchema } from '../schemas/course.schema';
import {
  listCourses,
  getCourseWithStructure,
  createCourse,
  updateCourse,
  deleteCourse,
  addModule,
  reorderModules,
  getCourseSalesView,
  getLessonPlanUrl,
  uploadLessonPlan,
  uploadCourseIcon,
  getCourseRoadmap,
  courseReadinessProblems,
  submitCourseForReview,
  publishCourse,
  returnCourseForRework,
} from '../services/course.service';
import { listCourseAssignments } from '../services/assignment.service';

export const courseRouter = Router();

const EDIT = requireRole('ADMIN', 'METHODOLOGIST');
const SALES = requireRole('ADMIN', 'METHODOLOGIST', 'MANAGER');
const ADMIN = requireRole('ADMIN');

// All courses incl. drafts, prices and review notes — staff who work with the catalogue only.
courseRouter.get(
  '/',
  requireAuth,
  SALES,
  asyncHandler(async (req, res) => res.json(await listCourses(req.user!.role))),
);

// Full structure (drafts, internal notes, media keys) — course builder only.
courseRouter.get(
  '/:id',
  requireAuth,
  EDIT,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await getCourseWithStructure(req.params.id))),
);

courseRouter.get(
  '/:id/assignments',
  requireAuth,
  EDIT,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await listCourseAssignments(req.params.id))),
);

courseRouter.get(
  '/:id/roadmap',
  requireAuth,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await getCourseRoadmap(req.user!.id, req.params.id, req.user!.role))),

);

courseRouter.get(
  '/:id/sales',
  requireAuth,
  SALES,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await getCourseSalesView(req.params.id, req.user!.role))),
);

courseRouter.get(
  '/:id/lesson-plan',
  requireAuth,
  SALES,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await getLessonPlanUrl(req.params.id, req.user!.role))),
);

courseRouter.post(
  '/',
  requireAuth,
  EDIT,
  csrfProtection,
  validate({ body: courseCreateSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await createCourse(req.body, req.user!.id))),
);

courseRouter.put(
  '/:id',
  requireAuth,
  EDIT,
  csrfProtection,
  validate({ params: idParamSchema, body: courseUpdateSchema }),
  asyncHandler(async (req, res) => res.json(await updateCourse(req.params.id, req.body, req.user!.role))),
);

// ── Согласование публикации ──
courseRouter.get(
  '/:id/readiness',
  requireAuth,
  EDIT,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json({ problems: await courseReadinessProblems(req.params.id) })),
);

courseRouter.post(
  '/:id/submit',
  requireAuth,
  EDIT,
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await submitCourseForReview(req.params.id, req.user!.id))),
);

courseRouter.post(
  '/:id/publish',
  requireAuth,
  ADMIN,
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await publishCourse(req.params.id, req.user!.id))),
);

courseRouter.post(
  '/:id/return',
  requireAuth,
  ADMIN,
  csrfProtection,
  validate({ params: idParamSchema, body: courseReturnSchema }),
  asyncHandler(async (req, res) =>
    res.json(await returnCourseForRework(req.params.id, req.body.note, req.user!.id)),
  ),
);

courseRouter.delete(
  '/:id',
  requireAuth,
  EDIT,
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await deleteCourse(req.params.id, req.user!.role);
    res.json({ ok: true });
  }),
);

courseRouter.post(
  '/:id/modules',
  requireAuth,
  EDIT,
  csrfProtection,
  validate({ params: idParamSchema, body: moduleSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await addModule(req.params.id, req.body))),
);

courseRouter.post(
  '/:id/modules/reorder',
  requireAuth,
  EDIT,
  csrfProtection,
  validate({ params: idParamSchema, body: reorderSchema }),
  asyncHandler(async (req, res) => {
    await reorderModules(req.params.id, req.body.ids);
    res.json({ ok: true });
  }),
);

courseRouter.post(
  '/:id/lesson-plan',
  requireAuth,
  EDIT,
  csrfProtection,
  docUpload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new BadRequestError('Файл не получен');
    res.json(await uploadLessonPlan(req.params.id, req.file));
  }),
);

courseRouter.post(
  '/:id/icon',
  requireAuth,
  EDIT,
  csrfProtection,
  imageUpload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new BadRequestError('Файл не получен');
    res.json(await uploadCourseIcon(req.params.id, req.file));
  }),
);
