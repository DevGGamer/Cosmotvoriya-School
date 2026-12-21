import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, prisma, resetDb } from './helpers/db';
import { call, login, loginAs } from './helpers/http';
import { createCourse, enroll } from './helpers/factories';

/**
 * Fixes from the pre-launch security audit (12.2026): links are http(s) only, «Выйти» ends the
 * session on the server, password changes cut off Telegram and old sessions, the calendar link
 * can be replaced, student data can't be wiped by a methodologist, the map lock holds on the
 * server, quizzes have limited attempts, graded work is final, grades stay within the maximum.
 */
beforeAll(resetDb);
afterAll(() => prisma.$disconnect());

describe('links accept only http(s)', () => {
  it('a project link with javascript: is refused, https is accepted', async () => {
    const s = await loginAs('STUDENT');
    const bad = await call(s, 'POST', '/api/projects', { body: { title: 'X', linkUrl: 'javascript:alert(document.cookie)//' } });
    expect(bad.status).toBe(422);
    const ok = await call(s, 'POST', '/api/projects', { body: { title: 'X', linkUrl: 'https://scratch.mit.edu/projects/1' } });
    expect(ok.status).toBe(201);
  });

  it('a teacher meeting link with javascript: is refused', async () => {
    const s = await loginAs('TEACHER');
    const res = await call(s, 'PUT', '/api/profile', {
      body: { name: 'A', surname: 'B', meetingUrl: 'javascript:fetch("/api/users")' },
    });
    expect(res.status).toBe(422);
  });
});

describe('sessions', () => {
  it('«Выйти» revokes the session: the same cookie no longer works', async () => {
    const s = await loginAs('STUDENT');
    expect((await call(s, 'GET', '/api/auth/me')).status).toBe(200);
    expect((await call(s, 'POST', '/api/auth/logout')).status).toBe(200);
    expect((await call(s, 'GET', '/api/auth/me')).status).toBe(401);
  });

  it('a password set by the admin logs the user out everywhere; a short one is refused', async () => {
    const user = await createUser('STUDENT');
    const userS = await login(user);
    const adminS = await loginAs('ADMIN');
    expect((await call(adminS, 'PUT', `/api/users/${user.id}`, { body: { password: 'short' } })).status).toBe(422);
    expect((await call(adminS, 'PUT', `/api/users/${user.id}`, { body: { password: 'brand-new-pass-1' } })).status).toBe(200);
    expect((await call(userS, 'GET', '/api/auth/me')).status).toBe(401);
  });

  it('changing one\'s password removes the Telegram link (the bot can issue passwords)', async () => {
    const user = await createUser('PARENT');
    await prisma.telegramLink.create({ data: { userId: user.id, chatId: '777' } });
    const s = await login(user);
    const res = await call(s, 'PUT', '/api/profile/password', {
      body: { currentPassword: 'test-password-123', newPassword: 'another-pass-123' },
    });
    expect(res.status).toBe(200);
    expect(await prisma.telegramLink.count({ where: { userId: user.id } })).toBe(0);
  });

  it('a new calendar link replaces the old one', async () => {
    const s = await loginAs('STUDENT');
    const old = (await call(s, 'GET', '/api/schedule/ical')).body.token as string;
    expect((await call(null, 'GET', `/api/calendar/${old}.ics`)).status).toBe(200);
    const fresh = (await call(s, 'POST', '/api/schedule/ical/rotate')).body.token as string;
    expect(fresh).not.toBe(old);
    expect((await call(null, 'GET', `/api/calendar/${old}.ics`)).status).toBe(404);
    expect((await call(null, 'GET', `/api/calendar/${fresh}.ics`)).status).toBe(200);
  });
});

