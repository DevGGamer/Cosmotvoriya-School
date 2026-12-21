import { LEAD_STAGE_KEYS } from '../config/leadStages';
import { z } from 'zod';

const optStr = (max: number) => z.string().trim().max(max).optional().or(z.literal(''));

export const leadSubmitSchema = z.object({
  name: z.string().trim().min(1, 'Укажите имя').max(120),
  phone: optStr(40),
  email: z.string().trim().email('Некорректный email').optional().or(z.literal('')),
  childName: optStr(120),
  childAge: z.coerce.number().int().min(1).max(100).optional().nullable(),
  message: optStr(2000),
  courseSlug: optStr(160),
  source: optStr(120),
  // 152-ФЗ: explicit consent to personal-data processing (separate checkbox on the form).
  consent: z.literal(true, { error: 'Нужно согласие на обработку персональных данных' }),
  // Honeypot — bots fill it, humans never see it. Must be empty.
  website: z.string().optional(),
});

const leadStatusEnum = z.enum(LEAD_STAGE_KEYS);

export const leadUpdateSchema = z.object({
  read: z.boolean().optional(),
  status: z
    .string()
    .transform((s) => s.toUpperCase())
    .pipe(leadStatusEnum)
    .optional(),
  ownerId: z.string().nullable().optional(),
  source: optStr(120),
});

export const leadNoteSchema = z.object({ text: z.string().trim().min(1, 'Пустая заметка').max(4000) });

export const leadTaskCreateSchema = z.object({
  title: z.string().trim().min(1, 'Укажите задачу').max(400),
  dueAt: z.string().datetime().optional().or(z.literal('')).nullable(),
});
export const leadTaskUpdateSchema = z.object({ done: z.boolean().optional() });

export const leadConvertSchema = z.object({
  studentName: z.string().trim().min(1, 'Имя ученика обязательно'),
  studentSurname: z.string().trim().max(120).optional().or(z.literal('')),
  createParent: z.boolean().optional().default(true),
  parentName: z.string().trim().max(120).optional().or(z.literal('')),
  parentSurname: z.string().trim().max(120).optional().or(z.literal('')),
  courseId: z.string().optional().or(z.literal('')),
  teacherId: z.string().optional().or(z.literal('')),
  // Trial: locked-course enrollment + a trial lesson booked in the schedule.
  trial: z.boolean().optional().default(false),
  trialDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата в формате ГГГГ-ММ-ДД').optional().or(z.literal('')),
  trialStartMin: z.coerce.number().int().min(0).max(1439).optional(),
  trialDurationMin: z.coerce.number().int().min(15).max(480).optional(),
  // Email the logins and a first-login guide to the parent (lead.email), if SMTP is configured.
  sendAccess: z.boolean().optional().default(true),
});

export type LeadSubmitInput = z.infer<typeof leadSubmitSchema>;
export type LeadUpdateInput = z.infer<typeof leadUpdateSchema>;
export type LeadNoteInput = z.infer<typeof leadNoteSchema>;
export type LeadTaskCreateInput = z.infer<typeof leadTaskCreateSchema>;
export type LeadConvertInput = z.infer<typeof leadConvertSchema>;
