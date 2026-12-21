import api from "@/api";

export interface ChildSummary {
  id: string;
  name: string;
  surname: string;
  level: number;
  coins: number;
  courses: number;
  progress: number;
}

export interface ChildCourse {
  courseId: string;
  slug: string;
  title: string;
  icon: string | null;
  teacher: string | null;
  access: "TRIAL" | "FULL";
  totalLessons: number;
  completedLessons: number;
  progress: number;
}
export interface ChildLesson {
  id: string;
  kind: "TRIAL" | "REGULAR" | "ONCE";
  courseId: string;
  courseTitle: string;
  teacher: string;
  date: string;
  startMin: number;
  durationMin?: number;
  /** The parent asked to move this lesson; waiting for the teacher or a manager. */
  pendingMove?: { id: string; date: string; startMin: number } | null;
}

export interface RescheduleOptions {
  booking: { id: string; course: string; teacher: string; date: string; startMin: number; durationMin: number };
  pending: { id: string; date: string; startMin: number } | null;
  days: { date: string; starts: number[] }[];
}
export const fetchRescheduleOptions = (childId: string, bookingId: string) =>
  api
    .get<RescheduleOptions>(`/api/me/children/${childId}/reschedule-options`, { params: { bookingId } })
    .then((r) => r.data);
export const requestReschedule = (
  childId: string,
  body: { bookingId: string; fromDate: string; toDate: string; toStartMin: number; note?: string },
) => api.post(`/api/me/children/${childId}/reschedule`, body).then((r) => r.data);
export const cancelReschedule = (id: string) => api.delete(`/api/me/reschedule/${id}`).then((r) => r.data);
export interface ChildFeedback {
  id: string;
  title: string;
  grade: number;
  maxGrade: number;
  comment: string | null;
  reviewedAt: string;
}
export interface ChildDetail {
  student: { id: string; name: string; surname: string; level: number; coins: number; avatar: string | null; system?: { star: string; backdrop: string } };
  streak: number;
  lessonsRemaining: number;
  payState: "OK" | "LOW" | "UNPAID" | "NONE";
  courses: ChildCourse[];
  upcomingLessons: ChildLesson[];
  achievements: { earned: number; total: number; items: { id: string; name: string; icon: string | null }[] };
  projects: { id: string; title: string; description: string | null; linkUrl: string | null; fileName: string | null; fileUrl: string | null; previewUrl?: string | null; planetType?: string | null; colorFrom?: string | null; colorTo?: string | null; showcase?: "NONE" | "PENDING" | "APPROVED" | "REJECTED"; showcaseNote?: string | null; createdAt: string }[];
  feedback: ChildFeedback[];
}

export const fetchMyChildren = () => api.get<ChildSummary[]>("/api/me/children").then((r) => r.data);
export const fetchChild = (id: string) => api.get<ChildDetail>(`/api/me/children/${id}`).then((r) => r.data);
/** Parent asks the school to renew (no online payment yet): goes to the manager as a task. */
export const requestRenewal = (id: string, message?: string) =>
  api.post<{ ok: boolean; alreadyRequested: boolean }>(`/api/me/children/${id}/renew`, { message }).then((r) => r.data);
