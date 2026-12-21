import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, prisma, resetDb } from './helpers/db';
import { type Session, call, loginAs } from './helpers/http';
import { createCourse, enroll, linkParent } from './helpers/factories';
import { schoolNow } from '../src/lib/schoolTime';
import { TASK_CHURN, runChurnWatch, runClassReminders, runWeeklyReports } from '../src/services/routine.service';

/**
 * Этап 4 «Меньше рутины»: class reminders (24 h / 15 min, once each), the Friday report to
 * parents, «пропал» nudges with a churn task, and the teacher's one-click attendance.
 */
let teacher: Session;
let otherTeacher: Session;

beforeAll(async () => {
  await resetDb();
  teacher = await loginAs('TEACHER');
  otherTeacher = await loginAs('TEACHER');
});

afterAll(async () => {
  await prisma.$disconnect();
});

const H = 3_600_000;
const countNotes = (userId: string, type: string) => prisma.notification.count({ where: { userId, type } });

describe('class reminders', () => {
  it('24 h and 15 min before, to the student and the parents, each once', async () => {
    const student = await createUser('STUDENT');
    const parent = await createUser('PARENT');
    await linkParent(parent, student);
    const { course } = await createCourse();
    const at = new Date();
    const start = schoolNow(new Date(at.getTime() + 20 * H)); // the class is 20 h from «now»
    await prisma.classBooking.create({
      data: { teacherId: teacher.user!.id, studentId: student.id, courseId: course.id, kind: 'TRIAL', date: start.day, startMin: start.minutes },
    });

    await runClassReminders(at);
    await runClassReminders(at); // repeat run: nothing new
    expect(await countNotes(student.id, 'class_reminder')).toBe(1);
    expect(await countNotes(parent.id, 'class_reminder')).toBe(1);

    await runClassReminders(new Date(at.getTime() + 20 * H - 10 * 60_000)); // 10 min before
    expect(await countNotes(student.id, 'class_reminder')).toBe(2);
    const last = await prisma.notification.findFirstOrThrow({ where: { userId: student.id }, orderBy: { createdAt: 'desc' } });
    expect(last.title).toBe('Занятие через 15 минут');
  });
});

describe('Friday report', () => {
  it('sends the parent the child’s week once; skips a week with nothing to say', async () => {
    const student = await createUser('STUDENT', { name: 'Дима' });
    const parent = await createUser('PARENT');
    await linkParent(parent, student);
    const quiet = await createUser('STUDENT');
    const quietParent = await createUser('PARENT');
    await linkParent(quietParent, quiet);
    const { lesson } = await createCourse();
    await prisma.lessonProgress.create({ data: { studentId: student.id, lessonId: lesson.id } });

    await runWeeklyReports(new Date(), true);
    await runWeeklyReports(new Date(), true);
    const notes = await prisma.notification.findMany({ where: { userId: parent.id, type: 'weekly_report' } });
    expect(notes).toHaveLength(1);
    expect(notes[0].title).toContain('Дима — 1 урок, 0 оценок');
    expect(await countNotes(quietParent.id, 'weekly_report')).toBe(0);
  });
});

describe('«пропал»', () => {
  it('7+ days → a nudge to the student; 14+ → a churn task for the manager; once each', async () => {
    const student = await createUser('STUDENT');
    const { course } = await createCourse();
    const e = await enroll(student, course.id);
    await prisma.enrollment.update({ where: { id: e.id }, data: { createdAt: new Date(Date.now() - 15 * 24 * H) } });
    const manager = await createUser('MANAGER');
    const lead = await prisma.lead.create({ data: { name: 'Р', studentId: student.id, ownerId: manager.id } });

    await runChurnWatch();
    await runChurnWatch();
    expect(await countNotes(student.id, 'come_back')).toBe(1);
    expect(await countNotes(manager.id, 'churn_risk')).toBe(1);
    expect(await prisma.leadTask.count({ where: { leadId: lead.id, title: TASK_CHURN } })).toBe(1);
  });
});

describe('one-click attendance', () => {
  it('teacher marks today’s class once; it consumes a lesson; undo returns it', async () => {
    const student = await createUser('STUDENT');
    const { course } = await createCourse();
    const now = schoolNow();
    const b = await prisma.classBooking.create({
      data: { teacherId: teacher.user!.id, studentId: student.id, courseId: course.id, kind: 'REGULAR', weekday: now.weekday, startMin: 0 },
    });
    const pkg = await prisma.lessonPackage.create({ data: { studentId: student.id, totalLessons: 4, pricePaid: 1 } });

    expect((await call(otherTeacher, 'POST', `/api/schedule/bookings/${b.id}/attendance`, { body: { status: 'ATTENDED' } })).status).toBe(403);
    expect((await call(teacher, 'POST', `/api/schedule/bookings/${b.id}/attendance`, { body: { status: 'ATTENDED' } })).status).toBe(200);
    expect((await call(teacher, 'POST', `/api/schedule/bookings/${b.id}/attendance`, { body: { status: 'ATTENDED' } })).status).toBe(409);
    expect((await prisma.lessonPackage.findUniqueOrThrow({ where: { id: pkg.id } })).usedLessons).toBe(1);

    const ov = await call(teacher, 'GET', '/api/me/overview');
    if (ov.status === 200) expect(ov.body.today.find((t: { id: string }) => t.id === b.id)?.attendance).toBe('ATTENDED');

    expect((await call(teacher, 'DELETE', `/api/schedule/bookings/${b.id}/attendance`)).status).toBe(200);
    expect((await prisma.lessonPackage.findUniqueOrThrow({ where: { id: pkg.id } })).usedLessons).toBe(0);
  });

  it('a class on another day cannot be marked', async () => {
    const student = await createUser('STUDENT');
    const { course } = await createCourse();
    const b = await prisma.classBooking.create({
      data: { teacherId: teacher.user!.id, studentId: student.id, courseId: course.id, kind: 'REGULAR', weekday: (schoolNow().weekday + 1) % 7, startMin: 0 },
    });
    expect((await call(teacher, 'POST', `/api/schedule/bookings/${b.id}/attendance`, { body: { status: 'MISSED' } })).status).toBe(400);
  });
});

describe('letter drafts', () => {
  it('after a trial the client card offers a letter built from the teacher’s feedback', async () => {
    const manager = await loginAs('MANAGER');
    const student = await createUser('STUDENT', { name: 'Лиза' });
    const { course } = await createCourse();
    await prisma.classBooking.create({
      data: {
        teacherId: teacher.user!.id, studentId: student.id, courseId: course.id, kind: 'TRIAL',
        date: schoolNow().day, startMin: 600, trialOutcome: 'ATTENDED', trialFeedback: 'Быстро схватывает циклы',
      },
    });
    const res = await call(manager, 'GET', `/api/clients/${student.id}/drafts`);
    expect(res.status).toBe(200);
    const d = res.body.find((x: { label: string }) => x.label.includes('после пробного'));
    expect(d.body).toContain('Быстро схватывает циклы');
    expect(d.body).toContain('Лиза');
  });
});
