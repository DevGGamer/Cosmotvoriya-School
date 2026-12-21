import { z } from 'zod';
import { REWARD_SKINS } from '../config/planetSkins';

const str = z.string().trim();

export const achievementTriggerEnum = z.enum([
  'MANUAL',
  'LESSONS_COMPLETED',
  'COURSES_COMPLETED',
  'ASSIGNMENTS_SUBMITTED',
  'PERFECT_SCORES',
  'PROJECTS_UPLOADED',
  'STREAK_DAYS',
  'LEVEL_REACHED',
  'COINS_EARNED',
]);

export const achievementCreateSchema = z.object({
  name: str.min(1, 'Укажите название'),
  description: str.optional().or(z.literal('')),
  icon: str.optional().or(z.literal('')),
  triggerType: achievementTriggerEnum.optional().default('MANUAL'),
  threshold: z.coerce.number().int().min(1).max(100000).optional().default(1),
  coinsReward: z.coerce.number().int().min(0).max(100000).optional().default(0),
  // Reward: a planet look unlocked together with the achievement.
  planetSkin: z.enum(REWARD_SKINS).nullable().optional().or(z.literal('').transform(() => null)),
  active: z.boolean().optional().default(true),
  order: z.coerce.number().int().optional().default(0),
  code: str.optional(),
});

export const achievementUpdateSchema = achievementCreateSchema.partial();

export const grantSchema = z.object({ userId: z.string().min(1) });

export type AchievementCreateInput = z.infer<typeof achievementCreateSchema>;
export type AchievementUpdateInput = z.infer<typeof achievementUpdateSchema>;
