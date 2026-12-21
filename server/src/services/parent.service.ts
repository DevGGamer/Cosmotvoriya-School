import { prisma } from '../lib/prisma';
import { nextStart, schoolNow } from '../lib/schoolTime';
import { systemOf } from './planetSkin.service';
import { ForbiddenError, NotFoundError } from '../core/AppError';
import { avatarUrl } from '../utils/dto';
import { BUCKETS, downloadDisposition, isImageKey, presignGet } from '../lib/storage';
import { getStreak } from './activity.service';
import { getMyAchievements } from './achievement.service';
import { notifyMany } from './notification.service';
import { TASK_RENEW, ensureLeadTask, payStatuses } from './paymentWatch.service';

const weekdayOf = (d: Date) => (d.getUTCDay() + 6) % 7;

function nextOccurrence(b: { kind: string; weekday: number | null; date: Date | null; skipDates?: Date[] }): Date | null {
  // Calendar date only: a class later today still counts as today.
  return nextStart({ ...b, startMin: 0, durationMin: 0 }, { ...schoolNow(), minutes: -1 });
}

async function assertParentOf(parentId: string, childId: string) {
  const link = await prisma.parentStudent.findUnique({
    where: { parentId_studentId: { parentId, studentId: childId } },
    select: { parentId: true },
  });
  if (!link) throw new ForbiddenError('Это не ваш ребёнок');
}

// ── Children list (parent home) ──
export async function listMyChildren(parentId: string) {
  const links = await prisma.parentStudent.findMany({
    where: { parentId },
    include: {
      student: {
        select: {
          id: true,
          name: true,
          surname: true,
          level: true,
          coins: true,
          enrollments: { select: { course: { select: { modules: { select: { lessons: { select: { id: true } } } } } } } },
        },
      },
    },
  });

  // One grouped count of completed lessons across all children (avoids a per-child N+1).
  const childIds = links.map((l) => l.student.id);
  const progressRows = childIds.length
    ? await prisma.lessonProgress.groupBy({
        by: ['studentId'],
        where: { studentId: { in: childIds } },
        _count: { _all: true },
      })
    : [];
  const doneByStudent = new Map(progressRows.map((r) => [r.studentId, r._count._all]));

  return links.map((l) => {
    const s = l.student;
    const total = s.enrollments.reduce((acc, e) => acc + e.course.modules.reduce((a, m) => a + m.lessons.length, 0), 0);
    const done = doneByStudent.get(s.id) ?? 0;
    return {
      id: s.id,
      name: s.name,
      surname: s.surname,
      level: s.level,
      coins: s.coins,
      courses: s.enrollments.length,
      progress: total ? Math.round((done / total) * 100) : 0,
    };
  });
}

