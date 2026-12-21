import { randomUUID } from 'node:crypto';
import type { Prisma, Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../core/AppError';
import {
  ATTACHMENT_MIMES,
  BUCKETS,
  MATERIAL_MIMES,
  downloadDisposition,
  extForMime,
  presignGet,
  putObject,
  putObjectFromFile,
  removeObject,
  sniffMaterialFromFile,
  sniffMime,
} from '../lib/storage';
import { evaluateAchievements } from './achievement.service';
import { assertLessonUnlocked } from './course.service';
import { notify, notifyMany, parentIdsOf } from './notification.service';
import type {
  AssignmentCreateInput,
  AssignmentUpdateInput,
  FeedbackCreateInput,
  SubmissionCreateInput,
} from '../schemas/assignment.schema';

interface QuizQuestion {
  text: string;
  options: string[];
  correct: number;
}

// ── Methodologist/admin: assignment CRUD ──
export function createAssignment(input: AssignmentCreateInput) {
  return prisma.assignment.create({
    data: {
      moduleId: input.moduleId || null,
      lessonId: input.lessonId || null,
      title: input.title,
      description: input.description || '',
      maxGrade: input.maxGrade ?? 100,
      criteria: (input.criteria ?? []) as Prisma.InputJsonValue,
      checkType: input.checkType ?? 'TEACHER',
      spec: (input.spec ?? {}) as Prisma.InputJsonValue,
    },
  });
}

export async function updateAssignment(id: string, input: AssignmentUpdateInput) {
  try {
    return await prisma.assignment.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description || '' } : {}),
        ...(input.maxGrade !== undefined ? { maxGrade: input.maxGrade } : {}),
        ...(input.criteria !== undefined ? { criteria: input.criteria as Prisma.InputJsonValue } : {}),
        ...(input.checkType !== undefined ? { checkType: input.checkType } : {}),
        ...(input.spec !== undefined ? { spec: input.spec as Prisma.InputJsonValue } : {}),
      },
    });
  } catch {
    throw new NotFoundError('Задание не найдено');
  }
}

export async function deleteAssignment(id: string, role: string = 'ADMIN') {
  // Submissions and grades cascade away with the assignment: only the admin may drop student work.
  if (role !== 'ADMIN' && (await prisma.submission.count({ where: { assignmentId: id } })) > 0) {
    throw new ForbiddenError('Это задание уже сдавали ученики — удалить его может только администратор');
  }
  const files = await prisma.assignmentFile.findMany({ where: { assignmentId: id }, select: { objectKey: true } });
  try {
    await prisma.assignment.delete({ where: { id } });
  } catch {
    throw new NotFoundError('Задание не найдено');
  }
  await Promise.all(files.map((f) => removeObject(BUCKETS.materials, f.objectKey).catch(() => {})));
}

// ── Methodologist/admin: assignment materials (task statement, pictures, unitypackage, starter code) ──
export const MAX_ASSIGNMENT_FILES = 20;

/** Extension for the object key, from the original name (".unitypackage" must survive). */
const extOf = (name: string, mime: string) => {
  const m = /\.([a-z0-9]{1,15})$/i.exec(name);
  return m ? m[1].toLowerCase() : extForMime(mime);
};

const materialDto = async (f: { id: string; objectKey: string; fileName: string; sizeBytes: number }) => ({
  id: f.id,
  name: f.fileName,
  size: f.sizeBytes,
  url: await presignGet(BUCKETS.materials, f.objectKey, 3600, downloadDisposition(f.fileName)).catch(() => null),
});