describe('course content and student data', () => {
  it('a methodologist deletes only an untouched draft; the admin decides the rest', async () => {
    const methodist = await loginAs('METHODOLOGIST');
    const admin = await loginAs('ADMIN');
    const published = await createCourse({ status: 'PUBLISHED' });
    expect((await call(methodist, 'DELETE', `/api/courses/${published.course.id}`)).status).toBe(403);

    const draftWithStudent = await createCourse({ status: 'DRAFT' });
    await enroll(await createUser('STUDENT'), draftWithStudent.course.id);
    expect((await call(methodist, 'DELETE', `/api/courses/${draftWithStudent.course.id}`)).status).toBe(403);

    const progressed = await createCourse({ status: 'DRAFT' });
    const st = await createUser('STUDENT');
    await prisma.lessonProgress.create({ data: { studentId: st.id, lessonId: progressed.lesson.id } });
    expect((await call(methodist, 'DELETE', `/api/lessons/${progressed.lesson.id}`)).status).toBe(403);
    expect((await call(methodist, 'DELETE', `/api/modules/${progressed.module.id}`)).status).toBe(403);

    const empty = await createCourse({ status: 'DRAFT' });
    expect((await call(methodist, 'DELETE', `/api/courses/${empty.course.id}`)).status).toBe(200);
    expect((await call(admin, 'DELETE', `/api/courses/${published.course.id}`)).status).toBe(200);
  });

  it('students do not get the full course list (drafts, prices, review notes)', async () => {
    const s = await loginAs('STUDENT');
    expect((await call(s, 'GET', '/api/courses')).status).toBe(403);
  });

  it('the map lock holds on the server: the next lesson opens after the previous one', async () => {
    const { course, module, lesson } = await createCourse();
    const second = await prisma.lesson.create({ data: { moduleId: module.id, title: 'Second', order: 1 } });
    const student = await createUser('STUDENT');
    await enroll(student, course.id);
    const s = await login(student);
    expect((await call(s, 'GET', `/api/lessons/${second.id}`)).status).toBe(403);
    expect((await call(s, 'POST', `/api/lessons/${second.id}/complete`)).status).toBe(403);
    await prisma.lessonProgress.create({ data: { studentId: student.id, lessonId: lesson.id } });
    expect((await call(s, 'GET', `/api/lessons/${second.id}`)).status).toBe(200);
  });
});

describe('homework', () => {
  it('a quiz can be taken 3 times, the best result counts', async () => {
    const { course, assignment } = await createCourse({ checkType: 'AUTO' });
    await prisma.assignment.update({
      where: { id: assignment.id },
      data: { maxGrade: 100, spec: { questions: [{ text: 'Q1', options: ['a', 'b'], correct: 1 }, { text: 'Q2', options: ['a', 'b'], correct: 0 }] } },
    });
    const student = await createUser('STUDENT');
    await enroll(student, course.id);
    const s = await login(student);
    const submit = (answers: number[]) => call(s, 'POST', `/api/assignments/${assignment.id}/submit`, { body: { answers } });

    expect((await submit([1, 0])).body).toMatchObject({ grade: 100, attemptsLeft: 2 });
    const worse = await submit([0, 1]);
    expect(worse.body).toMatchObject({ grade: 0, bestGrade: 100, attemptsLeft: 1 });
    expect((await submit([1, 1])).body.attemptsLeft).toBe(0);
    expect((await submit([1, 0])).status).toBe(409);
    const fb = await prisma.submissionFeedback.findFirst({ where: { submission: { assignmentId: assignment.id } } });
    expect(fb?.grade).toBe(100);
  });

  it('graded work is final, and the grade cannot exceed the maximum', async () => {
    const { course, assignment } = await createCourse();
    const teacher = await createUser('TEACHER');
    const student = await createUser('STUDENT');
    await enroll(student, course.id, teacher);
    await prisma.teacherAssignment.create({ data: { teacherId: teacher.id, courseId: course.id } }).catch(() => {});
    const s = await login(student);
    expect((await call(s, 'POST', `/api/assignments/${assignment.id}/submit`, { body: { codeContent: 'print(1)' } })).status).toBeLessThan(300);
    const sub = await prisma.submission.findFirstOrThrow({ where: { assignmentId: assignment.id, studentId: student.id } });

    const t = await login(teacher);
    const max = assignment.maxGrade;
    expect((await call(t, 'POST', `/api/submissions/${sub.id}/feedback`, { body: { grade: max + 1 } })).status).toBe(400);
    expect((await call(t, 'POST', `/api/submissions/${sub.id}/feedback`, { body: { grade: max } })).status).toBeLessThan(300);

    const again = await call(s, 'POST', `/api/assignments/${assignment.id}/submit`, { body: { codeContent: 'print(2)' } });
    expect(again.status).toBe(409);
  });
});

