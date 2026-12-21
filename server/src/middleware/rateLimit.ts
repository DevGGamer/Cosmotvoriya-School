import rateLimit from 'express-rate-limit';

const json = (message: string) => ({ error: { message, code: 'RATE_LIMITED' } });

/** Global API limiter — generous, guards against abuse. */
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: json('Слишком много запросов, попробуйте позже.'),
});

/** Strict limiter for authentication — slows brute-force. */
export const authLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: json('Слишком много попыток входа. Попробуйте позже.'),
});

/** Strict limiter for the public lead form — anti-spam. */
export const leadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: json('Слишком много заявок. Попробуйте позже.'),
});

/**
 * Per-account login limit on top of the per-IP one: guessing one account's password from many
 * addresses (IPv6 ranges, botnets) is capped too. Generous, so a stranger can't lock a real user
 * out for long; only failures count.
 */
export const loginAccountLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `login:${String(req.body?.login ?? '').trim().toLowerCase()}`,
  message: json('Слишком много неудачных попыток входа в этот аккаунт. Попробуйте через час.'),
});

/** Changing one's password checks the current one: cap guesses from a stolen session. */
export const passwordChangeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `pwchange:${req.user?.id ?? req.ip}`,
  message: json('Слишком много попыток. Попробуйте позже.'),
});
