import { prisma } from '../lib/prisma';
import { getStreak } from './activity.service';
import { listMyCourses } from './course.service';

/** How many weeks of study days the progress page shows. */
const WEEKS = 12;

/**
 * The student's own learning diary: totals, study days, homework grades and how far each
 * planet is explored. Everything is scoped to the student calling it.
 */
export async function getStudentProgress(studentId: string) {
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const from = new Date(today.getTime() - (WEEKS * 7 - 1) * 86_400_000);

  const [courses, user, days, streak, lessonsDone, subs, earned, totalAch] = await Promise.all([
    listMyCourses(studentId),
    prisma.user.findUnique({ where: { id: studentId }, select: { coins: true } }),
    prisma.userActivity.findMany({
      where: { userId: studentId, activityDate: { gte: from } },
      select: { activityDate: true },
    }),
    getStreak(studentId),
    prisma.lessonProgress.count({ where: { studentId } }),
    prisma.submission.findMany({
      where: { studentId },
      orderBy: { submittedAt: 'desc' },
      take: 50,
      select: {
        id: true,
        status: true,
        submittedAt: true,
        returnNote: true,
        assignment: {
          select: {
            title: true,
            maxGrade: true,
            checkType: true,
            lesson: { select: { id: true, title: true, module: { select: { courseId: true } } } },
          },
        },
        feedback: { select: { grade: true, comments: true, reviewedAt: true } },
      },
    }),
    prisma.userAchievement.count({ where: { userId: studentId } }),
    prisma.achievement.count({ where: { active: true } }),
  ]);

  const graded = subs.filter((s) => s.feedback && s.status === 'REVIEWED' && s.assignment.maxGrade > 0);
  const avgPct = graded.length
    ? Math.round(
        (graded.reduce((a, s) => a + s.feedback!.grade / s.assignment.maxGrade, 0) / graded.length) * 100,
      )
    : null;

  const firstComment = (c: unknown): string | null => {
    if (!Array.isArray(c)) return null;
    const t = c.find((x) => x && typeof x === 'object' && typeof (x as { text?: unknown }).text === 'string');
    return t ? String((t as { text: string }).text).slice(0, 200) : null;
  };

  return {
    stats: {
      lessonsDone,
      homeworkSent: subs.length,
      avgPct,
      streak,
      coins: user?.coins ?? 0,
      achievements: { earned, total: totalAch },
    },
    weeks: WEEKS,
    from: from.toISOString().slice(0, 10),
    today: today.toISOString().slice(0, 10),
    studyDays: days.map((d) => d.activityDate.toISOString().slice(0, 10)),
    courses: courses.map((c) => {
      const regions = c.modules.filter((m) => m.lessons.length > 0);
      return {
        id: c.id,
        slug: c.slug,
        title: c.title,
        colorFrom: c.colorFrom,
        colorTo: c.colorTo,
        planetType: c.planetType,
        access: c.access,
        progress: c.progress,
        completedLessons: c.completedLessons,
        totalLessons: c.totalLessons,
        regionsDone: regions.filter((m) => m.lessons.every((l) => l.completed)).length,
        regionsTotal: c.modules.length,
      };
    }),
    homework: subs.slice(0, 20).map((s) => ({
      id: s.id,
      title: s.assignment.title,
      lessonTitle: s.assignment.lesson?.title ?? null,
      courseId: s.assignment.lesson?.module.courseId ?? null,
      lessonId: s.assignment.lesson?.id ?? null,
      status: s.status,
      auto: s.assignment.checkType === 'AUTO',
      submittedAt: s.submittedAt,
      grade: s.feedback?.grade ?? null,
      maxGrade: s.assignment.maxGrade,
      // Only what is current: the rework note, or the teacher's words on a graded work
      // (a resubmitted work's old feedback and the autocheck's own line are not shown).
      comment:
        s.status === 'RETURNED'
          ? s.returnNote
          : s.status === 'REVIEWED' && s.assignment.checkType !== 'AUTO'
            ? firstComment(s.feedback?.comments)
            : null,
    })),
  };
}
