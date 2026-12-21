/**
 * Concurrency: the same request fired N times at once (double-click, retry, two tabs,
 * two managers) must have the effect of exactly one. Each test fires real parallel HTTP
 * requests and then checks the database, not just the responses.
 */
import type { User } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, prisma, resetDb } from './helpers/db';
import { createCourse, createSubmission, enroll } from './helpers/factories';
import { type Method, type Session, call, login } from './helpers/http';

const N = 8;

let admin: Session;
let manager: Session;

/** Fire the same request N times in parallel; returns the status codes. */
async function burst(session: Session, method: Method, path: string, body?: object, n = N) {
  const results = await Promise.all(Array.from({ length: n }, () => call(session, method, path, { body })));
  return results.map((r) => r.status);
}

const ok = (statuses: number[]) => statuses.filter((s) => s >= 200 && s < 300).length;
const serverErrors = (statuses: number[]) => statuses.filter((s) => s >= 500);

beforeAll(async () => {
  await resetDb();
  admin = await login(await createUser('ADMIN'));
  manager = await login(await createUser('MANAGER'));
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('coins', () => {
  it('parallel purchases spend the balance once (no overdraft)', async () => {
    const student = await createUser('STUDENT', { coins: 10 });
    const item = await prisma.shopItem.create({ data: { name: 'Sticker', cost: 10 } });
    const statuses = await burst(await login(student), 'POST', `/api/shop/redeem/${item.id}`);

    expect(ok(statuses)).toBe(1);
    expect(serverErrors(statuses)).toEqual([]);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: student.id } })).coins).toBe(0);
    expect(await prisma.redemption.count({ where: { userId: student.id } })).toBe(1);
  });

  it('the last item in stock is sold once, even to different buyers at the same moment', async () => {
    const item = await prisma.shopItem.create({ data: { name: 'Hoodie', cost: 1, stock: 1 } });
    const buyers = await Promise.all(Array.from({ length: 6 }, () => createUser('STUDENT', { coins: 5 })));
    const sessions = await Promise.all(buyers.map((b) => login(b)));
    const results = await Promise.all(sessions.map((s) => call(s, 'POST', `/api/shop/redeem/${item.id}`)));

    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect((await prisma.shopItem.findUniqueOrThrow({ where: { id: item.id } })).stock).toBe(0);
    expect(await prisma.redemption.count({ where: { itemId: item.id } })).toBe(1);
  });

  it('cancelling a purchase twice at once refunds the coins once', async () => {
    const student = await createUser('STUDENT', { coins: 0 });
    const r = await prisma.redemption.create({ data: { userId: student.id, itemName: 'Badge', cost: 50 } });
    const statuses = await burst(admin, 'PATCH', `/api/shop/redemptions/${r.id}`, { status: 'CANCELLED' }, 4);

    expect(serverErrors(statuses)).toEqual([]);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: student.id } })).coins, 'refunded more than once').toBe(50);
  });

  it('cancelling a limited item puts it back in stock (once)', async () => {
    const student = await createUser('STUDENT', { coins: 5 });
    const item = await prisma.shopItem.create({ data: { name: 'Cap', cost: 5, stock: 1 } });
    await call(await login(student), 'POST', `/api/shop/redeem/${item.id}`).expect(200);
    const r = await prisma.redemption.findFirstOrThrow({ where: { itemId: item.id } });
    await burst(admin, 'PATCH', `/api/shop/redemptions/${r.id}`, { status: 'CANCELLED' }, 4);

    expect((await prisma.shopItem.findUniqueOrThrow({ where: { id: item.id } })).stock).toBe(1);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: student.id } })).coins).toBe(5);
  });

  it('a cancelled (refunded) purchase cannot then be fulfilled', async () => {
    const student = await createUser('STUDENT', { coins: 0 });
    const r = await prisma.redemption.create({ data: { userId: student.id, itemName: 'Badge', cost: 50 } });
    await call(admin, 'PATCH', `/api/shop/redemptions/${r.id}`, { body: { status: 'CANCELLED' } }).expect(200);
    const res = await call(admin, 'PATCH', `/api/shop/redemptions/${r.id}`, { body: { status: 'FULFILLED' } });

    expect(res.status, 'coins came back AND the item would be handed out').toBeGreaterThanOrEqual(400);
    expect((await prisma.redemption.findUniqueOrThrow({ where: { id: r.id } })).status).toBe('CANCELLED');
  });

  it('completing the same lesson many times at once pays 10 coins once', async () => {
    const student = await createUser('STUDENT');
    const kit = await createCourse();
    await enroll(student, kit.course.id);
    await createSubmission(kit.assignment.id, student); // homework gate
    const statuses = await burst(await login(student), 'POST', `/api/lessons/${kit.lesson.id}/complete`);

    expect(serverErrors(statuses)).toEqual([]);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: student.id } })).coins).toBe(10);
    expect(await prisma.lessonProgress.count({ where: { studentId: student.id } })).toBe(1);
  });
});

