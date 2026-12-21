import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BACKDROP_STYLE, STAR_OF } from "@/lib/planetSkins";
import { Link } from "react-router-dom";
import { useReducedMotion } from "framer-motion";
import { seededRandom } from "./PixelPlanet";
import VoxelPlanet from "./VoxelPlanet";
import { cn } from "@/lib/utils";

/**
 * Animated star system: planets orbit a central star on visible elliptical orbits, so it reads
 * at a glance as "these worlds belong to one system". Used for the courses of Космотвория
 * (landing) and for a child's own projects («Моя система»).
 *
 * Performance: one requestAnimationFrame loop writes transforms straight to the planet nodes
 * (no React re-render per frame); it pauses when the system is off-screen or the tab is hidden.
 * prefers-reduced-motion → planets stay still at their starting positions.
 */

export interface SystemBody {
  id: string;
  label?: string;
  seed: string;
  from?: string | null;
  to?: string | null;
  /** Planet look (lib/planetSkins.ts); empty = derived from the seed. */
  type?: string | null;
  /** Internal route to open on click. */
  href?: string;
  /** Or a handler to call on click (opens a window, say). */
  onSelect?: () => void;
}

interface PlanetSystemProps {
  bodies: SystemBody[];
  /** The star in the middle (defaults to a voxel sun). */
  center?: ReactNode;
  centerLabel?: string;
  /** Star style key (lib/planetSkins STAR_STYLES); default sun. */
  star?: string | null;
  /** Backdrop key (lib/planetSkins BACKDROPS); default none. */
  backdrop?: string | null;
  className?: string;
  /** Seconds for the innermost orbit; outer orbits are slower. */
  period?: number;
  /** Show planet names under the planets (hidden automatically on narrow screens). */
  showLabels?: boolean;
}

const MAX_ORBITS = 5;
const FLATTEN = 0.4; // orbit height / width — the "looking at it from above at an angle" view

interface Placed extends SystemBody {
  orbit: number;
  phase: number;
}

