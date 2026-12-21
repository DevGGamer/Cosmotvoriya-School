import type { Role, User } from '@prisma/client';
import { prisma } from '../../src/lib/prisma';
import { hashSync } from '@node-rs/argon2';
import { ARGON2_OPTIONS } from '../../src/utils/password';

export { prisma };

export const TEST_PASSWORD = 'test-password-123';
// One argon2id hash with the production settings, shared by every fixture user: hashing once
// keeps fixtures fast, and logins in tests run the real check without triggering a rehash.
const passwordHash = hashSync(TEST_PASSWORD, ARGON2_OPTIONS);

/** Empty every table (keeps the schema). Call in beforeAll of a test file for isolation. */
export async function resetDb(): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

let seq = 0;

/** Create a user with TEST_PASSWORD. Login is unique per call. */
export async function createUser(role: Role, data: Partial<User> = {}): Promise<User> {
  seq += 1;
  const login = data.login ?? `t_${role.toLowerCase()}_${seq}_${Date.now().toString(36)}`;
  return prisma.user.create({
    data: {
      name: `Test ${role}`,
      surname: `N${seq}`,
      ...data,
      login,
      role,
      passwordHash: data.passwordHash ?? passwordHash,
    },
  });
}
