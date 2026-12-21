import fsPromises from 'node:fs/promises';
import { Client } from 'minio';
import sharp from 'sharp';
import { env, minioPublicEndpoint } from '../config/env';
import { logger } from './logger';

/** Fixed bucket allowlist — buckets are created at boot, never on demand. */
export const BUCKETS = {
  users: 'users',
  courses: 'courses',
  materials: 'materials',
  submissions: 'submissions',
  projects: 'projects',
} as const;
export type Bucket = (typeof BUCKETS)[keyof typeof BUCKETS];

function parseEndpoint(endpoint: string, useSSL: boolean): { endPoint: string; port: number } {
  const [host, port] = endpoint.split(':');
  return { endPoint: host, port: port ? Number(port) : useSSL ? 443 : 80 };
}

const internal = parseEndpoint(env.MINIO_ENDPOINT, env.MINIO_USE_SSL);
const publicEp = parseEndpoint(minioPublicEndpoint, env.MINIO_PUBLIC_USE_SSL);

/** Client used for all storage operations (internal Docker network endpoint). */
const opsClient = new Client({
  endPoint: internal.endPoint,
  port: internal.port,
  useSSL: env.MINIO_USE_SSL,
  accessKey: env.MINIO_ACCESS_KEY,
  secretKey: env.MINIO_SECRET_KEY,
  region: env.MINIO_REGION,
});

/**
 * Client used ONLY to sign browser-reachable presigned URLs. Presigning is a
 * pure local computation (no network), so configuring it with the public host
 * makes URLs reachable from the browser even when ops go through "minio:9000".
 */
const presignClient = new Client({
  endPoint: publicEp.endPoint,
  port: publicEp.port,
  useSSL: env.MINIO_PUBLIC_USE_SSL,
  accessKey: env.MINIO_ACCESS_KEY,
  secretKey: env.MINIO_SECRET_KEY,
  region: env.MINIO_REGION,
});

/** Create the known buckets if missing. Call once at startup. */
export async function ensureBuckets(): Promise<void> {
  for (const bucket of Object.values(BUCKETS)) {
    try {
      const exists = await opsClient.bucketExists(bucket);
      if (!exists) {
        await opsClient.makeBucket(bucket, '');
        logger.info(`Created MinIO bucket "${bucket}"`);
      }
    } catch (err) {
      logger.error({ err, bucket }, 'Failed ensuring MinIO bucket');
      throw err;
    }
  }
}

export async function putObject(
  bucket: Bucket,
  key: string,
  body: Buffer,
  mime: string,
): Promise<string> {
  await opsClient.putObject(bucket, key, body, body.length, { 'Content-Type': mime });
  return key;
}

/** Upload a file from disk (streamed by the SDK — the file is never loaded into memory). */
export async function putObjectFromFile(bucket: Bucket, key: string, filePath: string, mime: string): Promise<string> {
  await opsClient.fPutObject(bucket, key, filePath, { 'Content-Type': mime });
  return key;
}

/** Presigned GET URL reachable from the browser. TTL in seconds (default 1h).
 *  respHeaders can override response headers, e.g. force a download filename. */
export function presignGet(
  bucket: Bucket,
  key: string,
  ttlSeconds = 3600,
  respHeaders?: Record<string, string>,
): Promise<string> {
  return presignClient.presignedGetObject(bucket, key, ttlSeconds, respHeaders);
}

const MIME_EXT: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
export const extForMime = (mime: string): string => MIME_EXT[mime] ?? 'bin';

/** Our own object keys end with the extension of the sniffed type: an image can be shown inline. */
export const isImageKey = (key: string): boolean => /\.(png|jpe?g|webp|gif)$/i.test(key);

/** response-content-disposition that forces a download with a UTF-8 filename. */
export const downloadDisposition = (name: string): Record<string, string> => ({
  'response-content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
});

/** Presigned PUT URL for direct browser→MinIO uploads (large files, e.g. video). */
export function presignPut(bucket: Bucket, key: string, ttlSeconds = 3600): Promise<string> {
  return presignClient.presignedPutObject(bucket, key, ttlSeconds);
}

