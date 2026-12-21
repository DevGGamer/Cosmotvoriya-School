import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '@prisma/client';
import { createUser, prisma, resetDb } from './helpers/db';
import { type Session, app, call, login } from './helpers/http';
import { createCourse, enroll } from './helpers/factories';
import { MATERIAL_MIMES, sniffMaterialFromFile, sniffMime } from '../src/lib/storage';
import { VIDEO_TMP_DIR } from '../src/middleware/upload';

/**
 * Assignment materials: several files per assignment (archive with pictures, .unitypackage,
 * starter code…), checked by their bytes, shown to the student with the assignment.
 * The builder can also play back the uploaded lesson videos.
 * (MinIO is unreachable in tests, so the storage step itself is not exercised here.)
 */
let methodologistS: Session;
let student: User;
let studentS: Session;
let assignmentId: string;
let lessonId: string;

const upload = (s: Session, id: string, buf: Buffer, name: string) =>
  request(app)
    .post(`/api/assignments/${id}/files`)
    .set('Cookie', s.cookies)
    .set('x-csrf-token', s.csrf)
    .set('X-Forwarded-For', `10.8.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`)
    .attach('file', buf, name);

const tmpFiles = async () => (await fs.readdir(VIDEO_TMP_DIR)).length;

beforeAll(async () => {
  await resetDb();
  methodologistS = await login(await createUser('METHODOLOGIST'));
  student = await createUser('STUDENT');
  studentS = await login(student);
  const { course, lesson, assignment } = await createCourse();
  assignmentId = assignment.id;
  lessonId = lesson.id;
  await enroll(student, course.id);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('material types', () => {
  const head = (bytes: number[]) => Buffer.concat([Buffer.from(bytes), Buffer.alloc(16, 0x41)]);

  it('recognises archives by their bytes (gzip covers .unitypackage)', () => {
    expect(sniffMime(head([0x1f, 0x8b, 0x08]))).toBe('application/gzip');
    expect(sniffMime(head([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00]))).toBe('application/vnd.rar');
    expect(sniffMime(head([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]))).toBe('application/x-7z-compressed');
    for (const m of ['application/gzip', 'application/vnd.rar', 'application/x-7z-compressed', 'text/plain']) {
      expect(MATERIAL_MIMES.has(m)).toBe(true);
    }
  });

  it('accepts starter code as text and refuses unknown binaries', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'materials-'));
    const code = path.join(dir, 'main.py');
    const exe = path.join(dir, 'game.exe');
    await fs.writeFile(code, 'print("Привет, космотворец!")\n');
    await fs.writeFile(exe, Buffer.concat([Buffer.from('MZ'), Buffer.alloc(64, 0)]));
    expect(await sniffMaterialFromFile(code)).toBe('text/plain');
    expect(await sniffMaterialFromFile(exe)).toBeNull();
    await fs.rm(dir, { recursive: true, force: true });
  });
});

