import type { PayStatus } from "@/components/dashboard/PayBadge";
import api from "@/api";

export interface ClientParent {
  id: string;
  name: string;
  surname: string;
  phone: string | null;
  email?: string | null;
}

export interface ClientListItem {
  id: string;
  name: string;
  surname: string;
  login: string;
  phone: string | null;
  email: string | null;
  level: number;
  coins: number;
  balance: number;
  courseCount: number;
  pay: PayStatus | null;
  parents: ClientParent[];
  createdAt: string;
}

export interface ClientEnrollment {
  enrollmentId: string;
  courseId: string;
  slug: string;
  title: string;
  icon: string | null;
  colorFrom: string | null;
  colorTo: string | null;
  planetType?: string | null;
  teacher: string | null;
  access: "TRIAL" | "FULL";
  startDate: string;
  totalLessons: number;
  completedLessons: number;
  progress: number;
}

export interface ClientLesson {
  id: string;
  kind: "TRIAL" | "REGULAR" | "ONCE";
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  teacher: string;
  teacherId: string;
  date: string;
  weekday: number | null;
  startMin: number;
  durationMin: number;
}

export interface ClientProject {
  id: string;
  title: string;
  description: string | null;
  linkUrl: string | null;
  fileName: string | null;
  fileUrl: string | null;
  createdAt: string;
}

export interface Client360 {
  student: {
    id: string;
    login: string;
    name: string;
    surname: string;
    email: string | null;
    phone: string | null;
    birthDate: string | null;
    level: number;
    coins: number;
    balance: number;
    avatar: string | null;
    createdAt: string;
  };
  parents: ClientParent[];
  enrollments: ClientEnrollment[];
  upcomingLessons: ClientLesson[];
  achievements: { earned: number; total: number; items: { id: string; name: string; icon: string | null; earnedAt: string | null }[] };
  projects: ClientProject[];
  lead: { id: string; source: string | null; status: string; createdAt: string; owner: string | null } | null;
  pay: PayStatus | null;
  stats: {
    coursesActive: number;
    lessonsCompleted: number;
    streak: number;
    projectsCount: number;
    achievementsCount: number;
  };
}

export const listClients = (search?: string) =>
  api.get<ClientListItem[]>("/api/clients", { params: search ? { search } : {} }).then((r) => r.data);

export const fetchClient360 = (id: string) =>
  api.get<Client360>(`/api/clients/${id}`).then((r) => r.data);

/** «Забыли пароль?» — new password for a student/parent, shown once. */
export const resetClientPassword = (userId: string) =>
  api
    .post<{ login: string; newPassword: string }>(`/api/clients/users/${userId}/reset-password`)
    .then((r) => r.data);

export const unlockEnrollment = (enrollmentId: string) =>
  api.post(`/api/clients/enrollments/${enrollmentId}/unlock`).then((r) => r.data);

// ── Billing: packages / payments / attendance ──
export type PaymentMethod = "CASH" | "CARD" | "TRANSFER" | "ONLINE" | "OTHER";
export type AttendanceStatus = "ATTENDED" | "MISSED" | "CANCELLED";

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Наличные",
  CARD: "Карта",
  TRANSFER: "Перевод",
  ONLINE: "Онлайн",
  OTHER: "Другое",
};
export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  ATTENDED: "Проведено",
  MISSED: "Пропуск",
  CANCELLED: "Отменено",
};

export interface ClientPackage {
  id: string;
  courseTitle: string | null;
  totalLessons: number;
  usedLessons: number;
  remaining: number;
  pricePaid: number;
  note: string | null;
  createdAt: string;
}
export interface ClientPayment {
  id: string;
  amount: number;
  method: PaymentMethod;
  purpose: string | null;
  createdAt: string;
}
export interface ClientAttendance {
  id: string;
  courseTitle: string | null;
  date: string;
  status: AttendanceStatus;
  note: string | null;
}
export interface ClientBilling {
  packages: ClientPackage[];
  payments: ClientPayment[];
  attendance: ClientAttendance[];
  summary: { totalPaid: number; attended: number; missed: number; lessonsRemaining: number; activePackages: number };
}

export const fetchClientBilling = (id: string) =>
  api.get<ClientBilling>(`/api/clients/${id}/billing`).then((r) => r.data);

export const addClientPackage = (
  id: string,
  data: { courseId?: string; totalLessons: number; pricePaid?: number; method?: PaymentMethod; note?: string },
) => api.post(`/api/clients/${id}/packages`, data).then((r) => r.data);
export const deleteClientPackage = (pkgId: string) =>
  api.delete(`/api/clients/packages/${pkgId}`).then((r) => r.data);

export const addClientPayment = (
  id: string,
  data: { amount: number; method?: PaymentMethod; purpose?: string },
) => api.post(`/api/clients/${id}/payments`, data).then((r) => r.data);
export const deleteClientPayment = (payId: string) =>
  api.delete(`/api/clients/payments/${payId}`).then((r) => r.data);

export const addClientAttendance = (
  id: string,
  data: { date: string; status?: AttendanceStatus; courseId?: string; note?: string },
) => api.post(`/api/clients/${id}/attendance`, data).then((r) => r.data);
export const deleteClientAttendance = (attId: string) =>
  api.delete(`/api/clients/attendance/${attId}`).then((r) => r.data);

// ── Messages / communication log ──
export type MessageChannel = "EMAIL" | "TELEGRAM" | "SMS" | "CALL" | "NOTE";
export const MESSAGE_CHANNEL_LABELS: Record<MessageChannel, string> = {
  EMAIL: "Email",
  TELEGRAM: "Telegram",
  SMS: "SMS",
  CALL: "Звонок",
  NOTE: "Заметка",
};
export interface ClientMessage {
  id: string;
  channel: MessageChannel;
  subject: string | null;
  body: string;
  toAddress: string | null;
  delivered: boolean;
  createdAt: string;
}
export interface SendMessageResult {
  ok: boolean;
  delivered: boolean;
  mailerConfigured: boolean;
  telegramEnabled?: boolean;
}
export const fetchClientMessages = (id: string) =>
  api.get<ClientMessage[]>(`/api/clients/${id}/messages`).then((r) => r.data);
export const sendClientMessage = (
  id: string,
  data: { channel?: MessageChannel; subject?: string; body: string; toAddress?: string },
) => api.post<SendMessageResult>(`/api/clients/${id}/messages`, data).then((r) => r.data);
export interface MessageDraft {
  label: string;
  subject: string;
  body: string;
}
/** Ready letter drafts assembled from the client's data (after the trial, the week). */
export const fetchMessageDrafts = (id: string) =>
  api.get<MessageDraft[]>(`/api/clients/${id}/drafts`).then((r) => r.data);
export const deleteClientMessage = (msgId: string) =>
  api.delete(`/api/clients/messages/${msgId}`).then((r) => r.data);
