import api from "@/api";

export interface MyProject {
  id: string;
  title: string;
  description: string | null;
  linkUrl: string | null;
  fileName: string | null;
  fileUrl: string | null;
  planetType: string | null;
  colorFrom: string | null;
  colorTo: string | null;
  createdAt: string;
}

export const fetchMyProjects = () => api.get<MyProject[]>("/api/projects").then((r) => r.data);

export const createProject = (data: {
  title: string;
  description?: string;
  linkUrl?: string;
  file?: File | null;
}) => {
  const fd = new FormData();
  fd.append("title", data.title);
  if (data.description) fd.append("description", data.description);
  if (data.linkUrl) fd.append("linkUrl", data.linkUrl);
  if (data.file) fd.append("file", data.file);
  return api.post("/api/projects", fd).then((r) => r.data);
};

export interface PlanetStyle {
  planetType: string;
  colorFrom: string;
  colorTo: string;
}

/** Planet types the student can use + where the locked ones are obtained. */
export interface PlanetSkinsInfo {
  owned: string[];
  sources: Record<string, { shop?: { itemId: string; cost: number }; achievement?: string; achievementHint?: string | null }>;
  system: SystemStyle;
}

/** «Моя система»: star style + backdrop keys. */
export interface SystemStyle {
  star: string;
  backdrop: string;
}
export const setSystemStyle = (s: SystemStyle) => api.put<SystemStyle>("/api/projects/system", s).then((r) => r.data);

export const fetchPlanetSkins = () => api.get<PlanetSkinsInfo>("/api/projects/planet-skins").then((r) => r.data);
export const setProjectPlanet = (id: string, style: PlanetStyle) =>
  api.patch(`/api/projects/${id}/planet`, style).then((r) => r.data);

export const deleteProject = (id: string) => api.delete(`/api/projects/${id}`).then((r) => r.data);
