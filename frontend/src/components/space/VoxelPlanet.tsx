import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { DEFAULT_FROM, DEFAULT_TO, mix, parseHex, seededRandom, type RGB } from "./PixelPlanet";

/**
 * Voxel planet: a body made of small cubes that spins around its own tilted axis, drawn on a
 * 2D canvas — no WebGL, no 3D library.
 *
 * `type` picks the look (lib/planetSkins.ts: classic, ringed, ice, gas, moon, lava, crystal,
 * cube, plus "star" for the centre of a system); `from`/`to` colour any type. Everything else
 * (bands, craters, crystal spots, axial tilt, speed) comes from the seed, so the same planet
 * looks the same everywhere. With no type the look follows the seed the way the old flat
 * planets did (ring or not), so existing courses and projects keep their character.
 *
 * Rendering: only surface voxels are kept, each with a mask of its exposed faces. Every frame
 * the voxels are rotated, sorted back-to-front and the faces turned towards the viewer are
 * filled as parallelograms, shaded by a fixed light (glowing voxels are not shaded).
 * A few hundred voxels → well under a millisecond. The loop pauses off-screen / in a background
 * tab; with reduced motion one still frame is drawn.
 */

const R = 6; // planet radius in voxels
const RING_IN = R + 2;
const RING_OUT = R + 4.6;

// Face normals and the two edge directions spanning each face.
const FACES: { n: [number, number, number]; u: 0 | 1 | 2; v: 0 | 1 | 2 }[] = [
  { n: [1, 0, 0], u: 1, v: 2 },
  { n: [-1, 0, 0], u: 1, v: 2 },
  { n: [0, 1, 0], u: 0, v: 2 },
  { n: [0, -1, 0], u: 0, v: 2 },
  { n: [0, 0, 1], u: 0, v: 1 },
  { n: [0, 0, -1], u: 0, v: 1 },
];

interface Voxel {
  p: [number, number, number];
  col: RGB;
  glow: boolean; // self-lit: lava, crystals, stars
  faces: number; // bit i set → face i is exposed
}

interface Model {
  voxels: Voxel[];
  extent: number; // half-size in voxels, for fitting into the canvas
  tiltZ: number; // axial tilt
  spin: number; // seconds per revolution
}