/** One material file per request (each upload has its own progress bar). The file is a temp file on disk. */
export async function addAssignmentFile(id: string, file: Express.Multer.File) {
  const a = await prisma.assignment.findUnique({ where: { id }, select: { id: true, _count: { select: { files: true } } } });
  if (!a) throw new NotFoundError('Задание не найдено');
  if (a._count.files >= MAX_ASSIGNMENT_FILES) throw new BadRequestError(`К заданию можно приложить не больше ${MAX_ASSIGNMENT_FILES} файлов`);
  const mime = await sniffMaterialFromFile(file.path);
  if (!mime || !MATERIAL_MIMES.has(mime)) {
    throw new BadRequestError('Такой файл не подходит. Можно: PDF, DOCX, картинки, архивы ZIP, RAR, 7Z, .unitypackage и текстовые файлы с кодом');
  }
  const name = file.originalname.slice(0, 200) || 'material';
  const fileId = randomUUID();
  const key = `assignments/${id}/${fileId}.${extOf(name, mime)}`;
  await putObjectFromFile(BUCKETS.materials, key, file.path, mime);
  const row = await prisma.assignmentFile.create({
    data: { assignmentId: id, objectKey: key, fileName: name, sizeBytes: file.size },
  });
  return materialDto(row);
}

export async function removeAssignmentFile(fileId: string) {
  const f = await prisma.assignmentFile.findUnique({ where: { id: fileId } });
  if (!f) throw new NotFoundError('Файл не найден');
  await prisma.assignmentFile.delete({ where: { id: fileId } });
  await removeObject(BUCKETS.materials, f.objectKey).catch(() => {});
  return { ok: true };
}

/** Assignments across a course's modules and lessons (admin/methodologist view — full spec). */
export async function listCourseAssignments(courseId: string) {
  const list = await prisma.assignment.findMany({
    where: { OR: [{ module: { courseId } }, { lesson: { module: { courseId } } }] },
    orderBy: { createdAt: 'asc' },
    include: { files: { orderBy: { createdAt: 'asc' } } },
  });
  return Promise.all(list.map(async ({ files, ...a }) => ({ ...a, files: await Promise.all(files.map(materialDto)) })));
}

/** How many times a student may take an auto-checked quiz. */
export const AUTO_MAX_ATTEMPTS = 3;

async function courseIdOfAssignment(assignmentId: string): Promise<string | null> {
  const a = await prisma.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      module: { select: { courseId: true } },
      lesson: { select: { module: { select: { courseId: true } } } },
    },
  });
  if (!a) return null;
  return a.module?.courseId ?? a.lesson?.module.courseId ?? null;
}

/**
 * Who may open an assignment (GET /assignments/:id):
 * - ADMIN / METHODOLOGIST — content owners, always;
 * - TEACHER — only for a course they teach;
 * - STUDENT — only with FULL access to the course (TRIAL keeps lessons and homework locked);
 * - everyone else — never.
 */
async function assertCanViewAssignment(viewerId: string, role: Role, courseId: string) {
  if (role === 'ADMIN' || role === 'METHODOLOGIST') return;
  if (role === 'TEACHER') {
    const teaches = await prisma.enrollment.findFirst({ where: { teacherId: viewerId, courseId }, select: { id: true } });
    if (!teaches) throw new ForbiddenError('Это не ваш курс');
    return;
  }
  if (role === 'STUDENT') {
    await assertStudentHasFullAccess(viewerId, courseId);
    return;
  }
  throw new ForbiddenError('Недостаточно прав');
}

async function assertStudentHasFullAccess(studentId: string, courseId: string) {
  const enrolled = await prisma.enrollment.findFirst({
    where: { studentId, courseId },
    select: { access: true },
  });
  if (!enrolled) throw new ForbiddenError('Вы не записаны на этот курс');
  if (enrolled.access === 'TRIAL') throw new ForbiddenError('Пробный доступ — задания откроются после покупки курса');
}

