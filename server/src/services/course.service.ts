import type { Course, Prisma } from '@prisma/client';
import { inviteReviewAfterModule } from './showcase.service';
import { prisma } from '../lib/prisma';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../core/AppError';
import { slugify, randomSuffix } from '../utils/slug';
import {
  presignGet,
  putObject,
  putObjectFromFile,
  sniffMime,
  sniffMimeFromFile,
  processImageToWebp,
  removeObject,
  BUCKETS,
  IMAGE_MIMES,
  DOC_MIMES,
  VIDEO_MIMES,
} from '../lib/storage';
import { trackActivity } from './activity.service';
import { evaluateAchievements } from './achievement.service';
import { notify, notifyMany } from './notification.service';
import type { CourseCreateInput, CourseUpdateInput, ModuleInput, LessonInput } from '../schemas/course.schema';

const emptyToNull = (v: string | null | undefined) => (v ? v : null);

async function uniqueSlug(base: string): Promise<string> {
  let slug = base;
  for (let i = 0; i < 6; i++) {
    const exists = await prisma.course.findUnique({ where: { slug }, select: { id: true } });
    if (!exists) return slug;
    slug = `${base}-${randomSuffix()}`;
  }
  return `${base}-${randomSuffix()}`;
}

// ── Admin/methodologist list (with structure counts) ──
// A manager sells only what is on the site: drafts and courses under review stay
// with the methodologist and the admin.
const managerSees = (role?: string) => (role === 'MANAGER' ? { status: 'PUBLISHED' as const } : {});

export async function listCourses(role?: string) {
  const courses = await prisma.course.findMany({
    where: managerSees(role),
    orderBy: { order: 'asc' },
    include: { _count: { select: { modules: true, enrollments: true } } },
  });
  return courses.map((c) => ({
    id: c.id,
    name: c.title,
    title: c.title,
    description: c.description,
    slug: c.slug,
    status: c.status,
    reviewNote: c.reviewNote,
    submittedAt: c.submittedAt,
    icon: c.icon,
    colorFrom: c.colorFrom,
    colorTo: c.colorTo,
    planetType: c.planetType,
    ageRange: c.ageRange,
    difficulty: c.difficulty,
    durationText: c.durationText,
    isFeatured: c.isFeatured,
    price: c.price,
    moduleCount: c._count.modules,
    studentCount: c._count.enrollments,
  }));
}

const structureInclude = {
  modules: {
    orderBy: { order: 'asc' },
    include: {
      lessons: { orderBy: { order: 'asc' }, include: { materials: true } },
    },
  },
} satisfies Prisma.CourseInclude;

export async function getCourseWithStructure(id: string) {
  const c = await prisma.course.findUnique({ where: { id }, include: structureInclude });
  if (!c) throw new NotFoundError('Курс не найден');
  return c;
}

export async function createCourse(input: CourseCreateInput, authorId?: string) {
  if (input.status && input.status !== 'DRAFT') {
    throw new BadRequestError('Новый курс создаётся черновиком — опубликовать его можно после проверки');
  }
  const slug = await uniqueSlug(input.slug ? slugify(input.slug) : slugify(input.title));
  return prisma.course.create({
    data: {
      slug,
      title: input.title,
      description: input.description || '',
      status: 'DRAFT', // публикация — только через проверку (submitCourseForReview → publishCourse)
      ageRange: emptyToNull(input.ageRange),
      difficulty: emptyToNull(input.difficulty),
      durationText: emptyToNull(input.durationText),
      icon: emptyToNull(input.icon),
      colorFrom: emptyToNull(input.colorFrom),
      colorTo: emptyToNull(input.colorTo),
      planetType: input.planetType ?? null,
      isFeatured: input.isFeatured ?? false,
      rating: input.rating ?? null,
      skills: input.skills ?? [],
      price: input.price ?? null,
      salesPitch: emptyToNull(input.salesPitch),
      internalNotes: emptyToNull(input.internalNotes),
      authorId: authorId ?? null,
    },
  });
}

