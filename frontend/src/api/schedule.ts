import api from "@/api";
import { API_URL } from "@/config";

export interface Slot {
  id?: string;
  weekday: number; // 0=Пн..6=Вс
  startMin: number;
  endMin: number;
}
export interface Booking {
  id: string;
  kind: "TRIAL" | "REGULAR" | "ONCE";
  /** REGULAR: dates in the shown week when the lesson does not happen (moved). */
  skipDates?: string[];
  weekday: number | null;
  date: string | null; // YYYY-MM-DD
  startMin: number;
  durationMin: number;
  seriesId: string | null;
  course: {
    id: string;
    slug: string;
    title: string;
    icon: string | null;
    colorFrom?: string | null;
    colorTo?: string | null;
    planetType?: string | null;
  };
  teacher: { id: string; name: string; surname: string; meetingUrl?: string | null };
  student: { id: string; name: string; surname: string };
}
export interface WeekData {
  slots: Slot[];
  bookings: Booking[];
  needTeacher: boolean;
}
export interface Brief {
  id: string;
  name: string;
  surname: string;
}

export const getWeek = (week: string, teacherId?: string) =>
  api.get<WeekData>("/api/schedule", { params: { week, ...(teacherId ? { teacherId } : {}) } }).then((r) => r.data);

export const getMyAvailability = () => api.get<Slot[]>("/api/schedule/availability").then((r) => r.data);
export const setMyAvailability = (slots: Slot[]) =>
  api.put("/api/schedule/availability", { slots }).then((r) => r.data);
export const getTeacherAvailability = (id: string) =>
  api.get<Slot[]>(`/api/schedule/availability/${id}`).then((r) => r.data);

export interface DayTeacherAvailability {
  teacher: { id: string; name: string; surname: string; meetingUrl: string | null };
  ranges: { startMin: number; endMin: number }[];
  freeStarts: number[];
}
export const fetchDayAvailability = (date: string, durationMin = 60) =>
  api
    .get<DayTeacherAvailability[]>("/api/schedule/day-availability", { params: { date, durationMin } })
    .then((r) => r.data);

export const listScheduleTeachers = () => api.get<Brief[]>("/api/schedule/teachers").then((r) => r.data);
export const listScheduleStudents = () => api.get<Brief[]>("/api/schedule/students").then((r) => r.data);

export type TrialOutcome = "PENDING" | "ATTENDED" | "MISSED";
export interface TeacherTrial {
  id: string;
  date: string | null;
  startMin: number;
  durationMin: number;
  outcome: TrialOutcome;
  feedback: string | null;
  course: { id: string; title: string; icon: string | null };
  student: { id: string; name: string; surname: string };
}
export const fetchTeacherTrials = () =>
  api.get<TeacherTrial[]>("/api/schedule/trials").then((r) => r.data);
export const setTrialOutcome = (bookingId: string, data: { outcome: "ATTENDED" | "MISSED"; feedback?: string }) =>
  api.post(`/api/schedule/bookings/${bookingId}/trial-outcome`, data).then((r) => r.data);

export const createBooking = (data: Record<string, unknown>) =>
  api.post("/api/schedule/bookings", data).then((r) => r.data);
export const updateBooking = (id: string, data: Record<string, unknown>) =>
  api.patch(`/api/schedule/bookings/${id}`, data).then((r) => r.data);
export const deleteBooking = (id: string) => api.delete(`/api/schedule/bookings/${id}`).then((r) => r.data);

// Private iCal subscription URL (for Google/Apple/Outlook Calendar).
export const getCalendarToken = () =>
  api.get<{ token: string }>("/api/schedule/ical").then((r) => r.data.token);
// New private link — the old one stops working (e.g. it was shared by mistake).
export const rotateCalendarToken = () =>
  api.post<{ token: string }>("/api/schedule/ical/rotate").then((r) => r.data.token);
// Absolute URL: calendar apps (Google/Apple/Outlook) subscribe to it from outside the SPA.
export const calendarFeedUrl = (token: string) =>
  `${API_URL || window.location.origin}/api/calendar/${token}.ics`;

// ── helpers ──
export const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
export const minToHHMM = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Monday (local) of the week containing `d`, as a Date at 00:00. */
export const mondayOf = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
};
export const toISODate = (d: Date) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};
/** Weekday (Пн=0..Вс=6) of a YYYY-MM-DD string. */
export const weekdayOfISO = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  return (d.getDay() + 6) % 7;
};

/** A ready trial option: teacher + date + time, with why it was suggested. */
export interface TrialOption {
  teacherId: string;
  teacherName: string;
  date: string;
  startMin: number;
  reasons: string[];
}
export const fetchTrialSuggestions = (courseId: string, durationMin = 60) =>
  api
    .get<TrialOption[]>("/api/schedule/trial-suggestions", { params: { courseId, durationMin } })
    .then((r) => r.data);

/** A parent's request to move one lesson, waiting for the teacher or a manager. */
export interface RescheduleRequestItem {
  id: string;
  student: { id: string; name: string };
  teacher: string;
  course: string;
  kind: string;
  from: { date: string; startMin: number };
  to: { date: string; startMin: number };
  durationMin: number;
  note: string | null;
  createdAt: string;
}
export const fetchRescheduleRequests = () =>
  api.get<RescheduleRequestItem[]>("/api/schedule/reschedule-requests").then((r) => r.data);
export const decideRescheduleRequest = (id: string, approve: boolean) =>
  api.post(`/api/schedule/reschedule-requests/${id}/${approve ? "approve" : "decline"}`).then((r) => r.data);
