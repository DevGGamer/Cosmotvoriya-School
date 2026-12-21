import { z } from 'zod';

const minute = z.coerce.number().int().min(0).max(1440);
const weekday = z.coerce.number().int().min(0).max(6);

const slot = z
  .object({ weekday, startMin: minute, endMin: minute })
  .refine((s) => s.endMin > s.startMin, { message: 'Конец раньше начала' });

export const availabilitySchema = z.object({ slots: z.array(slot).max(200) });

export const bookingCreateSchema = z
  .object({
    teacherId: z.string().min(1),
    studentId: z.string().min(1),
    courseId: z.string().min(1),
    kind: z
      .string()
      .transform((s) => s.toUpperCase())
      .pipe(z.enum(['TRIAL', 'REGULAR'])),
    durationMin: z.coerce.number().int().min(15).max(480).optional().default(60),
    // REGULAR: one or more weekly slots
    slots: z.array(z.object({ weekday, startMin: minute })).max(14).optional(),
    // TRIAL: a specific date + time
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата YYYY-MM-DD')
      .optional(),
    startMin: minute.optional(),
  })
  .refine((v) => (v.kind === 'REGULAR' ? !!v.slots?.length : !!v.date && v.startMin != null), {
    message: 'Для постоянного нужны слоты, для пробного — дата и время',
  });

// Reschedule / reassign a booking (manager) — all fields optional.
export const bookingUpdateSchema = z.object({
  teacherId: z.string().min(1).optional(),
  courseId: z.string().min(1).optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата YYYY-MM-DD')
    .optional(),
  weekday: weekday.optional(),
  startMin: minute.optional(),
  durationMin: z.coerce.number().int().min(15).max(480).optional(),
});

// Teacher sets the outcome + feedback of a trial lesson.
export const trialOutcomeSchema = z.object({
  outcome: z.enum(['ATTENDED', 'MISSED']),
  feedback: z.string().trim().max(4000).optional().or(z.literal('')),
});

export type AvailabilityInput = z.infer<typeof availabilitySchema>;
export type BookingCreateInput = z.infer<typeof bookingCreateSchema>;
export type BookingUpdateInput = z.infer<typeof bookingUpdateSchema>;
export type TrialOutcomeInput = z.infer<typeof trialOutcomeSchema>;