export async function updateCourse(id: string, input: CourseUpdateInput, role: string) {
  const data: Prisma.CourseUpdateInput = {};
  if (input.title !== undefined) data.title = input.title;
  if (input.description !== undefined) data.description = input.description || '';
  if (input.status !== undefined) {
    const current = await prisma.course.findUnique({ where: { id }, select: { status: true } });
    if (!current) throw new NotFoundError('Курс не найден');
    if (input.status !== current.status) {
      // Publishing goes through review only. Via PUT: anyone with edit rights may take a course
      // back to draft; archiving is the admin's call.
      if (input.status === 'REVIEW' || input.status === 'PUBLISHED') {
        throw new BadRequestError('Статус «На проверке» и «Опубликован» ставится кнопками согласования');
      }
      if (input.status === 'ARCHIVED' && role !== 'ADMIN') {
        throw new ForbiddenError('Отправить курс в архив может только администратор');
      }
      data.status = input.status;
    }
  }
  if (input.slug) data.slug = await uniqueSlug(slugify(input.slug));
  if (input.ageRange !== undefined) data.ageRange = emptyToNull(input.ageRange);
  if (input.difficulty !== undefined) data.difficulty = emptyToNull(input.difficulty);
  if (input.durationText !== undefined) data.durationText = emptyToNull(input.durationText);
  if (input.icon !== undefined) data.icon = emptyToNull(input.icon);
  if (input.colorFrom !== undefined) data.colorFrom = emptyToNull(input.colorFrom);
  if (input.colorTo !== undefined) data.colorTo = emptyToNull(input.colorTo);
  if (input.planetType !== undefined) data.planetType = input.planetType;
  if (input.isFeatured !== undefined) data.isFeatured = input.isFeatured;
  if (input.rating !== undefined) data.rating = input.rating ?? null;
  if (input.skills !== undefined) data.skills = input.skills;
  if (input.importance !== undefined) data.importance = input.importance?.trim() || null;
  if (input.skillsGained !== undefined) data.skillsGained = input.skillsGained as Prisma.InputJsonValue;
  if (input.outcomes !== undefined) data.outcomes = input.outcomes as Prisma.InputJsonValue;
  if (input.projectsShowcase !== undefined)
    data.projectsShowcase = input.projectsShowcase as Prisma.InputJsonValue;
  if (input.instructorsShowcase !== undefined)
    data.instructorsShowcase = input.instructorsShowcase as Prisma.InputJsonValue;
  if (input.price !== undefined) data.price = input.price ?? null;
  if (input.salesPitch !== undefined) data.salesPitch = emptyToNull(input.salesPitch);
  if (input.internalNotes !== undefined) data.internalNotes = emptyToNull(input.internalNotes);
  try {
    return await prisma.course.update({ where: { id }, data });
  } catch {
    throw new NotFoundError('Курс не найден');
  }
}

/**
 * Deleting cascades to enrollments, bookings, progress, submissions and grades. A methodologist
 * may delete only what no student has touched yet; anything with student data is the admin's call.
 */
const ONLY_ADMIN_DELETES = 'Здесь уже есть данные учеников (записи, прогресс или сданные задания) — удалить может только администратор';

async function studentDataIn(scope: { courseId?: string; moduleId?: string; lessonId?: string }) {
  const lessonWhere: Prisma.LessonWhereInput = scope.lessonId
    ? { id: scope.lessonId }
    : scope.moduleId
      ? { moduleId: scope.moduleId }
      : { module: { courseId: scope.courseId } };
  const assignmentWhere: Prisma.AssignmentWhereInput = scope.lessonId
    ? { lessonId: scope.lessonId }
    : scope.moduleId
      ? { OR: [{ moduleId: scope.moduleId }, { lesson: { moduleId: scope.moduleId } }] }
      : { OR: [{ module: { courseId: scope.courseId } }, { lesson: { module: { courseId: scope.courseId } } }] };
  const [progress, submissions] = await Promise.all([
    prisma.lessonProgress.count({ where: { lesson: lessonWhere } }),
    prisma.submission.count({ where: { assignment: assignmentWhere } }),
  ]);
  return progress + submissions > 0;
}

/** Deletes and then clears the stored guide files of the lessons that went with it. */
async function withGuideFiles<T>(where: Prisma.LessonWhereInput, del: () => Promise<T>): Promise<T> {
  const files = await prisma.lessonGuideFile.findMany({ where: { lesson: where }, select: { objectKey: true } });
  const result = await del();
  await Promise.all(files.map((f) => removeObject(BUCKETS.materials, f.objectKey).catch(() => {})));
  return result;
}

export async function deleteCourse(id: string, role: string = 'ADMIN') {
  const course = await prisma.course.findUnique({
    where: { id },
    select: { status: true, _count: { select: { enrollments: true } } },
  });
  if (!course) throw new NotFoundError('Курс не найден');
  if (role !== 'ADMIN') {
    if (course.status !== 'DRAFT') {
      throw new ForbiddenError('Удалить можно только черновик. Опубликованный или отправленный на проверку курс удаляет администратор');
    }
    if (course._count.enrollments > 0 || (await studentDataIn({ courseId: id }))) throw new ForbiddenError(ONLY_ADMIN_DELETES);
  }
  await withGuideFiles({ module: { courseId: id } }, () => prisma.course.delete({ where: { id } }));
}

