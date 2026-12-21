import type { Role } from '@prisma/client';

/**
 * «Как вам платформа?» — a short periodic survey for students and parents.
 * Same keys and labels live in frontend/src/lib/platformFeedback.ts.
 */

/**
 * First survey: this many days after the course started (FULL access: the unlock date of a
 * former trial, otherwise the enrollment start). Registration date does not count — a trial
 * or an idle account has nothing to rate yet.
 */
export const FEEDBACK_FIRST_AFTER_DAYS = 14;
/** Next survey: this long after the last answer. */
export const FEEDBACK_EVERY_DAYS = 60;
/** «Позже» hides the survey for this long. */
export const FEEDBACK_SNOOZE_DAYS = 7;
/** Ratings at or below this notify admins right away (someone is unhappy — worth a call). */
export const FEEDBACK_ALERT_RATING = 2;

/** What the user can mark as convenient, per role. */
export const FEEDBACK_OPTIONS: Partial<Record<Role, { key: string; label: string }[]>> = {
  STUDENT: [
    { key: 'map', label: 'Карта курса' },
    { key: 'video', label: 'Видео-уроки' },
    { key: 'homework', label: 'Задания и комментарии преподавателя' },
    { key: 'classes', label: 'Занятия с преподавателем' },
    { key: 'coins', label: 'Монеты и магазин' },
    { key: 'system', label: 'Моя система и планеты' },
    { key: 'achievements', label: 'Достижения' },
    { key: 'progress', label: 'Страница «Прогресс»' },
    { key: 'telegram', label: 'Бот в Telegram' },
  ],
  PARENT: [
    { key: 'child', label: 'Прогресс ребёнка' },
    { key: 'grades', label: 'Оценки и комментарии к заданиям' },
    { key: 'schedule', label: 'Расписание и перенос занятий' },
    { key: 'report', label: 'Отчёт по пятницам' },
    { key: 'payments', label: 'Оплата и остаток занятий' },
    { key: 'notifications', label: 'Уведомления' },
    { key: 'telegram', label: 'Бот в Telegram' },
    { key: 'manager', label: 'Связь с менеджером' },
  ],
};

export const feedbackRoles = (role: Role) => !!FEEDBACK_OPTIONS[role];
