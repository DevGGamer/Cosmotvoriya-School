import api from "@/api";

export type AchievementTrigger =
  | "MANUAL"
  | "LESSONS_COMPLETED"
  | "COURSES_COMPLETED"
  | "ASSIGNMENTS_SUBMITTED"
  | "PERFECT_SCORES"
  | "PROJECTS_UPLOADED"
  | "STREAK_DAYS"
  | "LEVEL_REACHED"
  | "COINS_EARNED";

export interface AdminAchievement {
  id: string;
  code: string;
  name: string;
  description: string | null;
  icon: string | null;
  triggerType: AchievementTrigger;
  threshold: number;
  coinsReward: number;
  planetSkin?: string | null;
  active: boolean;
  order: number;
  earnedCount: number;
}

/** Labels for the trigger dropdown + card description. */
export const TRIGGER_LABELS: Record<AchievementTrigger, string> = {
  MANUAL: "Вручную (выдаёт админ)",
  LESSONS_COMPLETED: "Пройдено уроков",
  COURSES_COMPLETED: "Пройдено курсов",
  ASSIGNMENTS_SUBMITTED: "Сдано ДЗ",
  PERFECT_SCORES: "Оценок «100%»",
  PROJECTS_UPLOADED: "Загружено проектов",
  STREAK_DAYS: "Серия активности (дней)",
  LEVEL_REACHED: "Достигнут уровень",
  COINS_EARNED: "Накоплено монет",
};

/** Human-readable rule, e.g. "Пройдено уроков ≥ 5" or "Вручную". */
export const triggerSummary = (t: AchievementTrigger, threshold: number) =>
  t === "MANUAL" ? "Выдаётся вручную" : `${TRIGGER_LABELS[t]} ≥ ${threshold}`;

export const fetchAchievementsAdmin = () =>
  api.get<AdminAchievement[]>("/api/achievements").then((r) => r.data);
export const createAchievement = (data: Record<string, unknown>) =>
  api.post("/api/achievements", data).then((r) => r.data);
export const updateAchievement = (id: string, data: Record<string, unknown>) =>
  api.put(`/api/achievements/${id}`, data).then((r) => r.data);
export const deleteAchievement = (id: string) =>
  api.delete(`/api/achievements/${id}`).then((r) => r.data);
export const grantAchievement = (id: string, userId: string) =>
  api.post(`/api/achievements/${id}/grant`, { userId }).then((r) => r.data);
export const revokeAchievement = (id: string, userId: string) =>
  api.delete(`/api/achievements/${id}/grant/${userId}`).then((r) => r.data);
