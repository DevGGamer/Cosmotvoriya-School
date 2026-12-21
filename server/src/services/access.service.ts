import { prisma } from '../lib/prisma';
import { env } from '../config/env';
import { BRAND, BRAND_GEN } from '../config/brand';
import { isMailerConfigured, sendMail } from '../lib/mailer';
import { fmtDay, fmtMin } from '../lib/schoolTime';

type Cred = { login: string; password: string; name: string };

export type AccessDelivery = { sent: boolean; to: string | null; reason?: 'no_email' | 'no_smtp' | 'failed' };

const escHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/**
 * After a lead is converted, the logins and passwords go straight to the parent's email with a
 * first-login guide, instead of the manager copying them by hand. The client's message log gets
 * a record of the letter — without the passwords: they live only in the letter itself.
 */
export async function sendAccessToParent(opts: {
  email: string | null;
  greetName: string;
  studentId: string;
  student: Cred;
  parent?: Cred;
  trial?: { date: Date; startMin: number; teacherName?: string | null } | null;
  createdById?: string;
}): Promise<AccessDelivery> {
  const to = opts.email?.trim() || null;
  if (!to) return { sent: false, to: null, reason: 'no_email' };
  if (!isMailerConfigured()) return { sent: false, to, reason: 'no_smtp' };

  const site = `${env.PUBLIC_SITE_URL.replace(/\/$/, '')}/login`;
  const block = (who: string, c: Cred) =>
    `<p style="margin:12px 0"><b>${escHtml(who)} — ${escHtml(c.name)}</b><br>Логин: <code>${escHtml(c.login)}</code><br>Пароль: <code>${escHtml(c.password)}</code></p>`;
  const trial = opts.trial
    ? `<p>Пробное занятие: <b>${fmtDay(opts.trial.date)}, ${fmtMin(opts.trial.startMin)}</b> (время московское)${
        opts.trial.teacherName ? `, преподаватель — ${escHtml(opts.trial.teacherName)}` : ''
      }. Ссылка на занятие появится в кабинете ребёнка.</p>`
    : '';
  const html = `<p>Здравствуйте, ${escHtml(opts.greetName)}!</p>
<p>Мы создали личные кабинеты в онлайн-школе «${escHtml(BRAND)}». Вход: <a href="${site}">${escHtml(site)}</a></p>
${opts.parent ? block('Кабинет родителя', opts.parent) : ''}${block('Кабинет ученика', opts.student)}
${trial}
<p>Как начать:</p>
<ol>
<li>Откройте ссылку и войдите под своим логином.</li>
<li>В разделе «Профиль» смените пароль на свой.</li>
<li>Там же подключите Telegram-бота ${escHtml(BRAND_GEN)}: он напомнит о занятиях и подскажет логин, если вы его забудете.</li>
</ol>
<p>Если что-то не получается — просто ответьте на это письмо.</p>`;

  const sent = await sendMail({ to, subject: `Доступы в личный кабинет ${BRAND_GEN}`, html });
  await prisma.clientMessage.create({
    data: {
      studentId: opts.studentId,
      channel: 'EMAIL',
      subject: 'Доступы в личный кабинет',
      body: `Логины${opts.parent ? ' родителя и ученика' : ' ученика'} и инструкция первого входа. Пароли в журнале не хранятся.`,
      toAddress: to,
      delivered: sent,
      createdById: opts.createdById ?? null,
    },
  });
  return sent ? { sent: true, to } : { sent: false, to, reason: 'failed' };
}