describe('CRM ids', () => {
  it('a lead owner must be a manager or admin', async () => {
    const manager = await loginAs('MANAGER');
    const lead = await prisma.lead.create({ data: { name: 'Lead' } });
    const student = await createUser('STUDENT');
    expect((await call(manager, 'PATCH', `/api/leads/${lead.id}`, { body: { ownerId: student.id } })).status).toBe(400);
    expect((await call(manager, 'PATCH', `/api/leads/${lead.id}`, { body: { ownerId: manager.user!.id } })).status).toBe(200);
  });
});

describe('course content does not leak', () => {
  it('homework of a locked lesson stays hidden', async () => {
    const { course, module, lesson } = await createCourse();
    const second = await prisma.lesson.create({ data: { moduleId: module.id, title: 'Second', order: 1 } });
    const hw = await prisma.assignment.create({ data: { lessonId: second.id, title: 'Future homework', description: 'secret task' } });
    const student = await createUser('STUDENT');
    await enroll(student, course.id);
    const s = await login(student);
    const res = await call(s, 'GET', `/api/assignments/${hw.id}`);
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).not.toContain('secret task');
    await prisma.lessonProgress.create({ data: { studentId: student.id, lessonId: lesson.id } });
    expect((await call(s, 'GET', `/api/assignments/${hw.id}`)).status).toBe(200);
  });

  it('teachers and parents preview only their own courses on the map', async () => {
    const mine = await createCourse();
    const foreign = await createCourse({ status: 'DRAFT' });
    const teacher = await createUser('TEACHER');
    const parent = await createUser('PARENT');
    const child = await createUser('STUDENT');
    await prisma.parentStudent.create({ data: { parentId: parent.id, studentId: child.id } });
    await enroll(child, mine.course.id, teacher);
    const t = await login(teacher);
    const p = await login(parent);
    expect((await call(t, 'GET', `/api/courses/${mine.course.id}/roadmap`)).status).toBe(200);
    expect((await call(t, 'GET', `/api/courses/${foreign.course.id}/roadmap`)).status).toBe(403);
    expect((await call(p, 'GET', `/api/courses/${mine.course.id}/roadmap`)).status).toBe(200);
    expect((await call(p, 'GET', `/api/courses/${foreign.course.id}/roadmap`)).status).toBe(403);
  });

  it('a lesson (with its video links) opens only for an enrolled student', async () => {
    const { lesson } = await createCourse();
    for (const role of ['STUDENT', 'PARENT', 'TEACHER', 'MANAGER'] as const) {
      const s = await loginAs(role);
      const res = await call(s, 'GET', `/api/lessons/${lesson.id}`);
      expect(res.status, role).toBe(403);
      expect(JSON.stringify(res.body)).not.toContain('teaching.mp4');
    }
  });

  it('the public course page shows no lesson titles, files or internal notes', async () => {
    const { course, lesson } = await createCourse();
    const res = await call(null, 'GET', `/api/public/courses/${course.slug}`);
    expect(res.status).toBe(200);
    const body = JSON.stringify(res.body);
    expect(body).not.toContain(lesson.title);
    expect(body).not.toContain('teaching.mp4');
    expect(body).not.toContain('secret-notes');
    const draft = await createCourse({ status: 'DRAFT' });
    expect((await call(null, 'GET', `/api/public/courses/${draft.course.slug}`)).status).toBe(404);
  });
});
