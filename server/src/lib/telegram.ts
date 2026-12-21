import { env } from '../config/env';
import { logger } from './logger';

/**
 * Minimal Telegram Bot API client on plain fetch (no SDK). The bot is optional: without
 * TELEGRAM_BOT_TOKEN + TELEGRAM_BOT_USERNAME every call is a no-op and the cabinet hides it.
 */
let testMode = false;
export const telegramEnabled = () => testMode || (!!env.TELEGRAM_BOT_TOKEN && !!env.TELEGRAM_BOT_USERNAME);
export const botUsername = () => (testMode ? 'test_bot' : env.TELEGRAM_BOT_USERNAME?.replace(/^@/, '') ?? null);

export type TelegramCall = (method: string, payload?: Record<string, unknown>, timeoutMs?: number) => Promise<any>;

const realCall: TelegramCall = async (method, payload = {}, timeoutMs = 15_000) => {
  const res = await fetch(`${env.TELEGRAM_API_BASE}/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: unknown; description?: string };
  if (!data.ok) throw new Error(`telegram ${method}: ${data.description ?? res.status}`);
  return data.result;
};

let call: TelegramCall = realCall;
/** Tests swap the transport to record what the bot would send. */
export const setTelegramTransport = (t: TelegramCall | null) => {
  call = t ?? realCall;
  testMode = !!t;
};
export const tgCall: TelegramCall = (method, payload, timeoutMs) => call(method, payload, timeoutMs);

/** Escape text for parse_mode HTML. */
export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Telegram refuses URL buttons that point at localhost — only offer links on a real domain. */
export const publicLink = (path: string | null | undefined) => {
  if (!path) return null;
  const base = env.PUBLIC_SITE_URL.replace(/\/$/, '');
  if (!/^https?:\/\//.test(base) || /\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(base)) return null;
  return path.startsWith('http') ? path : `${base}${path.startsWith('/') ? '' : '/'}${path}`;
};

/** Send a message; best-effort, never throws. Returns whether Telegram accepted it. */
export async function sendTelegram(chatId: string, text: string, extra: Record<string, unknown> = {}) {
  if (!telegramEnabled()) return false;
  try {
    await tgCall('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra });
    return true;
  } catch (err) {
    logger.warn({ err: (err as Error).message, chatId }, 'telegram send failed');
    return false;
  }
}
