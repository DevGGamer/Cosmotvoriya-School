import api from "@/api";

/** Role-specific dashboard summary (shape varies by role — see `role` field). */
export const getOverview = () => api.get("/api/me/overview").then((r) => r.data);

/** All achievements with `earned` flag + counts. */
export const getMyAchievements = () => api.get("/api/me/achievements").then((r) => r.data);

export interface StudentProgress {
  stats: {
    lessonsDone: number;
    homeworkSent: number;
    avgPct: number | null;
    streak: number;
    coins: number;
    achievements: { earned: number; total: number };
  };
  weeks: number;
  from: string;
  today: string;
  studyDays: string[];
  courses: {
    id: string;
    slug: string | null;
    title: string;
    colorFrom: string | null;
    colorTo: string | null;
    planetType: string | null;
    access: "TRIAL" | "FULL";
    progress: number;
    completedLessons: number;
    totalLessons: number;
    regionsDone: number;
    regionsTotal: number;
  }[];
  homework: {
    id: string;
    title: string;
    lessonTitle: string | null;
    courseId: string | null;
    lessonId: string | null;
    status: "SUBMITTED" | "IN_REVIEW" | "REVIEWED" | "RETURNED";
    auto: boolean;
    submittedAt: string;
    grade: number | null;
    maxGrade: number;
    comment: string | null;
  }[];
}

/** Student: own learning diary. */
export const getMyProgress = () => api.get<StudentProgress>("/api/me/progress").then((r) => r.data);
