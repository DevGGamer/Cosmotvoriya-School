import api from "@/api";

export interface FeedbackOption {
  key: string;
  label: string;
}

export interface FeedbackPromptState {
  show: boolean;
  options: FeedbackOption[];
}

export interface FeedbackSummary {
  total: number;
  avgRating: number | null;
  ratingCounts: { rating: number; count: number }[];
  likedStats: { role: "STUDENT" | "PARENT"; answers: number; options: (FeedbackOption & { count: number })[] }[];
  recent: {
    id: string;
    role: "student" | "parent";
    rating: number;
    liked: string[];
    pain: string | null;
    createdAt: string;
    user: { id: string; name: string };
  }[];
  rules: { firstAfterDays: number; everyDays: number; snoozeDays: number };
}

export const fetchFeedbackPrompt = () =>
  api.get<FeedbackPromptState>("/api/platform-feedback/prompt").then((r) => r.data);
export const sendFeedback = (body: { rating: number; liked: string[]; pain?: string }) =>
  api.post("/api/platform-feedback", body).then((r) => r.data);
export const snoozeFeedback = () => api.post("/api/platform-feedback/later").then((r) => r.data);
export const fetchFeedbackSummary = (params: { role?: "STUDENT" | "PARENT"; days?: number }) =>
  api.get<FeedbackSummary>("/api/platform-feedback/summary", { params }).then((r) => r.data);