// ── Modules ──
export async function addModule(courseId: string, input: ModuleInput) {
  const count = await prisma.module.count({ where: { courseId } });
  return prisma.module.create({
    data: { courseId, title: input.title, skills: input.skills ?? [], order: input.order ?? count },
  });
}

export async function updateModule(id: string, input: ModuleInput) {
  try {
    return await prisma.module.update({
      where: { id },
      data: { title: input.title, ...(input.skills ? { skills: input.skills } : {}) },
    });
  } catch {
    throw new NotFoundError('Модуль не найден');
  }
}

export async function deleteModule(id: string, role: string = 'ADMIN') {
  if (role !== 'ADMIN' && (await studentDataIn({ moduleId: id }))) throw new ForbiddenError(ONLY_ADMIN_DELETES);
  try {
    await withGuideFiles({ moduleId: id }, () => prisma.module.delete({ where: { id } }));
  } catch {
    throw new NotFoundError('Модуль не найден');
  }
}

export async function reorderModules(courseId: string, ids: string[]) {
  // Only this course's modules move; ids from another course are ignored.
  await prisma.$transaction(ids.map((id, i) => prisma.module.updateMany({ where: { id, courseId }, data: { order: i } })));
}

// ── Lessons ──
export async function addLesson(moduleId: string, input: LessonInput) {
  const count = await prisma.lesson.count({ where: { moduleId } });
  return prisma.lesson.create({
    data: {
      moduleId,
      title: input.title,
      type: input.type ?? 'VIDEO',
      order: input.order ?? count,
      durationSec: input.durationSec ?? null,
    },
  });
}

export async function updateLesson(id: string, input: LessonInput) {
  try {
    return await prisma.lesson.update({
      where: { id },
      data: {
        title: input.title,
        ...(input.type ? { type: input.type } : {}),
        ...(input.durationSec !== undefined ? { durationSec: input.durationSec ?? null } : {}),
        ...(input.storyNote !== undefined ? { storyNote: input.storyNote || null } : {}),
        ...(input.teachingNote !== undefined ? { teachingNote: input.teachingNote || null } : {}),
      },
    });
  } catch {
    throw new NotFoundError('Урок не найден');
  }
}

export async function deleteLesson(id: string, role: string = 'ADMIN') {
  if (role !== 'ADMIN' && (await studentDataIn({ lessonId: id }))) throw new ForbiddenError(ONLY_ADMIN_DELETES);
  try {
    await withGuideFiles({ id }, () => prisma.lesson.delete({ where: { id } }));
  } catch {
    throw new NotFoundError('Урок не найден');
  }
}

export async function reorderLessons(moduleId: string, ids: string[]) {
  // Only this module's lessons move; ids from another module are ignored.
  await prisma.$transaction(ids.map((id, i) => prisma.lesson.updateMany({ where: { id, moduleId }, data: { order: i } })));
}

// ── Student: my courses with progress ──
export async function listMyCourses(studentId: string) {
  const enrollments = await prisma.enrollment.findMany({
    where: { studentId },
    orderBy: { createdAt: 'desc' },
    include: {
      teacher: true,
      course: { include: structureInclude },
    },
  });

  const completed = await prisma.lessonProgress.findMany({
    where: { studentId },
    select: { lessonId: true },
  });
  const doneSet = new Set(completed.map((p) => p.lessonId));

  return enrollments.map((e, idx) => {
    const course = e.course;
    const lessons = course.modules.flatMap((m) => m.lessons);
    const total = lessons.length;
    const done = lessons.filter((l) => doneSet.has(l.id)).length;
    // The next location to explore: the first lesson not done yet (the map unlocks in order).
    let next: { id: string; title: string; moduleTitle: string; index: number } | null = null;
    let n = 0;
    for (const m of course.modules) {
      for (const l of m.lessons) {
        n += 1;
        if (!next && !doneSet.has(l.id)) next = { id: l.id, title: l.title, moduleTitle: m.title, index: n };
      }
    }
    return {
      id: course.id,
      next: e.access === 'FULL' ? next : null,
      name: course.id,
      slug: course.slug,
      title: course.title,
      description: course.description,
      level: course.difficulty ?? '',
      duration: course.durationText ?? '',
      icon: course.icon,
      colorFrom: course.colorFrom,
      colorTo: course.colorTo,
      planetType: course.planetType,
      progress: total ? Math.round((done / total) * 100) : 0,
      totalLessons: total,
      completedLessons: done,
      access: e.access,
      isActive: idx === 0,
      startDate: e.startDate,
      instructor: e.teacher ? `${e.teacher.name} ${e.teacher.surname}` : null,
      modules: course.modules.map((m) => ({
        id: m.id,
        title: m.title,
        skills: m.skills,
        lessons: m.lessons.map((l) => ({
          id: l.id,
          title: l.title,
          type: l.type,
          durationSec: l.durationSec,
          hasVideo: !!l.videoKey,
          completed: doneSet.has(l.id),
        })),
      })),
    };
  });
}