/** Small integer hash → [0,1), for per-voxel speckle. */
const hash3 = (x: number, y: number, z: number, salt: number) => {
  let h = Math.imul(x * 374761393 + y * 668265263 + z * 2147483647 + salt * 1274126177, 1);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const WHITE: RGB = [255, 255, 255];
const NIGHT: RGB = [11, 8, 32];
// Star styles: [edge, body, core]. Keys mirror STAR_STYLES in lib/planetSkins.ts.
const STARS: Record<string, [RGB, RGB, RGB]> = {
  star: [[255, 140, 60], [255, 196, 84], [255, 244, 200]],
  "star-red": [[170, 40, 40], [235, 85, 55], [255, 170, 110]],
  "star-blue": [[55, 95, 225], [105, 165, 255], [220, 240, 255]],
  "star-white": [[160, 180, 225], [228, 236, 255], [255, 255, 255]],
  "star-violet": [[105, 55, 205], [175, 110, 255], [240, 205, 255]],
};

/** The look a planet gets when nobody chose one: ring or not, decided by the seed. */
export const defaultPlanetType = (seed: string) => (seededRandom(seed)() < 0.45 ? "ringed" : "classic");

export function buildVoxelPlanet(seed: string, from?: string | null, to?: string | null, type?: string | null): Model {
  const kind = type || defaultPlanetType(seed);
  const a = parseHex(from ?? "") ?? parseHex(DEFAULT_FROM)!;
  const b = parseHex(to ?? "") ?? parseHex(DEFAULT_TO)!;
  const rnd = seededRandom(`${seed}:vox`);
  const bandEvery = 2 + Math.floor(rnd() * 2);
  const bandShift = Math.floor(rnd() * 4);
  const bandsOn = rnd() < 0.7;
  const caps = rnd() < 0.4;
  const salt = Math.floor(rnd() * 1e6);
  const dirs = Array.from({ length: 8 }, () => {
    const t = rnd() * Math.PI * 2;
    const u = rnd() * 2 - 1;
    const s = Math.sqrt(1 - u * u);
    return [s * Math.cos(t), u, s * Math.sin(t)] as const;
  });
  const craters = dirs.slice(0, 3);
  const tiltZ = (rnd() - 0.5) * 0.7;
  const spinSec = 10 + rnd() * 8;

  const solid = new Map<string, { col: RGB; glow: boolean }>();
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const put = (x: number, y: number, z: number, col: RGB, glow = false) => solid.set(key(x, y, z), { col, glow });
  let extent = R + 1.2;

  if (kind === "cube") {
    // A cube world: grass-like top (second colour), rocky sides with strata, ore speckles.
    const H = R - 1;
    for (let x = -H; x <= H; x++)
      for (let y = -H; y <= H; y++)
        for (let z = -H; z <= H; z++) {
          if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) !== H) continue;
          const h = hash3(x, y, z, salt);
          let col = y === H ? mix(b, WHITE, h > 0.8 ? 0.2 : 0) : y >= H - 1 ? mix(b, a, 0.5) : mix(a, NIGHT, ((y + H) % 3) * 0.08);
          if (y < H - 1 && h > 0.93) col = mix(b, WHITE, 0.4);
          put(x, y, z, col, y < H - 1 && h > 0.93);
        }
    extent = H * 1.75 + 0.6;
  } else {
    const star = STARS[kind];
    const isStar = !!star;
    const r2 = (R + 0.45) ** 2;
    for (let x = -R; x <= R; x++)
      for (let y = -R; y <= R; y++)
        for (let z = -R; z <= R; z++) {
          const d2 = x * x + y * y + z * z;
          if (d2 > r2) continue;
          const d = Math.sqrt(d2) || 1;
          const h = hash3(x, y, z, salt);
          if (isStar) {
            const col = h < 0.22 ? star[0] : h > 0.8 ? star[2] : star[1];
            put(x, y, z, col, true);
            continue;
          }
          let col = a;
          let glow = false;
          if (kind === "gas") {
            const band = Math.floor((y + R + bandShift) / 2) % 4;
            col = band === 0 ? a : band === 1 ? mix(a, b, 0.5) : band === 2 ? b : mix(a, WHITE, 0.25);
            if (h < 0.12) col = mix(col, WHITE, 0.2);
          } else if (kind === "lava") {
            col = mix(NIGHT, a, h < 0.5 ? 0.35 : 0.5);
            // Cracks: a few bright seams around great circles plus random hot spots.
            const seam = Math.abs(x * dirs[3][0] + y * dirs[3][1] + z * dirs[3][2]) / d < 0.1
              || Math.abs(x * dirs[4][0] + y * dirs[4][1] + z * dirs[4][2]) / d < 0.08;
            if (seam || h > 0.9) {
              col = mix(b, [255, 230, 120], h > 0.95 ? 0.4 : 0.1);
              glow = true;
            }
          } else {
            if (bandsOn && Math.floor((y + R + bandShift) / bandEvery) % 3 === 0) col = mix(a, b, 0.6);
            if (h < 0.18) col = mix(col, b, 0.35);
            else if (h > 0.9) col = mix(col, WHITE, 0.18);
            if (kind === "ice") {
              col = mix(col, WHITE, 0.45);
              if (Math.abs(y) >= R - 2) col = mix(WHITE, b, h * 0.15);
            } else if (caps && Math.abs(y) >= R - 1) col = mix(col, WHITE, 0.55);
            for (const c of craters) {
              if ((x * c[0] + y * c[1] + z * c[2]) / d > 0.94) col = mix(col, NIGHT, kind === "ice" ? 0.15 : 0.35);
            }
          }
          put(x, y, z, col, glow);
        }

    if (kind === "ringed") {
      const ringA = mix(b, WHITE, 0.25);
      const ringB = mix(a, WHITE, 0.15);
      const lim = Math.ceil(RING_OUT);
      for (let x = -lim; x <= lim; x++)
        for (let z = -lim; z <= lim; z++) {
          const rr = Math.sqrt(x * x + z * z);
          if (rr < RING_IN || rr > RING_OUT) continue;
          put(x, 0, z, Math.floor(rr) % 2 ? ringA : ringB);
        }
      extent = RING_OUT + 0.6;
    }

    if (kind === "crystal") {
      // Crystal spires on the surface, glowing in the second colour.
      for (const c of dirs) {
        const len = 2 + Math.floor(hash3(Math.round(c[0] * 9), Math.round(c[1] * 9), 1, salt) * 3);
        for (let k = 0; k < len; k++) {
          const t = R + k;
          const px = Math.round(c[0] * t), py = Math.round(c[1] * t), pz = Math.round(c[2] * t);
          put(px, py, pz, mix(b, WHITE, 0.15 + k * 0.12), true);
        }
      }
      extent = R + 5;
    }

    if (kind === "moon") {
      // A small grey moon off to the side; it circles as the planet spins.
      const mr = 2;
      const [ox, oy, oz] = [R + 4, 1, 0];
      const moon = mix(mix(a, WHITE, 0.5), [140, 140, 150], 0.6);
      for (let x = -mr; x <= mr; x++)
        for (let y = -mr; y <= mr; y++)
          for (let z = -mr; z <= mr; z++) {
            if (x * x + y * y + z * z > (mr + 0.4) ** 2) continue;
            put(ox + x, oy + y, oz + z, hash3(x, y, z, salt + 1) > 0.7 ? mix(moon, NIGHT, 0.25) : moon);
          }
      extent = R + 7.5;
    }
  }

  const voxels: Voxel[] = [];
  for (const [k, v] of solid) {
    const [x, y, z] = k.split(",").map(Number);
    let faces = 0;
    FACES.forEach((f, i) => {
      if (!solid.has(key(x + f.n[0], y + f.n[1], z + f.n[2]))) faces |= 1 << i;
    });
    if (faces) voxels.push({ p: [x, y, z], col: v.col, glow: v.glow, faces });
  }

  return {
    voxels,
    extent,
    tiltZ: kind === "cube" ? tiltZ * 0.5 : STARS[kind] ? 0 : tiltZ,
    spin: STARS[kind] ? 40 : spinSec,
  };
}

