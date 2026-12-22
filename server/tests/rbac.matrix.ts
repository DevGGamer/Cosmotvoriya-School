import type { Role } from '@prisma/client';
import type { Method } from './helpers/http';

/**
 * Access policy for EVERY API route. This table is the spec: a test fails when a
 * route exists in the app but is missing here (so new routes must be classified),
 * and when a role gets in where it should not (or is locked out where it should).
 *
 *   'public' — anyone, no session needed
 *   'auth'   — any signed-in user (object-level checks live in services: see IDOR tests)
 *   Role[]   — only these roles
 */
export type Access = 'public' | 'auth' | Role[];

const ADMIN: Role[] = ['ADMIN'];
const CONTENT: Role[] = ['ADMIN', 'METHODOLOGIST'];
const SALES: Role[] = ['ADMIN', 'METHODOLOGIST', 'MANAGER'];
const CRM: Role[] = ['ADMIN', 'MANAGER'];
const REVIEW: Role[] = ['ADMIN', 'TEACHER'];

export const MATRIX: Record<`${Method} ${string}`, Access> = {
  // ── system / public ──
  'GET /api/health': 'public',
  'GET /api/public/landing': 'public',
  'GET /api/public/courses': 'public',
  'GET /api/public/courses/:slug': 'public',
  'GET /api/public/showcase': 'public',
  'POST /api/public/leads': 'public',
  'GET /api/calendar/:file': 'public', // secret token in the URL

  // ── auth / profile ──
  'GET /api/auth/csrf': 'public',
  'POST /api/auth/login': 'public',
  'POST /api/auth/logout': 'public',
  'GET /api/auth/me': 'auth',
  'GET /api/profile': 'auth',
  'PUT /api/profile': 'auth',
  'PUT /api/profile/password': 'auth',

  // ── "me" ──
  'GET /api/me/courses': 'auth',
  'GET /api/user_course': 'auth',
  'GET /api/me/overview': 'auth',
  'GET /api/me/achievements': 'auth',
  'GET /api/me/progress': ['STUDENT'],
  'GET /api/me/children': ['PARENT'],
  'GET /api/me/children/:id': ['PARENT'],
  'POST /api/me/children/:id/renew': ['PARENT'],
  'GET /api/me/children/:id/reschedule-options': ['PARENT'],
  'POST /api/me/children/:id/reschedule': ['PARENT'],
  'DELETE /api/me/reschedule/:id': ['PARENT'],
  'POST /api/me/children/:id/projects/:projectId/showcase': ['PARENT'],
  'DELETE /api/me/children/:id/projects/:projectId/showcase': ['PARENT'],
  'GET /api/me/children/:id/reviews': ['PARENT'],
  'POST /api/me/children/:id/reviews': ['PARENT'],
  'GET /api/moderation': ['ADMIN', 'METHODOLOGIST', 'MANAGER'],
  'PATCH /api/moderation/projects/:id': ['ADMIN', 'METHODOLOGIST'],
  'PATCH /api/moderation/reviews/:id': ['ADMIN', 'MANAGER'],
  'GET /api/me/teacher-students': ['TEACHER'],
  'GET /api/teachers': ADMIN,

  // ── users (admin) ──
  'GET /api/users': ADMIN,
  'GET /api/users/:id': ADMIN,
  'POST /api/users': ADMIN,
  'PUT /api/users/:id': ADMIN,
  'DELETE /api/users/:id': ADMIN,
  'POST /api/users/:id/reset-password': ADMIN,

  // ── courses ──
  'GET /api/courses': SALES, // drafts, prices, review notes
  'GET /api/courses/:id': CONTENT, // full structure incl. drafts/internal notes
  'GET /api/courses/:id/roadmap': 'auth',
  'GET /api/courses/:id/assignments': CONTENT, // contains correct answers
  'GET /api/courses/:id/sales': SALES,
  'GET /api/courses/:id/lesson-plan': SALES,
  'POST /api/courses': CONTENT,
  'PUT /api/courses/:id': CONTENT,
  'DELETE /api/courses/:id': CONTENT,
  'POST /api/courses/:id/modules': CONTENT,
  'POST /api/courses/:id/modules/reorder': CONTENT,
  'POST /api/courses/:id/lesson-plan': CONTENT,
  'POST /api/courses/:id/icon': CONTENT,
  'GET /api/courses/:id/readiness': CONTENT,
  'POST /api/courses/:id/submit': CONTENT, // methodologist → «На проверке»
  'POST /api/courses/:id/publish': ADMIN, // only the admin publishes
  'POST /api/courses/:id/return': ADMIN,

  // ── modules / lessons ──
  'PUT /api/modules/:id': CONTENT,
  'DELETE /api/modules/:id': CONTENT,
  'POST /api/modules/:id/lessons': CONTENT,
  'POST /api/modules/:id/lessons/reorder': CONTENT,
  'GET /api/lessons/:id': 'auth',
  'POST /api/lessons/:id/complete': 'auth',
  'PUT /api/lessons/:id': CONTENT,
  'DELETE /api/lessons/:id': CONTENT,
  'POST /api/lessons/:id/video': CONTENT,
  'GET /api/lessons/:id/videos': CONTENT,
  'GET /api/lessons/:id/guide': ['ADMIN', 'METHODOLOGIST', 'TEACHER'],
  'PUT /api/lessons/:id/guide': CONTENT,
  'POST /api/lessons/:id/guide/files': CONTENT,
  'DELETE /api/lessons/guide-files/:id': CONTENT,

  // ── assignments / submissions ──
  'GET /api/assignments/:id': 'auth',
  'POST /api/assignments': CONTENT,
  'PUT /api/assignments/:id': CONTENT,
  'DELETE /api/assignments/:id': CONTENT,
  'POST /api/assignments/:id/files': CONTENT,
  'DELETE /api/assignments/files/:id': CONTENT,
  'POST /api/assignments/:id/submit': ['STUDENT'],
  'GET /api/submissions/review': REVIEW,
  'POST /api/submissions/:id/feedback': REVIEW,
  'POST /api/submissions/:id/return': REVIEW,
  'POST /api/submissions/:id/review-files': REVIEW,
  'DELETE /api/submissions/review-files/:id': REVIEW,

  // ── achievements / projects ──
  'GET /api/achievements': ADMIN,
  'POST /api/achievements': ADMIN,
  'PUT /api/achievements/:id': ADMIN,
  'DELETE /api/achievements/:id': ADMIN,
  'POST /api/achievements/:id/grant': ADMIN,
  'DELETE /api/achievements/:id/grant/:userId': ADMIN,
  'GET /api/projects': 'auth',
  'POST /api/projects': ['STUDENT'],
  'DELETE /api/projects/:id': ['STUDENT'],
  'GET /api/projects/planet-skins': ['STUDENT'],
  'PATCH /api/projects/:id/planet': ['STUDENT'],
  'PUT /api/projects/system': ['STUDENT'],
  // ── telegram bot (cabinet side) ──
  'GET /api/telegram': ['STUDENT', 'PARENT', 'TEACHER'],
  'POST /api/telegram/connect': ['STUDENT', 'PARENT', 'TEACHER'],
  'PUT /api/telegram/topics': ['STUDENT', 'PARENT', 'TEACHER'],
  'POST /api/telegram/prompted': ['STUDENT', 'PARENT', 'TEACHER'],
  'DELETE /api/telegram': ['STUDENT', 'PARENT', 'TEACHER'],
  'POST /api/schedule/bookings/:id/attendance': ['TEACHER', 'ADMIN', 'MANAGER'],
  'DELETE /api/schedule/bookings/:id/attendance': ['TEACHER', 'ADMIN', 'MANAGER'],

  // ── schedule ──
  'GET /api/schedule': 'auth',
  'GET /api/schedule/ical': 'auth',
  'POST /api/schedule/ical/rotate': 'auth',
  'GET /api/schedule/availability': ['TEACHER'],
  'PUT /api/schedule/availability': ['TEACHER'],
  'GET /api/schedule/trials': ['TEACHER'],
  'POST /api/schedule/bookings/:id/trial-outcome': REVIEW,
  'GET /api/schedule/availability/:id': CRM,
  'GET /api/schedule/teachers': CRM,
  'GET /api/schedule/students': CRM,
  'GET /api/schedule/day-availability': CRM,
  'GET /api/schedule/trial-suggestions': CRM,
  'GET /api/schedule/reschedule-requests': ['TEACHER', 'ADMIN', 'MANAGER'],
  'POST /api/schedule/reschedule-requests/:id/approve': ['TEACHER', 'ADMIN', 'MANAGER'],
  'POST /api/schedule/reschedule-requests/:id/decline': ['TEACHER', 'ADMIN', 'MANAGER'],
  'POST /api/schedule/bookings': CRM,
  'PATCH /api/schedule/bookings/:id': CRM,
  'DELETE /api/schedule/bookings/:id': CRM,

  // ── landing CMS ──
  'GET /api/landing': CONTENT,
  'PUT /api/landing/:key': CONTENT,

  // ── CRM: leads ──
  'GET /api/leads': CRM,
  'GET /api/leads/owners': CRM,
  'GET /api/leads/:id': CRM,
  'PATCH /api/leads/:id': CRM,
  'DELETE /api/leads/:id': CRM,
  'POST /api/leads/:id/notes': CRM,
  'DELETE /api/leads/notes/:id': CRM,
  'POST /api/leads/:id/tasks': CRM,
  'PATCH /api/leads/tasks/:id': CRM,
  'DELETE /api/leads/tasks/:id': CRM,
  'POST /api/leads/:id/convert': CRM,

  // ── CRM: clients / billing / messages ──
  'POST /api/clients/users/:id/reset-password': CRM, // student/parent only (see idor tests)
  'GET /api/clients': CRM,
  'GET /api/clients/:id': CRM,
  'GET /api/clients/:id/billing': CRM,
  'POST /api/clients/:id/packages': CRM,
  'POST /api/clients/:id/payments': CRM,
  'POST /api/clients/:id/attendance': CRM,
  'DELETE /api/clients/packages/:id': CRM,
  'DELETE /api/clients/payments/:id': CRM,
  'DELETE /api/clients/attendance/:id': CRM,
  'GET /api/clients/:id/messages': CRM,
  'GET /api/clients/:id/drafts': CRM,
  'POST /api/clients/:id/messages': CRM,
  'DELETE /api/clients/messages/:id': CRM,
  'POST /api/clients/enrollments/:id/unlock': CRM,
  'GET /api/analytics/crm': CRM,

  // ── platform survey («Как вам платформа?») ──
  'GET /api/platform-feedback/prompt': 'auth',
  'POST /api/platform-feedback': ['STUDENT', 'PARENT'],
  'POST /api/platform-feedback/later': ['STUDENT', 'PARENT'],
  'GET /api/platform-feedback/summary': ADMIN,

  // ── notifications ──
  'GET /api/notifications': 'auth',
  'GET /api/notifications/unread-count': 'auth',
  'POST /api/notifications/read-all': 'auth',
  'POST /api/notifications/:id/read': 'auth',

  // ── shop ──
  'GET /api/shop': 'auth',
  'GET /api/shop/my-redemptions': 'auth',
  'POST /api/shop/redeem/:id': 'auth',
  'GET /api/shop/items': ADMIN,
  'POST /api/shop/items': ADMIN,
  'PUT /api/shop/items/:id': ADMIN,
  'DELETE /api/shop/items/:id': ADMIN,
  'GET /api/shop/redemptions': ADMIN,
  'PATCH /api/shop/redemptions/:id': ADMIN,
};
