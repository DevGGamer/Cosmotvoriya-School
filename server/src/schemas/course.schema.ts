import { z } from 'zod';
import { PLANET_SKINS } from '../config/planetSkins';

const str = z.string().trim();
const optStr = str.optional().nullable().or(z.literal(''));

// Planet look of the course; '' or null resets to the look derived from the slug.
export const planetTypeSchema = z.enum(PLANET_SKINS).nullable().optional().or(z.literal('').transform(() => null));
export const hexColor = z.string().trim().regex(/^#[0-9a-f]{6}$/i, 'Цвет в формате #rrggbb');

const courseStatusEnum = z.enum(['DRAFT', 'REVIEW', 'PUBLISHED', 'ARCHIVED']);

export const courseReturnSchema = z.object({
  note: str.min(3, 'Напишите, что доработать').max(2000),
});

// Marketing "showcase" facets rendered on the public CourseDetail page.
const skillGroupSchema = z.object({ category: str, items: z.array(z.string()) });
const projectSchema = z.object({ title: str, description: str });
const instructorSchema = z.object({
  name: str,
  role: str,
  experience: z.string().trim().optional().default(''),
});

export const courseCreateSchema = z.object({
  title: str.min(1, 'Укажите название'),
  description: str.min(1, 'Укажите описание').or(z.literal('')),
  slug: optStr,
  status: z.string().transform((s) => s.toUpperCase()).pipe(courseStatusEnum).optional(),
  ageRange: optStr,
  difficulty: optStr,
  durationText: optStr,
  icon: optStr,
  colorFrom: optStr,
  colorTo: optStr,
  planetType: planetTypeSchema,
  isFeatured: z.boolean().optional(),
  rating: z.coerce.number().min(0).max(5).optional().nullable(),
  skills: z.array(z.string()).optional(),
  // showcase facets (public CourseDetail)
  importance: z.string().trim().max(1500).optional().nullable(),
  skillsGained: z.array(skillGroupSchema).optional(),
  outcomes: z.array(z.string()).optional(),
  projectsShowcase: z.array(projectSchema).optional(),
  instructorsShowcase: z.array(instructorSchema).optional(),
  // sales facet
  price: z.coerce.number().int().min(0).optional().nullable(),
  salesPitch: optStr,
  internalNotes: optStr,
});

export const courseUpdateSchema = courseCreateSchema.partial();

export const moduleSchema = z.object({
  title: str.min(1, 'Укажите название модуля'),
  skills: z.array(z.string()).optional(),
  order: z.number().int().optional(),
});

export const lessonSchema = z.object({
  title: str.min(1, 'Укажите название урока'),
  type: z.string().transform((s) => s.toUpperCase()).pipe(z.enum(['VIDEO', 'PRACTICE'])).optional(),
  order: z.number().int().optional(),
  durationSec: z.coerce.number().int().min(0).optional().nullable(),
  // What each video is about — shown to the student above the player. Empty → generic hint.
  storyNote: z.string().trim().max(300).optional().nullable(),
  teachingNote: z.string().trim().max(300).optional().nullable(),
});

/** Teacher's guide of a lesson (Markdown). Empty text removes the guide. */
export const LESSON_GUIDE_MAX = 200_000;
export const lessonGuideSchema = z.object({
  content: z.string().max(LESSON_GUIDE_MAX, 'Методичка слишком большая — до 200 000 символов'),
});

export const reorderSchema = z.object({ ids: z.array(z.string()) });

export type CourseCreateInput = z.infer<typeof courseCreateSchema>;
export type CourseUpdateInput = z.infer<typeof courseUpdateSchema>;
export type ModuleInput = z.infer<typeof moduleSchema>;
export type LessonInput = z.infer<typeof lessonSchema>;
