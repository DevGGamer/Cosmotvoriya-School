import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, prisma, resetDb } from './helpers/db';
import { type Session, call, loginAs } from './helpers/http';
import { createBooking, createCourse, enroll, linkParent } from './helpers/factories';
import { TASK_UNPAID, runPaymentWatch } from '../src/services/paymentWatch.service';

/**
 * «Деньги сходятся»: «Купили» only with money, a red flag for students who study without a
 * paid package, a warning when a package is about to end, and a parent's renewal request.
 */
let manager: Session;
let teacher: Session;
let parent: Session;
let otherParent: Session;

beforeAll(async () => {
  await resetDb();
  manager = await loginAs('MANAGER');
  teacher = await loginAs('TEACHER');
  parent = await loginAs('PARENT');
  otherParent = await loginAs('PARENT');
});

afterAll(async () => {
  await prisma.$disconnect();
});

const newLead = (studentId?: string) =>
  prisma.lead.create({ data: { name: 'Родитель', ownerId: manager.user!.id, studentId: studentId ?? null } });

describe('«Купили» only with money', () => {
  it('converting a lead creates an account, not a sale', async () => {
    const lead = await newLead();
    const res = await call(manager, 'POST', `/api/leads/${lead.id}/convert`, {
      body: { studentName: 'Ваня', createParent: false },
    });
    expect(res.status).toBeLessThan(300);
    const after = await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } });
    expect(after.status).toBe('ACCOUNT_CREATED');

    // Dragging to «Купили» without any payment is refused.
    const drag = await call(manager, 'PATCH', `/api/leads/${lead.id}`, { body: { status: 'CONVERTED' } });
    expect(drag.status).toBe(409);

    // First payment → «Купили».
    const pay = await call(manager, 'POST', `/api/clients/${after.studentId}/payments`, { body: { amount: 5000 } });
    expect(pay.status).toBeLessThan(300);
    expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe('CONVERTED');
  });

  it('unlocking a trial alone does not make a sale; a package does', async () => {
    const student = await createUser('STUDENT');
    const { course } = await createCourse();
    const enr = await enroll(student, course.id, teacher.user!, 'TRIAL');
    const lead = await prisma.lead.create({ data: { name: 'Р', studentId: student.id, status: 'TRIAL_DONE' } });

    expect((await call(manager, 'POST', `/api/clients/enrollments/${enr.id}/unlock`)).status).toBe(200);
    expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe('TRIAL_DONE');

    const pkg = await call(manager, 'POST', `/api/clients/${student.id}/packages`, {
      body: { totalLessons: 8, pricePaid: 12900 },
    });
    expect(pkg.status).toBeLessThan(300);
    expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe('CONVERTED');
  });

  it('the analytics funnel has the same stages as the kanban', async () => {
    const res = await call(manager, 'GET', '/api/analytics/crm');
    expect(res.status).toBeLessThan(300);
    expect(res.body.funnel.map((f: { status: string }) => f.status)).toEqual([
      'NEW',
      'CONTACTED',
      'TRIAL_BOOKED',
      'TRIAL_DONE',
      'TRIAL_MISSED',
      'ACCOUNT_CREATED',
      'CONVERTED',
      'REJECTED',
    ]);
  });
});

describe('studying without payment', () => {
  it('weekly classes and no package → UNPAID badge and one manager task', async () => {
    const student = await createUser('STUDENT');
    const { course } = await createCourse();
    await enroll(student, course.id, teacher.user!);
    await createBooking(teacher.user!, student, course.id, 'REGULAR');
    const lead = await newLead(student.id);

    const list = await call(manager, 'GET', `/api/clients?search=${student.login}`);
    expect(list.status).toBe(200);
    expect(list.body.find((c: { id: string }) => c.id === student.id).pay.state).toBe('UNPAID');

    await runPaymentWatch();
    await runPaymentWatch(); // idempotent: still one open task, one notification
    expect(await prisma.leadTask.count({ where: { leadId: lead.id, title: TASK_UNPAID, done: false } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: manager.user!.id, type: 'unpaid' } })).toBe(1);
  });
});

describe('package running out', () => {
  it('warns the parent once when 2 lessons are left', async () => {
    const student = await createUser('STUDENT');
    await linkParent(parent.user!, student);
    const pkg = await prisma.lessonPackage.create({ data: { studentId: student.id, totalLessons: 4 } });
    const attend = (date: string) =>
      call(manager, 'POST', `/api/clients/${student.id}/attendance`, { body: { date, packageId: pkg.id } });

    expect((await attend('2026-12-01')).status).toBeLessThan(300); // 3 left — quiet
    expect(await prisma.notification.count({ where: { userId: parent.user!.id, type: 'package_low' } })).toBe(0);
    expect((await attend('2026-12-02')).status).toBeLessThan(300); // 2 left — warn
    expect((await attend('2026-12-03')).status).toBeLessThan(300); // 1 left — already warned
    expect(await prisma.notification.count({ where: { userId: parent.user!.id, type: 'package_low' } })).toBe(1);

    const card = await call(parent, 'GET', `/api/me/children/${student.id}`);
    expect(card.body.lessonsRemaining).toBe(1);
    expect(card.body.payState).toBe('LOW');
  });
});

describe('parent asks to renew', () => {
  it('own child: logged for the manager once a day; someone else’s child: 403', async () => {
    const student = await createUser('STUDENT');
    await linkParent(parent.user!, student);
    await newLead(student.id);

    const first = await call(parent, 'POST', `/api/me/children/${student.id}/renew`, { body: {} });
    expect(first.status).toBe(200);
    expect(first.body.alreadyRequested).toBe(false);
    const again = await call(parent, 'POST', `/api/me/children/${student.id}/renew`, { body: {} });
    expect(again.body.alreadyRequested).toBe(true);
    expect(await prisma.clientMessage.count({ where: { studentId: student.id } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: manager.user!.id, type: 'renew_request' } })).toBe(1);

    const foreign = await call(otherParent, 'POST', `/api/me/children/${student.id}/renew`, { body: {} });
    expect(foreign.status).toBe(403);
  });
});
