import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Coins, Lock, ShoppingBag, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PlanetSkinsInfo } from "@/api/projects";
import { cn } from "@/lib/utils";

type Source = PlanetSkinsInfo["sources"][string] | undefined;

/**
 * One look in a picker grid (planet type, star, backdrop): a fixed-height picture and a
 * two-line name, so tiles of a row line up. A locked tile only shows a lock: pressing it does
 * not pick it, it asks the grid to explain how to get it (LockedInfo under the grid). Tiles
 * stay clean instead of carrying prices and achievement names in tiny print.
 */
export const LookTile = ({
  label,
  hint,
  open,
  active,
  inspected,
  onClick,
  children,
}: {
  label: string;
  hint: string;
  open: boolean;
  active: boolean;
  inspected?: boolean;
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    title={open ? hint : `${label} — закрыт. Нажми, чтобы узнать, как открыть`}
    aria-label={open ? label : `${label}, закрыт`}
    aria-pressed={open ? active : undefined}
    className={cn(
      "relative flex flex-col items-center gap-1.5 rounded-xl border px-1.5 pt-2.5 pb-2 text-center transition-colors",
      active && "border-primary bg-primary/10",
      !active && open && "border-border/60 hover:border-primary/50",
      !open && "border-border/40 hover:border-border",
      inspected && "border-dashed border-muted-foreground/60 bg-card/60",
    )}
  >
    <span className={cn("flex h-14 w-full items-center justify-center", !open && "opacity-45 grayscale-[35%]")}>{children}</span>
    <span
      lang="ru"
      className={cn(
        "flex min-h-[2.2em] w-full items-center justify-center text-[0.8rem] font-semibold leading-[1.1] hyphens-auto break-words",
        open ? "text-foreground" : "text-muted-foreground",
      )}
    >
      {label}
    </span>
    {!open && (
      <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-background/80 text-muted-foreground">
        <Lock className="h-3 w-3" />
      </span>
    )}
  </button>
);

/** Under a grid: how to get the locked look the student pressed, or a hint to press one. */
export const LockedInfo = ({ label, source, anyLocked }: { label?: string; source: Source; anyLocked: boolean }) => {
  if (!label) {
    return anyLocked ? (
      <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground">
        <Lock className="h-3.5 w-3.5" /> Нажми на закрытый — покажу, как его открыть.
      </p>
    ) : null;
  }
  return (
    <div className="mt-2 flex items-start gap-3 rounded-xl border border-border/50 bg-card/50 px-4 py-3 text-sm">
      <div className="min-w-0 flex-1 space-y-1 leading-snug">
        <p className="font-semibold text-foreground">{label}</p>
        {source?.shop && (
          <p className="text-muted-foreground">
            <Coins className="mr-1.5 inline h-4 w-4 -translate-y-px text-amber-300" />
            В магазине за <b className="text-foreground">{source.shop.cost}</b> монет
          </p>
        )}
        {source?.achievement && (
          <p className="text-muted-foreground">
            <Trophy className="mr-1.5 inline h-4 w-4 -translate-y-px text-primary" />
            {source.shop ? "Или за" : "За"} достижение <b className="text-foreground">«{source.achievement}»</b>
          </p>
        )}
        {!source?.shop && !source?.achievement && <p className="text-muted-foreground">Пока недоступен</p>}
      </div>
      {source?.shop && (
        <Button asChild size="sm" variant="outline" className="shrink-0">
          <Link to="/dashboard/shop">
            <ShoppingBag className="mr-1.5 h-4 w-4" /> В магазин
          </Link>
        </Button>
      )}
    </div>
  );
};
