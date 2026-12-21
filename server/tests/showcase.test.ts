import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '@prisma/client';
import { createUser, prisma, resetDb } from './helpers/db';
import { type Session, anonymous, call, login, loginAs } from './helpers/http';
import { createCourse, createSubmission, enroll, linkParent } from './helpers/factories';

/**
 * Honest landing content: a project reaches the site only with a parent's consent and a
 * methodologist's approval; a review — after a manager approves it; strangers can't do either.
 */
let student: User;
let parent: Session;
let stranger: Session;
let methodist: Session;
let manager: Session;

beforeAll(async () => {
  await resetDb();
  student = await createUser('STUDENT', { name: 'Миша', surname: 'Секретов' });
  const p = await createUser('PARENT');
  await linkParent(p, student);
  parent = await login(p);
  stranger = await loginAs('PARENT');
  methodist = await loginAs('METHODOLOGIST');
  manager = await loginAs('MANAGER');
});

afterAll(async () => {
  await prisma.$disconnect();
});

const showcase = async () => (await call(await anonymous(), 'GET', '/api/public/showcase')).body;

describe('student project on the site', () => {
  it('consent → moderation → public, first name only; withdrawal removes it', async () => {
    const project = await prisma.project.create({ data: { studentId: student.id, title: 'Игра про космос', linkUrl: 'javascript:alert(1)' } });
    expect((await showcase()).projects).toHaveLength(0);

    // A methodologist can't publish without consent.
    expect((await call(methodist, 'PATCH', `/api/moderation/projects/${project.id}`, { body: { status: 'APPROVED' } })).status).toBe(409);
    // Another parent can't consent for this child.
    expect((await call(stranger, 'POST', `/api/me/children/${student.id}/projects/${project.id}/showcase`)).status).toBe(403);

    expect((await call(parent, 'POST', `/api/me/children/${student.id}/projects/${project.id}/showcase`)).status).toBe(200);
    const queue = await call(methodist, 'GET', '/api/moderation');
    expect(queue.body.projects.map((p: { id: string }) => p.id)).toContain(project.id);
    expect(queue.body.reviews).toBeNull(); // reviews are the manager's
    expect((await showcase()).projects).toHaveLength(0); // still pending

    expect((await call(methodist, 'PATCH', `/api/moderation/projects/${project.id}`, { body: { status: 'APPROVED' } })).status).toBe(200);
    const pub = await showcase();
    expect(pub.projects).toHaveLength(1);
    expect(pub.projects[0]).toMatchObject({ title: 'Игра про космос', author: 'Миша', linkUrl: null });
    expect(JSON.stringify(pub)).not.toContain('Секретов');

    expect((await call(parent, 'DELETE', `/api/me/children/${student.id}/projects/${project.id}/showcase`)).status).toBe(200);
    expect((await showcase()).projects).toHaveLength(0);
  });
});

describe('parent review', () => {
  it('pending until a manager approves; one pending at a time; methodologist cannot moderate reviews', async () => {
    const body = { text: 'Сын с удовольствием ходит на занятия, сам сделал первую игру.', rating: 5, authorName: 'Ольга, мама Миши' };
    const r = await call(parent, 'POST', `/api/me/children/${student.id}/reviews`, { body });
    expect(r.status).toBe(201);
    expect((await call(parent, 'POST', `/api/me/children/${student.id}/reviews`, { body })).status).toBe(409);
    expect((await call(stranger, 'POST', `/api/me/children/${student.id}/reviews`, { body })).status).toBe(403);
    expect((await showcase()).reviews).toHaveLength(0);

    expect((await call(methodist, 'PATCH', `/api/moderation/reviews/${r.body.id}`, { body: { status: 'APPROVED' } })).status).toBe(403);
    expect((await call(manager, 'PATCH', `/api/moderation/reviews/${r.body.id}`, { body: { status: 'APPROVED' } })).status).toBe(200);
    const pub = await showcase();
    expect(pub.reviews).toHaveLength(1);
    expect(pub.reviews[0]).toMatchObject({ authorName: 'Ольга, мама Миши', rating: 5 });
  });

  it('finishing a whole module invites the parents to leave a review, once', async () => {
    const { course, lesson, assignment } = await createCourse();
    await enroll(student, course.id);
    await createSubmission(assignment.id, student);
    const s = await login(student);
    expect((await call(s, 'POST', `/api/lessons/${lesson.id}/complete`)).status).toBe(200);
    await new Promise((r) => setTimeout(r, 300)); // the invite is fire-and-forget
    expect((await call(s, 'POST', `/api/lessons/${lesson.id}/complete`)).status).toBe(200);
    await new Promise((r) => setTimeout(r, 300));
    expect(await prisma.notification.count({ where: { type: 'review_invite', userId: parent.user!.id } })).toBe(1);
  });
});

describe('a parent opens a project of their child', () => {
  it('a picture comes with an inline preview, other files only as a download; a stranger sees nothing', async () => {
    const pic = await prisma.project.create({
      data: { studentId: student.id, title: 'Рисунок планеты', fileKey: `projects/p1/file.png`, fileName: 'planet.png' },
    });
    const doc = await prisma.project.create({
      data: { studentId: student.id, title: 'Доклад', fileKey: `projects/p2/file.pdf`, fileName: 'report.pdf' },
    });

    const res = await call(parent, 'GET', `/api/me/children/${student.id}`);
    expect(res.status).toBe(200);
    const byId = new Map(res.body.projects.map((p: { id: string }) => [p.id, p]));
    const picDto = byId.get(pic.id) as { previewUrl: string | null; fileUrl: string | null };
    const docDto = byId.get(doc.id) as { previewUrl: string | null; fileUrl: string | null };
    expect(picDto.previewUrl).toBeTruthy();
    expect(picDto.previewUrl).not.toContain('attachment'); // shown inline, not forced to download
    expect(picDto.fileUrl).toContain('attachment');
    expect(docDto.previewUrl).toBeNull();
    expect(docDto.fileUrl).toBeTruthy();

    const other = await call(stranger, 'GET', `/api/me/children/${student.id}`);
    expect(other.status).toBe(403);
    expect(JSON.stringify(other.body)).not.toContain(pic.id);
  });
});
