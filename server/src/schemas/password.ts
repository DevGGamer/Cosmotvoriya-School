import { z } from 'zod';
import { PASSWORD_MAX, PASSWORD_MIN, weakPasswordReason } from '../utils/passwordPolicy';

/**
 * A new password chosen by a person: 8–128 characters, not from the common-password list and
 * not a keyboard row or sequence. Checks against the user's own login/name run in the services,
 * where that data is known.
 */
export const newPassword = () =>
  z
    .string()
    .min(PASSWORD_MIN, `Пароль минимум ${PASSWORD_MIN} символов`)
    .max(PASSWORD_MAX, `Пароль максимум ${PASSWORD_MAX} символов`)
    .superRefine((value, ctx) => {
      const reason = weakPasswordReason(value);
      if (reason) ctx.addIssue({ code: 'custom', message: reason });
    });