/** Single lesson for the player — presigned video URL if the student is enrolled. */
const presignOrNull = async (key: string | null) =>
  key ? presignGet(BUCKETS.courses, key).catch(() => null) : null;

/** The course builder plays back what was uploaded into a lesson (methodologist/admin). */
export async function getLessonVideoUrls(lessonId: string) {
  const l = await prisma.lesson.findUnique({ where: { id: lessonId }, select: { storyVideoKey: true, videoKey: true } });
  if (!l) throw new NotFoundError('Урок не найден');
  const [story, teaching] = await Promise.all([presignOrNull(l.storyVideoKey), presignOrNull(l.videoKey)]);
  return { story, teaching };
}

/**
 * Server side of the map lock (same rule as the roadmap): a lesson opens once it or the one
 * before it — in map order — is completed. Without it a student could open or complete any
 * lesson straight through the API and collect coins out of order.
 */
export async function assertLessonUnlocked(studentId: string, courseId: string, lessonId: string) {
  const modules = await prisma.module.findMany({
    where: { courseId },
    orderBy: { order: 'asc' },
    select: { lessons: { orderBy: { order: 'asc' }, select: { id: true } } },
  });
  const flat = modules.flatMap((m) => m.lessons.map((l) => l.id));
  const idx = flat.indexOf(lessonId);
  if (idx <= 0) return;
  const done = await prisma.lessonProgress.count({ where: { studentId, lessonId: { in: [lessonId, flat[idx - 1]] } } });
  if (!done) throw new ForbiddenError('Эта локация пока закрыта — сначала пройдите предыдущую');
}

export async function getLessonForStudent(studentId: string, lessonId: string) {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: {
      module: {
        select: {
          courseId: true,
          title: true,
          course: { select: { title: true, slug: true, colorFrom: true, colorTo: true, planetType: true } },
        },
      },
      materials: true,
      assignments: { select: { id: true, title: true, checkType: true, maxGrade: true } },
    },
  });
  if (!lesson) throw new NotFoundError('Урок не найден');
  const courseId = lesson.module.courseId;
  const enrolled = await prisma.enrollment.findFirst({
    where: { studentId, courseId },
    select: { id: true, access: true },
  });
  if (!enrolled) throw new ForbiddenError('Вы не записаны на этот курс');
  if (enrolled.access === 'TRIAL')
    throw new ForbiddenError('Пробный доступ — уроки откроются после покупки курса');
  await assertLessonUnlocked(studentId, courseId, lessonId);

  // Ordered lessons of the course → prev/next navigation.
  const modules = await prisma.module.findMany({
    where: { courseId },
    orderBy: { order: 'asc' },
    include: { lessons: { orderBy: { order: 'asc' }, select: { id: true, title: true } } },
  });
  const flatLessons = modules.flatMap((m) => m.lessons);
  const flat = flatLessons.map((l) => l.id);
  const idx = flat.indexOf(lessonId);
  const moduleIndex = modules.findIndex((m) => m.id === lesson.moduleId);

  const progress = await prisma.lessonProgress.findUnique({
    where: { studentId_lessonId: { studentId, lessonId } },
    select: { id: true },
  });

  const [storyVideoUrl, videoUrl] = await Promise.all([
    presignOrNull(lesson.storyVideoKey),
    presignOrNull(lesson.videoKey),
  ]);

  // Homework (first assignment on this lesson) + student's submission state.
  let homework: {
    id: string;
    title: string;
    checkType: string;
    maxGrade: number;
    submitted: boolean;
    grade: number | null;
    // RETURNED = the teacher asked for rework; returnNote says what to fix.
    status: string | null;
    returnNote: string | null;
  } | null = null;
  const a = lesson.assignments[0];
  if (a) {
    const sub = await prisma.submission.findUnique({
      where: { assignmentId_studentId: { assignmentId: a.id, studentId } },
      include: { feedback: { select: { grade: true } } },
    });
    homework = {
      id: a.id,
      title: a.title,
      checkType: a.checkType,
      maxGrade: a.maxGrade,
      submitted: !!sub,
      grade: sub?.feedback?.grade ?? null,
      status: sub?.status ?? null,
      returnNote: sub?.status === 'RETURNED' ? sub.returnNote : null,
    };
  }

  return {
    id: lesson.id,
    title: lesson.title,
    moduleTitle: lesson.module.title,
    moduleIndex: moduleIndex + 1,
    courseId,
    course: lesson.module.course,
    index: idx + 1,
    total: flat.length,
    nextLessonTitle: idx >= 0 && idx < flat.length - 1 ? flatLessons[idx + 1].title : null,
    storyVideoUrl,
    videoUrl,
    storyNote: lesson.storyNote,
    teachingNote: lesson.teachingNote,
    completed: !!progress,
    materials: lesson.materials.map((m) => ({ id: m.id, title: m.title })),
    homework,
    canProceed: homework ? homework.submitted : true,
    prevLessonId: idx > 0 ? flat[idx - 1] : null,
    nextLessonId: idx >= 0 && idx < flat.length - 1 ? flat[idx + 1] : null,
  };
}

