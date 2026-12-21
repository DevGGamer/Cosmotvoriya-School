/**
 * Shared helpers for the planets of Космотвория (drawn by VoxelPlanet): the seeded random
 * generator, default colours and colour maths. Deterministic: the same seed (course slug,
 * project id) always gives the same numbers, so a planet looks the same everywhere.
 */

export const DEFAULT_FROM = "#9a6cf6"; // ≈ --primary
export const DEFAULT_TO = "#2fd3f5"; // ≈ --secondary

/** Pleasant colour pairs for planets that have no colours of their own (a child's projects). */
const PAIRS: Array<[string, string]> = [
  ["#9a6cf6", "#2fd3f5"],
  ["#f0607e", "#ffb347"],
  ["#36c98e", "#2fd3f5"],
  ["#ffb347", "#f0607e"],
  ["#4f8df7", "#9a6cf6"],
  ["#e45fd0", "#9a6cf6"],
  ["#2fd3f5", "#36c98e"],
  ["#f7d154", "#36c98e"],
];

/** Deterministic colours for a seed (stable across renders and devices). */
export const seedColors = (seed: string): [string, string] => PAIRS[Math.floor(seededRandom(`${seed}:c`)() * PAIRS.length)];

const hashSeed = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

export const seededRandom = (seed: string) => {
  let t = hashSeed(seed);
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
};

export type RGB = [number, number, number];
export const parseHex = (hex: string): RGB | null => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as RGB;