const PlanetSystem = ({ bodies, center, centerLabel, star, backdrop, className, period = 22, showLabels = true }: PlanetSystemProps) => {
  const starStyle = STAR_OF(star);
  const boxRef = useRef<HTMLDivElement>(null);
  const nodes = useRef<Map<string, HTMLElement>>(new Map());
  const [width, setWidth] = useState(0);
  const still = useReducedMotion() ?? false;

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const orbitCount = Math.max(1, Math.min(bodies.length, MAX_ORBITS));
  const placed: Placed[] = useMemo(() => {
    const perOrbit = Math.ceil(bodies.length / orbitCount);
    return bodies.map((b, i) => {
      const orbit = i % orbitCount;
      const slot = Math.floor(i / orbitCount);
      const phase = seededRandom(b.seed)() * Math.PI * 2 * 0.25 + (slot * Math.PI * 2) / perOrbit + orbit * 1.3;
      return { ...b, orbit, phase };
    });
  }, [bodies, orbitCount]);

  // Geometry derived from the measured width.
  const h = Math.max(240, width * 0.56);
  const cx = width / 2;
  const cy = h / 2;
  const inner = width * 0.24;
  const outer = Math.min(width * 0.46, (h / 2 - 34) / FLATTEN);
  const radius = (o: number) => (orbitCount === 1 ? (inner + outer) / 2 : inner + ((outer - inner) * o) / (orbitCount - 1));
  // Voxel planets need a bit more room than flat ones to read as 3D.
  const size = Math.round(Math.max(40, Math.min(84, width * 0.085)));
  const labels = showLabels && width >= 520;
  const starSize = Math.round(Math.max(56, Math.min(104, width * 0.11)) * starStyle.scale);

  useEffect(() => {
    if (!width) return;
    let raf = 0;
    let visible = true;
    const t0 = performance.now();

    const place = (now: number) => {
      const t = (now - t0) / 1000;
      for (const p of placed) {
        const el = nodes.current.get(p.id);
        if (!el) continue;
        const a = radius(p.orbit);
        const orbitPeriod = period * Math.pow(a / inner, 1.2);
        const ang = p.phase + (still ? 0 : (t / orbitPeriod) * Math.PI * 2);
        const x = cx + a * Math.cos(ang);
        const y = cy + a * FLATTEN * Math.sin(ang);
        const depth = (Math.sin(ang) + 1) / 2; // 0 = behind the star, 1 = in front
        el.style.transform = `translate3d(${x - size / 2}px, ${y - size / 2}px, 0) scale(${0.8 + depth * 0.35})`;
        el.style.zIndex = depth > 0.5 ? "30" : "10";
        el.style.opacity = String(0.7 + depth * 0.3);
      }
    };

    const loop = (now: number) => {
      place(now);
      if (visible && !still) raf = requestAnimationFrame(loop);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(loop);
    };

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting && !document.hidden;
      if (visible) start();
    });
    if (boxRef.current) io.observe(boxRef.current);
    const onVis = () => {
      visible = !document.hidden;
      if (visible) start();
    };
    document.addEventListener("visibilitychange", onVis);
    place(t0);
    start();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
    // radius() depends only on the values listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, placed, still, period, size, orbitCount]);

  return (
    <div
      ref={boxRef}
      className={cn("relative w-full select-none", backdrop && backdrop !== "bg-space" && "rounded-xl", className)}
      style={{ height: width ? h : 260, ...(backdrop ? BACKDROP_STYLE[backdrop] : {}) }}
    >
      {width > 0 && (
        <>
          {/* orbits */}
          <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden>
            {Array.from({ length: orbitCount }, (_, o) => (
              <ellipse
                key={o}
                cx={cx}
                cy={cy}
                rx={radius(o)}
                ry={radius(o) * FLATTEN}
                fill="none"
                stroke="hsl(var(--primary) / 0.45)"
                strokeWidth={1}
                strokeDasharray="4 5"
              />
            ))}
          </svg>

          {/* star */}
          <div
            className="absolute z-20 flex flex-col items-center pointer-events-none"
            style={{ left: cx, top: cy, transform: "translate(-50%, -50%)" }}
          >
            <div className="relative">
              <div
                className="absolute inset-0 -m-6 rounded-full motion-safe:animate-pulse"
                style={{ backgroundImage: `radial-gradient(circle, rgb(${starStyle.halo} / 0.45), transparent 65%)` }}
              />
              {center ?? <VoxelPlanet seed="star" type={starStyle.key} size={starSize} className="relative" />}
            </div>
            {centerLabel && (
              <span className="mt-1 font-heading text-sm font-bold text-foreground whitespace-nowrap drop-shadow">{centerLabel}</span>
            )}
          </div>

          {/* planets */}
          {placed.map((p) => {
            const body = (
              <>
                <VoxelPlanet seed={p.seed} from={p.from} to={p.to} type={p.type} size={size} className="drop-shadow-[0_0_12px_rgb(0_0_0/0.5)]" />
                {labels && p.label && (
                  <span className="absolute left-1/2 top-full mt-1 -translate-x-1/2 max-w-[150px] truncate rounded-md bg-background/80 px-1.5 py-0.5 text-sm font-semibold text-foreground">
                    {p.label}
                  </span>
                )}
              </>
            );
            const common = {
              ref: (el: HTMLElement | null) => {
                if (el) nodes.current.set(p.id, el);
                else nodes.current.delete(p.id);
              },
              className: "absolute left-0 top-0 will-change-transform",
              style: { width: size, height: size },
              title: p.label,
            };
            return p.href ? (
              <Link key={p.id} to={p.href} {...common} className={cn(common.className, "rounded-full focus-visible:outline-2 focus-visible:outline-primary")} aria-label={p.label}>
                {body}
              </Link>
            ) : p.onSelect ? (
              <button
                key={p.id}
                type="button"
                onClick={p.onSelect}
                {...common}
                className={cn(common.className, "rounded-full cursor-pointer focus-visible:outline-2 focus-visible:outline-primary")}
                aria-label={p.label}
              >
                {body}
              </button>
            ) : (
              <div key={p.id} {...common}>
                {body}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
};

export default PlanetSystem;