export async function completeLesson(studentId: string, lessonId: string) {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: { module: { select: { courseId: true } }, assignments: { select: { id: true } } },
  });
  if (!lesson) throw new NotFoundError('Урок не найден');
  const enrolled = await prisma.enrollment.findFirst({
    where: { studentId, courseId: lesson.module.courseId },
    select: { id: true, access: true },
  });
  if (!enrolled) throw new ForbiddenError('Вы не записаны на этот курс');
  if (enrolled.access === 'TRIAL') throw new ForbiddenError('Пробный доступ — урок недоступен');
  await assertLessonUnlocked(studentId, lesson.module.courseId, lessonId);

  // Gate: homework must be submitted before the lesson can be completed.
  if (lesson.assignments.length) {
    const sub = await prisma.submission.findFirst({
      where: { assignmentId: { in: lesson.assignments.map((a) => a.id) }, studentId },
      select: { id: true },
    });
    if (!sub) throw new ForbiddenError('Сначала сдайте домашнее задание');
  }

  // Award coins exactly once — only when the LessonProgress row is genuinely created.
  // createMany(skipDuplicates) is an atomic INSERT … ON CONFLICT DO NOTHING: concurrent
  // double-submits collide on the unique (studentId, lessonId) and only one gets count===1,
  // so coins are never double-credited (and no caught-exception noise in the logs).
  let firstCompletion = false;
  await prisma.$transaction(async (tx) => {
    const created = await tx.lessonProgress.createMany({
      data: [{ studentId, lessonId }],
      skipDuplicates: true,
    });
    if (created.count > 0) {
      firstCompletion = true;
      await tx.user.update({ where: { id: studentId }, data: { coins: { increment: 10 } } });
    }
  });
  await trackActivity(studentId);

  const coinsAwarded = firstCompletion ? 10 : 0;

  const total = await prisma.lesson.count({ where: { module: { courseId: lesson.module.courseId } } });
  const done = await prisma.lessonProgress.count({
    where: { studentId, lesson: { module: { courseId: lesson.module.courseId } } },
  });
  const progress = total ? Math.round((done / total) * 100) : 0;

  // Auto-grant any achievements the student now qualifies for (lessons, courses, …).
  const awarded = (await evaluateAchievements(studentId)).map((a) => a.name);
  // A whole module done → invite the parents to leave a review (once per module, best-effort).
  if (firstCompletion) void inviteReviewAfterModule(studentId, lessonId).catch(() => {});

  return { ok: true, progress, coinsAwarded, awarded };
}

/** Does this teacher teach the course: has a student on it, or is assigned to it. */
export async function teachesCourse(teacherId: string, courseId: string): Promise<boolean> {
  if (await prisma.enrollment.count({ where: { courseId, teacherId } })) return true;
  return (await prisma.teacherAssignment.count({ where: { courseId, teacherId } })) > 0;
}

