import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma, resetDb } from './helpers/db';
import { type Session, call, loginAs } from './helpers/http';
import { createCourse, createSubmission, enroll, linkParent } from './helpers/factories';

/**
 * «На доработку»: the teacher sends homework back with a note, the student sees it on the
 * lesson and resubmits through the normal submit, and the teacher can then grade it.
 */
let teacher: Session;
let otherTeacher: Session;
let student: Session;
let parent: Session;
let course: Awaited<ReturnType<typeof createCourse>>;

beforeAll(async () => {
  await resetDb();
  teacher = await loginAs('TEACHER');
  otherTeacher = await loginAs('TEACHER');
  student = await loginAs('STUDENT');
  parent = await loginAs('PARENT');
  course = await createCourse();
  await enroll(student.user!, course.course.id, teacher.user!);
  await linkParent(parent.user!, student.user!);
});

afterAll(async () => {
  await prisma.$disconnect();
});

const returnUrl = (id: string) => `/api/submissions/${id}/return`;

describe('return homework for rework', () => {
  it('needs a note', async () => {
    const sub = await createSubmission(course.assignment.id, student.user!);
    const res = await call(teacher, 'POST', returnUrl(sub.id), { body: { note: '' } });
    expect(res.status).toBe(422);
    await prisma.submission.delete({ where: { id: sub.id } });
  });

  it("another teacher cannot return someone else's student's work", async () => {
    const sub = await createSubmission(course.assignment.id, student.user!);
    const res = await call(otherTeacher, 'POST', returnUrl(sub.id), { body: { note: 'Переделай' } });
    expect(res.status).toBe(403);
    expect((await prisma.submission.findUniqueOrThrow({ where: { id: sub.id } })).status).toBe('SUBMITTED');
    await prisma.submission.delete({ where: { id: sub.id } });
  });

  it('full cycle: return → student sees the note → resubmit → grade', async () => {
    const sub = await createSubmission(course.assignment.id, student.user!);

    const ret = await call(teacher, 'POST', returnUrl(sub.id), { body: { note: 'Добавь проверку деления на ноль' } });
    expect(ret.status).toBe(200);
    const after = await prisma.submission.findUniqueOrThrow({ where: { id: sub.id } });
    expect(after.status).toBe('RETURNED');
    expect(after.returnNote).toBe('Добавь проверку деления на ноль');
    expect(after.returnedAt).not.toBeNull();

    // Student and parent are notified.
    expect(await prisma.notification.count({ where: { userId: student.user!.id, type: 'homework_returned' } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: parent.user!.id, type: 'homework_returned' } })).toBe(1);

    // Returning twice is a conflict, not a second notification.
    expect((await call(teacher, 'POST', returnUrl(sub.id), { body: { note: 'Ещё раз' } })).status).toBe(409);

    // The lesson tells the student what to fix.
    const lesson = await call(student, 'GET', `/api/lessons/${course.lesson.id}`);
    expect(lesson.status).toBe(200);
    expect(lesson.body.homework.status).toBe('RETURNED');
    expect(lesson.body.homework.returnNote).toBe('Добавь проверку деления на ноль');

    // Resubmit through the normal submit: back in the teacher's queue, history kept.
    const re = await call(student, 'POST', `/api/assignments/${course.assignment.id}/submit`, {
      body: { codeContent: 'print(1/1)' },
    });
    expect(re.status).toBe(200);
    const resubmitted = await prisma.submission.findUniqueOrThrow({ where: { id: sub.id } });
    expect(resubmitted.status).toBe('SUBMITTED');
    expect(resubmitted.returnedAt).not.toBeNull();

    const graded = await call(teacher, 'POST', `/api/submissions/${sub.id}/feedback`, { body: { grade: 90 } });
    expect(graded.status).toBe(200);
    expect((await prisma.submission.findUniqueOrThrow({ where: { id: sub.id } })).status).toBe('REVIEWED');

    // Graded work can no longer be returned.
    expect((await call(teacher, 'POST', returnUrl(sub.id), { body: { note: 'Поздно' } })).status).toBe(409);
  });

  it('an auto-checked quiz cannot be returned', async () => {
    const quiz = await createCourse({ checkType: 'AUTO' });
    await enroll(student.user!, quiz.course.id, teacher.user!);
    const sub = await createSubmission(quiz.assignment.id, student.user!);
    const res = await call(teacher, 'POST', returnUrl(sub.id), { body: { note: 'Переделай' } });
    expect(res.status).toBe(400);
  });
});
