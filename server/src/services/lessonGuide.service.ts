import { ForbiddenError, NotFoundError } from '../core/AppError';
import { prisma } from '../lib/prisma';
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
