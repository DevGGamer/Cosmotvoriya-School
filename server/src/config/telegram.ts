import type { Role } from '@prisma/client';

/**
 * What the Telegram bot may send, chosen by the user (first-open offer in the cabinet or
 * Профиль → Telegram). Parents get the money and Friday-report topics, students do not; teachers get their own
 * classes, schedule changes and new work to check.
 */
export const TELEGRAM_TOPICS = {
  reminders: 'Напоминания о занятиях',
  homework: 'Домашние задания: проверено, на доработку',
  achievements: 'Достижения и награды',
  report: 'Отчёт об учёбе по пятницам',
  payments: 'Оплата: пакет заканчивается',
  schedule: 'Расписание: новые и перенесённые занятия',
  submissions: 'Новые работы на проверку',
} as const;
export type TelegramTopic = keyof typeof TELEGRAM_TOPICS;

export const TOPICS_BY_ROLE: Partial<Record<Role, TelegramTopic[]>> = {
  STUDENT: ['reminders', 'homework', 'achievements'],
  PARENT: ['reminders', 'homework', 'achievements', 'report', 'payments'],
  TEACHER: ['reminders', 'schedule', 'submissions'],
};

/** Roles the cabinet offers the bot to. */
export const telegramRoles = (role: Role) => !!TOPICS_BY_ROLE[role];

/** In-app notification type → topic that lets it through to Telegram. */
export const TOPIC_OF_TYPE: Record<string, TelegramTopic> = {
  class_reminder: 'reminders',
  come_back: 'reminders',
  homework_graded: 'homework',
  homework_returned: 'homework',
  achievement: 'achievements',
  shop_fulfilled: 'achievements',
  weekly_report: 'report',
  package_low: 'payments',
  schedule_change: 'schedule',
  reschedule_request: 'schedule',
  review_invite: 'report',
  moderation_result: 'achievements',
  submission_new: 'submissions',
};