/** Game-map roadmap for a student: modules (regions) + lessons (nodes) with state. */
export async function getCourseRoadmap(viewerId: string, courseId: string, role = 'STUDENT') {
  // Students see their own progress (enrollment-gated). Privileged roles
  // (admin/methodologist/manager/teacher/parent) get a read-only preview
  // with everything unlocked — used e.g. when opening a course from the schedule.
  const isStudent = role === 'STUDENT';
  let enrollment: { id: string; access: string; teacherId: string | null } | null = null;
  if (isStudent) {
    enrollment = await prisma.enrollment.findFirst({
      where: { studentId: viewerId, courseId },
      select: { id: true, access: true, teacherId: true },
    });
    if (!enrollment) throw new ForbiddenError('Вы не записаны на этот курс');
  } else if (role === 'TEACHER') {
    // A teacher previews only courses they teach (not every draft in the school).
    if (!(await teachesCourse(viewerId, courseId))) throw new ForbiddenError('Это не ваш курс');
  } else if (role === 'PARENT') {
    // A parent previews only their children's courses.
    const child = await prisma.enrollment.count({ where: { courseId, student: { childLinks: { some: { parentId: viewerId } } } } });
    if (!child) throw new ForbiddenError('Этот курс не проходит ваш ребёнок');
  } else if (role !== 'ADMIN' && role !== 'METHODOLOGIST' && role !== 'MANAGER') {
    throw new ForbiddenError('Недостаточно прав');
  }
  const isTrial = isStudent && enrollment!.access === 'TRIAL';
  // Who may open the teacher's guide of a lesson (same roles as GET /lessons/:id/guide).
  const readsGuides = role === 'TEACHER' || role === 'ADMIN' || role === 'METHODOLOGIST';
  const course = await prisma.course.findFirst({
    where: { id: courseId, ...managerSees(role) },
    // slug seeds the course's pixel planet — the same planet as on the landing.
    select: { id: true, slug: true, title: true, description: true, icon: true, colorFrom: true, colorTo: true, planetType: true },
  });
  if (!course) throw new NotFoundError('Курс не найден');

  const modules = await prisma.module.findMany({
    where: { courseId },
    orderBy: { order: 'asc' },
    include: {
      lessons: {
        orderBy: { order: 'asc' },
        include: { assignments: { select: { id: true } }, guide: { select: { lessonId: true } }, _count: { select: { guideFiles: true } } },
      },
    },
  });
  const completed = isStudent
    ? await prisma.lessonProgress.findMany({ where: { studentId: viewerId }, select: { lessonId: true } })
    : [];
  const doneSet = new Set(completed.map((p) => p.lessonId));
  // Homework state per assignment, so the map can show «на доработке» / «проверено».
  const subs = isStudent
    ? await prisma.submission.findMany({
        where: { studentId: viewerId, assignment: { lesson: { module: { courseId } } } },
        select: { assignmentId: true, status: true },
      })
    : [];
  const subStatus = new Map(subs.map((x) => [x.assignmentId, x.status as string]));

  const flat = modules.flatMap((m) => m.lessons);
  let currentAssigned = false;
  const state = new Map<string, { completed: boolean; locked: boolean; current: boolean }>();
  flat.forEach((l, i) => {
    if (!isStudent) {
      // Preview: all lessons accessible, no personal progress.
      state.set(l.id, { completed: false, locked: false, current: false });
      return;
    }
    if (isTrial) {
      // Trial access: roadmap fully locked — only the trial-lesson screen is shown.
      state.set(l.id, { completed: false, locked: true, current: false });
      return;
    }
    const isDone = doneSet.has(l.id);
    const prevDone = i === 0 ? true : doneSet.has(flat[i - 1].id);
    const locked = !isDone && !prevDone;
    let current = false;
    if (!isDone && prevDone && !currentAssigned) {
      current = true;
      currentAssigned = true;
    }
    state.set(l.id, { completed: isDone, locked, current });
  });

  const total = flat.length;
  const done = isTrial ? 0 : flat.filter((l) => doneSet.has(l.id)).length;

  // Trial access → surface the teacher + meeting link + booked trial slot for the trial screen.
  let trial:
    | {
        teacher: { name: string; surname: string; meetingUrl: string | null } | null;
        booking: { date: string | null; startMin: number; durationMin: number } | null;
      }
    | undefined;
  if (isTrial) {
    const [teacher, booking] = await Promise.all([
      enrollment!.teacherId
        ? prisma.user.findUnique({
            where: { id: enrollment!.teacherId },
            select: { name: true, surname: true, meetingUrl: true },
          })
        : Promise.resolve(null),
      prisma.classBooking.findFirst({
        where: { studentId: viewerId, courseId, kind: 'TRIAL' },
        orderBy: { createdAt: 'desc' },
        select: { date: true, startMin: true, durationMin: true },
      }),
    ]);
    trial = {
      teacher: teacher
        ? { name: teacher.name, surname: teacher.surname, meetingUrl: teacher.meetingUrl }
        : null,
      booking: booking
        ? {
            date: booking.date ? booking.date.toISOString().slice(0, 10) : null,
            startMin: booking.startMin,
            durationMin: booking.durationMin,
          }
        : null,
    };
  }

  return {
    course,
    access: isStudent ? enrollment!.access : 'FULL',
    trial,
    progress: isTrial || !total ? 0 : Math.round((done / total) * 100),
    total,
    done,
    modules: modules.map((m) => ({
      id: m.id,
      title: m.title,
      skills: m.skills,
      lessons: m.lessons.map((l) => ({
        id: l.id,
        title: l.title,
        hasStory: !!l.storyVideoKey,
        hasVideo: !!l.videoKey,
        hasHomework: l.assignments.length > 0,
        homeworkStatus: l.assignments[0] ? subStatus.get(l.assignments[0].id) ?? null : null,
        ...(readsGuides ? { hasGuide: !!l.guide || l._count.guideFiles > 0 } : {}),
        ...state.get(l.id)!,
      })),
    })),
  };
}

