import { prisma } from '../lib/prisma';

interface StudentCourse {
  courseId: string;
  title: string;
  icon: string | null;
  access: string;
  totalLessons: number;
  completedLessons: number;
  progress: number;
}
interface StudentRow {
  id: string;
  name: string;
  surname: string;
  courses: StudentCourse[];
  overall: number;
}

/** Roster of a teacher's students (from their enrollments) with per-course progress. */
export async function listTeacherStudents(teacherId: string): Promise<StudentRow[]> {
  const enrollments = await prisma.enrollment.findMany({
    where: { teacherId },
    include: {
      student: { select: { id: true, name: true, surname: true } },
      course: {
        select: { id: true, title: true, icon: true, modules: { select: { lessons: { select: { id: true } } } } },
      },
    },
  });
  if (enrollments.length === 0) return [];

  const studentIds = [...new Set(enrollments.map((e) => e.studentId))];
  const progress = await prisma.lessonProgress.findMany({
    where: { studentId: { in: studentIds } },
    select: { lessonId: true, studentId: true },
  });
  const doneBy = new Map<string, Set<string>>();
  for (const p of progress) {
    const set = doneBy.get(p.studentId) ?? new Set<string>();
    set.add(p.lessonId);
    doneBy.set(p.studentId, set);
  }

  const byStudent = new Map<string, StudentRow>();
  for (const e of enrollments) {
    const lessonIds = e.course.modules.flatMap((m) => m.lessons.map((l) => l.id));
    const done = lessonIds.filter((id) => doneBy.get(e.studentId)?.has(id)).length;
    const course: StudentCourse = {
      courseId: e.course.id,
      title: e.course.title,
      icon: e.course.icon,
      access: e.access,
      totalLessons: lessonIds.length,
      completedLessons: done,
      progress: lessonIds.length ? Math.round((done / lessonIds.length) * 100) : 0,
    };
    const row = byStudent.get(e.studentId) ?? {
      id: e.studentId,
      name: e.student.name,
      surname: e.student.surname,
      courses: [],
      overall: 0,
    };
    row.courses.push(course);
    byStudent.set(e.studentId, row);
  }

  // Overall progress = average across the student's courses.
  for (const row of byStudent.values()) {
    row.overall = row.courses.length
      ? Math.round(row.courses.reduce((a, c) => a + c.progress, 0) / row.courses.length)
      : 0;
  }
  return [...byStudent.values()].sort((a, b) => a.surname.localeCompare(b.surname, 'ru'));
}
