import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, MessageSquare, Star } from "lucide-react";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import EmptyState from "@/components/dashboard/EmptyState";
import { fetchFeedbackSummary, type FeedbackSummary } from "@/api/platformFeedback";
import { cn } from "@/lib/utils";

/** Admin: what students and parents say about the platform («Как вам платформа?»). */

type RoleFilter = "" | "STUDENT" | "PARENT";
const ROLES: { value: RoleFilter; label: string }[] = [
  { value: "", label: "Все" },
  { value: "STUDENT", label: "Ученики" },
  { value: "PARENT", label: "Родители" },
];
const PERIODS: { value: number; label: string }[] = [
  { value: 30, label: "30 дней" },
  { value: 90, label: "90 дней" },
  { value: 0, label: "Всё время" },
];
const ROLE_WORD = { student: "Ученик", parent: "Родитель" } as const;

const fmt = (s: string) => new Date(s).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });

const Pills = <T extends string | number>({
  items,
  value,
  onChange,
}: {
  items: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) => (
  <div className="inline-flex rounded-full border border-border p-1">
    {items.map((it) => (
      <button
        key={String(it.value)}
        onClick={() => onChange(it.value)}
        className={cn(
          "rounded-full px-4 py-1.5 transition-colors",
          value === it.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
        )}
      >
        {it.label}
      </button>
    ))}
  </div>
);

const Stars = ({ n }: { n: number }) => (
  <span className="inline-flex" aria-label={`${n} из 5`}>
    {[1, 2, 3, 4, 5].map((i) => (
      <Star key={i} className={cn("w-4 h-4", i <= n ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")} />
    ))}
  </span>
);

const PlatformFeedback = () => {
  const [role, setRole] = useState<RoleFilter>("");
  const [days, setDays] = useState(90);
  const [onlyText, setOnlyText] = useState(false);
  const [data, setData] = useState<FeedbackSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetchFeedbackSummary({ role: role || undefined, days: days || undefined })
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [role, days]);

  const maxCount = Math.max(1, ...(data?.ratingCounts.map((r) => r.count) ?? [1]));
  const recent = (data?.recent ?? []).filter((f) => !onlyText || f.pain);

  return (
    <DashboardLayout title="Оценка платформы">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center gap-3">
          <Pills<RoleFilter> items={ROLES} value={role} onChange={setRole} />
          <Pills<number> items={PERIODS} value={days} onChange={setDays} />
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : !data || data.total === 0 ? (
          <EmptyState
            icon={MessageSquare}
            title="Ответов пока нет"
            description={
              data
                ? `Ученики и родители видят опрос через ${data.rules.firstAfterDays} дней после начала курса, потом раз в ${data.rules.everyDays} дней.`
                : "Не удалось загрузить ответы."
            }
          />
        ) : (
          <>
            <div className="grid gap-6 md:grid-cols-[minmax(0,260px)_1fr] items-start">
              <section className="glass-card rounded-3xl p-5 md:p-6">
                <p className="text-muted-foreground">Средняя оценка</p>
                <p className="font-heading text-5xl font-bold text-foreground mt-1">
                  {data.avgRating?.toLocaleString("ru-RU") ?? "—"}
                  <span className="text-2xl text-muted-foreground font-normal"> из 5</span>
                </p>
                <p className="text-muted-foreground mt-2">Ответов: {data.total}</p>
                <div className="mt-5 space-y-2">
                  {data.ratingCounts.map((r) => (
                    <div key={r.rating} className="flex items-center gap-2">
                      <span className="w-4 text-right text-muted-foreground">{r.rating}</span>
                      <Star className="w-4 h-4 fill-amber-400 text-amber-400 shrink-0" />
                      <div className="flex-1 h-2.5 rounded-full bg-muted/40 overflow-hidden">
                        <div
                          className={cn("h-full rounded-full", r.rating <= 2 ? "bg-destructive" : "bg-amber-400")}
                          style={{ width: `${(r.count / maxCount) * 100}%` }}
                        />
                      </div>
                      <span className="w-8 text-right tabular-nums text-muted-foreground">{r.count}</span>
                    </div>
                  ))}
                </div>
              </section>

              <div className="grid gap-6 lg:grid-cols-2 items-start">
                {data.likedStats
                  .filter((s) => s.answers > 0)
                  .map((s) => (
                    <section key={s.role} className="glass-card rounded-3xl p-5 md:p-6">
                      <h2 className="font-heading text-lg font-bold text-foreground">
                        Что удобно — {s.role === "STUDENT" ? "ученикам" : "родителям"}
                      </h2>
                      <p className="text-muted-foreground mb-4">Доля из {s.answers} ответов</p>
                      <div className="space-y-3">
                        {s.options.map((o) => {
                          const pct = Math.round((o.count / s.answers) * 100);
                          return (
                            <div key={o.key}>
                              <div className="flex justify-between gap-3">
                                <span className="text-foreground">{o.label}</span>
                                <span className="tabular-nums text-muted-foreground">{pct}%</span>
                              </div>
                              <div className="h-2 mt-1 rounded-full bg-muted/40 overflow-hidden">
                                <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  ))}
              </div>
            </div>

            <section className="glass-card rounded-3xl p-5 md:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2 className="font-heading text-lg font-bold text-foreground">Ответы</h2>
                <label className="flex items-center gap-2 text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyText}
                    onChange={(e) => setOnlyText(e.target.checked)}
                    className="w-4 h-4 accent-[hsl(var(--primary))]"
                  />
                  Только с текстом
                </label>
              </div>
              {recent.length === 0 ? (
                <p className="text-muted-foreground">Ответов с текстом нет.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {recent.map((f) => (
                    <li key={f.id} className="py-4 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <Stars n={f.rating} />
                        <span className="text-foreground">
                          {f.role === "student" ? (
                            <Link to={`/dashboard/clients/${f.user.id}`} className="hover:underline">
                              {f.user.name}
                            </Link>
                          ) : (
                            f.user.name
                          )}
                        </span>
                        <span className="text-sm text-muted-foreground">
                          {ROLE_WORD[f.role]} · {fmt(f.createdAt)}
                        </span>
                      </div>
                      {f.pain && <p className="mt-2 text-foreground whitespace-pre-wrap">{f.pain}</p>}
                      {f.liked.length > 0 && (
                        <p className="mt-1.5 text-sm text-muted-foreground">Удобно: {f.liked.join(", ")}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default PlatformFeedback;
