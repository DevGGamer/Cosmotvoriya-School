import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '@prisma/client';
import { createUser, prisma, resetDb } from './helpers/db';
import { type Session, call, login, loginAs } from './helpers/http';
import { createCourse, enroll, linkParent } from './helpers/factories';

/** The guide holds solutions: only the course's teachers and the methodologists may see it. */
const SECRET = 'ЭТАЛОННОЕ-РЕШЕНИЕ-42';
let kit: Awaited<ReturnType<typeof createCourse>>;
let student: User;
let teacherS: Session, assignedS: Session, strangerS: Session, studentS: Session, parentS: Session, managerS: Session, methodist: Session;

beforeAll(async () => {
  await resetDb();
  kit = await createCourse();
  const [teacher, assigned, stranger, parent] = await Promise.all([
    createUser('TEACHER'),
    createUser('TEACHER'),
    createUser('TEACHER'),
    createUser('PARENT'),
  ]);
  student = await createUser('STUDENT');
  await enroll(student, kit.course.id, teacher);
  await linkParent(parent, student);
  await prisma.teacherAssignment.create({ data: { teacherId: assigned.id, courseId: kit.course.id } });
  // The stranger teaches too, but another course.
  const other = await createCourse();
  await enroll(student, other.course.id, stranger);

  teacherS = await login(teacher);
  assignedS = await login(assigned);
  strangerS = await login(stranger);
  studentS = await login(student);
  parentS = await login(parent);
  managerS = await loginAs('MANAGER');
  methodist = await loginAs('METHODOLOGIST');

  const put = await call(methodist, 'PUT', `/api/lessons/${kit.lesson.id}/guide`, {
    body: { content: `\n# Урок 1\n\n${SECRET}\n` },
  });
  expect(put.status).toBe(200);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('lesson guide', () => {
  const url = () => `/api/lessons/${kit.lesson.id}/guide`;

  it('is read by the teachers of the course and by the methodologist', async () => {
    for (const s of [teacherS, assignedS, methodist]) {
      const res = await call(s, 'GET', url());
      expect(res.status).toBe(200);
      expect(res.body.content).toBe(`# Урок 1\n\n${SECRET}`);
      expect(res.body.homework.description).toBe(kit.assignment.description);
      expect(res.body.index).toBe(1);
    }
  });

  it('is closed to everyone else', async () => {
    for (const s of [strangerS, studentS, parentS, managerS]) {
      const res = await call(s, 'GET', url());
      expect(res.status).toBe(403);
      expect(JSON.stringify(res.body)).not.toContain(SECRET);
    }
  });

  it('never leaks through the pages of a student, a parent or a manager', async () => {
    const c = kit.course.id;
    const reads: [Session, string][] = [
      [studentS, `/api/lessons/${kit.lesson.id}`],
      [studentS, `/api/courses/${c}/roadmap`],
      [studentS, '/api/me/courses'],
      [studentS, `/api/assignments/${kit.assignment.id}`],
      [studentS, `/api/public/courses/${kit.course.slug}`],
      [parentS, `/api/courses/${c}/roadmap`],
      [parentS, `/api/me/children/${student.id}`],
      [managerS, `/api/courses/${c}/roadmap`],
      [managerS, `/api/courses/${c}/sales`],
    ];
    for (const [s, path] of reads) {
      const res = await call(s, 'GET', path);
      expect(res.status, path).toBe(200);
      const body = JSON.stringify(res.body);
      expect(body, path).not.toContain(SECRET);
      expect(body, path).not.toContain('hasGuide');
    }
  });

  it('the course map tells the teacher which lessons have a guide', async () => {
    const res = await call(teacherS, 'GET', `/api/courses/${kit.course.id}/roadmap`);
    expect(res.body.modules[0].lessons[0].hasGuide).toBe(true);
  });

  it('a teacher cannot change it; empty text removes it; too long is refused', async () => {
    expect((await call(teacherS, 'PUT', url(), { body: { content: 'x' } })).status).toBe(403);
    expect((await call(methodist, 'PUT', url(), { body: { content: 'я'.repeat(200_001) } })).status).toBe(422);
    expect((await call(methodist, 'PUT', '/api/lessons/nope/guide', { body: { content: 'x' } })).status).toBe(404);
    expect((await call(methodist, 'PUT', url(), { body: { content: '  \n ' } })).status).toBe(200);
    expect(await prisma.lessonGuide.count()).toBe(0);
    expect((await call(teacherS, 'GET', url())).body.content).toBe('');
  });
});
