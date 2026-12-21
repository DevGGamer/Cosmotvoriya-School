import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma, resetDb } from './helpers/db';
import { type Session, anonymous, call, loginAs } from './helpers/http';

/**
 * Course publishing is a two-person flow: the methodologist sends a finished course for
 * review, only the admin publishes it (or returns it with a note). An unfinished course
 * can neither be sent nor published.
 */
let admin: Session;
let methodologist: Session;

beforeAll(async () => {
  await resetDb();
  admin = await loginAs('ADMIN');
  methodologist = await loginAs('METHODOLOGIST');
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function newCourse(): Promise<string> {
  const res = await call(methodologist, 'POST', '/api/courses', { body: { title: 'Новый курс', description: '' } });
  expect(res.status).toBe(201);
  expect(res.body.status).toBe('DRAFT');
  return res.body.id;
}

async function fillCourse(id: string) {
  await prisma.course.update({
    where: { id },
    data: {
      title: 'Scratch для начинающих',
      description: 'Делаем первые игры в Scratch шаг за шагом',
      ageRange: '8–10 лет',
      price: 4900,
    },
  });
  const m = await prisma.module.create({ data: { courseId: id, title: 'Модуль 1' } });
  await prisma.lesson.create({ data: { moduleId: m.id, title: 'Урок 1' } });
}

const publicSlugs = async () =>
  ((await call(await anonymous(), 'GET', '/api/public/courses')).body as { slug: string }[]).map((c) => c.slug);

describe('course publishing review', () => {
  it('creates courses as drafts only', async () => {
    const res = await call(methodologist, 'POST', '/api/courses', {
      body: { title: 'Сразу на сайт', description: 'x', status: 'PUBLISHED' },
    });
    expect(res.status).toBe(400);
  });

  it('refuses to send an unfinished course and says what is missing', async () => {
    const id = await newCourse();
    const res = await call(methodologist, 'POST', `/api/courses/${id}/submit`);
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/описание/);
    expect(res.body.error.message).toMatch(/хотя бы один урок/);
    const readiness = await call(methodologist, 'GET', `/api/courses/${id}/readiness`);
    expect(readiness.body.problems).toEqual(
      expect.arrayContaining(['название', 'возраст', 'цена', 'хотя бы один урок']),
    );
    const course = await prisma.course.findUniqueOrThrow({ where: { id } });
    expect(course.status).toBe('DRAFT');
  });

  it('publish and review statuses cannot be set through a plain edit', async () => {
    const id = await newCourse();
    await fillCourse(id);
    for (const s of [admin, methodologist]) {
      for (const status of ['PUBLISHED', 'REVIEW']) {
        const res = await call(s, 'PUT', `/api/courses/${id}`, { body: { status } });
        expect(res.status).toBe(400);
      }
    }
    expect((await call(methodologist, 'PUT', `/api/courses/${id}`, { body: { status: 'ARCHIVED' } })).status).toBe(403);
    expect((await prisma.course.findUniqueOrThrow({ where: { id } })).status).toBe('DRAFT');
  });

  it('methodologist submits → admin returns with a note → resubmit → admin publishes', async () => {
    const id = await newCourse();
    await fillCourse(id);
    const { slug } = await prisma.course.findUniqueOrThrow({ where: { id } });

    const sent = await call(methodologist, 'POST', `/api/courses/${id}/submit`);
    expect(sent.status).toBe(200);
    expect(sent.body.status).toBe('REVIEW');
    expect(await publicSlugs()).not.toContain(slug); // waiting for review is not public
    const adminNote = await prisma.notification.findFirst({ where: { userId: admin.user!.id, type: 'COURSE_REVIEW' } });
    expect(adminNote?.link).toContain(id);

    // the methodologist can't publish their own course
    expect((await call(methodologist, 'POST', `/api/courses/${id}/publish`)).status).toBe(403);

    const returned = await call(admin, 'POST', `/api/courses/${id}/return`, { body: { note: 'Добавьте второй урок' } });
    expect(returned.status).toBe(200);
    expect(returned.body.status).toBe('DRAFT');
    expect(returned.body.reviewNote).toBe('Добавьте второй урок');

    expect((await call(methodologist, 'POST', `/api/courses/${id}/submit`)).body.status).toBe('REVIEW');
    expect((await prisma.course.findUniqueOrThrow({ where: { id } })).reviewNote).toBeNull();

    const published = await call(admin, 'POST', `/api/courses/${id}/publish`);
    expect(published.status).toBe(200);
    expect(published.body.status).toBe('PUBLISHED');
    expect(await publicSlugs()).toContain(slug);

    // saving other fields of a published course keeps it published (status sent unchanged)
    const edit = await call(methodologist, 'PUT', `/api/courses/${id}`, {
      body: { title: 'Scratch: первые игры', status: 'PUBLISHED' },
    });
    expect(edit.status).toBe(200);
    expect(edit.body.status).toBe('PUBLISHED');

    // resubmitting a published course is a conflict, not a silent unpublish
    expect((await call(methodologist, 'POST', `/api/courses/${id}/submit`)).status).toBe(409);
  });

  it('the admin cannot publish an unfinished course either', async () => {
    const id = await newCourse();
    const res = await call(admin, 'POST', `/api/courses/${id}/publish`);
    expect(res.status).toBe(400);
    expect((await prisma.course.findUniqueOrThrow({ where: { id } })).status).toBe('DRAFT');
  });
});

describe('a manager sees only published courses', () => {
  it('hides drafts and courses under review from the catalogue, sales view, lesson plan and course map', async () => {
    const manager = await loginAs('MANAGER');
    const draft = await newCourse();
    const review = await newCourse();
    await prisma.course.update({ where: { id: review }, data: { status: 'REVIEW' } });
    const published = await newCourse();
    await prisma.course.update({ where: { id: published }, data: { status: 'PUBLISHED' } });

    const list = (await call(manager, 'GET', '/api/courses')).body as { id: string }[];
    expect(list.map((c) => c.id)).toContain(published);
    expect(list.map((c) => c.id)).not.toContain(draft);
    expect(list.map((c) => c.id)).not.toContain(review);

    for (const id of [draft, review]) {
      expect((await call(manager, 'GET', `/api/courses/${id}/sales`)).status).toBe(404);
      expect((await call(manager, 'GET', `/api/courses/${id}/lesson-plan`)).status).toBe(404);
      expect((await call(manager, 'GET', `/api/courses/${id}/roadmap`)).status).toBe(404);
    }
    expect((await call(manager, 'GET', `/api/courses/${published}/sales`)).status).toBe(200);
    expect((await call(manager, 'GET', `/api/courses/${published}/roadmap`)).status).toBe(200);

    // The methodologist still sees every course.
    const all = ((await call(methodologist, 'GET', '/api/courses')).body as { id: string }[]).map((c) => c.id);
    expect(all).toEqual(expect.arrayContaining([draft, review, published]));
  });
});
