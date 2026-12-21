import api from "@/api";

export interface TelegramStatus {
  enabled: boolean;
  botUsername: string | null;
  connected: boolean;
  username: string | null;
  topics: string[];
  available: { key: string; label: string }[];
  shouldPrompt: boolean;
}

export const fetchTelegram = () => api.get<TelegramStatus>("/api/telegram").then((r) => r.data);
export const connectTelegram = (topics: string[]) =>
  api.post<{ url: string; expiresInMin: number }>("/api/telegram/connect", { topics }).then((r) => r.data);
export const setTelegramTopics = (topics: string[]) => api.put("/api/telegram/topics", { topics }).then((r) => r.data);
export const telegramPrompted = () => api.post("/api/telegram/prompted").then((r) => r.data);
export const disconnectTelegram = () => api.delete("/api/telegram").then((r) => r.data);
