import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createUser, prisma, resetDb } from './helpers/db';
import { type Session, call, login, loginAs } from './helpers/http';
import { createCourse, linkParent } from './helpers/factories';
import { setTelegramTransport } from '../src/lib/telegram';
import { handleUpdate } from '../src/services/telegram.service';
import { notify } from '../src/services/notification.service';

/**
 * Telegram bot: linking from the cabinet with a one-time code, topics per role, notifications
 * mirrored only for enabled topics, login data and a fresh password for linked accounts only.
 * The Telegram API is replaced by a recorder.
 */
type Sent = { method: string; payload: Record<string, any> };
const sent: Sent[] = [];
const messagesTo = (chatId: number) =>
  sent.filter((s) => s.method === 'sendMessage' && s.payload.chat_id === String(chatId)).map((s) => s.payload.text as string);

let parent: Session;
let student: Session;
let otherStudent: Awaited<ReturnType<typeof createUser>>;
let uid = 1;

beforeAll(async () => {
  await resetDb();
  setTelegramTransport(async (method, payload = {}) => {
    sent.push({ method, payload });
    return true;
  });
  parent = await loginAs('PARENT');
  student = await loginAs('STUDENT');
  otherStudent = await createUser('STUDENT');
  await linkParent(parent.user!, student.user!);
});

afterAll(async () => {
  setTelegramTransport(null);
  await prisma.$disconnect();
});

const msg = (chatId: number, text: string) =>
  handleUpdate({ update_id: uid++, message: { chat: { id: chatId, type: 'private' }, from: { username: 'mama' }, text } });
const press = (chatId: number, data: string) =>
  handleUpdate({
    update_id: uid++,
    callback_query: { id: String(uid), data, from: {}, message: { chat: { id: chatId, type: 'private' }, message_id: 1 } },
  });

const connect = async (s: Session, topics: string[], chatId: number) => {
  const res = await call(s, 'POST', '/api/telegram/connect', { body: { topics } });
  expect(res.status).toBe(200);
  const code = new URL(res.body.url).searchParams.get('start')!;
  await msg(chatId, `/start ${code}`);
};

describe('linking', () => {
  it('first open offers the bot; connecting links the chat with the role’s topics only', async () => {
    const before = await call(parent, 'GET', '/api/telegram');
    expect(before.body).toMatchObject({ enabled: true, connected: false, shouldPrompt: true });

    await connect(parent, ['report', 'homework', 'bogus'], 1001);
    expect(messagesTo(1001).at(-1)).toContain('Готово');

    const after = await call(parent, 'GET', '/api/telegram');
    expect(after.body).toMatchObject({ connected: true, shouldPrompt: false, username: 'mama' });
    expect(after.body.topics.sort()).toEqual(['homework', 'report']);

    // Students have no parent-only topics.
    await connect(student, ['report', 'reminders'], 2002);
    expect((await prisma.telegramLink.findUniqueOrThrow({ where: { userId: student.user!.id } })).topics).toEqual(['reminders']);
  });

  it('a used or unknown code does not link; an unknown chat gets instructions', async () => {
    await msg(3003, '/start nope');
    expect(messagesTo(3003).at(-1)).toContain('устарела');
    await msg(3003, '🔑 Данные для входа');
    expect(messagesTo(3003).at(-1)).toContain('Профиль → Telegram');
    expect(await prisma.telegramLink.count({ where: { chatId: '3003' } })).toBe(0);
  });

  it('«Позже» stops the offer', async () => {
    const s = await loginAs('PARENT');
    expect((await call(s, 'POST', '/api/telegram/prompted')).status).toBe(200);
    expect((await call(s, 'GET', '/api/telegram')).body.shouldPrompt).toBe(false);
  });
});

describe('notifications', () => {
  it('mirrors only enabled topics', async () => {
    const n = sent.length;
    await notify(parent.user!.id, { type: 'homework_graded', title: 'ДЗ проверено', body: '90/100' });
    await notify(parent.user!.id, { type: 'achievement', title: 'Достижение' }); // topic off
    await notify(parent.user!.id, { type: 'lead_new', title: 'staff only' }); // no topic
    await vi.waitFor(() => expect(sent.length).toBeGreaterThan(n));
    await new Promise((r) => setTimeout(r, 100));
    const texts = sent.slice(n).map((s) => s.payload.text);
    expect(texts).toEqual(['<b>ДЗ проверено</b>\n90/100']);
  });

  it('topics can be changed from the cabinet and from the bot', async () => {
    expect((await call(parent, 'PUT', '/api/telegram/topics', { body: { topics: ['payments'] } })).status).toBe(200);
    await press(1001, 't:achievements');
    const link = await prisma.telegramLink.findUniqueOrThrow({ where: { userId: parent.user!.id } });
    expect(link.topics.sort()).toEqual(['achievements', 'payments']);
  });
});

