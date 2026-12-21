import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Pretend SMTP is configured and capture the letters instead of sending them.
const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; html?: string }[] }));
vi.mock('../src/lib/mailer', () => ({
  isMailerConfigured: () => true,
  sendMail: async (m: { to: string; subject: string; html?: string }) => {
    mail.sent.push(m);
    return true;
  },
}));

import { createUser, prisma, resetDb } from './helpers/db';
import { type Session, anonymous, call, loginAs } from './helpers/http';
import { TASK_FIRST_CALL, firstCallDue } from '../src/services/lead.service';
import { runFirstCallWatch } from '../src/services/routine.service';
import { schoolInstant, schoolNow } from '../src/lib/schoolTime';

/**
 * «Лиды и доступы»: every new lead gets a «call within 15 minutes» task that closes itself when
 * the lead moves on and escalates when it is late; converting a lead emails the logins to the parent.
 */
let manager: Session;

beforeAll(async () => {
  await resetDb();
  manager = await loginAs('MANAGER');
});

beforeEach(() => {
  mail.sent.length = 0;
});

afterAll(async () => {
  await prisma.$disconnect();
});

const at = (iso: string, minutes: number) => schoolInstant(new Date(`${iso}T00:00:00Z`), minutes);

describe('first-call task', () => {
  it('is due in 15 minutes during the day and at 09:15 at night', () => {
    const noon = at('2026-12-21', 12 * 60);
    expect(firstCallDue(noon).getTime() - noon.getTime()).toBe(15 * 60_000);

    const early = firstCallDue(at('2026-12-21', 3 * 60));
    expect(schoolNow(early)).toMatchObject({ minutes: 9 * 60 + 15 });
    expect(schoolNow(early).day.toISOString().slice(0, 10)).toBe('2026-12-21');

    const late = firstCallDue(at('2026-12-21', 22 * 60));
    expect(schoolNow(late)).toMatchObject({ minutes: 9 * 60 + 15 });
    expect(schoolNow(late).day.toISOString().slice(0, 10)).toBe('2026-12-22');
  });

  it('a lead from the site form comes with the task; moving it out of «Новые» closes the task', async () => {
    const res = await call(await anonymous(), 'POST', '/api/public/leads', {
      body: { name: 'Ольга', phone: '+7 900 111-22-33', consent: true },
    });
    expect(res.status).toBe(201);
    const lead = await prisma.lead.findFirstOrThrow({ where: { name: 'Ольга' }, include: { tasks: true } });
    expect(lead.tasks).toHaveLength(1);
    expect(lead.tasks[0]).toMatchObject({ title: TASK_FIRST_CALL, done: false });
    expect(lead.tasks[0].dueAt).not.toBeNull();

    const moved = await call(manager, 'PATCH', `/api/leads/${lead.id}`, { body: { status: 'CONTACTED' } });
    expect(moved.status).toBe(200);
    const task = await prisma.leadTask.findFirstOrThrow({ where: { leadId: lead.id } });
    expect(task.done).toBe(true);
  });

  it('a late call is escalated once to the owner and the admins; a lead already handled is not', async () => {
    const admin = await createUser('ADMIN');
    const past = new Date(Date.now() - 60 * 60_000);
    const late = await prisma.lead.create({
      data: { name: 'Поздний', ownerId: manager.user!.id, createdAt: past, tasks: { create: { title: TASK_FIRST_CALL, dueAt: past } } },
    });
    await prisma.lead.create({
      data: { name: 'Уже звонили', status: 'CONTACTED', tasks: { create: { title: TASK_FIRST_CALL, dueAt: past } } },
    });

    expect(await runFirstCallWatch()).toEqual({ sent: 1 });
    const notes = await prisma.notification.findMany({ where: { type: 'lead_overdue' } });
    expect(notes.map((n) => n.userId).sort()).toEqual([manager.user!.id, admin.id].sort());
    expect(notes[0].body).toContain('Поздний');

    expect(await runFirstCallWatch()).toEqual({ sent: 0 }); // no repeats
    await prisma.lead.delete({ where: { id: late.id } });
  });
});

describe('logins go to the parent', () => {
  it('converting a lead with an email sends the logins and a first-login guide', async () => {
    const lead = await prisma.lead.create({ data: { name: 'Ирина Петрова', email: 'irina@example.test', tasks: { create: { title: TASK_FIRST_CALL } } } });
    const res = await call(manager, 'POST', `/api/leads/${lead.id}/convert`, {
      body: { studentName: 'Петя', studentSurname: 'Петров', createParent: true, parentName: 'Ирина', parentSurname: 'Петрова' },
    });
    expect(res.status).toBeLessThan(300);
    expect(res.body.access).toEqual({ sent: true, to: 'irina@example.test' });

    expect(mail.sent).toHaveLength(1);
    const letter = mail.sent[0];
    expect(letter.to).toBe('irina@example.test');
    expect(letter.html).toContain(res.body.student.login);
    expect(letter.html).toContain(res.body.student.password);
    expect(letter.html).toContain(res.body.parent.login);
    expect(letter.html).toContain(res.body.parent.password);

    // The client's log records the letter, never the passwords.
    const log = await prisma.clientMessage.findFirstOrThrow({ where: { toAddress: 'irina@example.test' } });
    expect(log.delivered).toBe(true);
    expect(log.body).not.toContain(res.body.student.password);
    expect(log.body).not.toContain(res.body.parent.password);

    // Conversion closes the first-call task too.
    expect((await prisma.leadTask.findFirstOrThrow({ where: { leadId: lead.id } })).done).toBe(true);
  });

  it('no email on the lead — nothing is sent and the manager is told why', async () => {
    const lead = await prisma.lead.create({ data: { name: 'Без почты' } });
    const res = await call(manager, 'POST', `/api/leads/${lead.id}/convert`, { body: { studentName: 'Коля', createParent: false } });
    expect(res.status).toBeLessThan(300);
    expect(res.body.access).toEqual({ sent: false, to: null, reason: 'no_email' });
    expect(mail.sent).toHaveLength(0);
  });

  it('the manager can choose not to send', async () => {
    const lead = await prisma.lead.create({ data: { name: 'Не слать', email: 'no@example.test' } });
    const res = await call(manager, 'POST', `/api/leads/${lead.id}/convert`, {
      body: { studentName: 'Даша', createParent: false, sendAccess: false },
    });
    expect(res.status).toBeLessThan(300);
    expect(res.body.access).toBeUndefined();
    expect(mail.sent).toHaveLength(0);
  });
});
