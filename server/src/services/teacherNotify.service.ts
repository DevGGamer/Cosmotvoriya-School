import { prisma } from '../lib/prisma';
import { logger } from '../lib/logger';
import { fmtDay, fmtMin } from '../lib/schoolTime';
import { notify } from './notification.service';

/**
 * Tells a teacher that their schedule changed: a new class or trial, a move, or a trial handed
 * over to someone else. Best effort — a failed notice never fails the booking itself.
 */
type Slot = { kind: string; date: Date | null; weekday: number | null; startMin: number };

const WEEKDAYS_ON = ['понедельникам', 'вторникам', 'средам', 'четвергам', 'пятницам', 'субботам', 'воскресеньям'];

const when = (s: Slot) =>
  s.kind !== 'REGULAR' && s.date
    ? `${fmtDay(s.date)} в ${fmtMin(s.startMin)}`
    : s.weekday != null
      ? `по ${WEEKDAYS_ON[s.weekday]} в ${fmtMin(s.startMin)}`
      : fmtMin(s.startMin);

export async function notifyTeacherBooking(opts: {
  teacherId: string;
  studentId: string;
  courseId: string;
  slots: Slot[];
  change: 'new' | 'moved' | 'handed_over';
}) {
  try {
    if (!opts.slots.length) return;
    const [student, course] = await Promise.all([
      prisma.user.findUnique({ where: { id: opts.studentId }, select: { name: true, surname: true } }),
      prisma.course.findUnique({ where: { id: opts.courseId }, select: { title: true } }),
    ]);
    const who = student ? `${student.name} ${student.surname === '—' ? '' : student.surname}`.trim() : 'Ученик';
    const trial = opts.slots[0].kind === 'TRIAL';
    const title =
      opts.change === 'handed_over'
        ? `Пробное передано другому преподавателю: ${who}`
        : opts.change === 'moved'
          ? `${trial ? 'Пробное' : 'Занятие'} перенесено: ${who}`
          : trial
            ? `Новое пробное занятие: ${who}`
            : `Новый ученик в расписании: ${who}`;
    const body = [course?.title, ...opts.slots.map(when)].filter(Boolean).join('\n');
    await notify(opts.teacherId, {
      type: 'schedule_change',
      title,
      body,
      link: trial ? '/dashboard/trials' : '/dashboard/schedule',
    });
  } catch (err) {
    logger.error({ err }, 'notifyTeacherBooking failed');
  }
}
