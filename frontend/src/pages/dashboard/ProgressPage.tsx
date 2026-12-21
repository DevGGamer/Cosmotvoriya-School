import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import EmptyState from "@/components/dashboard/EmptyState";
import { Progress } from "@/components/ui/progress";
import VoxelPlanet from "@/components/space/VoxelPlanet";
import { getMyProgress, type StudentProgress } from "@/api/overview";
import {
  BookOpen,
  ChevronRight,
  ClipboardCheck,
  Coins,
  Flame,
  Loader2,
  MapPin,
  Star,
  Trophy,
  type LucideIcon,
} from "lucide-react";

const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (s: string) => new Date(`${s}T00:00:00Z`);
const fmtDate = (s: string) =>
  new Date(s).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });

const plural = (n: number, one: string, few: string, many: string) => {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
};

const StatTile = ({
  icon: Icon,
  value,
  label,
  hint,
  i,
}: {
  icon: LucideIcon;
  value: string | number;
  label: string;
  hint?: string;
  i: number;
}) => (
  <motion.div
    initial={{ opacity: 0, y: 12 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ delay: i * 0.05 }}
    className="glass-card rounded-2xl p-4 md:p-5"
  >
    <span className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center mb-3">
      <Icon className="w-5 h-5" />
    </span>
    <p className="font-heading text-3xl font-bold text-foreground leading-none">{value}</p>
    <p className="text-foreground mt-1.5">{label}</p>
    {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
  </motion.div>
);

/** Study days as a calendar: columns are weeks (Mon→Sun downwards), a filled square = studied that day. */
const StudyCalendar = ({ data }: { data: StudentProgress }) => {
  const { columns, count } = useMemo(() => {
    const studied = new Set(data.studyDays);
    const from = utc(data.from);
    const today = utc(data.today);
    const monday = new Date(from.getTime() - ((from.getUTCDay() + 6) % 7) * DAY);
    const cols: { date: string; studied: boolean; future: boolean; today: boolean }[][] = [];
    for (let d = monday; d <= today; d = new Date(d.getTime() + 7 * DAY)) {
      const col = [];
      for (let k = 0; k < 7; k++) {
        const day = new Date(d.getTime() + k * DAY);
        const s = iso(day);
        col.push({ date: s, studied: studied.has(s), future: day > today || day < from, today: s === data.today });
      }
      cols.push(col);
    }
    return { columns: cols, count: data.studyDays.length };
  }, [data]);

  return (
    <section className="glass-card rounded-3xl p-5 md:p-6">
      <h2 className="font-heading text-lg font-bold text-foreground">Дни учёбы</h2>
      <p className="text-muted-foreground mb-4">
        За {data.weeks} недель — {count} {plural(count, "день", "дня", "дней")}
      </p>
      <div className="flex gap-2">
        <div className="grid grid-rows-7 gap-1.5 text-xs text-muted-foreground pr-1">
          {["Пн", "", "Ср", "", "Пт", "", ""].map((l, i) => (
            <span key={i} className="h-4 leading-4">
              {l}
            </span>
          ))}
        </div>
        {/* overflow clips both axes: the padding leaves room for the today ring and the glow */}
        <div className="flex gap-1.5 overflow-x-auto p-1.5 -m-1.5">
          {columns.map((col, ci) => (
            <div key={ci} className="grid grid-rows-7 gap-1.5">
              {col.map((c) => (
                <span
                  key={c.date}
                  title={c.future ? undefined : `${fmtDate(c.date)}${c.studied ? " — учился" : ""}`}
                  className={`w-4 h-4 rounded-[4px] ${
                    c.future
                      ? "bg-transparent"
                      : c.studied
                        ? "bg-primary shadow-[0_0_6px_hsl(var(--primary)/0.6)]"
                        : "bg-muted/40"
                  } ${c.today ? "ring-2 ring-foreground/70" : ""}`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-3 mt-4 text-sm text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-[3px] bg-primary" /> учился
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-[3px] bg-muted/40" /> нет
        </span>
      </div>
    </section>
  );
};

const PlanetsCard = ({ courses }: { courses: StudentProgress["courses"] }) => (
  <section className="glass-card rounded-3xl p-5 md:p-6">
    <h2 className="font-heading text-lg font-bold text-foreground mb-3">Мои планеты</h2>
    <ul className="space-y-2">
      {courses.map((c) => (
        <li key={c.id}>
          <Link
            to={`/dashboard/courses/${c.id}`}
            className="flex items-center gap-3 rounded-2xl p-2 -mx-2 hover:bg-card/60 transition-colors"
          >
            <VoxelPlanet
              seed={c.slug ?? c.id}
              from={c.colorFrom}
              to={c.colorTo}
              type={c.planetType}
              size={56}
              className="shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="font-bold text-foreground truncate">{c.title}</p>
              {c.access === "TRIAL" ? (
                <p className="text-sm text-amber-300">Пробное занятие</p>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    Исследовано {c.progress}% · регионов {c.regionsDone} из {c.regionsTotal}
                  </p>
                  <Progress value={c.progress} className="h-1.5 mt-1.5" />
                </>
              )}
            </div>
            <ChevronRight className="w-5 h-5 text-muted-foreground shrink-0" />
          </Link>
        </li>
      ))}
    </ul>
  </section>
);

const gradeTone = (pct: number) =>
  pct >= 80 ? "bg-green-500/15 text-green-400" : pct >= 60 ? "bg-primary/15 text-primary" : "bg-amber-400/15 text-amber-300";

const HomeworkCard = ({ items }: { items: StudentProgress["homework"] }) => (
  <section className="glass-card rounded-3xl p-5 md:p-6">
    <h2 className="font-heading text-lg font-bold text-foreground mb-3">Оценки за задания</h2>
    {items.length === 0 ? (
      <p className="text-muted-foreground">Сданных заданий пока нет — они появятся здесь вместе с оценками.</p>
    ) : (
      <ul className="divide-y divide-border/40">
        {items.map((h) => {
          const pct = h.grade !== null && h.maxGrade > 0 ? Math.round((h.grade / h.maxGrade) * 100) : null;
          const badge =
            h.status === "RETURNED" ? (
              <span className="rounded-full bg-amber-400/15 text-amber-300 px-3 py-1 text-sm font-medium">
                На доработке
              </span>
            ) : h.status === "REVIEWED" && pct !== null ? (
              <span className={`rounded-full px-3 py-1 text-sm font-bold ${gradeTone(pct)}`}>
                {h.grade} из {h.maxGrade}
              </span>
            ) : (
              <span className="rounded-full bg-muted/40 text-muted-foreground px-3 py-1 text-sm">На проверке</span>
            );
          const body = (
            <div className="flex items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-bold text-foreground break-words">{h.title}</p>
                <p className="text-sm text-muted-foreground break-words">
                  {h.lessonTitle ? `${h.lessonTitle} · ` : ""}
                  {fmtDate(h.submittedAt)}
                  {h.auto ? " · автопроверка" : ""}
                </p>
                {h.comment && (
                  <p className="text-sm text-foreground/80 mt-1 break-words">
                    {h.status === "RETURNED" ? "Что исправить: " : "Преподаватель: "}
                    {h.comment}
                  </p>
                )}
              </div>
              <div className="shrink-0">{badge}</div>
            </div>
          );
          return (
            <li key={h.id}>
              {h.courseId && h.lessonId ? (
                <Link
                  to={`/dashboard/courses/${h.courseId}/lesson/${h.lessonId}`}
                  className="block rounded-xl -mx-2 px-2 hover:bg-card/60 transition-colors"
                >
                  {body}
                </Link>
              ) : (
                body
              )}
            </li>
          );
        })}
      </ul>
    )}
  </section>
);

const ProgressPage = () => {
  const [data, setData] = useState<StudentProgress | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getMyProgress()
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout title="Прогресс">
      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : !data || data.courses.length === 0 ? (
        <EmptyState icon={BookOpen} title="Пока нет курсов" description="Прогресс появится, когда вы начнёте обучение." />
      ) : (
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
            <StatTile i={0} icon={MapPin} value={data.stats.lessonsDone} label={`${plural(data.stats.lessonsDone, "Локация", "Локации", "Локаций")} пройдено`} />
            <StatTile i={1} icon={ClipboardCheck} value={data.stats.homeworkSent} label="Заданий сдано" />
            <StatTile
              i={2}
              icon={Star}
              value={data.stats.avgPct === null ? "—" : `${data.stats.avgPct}%`}
              label="Средняя оценка"
              hint={data.stats.avgPct === null ? "оценок пока нет" : undefined}
            />
            <StatTile
              i={3}
              icon={Flame}
              value={data.stats.streak}
              label={`${plural(data.stats.streak, "День", "Дня", "Дней")} подряд`}
              hint={data.stats.streak === 0 ? "пройди локацию сегодня" : undefined}
            />
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              to="/dashboard/shop"
              className="inline-flex items-center gap-2 rounded-full bg-amber-400/10 text-amber-300 px-4 py-2 hover:bg-amber-400/20 transition-colors"
            >
              <Coins className="w-4 h-4" /> {data.stats.coins} {plural(data.stats.coins, "монета", "монеты", "монет")}
            </Link>
            <Link
              to="/dashboard/achievements"
              className="inline-flex items-center gap-2 rounded-full bg-primary/10 text-primary px-4 py-2 hover:bg-primary/20 transition-colors"
            >
              <Trophy className="w-4 h-4" /> Достижения: {data.stats.achievements.earned} из {data.stats.achievements.total}
            </Link>
          </div>

          <div className="grid gap-6 lg:grid-cols-2 items-start">
            <StudyCalendar data={data} />
            <PlanetsCard courses={data.courses} />
          </div>

          <HomeworkCard items={data.homework} />
        </div>
      )}
    </DashboardLayout>
  );
};

export default ProgressPage;