// ── Student ──
export async function getAssignmentForStudent(viewerId: string, role: Role, assignmentId: string) {
  const a = await prisma.assignment.findUnique({ where: { id: assignmentId } });
  if (!a) throw new NotFoundError('Задание не найдено');
  const courseId = await courseIdOfAssignment(assignmentId);
  if (!courseId) throw new NotFoundError('Задание не найдено');
  await assertCanViewAssignment(viewerId, role, courseId);
  // Homework of a lesson that is still locked on the map stays hidden too.
  if (role === 'STUDENT' && a.lessonId) await assertLessonUnlocked(viewerId, courseId, a.lessonId);
  const studentId = viewerId;
  const submission = await prisma.submission.findUnique({
    where: { assignmentId_studentId: { assignmentId, studentId } },
    include: { feedback: true, files: true, reviewFiles: { orderBy: { createdAt: 'asc' } } },
  });

  // Strip correct answers from the quiz spec before sending to the student.
  const spec = a.spec as { questions?: QuizQuestion[] } | null;
  const safeSpec =
    a.checkType === 'AUTO'
      ? { questions: (spec?.questions ?? []).map((q) => ({ text: q.text, options: q.options })) }
      : {};

  const files = await Promise.all(
    (await prisma.assignmentFile.findMany({ where: { assignmentId: a.id }, orderBy: { createdAt: 'asc' } })).map(materialDto),
  );

  const submissionDto = submission
    ? {
        ...submission,
        reviewFiles: await Promise.all(submission.reviewFiles.map(reviewFileDto)),
        files: await Promise.all(
          submission.files.map(async (f) => ({
            id: f.id,
            fileName: f.fileName,
            url: await presignGet(BUCKETS.submissions, f.objectKey, 3600, downloadDisposition(f.fileName)),
          })),
        ),
      }
    : null;

  return {
    assignment: {
      id: a.id,
      title: a.title,
      description: a.description,
      maxGrade: a.maxGrade,
      checkType: a.checkType,
      criteria: a.criteria,
      spec: safeSpec,
      files,
    },
    submission: submissionDto,
  };
}