describe('login data and passwords', () => {
  it('shows the parent’s and the child’s logins and resets the child’s password', async () => {
    await msg(1001, '🔑 Данные для входа');
    const text = messagesTo(1001).at(-1)!;
    expect(text).toContain(parent.user!.login);
    expect(text).toContain(student.user!.login);

    const before = await prisma.user.findUniqueOrThrow({ where: { id: student.user!.id } });
    await press(1001, `pw:${student.user!.id}`);
    await press(1001, `pwok:${student.user!.id}`);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: student.user!.id } });
    expect(after.tokenVersion).toBe(before.tokenVersion + 1);
    const pwMsg = messagesTo(1001).at(-1)!;
    const password = /<code>([^<]+)<\/code><\/tg-spoiler>/.exec(pwMsg)![1];
    expect((await login(after, password)).user?.id).toBe(student.user!.id);
  });

  it('cannot reset someone not linked to the chat', async () => {
    const before = await prisma.user.findUniqueOrThrow({ where: { id: otherStudent.id } });
    await press(1001, `pwok:${otherStudent.id}`);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: otherStudent.id } });
    expect(after.tokenVersion).toBe(before.tokenVersion);
  });
});

describe('manager → client via Telegram', () => {
  it('a TELEGRAM message from the client card reaches the parent’s chat', async () => {
    const manager = await loginAs('MANAGER');
    const res = await call(manager, 'POST', `/api/clients/${student.user!.id}/messages`, {
      body: { channel: 'TELEGRAM', subject: 'Перенос', body: 'Занятие в среду переносится на 12:00' },
    });
    expect(res.status).toBe(201);
    expect(res.body.delivered).toBe(true);
    expect(messagesTo(1001).at(-1)).toBe('<b>Перенос</b>\nЗанятие в среду переносится на 12:00');
  });
});

describe('disconnect', () => {
  it('from the cabinet removes the link', async () => {
    // (the student's own session died with the password reset above — that is the point of it)
    expect((await call(student, 'DELETE', '/api/telegram')).status).toBe(401);
    expect((await call(parent, 'DELETE', '/api/telegram')).status).toBe(200);
    expect(await prisma.telegramLink.count({ where: { userId: parent.user!.id } })).toBe(0);
    expect(messagesTo(1001).at(-1)).toContain('Бот отключён');
  });

  it('staff are not offered the bot', async () => {
    const m = await loginAs('MANAGER');
    expect((await call(m, 'GET', '/api/telegram')).status).toBe(403);
  });
});

describe('teacher', () => {
  it('links with teacher topics, sees own classes and hears about new bookings', async () => {
    const teacher = await loginAs('TEACHER');
    const status = await call(teacher, 'GET', '/api/telegram');
    expect(status.body.available.map((t: { key: string }) => t.key)).toEqual(['reminders', 'schedule', 'submissions']);

    await connect(teacher, ['schedule', 'submissions', 'report'], 4004);
    expect((await prisma.telegramLink.findUniqueOrThrow({ where: { userId: teacher.user!.id } })).topics.sort()).toEqual([
      'schedule',
      'submissions',
    ]);

    // A manager books a regular class: the teacher hears about it in the chat.
    const { course } = await createCourse({ status: 'PUBLISHED' });
    await prisma.teacherSlot.create({ data: { teacherId: teacher.user!.id, weekday: 1, startMin: 9 * 60, endMin: 18 * 60 } });
    const manager = await loginAs('MANAGER');
    const booked = await call(manager, 'POST', '/api/schedule/bookings', {
      body: {
        teacherId: teacher.user!.id,
        studentId: otherStudent.id,
        courseId: course.id,
        kind: 'REGULAR',
        slots: [{ weekday: 1, startMin: 15 * 60 }],
        durationMin: 60,
      },
    });
    expect(booked.status).toBe(201);
    await vi.waitFor(() => expect(messagesTo(4004).some((t) => t.includes('Новый ученик в расписании'))).toBe(true));
    expect(messagesTo(4004).find((t) => t.includes('Новый ученик'))).toContain('по вторникам в 15:00');

    // «Ближайшие занятия» lists the teacher's own classes with the student.
    await msg(4004, '📅 Ближайшие занятия');
    expect(messagesTo(4004).at(-1)).toContain('Ваши ближайшие занятия');
    expect(messagesTo(4004).at(-1)).toContain(otherStudent.name);
  });
});
