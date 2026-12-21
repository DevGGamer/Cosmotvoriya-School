import { prisma } from '../lib/prisma';
import type { AuthUser } from '../middleware/auth';
import { payStatuses } from './paymentWatch.service';
import { nextStart, schoolNow } from '../lib/schoolTime';
import { churnRisk } from './routine.service';

/** Students studying without a paid package (red alert) and with a package about to end. */
async function moneyAlerts() {
  const st = await payStatuses();
  const unpaidIds = [...st].filter(([, v]) => v.state === 'UNPAID').map(([id]) => id);
  const lowIds = [...st].filter(([, v]) => v.state === 'LOW').map(([id]) => id);
  const people = await prisma.user.findMany({
    where: { id: { in: [...unpaidIds, ...lowIds] } },
    select: { id: true, name: true, surname: true },
  });
  const pick = (ids: string[]) =>
    people
      .filter((p) => ids.includes(p.id))
      .map((p) => ({ id: p.id, name: `${p.name} ${p.surname}`.trim(), remaining: st.get(p.id)!.remaining }));
  return { unpaid: pick(unpaidIds), lowPackages: pick(lowIds) };
}

/** Role-specific dashboard summary. Shape varies by role (see `role` field). */
export async function getOverview(user: AuthUser) {
  switch (user.role) {
    case 'ADMIN': {
      const [users, courses, published, newLeads, pendingSubmissions, recentLeads] = await Promise.all([
        prisma.user.count(),
        prisma.course.count(),
        prisma.course.count({ where: { status: 'PUBLISHED' } }),
        prisma.lead.count({ where: { status: 'NEW' } }),
        prisma.submission.count({ where: { status: { in: ['SUBMITTED', 'IN_REVIEW'] } } }),
        prisma.lead.findMany({
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: { id: true, name: true, phone: true, status: true, createdAt: true },
        }),
      ]);
      return { role: 'admin', users, courses, published, newLeads, pendingSubmissions, recentLeads, ...(await moneyAlerts()), churn: await churnRisk() };
    }

    case 'METHODOLOGIST': {
      const [courses, drafts, published, lessons, recentCourses] = await Promise.all([
        prisma.course.count(),
        prisma.course.count({ where: { status: 'DRAFT' } }),
        prisma.course.count({ where: { status: 'PUBLISHED' } }),
        prisma.lesson.count(),
        prisma.course.findMany({
          orderBy: { updatedAt: 'desc' },
          take: 5,
          select: { id: true, slug: true, title: true, status: true, icon: true, colorFrom: true, colorTo: true, planetType: true },
        }),
      ]);
      return { role: 'methodologist', courses, drafts, published, lessons, recentCourses };
    }

    case 'MANAGER': {
      const [newLeads, totalLeads, courses, recentLeads] = await Promise.all([
        prisma.lead.count({ where: { status: 'NEW' } }),
        prisma.lead.count(),
        prisma.course.count({ where: { status: 'PUBLISHED' } }),
        prisma.lead.findMany({
          orderBy: { createdAt: 'desc' },
          take: 6,
          select: { id: true, name: true, phone: true, childName: true, status: true, createdAt: true },
        }),
      ]);
      return { role: 'manager', newLeads, totalLeads, courses, recentLeads, ...(await moneyAlerts()), churn: await churnRisk() };
    }

    case 'TEACHER': {
      const enrollments = await prisma.enrollment.findMany({
        where: { teacherId: user.id },
        select: { studentId: true, courseId: true },
      });
      const taughtFilter = { student: { enrollments: { some: { teacherId: user.id } } } } as const;
      const now = schoolNow();
      const [pendingSubmissions, pendingList, todayRaw, me, trialsToMark] = await Promise.all([
        prisma.submission.count({ where: { status: { in: ['SUBMITTED', 'IN_REVIEW'] }, ...taughtFilter } }),
        prisma.submission.findMany({
          where: { status: { in: ['SUBMITTED', 'IN_REVIEW'] }, ...taughtFilter },
          // Oldest first: whoever has waited longest gets checked first.
          orderBy: { submittedAt: 'asc' },
          take: 5,
          include: {
            student: { select: { name: true, surname: true } },
            assignment: { select: { title: true } },
          },
        }),
        // «Мой день»: today's classes (weekly ones on today's weekday + trials dated today).
        prisma.classBooking.findMany({
          where: {
            teacherId: user.id,
            OR: [
              { kind: 'REGULAR', weekday: now.weekday, NOT: { skipDates: { has: now.day } } },
              { kind: { in: ['TRIAL', 'ONCE'] }, date: now.day },
            ],
          },
          orderBy: { startMin: 'asc' },
          include: {
            student: { select: { id: true, name: true, surname: true } },
            course: { select: { id: true, title: true } },
          },
        }),
        prisma.user.findUnique({ where: { id: user.id }, select: { meetingUrl: true } }),
        // Past trials still waiting for the teacher's outcome + feedback.
        prisma.classBooking.count({
          where: {
            teacherId: user.id,
            kind: 'TRIAL',
            date: { lte: now.day },
            OR: [{ trialOutcome: null }, { trialOutcome: 'PENDING' }],
          },
        }),
      ]);
      const marks = await prisma.attendance.findMany({
        where: { bookingId: { in: todayRaw.map((b) => b.id) }, date: now.day },
        select: { bookingId: true, status: true },
      });
      const markOf = new Map(marks.map((m) => [m.bookingId, m.status]));
      return {
        role: 'teacher',
        meetingUrl: me?.meetingUrl ?? null,
        trialsToMark,
        nowMin: now.minutes,
        today: todayRaw.map((b) => ({
          id: b.id,
          kind: b.kind,
          startMin: b.startMin,
          durationMin: b.durationMin,
          studentId: b.student.id,
          student: `${b.student.name} ${b.student.surname}`.trim(),
          courseTitle: b.course.title,
          attendance: markOf.get(b.id) ?? null,
        })),
        students: new Set(enrollments.map((e) => e.studentId)).size,
        courses: new Set(enrollments.map((e) => e.courseId)).size,
        pendingSubmissions,
        pendingList: pendingList.map((s) => ({
          id: s.id,
          student: `${s.student.name} ${s.student.surname}`,
          assignment: s.assignment.title,
          submittedAt: s.submittedAt,
        })),
      };
    }

    case 'STUDENT': {
      const enrollments = await prisma.enrollment.findMany({
        where: { studentId: user.id },
        orderBy: { createdAt: 'desc' },
        include: {
          course: {
            select: {
              id: true,
              slug: true,
              title: true,
              colorFrom: true,
              colorTo: true,
              planetType: true,
              modules: {
                orderBy: { order: 'asc' },
                select: {
                  lessons: {
                    orderBy: { order: 'asc' },
                    select: { id: true, title: true, assignments: { select: { id: true }, take: 1 } },
                  },
                },
              },
            },
          },
        },
      });
      const completed = await prisma.lessonProgress.findMany({
        where: { studentId: user.id },
        select: { lessonId: true },
      });
      const doneSet = new Set(completed.map((p) => p.lessonId));

      type NextStep = { lessonId: string; title: string; number: number; step: 'watch' | 'homework' | 'finish' };
      let activeCourse: {
        courseId: string;
        slug: string | null;
        title: string;
        colorFrom: string | null;
        colorTo: string | null;
        planetType: string | null;
        access: string;
        progress: number;
        total: number;
        done: number;
        // The one clear next step for the child (UX audit: «Сейчас: урок N — сдай задание»).
        next: NextStep | null;
      } | null = null;
      if (enrollments[0]) {
        const e = enrollments[0];
        const c = e.course;
        const lessons = c.modules.flatMap((m) => m.lessons);
        const done = lessons.filter((l) => doneSet.has(l.id)).length;
        const idx = lessons.findIndex((l) => !doneSet.has(l.id));
        let next: NextStep | null = null;
        if (idx >= 0 && e.access === 'FULL') {
          const l = lessons[idx];
          let step: 'watch' | 'homework' | 'finish' = 'watch';
          if (l.assignments[0]) {
            const sub = await prisma.submission.findUnique({
              where: { assignmentId_studentId: { assignmentId: l.assignments[0].id, studentId: user.id } },
              select: { status: true },
            });
            step = sub && sub.status !== 'RETURNED' ? 'finish' : 'homework';
          }
          next = { lessonId: l.id, title: l.title, number: idx + 1, step };
        }
        activeCourse = {
          courseId: c.id,
          slug: c.slug,
          title: c.title,
          colorFrom: c.colorFrom,
          colorTo: c.colorTo,
          planetType: c.planetType,
          access: e.access,
          total: lessons.length,
          done,
          progress: lessons.length ? Math.round((done / lessons.length) * 100) : 0,
          next,
        };
      }

      // Nearest class that has not ended yet, with the teacher's meeting link.
      const bookings = await prisma.classBooking.findMany({
        where: { studentId: user.id },
        include: {
          teacher: { select: { name: true, surname: true, meetingUrl: true } },
          course: { select: { id: true, title: true } },
        },
      });
      const now = schoolNow();
      const nextClass =
        bookings
          .map((b) => ({ b, at: nextStart(b, now) }))
          .filter((x): x is { b: (typeof bookings)[number]; at: Date } => x.at != null)
          .sort((a, b) => a.at.getTime() - b.at.getTime() || a.b.startMin - b.b.startMin)
          .map(({ b, at }) => ({
            id: b.id,
            kind: b.kind,
            date: at.toISOString().slice(0, 10),
            startMin: b.startMin,
            durationMin: b.durationMin,
            courseTitle: b.course.title,
            teacher: `${b.teacher.name} ${b.teacher.surname}`.trim(),
            meetingUrl: b.teacher.meetingUrl,
            today: at.getTime() === now.day.getTime(),
          }))[0] ?? null;

      const courseIds = enrollments.map((e) => e.courseId);
      const [totalAssignments, submitted] = await Promise.all([
        prisma.assignment.count({
          where: {
            OR: [
              { module: { courseId: { in: courseIds } } },
              { lesson: { module: { courseId: { in: courseIds } } } },
            ],
          },
        }),
        // Work sent back for rework is still to do.
        prisma.submission.count({ where: { studentId: user.id, status: { not: 'RETURNED' } } }),
      ]);

      // Homework the teacher returned for rework — shown above everything else on the home screen.
      const ret = await prisma.submission.findFirst({
        where: { studentId: user.id, status: 'RETURNED' },
        orderBy: { returnedAt: 'desc' },
        select: {
          returnNote: true,
          assignment: {
            select: {
              id: true,
              title: true,
              lessonId: true,
              module: { select: { courseId: true } },
              lesson: { select: { module: { select: { courseId: true } } } },
            },
          },
        },
      });
      const returned = ret
        ? {
            assignmentId: ret.assignment.id,
            title: ret.assignment.title,
            note: ret.returnNote,
            lessonId: ret.assignment.lessonId,
            courseId: ret.assignment.module?.courseId ?? ret.assignment.lesson?.module.courseId ?? null,
          }
        : null;

      return {
        role: 'student',
        courses: enrollments.length,
        activeCourse,
        nextClass,
        returned,
        pendingAssignments: Math.max(0, totalAssignments - submitted),
      };
    }

    case 'PARENT': {
      const links = await prisma.parentStudent.findMany({
        where: { parentId: user.id },
        include: {
          student: {
            select: {
              id: true,
              name: true,
              surname: true,
              enrollments: { include: { course: { select: { modules: { select: { lessons: { select: { id: true } } } } } } } },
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

      const children = links.map((l) => {
        const s = l.student;
        const totalLessons = s.enrollments.reduce(
          (acc, e) => acc + e.course.modules.reduce((a, m) => a + m.lessons.length, 0),
          0,
        );
        const done = doneByStudent.get(s.id) ?? 0;
        return {
          id: s.id,
          name: s.name,
          surname: s.surname,
          courses: s.enrollments.length,
          progress: totalLessons ? Math.round((done / totalLessons) * 100) : 0,
        };
      });
      return { role: 'parent', children };
    }

    default:
      return { role: 'unknown' };
  }
}
