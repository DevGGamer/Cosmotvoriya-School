import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { requireAuth, requireRole } from '../middleware/auth';
import { csrfProtection } from '../middleware/csrf';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../schemas/user.schema';
import {
  leadUpdateSchema,
  leadNoteSchema,
  leadTaskCreateSchema,
  leadTaskUpdateSchema,
  leadConvertSchema,
} from '../schemas/lead.schema';
import {
  deleteLead,
  listLeads,
  updateLead,
  getLead,
  addNote,
  deleteNote,
  addTask,
  setTaskDone,
  deleteTask,
  listLeadOwners,
  convertLead,
} from '../services/lead.service';

export const leadRouter = Router();

// Leads pipeline — manager works leads; admin too.
leadRouter.use(requireAuth, requireRole('ADMIN', 'MANAGER'));

leadRouter.get('/', asyncHandler(async (_req, res) => res.json(await listLeads())));
leadRouter.get('/owners', asyncHandler(async (_req, res) => res.json(await listLeadOwners())));

// Notes
leadRouter.post(
  '/:id/notes',
  csrfProtection,
  validate({ params: idParamSchema, body: leadNoteSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await addNote(req.params.id, req.body, req.user!.id))),
);
leadRouter.delete(
  '/notes/:id',
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await deleteNote(req.params.id))),
);

// Tasks / reminders
leadRouter.post(
  '/:id/tasks',
  csrfProtection,
  validate({ params: idParamSchema, body: leadTaskCreateSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await addTask(req.params.id, req.body))),
);
leadRouter.patch(
  '/tasks/:id',
  csrfProtection,
  validate({ params: idParamSchema, body: leadTaskUpdateSchema }),
  asyncHandler(async (req, res) => res.json(await setTaskDone(req.params.id, req.body.done ?? true))),
);
leadRouter.delete(
  '/tasks/:id',
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await deleteTask(req.params.id))),
);

leadRouter.post(
  '/:id/convert',
  csrfProtection,
  validate({ params: idParamSchema, body: leadConvertSchema }),
  asyncHandler(async (req, res) => res.json(await convertLead(req.params.id, req.body, req.user!.id))),
);

leadRouter.get(
  '/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await getLead(req.params.id))),
);
leadRouter.patch(
  '/:id',
  csrfProtection,
  validate({ params: idParamSchema, body: leadUpdateSchema }),
  asyncHandler(async (req, res) => res.json(await updateLead(req.params.id, req.body))),
);
leadRouter.delete(
  '/:id',
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    await deleteLead(req.params.id);
    res.json({ ok: true });
  }),
);
