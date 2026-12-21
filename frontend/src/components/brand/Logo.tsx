import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { SITE } from "@/lib/site";

/**
 * Brand mark: a ringed planet drawn on a 13×13 pixel grid — "a universe made of pixels".
 * Pure SVG (no image files), colours from theme tokens: planet = primary, ring = secondary.
 */
const N = 13;
const C = 6;
type Cell = { x: number; y: number; k: "planet" | "light" | "ring" };

const CELLS: Cell[] = (() => {
  const out: Cell[] = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = x - C;
      const dy = y - C;
      const inPlanet = dx * dx + dy * dy <= 4.4 * 4.4;
      const onRing = Math.abs(dy + 0.45 * dx) <= 0.55 && Math.abs(dx) <= 6;
      // The ring passes behind the planet on the left and in front of it on the right.
      if (onRing && (!inPlanet || dx > 0)) out.push({ x, y, k: "ring" });
      else if (inPlanet) {
        const light = (dx + 1.8) ** 2 + (dy + 1.8) ** 2 <= 2.1 * 2.1;
        out.push({ x, y, k: light ? "light" : "planet" });
      }
    }
  }
  return out;
})();

const FILL: Record<Cell["k"], string> = {
  planet: "hsl(var(--primary))",
  light: "hsl(258 100% 82%)",
  ring: "hsl(var(--secondary))",
};

export const LogoMark = ({ className }: { className?: string }) => (
  <svg viewBox={`0 0 ${N} ${N}`} className={className} shapeRendering="crispEdges" aria-hidden="true">
    {CELLS.map((c) => (
      <rect key={`${c.x}-${c.y}`} x={c.x} y={c.y} width={1} height={1} fill={FILL[c.k]} />
    ))}
  </svg>
);

interface LogoProps {
  to?: string;
  className?: string;
  markClassName?: string;
  textClassName?: string;
  showText?: boolean;
}

const Logo = ({ to = "/", className, markClassName, textClassName, showText = true }: LogoProps) => (
  <Link to={to} className={cn("inline-flex items-center gap-2.5", className)} aria-label={`${SITE.brand} — на главную`}>
    <LogoMark className={cn("w-8 h-8", markClassName)} />
    {showText && (
      <span className={cn("font-heading font-bold text-lg tracking-tight text-foreground", textClassName)}>
        {SITE.brand}
      </span>
    )}
  </Link>
);

export default Logo;
