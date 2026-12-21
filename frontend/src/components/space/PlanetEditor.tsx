import { useEffect, useRef, useState } from "react";
import VoxelPlanet from "./VoxelPlanet";
import { LockedInfo, LookTile } from "./LookTile";
import { PLANET_PALETTE, PLANET_SKINS } from "@/lib/planetSkins";
import type { PlanetSkinsInfo } from "@/api/projects";

export interface PlanetValue {
  planetType: string | null;
  colorFrom: string;
  colorTo: string;
}

interface PlanetEditorProps {
  seed: string;
  value: PlanetValue;
  onChange: (v: PlanetValue) => void;
  /** Types the user may pick; omitted = all (methodologist styling a course). */
  owned?: string[];
  sources?: PlanetSkinsInfo["sources"];
}

/**
 * Planet look editor: a big spinning preview, the type grid (locked types say where to get
 * them) and two colours — the colours work with every type, locked or not.
 */
/** The latest value, at most once per `ms` (the first change shows at once). */
function useThrottled<T>(v: T, ms: number) {
  const [out, setOut] = useState(v);
  const last = useRef(0);
  useEffect(() => {
    const wait = Math.max(0, last.current + ms - Date.now());
    const t = window.setTimeout(() => {
      last.current = Date.now();
      setOut(v);
    }, wait);
    return () => window.clearTimeout(t);
  }, [v, ms]);
  return out;
}

const PlanetEditor = ({ seed, value, onChange, owned, sources }: PlanetEditorProps) => {
  const can = (k: string) => !owned || owned.includes(k);
  const [inspect, setInspect] = useState<string>();

  // The colour picker fires on every mouse move. Rebuilding nine voxel planets (and the whole
  // page above) that often froze the browser, so the swatches follow the mouse, the big
  // preview updates ~12 times a second, and the type tiles and the parent once the hand stops.
  const [draft, setDraft] = useState({ from: value.colorFrom, to: value.colorTo });
  useEffect(() => {
    setDraft((d) => (d.from === value.colorFrom && d.to === value.colorTo ? d : { from: value.colorFrom, to: value.colorTo }));
  }, [value.colorFrom, value.colorTo]);
  const preview = useThrottled(draft, 80);
  const [settled, setSettled] = useState(draft);
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(draft), 250);
    return () => window.clearTimeout(t);
  }, [draft]);
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };
  useEffect(() => {
    const { value: v, onChange: change } = latest.current;
    if (settled.from !== v.colorFrom || settled.to !== v.colorTo) change({ ...v, colorFrom: settled.from, colorTo: settled.to });
  }, [settled]);
  const pickPair = (from: string, to: string) => {
    setDraft({ from, to });
    setSettled({ from, to });
  };

  return (
    <div className="grid gap-5 sm:grid-cols-[180px_1fr] items-start">
      <div className="flex flex-col items-center gap-2">
        <div className="rounded-2xl bg-[radial-gradient(circle,hsl(var(--primary)/0.18),transparent_70%)] p-2">
          <VoxelPlanet seed={seed} type={value.planetType} from={preview.from} to={preview.to} size={160} />
        </div>
      </div>

      <div className="space-y-4 min-w-0">
        <div>
          <p className="text-sm font-semibold text-foreground mb-2">Вид</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {PLANET_SKINS.map((s) => (
              <LookTile
                key={s.key}
                label={s.label}
                hint={s.hint}
                open={can(s.key)}
                active={(value.planetType ?? "") === s.key}
                inspected={inspect === s.key}
                onClick={() => (can(s.key) ? (onChange({ ...value, planetType: s.key }), setInspect(undefined)) : setInspect(s.key))}
              >
                <VoxelPlanet seed={seed} type={s.key} from={settled.from} to={settled.to} size={48} spin={false} />
              </LookTile>
            ))}
          </div>
          <LockedInfo
            label={PLANET_SKINS.find((x) => x.key === inspect)?.label}
            source={inspect ? sources?.[inspect] : undefined}
            anyLocked={PLANET_SKINS.some((x) => !can(x.key))}
          />
        </div>

        <div>
          <p className="text-sm font-semibold text-foreground mb-2">Цвета</p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <input
                type="color"
                value={draft.from}
                onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
                className="h-9 w-11 rounded-lg border border-border/60 bg-transparent cursor-pointer"
                aria-label="Основной цвет"
              />
              основной
            </label>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <input
                type="color"
                value={draft.to}
                onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
                className="h-9 w-11 rounded-lg border border-border/60 bg-transparent cursor-pointer"
                aria-label="Второй цвет"
              />
              второй
            </label>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {PLANET_PALETTE.map(([a, b]) => (
              <button
                key={a + b}
                type="button"
                onClick={() => pickPair(a, b)}
                className="h-8 w-8 rounded-full border border-border/60 hover:scale-110 transition-transform"
                style={{ backgroundImage: `linear-gradient(135deg, ${a} 50%, ${b} 50%)` }}
                aria-label="Готовая пара цветов"
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default PlanetEditor;
