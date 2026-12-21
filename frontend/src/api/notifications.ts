import api from "@/api";

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  createdAt: string;
}

export const fetchNotifications = () =>
  api.get<AppNotification[]>("/api/notifications").then((r) => r.data);
export const fetchUnreadCount = () =>
  api.get<{ count: number }>("/api/notifications/unread-count").then((r) => r.data.count);
export const markNotificationRead = (id: string) =>
  api.post(`/api/notifications/${id}/read`).then((r) => r.data);
export const markAllNotificationsRead = () =>
  api.post("/api/notifications/read-all").then((r) => r.data);