const VIEW_TILT = 0.42; // camera looks slightly from above
const LIGHT = (() => {
  const l = [-0.55, 0.65, 0.55];
  const m = Math.hypot(l[0], l[1], l[2]);
  return l.map((v) => v / m);
})();

/** 3×3 rotation: view tilt (X) · axial tilt (Z) · spin (Y). */
function matrix(spin: number, tiltZ: number) {
  const cy = Math.cos(spin), sy = Math.sin(spin);
  const cz = Math.cos(tiltZ), sz = Math.sin(tiltZ);
  const cx = Math.cos(VIEW_TILT), sx = Math.sin(VIEW_TILT);
  // Ry
  const ry = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  // Rz
  const rz = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
  // Rx
  const rx = [1, 0, 0, 0, cx, -sx, 0, sx, cx];
  const mul = (A: number[], B: number[]) => {
    const o = new Array(9).fill(0);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) o[i * 3 + j] += A[i * 3 + k] * B[k * 3 + j];
    return o;
  };
  return mul(rx, mul(rz, ry));
}

export function drawVoxelPlanet(ctx: CanvasRenderingContext2D, model: Model, angle: number, px: number) {
  const M = matrix(angle, model.tiltZ);
  const rot = (v: readonly number[]) => [
    M[0] * v[0] + M[1] * v[1] + M[2] * v[2],
    M[3] * v[0] + M[4] * v[1] + M[5] * v[2],
    M[6] * v[0] + M[7] * v[1] + M[8] * v[2],
  ];
  const axes = [rot([1, 0, 0]), rot([0, 1, 0]), rot([0, 0, 1])];
  const faces = FACES.map((f) => {
    const n = rot(f.n);
    const shade = 0.38 + 0.72 * Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
    return { n, u: axes[f.u], v: axes[f.v], visible: n[2] > 0.001, shade };
  });

  const s = px / (2 * model.extent);
  const c = px / 2;
  const order = model.voxels
    .map((vx) => ({ vx, q: rot(vx.p) }))
    .sort((p, q) => p.q[2] - q.q[2]); // far → near

  ctx.clearRect(0, 0, px, px);
  const E = 0.53; // half-edge, slightly over 0.5 so neighbouring faces leave no hairline seams
  // Thin dark cube edges once voxels are big enough to carry them — the classic voxel look.
  const edges = s >= 5;
  if (edges) {
    ctx.lineWidth = Math.max(1, s * 0.07);
    ctx.strokeStyle = "rgb(0 0 0 / 0.2)";
    ctx.lineJoin = "round";
  }
  for (const { vx, q } of order) {
    for (let i = 0; i < 6; i++) {
      const f = faces[i];
      if (!f.visible || !(vx.faces & (1 << i))) continue;
      const cx = q[0] + f.n[0] * 0.5;
      const cy = q[1] + f.n[1] * 0.5;
      const ux = f.u[0] * E, uy = f.u[1] * E, vx2 = f.v[0] * E, vy = f.v[1] * E;
      const X = (x: number) => c + x * s;
      const Y = (y: number) => c - y * s;
      const k = vx.glow ? 1 : f.shade;
      ctx.fillStyle = `rgb(${Math.min(255, vx.col[0] * k)} ${Math.min(255, vx.col[1] * k)} ${Math.min(255, vx.col[2] * k)})`;
      ctx.beginPath();
      ctx.moveTo(X(cx - ux - vx2), Y(cy - uy - vy));
      ctx.lineTo(X(cx + ux - vx2), Y(cy + uy - vy));
      ctx.lineTo(X(cx + ux + vx2), Y(cy + uy + vy));
      ctx.lineTo(X(cx - ux + vx2), Y(cy - uy + vy));
      ctx.closePath();
      ctx.fill();
      if (edges) ctx.stroke();
    }
  }
}

