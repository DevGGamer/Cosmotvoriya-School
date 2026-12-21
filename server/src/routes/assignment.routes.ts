import fs from 'node:fs/promises';
import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { BadRequestError } from '../core/AppError';
import { requireAuth, requireRole } from '../middleware/auth';
import { csrfProtection } from '../middleware/csrf';
import {
  MAX_SUBMISSION_FILES,
  docUpload,
  materialUpload,
  removeTempFilesAfter,
  submissionUpload,
} from '../middleware/upload';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../schemas/user.schema';
import {
  assignmentCreateSchema,
  assignmentUpdateSchema,
  feedbackCreateSchema,
  submissionCreateSchema,
  submissionReturnSchema,
} from '../schemas/assignment.schema';
import {
  createAssignment,
  deleteAssignment,
  getAssignmentForStudent,
  gradeSubmission,
  addReviewFile,
  deleteReviewFile,
  listSubmissionsForTeacher,
  returnSubmission,
  removeAssignmentFile,
  submitAssignment,
  updateAssignment,
  addAssignmentFile,
} from '../services/assignment.service';

const EDIT = requireRole('ADMIN', 'METHODOLOGIST');
const REVIEW = requireRole('ADMIN', 'TEACHER');

export const assignmentRouter = Router();

assignmentRouter.post(
  '/',
  requireAuth,
  EDIT,
  csrfProtection,
  validate({ body: assignmentCreateSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await createAssignment(req.body))),
);

assignmentRouter.get(
  '/:id',
  requireAuth,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await getAssignmentForStudent(req.user!.id, req.user!.role, req.params.id))),
);

assignmentRouter.put(
  '/:id',
  requireAuth,
  EDIT,
  csrfProtection,
  validate({ params: idParamSchema, body: assignmentUpdateSchema }),
  asyncHandler(async (req, res) => res.json(await updateAssignment(req.params.id, req.body))),
);

assignmentRouter.delete(
  '/:id',
  requireAuth,
  EDIT,
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await deleteAssignment(req.params.id, req.user!.role);
    res.json({ ok: true });
  }),
);

// Methodologist/admin: task materials — several files, one per request (temp file on disk).
assignmentRouter.post(
  '/:id/files',
  requireAuth,
  EDIT,
  csrfProtection,
  validate({ params: idParamSchema }),
  materialUpload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new BadRequestError('Файл не получен');
    try {
      res.status(201).json(await addAssignmentFile(req.params.id, req.file));
    } finally {
      await fs.rm(req.file.path, { force: true });
    }
  }),
);

assignmentRouter.delete(
  '/files/:id',
  requireAuth,
  EDIT,
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await removeAssignmentFile(req.params.id))),
);

assignmentRouter.post(
  '/:id/submit',
  requireAuth,
  requireRole('STUDENT'),
  csrfProtection,
  validate({ params: idParamSchema }),
  submissionUpload.array('files', MAX_SUBMISSION_FILES),
  removeTempFilesAfter,
  validate({ body: submissionCreateSchema }),
  asyncHandler(async (req, res) =>
    res.json(
      await submitAssignment(req.user!.id, req.params.id, req.body, (req.files as Express.Multer.File[]) ?? []),
    ),
  ),
);

export const submissionRouter = Router();

submissionRouter.get(
  '/review',
  requireAuth,
  REVIEW,
  asyncHandler(async (req, res) =>
    res.json(await listSubmissionsForTeacher(req.user!.id, req.user!.role === 'ADMIN')),
  ),
);

submissionRouter.post(
  '/:id/feedback',
  requireAuth,
  REVIEW,
  csrfProtection,
  validate({ params: idParamSchema, body: feedbackCreateSchema }),
  asyncHandler(async (req, res) =>
    res.json(await gradeSubmission(req.user!.id, req.user!.role, req.params.id, req.body)),
  ),
);

// Reviewer's files to the check (screenshots with marks, corrected files).
submissionRouter.post(
  '/:id/review-files',
  requireAuth,
  REVIEW,
  csrfProtection,
  docUpload.single('file'),
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new BadRequestError('Файл не получен');
    res.json(await addReviewFile(req.user!.id, req.user!.role, req.params.id, req.file));
  }),
);

submissionRouter.delete(
  '/review-files/:id',
  requireAuth,
  REVIEW,
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await deleteReviewFile(req.user!.id, req.user!.role, req.params.id))),
);

submissionRouter.post(
  '/:id/return',
  requireAuth,
  REVIEW,
  csrfProtection,
  validate({ params: idParamSchema, body: submissionReturnSchema }),
  asyncHandler(async (req, res) =>
    res.json(await returnSubmission(req.user!.id, req.user!.role, req.params.id, req.body.note)),
  ),
);
