import type { BookingKind, CheckType, CourseStatus, EnrollmentAccess, User } from '@prisma/client';
import { prisma } from './db';

let seq = 0;
const next = () => `${++seq}${Date.now().toString(36)}`;

/** Course with one module, one lesson and one homework assignment attached to the lesson. */
export async function createCourse(opts: { status?: CourseStatus; title?: string; checkType?: CheckType } = {}) {
  const n = next();
  const course = await prisma.course.create({
    data: {
      slug: `test-course-${n}`,
      title: opts.title ?? `Test course ${n}`,
      description: 'Test course',
      status: opts.status ?? 'PUBLISHED',
      internalNotes: `secret-notes-${n}`,
    },
  });
  const module = await prisma.module.create({ data: { courseId: course.id, title: `Module ${n}` } });
  const lesson = await prisma.lesson.create({
    data: { moduleId: module.id, title: `Lesson ${n}`, videoKey: `lessons/${n}/teaching.mp4` },
  });
  const assignment = await prisma.assignment.create({
    data: {
      lessonId: lesson.id,
      title: `Homework ${n}`,
      description: `paid-homework-text-${n}`,
      checkType: opts.checkType ?? 'TEACHER',
    },
  });
  return { course, module, lesson, assignment };
}

export function enroll(student: User, courseId: string, teacher?: User, access: EnrollmentAccess = 'FULL') {
  return prisma.enrollment.create({
    data: { studentId: student.id, courseId, teacherId: teacher?.id ?? null, access },
  });
}

export function linkParent(parent: User, student: User) {
  return prisma.parentStudent.create({ data: { parentId: parent.id, studentId: student.id } });
}

export function createSubmission(assignmentId: string, student: User) {
  return prisma.submission.create({
    data: { assignmentId, studentId: student.id, codeContent: `print("${next()}")` },
  });
}

export function createBooking(teacher: User, student: User, courseId: string, kind: BookingKind = 'REGULAR') {
  return prisma.classBooking.create({
    data: {
      teacherId: teacher.id,
      studentId: student.id,
      courseId,
      kind,
      weekday: kind === 'REGULAR' ? 1 : null,
      date: kind === 'TRIAL' ? new Date() : null,
      startMin: 10 * 60,
      durationMin: 60,
      trialOutcome: kind === 'TRIAL' ? 'PENDING' : null,
    },
  });
}

export function createProject(student: User) {
  return prisma.project.create({ data: { studentId: student.id, title: `Project ${next()}` } });
}

export function createNotification(user: User) {
  return prisma.notification.create({ data: { userId: user.id, type: 'test', title: `Note ${next()}` } });
}

export function createRedemption(user: User) {
  return prisma.redemption.create({ data: { userId: user.id, itemName: `Item ${next()}`, cost: 1 } });
}