interface VoxelPlanetProps {
  seed: string;
  from?: string | null;
  to?: string | null;
  /** Look: a key from lib/planetSkins.ts or "star"; empty = derived from the seed. */
  type?: string | null;
  /** Rendered size in CSS pixels. Omit to size it with className (w-20 md:w-28 …): it is measured. */
  size?: number;
  className?: string;
  title?: string;
  /** Spin around its own axis (default true; off with reduced motion). */
  spin?: boolean;
}

const VoxelPlanet = memo(({ seed, from, to, type, size, className, title, spin = true }: VoxelPlanetProps) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const model = useMemo(() => buildVoxelPlanet(seed, from, to, type), [seed, from, to, type]);
  const [measured, setMeasured] = useState(0);
  useEffect(() => {
    if (size || !ref.current) return;
    const ro = new ResizeObserver(([e]) => setMeasured(Math.round(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [size]);
  const cssSize = size ?? measured;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !cssSize) return;
    // At least 2× so each voxel gets several device pixels even on a 1× screen.
    const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
    const px = Math.round(cssSize * dpr);
    canvas.width = px;
    canvas.height = px;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    // Start angle from the seed so planets in one system don't spin in lockstep.
    const phase = seededRandom(`${seed}:phase`)() * Math.PI * 2;
    const draw = (t: number) => drawVoxelPlanet(ctx, model, phase + (t / 1000 / model.spin) * Math.PI * 2, px);

    if (!spin || reduced) {
      draw(0);
      return;
    }
    let raf = 0;
    let visible = true;
    const loop = (t: number) => {
      draw(t);
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) start();
      else stop();
    });
    io.observe(canvas);
    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVis);
    draw(performance.now());
    start();
    return () => {
      stop();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [model, cssSize, spin, reduced, seed]);

  return (
    <canvas
      ref={ref}
      className={className}
      style={size ? { width: size, height: size } : undefined}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    />
  );
});
VoxelPlanet.displayName = "VoxelPlanet";

export default VoxelPlanet;