export async function submitAssignment(
  studentId: string,
  assignmentId: string,
  input: SubmissionCreateInput,
  files: Express.Multer.File[] = [],
) {
  const a = await prisma.assignment.findUnique({ where: { id: assignmentId } });
  if (!a) throw new NotFoundError('Задание не найдено');
  const courseId = await courseIdOfAssignment(assignmentId);
  if (!courseId) throw new NotFoundError('Задание не найдено');
  await assertStudentHasFullAccess(studentId, courseId);
  if (a.lessonId) await assertLessonUnlocked(studentId, courseId, a.lessonId);

  // ── AUTO: grade immediately against the quiz spec ──
  if (a.checkType === 'AUTO') {
    const questions = ((a.spec as { questions?: QuizQuestion[] })?.questions ?? []) as QuizQuestion[];
    const answers = input.answers ?? [];
    const correct = questions.reduce((acc, q, i) => (answers[i] === q.correct ? acc + 1 : acc), 0);
    const grade = questions.length ? Math.round((correct / questions.length) * a.maxGrade) : 0;
    const comment = (n: number) =>
      [{ type: 'positive', text: `Автопроверка: ${n} из ${questions.length} верно` }] as Prisma.InputJsonValue;

    // A limited number of attempts (the result tells how many answers were right, so unlimited
    // retakes would let a student find the answers by trying). The best result counts.
    const result = await prisma.$transaction(async (tx) => {
      const prev = await tx.submission.findUnique({
        where: { assignmentId_studentId: { assignmentId, studentId } },
        select: { id: true, attempts: true, feedback: { select: { grade: true } } },
      });
      if (!prev) {
        const created = await tx.submission.create({
          data: { assignmentId, studentId, answers: answers as Prisma.InputJsonValue, status: 'REVIEWED' },
        });
        await tx.submissionFeedback.create({ data: { submissionId: created.id, grade, comments: comment(correct) } });
        return { attempts: 1, best: grade };
      }
      // Conditional increment: parallel retakes can't go past the limit.
      const bumped = await tx.submission.updateMany({
        where: { id: prev.id, attempts: { lt: AUTO_MAX_ATTEMPTS } },
        data: { attempts: { increment: 1 } },
      });
      if (!bumped.count) throw new ConflictError(`Попытки закончились: тест можно пройти ${AUTO_MAX_ATTEMPTS} раза`);
      const prevGrade = prev.feedback?.grade ?? -1;
      if (grade >= prevGrade) {
        await tx.submission.update({
          where: { id: prev.id },
          data: { answers: answers as Prisma.InputJsonValue, status: 'REVIEWED', submittedAt: new Date() },
        });
        await tx.submissionFeedback.upsert({
          where: { submissionId: prev.id },
          update: { grade, comments: comment(correct), reviewedAt: new Date() },
          create: { submissionId: prev.id, grade, comments: comment(correct) },
        });
      }
      return { attempts: prev.attempts + 1, best: Math.max(grade, prevGrade) };
    });
    await evaluateAchievements(studentId);
    return {
      auto: true,
      grade,
      bestGrade: result.best,
      correct,
      total: questions.length,
      maxGrade: a.maxGrade,
      attemptsLeft: Math.max(0, AUTO_MAX_ATTEMPTS - result.attempts),
    };
  }

  // A graded piece of work is final: replacing it would leave the old grade on new content.
  const existing = await prisma.submission.findUnique({
    where: { assignmentId_studentId: { assignmentId, studentId } },
    select: { status: true },
  });
  if (existing?.status === 'REVIEWED') throw new ConflictError('Работа уже проверена — изменить её нельзя');

  // Check every attached file before anything is saved (no half-saved submission on a bad file).
  // Same types as the task materials: a Unity task is answered with a .unitypackage or an archive.
  const checked: { file: Express.Multer.File; mime: string; name: string }[] = [];
  for (const file of files) {
    const mime = await sniffMaterialFromFile(file.path);
    if (!mime || !MATERIAL_MIMES.has(mime)) {
      throw new BadRequestError(
        `«${file.originalname}» не подходит. Можно: PDF, DOCX, картинки, архивы ZIP, RAR, 7Z, .unitypackage и файлы с кодом`,
      );
    }
    checked.push({ file, mime, name: file.originalname.slice(0, 200) || 'work' });
  }

  // ── TEACHER: store submission for manual review ──
  const submission = await prisma.submission.upsert({
    where: { assignmentId_studentId: { assignmentId, studentId } },
    update: {
      codeContent: input.codeContent || null,
      comment: input.comment || null,
      status: 'SUBMITTED',
      submittedAt: new Date(),
    },
    create: {
      assignmentId,
      studentId,
      codeContent: input.codeContent || null,
      comment: input.comment || null,
      status: 'SUBMITTED',
    },
  });

  // Attached files: a new set replaces the previous one; without files the previous ones stay.
  // New objects go up first, so a storage failure never leaves the work without its files.
  if (checked.length) {
    const rows = [];
    for (const { file, mime, name } of checked) {
      const key = `submissions/${submission.id}/${randomUUID()}.${extOf(name, mime)}`;
      await putObjectFromFile(BUCKETS.submissions, key, file.path, mime);
      rows.push({ submissionId: submission.id, objectKey: key, fileName: name, mime, sizeBytes: file.size });
    }
    const old = await prisma.submissionFile.findMany({ where: { submissionId: submission.id } });
    await prisma.$transaction([
      prisma.submissionFile.deleteMany({ where: { id: { in: old.map((o) => o.id) } } }),
      prisma.submissionFile.createMany({ data: rows }),
    ]);
    await Promise.all(old.map((o) => removeObject(BUCKETS.submissions, o.objectKey).catch(() => {})));
  }
  await evaluateAchievements(studentId);

  // Notify the student's teacher that there's new work to review.
  const enr = await prisma.enrollment.findFirst({ where: { studentId, courseId }, select: { teacherId: true } });
  if (enr?.teacherId) {
    const stu = await prisma.user.findUnique({ where: { id: studentId }, select: { name: true, surname: true } });
    await notify(enr.teacherId, {
      type: 'submission_new',
      title: 'Новая сдача ДЗ',
      body: `${stu?.name ?? ''} ${stu?.surname ?? ''} сдал «${a.title}»`.trim(),
      link: '/dashboard/review',
    });
  }
  return { auto: false, ...submission };
}

// ── Teacher/admin: review ──
/** Submission filter: assignment belongs to the course (directly via module or via lesson). */
const inCourse = (courseId: string): Prisma.AssignmentWhereInput => ({
  OR: [{ module: { courseId } }, { lesson: { module: { courseId } } }],
});

