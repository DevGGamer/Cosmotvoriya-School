/**
 * Object-level access (IDOR): a user must never read or change another user's data
 * by putting a foreign id into the URL. Two "neighbours" per role — A and B — live in
 * separate courses; every test acts as A and aims at B's objects.
 */
import type { User } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, prisma, resetDb } from './helpers/db';
import {
  createBooking,
  createCourse,
  createNotification,
  createProject,
  createRedemption,
  createSubmission,
  enroll,
  linkParent,
} from './helpers/factories';
import { type Session, call, login, loginAs } from './helpers/http';

type CourseKit = Awaited<ReturnType<typeof createCourse>>;

let teacherA: User, teacherB: User, studentA: User, studentB: User, studentC: User, trialStudent: User;
let parentA: User, parentB: User;
let course1: CourseKit, course2: CourseKit, draft: CourseKit;
let as: Record<'teacherA' | 'studentA' | 'parentA' | 'trialStudent', Session>;

/** True when the JSON body mentions the id anywhere (shape-independent leak check). */
const mentions = (body: unknown, id: string) => JSON.stringify(body).includes(id);

beforeAll(async () => {
  await resetDb();
  [teacherA, teacherB] = [await createUser('TEACHER'), await createUser('TEACHER')];
  [studentA, studentB, studentC, trialStudent] = [
    await createUser('STUDENT'),
    await createUser('STUDENT'),
    await createUser('STUDENT'),
    await createUser('STUDENT'),
  ];
  [parentA, parentB] = [await createUser('PARENT'), await createUser('PARENT')];

  course1 = await createCourse(); // teacher A's course
  course2 = await createCourse(); // teacher B's course
  draft = await createCourse({ status: 'DRAFT' }); // nobody enrolled

  await enroll(studentA, course1.course.id, teacherA);
  await enroll(studentB, course2.course.id, teacherB);
  // Student C learns with A in course 1 and with B in course 2.
  await enroll(studentC, course1.course.id, teacherA);
  await enroll(studentC, course2.course.id, teacherB);
  await enroll(trialStudent, course1.course.id, teacherA, 'TRIAL');

  await linkParent(parentA, studentA);
  await linkParent(parentB, studentB);

  as = {
    teacherA: await login(teacherA),
    studentA: await login(studentA),
    parentA: await login(parentA),
    trialStudent: await login(trialStudent),
  };
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('student → foreign course content', () => {
  it('cannot open a lesson of a course they are not enrolled in', async () => {
    const res = await call(as.studentA, 'GET', `/api/lessons/${course2.lesson.id}`);
    expect(res.status).toBe(403);
  });

  it('cannot complete a lesson of a foreign course (no coins, no progress)', async () => {
    const res = await call(as.studentA, 'POST', `/api/lessons/${course2.lesson.id}/complete`);
    expect(res.status).toBe(403);
    const progress = await prisma.lessonProgress.count({ where: { studentId: studentA.id } });
    expect(progress).toBe(0);
  });

  it('cannot open the roadmap of a foreign course', async () => {
    const res = await call(as.studentA, 'GET', `/api/courses/${course2.course.id}/roadmap`);
    expect(res.status).toBe(403);
  });

  it('cannot read homework of a foreign course', async () => {
    const res = await call(as.studentA, 'GET', `/api/assignments/${course2.assignment.id}`);
    expect(res.status, 'GET /assignments/:id must check enrollment').toBe(403);
    expect(mentions(res.body, course2.assignment.description)).toBe(false);
  });

  it('cannot submit homework to a foreign course', async () => {
    const res = await call(as.studentA, 'POST', `/api/assignments/${course2.assignment.id}/submit`, {
      body: { codeContent: 'x' },
    });
    expect(res.status).toBe(403);
    expect(await prisma.submission.count({ where: { studentId: studentA.id } })).toBe(0);
  });

  it('cannot read the full structure of a course (drafts, internal notes, video keys)', async () => {
    const res = await call(as.studentA, 'GET', `/api/courses/${draft.course.id}`);
    expect(res.status, 'GET /courses/:id is the course-builder view').toBe(403);
    expect(mentions(res.body, draft.course.internalNotes!)).toBe(false);
  });
});

describe('homework visibility (legit access still works)', () => {
  const url = () => `/api/assignments/${course1.assignment.id}`;

  it('enrolled student and the course teacher can open it', async () => {
    expect((await call(as.studentA, 'GET', url())).status).toBe(200);
    expect((await call(as.teacherA, 'GET', url())).status).toBe(200);
  });

  it('a parent cannot open it directly', async () => {
    expect((await call(as.parentA, 'GET', url())).status).toBe(403);
  });

  it('a TRIAL student can neither open nor submit it', async () => {
    expect((await call(as.trialStudent, 'GET', url())).status).toBe(403);
    const res = await call(as.trialStudent, 'POST', `${url()}/submit`, { body: { codeContent: 'x' } });
    expect(res.status).toBe(403);
  });

  it("the teacher can grade own student's work in own course", async () => {
    const sub = await createSubmission(course1.assignment.id, studentC);
    const res = await call(as.teacherA, 'POST', `/api/submissions/${sub.id}/feedback`, { body: { grade: 90 } });
    expect(res.status).toBe(200);
    expect(await prisma.submissionFeedback.count({ where: { submissionId: sub.id } })).toBe(1);
  });
});

describe('student with TRIAL access', () => {
  it('cannot open lessons before the course is bought', async () => {
    const res = await call(as.trialStudent, 'GET', `/api/lessons/${course1.lesson.id}`);
    expect(res.status).toBe(403);
  });

  it('cannot complete lessons before the course is bought', async () => {
    const res = await call(as.trialStudent, 'POST', `/api/lessons/${course1.lesson.id}/complete`);
    expect(res.status).toBe(403);
  });
});

describe('student → other students', () => {
  it("cannot delete another student's project", async () => {
    const project = await createProject(studentB);
    const res = await call(as.studentA, 'DELETE', `/api/projects/${project.id}`);
    expect(res.status).toBe(403);
    expect(await prisma.project.findUnique({ where: { id: project.id } })).not.toBeNull();
  });

  it('sees only own projects', async () => {
    const own = await createProject(studentA);
    const foreign = await createProject(studentB);
    const res = await call(as.studentA, 'GET', '/api/projects');
    expect(res.status).toBe(200);
    expect(mentions(res.body, own.id)).toBe(true);
    expect(mentions(res.body, foreign.id)).toBe(false);
  });

  it("schedule shows only own classes, even with someone else's teacherId", async () => {
    const own = await createBooking(teacherA, studentA, course1.course.id);
    const foreign = await createBooking(teacherB, studentB, course2.course.id);
    const res = await call(as.studentA, 'GET', `/api/schedule?teacherId=${teacherB.id}`);
    expect(res.status).toBe(200);
    expect(mentions(res.body, own.id)).toBe(true);
    expect(mentions(res.body, foreign.id)).toBe(false);
  });
});

describe('parent → other families', () => {
  it("cannot open someone else's child", async () => {
    const res = await call(as.parentA, 'GET', `/api/me/children/${studentB.id}`);
    expect([403, 404]).toContain(res.status);
    expect(mentions(res.body, studentB.login)).toBe(false);
  });

  it('lists only own children', async () => {
    const res = await call(as.parentA, 'GET', '/api/me/children');
    expect(res.status).toBe(200);
    expect(mentions(res.body, studentA.id)).toBe(true);
    expect(mentions(res.body, studentB.id)).toBe(false);
  });

  it("schedule shows only own children's classes", async () => {
    const own = await createBooking(teacherA, studentA, course1.course.id);
    const foreign = await createBooking(teacherB, studentB, course2.course.id);
    const res = await call(as.parentA, 'GET', '/api/schedule');
    expect(res.status).toBe(200);
    expect(mentions(res.body, own.id)).toBe(true);
    expect(mentions(res.body, foreign.id)).toBe(false);
  });
});

describe('teacher → other teachers', () => {
  it("does not see another teacher's students in the review queue", async () => {
    const own = await createSubmission(course1.assignment.id, studentA);
    const foreign = await createSubmission(course2.assignment.id, studentB);
    const res = await call(as.teacherA, 'GET', '/api/submissions/review');
    expect(res.status).toBe(200);
    expect(mentions(res.body, own.id)).toBe(true);
    expect(mentions(res.body, foreign.id)).toBe(false);
  });

  it("cannot grade another teacher's student", async () => {
    const foreign = await createSubmission(course1.assignment.id, studentB);
    const res = await call(as.teacherA, 'POST', `/api/submissions/${foreign.id}/feedback`, { body: { grade: 100 } });
    expect(res.status).toBe(403);
    expect(await prisma.submissionFeedback.count({ where: { submissionId: foreign.id } })).toBe(0);
  });

  it("does not see a shared student's work from another teacher's course", async () => {
    const other = await createSubmission(course2.assignment.id, studentC);
    const res = await call(as.teacherA, 'GET', '/api/submissions/review');
    expect(res.status).toBe(200);
    expect(mentions(res.body, other.id), 'review queue must be scoped by course, not just by student').toBe(false);
  });

  it("cannot grade a shared student's work in another teacher's course", async () => {
    const other = await prisma.submission.findFirstOrThrow({
      where: { studentId: studentC.id, assignmentId: course2.assignment.id },
    });
    const res = await call(as.teacherA, 'POST', `/api/submissions/${other.id}/feedback`, { body: { grade: 1 } });
    expect(res.status, 'grading must check the teacher of THIS course').toBe(403);
    expect(await prisma.submissionFeedback.count({ where: { submissionId: other.id } })).toBe(0);
  });

  it("cannot set the outcome of another teacher's trial lesson", async () => {
    const trial = await createBooking(teacherB, studentB, course2.course.id, 'TRIAL');
    const res = await call(as.teacherA, 'POST', `/api/schedule/bookings/${trial.id}/trial-outcome`, {
      body: { outcome: 'MISSED', feedback: 'x' },
    });
    expect(res.status).toBe(403);
    const after = await prisma.classBooking.findUniqueOrThrow({ where: { id: trial.id } });
    expect(after.trialOutcome).toBe('PENDING');
  });

  it("does not list another teacher's trial lessons", async () => {
    const own = await createBooking(teacherA, trialStudent, course1.course.id, 'TRIAL');
    const foreign = await createBooking(teacherB, studentB, course2.course.id, 'TRIAL');
    const res = await call(as.teacherA, 'GET', '/api/schedule/trials');
    expect(res.status).toBe(200);
    expect(mentions(res.body, own.id)).toBe(true);
    expect(mentions(res.body, foreign.id)).toBe(false);
  });

  it("schedule ignores someone else's teacherId", async () => {
    const own = await createBooking(teacherA, studentA, course1.course.id);
    const foreign = await createBooking(teacherB, studentB, course2.course.id);
    const res = await call(as.teacherA, 'GET', `/api/schedule?teacherId=${teacherB.id}`);
    expect(res.status).toBe(200);
    expect(mentions(res.body, own.id)).toBe(true);
    expect(mentions(res.body, foreign.id)).toBe(false);
  });
});

describe('personal data of any user', () => {
  it("cannot mark someone else's notification as read; sees only own", async () => {
    const foreign = await createNotification(studentB);
    await call(as.studentA, 'POST', `/api/notifications/${foreign.id}/read`);
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: foreign.id } })).read).toBe(false);

    const list = await call(as.studentA, 'GET', '/api/notifications');
    expect(mentions(list.body, foreign.id)).toBe(false);
  });

  it('sees only own shop redemptions', async () => {
    const foreign = await createRedemption(studentB);
    const res = await call(as.studentA, 'GET', '/api/shop/my-redemptions');
    expect(res.status).toBe(200);
    expect(mentions(res.body, foreign.id)).toBe(false);
  });

  it('cannot raise own role, coins or session version through PUT /profile', async () => {
    const res = await call(as.studentA, 'PUT', '/api/profile', {
      body: { name: 'A', surname: 'B', role: 'ADMIN', coins: 999999, balance: 999999, tokenVersion: 42, login: 'admin' },
    });
    expect(res.status).toBeLessThan(500);
    const me = await prisma.user.findUniqueOrThrow({ where: { id: studentA.id } });
    expect(me).toMatchObject({ role: 'STUDENT', coins: 0, balance: 0, tokenVersion: 0, login: studentA.login });
  });

  it('calendar feed: unknown token is 404, own token never leaks other people\'s classes', async () => {
    expect((await call(null, 'GET', '/api/calendar/not-a-real-token.ics')).status).toBe(404);

    await createBooking(teacherB, studentB, course2.course.id);
    const tokenRes = await call(as.studentA, 'GET', '/api/schedule/ical');
    expect(tokenRes.status).toBe(200);
    const ics = await call(null, 'GET', `/api/calendar/${tokenRes.body.token}.ics`);
    expect(ics.status).toBe(200);
    expect(ics.text).toContain('BEGIN:VCALENDAR');
    expect(ics.text).not.toContain(course2.course.title);
  });
});

