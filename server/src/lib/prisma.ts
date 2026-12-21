import { PrismaClient } from '@prisma/client';
import { isProd } from '../config/env';

// Single shared client; reuse across hot reloads in dev to avoid pool exhaustion.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ?? new PrismaClient({ log: ['warn', 'error'] });

if (!isProd) globalForPrisma.prisma = prisma;

/**
 * Options for transactions that queue on a lock (teacher schedule, lead conversion).
 * Waiters hold a pooled connection, so under a burst the default maxWait (2 s) would
 * turn "wait your turn" into a 500. Let them queue instead.
 */
export const QUEUED_TX = { maxWait: 10_000, timeout: 15_000 } as const;
