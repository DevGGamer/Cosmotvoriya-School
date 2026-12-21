import { z } from 'zod';
import { httpUrl } from './url';
import { newPassword } from './password';
import { LOGIN_PASSWORD_MAX } from '../utils/passwordPolicy';

// Multipart text fields arrive as strings; empty strings are treated as "cleared".
export const updateProfileSchema = z.object({
  name: z.string().trim().min(1, 'Имя обязательно').max(80),
  surname: z.string().trim().min(1, 'Фамилия обязательна').max(80),
  email: z.string().trim().email('Некорректный email').optional().or(z.literal('')),
  phone: z.string().trim().max(40).optional().or(z.literal('')),
  birthDate: z.string().trim().optional().or(z.literal('')),
  meetingUrl: httpUrl().optional().or(z.literal('')),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Введите текущий пароль').max(LOGIN_PASSWORD_MAX),
  newPassword: newPassword(),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
