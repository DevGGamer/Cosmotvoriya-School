import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@prisma/client';
import { createUser, prisma, resetDb } from './helpers/db';
import { type Session, app, call, login, loginAs } from './helpers/http';
import { createCourse, enroll } from './helpers/factories';
import * as storage from '../src/lib/storage';

/** Pictures and files of a lesson guide. MinIO is replaced by a record of what was stored. */
const stored = vi.hoisted(() => new Set<string>());
vi.mock('../src/lib/storage', async (original) => ({
  ...(await original<typeof storage>()),
  putObjectFromFile: async (_bucket: string, key: string) => {
    stored.add(key);
    return key;
  },
  removeObject: async (_bucket: string, key: string) => {
    stored.delete(key);
  },
}));

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
let kit: Awaited<ReturnType<typeof createCourse>>;
let student: User;
let teacherS: Session, strangerS: Session, studentS: Session, methodist: Session, adminS: Session;

const upload = (s: Session, lessonId: string, name: string, buf: Buffer = PNG) =>
  request(app)
    .post(`/api/lessons/${lessonId}/guide/files`)
    .set('Cookie', s.cookies)
    .set('x-csrf-token', s.csrf)
    .set('X-Forwarded-For', `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`)
    .attach('file', buf, name);

beforeAll(async () => {
  await resetDb();
  const [teacher, stranger] = await Promise.all([createUser('TEACHER'), createUser('TEACHER')]);
  student = await createUser('STUDENT');
  teacherS = await login(teacher);
  strangerS = await login(stranger);
  studentS = await login(student);
  methodist = await loginAs('METHODOLOGIST');
  adminS = await loginAs('ADMIN');
  kit = await createCourse();
  await enroll(student, kit.course.id, teacher);
});

beforeEach(async () => {
  await prisma.lessonGuideFile.deleteMany();
  stored.clear();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('lesson guide files', () => {
  const guide = (s: Session) => call(s, 'GET', `/api/lessons/${kit.lesson.id}/guide`);

  it('the teacher of the course gets pictures to show and files to download', async () => {
    expect((await upload(methodist, kit.lesson.id, 'схема склада.png')).status).toBe(201);
    expect((await upload(methodist, kit.lesson.id, 'main.py', Buffer.from('print("Привет")\n'))).status).toBe(201);
    const res = await guide(teacherS);
    expect(res.status).toBe(200);
    const [pic, code] = res.body.files;
    expect(pic).toMatchObject({ name: 'схема склада.png', isImage: true, size: PNG.length });
    expect(pic.viewUrl).not.toContain('attachment');
    expect(pic.url).toContain('attachment');
    expect(code).toMatchObject({ name: 'main.py', isImage: false, viewUrl: null });
    expect(JSON.stringify(res.body)).not.toContain('objectKey');
  });

  it('is closed to strangers and never reaches the student', async () => {
    await upload(methodist, kit.lesson.id, 'reshenie.png');
    for (const s of [strangerS, studentS]) expect((await guide(s)).status).toBe(403);
    for (const path of [`/api/lessons/${kit.lesson.id}`, `/api/courses/${kit.course.id}/roadmap`, `/api/assignments/${kit.assignment.id}`]) {
      const res = await call(studentS, 'GET', path);
      expect(res.status, path).toBe(200);
      expect(JSON.stringify(res.body), path).not.toMatch(/reshenie|guides\/|guideFiles/);
    }
  });

  it('a lesson with files only is marked on the teacher map', async () => {
    await upload(methodist, kit.lesson.id, 'plan.png');
    const res = await call(teacherS, 'GET', `/api/courses/${kit.course.id}/roadmap`);
    expect(res.body.modules[0].lessons[0].hasGuide).toBe(true);
  });

  it('names stay unique in a lesson, also for parallel uploads, and safe for a link', async () => {
    const res = await Promise.all([1, 2, 3].map(() => upload(methodist, kit.lesson.id, 'image.png')));
    expect(res.map((r) => r.body.name).sort()).toEqual(['image-2.png', 'image-3.png', 'image.png']);
    expect((await upload(methodist, kit.lesson.id, 'IMAGE.png')).body.name).toBe('IMAGE-4.png');
    expect((await upload(methodist, kit.lesson.id, 'a<b>100%.png')).body.name).toBe('a-b-100-.png');
  });

  it('checks the bytes, not the name', async () => {
    const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(64, 0)]);
    expect((await upload(methodist, kit.lesson.id, 'photo.png', exe)).status).toBe(400);
    const fake = await upload(methodist, kit.lesson.id, 'page.png', Buffer.from('<script>alert(1)</script>'));
    expect(fake.body).toMatchObject({ isImage: false, viewUrl: null });
    expect(stored.size).toBe(1);
  });

  it('only the methodologist and the admin change files; unknown ids are 404', async () => {
    const { body } = await upload(methodist, kit.lesson.id, 'a.png');
    for (const s of [teacherS, studentS]) {
      expect((await upload(s, kit.lesson.id, 'x.png')).status).toBe(403);
      expect((await call(s, 'DELETE', `/api/lessons/guide-files/${body.id}`)).status).toBe(403);
    }
    expect((await upload(methodist, 'nope', 'x.png')).status).toBe(404);
    expect((await call(methodist, 'DELETE', `/api/lessons/guide-files/${body.id}`)).status).toBe(200);
    expect((await call(methodist, 'DELETE', `/api/lessons/guide-files/${body.id}`)).status).toBe(404);
    expect(stored.size).toBe(0);
  });

  it('deleting a lesson, a module or a course clears its stored files', async () => {
    for (const target of ['lessons', 'modules', 'courses'] as const) {
      const k = await createCourse();
      expect((await upload(methodist, k.lesson.id, 'a.png')).status).toBe(201);
      expect(stored.size).toBe(1);
      const id = { lessons: k.lesson.id, modules: k.lesson.moduleId, courses: k.course.id }[target];
      expect((await call(adminS, 'DELETE', `/api/${target}/${id}`)).status, target).toBe(200);
      expect(stored.size, target).toBe(0);
    }
  });
});
