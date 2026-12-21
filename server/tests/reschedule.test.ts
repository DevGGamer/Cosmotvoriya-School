import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '@prisma/client';
import { createUser, prisma, resetDb } from './helpers/db';
import { type Session, call, login } from './helpers/http';
import { createCourse, linkParent } from './helpers/factories';
import { nextStart, schoolNow } from '../src/lib/schoolTime';
import { suggestTrialSlots } from '../src/services/schedule.service';

/**
 * «Не сможем»: a parent moves one lesson to a free window of the teacher, the teacher or a
 * manager confirms; a weekly lesson skips that date and gets a one-off booking.
 * Plus the trial suggestions and stalled leads from the same batch.
 */
let teacher: User;
let otherTeacher: User;
let student: User;
let parent: Session;
let strangerParent: Session;
let teacherS: Session;
let otherTeacherS: Session;
let manager: Session;
let courseId: string;

const iso = (d: Date) => d.toISOString().slice(0, 10);
const dayPlus = (n: number) => {
  const d = new Date(schoolNow().day);
  d.setUTCDate(d.getUTCDate() + n);
  return d;
};
const weekdayOf = (d: Date) => (d.getUTCDay() + 6) % 7;

const workAllWeek = (t: User) =>
  prisma.teacherSlot.createMany({
    data: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ teacherId: t.id, weekday, startMin: 9 * 60, endMin: 21 * 60 })),
  });

beforeAll(async () => {
  await resetDb();
  teacher = await createUser('TEACHER');
  otherTeacher = await createUser('TEACHER');
  student = await createUser('STUDENT');
  const parentUser = await createUser('PARENT');
  await linkParent(parentUser, student);
  parent = await login(parentUser);
  strangerParent = await login(await createUser('PARENT'));
  teacherS = await login(teacher);
  otherTeacherS = await login(otherTeacher);
  manager = await login(await createUser('MANAGER'));
  await workAllWeek(teacher);
  await workAllWeek(otherTeacher);
  ({ course: { id: courseId } } = await createCourse());
});

afterAll(async () => {
  await prisma.$disconnect();
});

const weekly = () =>
  prisma.classBooking.create({
    data: { teacherId: teacher.id, studentId: student.id, courseId, kind: 'REGULAR', weekday: weekdayOf(dayPlus(2)), startMin: 10 * 60 },
  });

