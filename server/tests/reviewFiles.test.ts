import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '@prisma/client';
import { createUser, prisma, resetDb } from './helpers/db';
import { type Session, app, call, login } from './helpers/http';
import { createCourse, createSubmission, enroll } from './helpers/factories';

/**
 * Teacher's files to a check: only the reviewer of this student in this course may attach,
 * content is sniffed by magic bytes, and the student gets them with the submission.
 * (MinIO is unreachable in tests, so the storage step itself is not exercised here.)
 */
let teacher: User;
let teacherS: Session;
let strangerS: Session;
let student: User;
let studentS: Session;
let submissionId: string;
let assignmentId: string;

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);

const attach = (s: Session, id: string, buf: Buffer, name: string) =>
  request(app)
    .post(`/api/submissions/${id}/review-files`)
    .set('Cookie', s.cookies)
    .set('x-csrf-token', s.csrf)
    .set('X-Forwarded-For', `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`)
    .attach('file', buf, name);

beforeAll(async () => {
  await resetDb();
  teacher = await createUser('TEACHER');
  teacherS = await login(teacher);
  strangerS = await login(await createUser('TEACHER'));
  student = await createUser('STUDENT');
  studentS = await login(student);
  const { course, assignment } = await createCourse();
  assignmentId = assignment.id;
  await enroll(student, course.id, teacher);
  submissionId = (await createSubmission(assignment.id, student)).id;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('review files', () => {
  it('a teacher who does not teach this student cannot attach', async () => {
    expect((await attach(strangerS, submissionId, PNG, 'mark.png')).status).toBe(403);
  });

  it('rejects content that is not an image/PDF/DOCX/ZIP, whatever the name', async () => {
    const res = await attach(teacherS, submissionId, Buffer.from('MZ this is an exe really, not a png'), 'mark.png');
    expect(res.status).toBe(400);
    expect(await prisma.reviewFile.count()).toBe(0);
  });

  it('the student sees the files with the submission; only the author deletes', async () => {
    const f = await prisma.reviewFile.create({
      data: { submissionId, authorId: teacher.id, objectKey: 'review/x/1.png', fileName: 'Скриншот.png', mime: 'image/png', sizeBytes: 10 },
    });
    const view = await call(studentS, 'GET', `/api/assignments/${assignmentId}`);
    expect(view.status).toBe(200);
    expect(view.body.submission.reviewFiles).toHaveLength(1);
    expect(view.body.submission.reviewFiles[0]).toMatchObject({ id: f.id, fileName: 'Скриншот.png', mime: 'image/png' });

    expect((await call(strangerS, 'DELETE', `/api/submissions/review-files/${f.id}`)).status).toBe(403);
    expect((await call(teacherS, 'DELETE', `/api/submissions/review-files/${f.id}`)).status).toBe(200);
    expect(await prisma.reviewFile.count()).toBe(0);
  });

  it('a long comment is capped', async () => {
    const res = await call(teacherS, 'POST', `/api/submissions/${submissionId}/feedback`, {
      body: { grade: 5, comments: [{ type: 'positive', text: 'x'.repeat(4001) }] },
    });
    expect(res.status).toBe(422);
  });
});