export async function removeObject(bucket: Bucket, key: string): Promise<void> {
  await opsClient.removeObject(bucket, key);
}

export async function objectExists(bucket: Bucket, key: string): Promise<boolean> {
  try {
    await opsClient.statObject(bucket, key);
    return true;
  } catch {
    return false;
  }
}

// ── Image processing (Sharp): strip EXIF, normalize orientation, cap size, WebP ──
export async function processImageToWebp(buffer: Buffer): Promise<Buffer> {
  // limitInputPixels: a tiny file that decodes to a gigantic image ("decompression bomb")
  // is refused instead of eating the server's memory. 40 MP covers any real photo.
  return sharp(buffer, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();
}

// ── Magic-bytes sniffing (never trust client Content-Type) ──
export const IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
export const DOC_MIMES = new Set([
  'application/pdf',
  'application/zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
export const VIDEO_MIMES = new Set(['video/mp4', 'video/webm']);

/** Documents + images accepted as assignment/submission attachments. */
export const ATTACHMENT_MIMES = new Set([...DOC_MIMES, ...IMAGE_MIMES]);

/**
 * Assignment materials from the methodologist: also other archives (.rar, .7z, gzip — a
 * Unity .unitypackage is a gzipped tar) and plain-text starter files (.py, .cs, .txt…).
 * They are always served as downloads (Content-Disposition: attachment), never rendered.
 */
export const MATERIAL_MIMES = new Set([
  ...ATTACHMENT_MIMES,
  'application/gzip',
  'application/vnd.rar',
  'application/x-7z-compressed',
  'text/plain',
]);

/** True when the bytes look like UTF-8 text: no NUL bytes and they decode cleanly. */
function looksLikeText(buf: Buffer): boolean {
  if (buf.length === 0 || buf.includes(0)) return false;
  // The sample may end in the middle of a multi-byte character: allow up to 3 cut bytes.
  for (let cut = 0; cut <= Math.min(3, buf.length - 1); cut++) {
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(buf.subarray(0, buf.length - cut));
      return true;
    } catch {
      /* try a shorter sample */
    }
  }
  return false;
}

/** Type of an assignment material on disk: magic bytes first, then a plain-text check. */
export async function sniffMaterialFromFile(filePath: string): Promise<string | null> {
  const fh = await fsPromises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(8192);
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
    const head = buf.subarray(0, bytesRead);
    return sniffMime(head) ?? (looksLikeText(head) ? 'text/plain' : null);
  } finally {
    await fh.close();
  }
}

/** Detect a file's true MIME from its leading bytes; null if unrecognized. */
/** sniffMime for a file on disk: reads only the first bytes. */
export async function sniffMimeFromFile(filePath: string): Promise<string | null> {
  const fh = await fsPromises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(16);
    const { bytesRead } = await fh.read(buf, 0, 16, 0);
    return sniffMime(buf.subarray(0, bytesRead));
  } finally {
    await fh.close();
  }
}

export function sniffMime(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP')
    return 'image/webp';
  if (buf.toString('ascii', 0, 4) === 'GIF8') return 'image/gif';
  if (buf.toString('ascii', 0, 4) === '%PDF') return 'application/pdf';
  if (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04)
    return 'application/zip'; // also covers .docx (zip container)
  if (buf.toString('ascii', 4, 8) === 'ftyp') return 'video/mp4';
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'video/webm';
  if (buf[0] === 0x1f && buf[1] === 0x8b) return 'application/gzip'; // .gz, .tgz, .unitypackage
  if (buf.toString('ascii', 0, 6) === 'Rar!\x1a\x07') return 'application/vnd.rar';
  if (buf[0] === 0x37 && buf[1] === 0x7a && buf[2] === 0xbc && buf[3] === 0xaf && buf[4] === 0x27 && buf[5] === 0x1c)
    return 'application/x-7z-compressed';
  return null;
}
