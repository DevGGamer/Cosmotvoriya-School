import { z } from 'zod';

export const reviewCreateSchema = z.object({
  text: z.string().trim().min(20, 'Напишите хотя бы пару предложений').max(1500),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  authorName: z.string().trim().min(2, 'Как подписать отзыв?').max(80),
});

export const moderateSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  note: z.string().trim().max(500).optional(),
});
