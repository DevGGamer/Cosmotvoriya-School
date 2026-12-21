import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '@prisma/client';
import { createUser, prisma, resetDb } from './helpers/db';
import { type Session, call, login, loginAs } from './helpers/http';
import { createCourse, enroll } from './helpers/factories';

/** A methodologist writes what each video is about; the student sees it in the lesson and on the map. */
let student: User;
let studentS: Session;
let methodist: Session;

beforeAll(async () => {
  await resetDb();
  student = await createUser('STUDENT');
  studentS = await login(student);
  methodist = await loginAs('METHODOLOGIST');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('video notes', () => {
  it('saved by the methodologist, read by the student, cleared by an empty value', async () => {
    const { course, lesson } = await createCourse();
    await enroll(student, course.id);

    const put = await call(methodist, 'PUT', `/api/lessons/${lesson.id}`, {
      body: { title: lesson.title, storyNote: '  Корабль терпит крушение  ', teachingNote: 'Учимся писать print()' },
    });
    expect(put.status).toBe(200);

    const got = await call(studentS, 'GET', `/api/lessons/${lesson.id}`);
    expect(got.status).toBe(200);
    expect(got.body.storyNote).toBe('Корабль терпит крушение');
    expect(got.body.teachingNote).toBe('Учимся писать print()');
    expect(got.body.index).toBe(1);
    expect(got.body.course.slug).toBe(course.slug);

    await call(methodist, 'PUT', `/api/lessons/${lesson.id}`, { body: { title: lesson.title, storyNote: '' } });
    const after = await call(studentS, 'GET', `/api/lessons/${lesson.id}`);
    expect(after.body.storyNote).toBeNull();
    expect(after.body.teachingNote).toBe('Учимся писать print()');
  });

  it('a student cannot write notes', async () => {
    const { lesson } = await createCourse();
    const res = await call(studentS, 'PUT', `/api/lessons/${lesson.id}`, { body: { title: 'x', storyNote: 'взлом' } });
    expect(res.status).toBe(403);
  });
});

describe('student progress diary', () => {
  it('counts own lessons, homework and study days only', async () => {
    const { course, lesson, assignment } = await createCourse();
    await enroll(student, course.id);
    const other = await createUser('STUDENT');
    await prisma.lessonProgress.create({ data: { studentId: student.id, lessonId: lesson.id } });
    await prisma.lessonProgress.create({ data: { studentId: other.id, lessonId: lesson.id } });
    const sub = await prisma.submission.create({
      data: { assignmentId: assignment.id, studentId: student.id, status: 'REVIEWED' },
    });
    await prisma.submissionFeedback.create({
      data: { submissionId: sub.id, grade: assignment.maxGrade, comments: [{ type: 'good', text: 'Молодец' }] },
    });
    await prisma.userActivity.create({ data: { userId: student.id, activityDate: new Date(new Date().toISOString().slice(0, 10)) } });

    const res = await call(studentS, 'GET', '/api/me/progress');
    expect(res.status).toBe(200);
    expect(res.body.stats.lessonsDone).toBe(1);
    expect(res.body.stats.homeworkSent).toBe(1);
    expect(res.body.stats.avgPct).toBe(100);
    expect(res.body.stats.streak).toBe(1);
    expect(res.body.studyDays).toContain(res.body.today);
    expect(res.body.homework[0]).toMatchObject({ title: assignment.title, comment: 'Молодец', lessonId: lesson.id });
    expect(res.body.courses.some((c: { id: string }) => c.id === course.id)).toBe(true);
  });
});