describe('parent moves a lesson', () => {
  it('sees the nearest lesson and the teacher’s free windows; strangers are refused', async () => {
    const b = await weekly();
    const res = await call(parent, 'GET', `/api/me/children/${student.id}/reschedule-options?bookingId=${b.id}`);
    expect(res.status).toBe(200);
    expect(res.body.booking.date).toBe(iso(dayPlus(2)));
    const tomorrow = res.body.days.find((d: { date: string }) => d.date === iso(dayPlus(1)));
    expect(tomorrow.starts).toContain(12 * 60);

    const no = await call(strangerParent, 'GET', `/api/me/children/${student.id}/reschedule-options?bookingId=${b.id}`);
    expect(no.status).toBe(403);
    await prisma.classBooking.delete({ where: { id: b.id } });
  });

  it('weekly lesson: request → teacher approves → that date is skipped and a one-off lesson appears', async () => {
    const b = await weekly();
    const body = { bookingId: b.id, fromDate: iso(dayPlus(2)), toDate: iso(dayPlus(1)), toStartMin: 12 * 60, note: 'Соревнования' };
    const req = await call(parent, 'POST', `/api/me/children/${student.id}/reschedule`, { body });
    expect(req.status).toBe(201);
    expect((await call(parent, 'POST', `/api/me/children/${student.id}/reschedule`, { body })).status).toBe(409);

    // The teacher sees it; another teacher can't decide it.
    const list = await call(teacherS, 'GET', '/api/schedule/reschedule-requests');
    expect(list.body.map((r: { id: string }) => r.id)).toContain(req.body.id);
    expect((await call(otherTeacherS, 'GET', '/api/schedule/reschedule-requests')).body).toHaveLength(0);
    expect((await call(otherTeacherS, 'POST', `/api/schedule/reschedule-requests/${req.body.id}/approve`)).status).toBe(403);

    expect((await call(teacherS, 'POST', `/api/schedule/reschedule-requests/${req.body.id}/approve`)).status).toBe(200);
    expect((await call(manager, 'POST', `/api/schedule/reschedule-requests/${req.body.id}/approve`)).status).toBe(409);

    const after = await prisma.classBooking.findUniqueOrThrow({ where: { id: b.id } });
    expect(after.skipDates.map(iso)).toEqual([iso(dayPlus(2))]);
    expect(nextStart(after)?.getTime()).toBe(dayPlus(9).getTime()); // the following week
    const once = await prisma.classBooking.findFirstOrThrow({ where: { movedFromId: b.id } });
    expect(once).toMatchObject({ kind: 'ONCE', startMin: 12 * 60, teacherId: teacher.id });
    expect(iso(once.date!)).toBe(iso(dayPlus(1)));

    // Day availability: the old time is free that day, the new one is taken.
    const oldDay = await call(manager, 'GET', `/api/schedule/day-availability?date=${iso(dayPlus(2))}`);
    expect(oldDay.body.find((t: { teacher: { id: string } }) => t.teacher.id === teacher.id).freeStarts).toContain(10 * 60);
    const newDay = await call(manager, 'GET', `/api/schedule/day-availability?date=${iso(dayPlus(1))}`);
    expect(newDay.body.find((t: { teacher: { id: string } }) => t.teacher.id === teacher.id).freeStarts).not.toContain(12 * 60);

    // The parent is told.
    const note = await prisma.notification.findFirst({ where: { userId: parent.user!.id, title: 'Занятие перенесено' } });
    expect(note).not.toBeNull();
    await prisma.classBooking.deleteMany({ where: { OR: [{ id: b.id }, { movedFromId: b.id }] } });
  });

  it('an already taken time is refused; a declined request leaves the lesson as it was', async () => {
    const b = await weekly();
    await prisma.classBooking.create({
      data: { teacherId: teacher.id, studentId: student.id, courseId, kind: 'ONCE', date: dayPlus(1), startMin: 15 * 60 },
    });
    const taken = await call(parent, 'POST', `/api/me/children/${student.id}/reschedule`, {
      body: { bookingId: b.id, fromDate: iso(dayPlus(2)), toDate: iso(dayPlus(1)), toStartMin: 15 * 60 },
    });
    expect(taken.status).toBe(400);

    const req = await call(parent, 'POST', `/api/me/children/${student.id}/reschedule`, {
      body: { bookingId: b.id, fromDate: iso(dayPlus(2)), toDate: iso(dayPlus(3)), toStartMin: 16 * 60 },
    });
    expect(req.status).toBe(201);
    expect((await call(manager, 'POST', `/api/schedule/reschedule-requests/${req.body.id}/decline`)).status).toBe(200);
    const after = await prisma.classBooking.findUniqueOrThrow({ where: { id: b.id } });
    expect(after.skipDates).toHaveLength(0);
    expect(await prisma.classBooking.count({ where: { movedFromId: b.id } })).toBe(0);
  });

  it('the parent can withdraw a pending request', async () => {
    const b = await prisma.classBooking.findFirstOrThrow({ where: { kind: 'REGULAR', studentId: student.id } });
    const req = await call(parent, 'POST', `/api/me/children/${student.id}/reschedule`, {
      body: { bookingId: b.id, fromDate: iso(dayPlus(2)), toDate: iso(dayPlus(4)), toStartMin: 11 * 60 },
    });
    expect(req.status).toBe(201);
    expect((await call(strangerParent, 'DELETE', `/api/me/reschedule/${req.body.id}`)).status).toBe(403);
    expect((await call(parent, 'DELETE', `/api/me/reschedule/${req.body.id}`)).status).toBe(200);
    expect((await call(teacherS, 'POST', `/api/schedule/reschedule-requests/${req.body.id}/approve`)).status).toBe(409);
  });
});

describe('trial suggestions', () => {
  it('up to three future options; the teacher of the course comes first', async () => {
    await prisma.teacherAssignment.create({ data: { teacherId: otherTeacher.id, courseId } });
    const opts = await suggestTrialSlots({ courseId });
    expect(opts.length).toBeGreaterThan(0);
    expect(opts.length).toBeLessThanOrEqual(3);
    expect(opts[0].teacherId).toBe(otherTeacher.id);
    expect(opts[0].reasons).toContain('ведёт этот курс');
    for (const o of opts) expect(o.date >= iso(schoolNow().day)).toBe(true);
    // Different teachers first.
    expect(new Set(opts.slice(0, 2).map((o) => o.teacherId)).size).toBe(2);
  });
});

describe('stalled leads', () => {
  it('a lead with no task and no activity for days is flagged; an open task clears it', async () => {
    const old = new Date(Date.now() - 5 * 86_400_000);
    const lead = await prisma.lead.create({ data: { name: 'Застрял', status: 'CONTACTED', createdAt: old } });
    await prisma.$executeRaw`UPDATE "Lead" SET "updatedAt" = ${old} WHERE id = ${lead.id}`;
    const list = await call(manager, 'GET', '/api/leads');
    expect(list.body.find((l: { id: string }) => l.id === lead.id).stuckDays).toBe(5);

    await prisma.leadTask.create({ data: { leadId: lead.id, title: 'Перезвонить' } });
    const one = await call(manager, 'GET', `/api/leads/${lead.id}`);
    expect(one.body.stuckDays).toBeNull();
  });
});
