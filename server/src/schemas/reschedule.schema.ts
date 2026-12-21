import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата в формате ГГГГ-ММ-ДД');

export const rescheduleCreateSchema = z.object({
  bookingId: z.string().min(1),
  fromDate: isoDate,
  toDate: isoDate,
  toStartMin: z.coerce.number().int().min(0).max(1439),
  note: z.string().trim().max(500).optional(),
});

export type RescheduleCreateInput = z.infer<typeof rescheduleCreateSchema>;
