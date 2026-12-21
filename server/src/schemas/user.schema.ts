import { z } from 'zod';

export const roleEnum = z.enum([
  'ADMIN',
  'METHODOLOGIST',
  'MANAGER',
  'TEACHER',
  'STUDENT',
  'PARENT',
]);

// Accept role case-insensitively (frontend may send "admin" or "ADMIN").
export const roleInput = z
  .string()
  .transform((s) => s.toUpperCase())
  .pipe(roleEnum);

const optionalEmail = z.string().trim().email().optional().nullable().or(z.literal(''));
const optionalStr = z.string().trim().optional().nullable().or(z.literal(''));

// Relation payloads from the admin panel (role-specific, all optional).
// student: parent_id + courses[{course_id, teacher_id, start_date}]
// parent:  children[studentId]
// teacher: courses[courseId]
const relationFields = {
  parent_id: z.string().nullable().optional(),
  children: z.array(z.string()).optional(),
  courses: z.array(z.any()).optional(),
};

export const createUserSchema = z.object({
  login: z.string().trim().min(3, 'Логин минимум 3 символа'),
  password: z.string().min(8, 'Пароль минимум 8 символов').optional().or(z.literal('')),
  name: z.string().trim().min(1, 'Имя обязательно').max(80),
  surname: z.string().trim().min(1, 'Фамилия обязательна').max(80),
  email: optionalEmail,
  phone: optionalStr,
  birthDate: optionalStr,
  role: roleInput,
  ...relationFields,
});

export const updateUserSchema = z.object({
  login: z.string().trim().min(3).optional(),
  // empty string = keep current; otherwise the same rules as everywhere (min 8)
  password: z.string().min(8, 'Пароль минимум 8 символов').max(128).optional().or(z.literal('')),
  name: z.string().trim().min(1).max(80).optional(),
  surname: z.string().trim().min(1).max(80).optional(),
  email: optionalEmail,
  phone: optionalStr,
  birthDate: optionalStr,
  role: roleInput.optional(),
  ...relationFields,
});

export const idParamSchema = z.object({ id: z.string().min(1) });

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
