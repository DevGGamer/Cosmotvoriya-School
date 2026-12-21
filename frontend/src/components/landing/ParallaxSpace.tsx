import { useMemo } from "react";
import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from "framer-motion";

/**
 * Page-wide parallax: three layers of square "pixel stars" behind the landing. While the
 * page scrolls, near layers move faster than far ones — a sense of flying through space.
 *
 * Cheap by design: each layer is a single div with a repeating SVG tile; only its
 * transform changes (GPU-composited), and the offset wraps at the tile height so the
 * layer never has to be as tall as the page. Static for prefers-reduced-motion.
 */

const TILE = 480;

/** Deterministic PRNG so the star field is identical on every render and visit. */
const mulberry32 = (seed: number) => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

interface Layer {
  seed: number;
  count: number;
  size: number;
  /** Fraction of scroll distance the layer moves (0 = fixed, 1 = moves with the page). */
  speed: number;
  colors: string[];
}

const LAYERS: Layer[] = [
  { seed: 7, count: 46, size: 2, speed: 0.08, colors: ["hsl(0 0% 100% / 0.35)"] },
  { seed: 21, count: 18, size: 3, speed: 0.2, colors: ["hsl(0 0% 100% / 0.55)", "hsl(258 92% 78% / 0.6)"] },
  { seed: 42, count: 7, size: 5, speed: 0.38, colors: ["hsl(258 92% 68% / 0.75)", "hsl(190 95% 55% / 0.6)"] },
];

const tileUrl = ({ seed, count, size, colors }: Layer) => {
  const rnd = mulberry32(seed);
  const rects = Array.from({ length: count }, (_, i) => {
    const x = Math.floor(rnd() * (TILE - size));
    const y = Math.floor(rnd() * (TILE - size));
    return `<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="${colors[i % colors.length]}"/>`;
  }).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${TILE}" height="${TILE}" shape-rendering="crispEdges">${rects}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
};

const StarLayer = ({ layer, scrollY, still }: { layer: Layer; scrollY: MotionValue<number>; still: boolean }) => {
  const bg = useMemo(() => tileUrl(layer), [layer]);
  const y = useTransform(scrollY, (v) => (still ? 0 : -((v * layer.speed) % TILE)));
  return (
    <motion.div
      className="absolute inset-x-0 top-0 will-change-transform"
      style={{ y, height: `calc(100vh + ${TILE}px)`, backgroundImage: bg, backgroundSize: `${TILE}px ${TILE}px` }}
    />
  );
};

const ParallaxSpace = () => {
  const { scrollY } = useScroll();
  const still = useReducedMotion() ?? false;
  return (
    <div className="fixed inset-0 -z-10 overflow-hidden pointer-events-none" aria-hidden>
      {LAYERS.map((l) => (
        <StarLayer key={l.seed} layer={l} scrollY={scrollY} still={still} />
      ))}
    </div>
  );
};

export default ParallaxSpace;
