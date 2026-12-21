import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';
import { productionConfigErrors } from './prodGuard';

// Load repo-root .env first (local dev), then any server/.env. In Docker the
// variables are injected into the environment and these calls no-op (dotenv
// never overrides already-set variables).
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const boolFromString = (def: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined ? def : v === 'true' || v === '1'));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  // 'production' only on the real server (docker-compose.prod.yml): strict prodGuard checks.
  DEPLOY_ENV: z.string().optional(),
  SERVER_PORT: z.coerce.number().int().positive().default(8000),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  // Comma-separated allowlist. Dev defaults cover Vite (5173) and the nginx SPA (3000).
  CORS_ORIGIN: z.string().default('http://localhost:3000,http://localhost:5173'),
  // Express "trust proxy": how many reverse proxies sit in front of the API.
  // 0 (default) = the API is reached directly, X-Forwarded-For is ignored (cannot be
  // spoofed to dodge rate limits). Set 1 when nginx/Caddy/a load balancer proxies /api.
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  PUBLIC_SITE_URL: z.string().default('http://localhost'),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().default('24h'),
  COOKIE_SECRET: z.string().min(16).optional(),

  // ── MinIO / object storage ──
  // Internal endpoint used for operations (e.g. "minio:9000" in Docker).
  MINIO_ENDPOINT: z.string().default('localhost:4000'),
  MINIO_ACCESS_KEY: z.string().min(1, 'MINIO_ACCESS_KEY is required'),
  MINIO_SECRET_KEY: z.string().min(1, 'MINIO_SECRET_KEY is required'),
  MINIO_USE_SSL: boolFromString(false),
  // Public endpoint used to sign browser-reachable presigned URLs
  // (e.g. "localhost:4000" in dev, or the public CDN/domain in prod).
  // Falls back to MINIO_ENDPOINT when unset (see resolved values below).
  MINIO_PUBLIC_ENDPOINT: z.string().optional(),
  MINIO_PUBLIC_USE_SSL: boolFromString(false),
  // Pinned so the SDK never does a network region lookup when signing URLs
  // (the public endpoint isn't reachable from inside the backend container).
  MINIO_REGION: z.string().default('us-east-1'),

  // ── Seed ──
  ADMIN_LOGIN: z.string().default('admin'),
  ADMIN_PASSWORD: z.string().min(6).default('admin12345'),
  SEED_DEMO: boolFromString(true),

  // ── Uploads ──
  MAX_IMAGE_MB: z.coerce.number().int().positive().default(5),
  MAX_DOC_MB: z.coerce.number().int().positive().default(20),
  MAX_VIDEO_MB: z.coerce.number().int().positive().default(1024),
  MAX_MATERIAL_MB: z.coerce.number().int().positive().default(500),
  // A student's work: a zipped Unity project or a .unitypackage, several files per submission.
  MAX_SUBMISSION_MB: z.coerce.number().int().positive().default(200),

  // ── Mail (optional; lead notifications) ──
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: boolFromString(false),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  MAIL_FROM: z.string().default('Космотвория <no-reply@kosmotvoriya.local>'),
  MAIL_TO: z.string().optional(),

  // ── Telegram bot (optional; without a token the bot is off and nothing is offered) ──
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_BOT_USERNAME: z.string().optional(), // without @, e.g. kosmotvoria_bot
  TELEGRAM_API_BASE: z.string().default('https://api.telegram.org'), // a proxy if api.telegram.org is unreachable

});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // Fail fast: never boot with an invalid/incomplete configuration.
  console.error('❌ Invalid environment configuration:');
  console.error(JSON.stringify(parsed.error.flatten().fieldErrors, null, 2));
  process.exit(1);
}

export const env = parsed.data;

// Production on a real domain must not boot with demo accounts or default secrets.
const prodErrors = productionConfigErrors(env);
if (prodErrors.length > 0) {
  console.error('❌ Unsafe production configuration (real deployment: DEPLOY_ENV=production or a public PUBLIC_SITE_URL):');
  for (const e of prodErrors) console.error(`   - ${e}`);
  process.exit(1);
}
export const isProd = env.NODE_ENV === 'production';

/**
 * Mark cookies `Secure` based on the public URL scheme (HTTPS), not NODE_ENV —
 * so a production build over plain HTTP (local Docker demo) still works.
 */
export const secureCookies = env.PUBLIC_SITE_URL.startsWith('https');

export const corsOrigins = env.CORS_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

/** Public MinIO endpoint for presigned URLs (defaults to the internal one). */
export const minioPublicEndpoint = env.MINIO_PUBLIC_ENDPOINT ?? env.MINIO_ENDPOINT;