// ── Child detail (parent view) ──
export async function getChildForParent(parentId: string, childId: string) {
  await assertParentOf(parentId, childId);
  const student = await prisma.user.findUnique({ where: { id: childId } });
  if (!student) throw new NotFoundError('Ребёнок не найден');

  const [enrollments, completed, bookingsRaw, projectsRaw, achData, feedbackRaw, packages, streak, avatar] =
    await Promise.all([
      prisma.enrollment.findMany({
        where: { studentId: childId },
        orderBy: { createdAt: 'desc' },
        include: {
          teacher: { select: { name: true, surname: true } },
          course: {
            select: { id: true, slug: true, title: true, icon: true, modules: { select: { lessons: { select: { id: true } } } } },
          },
        },
      }),
      prisma.lessonProgress.findMany({ where: { studentId: childId }, select: { lessonId: true } }),
      prisma.classBooking.findMany({
        where: { studentId: childId },
        include: { course: { select: { id: true, slug: true, title: true } }, teacher: { select: { name: true, surname: true } } },
      }),
      prisma.project.findMany({ where: { studentId: childId }, orderBy: { createdAt: 'desc' } }),
      getMyAchievements(childId),
      // Feedback on regular study (homework) — NOT trial feedback (that stays manager-internal).
      prisma.submission.findMany({
        where: { studentId: childId, feedback: { isNot: null } },
        orderBy: { submittedAt: 'desc' },
        take: 12,
        include: {
          assignment: { select: { title: true, maxGrade: true } },
          feedback: { select: { grade: true, comments: true, reviewedAt: true } },
        },
      }),
      prisma.lessonPackage.findMany({ where: { studentId: childId }, select: { totalLessons: true, usedLessons: true } }),
      getStreak(childId),
      avatarUrl(student.avatarKey),
    ]);

  const doneSet = new Set(completed.map((p) => p.lessonId));

  const courses = enrollments.map((e) => {
    const lessons = e.course.modules.flatMap((m) => m.lessons);
    const total = lessons.length;
    const done = lessons.filter((l) => doneSet.has(l.id)).length;
    return {
      courseId: e.course.id,
      slug: e.course.slug,
      title: e.course.title,
      icon: e.course.icon,
      teacher: e.teacher ? `${e.teacher.name} ${e.teacher.surname}`.trim() : null,
      access: e.access,
      totalLessons: total,
      completedLessons: done,
      progress: total ? Math.round((done / total) * 100) : 0,
    };
  });

  const pendingMoves = await prisma.rescheduleRequest.findMany({
    where: { studentId: childId, status: 'PENDING' },
    select: { id: true, bookingId: true, fromDate: true, toDate: true, toStartMin: true },
  });
  const upcomingLessons = bookingsRaw
    .map((b) => ({ b, next: nextOccurrence(b) }))
    .filter((x): x is { b: (typeof bookingsRaw)[number]; next: Date } => x.next != null)
    .sort((a, c) => a.next.getTime() - c.next.getTime() || a.b.startMin - c.b.startMin)
    .slice(0, 6)
    .map(({ b, next }) => ({
      id: b.id,
      kind: b.kind,
      courseId: b.course.id,
      courseTitle: b.course.title,
      teacher: `${b.teacher.name} ${b.teacher.surname}`.trim(),
      date: next.toISOString().slice(0, 10),
      startMin: b.startMin,
      durationMin: b.durationMin,
      // The parent asked to move this lesson; waiting for the teacher or a manager.
      pendingMove: (() => {
        const m = pendingMoves.find((x) => x.bookingId === b.id && x.fromDate.getTime() === next.getTime());
        return m ? { id: m.id, date: m.toDate.toISOString().slice(0, 10), startMin: m.toStartMin } : null;
      })(),
    }));

  const projects = await Promise.all(
    projectsRaw.map(async (p) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      linkUrl: p.linkUrl,
      planetType: p.planetType,
      colorFrom: p.colorFrom,
      colorTo: p.colorTo,
      showcase: p.showcase,
      showcaseNote: p.showcaseNote,
      fileName: p.fileName,
      fileUrl: p.fileKey
        ? await presignGet(BUCKETS.projects, p.fileKey, 3600, downloadDisposition(p.fileName ?? 'project')).catch(() => null)
        : null,
      // A picture is shown right in the project window: an inline link (the type was sniffed on upload).
      previewUrl:
        p.fileKey && isImageKey(p.fileKey)
          ? await presignGet(BUCKETS.projects, p.fileKey, 3600).catch(() => null)
          : null,
      createdAt: p.createdAt,
    })),
  );

  const feedback = feedbackRaw
    .filter((s) => s.feedback)
    .map((s) => {
      const comments = Array.isArray(s.feedback!.comments) ? (s.feedback!.comments as { text?: string }[]) : [];
      return {
        id: s.id,
        title: s.assignment.title,
        grade: s.feedback!.grade,
        maxGrade: s.assignment.maxGrade,
        comment: comments.map((c) => c?.text).filter(Boolean).join(' • ') || null,
        reviewedAt: s.feedback!.reviewedAt,
      };
    });

  const earned = achData.achievements.filter((a) => a.earned).map((a) => ({ id: a.id, name: a.name, icon: a.icon }));
  const lessonsRemaining = packages.reduce((s, p) => s + Math.max(0, p.totalLessons - p.usedLessons), 0);

  return {
    student: {
      id: student.id,
      name: student.name,
      surname: student.surname,
      level: student.level,
      coins: student.coins,
      avatar: await avatarUrl(student.avatarKey),
      system: systemOf(student),
    },
    streak,
    lessonsRemaining,
    // UNPAID / LOW → the card offers «Продлить обучение».
    payState: (await payStatuses([childId])).get(childId)?.state ?? 'NONE',
    courses,
    upcomingLessons,
    achievements: { earned: achData.earned, total: achData.total, items: earned },
    projects,
    feedback,
  };
}

const RENEW_SUBJECT = 'Запрос на продление обучения';

/**
 * Parent asks to renew (no online payment yet): the request lands in the client's message
 * log, the lead's manager gets a task and a notification. Repeated clicks within a day are
 * not duplicated.
 */
export async function requestRenewal(parentId: string, childId: string, message?: string) {
  await assertParentOf(parentId, childId);
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const recent = await prisma.clientMessage.findFirst({
    where: { studentId: childId, subject: RENEW_SUBJECT, createdAt: { gte: since } },
    select: { id: true },
  });
  if (recent) return { ok: true, alreadyRequested: true };

  const [parent, child] = await Promise.all([
    prisma.user.findUnique({ where: { id: parentId }, select: { name: true, surname: true, phone: true } }),
    prisma.user.findUnique({ where: { id: childId }, select: { name: true, surname: true } }),
  ]);
  const parentName = `${parent?.name ?? ''} ${parent?.surname ?? ''}`.trim() || 'Родитель';
  const childName = `${child?.name ?? ''} ${child?.surname ?? ''}`.trim();
  const text = message?.trim();
  await prisma.clientMessage.create({
    data: {
      studentId: childId,
      channel: 'NOTE',
      subject: RENEW_SUBJECT,
      body: `${parentName}${parent?.phone ? ` (${parent.phone})` : ''} просит продлить обучение.${text ? `\n\n${text}` : ''}`,
      createdById: parentId,
    },
  });
  const task = await ensureLeadTask(childId, TASK_RENEW);
  const to = task.ownerId
    ? [task.ownerId]
    : (await prisma.user.findMany({ where: { role: { in: ['MANAGER', 'ADMIN'] } }, select: { id: true } })).map((u) => u.id);
  await notifyMany(to, {
    type: 'renew_request',
    title: 'Просят продлить обучение',
    body: `${parentName}: ${childName}`,
    link: `/dashboard/clients/${childId}`,
  });
  return { ok: true, alreadyRequested: false };
}
