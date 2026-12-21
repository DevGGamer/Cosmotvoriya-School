import { randomBytes } from 'node:crypto';
import type { Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { logger } from '../lib/logger';
import { BRAND } from '../config/brand';
import { BadRequestError, ForbiddenError } from '../core/AppError';
import { TELEGRAM_TOPICS, TOPICS_BY_ROLE, TOPIC_OF_TYPE, telegramRoles, type TelegramTopic } from '../config/telegram';
import { botUsername, esc, publicLink, sendTelegram, telegramEnabled, tgCall } from '../lib/telegram';
import { fmtDay, fmtMin, nextStart, schoolNow } from '../lib/schoolTime';
import { resetPassword } from './user.service';

/**
 * Telegram bot of the school. A parent or a student links a chat from the cabinet (one-time
 * code → t.me/<bot>?start=<code>) and picks topics; the bot then mirrors those in-app
 * notifications and answers a few buttons: upcoming classes, login data (+ a fresh password),
 * notification settings. One chat may hold several accounts (a parent and their child).
 */

const CODE_TTL_MS = 15 * 60_000;
const ROLE_LABEL: Partial<Record<Role, string>> = { PARENT: 'родитель', STUDENT: 'ученик', TEACHER: 'преподаватель' };

const allowedTopics = (role: Role) => TOPICS_BY_ROLE[role] ?? [];
const cleanTopics = (role: Role, topics: string[]) =>
  [...new Set(topics)].filter((t): t is TelegramTopic => (allowedTopics(role) as string[]).includes(t));

// ── Cabinet side ──

export async function getTelegramStatus(userId: string, role: Role) {
  const [link, user] = await Promise.all([
    prisma.telegramLink.findUnique({ where: { userId } }),
    prisma.user.findUnique({ where: { id: userId }, select: { telegramPromptedAt: true } }),
  ]);
  return {
    enabled: telegramEnabled() && telegramRoles(role),
    botUsername: botUsername(),
    connected: !!link,
    username: link?.username ?? null,
    topics: link?.topics ?? [],
    available: allowedTopics(role).map((key) => ({ key, label: TELEGRAM_TOPICS[key] })),
    // Offer the bot on first open only once (connected or «Позже»).
    shouldPrompt: telegramEnabled() && telegramRoles(role) && !link && !user?.telegramPromptedAt,
  };
}

export async function createConnectLink(userId: string, role: Role, topics: string[]) {
  if (!telegramEnabled()) throw new BadRequestError('Telegram-бот школы пока не подключён');
  if (!telegramRoles(role)) throw new ForbiddenError('Бот доступен ученикам, родителям и преподавателям');
  const code = randomBytes(18).toString('base64url'); // ≤ 64 chars, [A-Za-z0-9_-] as Telegram requires
  await prisma.$transaction([
    prisma.telegramConnectCode.deleteMany({ where: { userId } }),
    prisma.telegramConnectCode.create({
      data: { code, userId, topics: cleanTopics(role, topics), expiresAt: new Date(Date.now() + CODE_TTL_MS) },
    }),
    prisma.user.update({ where: { id: userId }, data: { telegramPromptedAt: new Date() } }),
  ]);
  return { url: `https://t.me/${botUsername()}?start=${code}`, expiresInMin: CODE_TTL_MS / 60_000 };
}

export async function setTelegramTopics(userId: string, role: Role, topics: string[]) {
  const res = await prisma.telegramLink.updateMany({ where: { userId }, data: { topics: cleanTopics(role, topics) } });
  if (res.count === 0) throw new BadRequestError('Telegram не подключён');
  return { ok: true };
}

export async function disconnectTelegram(userId: string) {
  const link = await prisma.telegramLink.findUnique({ where: { userId } });
  if (!link) return { ok: true };
  await prisma.telegramLink.delete({ where: { userId } });
  await sendTelegram(link.chatId, 'Бот отключён от аккаунта в личном кабинете. Подключить снова: Профиль → Telegram.');
  return { ok: true };
}

export async function markTelegramPrompted(userId: string) {
  await prisma.user.update({ where: { id: userId }, data: { telegramPromptedAt: new Date() } });
  return { ok: true };
}

/** Mirror an in-app notification to Telegram when the user enabled its topic. Never throws. */
export async function deliverToTelegram(userId: string, n: { type: string; title: string; body?: string | null; link?: string | null }) {
  const topic = TOPIC_OF_TYPE[n.type];
  if (!topic || !telegramEnabled()) return;
  try {
    const link = await prisma.telegramLink.findUnique({ where: { userId } });
    if (!link || !link.topics.includes(topic)) return;
    const url = publicLink(n.link);
    await sendTelegram(link.chatId, `<b>${esc(n.title)}</b>${n.body ? `\n${esc(n.body)}` : ''}`, {
      ...(url ? { reply_markup: { inline_keyboard: [[{ text: 'Открыть в кабинете', url }]] } } : {}),
    });
  } catch (err) {
    logger.warn({ err }, 'deliverToTelegram failed');
  }
}

// ── Bot side ──

const BTN = {
  schedule: '📅 Ближайшие занятия',
  login: '🔑 Данные для входа',
  settings: '🔔 Уведомления',
  site: '🌐 Личный кабинет',
} as const;

const MAIN_KEYBOARD = {
  keyboard: [[{ text: BTN.schedule }, { text: BTN.login }], [{ text: BTN.settings }, { text: BTN.site }]],
  resize_keyboard: true,
  is_persistent: true,
};

interface TgUpdate {
  update_id: number;
  message?: { chat: { id: number; type: string }; from?: { username?: string }; text?: string };
  callback_query?: {
    id: string;
    data?: string;
    from: { username?: string };
    message?: { chat: { id: number; type: string }; message_id: number };
  };
}

/** Accounts linked to a chat, with the children of linked parents (for logins and schedule). */
async function chatAccounts(chatId: string) {
  const links = await prisma.telegramLink.findMany({
    where: { chatId },
    include: { user: { select: { id: true, name: true, surname: true, login: true, role: true } } },
    orderBy: { createdAt: 'asc' },
  });
  const parentIds = links.filter((l) => l.user.role === 'PARENT').map((l) => l.userId);
  const children = parentIds.length
    ? (
        await prisma.parentStudent.findMany({
          where: { parentId: { in: parentIds } },
          include: { student: { select: { id: true, name: true, surname: true, login: true, role: true } } },
        })
      ).map((c) => c.student)
    : [];
  const people = new Map<string, { id: string; name: string; surname: string; login: string; role: Role }>();
  for (const l of links) people.set(l.userId, l.user);
  for (const c of children) if (!people.has(c.id)) people.set(c.id, c);
  return { links, people: [...people.values()] };
}

const fullName = (p: { name: string; surname: string }) => `${p.name} ${p.surname}`.trim();

async function reply(chatId: string, text: string, extra: Record<string, unknown> = {}) {
  await sendTelegram(chatId, text, extra);
}

async function sendNotLinked(chatId: string) {
  const site = publicLink('/login');
  await reply(
    chatId,
    `Здравствуйте! Это бот школы «${esc(BRAND)}».\n\nЧтобы бот узнал вас, подключите его из личного кабинета: <b>Профиль → Telegram → Подключить</b>.`,
    site ? { reply_markup: { inline_keyboard: [[{ text: 'Открыть личный кабинет', url: site }]] } } : {},
  );
}

async function onStart(chatId: string, code: string | undefined, username: string | undefined) {
  if (code) {
    const row = await prisma.telegramConnectCode.findUnique({
      where: { code },
      include: { user: { select: { id: true, name: true, surname: true, role: true } } },
    });
    if (!row || row.expiresAt < new Date() || !telegramRoles(row.user.role)) {
      await reply(chatId, 'Ссылка устарела. Откройте кабинет и нажмите «Подключить» ещё раз — ссылка живёт 15 минут.');
      return;
    }
    const topics = cleanTopics(row.user.role, row.topics);
    await prisma.$transaction([
      prisma.telegramLink.upsert({
        where: { userId: row.userId },
        create: { userId: row.userId, chatId, username: username ?? null, topics },
        update: { chatId, username: username ?? null, topics },
      }),
      prisma.telegramConnectCode.deleteMany({ where: { userId: row.userId } }),
    ]);
    const list = topics.length ? topics.map((t) => `• ${TELEGRAM_TOPICS[t]}`).join('\n') : '• пока ничего — включите в «🔔 Уведомления»';
    await reply(
      chatId,
      `Готово! Бот подключён к аккаунту <b>${esc(fullName(row.user))}</b> (${ROLE_LABEL[row.user.role] ?? ''}).\n\nБуду присылать:\n${list}\n\nКнопки внизу — расписание, данные для входа и настройки.`,
      { reply_markup: MAIN_KEYBOARD },
    );
    return;
  }
  const { links } = await chatAccounts(chatId);
  if (!links.length) return sendNotLinked(chatId);
  await reply(chatId, 'Меню бота — кнопки внизу.', { reply_markup: MAIN_KEYBOARD });
}

/** Teacher's next classes (two weeks), with the student's name. */
async function teacherSchedule(teacherIds: string[]) {
  const bookings = await prisma.classBooking.findMany({
    where: { teacherId: { in: teacherIds } },
    include: { course: { select: { title: true } }, student: { select: { name: true, surname: true } } },
  });
  const now = schoolNow();
  const horizon = now.day.getTime() + 14 * 86_400_000;
  return bookings
    .map((b) => ({ b, at: nextStart(b, now) }))
    .filter((x): x is { b: (typeof bookings)[number]; at: Date } => !!x.at && x.at.getTime() <= horizon)
    .sort((x, y) => x.at.getTime() - y.at.getTime() || x.b.startMin - y.b.startMin)
    .slice(0, 10)
    .map(
      ({ b, at }) =>
        `• <b>${fmtDay(at)}, ${fmtMin(b.startMin)}</b> — ${esc(fullName(b.student))} · ${esc(b.course?.title ?? 'Занятие')}${b.kind === 'TRIAL' ? ' (пробное)' : ''}`,
    );
}

async function onSchedule(chatId: string) {
  const { people } = await chatAccounts(chatId);
  const teachers = people.filter((p) => p.role === 'TEACHER');
  if (teachers.length) {
    const lines = await teacherSchedule(teachers.map((t) => t.id));
    await reply(
      chatId,
      lines.length
        ? `📅 Ваши ближайшие занятия (время московское):\n\n${lines.join('\n')}`
        : 'У вас нет занятий в ближайшие две недели.',
    );
  }
  const students = people.filter((p) => p.role === 'STUDENT');
  if (!students.length) return teachers.length ? undefined : reply(chatId, 'Нет учеников, привязанных к этому чату.');
  const bookings = await prisma.classBooking.findMany({
    where: { studentId: { in: students.map((s) => s.id) } },
    include: {
      course: { select: { title: true } },
      teacher: { select: { meetingUrl: true } },
    },
  });
  const now = schoolNow();
  const horizon = now.day.getTime() + 14 * 86_400_000;
  const upcoming = bookings
    .map((b) => ({ b, at: nextStart(b, now) }))
    .filter((x): x is { b: (typeof bookings)[number]; at: Date } => !!x.at && x.at.getTime() <= horizon)
    .sort((x, y) => x.at.getTime() - y.at.getTime() || x.b.startMin - y.b.startMin)
    .slice(0, 6);
  if (!upcoming.length) return reply(chatId, 'В ближайшие две недели занятий нет.');
  const many = students.length > 1;
  const lines = upcoming.map(({ b, at }) => {
    const who = many ? ` · ${esc(students.find((s) => s.id === b.studentId)!.name)}` : '';
    const room = b.teacher?.meetingUrl ? `\n   <a href="${esc(b.teacher.meetingUrl)}">Ссылка на занятие</a>` : '';
    return `• <b>${fmtDay(at)}, ${fmtMin(b.startMin)}</b> — ${esc(b.course?.title ?? 'Занятие')}${b.kind === 'TRIAL' ? ' (пробное)' : ''}${who}${room}`;
  });
  await reply(chatId, `📅 Ближайшие занятия (время московское):\n\n${lines.join('\n')}`);
}

/** Accounts whose password the bot may reset: students and parents only. */
const botResettable = (p: { role: Role }) => p.role === 'STUDENT' || p.role === 'PARENT';

async function onLogin(chatId: string) {
  const { people } = await chatAccounts(chatId);
  if (!people.length) return sendNotLinked(chatId);
  const site = publicLink('/login');
  const blocks = people.map((p) => `👤 <b>${esc(fullName(p))}</b> (${ROLE_LABEL[p.role] ?? ''})\nЛогин: <code>${esc(p.login)}</code>`);
  await reply(
    chatId,
    `🔑 Данные для входа${site ? `\nСайт: ${esc(site)}` : ''}\n\n${blocks.join('\n\n')}\n\nПароль хранится в зашифрованном виде — его не видит никто, даже школа.${people.some(botResettable) ? ' Забыли пароль? Бот пришлёт новый.' : ''}`,
    { reply_markup: { inline_keyboard: people.filter(botResettable).map((p) => [{ text: `Новый пароль — ${p.name}`, callback_data: `pw:${p.id}` }]) } },
  );
}

async function topicsKeyboard(chatId: string) {
  const { links } = await chatAccounts(chatId);
  const available = [...new Set(links.flatMap((l) => allowedTopics(l.user.role)))];
  const on = (t: TelegramTopic) => links.some((l) => l.topics.includes(t));
  return {
    inline_keyboard: [
      ...available.map((t) => [{ text: `${on(t) ? '✅' : '▫️'} ${TELEGRAM_TOPICS[t]}`, callback_data: `t:${t}` }]),
      [{ text: 'Отключить бота', callback_data: 'unlink' }],
    ],
  };
}

async function onSettings(chatId: string) {
  const { links } = await chatAccounts(chatId);
  if (!links.length) return sendNotLinked(chatId);
  await reply(chatId, '🔔 Что присылать? Нажмите, чтобы включить или выключить.', { reply_markup: await topicsKeyboard(chatId) });
}

// Password resets per chat: at most 3 an hour (a stolen phone should not churn passwords).
const resets = new Map<string, number[]>();
const resetAllowed = (chatId: string) => {
  const now = Date.now();
  const recent = (resets.get(chatId) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= 3) return false;
  resets.set(chatId, [...recent, now]);
  return true;
};

async function onCallback(cb: NonNullable<TgUpdate['callback_query']>) {
  const chatId = cb.message ? String(cb.message.chat.id) : null;
  const answer = (text?: string) => tgCall('answerCallbackQuery', { callback_query_id: cb.id, ...(text ? { text } : {}) }).catch(() => {});
  if (!chatId || cb.message?.chat.type !== 'private') return answer();
  const data = cb.data ?? '';
  const { links, people } = await chatAccounts(chatId);
  if (!links.length) {
    await answer();
    return sendNotLinked(chatId);
  }

  if (data.startsWith('t:')) {
    const topic = data.slice(2) as TelegramTopic;
    const eligible = links.filter((l) => (allowedTopics(l.user.role) as string[]).includes(topic));
    const turnOn = !eligible.some((l) => l.topics.includes(topic));
    for (const l of eligible) {
      const topics = turnOn ? [...new Set([...l.topics, topic])] : l.topics.filter((t) => t !== topic);
      await prisma.telegramLink.update({ where: { id: l.id }, data: { topics } });
    }
    await tgCall('editMessageReplyMarkup', {
      chat_id: chatId,
      message_id: cb.message!.message_id,
      reply_markup: await topicsKeyboard(chatId),
    }).catch(() => {});
    return answer(turnOn ? 'Включено' : 'Выключено');
  }

  if (data === 'unlink') {
    await answer();
    return reply(chatId, 'Отключить бота? Уведомления перестанут приходить.', {
      reply_markup: { inline_keyboard: [[{ text: 'Да, отключить', callback_data: 'unlinkok' }, { text: 'Отмена', callback_data: 'cancel' }]] },
    });
  }
  if (data === 'unlinkok') {
    await prisma.telegramLink.deleteMany({ where: { chatId } });
    await answer('Бот отключён');
    return reply(chatId, 'Бот отключён. Подключить снова можно в личном кабинете: Профиль → Telegram.', {
      reply_markup: { remove_keyboard: true },
    });
  }
  if (data === 'cancel') return answer('Отменено');

  // Staff passwords are never issued through the bot (a teacher's account opens other people's data).
  const target = data.startsWith('pw:') || data.startsWith('pwok:') ? people.filter(botResettable).find((p) => p.id === data.split(':')[1]) : null;
  if (!target) return answer();

  if (data.startsWith('pw:')) {
    await answer();
    return reply(
      chatId,
      `Сбросить пароль для <b>${esc(fullName(target))}</b>?\nСтарый пароль перестанет работать, на всех устройствах нужно будет войти заново.`,
      { reply_markup: { inline_keyboard: [[{ text: 'Да, прислать новый', callback_data: `pwok:${target.id}` }, { text: 'Отмена', callback_data: 'cancel' }]] } },
    );
  }
  // pwok
  if (!resetAllowed(chatId)) return answer('Слишком часто. Попробуйте через час.');
  const { newPassword } = await resetPassword(target.id, { keepTelegram: true });
  await answer('Готово');
  logger.info({ userId: target.id, chatId }, 'password reset via telegram');
  await reply(
    chatId,
    `Новые данные для входа — <b>${esc(fullName(target))}</b>\nЛогин: <code>${esc(target.login)}</code>\nПароль: <tg-spoiler><code>${esc(newPassword)}</code></tg-spoiler>\n\nСохраните пароль и удалите это сообщение. Сменить пароль на свой можно в кабинете: Профиль.`,
  );
}

/** One Telegram update (message or button press). Exported for tests. */
export async function handleUpdate(u: TgUpdate) {
  if (u.callback_query) return onCallback(u.callback_query);
  const m = u.message;
  if (!m?.text || m.chat.type !== 'private') return;
  const chatId = String(m.chat.id);
  const text = m.text.trim();
  if (text.startsWith('/start')) return onStart(chatId, text.split(/\s+/)[1], m.from?.username);
  if (text === BTN.schedule || text === '/schedule') return onSchedule(chatId);
  if (text === BTN.login || text === '/login') return onLogin(chatId);
  if (text === BTN.settings || text === '/settings') return onSettings(chatId);
  const { links } = await chatAccounts(chatId);
  if (!links.length) return sendNotLinked(chatId);
  const site = publicLink('/dashboard');
  if (text === BTN.site) {
    return reply(chatId, site ? 'Личный кабинет:' : 'Личный кабинет откроется на сайте школы.', site ? { reply_markup: { inline_keyboard: [[{ text: 'Открыть', url: site }]] } } : {});
  }
  return reply(chatId, 'Выберите действие кнопкой внизу. Вопрос по учёбе или оплате — напишите менеджеру школы.', {
    reply_markup: MAIN_KEYBOARD,
  });
}

// ── Long polling (the bot lives in the backend process; one instance only) ──
let running = false;

export function startTelegramBot() {
  if (!telegramEnabled() || running) return;
  running = true;
  void (async () => {
    await tgCall('deleteWebhook', { drop_pending_updates: false }).catch(() => {});
    await tgCall('setMyCommands', {
      commands: [
        { command: 'start', description: 'Меню' },
        { command: 'schedule', description: 'Ближайшие занятия' },
        { command: 'login', description: 'Данные для входа' },
        { command: 'settings', description: 'Уведомления' },
      ],
    }).catch((err) => logger.warn({ err: (err as Error).message }, 'telegram setMyCommands failed'));
    logger.info(`🤖 Telegram bot @${botUsername()} polling`);
    let offset = 0;
    while (running) {
      try {
        const updates = (await tgCall('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query'] }, 65_000)) as TgUpdate[];
        for (const u of updates) {
          offset = u.update_id + 1;
          await handleUpdate(u).catch((err) => logger.error({ err }, 'telegram update failed'));
        }
      } catch (err) {
        logger.warn({ err: (err as Error).message }, 'telegram polling error — retry in 5s');
        await new Promise((r) => setTimeout(r, 5_000));
      }
    }
  })();
}

export function stopTelegramBot() {
  running = false;
}
