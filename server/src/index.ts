import { createApp } from './app';
import { env } from './config/env';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';
import { ensureBuckets } from './lib/storage';
import { startPaymentWatch } from './services/paymentWatch.service';
import { startTelegramBot, stopTelegramBot } from './services/telegram.service';
import { startRoutines } from './services/routine.service';

async function bootstrap() {
  // Best-effort: don't block boot if MinIO is briefly unavailable (uploads will retry).
  await ensureBuckets().catch((err) => logger.error({ err }, 'ensureBuckets failed (continuing)'));

  const app = createApp();
  const server = app.listen(env.SERVER_PORT, () => {
    logger.info(`🚀 API listening on port ${env.SERVER_PORT} (${env.NODE_ENV})`);
  });
  // Billing reminders: «занимается без оплаты» tasks and «пакет заканчивается» warnings.
  startPaymentWatch();
  // Telegram bot (long polling) — only when TELEGRAM_BOT_TOKEN/USERNAME are set.
  startTelegramBot();
  // Этап 4: class reminders, Friday reports to parents, «пропал» nudges and churn tasks.
  startRoutines();

  const shutdown = (signal: string) => {
    logger.info(`${signal} received — shutting down gracefully`);
    stopTelegramBot();
    server.close(() => {
      void prisma.$disconnect().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

void bootstrap();
