import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env';
import { logger } from './logger';

let transporter: Transporter | null = null;

/** SMTP is opt-in: configured only when SMTP_HOST is set. */
export function isMailerConfigured(): boolean {
  return !!env.SMTP_HOST;
}

function getTransport(): Transporter | null {
  if (!isMailerConfigured()) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
    });
  }
  return transporter;
}

export interface MailInput {
  to: string;
  subject: string;
  html?: string;
  text?: string;
}

/**
 * Send an email when SMTP is configured. Returns true if dispatched, false if
 * skipped (no SMTP) or failed. Never throws — callers treat mail as best-effort.
 */
export async function sendMail(input: MailInput): Promise<boolean> {
  const t = getTransport();
  if (!t) {
    logger.info({ to: input.to, subject: input.subject }, '[mail] SMTP not configured — skipping');
    return false;
  }
  try {
    await t.sendMail({
      from: env.MAIL_FROM,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text ?? input.html?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
    });
    return true;
  } catch (err) {
    logger.error({ err, to: input.to }, '[mail] send failed');
    return false;
  }
}
