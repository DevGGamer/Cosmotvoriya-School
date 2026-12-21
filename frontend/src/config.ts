// Empty (default) = same origin: nginx (docker) or the Vite dev proxy forwards /api to
// the backend. Set VITE_API_URL only when the API lives on a separate domain.
export const API_URL: string = import.meta.env.VITE_API_URL ?? "";