// ── Public (marketing) facet ──
function publicCourseCard(c: Course) {
  return {
    id: c.id,
    slug: c.slug,
    title: c.title,
    description: c.description,
    ageRange: c.ageRange,
    difficulty: c.difficulty,
    durationText: c.durationText,
    icon: c.icon,
    colorFrom: c.colorFrom,
    colorTo: c.colorTo,
    planetType: c.planetType,
    isFeatured: c.isFeatured,
    rating: c.rating,
    skills: c.skills,
  };
}

export async function listPublicCourses() {
  const courses = await prisma.course.findMany({
    where: { status: 'PUBLISHED' },
    orderBy: { order: 'asc' },
  });
  return courses.map(publicCourseCard);
}

export async function getPublicCourseBySlug(slug: string) {
  const c = await prisma.course.findUnique({
    where: { slug },
    include: {
      modules: {
        orderBy: { order: 'asc' },
        include: { _count: { select: { lessons: true } } },
      },
    },
  });
  if (!c || c.status !== 'PUBLISHED') throw new NotFoundError('Курс не найден');
  return {
    ...publicCourseCard(c),
    importance: c.importance,
    skillsGained: c.skillsGained,
    outcomes: c.outcomes,
    projectsShowcase: c.projectsShowcase,
    instructorsShowcase: c.instructorsShowcase,
    modules: c.modules.map((m) => ({
      id: m.id,
      title: m.title,
      skills: m.skills,
      lessonCount: m._count.lessons,
    })),
  };
}

/** Sales facet for managers (price, pitch, plan availability) — never public. */
export async function getCourseSalesView(id: string, role?: string) {
  const c = await prisma.course.findFirst({ where: { id, ...managerSees(role) } });
  if (!c) throw new NotFoundError('Курс не найден');
  return {
    id: c.id,
    title: c.title,
    description: c.description,
    ageRange: c.ageRange,
    difficulty: c.difficulty,
    durationText: c.durationText,
    icon: c.icon,
    skills: c.skills,
    price: c.price,
    salesPitch: c.salesPitch,
    internalNotes: c.internalNotes,
    hasLessonPlan: !!c.lessonPlanKey,
    status: c.status,
  };
}

export async function getLessonPlanUrl(id: string, role?: string) {
  const c = await prisma.course.findFirst({ where: { id, ...managerSees(role) }, select: { lessonPlanKey: true } });
  if (!c?.lessonPlanKey) throw new NotFoundError('План занятий не загружен');
  return { url: await presignGet(BUCKETS.courses, c.lessonPlanKey) };
}

// ── Uploads (server-generated keys; magic-byte validated) ──
export async function uploadLessonVideo(
  lessonId: string,
  file: Express.Multer.File,
  kind: 'story' | 'teaching' = 'teaching',
) {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: { module: { select: { courseId: true } } },
  });
  if (!lesson) throw new NotFoundError('Урок не найден');
  // Video arrives as a temp file on disk (see middleware/upload.ts videoUpload).
  const mime = await sniffMimeFromFile(file.path);
  if (!mime || !VIDEO_MIMES.has(mime)) throw new BadRequestError('Только видео MP4 или WebM');
  const ext = mime === 'video/webm' ? 'webm' : 'mp4';
  const name = kind === 'story' ? 'story' : 'video';
  const key = `courses/${lesson.module.courseId}/lessons/${lessonId}/${name}.${ext}`;
  await putObjectFromFile(BUCKETS.courses, key, file.path, mime);
  await prisma.lesson.update({
    where: { id: lessonId },
    data: kind === 'story' ? { storyVideoKey: key } : { videoKey: key },
  });
  return { ok: true };
}

export async function uploadLessonPlan(courseId: string, file: Express.Multer.File) {
  const exists = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true } });
  if (!exists) throw new NotFoundError('Курс не найден');
  const mime = sniffMime(file.buffer);
  if (!mime || !DOC_MIMES.has(mime)) throw new BadRequestError('Только PDF или документ');
  const key = `courses/${courseId}/lesson-plan${mime === 'application/pdf' ? '.pdf' : '.docx'}`;
  await putObject(BUCKETS.courses, key, file.buffer, mime);
  await prisma.course.update({ where: { id: courseId }, data: { lessonPlanKey: key } });
  return { ok: true };
}

