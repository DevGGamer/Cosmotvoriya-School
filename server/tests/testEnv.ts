import path from 'node:path';
import dotenv from 'dotenv';

/**
 * Test database URL. Priority: TEST_DATABASE_URL, otherwise server/.env DATABASE_URL
 * with the database name suffixed by `_test` (e.g. mydatabase → mydatabase_test).
 * The dev database is never touched.
 */
export function testDatabaseUrl(): string {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const fileEnv = dotenv.config({ path: path.resolve(__dirname, '../.env'), processEnv: {} }).parsed ?? {};
  const base = fileEnv.DATABASE_URL;
  if (!base) {
    throw new Error('Set TEST_DATABASE_URL, or DATABASE_URL in server/.env (a "_test" suffix is added to the DB name).');
  }
  const url = new URL(base);
  const dbName = url.pathname.replace(/^\//, '');
  url.pathname = `/${dbName.endsWith('_test') ? dbName : `${dbName}_test`}`;
  return url.toString();
}

/** Refuse to run destructive setup against anything that is not clearly a test DB. */
export function assertTestDatabase(url: string): void {
  const dbName = new URL(url).pathname.replace(/^\//, '');
  if (!dbName.endsWith('_test')) {
    throw new Error(`Refusing to use database "${dbName}" for tests: its name must end with "_test".`);
  }
}

/** Environment the app sees inside test workers (set before src/config/env.ts loads). */
export function testEnv(): Record<string, string> {
  return {
    NODE_ENV: 'test',
    // helpers/http.ts gives every request its own X-Forwarded-For IP (keeps rate limits out of the way).
    TRUST_PROXY: '1',
    LOG_LEVEL: 'silent',
    DATABASE_URL: testDatabaseUrl(),
    JWT_SECRET: 'test-jwt-secret-0123456789abcdef',
    COOKIE_SECRET: 'test-cookie-secret-0123456789ab',
    CORS_ORIGIN: 'http://localhost:3000',
    PUBLIC_SITE_URL: 'http://localhost:3000',
    // Unreachable on purpose: tests must not depend on (or write to) a real MinIO.
    MINIO_ENDPOINT: '127.0.0.1:59999',
    MINIO_PUBLIC_ENDPOINT: '127.0.0.1:59999',
    MINIO_ACCESS_KEY: 'test-access-key',
    MINIO_SECRET_KEY: 'test-secret-key',
    SEED_DEMO: 'false',
    // Empty SMTP host = mailer is a no-op, even if a .env file configures one.
    SMTP_HOST: '',
  };
}
