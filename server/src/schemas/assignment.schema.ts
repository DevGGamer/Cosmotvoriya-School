import { z } from 'zod';

const str = z.string().trim();

const checkTypeInput = z
  .string()
  .transform((s) => s.toUpperCase())
  .pipe(z.enum(['TEACHER', 'AUTO']));

// AUTO quiz spec: { questions: [{ text, options[], correct }] }
const quizSpec = z.object({
  questions: z
    .array(
      z.object({
        text: z.string(),
        options: z.array(z.string()).min(2),
        correct: z.coerce.number().int().min(0),
      }),
    )
    .optional()
    .default([]),
});

export const assignmentCreateSchema = z
  .object({
    moduleId: z.string().optional().nullable(),
    lessonId: z.string().optional().nullable(),
    title: str.min(1, 'Укажите название'),
    description: str.optional().or(z.literal('')),
    maxGrade: z.coerce.number().int().min(1).max(1000).optional(),
    criteria: z.array(z.object({ name: z.string(), maxScore: z.coerce.number().int() })).optional(),
    checkType: checkTypeInput.optional(),
    spec: quizSpec.optional(),
  })
  .refine((v) => v.moduleId || v.lessonId, { message: 'Нужен moduleId или lessonId' });

export const assignmentUpdateSchema = z.object({
  title: str.min(1).optional(),
  description: str.optional().or(z.literal('')),
  maxGrade: z.coerce.number().int().min(1).max(1000).optional(),
  criteria: z.array(z.object({ name: z.string(), maxScore: z.coerce.number().int() })).optional(),
  checkType: checkTypeInput.optional(),
  spec: quizSpec.optional(),
});

export const submissionCreateSchema = z.object({
  codeContent: z.string().max(50000).optional().or(z.literal('')),
  comment: z.string().max(5000).optional().or(z.literal('')),
  answers: z.array(z.coerce.number().int()).optional(),
});

export const feedbackCreateSchema = z.object({
  grade: z.coerce.number().int().min(0).max(1000),
  criteriaScores: z
    .array(z.object({ name: z.string(), score: z.coerce.number(), maxScore: z.coerce.number() }))
    .optional(),
  comments: z.array(z.object({ type: z.string().max(40), text: z.string().max(4000) })).max(20).optional(),
});

export const submissionReturnSchema = z.object({
  note: z.string().trim().min(3, 'Напишите, что доработать').max(2000),
});

export type AssignmentCreateInput = z.infer<typeof assignmentCreateSchema>;
export type AssignmentUpdateInput = z.infer<typeof assignmentUpdateSchema>;
export type SubmissionCreateInput = z.infer<typeof submissionCreateSchema>;
export type FeedbackCreateInput = z.infer<typeof feedbackCreateSchema>;
