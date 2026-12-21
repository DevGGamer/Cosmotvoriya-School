import pino from 'pino';
import { isProd } from '../config/env';

// Keep secrets out of request logs — pino-http serializes req/res headers,
// which would otherwise leak the auth cookie (JWT) and CSRF token in plaintext.
const redact = {
  paths: [
    'req.headers.cookie',
    'req.headers["x-csrf-token"]',
    'req.headers.authorization',
    'res.headers["set-cookie"]',
  ],
  censor: '[redacted]',
};

export const logger = pino(
  isProd
    ? { level: process.env.LOG_LEVEL ?? 'info', redact }
    : {
        level: process.env.LOG_LEVEL ?? 'debug',
        redact,
        transport: {
          target: 'pino-pretty',
          options: { colorize: true, translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname' },
        },
      },
);