describe('manager password reset («Забыли пароль?»)', () => {
  it("resets a student's password: new one works once shown, old sessions are logged out", async () => {
    const manager = await loginAs('MANAGER');
    const student = await createUser('STUDENT');
    const oldSession = await login(student);

    const res = await call(manager, 'POST', `/api/clients/users/${student.id}/reset-password`);
    expect(res.status).toBe(200);
    expect(res.body.login).toBe(student.login);
    expect(res.body.newPassword).toMatch(/.{8,}/);

    expect((await call(oldSession, 'GET', '/api/auth/me')).status).toBe(401);
    expect((await call(await login(student, res.body.newPassword), 'GET', '/api/auth/me')).status).toBe(200);
  });

  it('cannot reset staff passwords — that stays with the admin', async () => {
    const manager = await loginAs('MANAGER');
    for (const role of ['ADMIN', 'MANAGER', 'METHODOLOGIST', 'TEACHER'] as const) {
      const staff = await createUser(role);
      const res = await call(manager, 'POST', `/api/clients/users/${staff.id}/reset-password`);
      expect(res.status).toBe(403);
      const after = await prisma.user.findUniqueOrThrow({ where: { id: staff.id } });
      expect(after.passwordHash).toBe(staff.passwordHash);
      expect(after.tokenVersion).toBe(staff.tokenVersion);
    }
  });
});