describe('lesson packages', () => {
  let student: User;

  beforeAll(async () => {
    student = await createUser('STUDENT');
  });

  it('parallel ATTENDED marks never consume more lessons than the package has', async () => {
    const pkg = await prisma.lessonPackage.create({ data: { studentId: student.id, totalLessons: 2 } });
    const statuses = await burst(manager, 'POST', `/api/clients/${student.id}/attendance`, {
      date: '2027-01-11',
      status: 'ATTENDED',
      packageId: pkg.id,
    }, 6);

    expect(serverErrors(statuses)).toEqual([]);
    expect((await prisma.lessonPackage.findUniqueOrThrow({ where: { id: pkg.id } })).usedLessons).toBe(2);
    expect(await prisma.attendance.count({ where: { packageId: pkg.id } })).toBe(2);
  });

  it('deleting the same attendance twice at once returns the lesson once', async () => {
    const pkg = await prisma.lessonPackage.create({ data: { studentId: student.id, totalLessons: 5 } });
    for (let i = 0; i < 3; i++) {
      await call(manager, 'POST', `/api/clients/${student.id}/attendance`, {
        body: { date: '2027-01-12', status: 'ATTENDED', packageId: pkg.id },
      }).expect(201);
    }
    const one = await prisma.attendance.findFirstOrThrow({ where: { packageId: pkg.id } });
    const statuses = await burst(manager, 'DELETE', `/api/clients/attendance/${one.id}`, undefined, 4);

    expect(serverErrors(statuses)).toEqual([]);
    expect((await prisma.lessonPackage.findUniqueOrThrow({ where: { id: pkg.id } })).usedLessons, 'lesson refunded more than once').toBe(2);
  });
});

describe('schedule', () => {
  // A race is timing-dependent: repeat it on fresh teachers so a real bug fails reliably.
  it('two managers booking the same free slot at once: only one booking is created', async () => {
    const student = await createUser('STUDENT');
    const { course } = await createCourse();
    const counts: number[] = [];
    for (let round = 0; round < 5; round++) {
      const teacher = await createUser('TEACHER');
      await prisma.teacherSlot.createMany({
        data: Array.from({ length: 7 }, (_, weekday) => ({ teacherId: teacher.id, weekday, startMin: 0, endMin: 1439 })),
      });
      const statuses = await burst(manager, 'POST', '/api/schedule/bookings', {
        teacherId: teacher.id,
        studentId: student.id,
        courseId: course.id,
        kind: 'TRIAL',
        date: '2027-02-03',
        startMin: 600,
        durationMin: 60,
      }, 10);
      expect(serverErrors(statuses)).toEqual([]);
      counts.push(await prisma.classBooking.count({ where: { teacherId: teacher.id } }));
    }
    expect(counts, 'bookings per teacher for one slot (teacher double-booked if > 1)').toEqual([1, 1, 1, 1, 1]);
  });
});

describe('CRM', () => {
  it('converting the same lead twice at once creates one student account', async () => {
    const lead = await prisma.lead.create({ data: { name: 'Parent Race', childName: 'Kid Race', phone: '+70000000000' } });
    const statuses = await burst(manager, 'POST', `/api/leads/${lead.id}/convert`, {
      studentName: 'Kid Race',
      createParent: true,
      parentName: 'Parent Race',
    }, 4);

    expect(serverErrors(statuses)).toEqual([]);
    const kids = await prisma.user.count({ where: { role: 'STUDENT', name: 'Kid Race' } });
    expect(kids, 'duplicate student accounts from one lead').toBe(1);
  });

  it('two leads converted onto the same trial slot at once: one booking, both clients created', async () => {
    const teacher = await createUser('TEACHER');
    const { course } = await createCourse();
    await prisma.teacherSlot.createMany({
      data: Array.from({ length: 7 }, (_, weekday) => ({ teacherId: teacher.id, weekday, startMin: 0, endMin: 1439 })),
    });
    const leads = await Promise.all(
      Array.from({ length: 4 }, (_, i) => prisma.lead.create({ data: { name: `Slot parent ${i}`, childName: `Slot kid ${i}` } })),
    );
    const results = await Promise.all(
      leads.map((lead, i) =>
        call(manager, 'POST', `/api/leads/${lead.id}/convert`, {
          body: {
            studentName: `Slot kid ${i}`,
            createParent: false,
            courseId: course.id,
            teacherId: teacher.id,
            trial: true,
            trialDate: '2027-03-03',
            trialStartMin: 600,
          },
        }),
      ),
    );

    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(results.filter((r) => r.body.trialBooked === true)).toHaveLength(1);
    expect(await prisma.classBooking.count({ where: { teacherId: teacher.id } }), 'teacher double-booked').toBe(1);
  });

  it('an already converted lead cannot be converted again', async () => {
    const lead = await prisma.lead.create({ data: { name: 'Parent Twice', childName: 'Kid Twice' } });
    const body = { studentName: 'Kid Twice', createParent: false };
    await call(manager, 'POST', `/api/leads/${lead.id}/convert`, { body }).expect(200);
    const again = await call(manager, 'POST', `/api/leads/${lead.id}/convert`, { body });

    expect(again.status).toBe(409);
    expect(await prisma.user.count({ where: { role: 'STUDENT', name: 'Kid Twice' } })).toBe(1);
  });
});