export async function listSubmissionsForTeacher(teacherId: string, isAdmin: boolean) {
  let where: Prisma.SubmissionWhereInput = {};
  if (!isAdmin) {
    // Scope by (student, course) pairs the teacher actually teaches — a shared student's
    // work in another teacher's course must not show up here.
    const taught = await prisma.enrollment.findMany({
      where: { teacherId },
      select: { studentId: true, courseId: true },
    });
    if (taught.length === 0) return [];
    where = { OR: taught.map((e) => ({ studentId: e.studentId, assignment: inCourse(e.courseId) })) };
  }
  const subs = await prisma.submission.findMany({
    where,
    orderBy: { submittedAt: 'desc' },
    take: 200, // newest submissions; bounded read
    include: {
      assignment: { select: { id: true, title: true, maxGrade: true, checkType: true } },
      student: { select: { id: true, name: true, surname: true } },
      feedback: true,
      files: true,
      reviewFiles: { orderBy: { createdAt: 'asc' } },
    },
  });
  return Promise.all(
    subs.map(async (s) => ({
      ...s,
      reviewFiles: await Promise.all(s.reviewFiles.map(reviewFileDto)),
      files: await Promise.all(
        s.files.map(async (f) => ({
          id: f.id,
          fileName: f.fileName,
          url: await presignGet(BUCKETS.submissions, f.objectKey, 3600, downloadDisposition(f.fileName)),
        })),
      ),
    })),
  );
}

/** Loads a submission the reviewer may act on: admin — any; teacher — only a student they teach in THIS course. */
async function loadReviewable(reviewerId: string, reviewerRole: string, submissionId: string) {
  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
    select: {
      id: true,
      studentId: true,
      status: true,
      assignment: {
        select: {
          id: true,
          title: true,
          maxGrade: true,
          checkType: true,
          lessonId: true,
          module: { select: { courseId: true } },
          lesson: { select: { module: { select: { courseId: true } } } },
        },
      },
    },
  });
  if (!submission) throw new NotFoundError('Сдача не найдена');

  if (reviewerRole !== 'ADMIN') {
    // The reviewer must teach this student in THIS assignment's course.
    const a = submission.assignment;
    const courseId = a.module?.courseId ?? a.lesson?.module.courseId ?? null;
    const teaches = courseId
      ? await prisma.enrollment.findFirst({
          where: { studentId: submission.studentId, teacherId: reviewerId, courseId },
          select: { id: true },
        })
      : null;
    if (!teaches) throw new ForbiddenError('Это не ваш ученик');
  }
  return submission;
}

const reviewFileDto = async (f: { id: string; fileName: string; objectKey: string; mime: string; createdAt: Date }) => ({
  id: f.id,
  fileName: f.fileName,
  mime: f.mime,
  createdAt: f.createdAt,
  url: await presignGet(BUCKETS.submissions, f.objectKey, 3600, downloadDisposition(f.fileName)),
});

/** At most this many reviewer files per submission (screenshots pile up fast). */
const MAX_REVIEW_FILES = 10;

/** Reviewer attaches a file to the check: a screenshot with marks, a corrected file, … */
export async function addReviewFile(
  reviewerId: string,
  reviewerRole: string,
  submissionId: string,
  file: Express.Multer.File,
) {
  await loadReviewable(reviewerId, reviewerRole, submissionId);
  const mime = sniffMime(file.buffer);
  if (!mime || !ATTACHMENT_MIMES.has(mime)) throw new BadRequestError('Файл: PDF, DOCX, ZIP или изображение');
  const count = await prisma.reviewFile.count({ where: { submissionId } });
  if (count >= MAX_REVIEW_FILES) throw new BadRequestError(`Не больше ${MAX_REVIEW_FILES} файлов к одной работе`);
  const key = `review/${submissionId}/${randomUUID()}.${extForMime(mime)}`;
  await putObject(BUCKETS.submissions, key, file.buffer, mime);
  const row = await prisma.reviewFile.create({
    data: {
      submissionId,
      authorId: reviewerId,
      objectKey: key,
      fileName: file.originalname || `screenshot.${extForMime(mime)}`,
      mime,
      sizeBytes: file.size,
    },
  });
  return reviewFileDto(row);
}

