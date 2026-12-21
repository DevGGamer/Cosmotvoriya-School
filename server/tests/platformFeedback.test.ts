import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '@prisma/client';
import { createUser, prisma, resetDb } from './helpers/db';
import { type Session, call, login } from './helpers/http';
import { createCourse, enroll } from './helpers/factories';

/**
 * «Как вам платформа?»: shown to students and parents who have used the cabinet for a while,
 * not again until the period passes, «Позже» snoozes it, low ratings reach the admins, and the
 * admin summary counts what people like.
 */
const DAY = 24 * 60 * 60 * 1000;
const old = () => new Date(Date.now() - 30 * DAY);

let student: User;
let studentS: Session;
let parentS: Session;
let freshS: Session;
let trialS: Session;
let admin: User;
let adminS: Session;

beforeAll(async () => {
  await resetDb();
  // telegramPromptedAt set: the Telegram offer is not pending, so it never hides the survey here.
  student = await createUser('STUDENT', { createdAt: old(), telegramPromptedAt: new Date() });
  const parent = await createUser('PARENT', { createdAt: old(), telegramPromptedAt: new Date() });
  await prisma.parentStudent.create({ data: { parentId: parent.id, studentId: student.id } });
  const { course } = await createCourse();
  const e = await enroll(student, course.id);
  await prisma.enrollment.update({ where: { id: e.id }, data: { startDate: old() } });

  // Registered long ago, but the course started yesterday: too early to ask.
  const fresh = await createUser('STUDENT', { createdAt: old(), telegramPromptedAt: new Date() });
  await enroll(fresh, course.id);
  // Old trial that was never unlocked: nothing to rate.
  const trial = await createUser('STUDENT', { createdAt: old(), telegramPromptedAt: new Date() });
  const t = await enroll(trial, (await createCourse()).course.id, undefined, 'TRIAL');
  await prisma.enrollment.update({ where: { id: t.id }, data: { startDate: old() } });

  studentS = await login(student);
  parentS = await login(parent);
  freshS = await login(fresh);
  trialS = await login(trial);
  admin = await createUser('ADMIN');
  adminS = await login(admin);
});

afterAll(async () => {
  await prisma.$disconnect();
});

const prompt = async (s: Session) => (await call(s, 'GET', '/api/platform-feedback/prompt')).body;

describe('platform survey', () => {
  it('asks a student and a parent two weeks after the course started; not earlier, not a trial, not staff', async () => {
    const st = await prompt(studentS);
    expect(st.show).toBe(true);
    expect(st.options.map((o: { key: string }) => o.key)).toContain('map');
    expect((await prompt(parentS)).show).toBe(true);
    expect((await prompt(freshS)).show).toBe(false);
    expect((await prompt(trialS)).show).toBe(false);
    expect((await prompt(adminS)).show).toBe(false);
  });

  it('«Позже» hides it', async () => {
    expect((await call(parentS, 'POST', '/api/platform-feedback/later')).status).toBe(200);
    expect((await prompt(parentS)).show).toBe(false);
  });

  it('an answer saves only known options, hides the survey and alerts admins on a low rating', async () => {
    const res = await call(studentS, 'POST', '/api/platform-feedback', {
      body: { rating: 2, liked: ['map', 'coins', 'hack'], pain: '  Долго грузится видео  ' },
    });
    expect(res.status).toBe(200);
    const row = await prisma.platformFeedback.findFirstOrThrow({ where: { userId: student.id } });
    expect(row.liked).toEqual(['map', 'coins']);
    expect(row.pain).toBe('Долго грузится видео');
    expect((await prompt(studentS)).show).toBe(false);
    const n = await prisma.notification.findFirst({ where: { userId: admin.id, type: 'platform_feedback' } });
    expect(n?.body).toBe('Долго грузится видео');

    // A second answer the same day is refused (double click, second tab).
    expect((await call(studentS, 'POST', '/api/platform-feedback', { body: { rating: 5 } })).status).toBe(409);
  });

  it('asks again once the period has passed', async () => {
    await prisma.platformFeedback.updateMany({ where: { userId: student.id }, data: { createdAt: new Date(Date.now() - 61 * DAY) } });
    expect((await prompt(studentS)).show).toBe(true);
  });

  it('rejects a rating outside 1..5', async () => {
    expect((await call(parentS, 'POST', '/api/platform-feedback', { body: { rating: 7 } })).status).toBe(422);
  });

  it('the admin summary counts ratings and liked options', async () => {
    await call(parentS, 'POST', '/api/platform-feedback', { body: { rating: 5, liked: ['report', 'child'] } });
    const res = await call(adminS, 'GET', '/api/platform-feedback/summary');
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.avgRating).toBe(3.5);
    expect(res.body.ratingCounts.find((r: { rating: number }) => r.rating === 2).count).toBe(1);
    const parents = res.body.likedStats.find((x: { role: string }) => x.role === 'PARENT');
    expect(parents.options.find((o: { key: string }) => o.key === 'report').count).toBe(1);

    const onlyParents = await call(adminS, 'GET', '/api/platform-feedback/summary?role=PARENT');
    expect(onlyParents.body.total).toBe(1);
  });
});
