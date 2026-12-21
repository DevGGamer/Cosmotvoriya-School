import { z } from 'zod';

export const platformFeedbackSchema = z.object({
  rating: z.coerce.number().int().min(1, 'Поставьте оценку').max(5),
  liked: z.array(z.string().max(40)).max(20).default([]),
  pain: z.string().trim().max(2000).optional(),
});

export const platformFeedbackQuerySchema = z.object({
  role: z.enum(['STUDENT', 'PARENT']).optional(),
  days: z.coerce.number().int().min(1).max(3650).optional(),
});
