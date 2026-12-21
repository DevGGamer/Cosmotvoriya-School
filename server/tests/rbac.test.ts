import type { Role } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma, resetDb } from './helpers/db';
import { type Method, type Session, anonymous, app, call, loginAs } from './helpers/http';
import { listRoutes } from './helpers/routes';
import { type Access, MATRIX } from './rbac.matrix';

const ROLES: Role[] = ['ADMIN', 'METHODOLOGIST', 'MANAGER', 'TEACHER', 'STUDENT', 'PARENT'];
const ROLE_GUARD_MESSAGE = 'Недостаточно прав';

/** Concrete URL for a route pattern. Ids never exist, so allowed calls end in 404/422, never in real side effects. */
function concrete(path: string): string {
  return path
    .replace(':slug', 'no-such-course')
    .replace(':file', 'no-such-token.ics')
    .replace(':key', 'no-such-section')
    .replace(/:[A-Za-z]+/g, 'cl0000000000000000nonexist');
}

function isAllowed(access: Access, role: Role | 'ANON'): boolean {
  if (access === 'public') return true;
  if (role === 'ANON') return false;
  return access === 'auth' || access.includes(role);
}

const entries = Object.entries(MATRIX).map(([key, access]) => {
  const [method, path] = key.split(' ') as [Method, string];
  return { key, method, path, access };
});

let sessions: Record<Role | 'ANON', Session>;
/** Routes that end the calling session — each role calls them with a throwaway session. */
const SESSION_ENDING = new Set(['POST /api/auth/logout']);

beforeAll(async () => {
  await resetDb();
  const pairs = await Promise.all(ROLES.map(async (r) => [r, await loginAs(r)] as const));
  sessions = { ANON: await anonymous(), ...Object.fromEntries(pairs) } as typeof sessions;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('route inventory', () => {
  const discovered = listRoutes(app).map((r) => `${r.method} ${r.path}`);

  it('every route in the app is classified in rbac.matrix.ts', () => {
    const missing = discovered.filter((k) => !(k in MATRIX));
    expect(missing, 'add these routes to tests/rbac.matrix.ts').toEqual([]);
  });

  it('every route in rbac.matrix.ts still exists in the app', () => {
    const stale = Object.keys(MATRIX).filter((k) => !discovered.includes(k));
    expect(stale, 'remove or rename these entries in tests/rbac.matrix.ts').toEqual([]);
  });
});

describe('role access matrix', () => {
  it.each(entries)('$key', async ({ key, method, path, access }) => {
    const url = concrete(path);
    const problems: string[] = [];

    for (const role of ['ANON', ...ROLES] as const) {
      // «Выйти» revokes the session on the server: use a throwaway one so the shared sessions live on.
      const session = SESSION_ENDING.has(key) && role !== 'ANON' ? await loginAs(role) : sessions[role];
      const res = await call(session, method, url);
      const message = res.body?.error?.message;
      const guarded = res.status === 401 || (res.status === 403 && message === ROLE_GUARD_MESSAGE);

      if (res.status >= 500) {
        problems.push(`${role}: server error ${res.status} (${message ?? ''})`);
      } else if (isAllowed(access, role)) {
        if (guarded) problems.push(`${role}: expected access, got ${res.status} ${message ?? ''}`);
      } else if (role === 'ANON') {
        if (res.status !== 401) problems.push(`ANON: expected 401, got ${res.status}`);
      } else if (!(res.status === 403 && message === ROLE_GUARD_MESSAGE)) {
        problems.push(`${role}: expected 403 (role guard), got ${res.status} ${message ?? ''}`);
      }
    }

    expect(problems).toEqual([]);
  });
});

describe('CSRF protection', () => {
  const mutating = entries.filter((e) => e.method !== 'GET');

  it.each(mutating)('$key rejects a request without x-csrf-token', async ({ method, path, access }) => {
    const who: Role | 'ANON' =
      access === 'public' ? 'ANON' : access === 'auth' ? 'STUDENT' : (access[0] as Role);
    const res = await call(sessions[who], method, concrete(path), { csrf: false });
    expect(res.status).toBe(403);
    expect(res.body?.error?.message).toMatch(/CSRF/);
  });
});