/** Removes a reviewer file: its author, or an admin. */
export async function deleteReviewFile(reviewerId: string, reviewerRole: string, fileId: string) {
  const f = await prisma.reviewFile.findUnique({ where: { id: fileId } });
  if (!f) throw new NotFoundError('Файл не найден');
  await loadReviewable(reviewerId, reviewerRole, f.submissionId);
  if (reviewerRole !== 'ADMIN' && f.authorId !== reviewerId) throw new ForbiddenError('Удалить может только автор');
  await prisma.reviewFile.delete({ where: { id: fileId } });
  await removeObject(BUCKETS.submissions, f.objectKey).catch(() => {});
  return { ok: true };
}

export async function gradeSubmission(
  reviewerId: string,
  reviewerRole: string,
  submissionId: string,
  input: FeedbackCreateInput,
) {
  const submission = await loadReviewable(reviewerId, reviewerRole, submissionId);
  if (input.grade > submission.assignment.maxGrade) {
    throw new BadRequestError(`Оценка не может быть больше ${submission.assignment.maxGrade}`);
  }

  const feedback = await prisma.submissionFeedback.upsert({
    where: { submissionId },
    update: {
      reviewerId,
      grade: input.grade,
      criteriaScores: (input.criteriaScores ?? []) as Prisma.InputJsonValue,
      comments: (input.comments ?? []) as Prisma.InputJsonValue,
      reviewedAt: new Date(),
    },
    create: {
      submissionId,
      reviewerId,
      grade: input.grade,
      criteriaScores: (input.criteriaScores ?? []) as Prisma.InputJsonValue,
      comments: (input.comments ?? []) as Prisma.InputJsonValue,
    },
  });
  await prisma.submission.update({ where: { id: submissionId }, data: { status: 'REVIEWED' } });
  await evaluateAchievements(submission.studentId);

  // Notify the student (+ parents) that the homework was graded.
  const a = submission.assignment;
  const courseId = a.module?.courseId ?? a.lesson?.module.courseId ?? null;
  const body = `«${a.title}» — оценка ${input.grade}/${a.maxGrade}`;
  await notify(submission.studentId, {
    type: 'homework_graded',
    title: 'ДЗ проверено',
    body,
    link: courseId ? `/dashboard/courses/${courseId}/assignment/${a.id}/feedback` : null,
  });
  await notifyMany(await parentIdsOf(submission.studentId), {
    type: 'homework_graded',
    title: 'ДЗ ребёнка проверено',
    body,
    link: '/dashboard/children',
  });
  return feedback;
}

/**
 * Teacher returns work for rework: status RETURNED + a note on what to fix. The student
 * resubmits through the normal submit (status back to SUBMITTED, the note stays as history).
 * Only work that is still waiting for review can be returned; a concurrent grade/return wins once.
 */
export async function returnSubmission(reviewerId: string, reviewerRole: string, submissionId: string, note: string) {
  const submission = await loadReviewable(reviewerId, reviewerRole, submissionId);
  if (submission.assignment.checkType === 'AUTO') {
    throw new BadRequestError('Тест проверяется автоматически — его нельзя вернуть на доработку');
  }
  const { count } = await prisma.submission.updateMany({
    where: { id: submissionId, status: { in: ['SUBMITTED', 'IN_REVIEW'] } },
    data: { status: 'RETURNED', returnNote: note, returnedAt: new Date() },
  });
  if (count === 0) throw new ConflictError('Работа уже проверена или возвращена');

  const a = submission.assignment;
  const courseId = a.module?.courseId ?? a.lesson?.module.courseId ?? null;
  await notify(submission.studentId, {
    type: 'homework_returned',
    title: 'ДЗ нужно доработать',
    body: `«${a.title}»: ${note}`,
    link: courseId && a.lessonId ? `/dashboard/courses/${courseId}/lesson/${a.lessonId}` : courseId ? `/dashboard/courses/${courseId}` : null,
  });
  await notifyMany(await parentIdsOf(submission.studentId), {
    type: 'homework_returned',
    title: 'ДЗ ребёнка вернули на доработку',
    body: `«${a.title}»`,
    link: '/dashboard/children',
  });
  return { id: submissionId, status: 'RETURNED' as const, returnNote: note };
}
