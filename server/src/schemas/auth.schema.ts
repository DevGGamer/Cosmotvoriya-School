import { z } from 'zod';
import { LOGIN_PASSWORD_MAX } from '../utils/passwordPolicy';

export const loginSchema = z.object({
  login: z.string().min(1, 'Введите логин').max(100),
  password: z.string().min(1, 'Введите пароль').max(LOGIN_PASSWORD_MAX, 'Неверный логин или пароль'),
  remember: z.boolean().optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
