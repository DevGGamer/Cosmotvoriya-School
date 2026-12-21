import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import bcrypt from 'bcryptjs';
import { hashSync } from '@node-rs/argon2';
import { TEST_PASSWORD, createUser, prisma, resetDb } from './helpers/db';
import { call, login, loginAs } from './helpers/http';
import { ARGON2_OPTIONS, hashPassword, verifyPassword } from '../src/utils/password';
import { PERSONAL_PASSWORD_MESSAGE, WEAK_PASSWORD_MESSAGE, weakPasswordReason } from '../src/utils/passwordPolicy';

beforeAll(async () => {
  await resetDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

const stored = async (id: string) =>
  (await prisma.user.findUniqueOrThrow({ where: { id }, select: { passwordHash: true, tokenVersion: true } }));

describe('argon2id password hashes', () => {
  it('new hashes are argon2id with the current settings', async () => {
    const hash = await hashPassword('correct horse battery');
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await verifyPassword('correct horse battery', hash)).toEqual({ ok: true, needsRehash: false });
    expect(await verifyPassword('wrong password', hash)).toEqual({ ok: false, needsRehash: false });
    expect((await verifyPassword('x', 'not-a-hash')).ok).toBe(false);
  });

  it('an old bcrypt hash still logs in and is replaced by argon2id; sessions stay', async () => {
    const user = await createUser('STUDENT', { passwordHash: bcrypt.hashSync(TEST_PASSWORD, 4) });
    const before = await stored(user.id);

    const session = await login(user);
    const after = await stored(user.id);
    expect(after.passwordHash).toMatch(/^\$argon2id\$/);
    expect(after.tokenVersion).toBe(before.tokenVersion);
    await call(session, 'GET', '/api/auth/me').expect(200);

    // The new hash works, the old one is gone for good.
    await login(user);
    expect((await stored(user.id)).passwordHash).toBe(after.passwordHash);
  });

  it('a wrong password against a bcrypt hash changes nothing', async () => {
    const legacy = bcrypt.hashSync(TEST_PASSWORD, 4);
    const user = await createUser('STUDENT', { passwordHash: legacy });
    await expect(login(user, 'wrong-password-1')).rejects.toThrow(/401/);
    expect((await stored(user.id)).passwordHash).toBe(legacy);
  });

  it('an argon2id hash with weaker settings is upgraded on login', async () => {
    const weak = hashSync(TEST_PASSWORD, { ...ARGON2_OPTIONS, memoryCost: 8192, timeCost: 1 });
    const user = await createUser('STUDENT', { passwordHash: weak });
    expect((await verifyPassword(TEST_PASSWORD, weak)).needsRehash).toBe(true);
    await login(user);
    expect((await stored(user.id)).passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it('password change and admin reset store argon2id', async () => {
    const student = await createUser('STUDENT', { passwordHash: bcrypt.hashSync(TEST_PASSWORD, 4) });
    const s = await login(student);
    await call(s, 'PUT', '/api/profile/password', {
      body: { currentPassword: TEST_PASSWORD, newPassword: 'brand-new-password-9' },
    }).expect(200);
    expect((await stored(student.id)).passwordHash).toMatch(/^\$argon2id\$/);

    const admin = await loginAs('ADMIN');
    const other = await createUser('PARENT', { passwordHash: bcrypt.hashSync(TEST_PASSWORD, 4) });
    await call(admin, 'POST', `/api/users/${other.id}/reset-password`).expect(200);
    expect((await stored(other.id)).passwordHash).toMatch(/^\$argon2id\$/);
  });
});

describe('new password rules', () => {
  const weak = ['12345678', 'qwerty2024!', 'йцукенгш', 'Password1', 'P@ssw0rd', 'aaaaaaaa', 'abcdefgh', 'qwertyqwerty', 'пароль123', '1q2w3e4r5t'];
  const fine = ['correct horse battery', 'Kosmos-Луна-2077', 'Zx82!mqLp', 'brand-new-pass-1'];

  it('the list and rules catch common passwords and let real ones through', () => {
    for (const p of weak) expect(weakPasswordReason(p), p).toBe(WEAK_PASSWORD_MESSAGE);
    for (const p of fine) expect(weakPasswordReason(p), p).toBeNull();
    expect(weakPasswordReason('ivanov2024', ['ivanov'])).toBe(PERSONAL_PASSWORD_MESSAGE);
  });

  it('own password change: common, personal, too short and too long are refused with a reason', async () => {
    const user = await createUser('STUDENT', { login: 'galaxy_kid', name: 'Мирослава' });
    const s = await login(user);
    const change = (newPassword: string) =>
      call(s, 'PUT', '/api/profile/password', { body: { currentPassword: TEST_PASSWORD, newPassword } });

    for (const [pwd, message] of [
      ['qwerty123', WEAK_PASSWORD_MESSAGE],
      ['galaxy_kid-2024', PERSONAL_PASSWORD_MESSAGE],
      ['мирослава2015', PERSONAL_PASSWORD_MESSAGE],
    ] as const) {
      const res = await change(pwd).expect(422);
      expect(JSON.stringify(res.body)).toContain(message);
    }
    await change('short1!').expect(422);
    await change('x'.repeat(129)).expect(422);
    expect((await verifyPassword(TEST_PASSWORD, (await stored(user.id)).passwordHash)).ok).toBe(true); // unchanged
    await change('violet-comet-river-7').expect(200);
  });

  it('admin create/edit refuses weak passwords; an empty one is generated', async () => {
    const admin = await loginAs('ADMIN');
    const base = { name: 'Пётр', surname: 'Соколов', role: 'STUDENT' };
    await call(admin, 'POST', '/api/users', { body: { ...base, login: 'petya_s1', password: '11111111' } }).expect(422);
    const personal = await call(admin, 'POST', '/api/users', {
      body: { ...base, login: 'petya_s2', password: 'соколов-forever' },
    }).expect(422);
    expect(JSON.stringify(personal.body)).toContain(PERSONAL_PASSWORD_MESSAGE);
    const created = await call(admin, 'POST', '/api/users', { body: { ...base, login: 'petya_s3', password: '' } });
    expect(created.status).toBeLessThan(300);

    const target = await createUser('PARENT', { surname: 'Воронцова' });
    await call(admin, 'PUT', `/api/users/${target.id}`, { body: { password: 'password' } }).expect(422);
    await call(admin, 'PUT', `/api/users/${target.id}`, { body: { password: 'воронцова88' } }).expect(422);
  });

  it('login refuses absurdly long input before hashing it', async () => {
    const user = await createUser('STUDENT');
    await expect(login(user, 'y'.repeat(257))).rejects.toThrow(/422/);
  });
});
