import { randomInt } from 'node:crypto';
import request from 'supertest';
import type { Role, User } from '@prisma/client';
import { createApp } from '../../src/app';
import { TEST_PASSWORD, createUser } from './db';

export const app = createApp();

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** A logged-in browser: cookies (JWT + CSRF) and the CSRF token to echo in the header. */
export interface Session {
  user: User | null;
  cookies: string[];
  csrf: string;
}

/**
 * Each request gets its own client IP via X-Forwarded-For (the app trusts one proxy),
 * so the global rate limiter never interferes with functional tests.
 * Pass a fixed `ip` to test rate limiting itself.
 */
function randomIp(): string {
  return `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
}

function cookiePair(setCookie: string[] | string | undefined, name: string): string | undefined {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const raw = list.find((c) => c.startsWith(`${name}=`));
  return raw?.split(';')[0];
}

/** Anonymous visitor that already holds a CSRF token (like the SPA after boot). */
export async function anonymous(): Promise<Session> {
  const res = await request(app).get('/api/auth/csrf').set('X-Forwarded-For', randomIp()).expect(200);
  const pair = cookiePair(res.headers['set-cookie'], 'gcc_csrf');
  if (!pair) throw new Error('No gcc_csrf cookie issued');
  return { user: null, cookies: [pair], csrf: res.body.csrfToken };
}

/** Log in through the real /auth/login flow. */
export async function login(user: User, password = TEST_PASSWORD): Promise<Session> {
  const anon = await anonymous();
  const res = await request(app)
    .post('/api/auth/login')
    .set('X-Forwarded-For', randomIp())
    .set('Cookie', anon.cookies)
    .set('x-csrf-token', anon.csrf)
    .send({ login: user.login, password });
  if (res.status !== 200) throw new Error(`Login as ${user.login} failed: ${res.status} ${JSON.stringify(res.body)}`);
  const token = cookiePair(res.headers['set-cookie'], 'gcc_token');
  if (!token) throw new Error('No gcc_token cookie issued');
  return { user, cookies: [...anon.cookies, token], csrf: anon.csrf };
}

/** Create a user of the given role and log in as them. */
export async function loginAs(role: Role, data: Partial<User> = {}): Promise<Session> {
  return login(await createUser(role, data));
}

export interface CallOptions {
  body?: object;
  /** Send the x-csrf-token header (default true). */
  csrf?: boolean;
  ip?: string;
}

/** Fire a request as the given session (or with no cookies at all when `session` is null). */
export function call(session: Session | null, method: Method, path: string, opts: CallOptions = {}) {
  // Note: each supertest verb call opens a server, so create only the one we need.
  const agent = request(app);
  let req =
    method === 'GET'
      ? agent.get(path)
      : method === 'POST'
        ? agent.post(path)
        : method === 'PUT'
          ? agent.put(path)
          : method === 'PATCH'
            ? agent.patch(path)
            : agent.delete(path);
  req = req.set('X-Forwarded-For', opts.ip ?? randomIp());
  if (session) {
    req = req.set('Cookie', session.cookies);
    if (opts.csrf !== false) req = req.set('x-csrf-token', session.csrf);
  }
  if (method !== 'GET' && method !== 'DELETE') req = req.send(opts.body ?? {});
  return req;
}
