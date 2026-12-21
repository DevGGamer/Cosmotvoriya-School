import { X } from "lucide-react";
import { BACKDROPS, BACKDROP_STYLE, PLANET_SKINS, STAR_STYLES, skinKind } from "@/lib/planetSkins";
import { cn } from "@/lib/utils";
import VoxelPlanet from "./VoxelPlanet";
import { LookTile } from "./LookTile";

/** Picture of a reward look: a planet type, a star style or a backdrop swatch. */
export const RewardPreview = ({ skin, size = 48, spin = false }: { skin: string; size?: number; spin?: boolean }) => {
  const kind = skinKind(skin);
  if (kind === "backdrop")
    return (
      <span
        className="block rounded-lg border border-border/40 bg-card/60"
        style={{ width: Math.round(size * 1.6), height: Math.round(size * 0.9), ...BACKDROP_STYLE[skin] }}
      />
    );
  return <VoxelPlanet seed={kind === "star" ? "star" : `shop-${skin}`} type={skin} size={size} spin={spin} />;
};

const GROUPS = [
  { label: "Вид планеты", items: PLANET_SKINS.filter((s) => !s.free) },
  { label: "Звезда системы", items: STAR_STYLES.filter((s) => !s.free) },
  { label: "Фон системы", items: BACKDROPS.filter((s) => !s.free) },
];

/**
 * Admin: which look a shop item or an achievement unlocks — the same tiles the student sees,
 * grouped by kind, instead of a bare dropdown. Pressing the chosen tile again clears it.
 */
const RewardPicker = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <div className="space-y-3">
    {GROUPS.map((g) => (
      <div key={g.label}>
        <p className="mb-1.5 text-xs font-semibold text-muted-foreground">{g.label}</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {g.items.map((s) => (
            <LookTile
              key={s.key}
              label={s.label}
              hint={s.hint}
              open
              active={value === s.key}
              onClick={() => onChange(value === s.key ? "" : s.key)}
            >
              <RewardPreview skin={s.key} size={g.label === "Фон системы" ? 36 : 44} />
            </LookTile>
          ))}
        </div>
      </div>
    ))}
    <button
      type="button"
      onClick={() => onChange("")}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors",
        value ? "border-border/60 text-muted-foreground hover:text-foreground" : "border-primary bg-primary/10 text-foreground",
      )}
    >
      <X className="h-3.5 w-3.5" /> Без награды-вида
    </button>
  </div>
);

export default RewardPicker;
