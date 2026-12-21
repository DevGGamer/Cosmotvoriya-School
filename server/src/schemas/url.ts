import { z } from 'zod';

/**
 * A link the app renders as <a href>: only http(s). zod's .url() alone accepts
 * `javascript:…` (it just calls new URL()), which would be stored XSS when someone clicks it.
 */
export const httpUrl = (message = 'Нужна ссылка, которая начинается с http:// или https://') =>
  z
    .string()
    .trim()
    .max(2000, 'Слишком длинная ссылка')
    .url(message)
    .refine((u) => /^https?:\/\/[^\s]+$/i.test(u), message);
