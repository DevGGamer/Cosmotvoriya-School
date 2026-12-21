import { z } from 'zod';

export const loginSchema = z.object({
  login: z.string().min(1, 'Введите логин'),
  password: z.string().min(1, 'Введите пароль'),
  remember: z.boolean().optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
