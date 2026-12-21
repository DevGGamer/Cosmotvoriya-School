import { execSync } from 'node:child_process';
import path from 'node:path';
import { assertTestDatabase, testDatabaseUrl } from './testEnv';

/**
 * Runs once before all test files: create the test DB if missing and sync its schema
 * with schema.prisma. Non-destructive (no --force-reset / --accept-data-loss): data is
 * cleaned per test file by resetDb(). If a schema change would drop data, this fails —
 * then drop the *_test database by hand and run again.
 */
export default function setup(): void {
  const url = testDatabaseUrl();
  assertTestDatabase(url);
  execSync('npx prisma db push --skip-generate', {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
  });
}
