import { z } from 'zod';

const methodEnum = z.enum(['CASH', 'CARD', 'TRANSFER', 'ONLINE', 'OTHER']);
const attStatusEnum = z.enum(['ATTENDED', 'MISSED', 'CANCELLED']);
const optId = z.string().optional().or(z.literal(''));
const optNote = z.string().trim().max(500).optional().or(z.literal(''));

export const packageCreateSchema = z.object({
  courseId: optId,
  totalLessons: z.coerce.number().int().min(1).max(500),
  pricePaid: z.coerce.number().int().min(0).max(100_000_000).optional().default(0),
  method: methodEnum.optional(),
  note: optNote,
});

export const paymentCreateSchema = z.object({
  amount: z.coerce.number().int().min(1).max(100_000_000),
  method: methodEnum.optional(),
  purpose: optNote,
});

export const attendanceCreateSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата в формате ГГГГ-ММ-ДД'),
  status: attStatusEnum.optional().default('ATTENDED'),
  courseId: optId,
  packageId: optId,
  note: optNote,
});

export type PackageCreateInput = z.infer<typeof packageCreateSchema>;
export type PaymentCreateInput = z.infer<typeof paymentCreateSchema>;
export type AttendanceCreateInput = z.infer<typeof attendanceCreateSchema>;
