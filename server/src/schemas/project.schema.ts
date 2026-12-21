import { z } from 'zod';
import { BACKDROPS, PLANET_SKINS, STAR_STYLES } from '../config/planetSkins';
import { hexColor } from './course.schema';
import { httpUrl } from './url';

const str = z.string().trim();

export const projectCreateSchema = z.object({
  title: str.min(1, 'Укажите название').max(120, 'Название до 120 символов'),
  description: str.max(2000).optional().or(z.literal('')),
  linkUrl: httpUrl().optional().or(z.literal('')),
});

// Planet look of a project: any colours, a type the student has unlocked.
export const projectPlanetSchema = z.object({
  planetType: z.enum(PLANET_SKINS),
  colorFrom: hexColor,
  colorTo: hexColor,
});

export type ProjectPlanetInput = z.infer<typeof projectPlanetSchema>;
export type ProjectCreateInput = z.infer<typeof projectCreateSchema>;

/** «Моя система»: star style and backdrop (locked ones → 403 in the service). */
export const systemStyleSchema = z.object({
  star: z.enum(STAR_STYLES),
  backdrop: z.enum(BACKDROPS),
});
export type SystemStyleInput = z.infer<typeof systemStyleSchema>;
