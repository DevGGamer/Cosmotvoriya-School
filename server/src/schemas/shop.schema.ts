import { z } from 'zod';
import { REWARD_SKINS } from '../config/planetSkins';

export const shopItemSchema = z.object({
  name: z.string().trim().min(1, 'Укажите название').max(120),
  description: z.string().trim().max(1000).optional().or(z.literal('')),
  icon: z.string().trim().max(16).optional().or(z.literal('')),
  cost: z.coerce.number().int().min(1).max(1_000_000),
  stock: z.coerce.number().int().min(0).max(100_000).optional().nullable(),
  // A planet-look item: unlocked on purchase, nothing for the admin to hand out.
  planetSkin: z.enum(REWARD_SKINS).nullable().optional().or(z.literal('').transform(() => null)),
  active: z.boolean().optional().default(true),
  order: z.coerce.number().int().optional().default(0),
});

export const redemptionStatusSchema = z.object({
  status: z.enum(['PENDING', 'FULFILLED', 'CANCELLED']),
});

export type ShopItemInput = z.infer<typeof shopItemSchema>;
export type RedemptionStatusInput = z.infer<typeof redemptionStatusSchema>;
