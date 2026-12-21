import type React from "react";

/**
 * Planet looks (types). Keys mirror server/src/config/planetSkins.ts; the shapes themselves
 * are built in components/space/VoxelPlanet.tsx. Colours are separate and work with any type.
 */
export const PLANET_SKINS = [
  { key: "classic", label: "Классика", hint: "Полосы и кратеры", free: true },
  { key: "ringed", label: "С кольцом", hint: "Кольцо вокруг планеты", free: true },
  { key: "ice", label: "Ледяная", hint: "Полярные шапки и лёд", free: true },
  { key: "gas", label: "Газовый гигант", hint: "Яркие облачные пояса", free: true },
  { key: "moon", label: "Со спутником", hint: "Рядом летает луна", free: false },
  { key: "lava", label: "Лавовая", hint: "Светящиеся трещины", free: false },
  { key: "crystal", label: "Кристальная", hint: "Растут кристаллы", free: false },
  { key: "cube", label: "Куб", hint: "Кубический мир", free: false },
] as const;

export type PlanetSkin = (typeof PLANET_SKINS)[number]["key"];

/**
 * «Моя система»: the star in the middle and the backdrop. Fixed looks without colour editing;
 * only the first of each is free, the rest come from the shop or achievements. Keys mirror
 * STAR_STYLES / BACKDROPS in server/src/config/planetSkins.ts.
 */
export const STAR_STYLES = [
  { key: "star", label: "Солнце", hint: "Тёплая жёлтая звезда", free: true, halo: "255 211 107", scale: 1 },
  { key: "star-red", label: "Красный гигант", hint: "Огромная и тёплая", free: false, halo: "255 110 80", scale: 1.2 },
  { key: "star-blue", label: "Голубая звезда", hint: "Горячая и яркая", free: false, halo: "120 175 255", scale: 1 },
  { key: "star-white", label: "Белый карлик", hint: "Маленькая и яркая", free: false, halo: "225 235 255", scale: 0.75 },
  { key: "star-violet", label: "Фиолетовая звезда", hint: "Редкая и загадочная", free: false, halo: "190 120 255", scale: 1.05 },
] as const;

export const BACKDROPS = [
  { key: "bg-space", label: "Космос", hint: "Обычный фон", free: true },
  { key: "bg-nebula", label: "Туманность", hint: "Розово-фиолетовые облака", free: false },
  { key: "bg-aurora", label: "Северное сияние", hint: "Зелёные и голубые сполохи", free: false },
  { key: "bg-deep", label: "Глубокий космос", hint: "Тысячи далёких звёзд", free: false },
  { key: "bg-galaxy", label: "Галактика", hint: "Спиральный вихрь", free: false },
] as const;

/** CSS background of a backdrop (layered gradients, no images). */
export const BACKDROP_STYLE: Record<string, React.CSSProperties> = {
  "bg-space": {},
  "bg-nebula": {
    backgroundImage:
      "radial-gradient(ellipse 45% 55% at 22% 35%, rgb(228 95 208 / 0.38), transparent 70%), radial-gradient(ellipse 50% 60% at 78% 65%, rgb(154 108 246 / 0.42), transparent 70%), radial-gradient(ellipse 35% 30% at 60% 15%, rgb(240 96 126 / 0.25), transparent 70%)",
  },
  "bg-aurora": {
    backgroundImage:
      "radial-gradient(ellipse 70% 45% at 50% 0%, rgb(54 201 142 / 0.35), transparent 70%), linear-gradient(165deg, transparent 15%, rgb(54 201 142 / 0.22) 35%, rgb(47 211 245 / 0.2) 50%, transparent 70%)",
  },
  "bg-deep": {
    backgroundColor: "rgb(4 3 12)",
    backgroundImage:
      "radial-gradient(circle at 20px 30px, rgb(255 255 255 / 0.9) 1px, transparent 1.6px), radial-gradient(circle at 90px 110px, rgb(255 255 255 / 0.6) 1px, transparent 1.6px), radial-gradient(circle at 140px 50px, rgb(170 200 255 / 0.8) 1px, transparent 1.6px), radial-gradient(circle at 60px 150px, rgb(255 255 255 / 0.5) 0.8px, transparent 1.4px), radial-gradient(circle at 160px 160px, rgb(255 220 180 / 0.7) 1px, transparent 1.6px)",
    backgroundSize: "180px 180px",
  },
  "bg-galaxy": {
    backgroundImage:
      "radial-gradient(ellipse 60% 55% at 50% 50%, transparent 20%, rgb(11 8 32) 85%), radial-gradient(circle at 50% 50%, rgb(255 211 107 / 0.3), transparent 25%), conic-gradient(from 30deg at 50% 50%, rgb(154 108 246 / 0.45), rgb(47 211 245 / 0.3), rgb(228 95 208 / 0.4), rgb(154 108 246 / 0.2), rgb(47 211 245 / 0.35), rgb(154 108 246 / 0.45))",
  },
};

export const STAR_OF = (key?: string | null) => STAR_STYLES.find((s) => s.key === key) ?? STAR_STYLES[0];

export const PLANET_SKIN_LABEL: Record<string, string> = Object.fromEntries(
  [...PLANET_SKINS, ...STAR_STYLES, ...BACKDROPS].map((s) => [s.key, s.label]),
);

/** What a reward key is, for the shop and the admin pages. */
export const skinKind = (key: string) => (key.startsWith("star") ? "star" : key.startsWith("bg-") ? "backdrop" : "planet");
export const SKIN_KIND_LABEL = { planet: "Вид планеты", star: "Звезда системы", backdrop: "Фон системы" } as const;

/** Locked rewards grouped for admin selects. */
export const REWARD_GROUPS = [
  { label: "Вид планеты", items: PLANET_SKINS.filter((s) => !s.free) },
  { label: "Звезда системы", items: STAR_STYLES.filter((s) => !s.free) },
  { label: "Фон системы", items: BACKDROPS.filter((s) => !s.free) },
];

/** Ready-made colour pairs for the editor (the same pairs projects get by default). */
export const PLANET_PALETTE: Array<[string, string]> = [
  ["#9a6cf6", "#2fd3f5"],
  ["#f0607e", "#ffb347"],
  ["#36c98e", "#2fd3f5"],
  ["#ffb347", "#f0607e"],
  ["#4f8df7", "#9a6cf6"],
  ["#e45fd0", "#9a6cf6"],
  ["#2fd3f5", "#36c98e"],
  ["#f7d154", "#36c98e"],
  ["#8a5a3c", "#d9a05b"],
  ["#d7e3f4", "#6fa8dc"],
];
