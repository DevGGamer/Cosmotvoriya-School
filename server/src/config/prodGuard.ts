/**
 * Production safety checks — pure (no side effects), so tests can call it directly.
 *
 * "Real" production = DEPLOY_ENV=production (set literally by docker-compose.prod.yml, so a
 * forgotten PUBLIC_SITE_URL can't silently turn checks off), or NODE_ENV=production with a public
 * site URL that is not localhost. The local Docker demo (NODE_ENV=production on http://localhost,
 * no DEPLOY_ENV) keeps its demo accounts and default passwords; a real deployment refuses to boot
 * with them, and also without HTTPS.
 */

/** Values shipped in .env.example / docker-compose defaults / docs — never valid in production. */
const KNOWN_DEFAULT_SECRETS = new Set([
  'admin12345',
  'demo12345',
  'change-me-to-a-long-random-secret',
  'adminpas',
  'mypassword',
  'admin',
]);

export interface GuardedEnv {
  NODE_ENV: string;
  /** 'production' on the real server (docker-compose.prod.yml) — strict checks regardless of URLs. */
  DEPLOY_ENV?: string;
  PUBLIC_SITE_URL: string;
  JWT_SECRET: string;
  ADMIN_PASSWORD: string;
  SEED_DEMO: boolean;
  MINIO_SECRET_KEY: string;
  DATABASE_URL: string;
  CORS_ORIGIN: string;
  MINIO_PUBLIC_USE_SSL: boolean;
}

export function isLocalSiteUrl(siteUrl: string): boolean {
  try {
    const host = new URL(siteUrl).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost');
  } catch {
    return false;
  }
}

export function isRealProduction(env: Pick<GuardedEnv, 'NODE_ENV' | 'PUBLIC_SITE_URL' | 'DEPLOY_ENV'>): boolean {
  if (env.DEPLOY_ENV === 'production') return true;
  return env.NODE_ENV === 'production' && !isLocalSiteUrl(env.PUBLIC_SITE_URL);
}

function databasePassword(url: string): string | null {
  try {
    return decodeURIComponent(new URL(url).password) || null;
  } catch {
    return null;
  }
}

/** Human-readable problems that must block a production boot. Empty list = OK. */
export function productionConfigErrors(env: GuardedEnv): string[] {
  if (!isRealProduction(env)) return [];
  const errors: string[] = [];

  if (env.NODE_ENV !== 'production') {
    errors.push('NODE_ENV: на боевом сервере должно быть production.');
  }
  if (!/^https:\/\//i.test(env.PUBLIC_SITE_URL) || isLocalSiteUrl(env.PUBLIC_SITE_URL)) {
    errors.push('PUBLIC_SITE_URL: нужен адрес сайта с https:// (без HTTPS cookie входа передаётся открытым текстом).');
  }
  const origins = env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean);
  if (!origins.length || origins.some((o) => !/^https:\/\//i.test(o) || isLocalSiteUrl(o))) {
    errors.push('CORS_ORIGIN: только адреса сайта с https:// (без localhost).');
  }
  if (!env.MINIO_PUBLIC_USE_SSL) {
    errors.push('MINIO_PUBLIC_USE_SSL: должно быть true — ссылки на видео и файлы идут по HTTPS (files.<домен>).');
  }

  if (env.JWT_SECRET.length < 32 || KNOWN_DEFAULT_SECRETS.has(env.JWT_SECRET)) {
    errors.push('JWT_SECRET: нужен случайный секрет длиной от 32 символов (например, `openssl rand -hex 32`).');
  }
  if (env.ADMIN_PASSWORD.length < 12 || KNOWN_DEFAULT_SECRETS.has(env.ADMIN_PASSWORD)) {
    errors.push('ADMIN_PASSWORD: задайте свой пароль администратора длиной от 12 символов (не admin12345).');
  }
  if (env.SEED_DEMO) {
    errors.push('SEED_DEMO: в проде должно быть false — демо-аккаунты с паролем demo12345 описаны в документации.');
  }
  if (KNOWN_DEFAULT_SECRETS.has(env.MINIO_SECRET_KEY)) {
    errors.push('MINIO_ROOT_PASSWORD / MINIO_SECRET_KEY: значение из .env.example, задайте своё.');
  }
  const dbPassword = databasePassword(env.DATABASE_URL);
  if (dbPassword && KNOWN_DEFAULT_SECRETS.has(dbPassword)) {
    errors.push('POSTGRES_PASSWORD: значение из .env.example, задайте своё.');
  }
  return errors;
}
