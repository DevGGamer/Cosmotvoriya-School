import axios, { AxiosError } from "axios";
import { API_URL } from "@/config";

// Cookie-based auth: the httpOnly session cookie is sent automatically with
// `withCredentials`. State-changing requests echo the CSRF token (double-submit).
const api = axios.create({ baseURL: API_URL, withCredentials: true });

const CSRF_COOKIE = "gcc_csrf";
const SAFE_METHODS = new Set(["get", "head", "options"]);

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
  return match ? decodeURIComponent(match[1]) : null;
}

// Deduplicate concurrent CSRF fetches into a single in-flight request.
let csrfRequest: Promise<unknown> | null = null;
async function ensureCsrfToken(): Promise<void> {
  if (readCookie(CSRF_COOKIE)) return;
  if (!csrfRequest) {
    csrfRequest = api.get("/api/auth/csrf").finally(() => {
      csrfRequest = null;
    });
  }
  await csrfRequest;
}

api.interceptors.request.use(async (config) => {
  const method = (config.method ?? "get").toLowerCase();
  if (!SAFE_METHODS.has(method)) {
    await ensureCsrfToken();
    const token = readCookie(CSRF_COOKIE);
    if (token) config.headers.set("x-csrf-token", token);
  }
  return config;
});

// 401 handling: notify the auth layer instead of a hard redirect (avoids loops).
// Auth-probe endpoints are excluded so an unauthenticated first load is silent.
type UnauthorizedHandler = () => void;
let onUnauthorized: UnauthorizedHandler | null = null;
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  onUnauthorized = handler;
}

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const url = error.config?.url ?? "";
    const isAuthProbe =
      url.includes("/api/auth/me") ||
      url.includes("/api/profile") ||
      url.includes("/api/auth/csrf");
    if (error.response?.status === 401 && !isAuthProbe) {
      onUnauthorized?.();
    }
    return Promise.reject(error);
  }
);

/** Extract a human-readable message from an API error response. */
type ApiErrorBody = {
  error?: {
    message?: string;
    code?: string;
    details?: { formErrors?: string[]; fieldErrors?: Record<string, string[] | undefined> };
  };
  detail?: string;
};

export function getApiErrorMessage(error: unknown, fallback = "Что-то пошло не так"): string {
  const e = error as AxiosError<ApiErrorBody>;
  const body = e?.response?.data;
  // A validation error names what is wrong in its details ("Пароль минимум 8 символов", "Слишком
  // простой пароль…"): show that instead of the generic "Ошибка валидации".
  const details = body?.error?.code === "VALIDATION" ? body.error.details : undefined;
  const specific =
    details?.formErrors?.[0] ?? Object.values(details?.fieldErrors ?? {}).find((m) => m?.length)?.[0];
  return specific || body?.error?.message || body?.detail || fallback;
}

export default api;
