import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { requireAuth, requireRole } from '../middleware/auth';
import { csrfProtection } from '../middleware/csrf';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../schemas/user.schema';
import {
  packageCreateSchema,
  paymentCreateSchema,
  attendanceCreateSchema,
} from '../schemas/billing.schema';
import { messageSendSchema } from '../schemas/message.schema';
import { listClients, getClient360, unlockEnrollment, resetClientPassword } from '../services/client.service';
import {
  getClientBilling,
  createPackage,
  deletePackage,
  createPayment,
  deletePayment,
  createAttendance,
  deleteAttendance,
} from '../services/billing.service';
import { listMessages, sendMessage, deleteMessage, messageDrafts } from '../services/message.service';

export const clientRouter = Router();

// CRM client cards — manager works clients; admin too.
clientRouter.use(requireAuth, requireRole('ADMIN', 'MANAGER'));

// «Забыли пароль?» — the family asks the manager; only STUDENT/PARENT accounts.
clientRouter.post(
  '/users/:id/reset-password',
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await resetClientPassword(req.params.id))),
);

clientRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    res.json(await listClients(search));
  }),
);

// ── Billing (packages / payments / attendance) — literal-prefixed deletes first ──
clientRouter.delete(
  '/packages/:id',
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await deletePackage(req.params.id))),
);
clientRouter.delete(
  '/payments/:id',
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await deletePayment(req.params.id))),
);
clientRouter.delete(
  '/attendance/:id',
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await deleteAttendance(req.params.id))),
);
clientRouter.delete(
  '/messages/:id',
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await deleteMessage(req.params.id))),
);
clientRouter.post(
  '/enrollments/:id/unlock',
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await unlockEnrollment(req.params.id))),
);

clientRouter.get(
  '/:id/billing',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await getClientBilling(req.params.id))),
);
clientRouter.post(
  '/:id/packages',
  csrfProtection,
  validate({ params: idParamSchema, body: packageCreateSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await createPackage(req.params.id, req.body, req.user!.id))),
);
clientRouter.post(
  '/:id/payments',
  csrfProtection,
  validate({ params: idParamSchema, body: paymentCreateSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await createPayment(req.params.id, req.body, req.user!.id))),
);
clientRouter.post(
  '/:id/attendance',
  csrfProtection,
  validate({ params: idParamSchema, body: attendanceCreateSchema }),
  asyncHandler(async (req, res) =>
    res.status(201).json(await createAttendance(req.params.id, req.body, req.user!.id)),
  ),
);
clientRouter.get(
  '/:id/messages',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await listMessages(req.params.id))),
);
clientRouter.get(
  '/:id/drafts',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await messageDrafts(req.params.id))),
);
clientRouter.post(
  '/:id/messages',
  csrfProtection,
  validate({ params: idParamSchema, body: messageSendSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await sendMessage(req.params.id, req.body, req.user!.id))),
);

clientRouter.get(
  '/:id',
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await getClient360(req.params.id))),
);