describe('assignment materials', () => {
  it('refuses a file of an unknown type and leaves no temp file behind', async () => {
    const before = await tmpFiles();
    const res = await upload(methodologistS, assignmentId, Buffer.concat([Buffer.from('MZ'), Buffer.alloc(64, 0)]), 'tool.unitypackage');
    expect(res.status).toBe(400);
    expect(await prisma.assignmentFile.count()).toBe(0);
    expect(await tmpFiles()).toBe(before);
  });

  it('a student cannot add materials', async () => {
    const res = await upload(studentS, assignmentId, Buffer.from('print(1)\n'), 'main.py');
    expect(res.status).toBe(403);
  });

  it('the student gets every material, in the order they were added', async () => {
    const t = Date.now();
    await prisma.assignmentFile.createMany({
      data: [
        { assignmentId, objectKey: 'assignments/x/1.zip', fileName: 'Картинки.zip', sizeBytes: 2048, createdAt: new Date(t) },
        { assignmentId, objectKey: 'assignments/x/2.unitypackage', fileName: 'Level.unitypackage', sizeBytes: 5_000_000, createdAt: new Date(t + 1) },
      ],
    });
    const res = await call(studentS, 'GET', `/api/assignments/${assignmentId}`);
    expect(res.status).toBe(200);
    const files = res.body.assignment.files as { name: string; size: number; url: string | null }[];
    expect(files.map((f) => f.name)).toEqual(['Картинки.zip', 'Level.unitypackage']);
    expect(files[1].size).toBe(5_000_000);
    expect(JSON.stringify(res.body)).not.toContain('objectKey');
    expect(res.body.assignment).not.toHaveProperty('attachment');
  });

  it('the builder lists materials with the course assignments', async () => {
    const res = await call(methodologistS, 'GET', `/api/courses/${(await courseOfAssignment()).id}/assignments`);
    expect(res.status).toBe(200);
    const a = (res.body as { id: string; files: { name: string }[] }[]).find((x) => x.id === assignmentId)!;
    expect(a.files.map((f) => f.name)).toEqual(['Картинки.zip', 'Level.unitypackage']);
  });

  it('no more than 20 materials per assignment', async () => {
    await prisma.assignmentFile.createMany({
      data: Array.from({ length: 18 }, (_, i) => ({ assignmentId, objectKey: `assignments/x/f${i}.txt`, fileName: `f${i}.txt` })),
    });
    const res = await upload(methodologistS, assignmentId, Buffer.from('print(1)\n'), 'main.py');
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/20/);
  });

  it('removes one material; deleting the assignment removes the rest', async () => {
    const one = await prisma.assignmentFile.findFirstOrThrow({ where: { fileName: 'Картинки.zip' } });
    expect((await call(methodologistS, 'DELETE', `/api/assignments/files/${one.id}`)).status).toBe(200);
    expect(await prisma.assignmentFile.count({ where: { id: one.id } })).toBe(0);
    expect((await call(methodologistS, 'DELETE', `/api/assignments/files/${one.id}`)).status).toBe(404);

    expect((await call(methodologistS, 'DELETE', `/api/assignments/${assignmentId}`)).status).toBe(200);
    expect(await prisma.assignmentFile.count({ where: { assignmentId } })).toBe(0);
  });
});

describe('several files in a student\'s work', () => {
  let hwId: string;
  const submit = (buf: Buffer[], names: string[]) => {
    let r = request(app)
      .post(`/api/assignments/${hwId}/submit`)
      .set('Cookie', studentS.cookies)
      .set('x-csrf-token', studentS.csrf)
      .set('X-Forwarded-For', `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`)
      .field('codeContent', 'print(1)');
    buf.forEach((b, i) => (r = r.attach('files', b, names[i])));
    return r;
  };
  // Temp files are removed when the response closes: give it a moment.
  const settledTmp = async (expected: number) => {
    for (let i = 0; i < 20 && (await tmpFiles()) !== expected; i++) await new Promise((r) => setTimeout(r, 50));
    return tmpFiles();
  };

  beforeAll(async () => {
    const { course, assignment } = await createCourse();
    hwId = assignment.id;
    await enroll(student, course.id);
  });

  it('one bad file refuses the whole work, nothing saved, no temp files left', async () => {
    const before = await tmpFiles();
    const res = await submit(
      [Buffer.from('print("ok")\n'), Buffer.concat([Buffer.from('MZ'), Buffer.alloc(64, 0)])],
      ['main.py', 'cheat.exe'],
    );
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('cheat.exe');
    expect(await prisma.submission.count({ where: { assignmentId: hwId } })).toBe(0);
    expect(await settledTmp(before)).toBe(before);
  });

  it('no more than 10 files', async () => {
    const before = await tmpFiles();
    const many = Array.from({ length: 11 }, () => Buffer.from('print(1)\n'));
    const res = await submit(many, many.map((_, i) => `f${i}.py`));
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Слишком много файлов');
    expect(await settledTmp(before)).toBe(before);
  });

  it('a work without files is still accepted', async () => {
    const res = await call(studentS, 'POST', `/api/assignments/${hwId}/submit`, { body: { codeContent: 'print(2)' } });
    expect(res.status).toBe(200);
    expect(await prisma.submission.count({ where: { assignmentId: hwId, status: 'SUBMITTED' } })).toBe(1);
  });
});

describe('lesson video preview in the builder', () => {
  it('gives the methodologist links to the uploaded videos only', async () => {
    const res = await call(methodologistS, 'GET', `/api/lessons/${lessonId}/videos`);
    expect(res.status).toBe(200);
    expect(res.body.story).toBeNull(); // no story video uploaded
    expect(typeof res.body.teaching).toBe('string');
    expect((await call(studentS, 'GET', `/api/lessons/${lessonId}/videos`)).status).toBe(403);
  });
});

async function courseOfAssignment() {
  const a = await prisma.assignment.findUniqueOrThrow({
    where: { id: assignmentId },
    select: { lesson: { select: { module: { select: { course: { select: { id: true } } } } } } },
  });
  return a.lesson!.module.course;
}
