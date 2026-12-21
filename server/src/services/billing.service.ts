import { prisma } from '../lib/prisma';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../core/AppError';
import { schoolNow, occursOn } from '../lib/schoolTime';
import { checkPackageLow } from './paymentWatch.service';
import type { PackageCreateInput, PaymentCreateInput, AttendanceCreateInput } from '../schemas/billing.schema';

async function ensureStudent(id: string) {
  const u = await prisma.user.findFirst({
    where: { id, role: 'STUDENT' },
    select: { id: true },
  });
  if (!u) throw new NotFoundError('Клиент не найден');
}

const remainingOf = (p: { totalLessons: number; usedLessons: number }) => Math.max(0, p.totalLessons - p.usedLessons);

// ── Summary for the client card ──
export async function getClientBilling(studentId: string) {
  const [packages, payments, attendance] = await Promise.all([
    prisma.lessonPackage.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
      include: { course: { select: { title: true } } },
    }),
    prisma.payment.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.attendance.findMany({
      where: { studentId },
      orderBy: { date: 'desc' },
      take: 30,
      include: { course: { select: { title: true } } },
    }),
  ]);

  const totalPaid = payments.reduce((s, p) => s + p.amount, 0);
  const attended = attendance.filter((a) => a.status === 'ATTENDED').length;
  const missed = attendance.filter((a) => a.status === 'MISSED').length;
  const lessonsRemaining = packages.reduce((s, p) => s + remainingOf(p), 0);

  return {
    packages: packages.map((p) => ({
      id: p.id,
      courseTitle: p.course?.title ?? null,
      totalLessons: p.totalLessons,
      usedLessons: p.usedLessons,
      remaining: remainingOf(p),
      pricePaid: p.pricePaid,
      note: p.note,
      createdAt: p.createdAt,
    })),
    payments: payments.map((p) => ({
      id: p.id,
      amount: p.amount,
      method: p.method,
      purpose: p.purpose,
      createdAt: p.createdAt,
    })),
    attendance: attendance.map((a) => ({
      id: a.id,
      courseTitle: a.course?.title ?? null,
      date: a.date.toISOString().slice(0, 10),
      status: a.status,
      note: a.note,
    })),
    summary: {
      totalPaid,
      attended,
      missed,
      lessonsRemaining,
      activePackages: packages.filter((p) => remainingOf(p) > 0).length,
    },
  };
}

// ── Packages ──
export async function createPackage(studentId: string, input: PackageCreateInput, createdById: string) {
  await ensureStudent(studentId);
  const pkg = await prisma.lessonPackage.create({
    data: {
      studentId,
      courseId: input.courseId || null,
      totalLessons: input.totalLessons,
      pricePaid: input.pricePaid ?? 0,
      note: input.note || null,
      createdById,
    },
  });
  // A paid package is also a payment in the ledger.
  if ((input.pricePaid ?? 0) > 0) {
    await prisma.payment.create({
      data: {
        studentId,
        amount: input.pricePaid!,
        method: input.method ?? 'CASH',
        purpose: `Пакет ${input.totalLessons} занятий`,
        packageId: pkg.id,
        createdById,
      },
    });
  }
  // Buying a package for a course auto-unlocks its trial enrollment.
  if (input.courseId) {
    await prisma.enrollment.updateMany({
      where: { studentId, courseId: input.courseId, access: 'TRIAL' },
      data: { access: 'FULL', unlockedAt: new Date() },
    });
  }
  await markLeadPaid(studentId);
  return { ok: true, id: pkg.id };
}

export async function deletePackage(id: string) {
  await prisma.lessonPackage.deleteMany({ where: { id } });
  return { ok: true };
}

/** Money received → the student's lead becomes «Купили» (the only way to reach CONVERTED). */
export async function markLeadPaid(studentId: string) {
  await prisma.lead.updateMany({
    where: { studentId, status: { not: 'CONVERTED' } },
    data: { status: 'CONVERTED' },
  });
}

// ── Payments ──
export async function createPayment(studentId: string, input: PaymentCreateInput, createdById: string) {
  await ensureStudent(studentId);
  await prisma.payment.create({
    data: {
      studentId,
      amount: input.amount,
      method: input.method ?? 'CASH',
      purpose: input.purpose || 'Платёж',
      createdById,
    },
  });
  await markLeadPaid(studentId);
  return { ok: true };
}

export async function deletePayment(id: string) {
  await prisma.payment.deleteMany({ where: { id } });
  return { ok: true };
}

