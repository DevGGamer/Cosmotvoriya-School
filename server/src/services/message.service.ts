import { prisma } from '../lib/prisma';
import { esc, sendTelegram, telegramEnabled } from '../lib/telegram';
import { buildChildWeek } from './routine.service';
import { fmtDay, fmtMin } from '../lib/schoolTime';
import { BRAND, BRAND_GEN } from '../config/brand';
import { NotFoundError } from '../core/AppError';
import { env } from '../config/env';
import { logger } from '../lib/logger';
import { isMailerConfigured, sendMail } from '../lib/mailer';
import type { MessageSendInput } from '../schemas/message.schema';

const htmlEscape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function listMessages(studentId: string) {
  return prisma.clientMessage.findMany({
    where: { studentId },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
}

/** Send / log a message to a client. EMAIL is dispatched via SMTP if configured; all are recorded. */
export async function sendMessage(studentId: string, input: MessageSendInput, createdById: string) {
  const student = await prisma.user.findFirst({
    where: { id: studentId, role: 'STUDENT' },
    select: {
      id: true,
      email: true,
      phone: true,
      name: true,
      childLinks: { select: { parent: { select: { id: true, email: true, phone: true } } } },
    },
  });
  if (!student) throw new NotFoundError('Клиент не найден');

  const channel = input.channel ?? 'EMAIL';
  const parent = student.childLinks[0]?.parent;
  let to = input.toAddress?.trim() || '';
  if (!to) {
    if (channel === 'EMAIL') to = student.email || parent?.email || '';
    else if (channel === 'SMS' || channel === 'CALL') to = student.phone || parent?.phone || '';
  }

  let delivered = false;
  if (channel === 'TELEGRAM') {
    // Through the school bot: to the parents' linked chats, else the student's own.
    const parentIds = student.childLinks.map((l) => l.parent.id);
    let links = await prisma.telegramLink.findMany({ where: { userId: { in: parentIds } } });
    if (!links.length) links = await prisma.telegramLink.findMany({ where: { userId: student.id } });
    const text = `${input.subject ? `<b>${esc(input.subject)}</b>\n` : ''}${esc(input.body)}`;
    for (const l of links) delivered = (await sendTelegram(l.chatId, text)) || delivered;
    if (!to) to = links.map((l) => (l.username ? `@${l.username}` : 'Telegram')).join(', ');
  }
  if (channel === 'EMAIL' && to && isMailerConfigured()) {
    delivered = await sendMail({
      to,
      subject: input.subject || BRAND,
      html: `<div style="font-family:sans-serif">${htmlEscape(input.body).replace(/\n/g, '<br>')}</div>`,
    });
  }

  await prisma.clientMessage.create({
    data: {
      studentId,
      channel,
      subject: input.subject || null,
      body: input.body,
      toAddress: to || null,
      delivered,
      createdById,
    },
  });
  return { ok: true, delivered, mailerConfigured: isMailerConfigured(), telegramEnabled: telegramEnabled() };
}

export async function deleteMessage(id: string) {
  await prisma.clientMessage.deleteMany({ where: { id } });
  return { ok: true };
}

// ── New-lead notification (best-effort; no-op without SMTP) ──
interface LeadNotice {
  name: string;
  phone: string | null;
  childName: string | null;
  courseSlug: string | null;
  source: string | null;
}

export async function notifyNewLead(lead: LeadNotice): Promise<void> {
  if (!isMailerConfigured()) return;
  let recipients: string[] = [];
  if (env.MAIL_TO) {
    recipients = [env.MAIL_TO];
  } else {
    const staff = await prisma.user.findMany({
      where: { role: { in: ['MANAGER', 'ADMIN'] }, email: { not: null } },
      select: { email: true },
    });
    recipients = staff.map((s) => s.email!).filter(Boolean);
  }
  if (recipients.length === 0) return;

  const row = (label: string, value: string | null) =>
    value ? `<p style="margin:2px 0"><b>${label}:</b> ${htmlEscape(value)}</p>` : '';
  const html =
    `<h2>Новая заявка с сайта</h2>` +
    row('Имя', lead.name) +
    row('Телефон', lead.phone) +
    row('Ребёнок', lead.childName) +
    row('Курс', lead.courseSlug) +
    row('Источник', lead.source) +
    `<p style="margin-top:12px">Откройте воронку заявок в кабинете ${BRAND_GEN}.</p>`;

  const ok = await sendMail({ to: recipients.join(','), subject: `Новая заявка: ${lead.name}`, html });
  if (ok) logger.info({ count: recipients.length }, '[mail] new-lead notification sent');
}

/**
 * Ready drafts for the client card (Этап 4 «черновики писем»): the system assembles the facts,
 * the manager reads, edits the tone and sends. Only drafts with something to say are returned.
 */
export async function messageDrafts(studentId: string) {
  const student = await prisma.user.findFirst({
    where: { id: studentId, role: 'STUDENT' },
    select: { name: true, childLinks: { select: { parent: { select: { name: true } } } } },
  });
  if (!student) throw new NotFoundError('Клиент не найден');
  const hello = `Здравствуйте${student.childLinks[0] ? `, ${student.childLinks[0].parent.name}` : ''}!`;
  const drafts: { label: string; subject: string; body: string }[] = [];

  const trial = await prisma.classBooking.findFirst({
    where: { studentId, kind: 'TRIAL', trialOutcome: 'ATTENDED' },
    orderBy: { date: 'desc' },
    include: { course: { select: { title: true, price: true } }, teacher: { select: { name: true, surname: true } } },
  });
  if (trial) {
    const teacher = `${trial.teacher.name} ${trial.teacher.surname}`.trim();
    drafts.push({
      label: 'Черновик: после пробного',
      subject: `Как прошло пробное занятие — ${trial.course.title}`,
      body: [
        hello,
        '',
        `${trial.date ? `${fmtDay(trial.date)} в ${fmtMin(trial.startMin)} ` : ''}${student.name} позанимался(-ась) с преподавателем ${teacher} на пробном уроке курса «${trial.course.title}».`,
        trial.trialFeedback ? `Что отметил преподаватель: ${trial.trialFeedback}` : 'Преподаватель доволен занятием.',
        '',
        `Предлагаем продолжить: индивидуальные занятия с тем же преподавателем${trial.course.price ? `, ${trial.course.price.toLocaleString('ru-RU')} ₽ за курс` : ''}. Подберём удобное время и пришлём доступ в личный кабинет.`,
        '',
        'Если есть вопросы — ответьте на это сообщение.',
      ].join('\n'),
    });
  }

  const w = await buildChildWeek(studentId);
  if (w.lessons.length || w.grades.length || w.achievements.length) {
    drafts.push({
      label: 'Черновик: итоги недели',
      subject: `Неделя ${student.name}: как прошла учёба`,
      body: [
        hello,
        '',
        w.lessons.length ? `За неделю ${student.name} прошёл(-ла) уроки: ${w.lessons.join(', ')}.` : `На этой неделе новых уроков не было.`,
        ...w.grades.map((g) => `Оценка за «${g.title}»: ${g.grade}/${g.max}${g.comment ? ` — ${g.comment}` : ''}.`),
        ...(w.achievements.length ? [`Новые достижения: ${w.achievements.join(', ')}.`] : []),
        ...(w.nextClasses.length ? ['', 'На следующей неделе:', ...w.nextClasses.map((c) => `• ${c}`)] : []),
      ].join('\n'),
    });
  }
  return drafts;
}
