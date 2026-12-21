import api from "@/api";

// ── Leads ──
export interface LeadPayload {
  name: string;
  phone?: string;
  email?: string;
  childName?: string;
  childAge?: number | null;
  message?: string;
  courseSlug?: string;
  /** Explicit consent to personal-data processing (152-ФЗ); the API rejects a lead without it. */
  consent: true;
  website?: string; // honeypot
}

export type LeadStatus =
  | "NEW"
  | "CONTACTED"
  | "TRIAL_BOOKED"
  | "TRIAL_DONE"
  | "TRIAL_MISSED"
  | "ACCOUNT_CREATED"
  | "CONVERTED"
  | "REJECTED";
export type TrialOutcome = "PENDING" | "ATTENDED" | "MISSED";
export interface LeadOwner {
  id: string;
  name: string;
  surname: string;
}
export interface LeadTask {
  id: string;
  title: string;
  dueAt: string | null;
  done: boolean;
}
export interface LeadNote {
  id: string;
  authorName: string;
  text: string;
  createdAt: string;
}
export interface Lead {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  childName: string | null;
  childAge: number | null;
  message: string | null;
  courseSlug: string | null;
  source: string | null;
  status: LeadStatus;
  read: boolean;
  studentId: string | null;
  parentId: string | null;
  ownerId: string | null;
  owner: LeadOwner | null;
  nextTask?: LeadTask | null;
  noteCount?: number;
  /** Days without a move (no open task, nothing happened) — set only when the lead has stalled. */
  stuckDays?: number | null;
  createdAt: string;
}
export interface LeadTrial {
  outcome: TrialOutcome;
  feedback: string | null;
  date: string | null;
  startMin: number;
  teacher: string | null;
}
export interface LeadDetail extends Lead {
  notes: LeadNote[];
  tasks: LeadTask[];
  trial?: LeadTrial | null;
}

export const submitLead = (data: LeadPayload) =>
  api.post("/api/public/leads", data).then((r) => r.data);

export const fetchLeads = () => api.get<Lead[]>("/api/leads").then((r) => r.data);

export const updateLead = (
  id: string,
  data: { read?: boolean; status?: string; ownerId?: string | null; source?: string },
) => api.patch(`/api/leads/${id}`, data).then((r) => r.data);

export const deleteLead = (id: string) => api.delete(`/api/leads/${id}`).then((r) => r.data);

export const fetchLead = (id: string) => api.get<LeadDetail>(`/api/leads/${id}`).then((r) => r.data);
export const fetchLeadOwners = () => api.get<LeadOwner[]>("/api/leads/owners").then((r) => r.data);
export const addLeadNote = (leadId: string, text: string) =>
  api.post(`/api/leads/${leadId}/notes`, { text }).then((r) => r.data);
export const deleteLeadNote = (id: string) => api.delete(`/api/leads/notes/${id}`).then((r) => r.data);
export const addLeadTask = (leadId: string, title: string, dueAt?: string | null) =>
  api.post(`/api/leads/${leadId}/tasks`, { title, dueAt: dueAt || null }).then((r) => r.data);
export const setLeadTaskDone = (id: string, done: boolean) =>
  api.patch(`/api/leads/tasks/${id}`, { done }).then((r) => r.data);
export const deleteLeadTask = (id: string) => api.delete(`/api/leads/tasks/${id}`).then((r) => r.data);

export interface ConvertResult {
  student: { login: string; password: string; name: string };
  parent?: { login: string; password: string; name: string };
  trialBooked?: boolean;
  /** Letter with the logins to the parent: sent, or why not. Absent when the manager chose not to send. */
  access?: { sent: boolean; to: string | null; reason?: "no_email" | "no_smtp" | "failed" };
}
export const convertLead = (id: string, data: Record<string, unknown>) =>
  api.post<ConvertResult>(`/api/leads/${id}/convert`, data).then((r) => r.data);

// ── Landing content ──
export type LandingContent = Record<string, any>;

export const fetchPublicLanding = () =>
  api.get<LandingContent>("/api/public/landing").then((r) => r.data);

export interface LandingSection {
  id: string;
  key: string;
  content: any;
  visible: boolean;
  order: number;
  updatedAt: string;
}

export const fetchLandingSections = () =>
  api.get<LandingSection[]>("/api/landing").then((r) => r.data);

export const saveLandingSection = (key: string, content: any) =>
  api.put(`/api/landing/${key}`, { content }).then((r) => r.data);

// ── Public courses (marketing facet) ──
export interface PublicCourse {
  id: string;
  slug: string;
  title: string;
  description: string;
  ageRange: string | null;
  difficulty: string | null;
  durationText: string | null;
  icon: string | null;
  colorFrom: string | null;
  colorTo: string | null;
  planetType?: string | null;
  isFeatured: boolean;
  rating: number | null;
  skills: string[];
}

export interface PublicCourseDetail extends PublicCourse {
  importance?: string | null;
  skillsGained: { category: string; items: string[] }[];
  outcomes: string[];
  projectsShowcase: { title: string; description: string }[];
  instructorsShowcase: { name: string; role: string; experience?: string }[];
  modules: { id: string; title: string; skills: string[]; lessonCount: number }[];
}

export const fetchPublicCourses = () =>
  api.get<PublicCourse[]>("/api/public/courses").then((r) => r.data);

export const fetchPublicCourse = (slug: string) =>
  api.get<PublicCourseDetail>(`/api/public/courses/${slug}`).then((r) => r.data);