// ── Attendance (ATTENDED consumes one lesson of an active package) ──
export async function createAttendance(
  studentId: string,
  input: AttendanceCreateInput,
  createdById: string,
  opts: { bookingId?: string } = {},
) {
  await ensureStudent(studentId);
  const status = input.status ?? 'ATTENDED';
  let packageId: string | null = input.packageId || null;

  if (status === 'ATTENDED' && !packageId) {
    // Auto-pick the oldest active package matching the course (course-agnostic packages count too).
    const pkgs = await prisma.lessonPackage.findMany({
      where: { studentId },
      orderBy: { createdAt: 'asc' },
    });
    const active = pkgs.find(
      (p) => remainingOf(p) > 0 && (!input.courseId || !p.courseId || p.courseId === input.courseId),
    );
    packageId = active?.id ?? null;
  }

  // Consume one lesson atomically: the conditional increment only fires while the package has room
  // (totalLessons is immutable), so two concurrent ATTENDED for the last lesson can't over-consume.
  // The attendance row records the package only if it actually consumed (keeps the refund correct).
  try {
    await prisma.$transaction(async (tx) => {
      let consumedPackageId: string | null = null;
      if (status === 'ATTENDED' && packageId) {
        const pkg = await tx.lessonPackage.findUnique({
          where: { id: packageId },
          select: { totalLessons: true },
        });
        if (pkg) {
          const consumed = await tx.lessonPackage.updateMany({
            where: { id: packageId, usedLessons: { lt: pkg.totalLessons } },
            data: { usedLessons: { increment: 1 } },
          });
          if (consumed.count > 0) consumedPackageId = packageId;
        }
      }
      await tx.attendance.create({
        data: {
          studentId,
          courseId: input.courseId || null,
          date: new Date(input.date),
          status,
          packageId: consumedPackageId,
          note: input.note || null,
          createdById,
          bookingId: opts.bookingId ?? null,
        },
      });
    });
  } catch (err) {
    // One mark per class a day (bookingId+date unique): a repeat click rolls back, lesson not consumed twice.
    if ((err as { code?: string }).code === 'P2002') throw new ConflictError('Это занятие уже отмечено');
    throw err;
  }
  // Package down to its last lessons → warn the parents + task for the manager (once).
  if (status === 'ATTENDED' && packageId) await checkPackageLow(packageId).catch(() => {});
  return { ok: true };
}

export async function deleteAttendance(id: string) {
  const a = await prisma.attendance.findUnique({ where: { id } });
  if (!a) throw new NotFoundError('Запись не найдена');
  // deleteMany is the lock: of N concurrent deletes only one removes the row (count 1),
  // and only that one returns the consumed lesson to its package.
  const deleted = await prisma.$transaction(async (tx) => {
    const res = await tx.attendance.deleteMany({ where: { id } });
    if (res.count === 0) return false;
    if (a.status === 'ATTENDED' && a.packageId) {
      await tx.lessonPackage.updateMany({
        where: { id: a.packageId, usedLessons: { gt: 0 } },
        data: { usedLessons: { decrement: 1 } },
      });
    }
    return true;
  });
  if (!deleted) throw new NotFoundError('Запись не найдена');
  if (a.packageId) await checkPackageLow(a.packageId).catch(() => {}); // re-arms the warning if topped up
  return { ok: true };
}

/**
 * One-click attendance from the teacher's «Сегодня»: marks today's regular class as attended
 * (consumes a lesson from the package) or missed. Own classes only (admin/manager any), only on
 * the class day once it has started; one mark per class a day.
 */
export async function markClassAttendance(
  bookingId: string,
  actor: { id: string; role: string },
  status: 'ATTENDED' | 'MISSED',
) {
  const b = await prisma.classBooking.findUnique({ where: { id: bookingId } });
  if (!b) throw new NotFoundError('Занятие не найдено');
  if (actor.role === 'TEACHER' && b.teacherId !== actor.id) throw new ForbiddenError('Это не ваше занятие');
  if (b.kind === 'TRIAL') throw new BadRequestError('Пробное отмечается на странице «Пробные занятия»');
  const now = schoolNow();
  if (!occursOn(b, now.day)) throw new BadRequestError('Отметить можно только в день занятия');
  if (b.startMin > now.minutes) throw new BadRequestError('Занятие ещё не началось');
  const date = now.day.toISOString().slice(0, 10);
  await createAttendance(b.studentId, { date, status, courseId: b.courseId }, actor.id, { bookingId });
  return { ok: true, status };
}

/** Undo today's one-click mark (a misclick); returns the lesson to its package. */
export async function unmarkClassAttendance(bookingId: string, actor: { id: string; role: string }) {
  const b = await prisma.classBooking.findUnique({ where: { id: bookingId }, select: { teacherId: true } });
  if (!b) throw new NotFoundError('Занятие не найдено');
  if (actor.role === 'TEACHER' && b.teacherId !== actor.id) throw new ForbiddenError('Это не ваше занятие');
  const a = await prisma.attendance.findFirst({ where: { bookingId, date: schoolNow().day }, select: { id: true } });
  if (!a) return { ok: true };
  return deleteAttendance(a.id);
}
