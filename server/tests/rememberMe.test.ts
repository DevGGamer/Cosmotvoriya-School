import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { TEST_PASSWORD, createUser, prisma, resetDb } from './helpers/db';
import { anonymous, app } from './helpers/http';

beforeAll(async () => {
  await resetDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

const DAY = 60 * 60 * 24;

/** Log in and return the token's lifetime (s) and the cookie's Max-Age (s). */
async function loginLifetimes(remember?: boolean) {
  const user = await createUser('STUDENT');
  const anon = await anonymous();
  const res = await request(app)
    .post('/api/auth/login')
    .set('X-Forwarded-For', `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`)
    .set('Cookie', anon.cookies)
    .set('x-csrf-token', anon.csrf)
    .send({ login: user.login, password: TEST_PASSWORD, ...(remember === undefined ? {} : { remember }) })
    .expect(200);
  const setCookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('gcc_token='))!;
  const token = setCookie.split(';')[0].slice('gcc_token='.length);
  const { exp, iat } = jwt.decode(token) as { exp: number; iat: number };
  const maxAge = Number(/Max-Age=(\d+)/.exec(setCookie)?.[1]);
  return { tokenLife: exp - iat, maxAge };
}

describe('«Запомнить меня»', () => {
  it('without it the session lasts at most a day', async () => {
    for (const remember of [undefined, false]) {
      const { tokenLife, maxAge } = await loginLifetimes(remember);
      expect(tokenLife).toBeLessThanOrEqual(DAY);
      expect(maxAge).toBeLessThanOrEqual(DAY);
    }
  });

  it('with it the token and cookie live 30 days', async () => {
    const { tokenLife, maxAge } = await loginLifetimes(true);
    expect(tokenLife).toBe(30 * DAY);
    expect(maxAge).toBe(30 * DAY);
  });
});
