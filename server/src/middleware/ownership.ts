import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { ForbiddenError, UnauthorizedError } from '../core/AppError';

/**
 * Ownership guards — run AFTER requireAuth. They close IDOR by verifying the
 * authenticated user is actually related to the resource identified in the URL.
 * ADMIN bypasses all checks.
 */

/** Allow only the user themselves (or admin). */
export function requireSelfOrAdmin(param = 'id') {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) throw new UnauthorizedError();
    if (req.user.role === 'ADMIN' || req.user.id === req.params[param]) return next();
    throw new ForbiddenError('Доступ только к своим данным');
  };
}

/** Allow a teacher only for students enrolled with them (or admin). */
export function requireTeacherOfStudent(param = 'studentId') {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) throw new UnauthorizedError();
    if (req.user.role === 'ADMIN') return next();
    if (req.user.role !== 'TEACHER') throw new ForbiddenError();
    const link = await prisma.enrollment.findFirst({
      where: { studentId: req.params[param], teacherId: req.user.id },
      select: { id: true },
    });
    if (!link) throw new ForbiddenError('Это не ваш ученик');
    next();
  };
}

/** Allow a parent only for their own children (or admin). */
export function requireParentOfStudent(param = 'studentId') {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) throw new UnauthorizedError();
    if (req.user.role === 'ADMIN') return next();
    if (req.user.role !== 'PARENT') throw new ForbiddenError();
    const link = await prisma.parentStudent.findFirst({
      where: { parentId: req.user.id, studentId: req.params[param] },
      select: { studentId: true },
    });
    if (!link) throw new ForbiddenError('Это не ваш ребёнок');
    next();
  };
}
