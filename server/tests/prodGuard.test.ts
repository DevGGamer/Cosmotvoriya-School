import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { type GuardedEnv, isLocalSiteUrl, productionConfigErrors } from '../src/config/prodGuard';

const strong: GuardedEnv = {
  NODE_ENV: 'production',
  PUBLIC_SITE_URL: 'https://pixelverse.example',
  JWT_SECRET: 'a3f1c9e07b5d4e2f8a6c1b9d0e7f3a5c',
  ADMIN_PASSWORD: 'Very-Strong-Admin-Pass-2027',
  SEED_DEMO: false,
  MINIO_SECRET_KEY: 'minio-strong-secret-123',
  DATABASE_URL: 'postgresql://app:db-strong-secret-456@db:5432/pixelverse',
  CORS_ORIGIN: 'https://pixelverse.example',
  MINIO_PUBLIC_USE_SSL: true,
};

describe('production config guard', () => {
  it('accepts a properly configured production', () => {
    expect(productionConfigErrors(strong)).toEqual([]);
  });

  it.each([
    ['JWT_SECRET', { JWT_SECRET: 'change-me-to-a-long-random-secret' }],
    ['JWT_SECRET', { JWT_SECRET: 'short-but-16-chars' }],
    ['ADMIN_PASSWORD', { ADMIN_PASSWORD: 'admin12345' }],
    ['ADMIN_PASSWORD', { ADMIN_PASSWORD: 'short-pass' }],
    ['SEED_DEMO', { SEED_DEMO: true }],
    ['MINIO', { MINIO_SECRET_KEY: 'adminpas' }],
    ['POSTGRES_PASSWORD', { DATABASE_URL: 'postgresql://myuser:mypassword@db:5432/mydatabase' }],
    ['PUBLIC_SITE_URL', { PUBLIC_SITE_URL: 'http://pixelverse.example' }],
    ['CORS_ORIGIN', { CORS_ORIGIN: 'https://pixelverse.example,http://localhost:3000' }],
    ['MINIO_PUBLIC_USE_SSL', { MINIO_PUBLIC_USE_SSL: false }],
  ])('rejects weak %s', (name, override) => {
    const errors = productionConfigErrors({ ...strong, ...override });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(name);
  });

  it('leaves the local Docker demo alone (production build on localhost)', () => {
    const demo = { ...strong, PUBLIC_SITE_URL: 'http://localhost', ADMIN_PASSWORD: 'admin12345', SEED_DEMO: true };
    expect(productionConfigErrors(demo)).toEqual([]);
  });

  it('DEPLOY_ENV=production is strict even if PUBLIC_SITE_URL was left at localhost', () => {
    const forgot = { ...strong, DEPLOY_ENV: 'production', PUBLIC_SITE_URL: 'http://localhost', ADMIN_PASSWORD: 'admin12345', SEED_DEMO: true };
    const errors = productionConfigErrors(forgot).join('\n');
    expect(errors).toContain('PUBLIC_SITE_URL');
    expect(errors).toContain('ADMIN_PASSWORD');
    expect(errors).toContain('SEED_DEMO');
  });

  it('does not apply outside production', () => {
    expect(productionConfigErrors({ ...strong, NODE_ENV: 'development', SEED_DEMO: true })).toEqual([]);
  });

  it('recognises local site URLs', () => {
    expect(isLocalSiteUrl('http://localhost:3000')).toBe(true);
    expect(isLocalSiteUrl('http://127.0.0.1')).toBe(true);
    expect(isLocalSiteUrl('http://app.localhost')).toBe(true);
    expect(isLocalSiteUrl('https://localhost.evil.com')).toBe(false);
    expect(isLocalSiteUrl('not a url')).toBe(false);
  });

  it('really stops the server process from booting with demo defaults on a domain', () => {
    const serverRoot = path.resolve(__dirname, '..');
    const env = {
      PATH: process.env.PATH ?? '',
      SystemRoot: process.env.SystemRoot ?? '',
      NODE_ENV: 'production',
      PUBLIC_SITE_URL: 'https://pixelverse.example',
      DATABASE_URL: 'postgresql://myuser:mypassword@db:5432/mydatabase',
      JWT_SECRET: 'change-me-to-a-long-random-secret',
      MINIO_ACCESS_KEY: 'admin',
      MINIO_SECRET_KEY: 'adminpas',
      // Set explicitly: env.ts also reads .env files, which must not change the outcome.
      ADMIN_PASSWORD: 'admin12345',
      SEED_DEMO: 'true',
    };
    const run = spawnSync(process.execPath, ['--import', 'tsx', '-e', "require('./src/config/env')"], {
      cwd: serverRoot,
      env,
      encoding: 'utf8',
      timeout: 30_000,
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('Unsafe production configuration');
    expect(run.stderr).toContain('SEED_DEMO');
    expect(run.stderr).toContain('ADMIN_PASSWORD');
  });
});
