import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { requireAuth, requireRole } from '../middleware/auth';
import { authRouter } from './auth.routes';
import { profileRouter } from './profile.routes';
import { userRouter } from './user.routes';
import { courseRouter } from './course.routes';
import { moduleRouter } from './module.routes';
import { lessonRouter } from './lesson.routes';
import { assignmentRouter, submissionRouter } from './assignment.routes';
import { achievementRouter } from './achievement.routes';
import { projectRouter } from './project.routes';
import { telegramRouter } from './telegram.routes';
import { scheduleRouter } from './schedule.routes';
import { calendarRouter } from './calendar.routes';
import { publicRouter } from './public.routes';
import { landingRouter } from './landing.routes';
import { leadRouter } from './lead.routes';
import { clientRouter } from './client.routes';
import { analyticsRouter } from './analytics.routes';
import { notificationRouter } from './notification.routes';
import { shopRouter } from './shop.routes';
import { moderationRouter } from './moderation.routes';
import { platformFeedbackRouter } from './platformFeedback.routes';
import { myReviews, proposeProject, submitReview, withdrawProject } from '../services/showcase.service';
import { reviewCreateSchema } from '../schemas/showcase.schema';
import { listTeachers } from '../services/user.service';
import { listMyCourses } from '../services/course.service';
import { getOverview } from '../services/overview.service';
import { getStudentProgress } from '../services/progress.service';
import { getMyAchievements } from '../services/achievement.service';
import { listMyChildren, getChildForParent, requestRenewal } from '../services/parent.service';
import { z } from 'zod';
import { csrfProtection } from '../middleware/csrf';
import { validate } from '../middleware/validate';

const renewRequestSchema = z.object({ message: z.string().max(1000).optional() });
import { listTeacherStudents } from '../services/teacher.service';
import { cancelReschedule, requestReschedule, rescheduleOptions } from '../services/reschedule.service';
import { rescheduleCreateSchema } from '../schemas/reschedule.schema';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

apiRouter.use('/public', publicRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/profile', profileRouter);
apiRouter.use('/users', userRouter);
apiRouter.use('/courses', courseRouter);
apiRouter.use('/modules', moduleRouter);
apiRouter.use('/lessons', lessonRouter);
apiRouter.use('/assignments', assignmentRouter);
apiRouter.use('/submissions', submissionRouter);
apiRouter.use('/achievements', achievementRouter);
apiRouter.use('/projects', projectRouter);
apiRouter.use('/telegram', telegramRouter);
apiRouter.use('/schedule', scheduleRouter);
apiRouter.use('/calendar', calendarRouter); // public iCal feed (token-auth in URL)
apiRouter.use('/landing', landingRouter);
apiRouter.use('/leads', leadRouter);
apiRouter.use('/clients', clientRouter);
apiRouter.use('/analytics', analyticsRouter);
apiRouter.use('/notifications', notificationRouter);
apiRouter.use('/shop', shopRouter);
apiRouter.use('/moderation', moderationRouter);
apiRouter.use('/platform-feedback', platformFeedbackRouter);

// Student's enrolled courses with progress (+ legacy alias).
const myCourses = asyncHandler(async (req, res) => res.json(await listMyCourses(req.user!.id)));
apiRouter.get('/me/courses', requireAuth, myCourses);
apiRouter.get('/user_course', requireAuth, myCourses);

// Role-specific dashboard summary.
apiRouter.get(
  '/me/overview',
  requireAuth,
  asyncHandler(async (req, res) => res.json(await getOverview(req.user!))),
);

// Student: own learning diary (totals, study days, grades, planets).
apiRouter.get(
  '/me/progress',
  requireAuth,
  requireRole('STUDENT'),
  asyncHandler(async (req, res) => res.json(await getStudentProgress(req.user!.id))),
);

apiRouter.get(
  '/me/achievements',
  requireAuth,
  asyncHandler(async (req, res) => res.json(await getMyAchievements(req.user!.id))),
);

// Parent: own children + per-child detail (ownership enforced in the service).
apiRouter.get(
  '/me/children',
  requireAuth,
  requireRole('PARENT'),
  asyncHandler(async (req, res) => res.json(await listMyChildren(req.user!.id))),
);
apiRouter.get(
  '/me/children/:id',
  requireAuth,
  requireRole('PARENT'),
  asyncHandler(async (req, res) => res.json(await getChildForParent(req.user!.id, req.params.id))),
);
apiRouter.post(
  '/me/children/:id/renew',
  requireAuth,
  requireRole('PARENT'),
  csrfProtection,
  validate({ body: renewRequestSchema }),
  asyncHandler(async (req, res) =>
    res.json(await requestRenewal(req.user!.id, req.params.id, req.body.message)),
  ),
);
// Parent: show a child's project on the school site (consent → methodologist moderation).
apiRouter.post(
  '/me/children/:id/projects/:projectId/showcase',
  requireAuth,
  requireRole('PARENT'),
  csrfProtection,
  asyncHandler(async (req, res) => res.json(await proposeProject(req.user!.id, req.params.id, req.params.projectId))),
);
apiRouter.delete(
  '/me/children/:id/projects/:projectId/showcase',
  requireAuth,
  requireRole('PARENT'),
  csrfProtection,
  asyncHandler(async (req, res) => res.json(await withdrawProject(req.user!.id, req.params.id, req.params.projectId))),
);
// Parent: review of the school (published after a manager approves it).
apiRouter.get(
  '/me/children/:id/reviews',
  requireAuth,
  requireRole('PARENT'),
  asyncHandler(async (req, res) => res.json(await myReviews(req.user!.id, req.params.id))),
);
apiRouter.post(
  '/me/children/:id/reviews',
  requireAuth,
  requireRole('PARENT'),
  csrfProtection,
  validate({ body: reviewCreateSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await submitReview(req.user!.id, req.params.id, req.body))),
);
// Parent: «Не сможем» — move one lesson to a free window of the teacher (confirmed by teacher/manager).
apiRouter.get(
  '/me/children/:id/reschedule-options',
  requireAuth,
  requireRole('PARENT'),
  asyncHandler(async (req, res) =>
    res.json(await rescheduleOptions(req.user!.id, req.params.id, String(req.query.bookingId ?? ''))),
  ),
);
apiRouter.post(
  '/me/children/:id/reschedule',
  requireAuth,
  requireRole('PARENT'),
  csrfProtection,
  validate({ body: rescheduleCreateSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await requestReschedule(req.user!.id, req.params.id, req.body))),
);
apiRouter.delete(
  '/me/reschedule/:id',
  requireAuth,
  requireRole('PARENT'),
  csrfProtection,
  asyncHandler(async (req, res) =>
    res.json(await cancelReschedule(req.user!.id, req.params.id)),
  ),
);

// Teacher: own students roster.
apiRouter.get(
  '/me/teacher-students',
  requireAuth,
  requireRole('TEACHER'),
  asyncHandler(async (req, res) => res.json(await listTeacherStudents(req.user!.id))),
);

// Admin: list teachers (used for course/teacher assignment).
apiRouter.get(
  '/teachers',
  requireAuth,
  requireRole('ADMIN'),
  asyncHandler(async (_req, res) => {
    res.json(await listTeachers());
  }),
);
