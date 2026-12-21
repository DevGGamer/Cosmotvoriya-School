import api from "@/api";

/** Public: what students really made (parent consent + methodologist) and parents' reviews (manager). */
export interface ShowcaseProject {
  id: string;
  title: string;
  description: string | null;
  linkUrl: string | null;
  planetType: string | null;
  colorFrom: string | null;
  colorTo: string | null;
  author: string;
  age: number | null;
}
export interface ShowcaseReview {
  id: string;
  authorName: string;
  text: string;
  rating: number | null;
  createdAt: string;
}
export const fetchShowcase = () =>
  api.get<{ projects: ShowcaseProject[]; reviews: ShowcaseReview[] }>("/api/public/showcase").then((r) => r.data);

// ── Parent ──
export const proposeProjectShowcase = (childId: string, projectId: string) =>
  api.post(`/api/me/children/${childId}/projects/${projectId}/showcase`).then((r) => r.data);
export const withdrawProjectShowcase = (childId: string, projectId: string) =>
  api.delete(`/api/me/children/${childId}/projects/${projectId}/showcase`).then((r) => r.data);

export type ModerationStatus = "NONE" | "PENDING" | "APPROVED" | "REJECTED";
export interface MyReview {
  id: string;
  text: string;
  rating: number | null;
  authorName: string;
  status: ModerationStatus;
  createdAt: string;
}
export const fetchMyReviews = (childId: string) =>
  api.get<MyReview[]>(`/api/me/children/${childId}/reviews`).then((r) => r.data);
export const submitReview = (childId: string, body: { text: string; rating?: number; authorName: string }) =>
  api.post(`/api/me/children/${childId}/reviews`, body).then((r) => r.data);

// ── Moderation ──
export interface ModerationProject {
  id: string;
  title: string;
  description: string | null;
  linkUrl: string | null;
  planetType: string | null;
  colorFrom: string | null;
  colorTo: string | null;
  status: ModerationStatus;
  consentAt: string | null;
  student: string;
  age: number | null;
}
export interface ModerationReview {
  id: string;
  authorName: string;
  text: string;
  rating: number | null;
  status: ModerationStatus;
  createdAt: string;
}
export const fetchModeration = () =>
  api
    .get<{ projects: ModerationProject[] | null; reviews: ModerationReview[] | null }>("/api/moderation")
    .then((r) => r.data);
export const moderateProject = (id: string, status: "APPROVED" | "REJECTED", note?: string) =>
  api.patch(`/api/moderation/projects/${id}`, { status, note }).then((r) => r.data);
export const moderateReview = (id: string, status: "APPROVED" | "REJECTED") =>
  api.patch(`/api/moderation/reviews/${id}`, { status }).then((r) => r.data);