export async function uploadCourseIcon(courseId: string, file: Express.Multer.File) {
  const exists = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true } });
  if (!exists) throw new NotFoundError('Курс не найден');
  const mime = sniffMime(file.buffer);
  if (!mime || !IMAGE_MIMES.has(mime)) throw new BadRequestError('Только изображение');
  const webp = await processImageToWebp(file.buffer);
  const key = `courses/${courseId}/icon.webp`;
  await putObject(BUCKETS.courses, key, webp, 'image/webp');
  await prisma.course.update({ where: { id: courseId }, data: { iconAssetKey: key } });
  return { ok: true, url: await presignGet(BUCKETS.courses, key) };
}

// ── Согласование публикации: методист → «На проверке» → админ публикует или возвращает ──

/** What a course still lacks before it may go to review or be published (empty = ready). */
export async function courseReadinessProblems(id: string): Promise<string[]> {
  const c = await prisma.course.findUnique({
    where: { id },
    select: {
      title: true,
      description: true,
      ageRange: true,
      price: true,
      modules: { select: { _count: { select: { lessons: true } } } },
    },
  });
  if (!c) throw new NotFoundError('Курс не найден');
  const problems: string[] = [];
  const title = c.title.trim();
  if (!title || title === 'Новый курс') problems.push('название');
  if (c.description.trim().length < 20) problems.push('описание (от 20 символов)');
  if (!c.ageRange?.trim()) problems.push('возраст');
  if (c.price == null) problems.push('цена');
  if (!c.modules.some((m) => m._count.lessons > 0)) problems.push('хотя бы один урок');
  return problems;
}

async function assertReady(id: string) {
  const problems = await courseReadinessProblems(id);
  if (problems.length) throw new BadRequestError(`Курс не готов к публикации. Заполните: ${problems.join(', ')}`);
}

async function adminIds(): Promise<string[]> {
  const admins = await prisma.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
  return admins.map((a) => a.id);
}

export async function submitCourseForReview(id: string, actorId: string) {
  await assertReady(id);
  // Conditional update: a concurrent publish/return can't be overwritten.
  const { count } = await prisma.course.updateMany({
    where: { id, status: { in: ['DRAFT', 'ARCHIVED'] } },
    data: { status: 'REVIEW', submittedAt: new Date(), reviewNote: null },
  });
  const course = await prisma.course.findUniqueOrThrow({ where: { id } });
  if (count === 0) {
    if (course.status === 'REVIEW') return course; // already waiting — idempotent
    throw new ConflictError('Курс уже опубликован');
  }
  const admins = (await adminIds()).filter((a) => a !== actorId);
  await notifyMany(admins, {
    type: 'COURSE_REVIEW',
    title: `Курс на проверке: ${course.title}`,
    body: 'Проверьте курс и опубликуйте его или верните на доработку.',
    link: `/dashboard/course-builder/${id}`,
  });
  return course;
}

export async function publishCourse(id: string, actorId: string) {
  await assertReady(id);
  const { count } = await prisma.course.updateMany({
    where: { id, status: { not: 'PUBLISHED' } },
    data: { status: 'PUBLISHED', reviewNote: null },
  });
  const course = await prisma.course.findUniqueOrThrow({ where: { id } });
  if (count === 1 && course.authorId && course.authorId !== actorId) {
    await notify(course.authorId, {
      type: 'COURSE_PUBLISHED',
      title: `Курс опубликован: ${course.title}`,
      body: 'Курс появился на сайте.',
      link: `/dashboard/course-builder/${id}`,
    });
  }
  return course;
}

export async function returnCourseForRework(id: string, note: string, actorId: string) {
  const { count } = await prisma.course.updateMany({
    where: { id, status: { in: ['REVIEW', 'PUBLISHED'] } },
    data: { status: 'DRAFT', reviewNote: note },
  });
  const course = await prisma.course.findUnique({ where: { id } });
  if (!course) throw new NotFoundError('Курс не найден');
  if (count === 0) throw new ConflictError('Курс не на проверке и не опубликован');
  if (course.authorId && course.authorId !== actorId) {
    await notify(course.authorId, {
      type: 'COURSE_RETURNED',
      title: `Курс возвращён на доработку: ${course.title}`,
      body: note,
      link: `/dashboard/course-builder/${id}`,
    });
  }
  return course;
}
