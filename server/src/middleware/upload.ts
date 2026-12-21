import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { RequestHandler } from 'express';
import multer from 'multer';
import { env } from '../config/env';

const mb = (n: number) => n * 1024 * 1024;

/**
 * Browsers send multipart filenames as raw UTF-8; multer defaults to latin1, which turns
 * "отчёт.pdf" into "Ð¾Ñ‚Ñ‡Ñ‘Ñ‚.pdf". Every uploader must decode as UTF-8.
 */
const defParamCharset = 'utf8';
// @types/multer doesn't declare defParamCharset (multer itself supports it), hence the cast.
const upload = (opts: multer.Options) => multer({ ...opts, defParamCharset } as multer.Options);

/** In-memory single-file uploaders. Content is validated by magic-bytes downstream. */
export const imageUpload = upload({
  storage: multer.memoryStorage(),
  limits: { fileSize: mb(env.MAX_IMAGE_MB), files: 1 },
});

export const docUpload = upload({
  storage: multer.memoryStorage(),
  limits: { fileSize: mb(env.MAX_DOC_MB), files: 1 },
});

/**
 * Videos are large (up to MAX_VIDEO_MB, 1 GB by default): they go to a temp file on disk,
 * never into RAM — a few parallel uploads in memory would take the process down.
 * The route must delete `req.file.path` when done (multer removes partial files on errors).
 */
export const VIDEO_TMP_DIR = path.join(os.tmpdir(), 'pixelverse-uploads');
fs.mkdirSync(VIDEO_TMP_DIR, { recursive: true });

/** Assignment materials can be big too (a .unitypackage easily weighs hundreds of MB): disk, like video. */
export const materialUpload = upload({
  storage: multer.diskStorage({
    destination: VIDEO_TMP_DIR,
    filename: (_req, _file, cb) => cb(null, `${randomUUID()}.upload`),
  }),
  limits: { fileSize: mb(env.MAX_MATERIAL_MB), files: 1 },
});

/** Max files a student attaches to one submission. */
export const MAX_SUBMISSION_FILES = 10;

/** A student's work: several files, each up to MAX_SUBMISSION_MB, on disk (never in RAM). */
export const submissionUpload = upload({
  storage: multer.diskStorage({
    destination: VIDEO_TMP_DIR,
    filename: (_req, _file, cb) => cb(null, `${randomUUID()}.upload`),
  }),
  limits: { fileSize: mb(env.MAX_SUBMISSION_MB), files: MAX_SUBMISSION_FILES },
});

/**
 * Put right after a disk uploader: deletes its temp files once the response is done,
 * whatever happened in between (failed validation, an error in the service).
 */
export const removeTempFilesAfter: RequestHandler = (req, res, next) => {
  const list = Array.isArray(req.files) ? req.files : Object.values(req.files ?? {}).flat();
  const paths = [...list, ...(req.file ? [req.file] : [])].map((f) => f.path).filter(Boolean);
  if (paths.length) res.on('close', () => paths.forEach((p) => fs.rm(p, { force: true }, () => {})));
  next();
};

export const videoUpload = upload({
  storage: multer.diskStorage({
    destination: VIDEO_TMP_DIR,
    filename: (_req, _file, cb) => cb(null, `${randomUUID()}.upload`),
  }),
  limits: { fileSize: mb(env.MAX_VIDEO_MB), files: 1 },
});
