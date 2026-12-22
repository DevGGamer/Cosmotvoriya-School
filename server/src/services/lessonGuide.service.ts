import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { BadRequestError, ForbiddenError, NotFoundError } from '../core/AppError';
import { prisma } from '../lib/prisma';
import {
  BUCKETS,
  IMAGE_MIMES,
  MATERIAL_MIMES,
  downloadDisposition,
  extForMime,
  presignGet,
  putObjectFromFile,
  removeObject,
  sniffMaterialFromFile,
} from '../lib/storage';
import { teachesCourse } from './course.service';

/**
 * Teacher's guide of a lesson: the long version of the story, the lesson plan, grading
 * criteria and model answers. It holds solutions, so it lives in its own table and is
 * served only here — never together with the lesson a student opens.
 */
export async function getLessonGuide(viewerId: string, role: string, lessonId: string) {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      id: true,
      title: true,
      moduleId: true,
      storyNote: true,
      teachingNote: true,
      guide: { select: { content: true, updatedAt: true } },
      guideFiles: { orderBy: { createdAt: 'asc' } },
      assignments: {
        take: 1,
        orderBy: { order: 'asc' },
        select: { id: true, title: true, description: true, checkType: true, maxGrade: true },
      },
      module: { select: { title: true, courseId: true, course: { select: { title: true } } } },
    },
  });
  if (!lesson) throw new NotFoundError('Урок не найден');
  const { courseId } = lesson.module;
  if (role === 'TEACHER' && !(await teachesCourse(viewerId, courseId))) throw new ForbiddenError('Это не ваш курс');

  const modules = await prisma.module.findMany({
    where: { courseId },
    orderBy: { order: 'asc' },
    select: { id: true, lessons: { orderBy: { order: 'asc' }, select: { id: true, title: true } } },
  });
  const flat = modules.flatMap((m) => m.lessons);
  const idx = flat.findIndex((l) => l.id === lessonId);

  return {
    id: lesson.id,
    title: lesson.title,
    courseId,
    courseTitle: lesson.module.course.title,
    moduleTitle: lesson.module.title,
    moduleIndex: modules.findIndex((m) => m.id === lesson.moduleId) + 1,
    index: idx + 1,
    total: flat.length,
    prev: flat[idx - 1] ?? null,
    next: flat[idx + 1] ?? null,
    storyNote: lesson.storyNote,
    teachingNote: lesson.teachingNote,
    homework: lesson.assignments[0] ?? null,
    content: lesson.guide?.content ?? '',
    updatedAt: lesson.guide?.updatedAt ?? null,
    files: await Promise.all(lesson.guideFiles.map(guideFileDto)),
  };
}

/** Saves the guide; empty text removes it. */
export async function saveLessonGuide(lessonId: string, raw: string) {
  const exists = await prisma.lesson.findUnique({ where: { id: lessonId }, select: { id: true } });
  if (!exists) throw new NotFoundError('Урок не найден');
  const content = raw.trim();
  if (!content) {
    await prisma.lessonGuide.deleteMany({ where: { lessonId } });
    return { content: '', updatedAt: null };
  }
  return prisma.lessonGuide.upsert({
    where: { lessonId },
    create: { lessonId, content },
    update: { content },
    select: { content: true, updatedAt: true },
  });
}

// ── Pictures and files of the guide ──
export const MAX_GUIDE_FILES = 60;
/** The guide stays open for the whole lesson, so its links live longer than the usual hour. */
const LINK_TTL = 4 * 3600;

const guideFileDto = async (f: { id: string; objectKey: string; fileName: string; sizeBytes: number; isImage: boolean }) => ({
  id: f.id,
  name: f.fileName,
  size: f.sizeBytes,
  isImage: f.isImage,
  url: await presignGet(BUCKETS.materials, f.objectKey, LINK_TTL, downloadDisposition(f.fileName)).catch(() => null),
  /** Shown inside the text; only for real pictures (type checked by bytes). */
  viewUrl: f.isImage ? await presignGet(BUCKETS.materials, f.objectKey, LINK_TTL).catch(() => null) : null,
});

/** A name that is safe inside a Markdown link, split into its base and extension. */
function splitName(original: string): [string, string] {
  // eslint-disable-next-line no-control-regex
  const clean = original.normalize('NFC').replace(/[<>:"/\\|?*%\u0000-\u001f]/g, '-').trim() || 'file';
  const m = /^(.+)(\.[a-z0-9]{1,15})$/i.exec(clean);
  return m ? [m[1].slice(0, 150), m[2]] : [clean.slice(0, 150), ''];
}

/** One file per request; the upload is a temp file on disk. A taken name gets a number: schema-2.png. */
export async function addGuideFile(lessonId: string, file: Express.Multer.File) {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: { guideFiles: { select: { fileName: true } } },
  });
  if (!lesson) throw new NotFoundError('Урок не найден');
  if (lesson.guideFiles.length >= MAX_GUIDE_FILES) {
    throw new BadRequestError(`К уроку можно приложить не больше ${MAX_GUIDE_FILES} файлов`);
  }
  const mime = await sniffMaterialFromFile(file.path);
  if (!mime || !MATERIAL_MIMES.has(mime)) {
    throw new BadRequestError('Такой файл не подходит. Можно: картинки, PDF, DOCX, архивы ZIP, RAR, 7Z, .unitypackage и текстовые файлы с кодом');
  }

  const isImage = IMAGE_MIMES.has(mime);
  const [base, ext] = splitName(file.originalname);
  const keyExt = isImage ? extForMime(mime) : ext.slice(1).toLowerCase() || extForMime(mime);
  const objectKey = `guides/${lessonId}/${randomUUID()}.${keyExt}`;
  await putObjectFromFile(BUCKETS.materials, objectKey, file.path, mime);

  try {
    const taken = new Set(lesson.guideFiles.map((f) => f.fileName.toLowerCase()));
    for (let n = 1; n <= MAX_GUIDE_FILES * 2; n++) {
      const fileName = n === 1 ? `${base}${ext}` : `${base}-${n}${ext}`;
      if (taken.has(fileName.toLowerCase())) continue;
      try {
        const row = await prisma.lessonGuideFile.create({
          data: { lessonId, objectKey, fileName, sizeBytes: file.size, isImage },
        });
        return await guideFileDto(row);
      } catch (e) {
        // A parallel upload took the name in the meantime: try the next number.
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
      }
    }
    throw new BadRequestError('Переименуйте файл: такое имя уже занято');
  } catch (e) {
    await removeObject(BUCKETS.materials, objectKey).catch(() => {});
    throw e;
  }
}

export async function removeGuideFile(id: string) {
  const f = await prisma.lessonGuideFile.findUnique({ where: { id } });
  if (!f) throw new NotFoundError('Файл не найден');
  await prisma.lessonGuideFile.deleteMany({ where: { id } });
  await removeObject(BUCKETS.materials, f.objectKey).catch(() => {});
  return { ok: true };
}
