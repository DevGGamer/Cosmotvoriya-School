import { useEffect, useMemo, useState } from "react";
import { WEEKDAYS, minToHHMM, toISODate, weekdayOfISO, type Booking } from "@/api/schedule";
import { DEFAULT_FROM, DEFAULT_TO } from "@/components/space/PixelPlanet";

const STEP = 30;
const DAY_START = 8 * 60; // the earliest hour the grid can show (teacher's working-time editor)
const DAY_END = 22 * 60;
const ROW_H = 32; // px per 30 minutes: a one-hour lesson fits a two-line title and the time

/** One lesson on a concrete day of the shown week. */
export interface Occurrence {
  booking: Booking;
  weekday: number; // Пн=0..Вс=6
  iso: string; // YYYY-MM-DD
  start: Date;
  end: Date;
}

/** Lessons of the week starting on `weekStart`, by day and time (a weekly lesson moved away that week is left out). */
export function weekOccurrences(bookings: Booking[], weekStart: Date): Occurrence[] {
  const out: Occurrence[] = [];
  for (let wd = 0; wd < 7; wd++) {
    const day = new Date(weekStart);
    day.setDate(day.getDate() + wd);
    const iso = toISODate(day);
    for (const b of bookings) {
      const happens =
        b.kind === "REGULAR"
          ? b.weekday === wd && !b.skipDates?.includes(iso)
          : b.date != null && b.date === iso && weekdayOfISO(b.date) === wd;
      if (!happens) continue;
      const start = new Date(day);
      start.setMinutes(b.startMin);
      out.push({ booking: b, weekday: wd, iso, start, end: new Date(start.getTime() + b.durationMin * 60_000) });
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** Colours of the course planet (the same pair as on its planet everywhere else). */
export const courseColors = (b: Booking): [string, string] => {
  const ok = (h?: string | null) => (h && /^#[0-9a-f]{6}$/i.test(h) ? h : null);
  return [ok(b.course.colorFrom) ?? DEFAULT_FROM, ok(b.course.colorTo) ?? DEFAULT_TO];
};

/** What a lesson tile says: its title line and, when the tile is tall enough, one more line. */
export interface TileText {
  title: (b: Booking) => string;
  extra: (b: Booking) => string;
  /** The title is short (a child's name): keep it to one line and always show the extra line under it. */
  short?: boolean;
}

/** Re-renders every minute: the «now» line and «идёт сейчас» stay current. */
export function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

interface Props {
  weekStart: Date;
  workingCells: Set<string>; // `${weekday}:${startMin}`
  bookings: Booking[];
  /** Teacher's working-time editor: show the whole day 08–22 and make every cell clickable. */
  editing?: boolean;
  onCellClick?: (weekday: number, startMin: number, working: boolean) => void;
  onBookingClick?: (b: Booking) => void;
  person?: TileText;
  /** What a click on a lesson does, for its tooltip. */
  clickHint?: string;
}

const WeekCalendar = ({ weekStart, workingCells, bookings, editing, onCellClick, onBookingClick, person, clickHint }: Props) => {
  const now = useNow();
  const occ = useMemo(() => weekOccurrences(bookings, weekStart), [bookings, weekStart]);
  const todayIso = toISODate(now);

  // Only the hours that matter: lessons and working time, at least 09:00–19:00 — not 14 empty rows.
  const [from, to] = useMemo(() => {
    if (editing) return [DAY_START, DAY_END];
    let lo = 9 * 60;
    let hi = 19 * 60;
    for (const o of occ) {
      lo = Math.min(lo, o.booking.startMin);
      hi = Math.max(hi, o.booking.startMin + o.booking.durationMin);
    }
    for (const key of workingCells) {
      const min = Number(key.split(":")[1]);
      lo = Math.min(lo, min);
      hi = Math.max(hi, min + STEP);
    }
    return [Math.max(DAY_START, Math.floor(lo / 60) * 60), Math.min(24 * 60, Math.ceil(hi / 60) * 60)];
  }, [editing, occ, workingCells]);

  const rows = useMemo(() => Array.from({ length: (to - from) / STEP }, (_, i) => from + i * STEP), [from, to]);
  const height = rows.length * ROW_H;
  const days = WEEKDAYS.map((label, wd) => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + wd);
    return { label, wd, date: d, iso: toISODate(d) };
  });
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const showNow = nowMin >= from && nowMin <= to;

  return (
    <div className="dense glass-card rounded-3xl overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-[640px]">
          {/* Day header */}
          <div className="flex border-b border-border/40">
            <div className="w-14 shrink-0" />
            {days.map((d) => {
              const today = d.iso === todayIso;
              return (
                <div key={d.wd} className={`flex-1 py-3 flex flex-col items-center gap-1 ${d.wd >= 5 ? "opacity-80" : ""}`}>
                  <span className={`text-xs font-medium uppercase tracking-wide ${today ? "text-primary" : "text-muted-foreground"}`}>
                    {d.label}
                  </span>
                  <span
                    className={`w-9 h-9 rounded-full flex items-center justify-center text-base font-semibold ${
                      today ? "bg-primary-strong text-white shadow-[0_0_18px_hsl(var(--primary)/0.55)]" : "text-foreground"
                    }`}
                  >
                    {d.date.getDate()}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Grid */}
          <div className="flex">
            <div className="w-14 shrink-0 relative" style={{ height }}>
              {rows.map((min) =>
                min % 60 === 0 ? (
                  <span
                    key={min}
                    className={`absolute right-2 text-xs text-muted-foreground tabular-nums ${min === from ? "top-1" : "-translate-y-1/2"}`}
                    style={min === from ? undefined : { top: ((min - from) / STEP) * ROW_H }}
                  >
                    {minToHHMM(min)}
                  </span>
                ) : null,
              )}
            </div>

            {days.map((d) => {
              const today = d.iso === todayIso;
              return (
                <div
                  key={d.wd}
                  className={`flex-1 relative border-l border-border/30 ${today && !editing ? "bg-primary/[0.05]" : ""}`}
                  style={{ height }}
                >
                  {rows.map((min) => {
                    const working = workingCells.has(`${d.wd}:${min}`);
                    return (
                      <div
                        key={min}
                        onClick={onCellClick ? () => onCellClick(d.wd, min, working) : undefined}
                        className={`${
                          editing
                            ? min % 60 === 0 ? "border-t border-white/[0.14]" : "border-t border-white/[0.07]"
                            : min % 60 === 0 ? "border-t border-border/30" : "border-t border-dashed border-border/10"
                        } ${
                          working ? (editing ? "bg-primary/25" : "bg-primary/[0.09]") : ""
                        } ${onCellClick ? "cursor-pointer hover:bg-primary/20" : ""}`}
                        style={{ height: ROW_H }}
                      />
                    );
                  })}

                  {today && showNow && (
                    <div
                      className="absolute left-0 right-0 z-20 pointer-events-none"
                      style={{ top: ((nowMin - from) / STEP) * ROW_H }}
                      aria-hidden
                    >
                      <div className="h-0.5 bg-primary shadow-[0_0_8px_hsl(var(--primary))]" />
                      <div className="absolute -left-1 -top-[5px] w-3 h-3 rounded-full bg-primary" />
                    </div>
                  )}

                  {occ
                    .filter((o) => o.weekday === d.wd)
                    .map((o) => (
                      <LessonTile
                        key={`${o.booking.id}:${o.iso}`}
                        o={o}
                        now={now}
                        top={((o.booking.startMin - from) / STEP) * ROW_H}
                        height={(o.booking.durationMin / STEP) * ROW_H}
                        person={person}
                        onClick={onBookingClick}
                        clickHint={clickHint}
                      />
                    ))}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

const LessonTile = ({
  o,
  now,
  top,
  height,
  person,
  onClick,
  clickHint,
}: {
  o: Occurrence;
  now: Date;
  top: number;
  height: number;
  person?: TileText;
  onClick?: (b: Booking) => void;
  clickHint?: string;
}) => {
  const b = o.booking;
  const [c1, c2] = courseColors(b);
  const trial = b.kind === "TRIAL";
  const past = o.end <= now;
  const live = o.start <= now && now < o.end;
  const range = `${minToHHMM(b.startMin)}–${minToHHMM(b.startMin + b.durationMin)}`;
  const title = person?.title(b) ?? b.course.title;
  const extra = person?.extra(b);
  const tall = height >= 96; // room for a third line
  const accent = trial ? "linear-gradient(180deg, #fcd34d, #f59e0b)" : `linear-gradient(180deg, ${c1}, ${c2})`;
  return (
    <button
      type="button"
      onClick={() => onClick?.(b)}
      title={`${b.course.title} · ${range}${extra ? ` · ${extra}` : ""}${clickHint ? ` — ${clickHint}` : ""}`}
      className={`lesson-tile absolute left-1 right-1 z-10 rounded-lg text-left overflow-hidden pl-3 pr-2 py-1 flex flex-col justify-center ring-1 ring-inset transition-[filter,box-shadow] hover:brightness-125 hover:shadow-[0_6px_20px_-8px_rgba(0,0,0,0.7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
        live ? "ring-primary shadow-[0_0_16px_-4px_hsl(var(--primary))]" : "ring-white/[0.06]"
      } ${past ? "opacity-50" : ""}`}
      style={{
        top: top + 2,
        height: height - 4,
        // One flat tint of the course colour over the card: calm, and the text stays readable.
        background: `linear-gradient(${trial ? "#f59e0b" : c1}29, ${trial ? "#f59e0b" : c1}29), hsl(var(--card))`,
      }}
    >
      <span aria-hidden className="absolute left-1 top-1.5 bottom-1.5 w-[3px] rounded-full" style={{ background: accent }} />
      <span className={`text-sm font-semibold text-foreground leading-[18px] break-words ${person?.short ? "truncate" : "line-clamp-2"}`}>
        {title}
      </span>
      {person?.short && extra && <span className="text-xs text-foreground/75 leading-4 truncate">{extra}</span>}
      <span className="text-xs text-foreground/60 leading-4 tabular-nums truncate">
        {live ? (
          <span className="text-primary font-medium">Идёт</span>
        ) : (
          <>
            {minToHHMM(b.startMin)}
            <span className="tile-end">–{minToHHMM(b.startMin + b.durationMin)}</span>
          </>
        )}
        {trial ? " · пробное" : b.kind === "ONCE" ? " · перенесено" : ""}
      </span>
      {tall && extra && !person?.short && <span className="text-xs text-foreground/60 leading-4 truncate">{extra}</span>}
    </button>
  );
};

export const expandSlotsToCells = (slots: { weekday: number; startMin: number; endMin: number }[]) => {
  const set = new Set<string>();
  for (const s of slots) for (let m = s.startMin; m < s.endMin; m += STEP) set.add(`${s.weekday}:${m}`);
  return set;
};

/** Merge a set of 30-min cell keys into contiguous {weekday,startMin,endMin} slots. */
export const cellsToSlots = (cells: Set<string>) => {
  const byDay = new Map<number, number[]>();
  for (const key of cells) {
    const [wd, min] = key.split(":").map(Number);
    if (!byDay.has(wd)) byDay.set(wd, []);
    byDay.get(wd)!.push(min);
  }
  const slots: { weekday: number; startMin: number; endMin: number }[] = [];
  for (const [wd, mins] of byDay) {
    mins.sort((a, b) => a - b);
    let start = mins[0];
    let prev = mins[0];
    for (let i = 1; i <= mins.length; i++) {
      if (i < mins.length && mins[i] === prev + STEP) {
        prev = mins[i];
      } else {
        slots.push({ weekday: wd, startMin: start, endMin: prev + STEP });
        if (i < mins.length) {
          start = mins[i];
          prev = mins[i];
        }
      }
    }
  }
  return slots;
};

export { STEP, DAY_START, DAY_END };
export default WeekCalendar;
