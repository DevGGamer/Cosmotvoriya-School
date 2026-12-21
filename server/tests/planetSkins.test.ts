import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma, resetDb } from './helpers/db';
import { type Session, call, loginAs } from './helpers/http';

/**
 * Planet looks: free types are open to everyone, the others are bought in the coin shop or
 * awarded with an achievement; colours are free for any type. A methodologist styles a course.
 */
let student: Session;
let other: Session;
let admin: Session;
let methodist: Session;

beforeAll(async () => {
  await resetDb();
  student = await loginAs('STUDENT');
  other = await loginAs('STUDENT');
  admin = await loginAs('ADMIN');
  methodist = await loginAs('METHODOLOGIST');
});

afterAll(async () => {
  await prisma.$disconnect();
});

const newProject = (studentId: string) => prisma.project.create({ data: { studentId, title: 'Игра' } });
const style = (planetType: string) => ({ planetType, colorFrom: '#FF0000', colorTo: '#00ff00' });

describe('project planet', () => {
  it('free type with any colours is saved', async () => {
    const p = await newProject(student.user!.id);
    const res = await call(student, 'PATCH', `/api/projects/${p.id}/planet`, { body: style('ice') });
    expect(res.status).toBe(200);
    const after = await prisma.project.findUniqueOrThrow({ where: { id: p.id } });
    expect([after.planetType, after.colorFrom, after.colorTo]).toEqual(['ice', '#ff0000', '#00ff00']);
  });

  it('a locked type is refused, bad input is 422, someone else’s project is 404', async () => {
    const p = await newProject(student.user!.id);
    expect((await call(student, 'PATCH', `/api/projects/${p.id}/planet`, { body: style('lava') })).status).toBe(403);
    expect((await call(student, 'PATCH', `/api/projects/${p.id}/planet`, { body: style('star') })).status).toBe(422);
    expect(
      (await call(student, 'PATCH', `/api/projects/${p.id}/planet`, { body: { ...style('ice'), colorFrom: 'red' } })).status,
    ).toBe(422);
    expect((await call(other, 'PATCH', `/api/projects/${p.id}/planet`, { body: style('ice') })).status).toBe(404);
  });
});

describe('unlocking looks', () => {
  it('buying a look unlocks it at once; a second purchase is refused without charging', async () => {
    const item = await prisma.shopItem.create({ data: { name: 'Лава', cost: 30, planetSkin: 'lava' } });
    await prisma.user.update({ where: { id: student.user!.id }, data: { coins: 100 } });

    const before = await call(student, 'GET', '/api/projects/planet-skins');
    expect(before.body.owned).not.toContain('lava');
    expect(before.body.sources.lava.shop).toEqual({ itemId: item.id, cost: 30 });

    expect((await call(student, 'POST', `/api/shop/redeem/${item.id}`)).status).toBeLessThan(300);
    const r = await prisma.redemption.findFirstOrThrow({ where: { userId: student.user!.id, itemId: item.id } });
    expect(r.status).toBe('FULFILLED'); // nothing for the admin to hand out
    expect((await call(student, 'GET', '/api/projects/planet-skins')).body.owned).toContain('lava');

    expect((await call(student, 'POST', `/api/shop/redeem/${item.id}`)).status).toBe(409);
    const u = await prisma.user.findUniqueOrThrow({ where: { id: student.user!.id } });
    expect(u.coins).toBe(70);

    const p = await newProject(student.user!.id);
    expect((await call(student, 'PATCH', `/api/projects/${p.id}/planet`, { body: style('lava') })).status).toBe(200);
  });

  it('an achievement with a look reward unlocks it; revoking takes it back', async () => {
    const a = await prisma.achievement.create({ data: { code: 'cube-prize', name: 'Куб', planetSkin: 'cube' } });
    const sid = other.user!.id;
    expect((await call(admin, 'POST', `/api/achievements/${a.id}/grant`, { body: { userId: sid } })).status).toBeLessThan(300);
    expect((await call(other, 'GET', '/api/projects/planet-skins')).body.owned).toContain('cube');

    expect((await call(admin, 'DELETE', `/api/achievements/${a.id}/grant/${sid}`)).status).toBe(200);
    expect((await call(other, 'GET', '/api/projects/planet-skins')).body.owned).not.toContain('cube');
  });
});

describe('course planet', () => {
  it('methodologist sets any type; it reaches the public course', async () => {
    const created = await call(methodist, 'POST', '/api/courses', {
      body: { title: 'Планетарий', description: 'Курс про планеты и звёзды для детей', planetType: 'crystal' },
    });
    expect(created.status).toBeLessThan(300);
    const course = await prisma.course.findFirstOrThrow({ where: { title: 'Планетарий' } });
    expect(course.planetType).toBe('crystal');

    const upd = await call(methodist, 'PUT', `/api/courses/${course.id}`, { body: { title: 'Планетарий', planetType: '' } });
    expect(upd.status).toBe(200);
    expect((await prisma.course.findUniqueOrThrow({ where: { id: course.id } })).planetType).toBeNull();
    expect((await call(methodist, 'PUT', `/api/courses/${course.id}`, { body: { title: 'Планетарий', planetType: 'nope' } })).status).toBe(422);
  });
});

describe('system style (star + backdrop)', () => {
  it('free defaults; locked star and backdrop refused until bought in the shop', async () => {
    const skins = await call(other, 'GET', '/api/projects/planet-skins');
    expect(skins.body.system).toEqual({ star: 'star', backdrop: 'bg-space' });
    expect(skins.body.owned).toEqual(expect.arrayContaining(['star', 'bg-space']));
    expect(skins.body.owned).not.toContain('star-red');

    expect((await call(other, 'PUT', '/api/projects/system', { body: { star: 'star-red', backdrop: 'bg-space' } })).status).toBe(403);
    expect((await call(other, 'PUT', '/api/projects/system', { body: { star: 'lava', backdrop: 'bg-space' } })).status).toBe(422);

    // A shop item can carry a star style: buying unlocks it at once.
    const created = await call(admin, 'POST', '/api/shop/items', { body: { name: 'Красный гигант', cost: 10, planetSkin: 'star-red' } });
    expect(created.status).toBe(201);
    await prisma.user.update({ where: { id: other.user!.id }, data: { coins: 50 } });
    expect((await call(other, "POST", `/api/shop/redeem/${created.body.id}`)).status).toBe(200);

    const saved = await call(other, 'PUT', '/api/projects/system', { body: { star: 'star-red', backdrop: 'bg-space' } });
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({ star: 'star-red', backdrop: 'bg-space' });
    expect((await call(other, 'GET', '/api/projects/planet-skins')).body.system.star).toBe('star-red');
  });

  it('an achievement can award a backdrop', async () => {
    const ach = await call(admin, 'POST', '/api/achievements', {
      body: { name: 'Галактика', triggerType: 'MANUAL', threshold: 1, planetSkin: 'bg-galaxy' },
    });
    expect(ach.status).toBe(201);
    expect((await call(admin, 'POST', `/api/achievements/${ach.body.id}/grant`, { body: { userId: student.user!.id } })).status).toBeLessThan(300);
    const res = await call(student, 'PUT', '/api/projects/system', { body: { star: 'star', backdrop: 'bg-galaxy' } });
    expect(res.status).toBe(200);
  });
});
