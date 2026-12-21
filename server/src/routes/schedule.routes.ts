import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { requireAuth, requireRole } from '../middleware/auth';
import { csrfProtection } from '../middleware/csrf';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../schemas/user.schema';
import { z } from 'zod';
import { markClassAttendance, unmarkClassAttendance } from '../services/billing.service';
import { decideReschedule, listRescheduleRequests } from '../services/reschedule.service';
import {
  availabilitySchema,
  bookingCreateSchema,
  bookingUpdateSchema,
  trialOutcomeSchema,
} from '../schemas/schedule.schema';
import {
  getAvailability,
  setAvailability,
  getWeek,
  getDayAvailability,
  suggestTrialSlots,
  createBooking,
  updateBooking,
  deleteBooking,
  getTeacherTrials,
  setTrialOutcome,
  listTeachersBrief,
  listStudentsBrief,
  ensureCalendarToken,
  rotateCalendarToken,
} from '../services/schedule.service';

export const scheduleRouter = Router();
const TEACH = requireRole('TEACHER');
const BOOK = requireRole('ADMIN', 'MANAGER');

/** Monday (UTC) of the given date as YYYY-MM-DD — fallback when ?week is absent. */
function mondayOf(d: Date): string {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x.toISOString().slice(0, 10);
}

// ── Teacher availability ──
scheduleRouter.get(
  '/availability',
  requireAuth,
  TEACH,
  asyncHandler(async (req, res) => res.json(await getAvailability(req.user!.id))),
);
scheduleRouter.put(
  '/availability',
  requireAuth,
  TEACH,
  csrfProtection,
  validate({ body: availabilitySchema }),
  asyncHandler(async (req, res) => res.json(await setAvailability(req.user!.id, req.body))),
);
scheduleRouter.get(
  '/availability/:id',
  requireAuth,
  BOOK,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await getAvailability(req.params.id))),
);

// ── Lists for the booking dialog (manager/admin) ──
scheduleRouter.get(
  '/teachers',
  requireAuth,
  BOOK,
  asyncHandler(async (_req, res) => res.json(await listTeachersBrief())),
);
scheduleRouter.get(
  '/students',
  requireAuth,
  BOOK,
  asyncHandler(async (_req, res) => res.json(await listStudentsBrief())),
);

// ── Week view (role-scoped) ──
scheduleRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const week = typeof req.query.week === 'string' ? req.query.week : mondayOf(new Date());
    const teacherId = typeof req.query.teacherId === 'string' ? req.query.teacherId : undefined;
    res.json(await getWeek(req.user!, week, teacherId));
  }),
);

// ── Private iCal subscription token (any authed user) ──
scheduleRouter.get(
  '/ical',
  requireAuth,
  asyncHandler(async (req, res) => res.json({ token: await ensureCalendarToken(req.user!.id) })),
);
scheduleRouter.post(
  '/ical/rotate',
  requireAuth,
  csrfProtection,
  asyncHandler(async (req, res) => res.json({ token: await rotateCalendarToken(req.user!.id) })),
);

// ── Day availability: all teachers + free slots on a date (manager booking) ──
scheduleRouter.get(
  '/day-availability',
  requireAuth,
  BOOK,
  asyncHandler(async (req, res) => {
    const date = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : mondayOf(new Date());
    const dur = req.query.durationMin ? Math.max(15, Math.min(480, Number(req.query.durationMin))) : 60;
    res.json(await getDayAvailability(date, dur));
  }),
);

// ── Parents' requests to move a lesson: the teacher (own) or a manager decides ──
const DECIDE = requireRole('TEACHER', 'ADMIN', 'MANAGER');
scheduleRouter.get(
  '/reschedule-requests',
  requireAuth,
  DECIDE,
  asyncHandler(async (req, res) => res.json(await listRescheduleRequests(req.user!))),
);
scheduleRouter.post(
  '/reschedule-requests/:id/approve',
  requireAuth,
  DECIDE,
  csrfProtection,
  asyncHandler(async (req, res) => res.json(await decideReschedule(req.user!, req.params.id, true))),
);
scheduleRouter.post(
  '/reschedule-requests/:id/decline',
  requireAuth,
  DECIDE,
  csrfProtection,
  asyncHandler(async (req, res) => res.json(await decideReschedule(req.user!, req.params.id, false))),
);

// ── Three suggested trial options (teacher + time) for the manager ──
scheduleRouter.get(
  '/trial-suggestions',
  requireAuth,
  BOOK,
  asyncHandler(async (req, res) => {
    const courseId = typeof req.query.courseId === 'string' && req.query.courseId ? req.query.courseId : undefined;
    const dur = req.query.durationMin ? Math.max(15, Math.min(480, Number(req.query.durationMin) || 60)) : 60;
    res.json(await suggestTrialSlots({ courseId, durationMin: dur }));
  }),
);

// ── Trial lessons (teacher sets outcome + feedback) ──
scheduleRouter.get(
  '/trials',
  requireAuth,
  TEACH,
  asyncHandler(async (req, res) => res.json(await getTeacherTrials(req.user!.id))),
);
scheduleRouter.post(
  '/bookings/:id/trial-outcome',
  requireAuth,
  requireRole('TEACHER', 'ADMIN'),
  csrfProtection,
  validate({ params: idParamSchema, body: trialOutcomeSchema }),
  asyncHandler(async (req, res) =>
    res.json(await setTrialOutcome(req.params.id, req.user!.id, req.body, req.user!.role === 'ADMIN')),
  ),
);

// One-click attendance from the teacher's «Сегодня» (regular classes).
scheduleRouter.post(
  '/bookings/:id/attendance',
  requireAuth,
  requireRole('TEACHER', 'ADMIN', 'MANAGER'),
  csrfProtection,
  validate({ params: idParamSchema, body: z.object({ status: z.enum(['ATTENDED', 'MISSED']) }) }),
  asyncHandler(async (req, res) => res.json(await markClassAttendance(req.params.id, req.user!, req.body.status))),
);
scheduleRouter.delete(
  '/bookings/:id/attendance',
  requireAuth,
  requireRole('TEACHER', 'ADMIN', 'MANAGER'),
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await unmarkClassAttendance(req.params.id, req.user!))),
);

// ── Bookings (manager/admin) ──
scheduleRouter.post(
  '/bookings',
  requireAuth,
  BOOK,
  csrfProtection,
  validate({ body: bookingCreateSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await createBooking(req.body, req.user!.id))),
);
scheduleRouter.patch(
  '/bookings/:id',
  requireAuth,
  BOOK,
  csrfProtection,
  validate({ params: idParamSchema, body: bookingUpdateSchema }),
  asyncHandler(async (req, res) => res.json(await updateBooking(req.params.id, req.body))),
);
scheduleRouter.delete(
  '/bookings/:id',
  requireAuth,
  BOOK,
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await deleteBooking(req.params.id))),
);
