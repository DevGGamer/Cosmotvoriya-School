import fs from 'node:fs';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { VIDEO_TMP_DIR, docUpload, imageUpload, videoUpload } from '../src/middleware/upload';
import { prisma, resetDb } from './helpers/db';
import { createCourse } from './helpers/factories';
import { type Session, app, loginAs } from './helpers/http';

let methodologist: Session;
let lessonId: string;

beforeAll(async () => {
  await resetDb();
  methodologist = await loginAs('METHODOLOGIST');
  lessonId = (await createCourse()).lesson.id;
});

afterAll(async () => {
  await prisma.$disconnect();
});

const tempFiles = () => new Set(fs.readdirSync(VIDEO_TMP_DIR));

describe('lesson video upload', () => {
  it('rejects a non-video file by its content (magic bytes), whatever the extension', async () => {
    const res = await request(app)
      .post(`/api/lessons/${lessonId}/video`)
      .set('Cookie', methodologist.cookies)
      .set('x-csrf-token', methodologist.csrf)
      .attach('file', Buffer.from('MZ this is really an .exe, not a video'), 'lesson.mp4');
    expect(res.status).toBe(400);
    const lesson = await prisma.lesson.findUniqueOrThrow({ where: { id: lessonId } });
    expect(lesson.videoKey).not.toContain(lessonId); // unchanged fixture key
  });

  it('streams through a temp file on disk and deletes it afterwards', async () => {
    const before = tempFiles();
    await request(app)
      .post(`/api/lessons/${lessonId}/video`)
      .set('Cookie', methodologist.cookies)
      .set('x-csrf-token', methodologist.csrf)
      .attach('file', Buffer.alloc(64 * 1024, 1), 'lesson.mp4')
      .expect(400);
    const leftovers = [...tempFiles()].filter((f) => !before.has(f));
    expect(leftovers).toEqual([]);
  });
});

describe('upload filenames', () => {
  // Browsers send multipart filenames as raw UTF-8; multer's latin1 default mangles Cyrillic.
  it.each([
    ['doc', docUpload],
    ['image', imageUpload],
    ['video', videoUpload],
  ])('keeps a Cyrillic filename intact (%s uploader)', async (_kind, uploader) => {
    const probe = express();
    probe.post('/probe', uploader.single('file'), (req, res) => {
      if (req.file?.path) fs.rmSync(req.file.path, { force: true });
      res.json({ name: req.file?.originalname });
    });
    const res = await request(probe).post('/probe').attach('file', Buffer.from('x'), 'отчёт по ДЗ.pdf');
    expect(res.body.name).toBe('отчёт по ДЗ.pdf');
  });
});
