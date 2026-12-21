import { z } from 'zod';

export const landingUpdateSchema = z.object({
  content: z.any(),
  visible: z.boolean().optional(),
  order: z.number().int().optional(),
});

export const keyParamSchema = z.object({ key: z.string().min(1).max(64) });

export type LandingUpdateInput = z.infer<typeof landingUpdateSchema>;
