import { Prisma } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { isProd } from '../config/env';
import { AppError } from '../core/AppError';
import { logger } from '../lib/logger';

interface ErrorBody {
  error: { message: string; code: string; details?: unknown };
}

const body = (message: string, code: string, details?: unknown): ErrorBody => ({
  error: { message, code, ...(details !== undefined ? { details } : {}) },
});

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json(body('Маршрут не найден', 'NOT_FOUND'));
}

// Express identifies error middleware by its 4-arg signature.
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ZodError) {
    res.status(422).json(body('Ошибка валидации', 'VALIDATION', err.flatten()));
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json(body(err.message, err.code, err.details));
    return;
  }

  if (err instanceof Error && err.name === 'MulterError') {
    const code = (err as { code?: string }).code;
    const message =
      code === 'LIMIT_FILE_SIZE'
        ? 'Файл слишком большой'
        : code === 'LIMIT_FILE_COUNT' || code === 'LIMIT_UNEXPECTED_FILE'
          ? 'Слишком много файлов'
          : err.message;
    res.status(400).json(body(message, 'UPLOAD_ERROR'));
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json(body('Запись с таким значением уже существует', 'CONFLICT'));
      return;
    }
    // Connection pool / transaction start timed out: the server is busy, not broken.
    if (err.code === 'P2024' || err.code === 'P2028') {
      logger.warn({ code: err.code }, 'Database busy');
      res.status(503).json(body('Сервер занят, попробуйте ещё раз', 'BUSY'));
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json(body('Ресурс не найден', 'NOT_FOUND'));
      return;
    }
  }

  // S3 / MinIO errors — don't leak storage details to clients.
  if (err instanceof Error && (err.name === 'S3Error' || err.name === 'MinioError')) {
    logger.error({ err }, 'Storage error');
    res.status(502).json(body('Ошибка хранилища файлов', 'STORAGE_ERROR'));
    return;
  }

  logger.error({ err }, 'Unhandled error');
  const message = isProd
    ? 'Внутренняя ошибка сервера'
    : err instanceof Error
      ? err.message
      : 'Внутренняя ошибка сервера';
  res.status(500).json(body(message, 'INTERNAL'));
}
