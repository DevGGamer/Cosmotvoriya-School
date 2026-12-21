import { useEffect, useState } from "react";
import { safeHref } from "@/lib/utils";
import { COURSE_STATUS_LABELS } from "@/lib/courseStatus";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { SITE } from "@/lib/site";
import api, { getApiErrorMessage } from "@/api";
import { useToast } from "@/hooks/use-toast";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import { getOverview } from "@/api/overview";
import {
  Users,
  BookOpen,
  Inbox,
  ClipboardCheck,
  FileText,
  Coins,
  Flame,
  Trophy,
  Plus,
  Play,
  ArrowRight,
  GraduationCap,
  Loader2,
  Library,
  Shield,
  Layers,
  Sparkles,
  Video,
  CalendarClock,
  MapPin,
  UserCheck,
  RotateCcw,
  AlertTriangle,
  Hourglass,
  UserX,
} from "lucide-react";
import VoxelPlanet from "@/components/space/VoxelPlanet";
import RescheduleRequestsCard from "@/components/dashboard/RescheduleRequestsCard";

const pad = (n: number) => String(n).padStart(2, "0");
const fmtTime = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

/** «сегодня» / «завтра» / «среда, 24 декабря» for a YYYY-MM-DD school date. */
const fmtDay = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((date.getTime() - today.getTime()) / 86_400_000);
  if (diff === 0) return "сегодня";
  if (diff === 1) return "завтра";
  return date.toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" });
};

const waited = (iso?: string) => {
  if (!iso) return "";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? "сегодня" : `ждёт ${days} дн.`;
};

const STEP_TEXT: Record<string, { text: string; cta: string }> = {
  watch: { text: "Посмотри сюжет и обучающее видео", cta: "Начать локацию" },
  homework: { text: "Осталось сдать задание", cta: "Сдать задание" },
  finish: { text: "Задание сдано — отметь урок пройденным", cta: "Завершить урок" },
};

const fade = (i = 0) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { delay: Math.min(i * 0.06, 0.4) },
});

const StatTile = ({
  icon: Icon,
  value,
  label,
  accent,
  highlight,
}: {
  icon: typeof Users;
  value: number | string;
  label: string;
  accent: string;
  highlight?: boolean;
}) => (
  <Card variant="glass" className={`tile-sheen ${highlight ? "ring-1 ring-primary/50" : ""}`}>
    <CardContent className="p-4 sm:p-5 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-4">
      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center bg-gradient-to-br ${accent} shrink-0`}>
        <Icon className="w-6 h-6 text-white" />
      </div>
      <div>
        <div className="font-heading font-bold tabular-nums text-base text-foreground">{value}</div>
        <div className="text-xs text-muted-foreground mt-1.5">{label}</div>
      </div>
    </CardContent>
  </Card>
);

const QuickAction = ({ to, icon: Icon, label, accent }: { to: string; icon: typeof Users; label: string; accent: string }) => (
  <Link to={to}>
    <Card variant="glass" className="h-full hover:border-primary/40 transition-colors group">
      <CardContent className="p-5 flex items-center gap-3">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center bg-gradient-to-br ${accent}`}>
          <Icon className="w-5 h-5 text-white" />
        </div>
        <span className="font-semibold text-foreground">{label}</span>
        <ArrowRight className="w-4 h-4 text-muted-foreground ml-auto group-hover:translate-x-1 transition-transform" />
      </CardContent>
    </Card>
  </Link>
);

/** One-click attendance for today's regular class: «Был» consumes a lesson from the package. */
const AttendanceButtons = ({ bookingId, mark, onDone }: { bookingId: string; mark: string | null; onDone: () => void }) => {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      onDone();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };
  if (mark) {
    return (
      <span className="flex items-center gap-2 text-sm">
        <span className={mark === "ATTENDED" ? "text-emerald-300 font-semibold" : "text-red-300 font-semibold"}>
          {mark === "ATTENDED" ? "✓ был" : "не был"}
        </span>
        <button
          type="button"
          disabled={busy}
          onClick={() => run(() => api.delete(`/api/schedule/bookings/${bookingId}/attendance`))}
          className="text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
        >
          отменить
        </button>
      </span>
    );
  }
  const post = (status: "ATTENDED" | "MISSED") => run(() => api.post(`/api/schedule/bookings/${bookingId}/attendance`, { status }));
  return (
    <span className="flex gap-2">
      <Button size="sm" variant="outline" disabled={busy} onClick={() => post("ATTENDED")} className="border-emerald-400/50 text-emerald-300">
        Был
      </Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => post("MISSED")}>
        Не был
      </Button>
    </span>
  );
};

/** Manager/admin: students idle for 2+ weeks (churn risk). */
const ChurnCard = ({ list }: { list?: { id: string; name: string; days: number }[] }) => {
  if (!list?.length) return null;
  return (
    <Card variant="glass" className="border-sky-400/30">
      <CardContent className="p-5">
        <p className="flex items-center gap-2 font-bold text-sky-300 mb-2">
          <UserX className="w-5 h-5" /> Риск оттока — не занимаются 2+ недели: {list.length}
        </p>
        <div className="flex flex-wrap gap-2">
          {list.map((c) => (
            <Link key={c.id} to={`/dashboard/clients/${c.id}`} className="rounded-lg border border-sky-400/30 bg-sky-400/10 px-3 py-1 text-sm text-foreground hover:border-sky-300">
              {c.name} · {c.days} дн.
            </Link>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};

/** Manager/admin: who studies without a paid package and whose package is about to end. */
const MoneyAlerts = ({ unpaid, low }: { unpaid?: { id: string; name: string }[]; low?: { id: string; name: string; remaining: number }[] }) => {
  if (!unpaid?.length && !low?.length) return null;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {!!unpaid?.length && (
        <Card variant="glass" className="border-red-500/40">
          <CardContent className="p-5">
            <p className="flex items-center gap-2 font-bold text-red-300 mb-2">
              <AlertTriangle className="w-5 h-5" /> Занимаются без оплаты: {unpaid.length}
            </p>
            <div className="flex flex-wrap gap-2">
              {unpaid.map((c) => (
                <Link key={c.id} to={`/dashboard/clients/${c.id}`} className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1 text-sm text-foreground hover:border-red-400">
                  {c.name}
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
      {!!low?.length && (
        <Card variant="glass" className="border-amber-400/40">
          <CardContent className="p-5">
            <p className="flex items-center gap-2 font-bold text-amber-300 mb-2">
              <Hourglass className="w-5 h-5" /> Пакет заканчивается: {low.length}
            </p>
            <div className="flex flex-wrap gap-2">
              {low.map((c) => (
                <Link key={c.id} to={`/dashboard/clients/${c.id}`} className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-sm text-foreground hover:border-amber-300">
                  {c.name} · {c.remaining}
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

const SectionTitle = ({ children }: { children: React.ReactNode }) => (
  <h2 className="font-display font-bold text-lg text-foreground mb-3">{children}</h2>
);

const Dashboard = () => {
  const { user, stats } = useAuth();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const reload = () => getOverview().then(setData).catch(() => {});
  useEffect(() => {
    getOverview()
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  if (!user) return null;
  const role = user.role as Role;

  const greeting = (
    <motion.div {...fade(0)}>
      <Card variant="glow" className="overflow-hidden">
        <CardContent className="p-6 flex flex-col sm:flex-row items-center gap-5">
          <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-primary to-secondary flex items-center justify-center overflow-hidden shrink-0 shadow-[var(--shadow-glow-sm)]">
            {user.avatar ? (
              <img src={user.avatar} alt={user.name} className="w-full h-full object-cover" />
            ) : (
              <Sparkles className="w-9 h-9 text-white" />
            )}
          </div>
          <div className="flex-1 text-center sm:text-left">
            <h1 className="text-2xl md:text-3xl font-display font-bold text-foreground">
              Привет, {user.name}! 👋
            </h1>
            {role === "student" ? (
              // Inside the universe a student is a «космотворец» — a creator of worlds.
              <p className="mt-1 text-base text-muted-foreground">
                Добро пожаловать в {SITE.brandAcc}, {SITE.student}!
              </p>
            ) : (
              <Badge className="mt-2 bg-primary/15 text-primary border-primary/40">{ROLE_LABELS[role]}</Badge>
            )}
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );

  const loader = (
    <div className="flex justify-center py-16">
      <Loader2 className="w-8 h-8 animate-spin text-primary" />
    </div>
  );

  const renderRole = () => {
    if (loading || !data) return loader;

    switch (role) {
      case "admin":
        return (
          <>
            <MoneyAlerts unpaid={data.unpaid} low={data.lowPackages} />
            <ChurnCard list={data.churn} />
            <RescheduleRequestsCard showTeacher />
            <motion.div {...fade(1)} className="grid grid-cols-2 xl:grid-cols-4 gap-4">
              <StatTile icon={Users} value={data.users} label="Пользователей" accent="from-blue-500 to-cyan-500" />
              <StatTile icon={BookOpen} value={data.courses} label="Курсов" accent="from-purple-500 to-fuchsia-500" />
              <StatTile icon={Inbox} value={data.newLeads} label="Новых заявок" accent="from-pink-500 to-rose-500" highlight={data.newLeads > 0} />
              <StatTile icon={ClipboardCheck} value={data.pendingSubmissions} label="ДЗ на проверке" accent="from-amber-500 to-orange-500" />
            </motion.div>
            <motion.div {...fade(2)}>
              <SectionTitle>Управление</SectionTitle>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <QuickAction to="/dashboard/admin" icon={Shield} label="Пользователи" accent="from-blue-500 to-cyan-500" />
                <QuickAction to="/dashboard/methodologist" icon={GraduationCap} label="Курсы" accent="from-purple-500 to-fuchsia-500" />
                <QuickAction to="/dashboard/leads" icon={Inbox} label="Заявки" accent="from-pink-500 to-rose-500" />
              </div>
            </motion.div>
          </>
        );

      case "methodologist":
        return (
          <>
            <motion.div {...fade(1)} className="grid grid-cols-2 xl:grid-cols-4 gap-4">
              <StatTile icon={BookOpen} value={data.courses} label="Курсов" accent="from-purple-500 to-fuchsia-500" />
              <StatTile icon={FileText} value={data.drafts} label="Черновиков" accent="from-amber-500 to-orange-500" />
              <StatTile icon={Sparkles} value={data.published} label="Опубликовано" accent="from-emerald-500 to-teal-500" />
              <StatTile icon={Layers} value={data.lessons} label="Уроков" accent="from-blue-500 to-cyan-500" />
            </motion.div>
            <motion.div {...fade(2)} className="flex flex-wrap gap-3">
              <Link to="/dashboard/methodologist"><Button variant="cosmic"><Plus className="w-4 h-4 mr-2" />К курсам</Button></Link>
            </motion.div>
            <motion.div {...fade(3)}>
              <SectionTitle>Недавние курсы</SectionTitle>
              <div className="space-y-2">
                {(data.recentCourses ?? []).map((c: any) => (
                  <Link key={c.id} to={`/dashboard/course-builder/${c.id}`} className="block">
                    <Card variant="glass" className="hover:border-primary/40 transition-colors">
                      <CardContent className="p-4 flex items-center gap-3">
                        <VoxelPlanet seed={c.slug} from={c.colorFrom} to={c.colorTo} type={c.planetType} size={36} spin={false} />
                        <span className="font-semibold text-foreground flex-1">{c.title}</span>
                        <Badge variant="outline">{COURSE_STATUS_LABELS[c.status] ?? c.status}</Badge>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
                {(!data.recentCourses || data.recentCourses.length === 0) && (
                  <p className="text-muted-foreground text-sm">Курсов пока нет.</p>
                )}
              </div>
            </motion.div>
          </>
        );

      case "manager":
        return (
          <>
            <MoneyAlerts unpaid={data.unpaid} low={data.lowPackages} />
            <ChurnCard list={data.churn} />
            <RescheduleRequestsCard showTeacher />
            <motion.div {...fade(1)} className="grid grid-cols-2 lg:grid-cols-3 gap-4">
              <StatTile icon={Inbox} value={data.newLeads} label="Новых заявок" accent="from-pink-500 to-rose-500" highlight={data.newLeads > 0} />
              <StatTile icon={FileText} value={data.totalLeads} label="Всего заявок" accent="from-blue-500 to-cyan-500" />
              <StatTile icon={Library} value={data.courses} label="Курсов в каталоге" accent="from-purple-500 to-fuchsia-500" />
            </motion.div>
            <motion.div {...fade(2)} className="flex flex-wrap gap-3">
              <Link to="/dashboard/leads"><Button variant="cosmic"><Inbox className="w-4 h-4 mr-2" />Заявки</Button></Link>
              <Link to="/dashboard/catalog"><Button variant="glass"><Library className="w-4 h-4 mr-2" />Каталог</Button></Link>
            </motion.div>
            <motion.div {...fade(3)}>
              <SectionTitle>Последние заявки</SectionTitle>
              <div className="space-y-2">
                {(data.recentLeads ?? []).map((l: any) => (
                  <Card key={l.id} variant="glass">
                    <CardContent className="p-4 flex items-center gap-3">
                      <div className="w-2 h-2 rounded-full bg-primary shrink-0" />
                      <span className="font-semibold text-foreground">{l.name}</span>
                      {l.phone && <span className="text-sm text-muted-foreground">{l.phone}</span>}
                      <Link to="/dashboard/leads" className="ml-auto text-primary text-sm hover:underline">Открыть</Link>
                    </CardContent>
                  </Card>
                ))}
                {(!data.recentLeads || data.recentLeads.length === 0) && (
                  <p className="text-muted-foreground text-sm">Заявок пока нет.</p>
                )}
              </div>
            </motion.div>
          </>
        );

      case "teacher": {
        const today: any[] = data.today ?? [];
        return (
          <>
            <RescheduleRequestsCard />
            {/* «Мой день»: today's classes with the meeting link, then what is waiting for the teacher. */}
            <motion.div {...fade(1)}>
              <Card variant="glow">
                <CardContent className="p-6">
                  <div className="flex flex-wrap items-center gap-3 mb-4">
                    <CalendarClock className="w-5 h-5 text-primary" />
                    <h2 className="font-display font-bold text-xl text-foreground">Сегодня</h2>
                    {data.meetingUrl ? (
                      <a href={safeHref(data.meetingUrl)} target="_blank" rel="noreferrer" className="ml-auto">
                        <Button variant="cosmic" size="sm"><Video className="w-4 h-4 mr-2" />Открыть комнату</Button>
                      </a>
                    ) : (
                      <Link to="/dashboard/profile" className="ml-auto text-sm text-primary hover:underline">
                        Добавьте ссылку на занятие в профиле
                      </Link>
                    )}
                  </div>
                  {today.length === 0 ? (
                    <p className="text-base text-muted-foreground">Сегодня занятий нет.</p>
                  ) : (
                    <div className="space-y-2">
                      {today.map((b) => {
                        const past = b.startMin + b.durationMin <= data.nowMin;
                        const live = !past && b.startMin <= data.nowMin;
                        return (
                          <div
                            key={b.id}
                            className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border px-4 py-3 ${
                              live ? "border-primary/60 bg-primary/10" : "border-border/50 bg-card/40"
                            } ${past && b.attendance ? "opacity-60" : ""}`}
                          >
                            <span className="font-heading font-bold tabular-nums text-foreground">
                              {fmtTime(b.startMin)}–{fmtTime(b.startMin + b.durationMin)}
                            </span>
                            <span className="font-semibold text-foreground">{b.student}</span>
                            <span className="text-sm text-muted-foreground">{b.courseTitle}</span>
                            {b.kind === "TRIAL" && (
                              <span className="text-xs px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300">пробное</span>
                            )}
                            <span className="ml-auto text-sm font-semibold">
                              {live ? <span className="text-primary">идёт сейчас</span> : past ? <span className="text-muted-foreground">прошло</span> : null}
                            </span>
                            {b.kind !== "TRIAL" && b.startMin <= data.nowMin && (
                              <AttendanceButtons bookingId={b.id} mark={b.attendance} onDone={reload} />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {data.trialsToMark > 0 && (
                    <Link to="/dashboard/trials" className="mt-4 flex items-center gap-2 text-base text-amber-300 hover:underline">
                      <UserCheck className="w-4 h-4" />
                      Отметьте, как прошли пробные занятия: {data.trialsToMark}
                    </Link>
                  )}
                </CardContent>
              </Card>
            </motion.div>
            <motion.div {...fade(2)} className="grid grid-cols-2 lg:grid-cols-3 gap-4">
              <StatTile icon={Users} value={data.students} label="Учеников" accent="from-blue-500 to-cyan-500" />
              <StatTile icon={ClipboardCheck} value={data.pendingSubmissions} label="ДЗ на проверке" accent="from-amber-500 to-orange-500" highlight={data.pendingSubmissions > 0} />
              <StatTile icon={BookOpen} value={data.courses} label="Курсов веду" accent="from-purple-500 to-fuchsia-500" />
            </motion.div>
            <motion.div {...fade(3)}>
              <SectionTitle>Ждут проверки</SectionTitle>
              <div className="space-y-2">
                {(data.pendingList ?? []).map((s: any) => (
                  <Link key={s.id} to="/dashboard/review" className="block">
                    <Card variant="glass" className="hover:border-primary/40 transition-colors">
                      <CardContent className="p-4 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <FileText className="w-4 h-4 text-primary" />
                        <span className="font-semibold text-foreground">{s.student}</span>
                        <span className="text-sm text-muted-foreground">{s.assignment}</span>
                        <span className="ml-auto text-sm text-amber-300">{waited(s.submittedAt)}</span>
                        <ArrowRight className="w-4 h-4 text-muted-foreground" />
                      </CardContent>
                    </Card>
                  </Link>
                ))}
                {(!data.pendingList || data.pendingList.length === 0) && (
                  <p className="text-muted-foreground text-base">Нет работ на проверке 🎉</p>
                )}
              </div>
            </motion.div>
          </>
        );
      }

      case "student": {
        const c = data.activeCourse;
        const next = c?.next;
        const nc = data.nextClass;
        return (
          <>
            {/* Homework sent back for rework comes first: it blocks nothing, but it is the most urgent. */}
            {data.returned && (
              <motion.div {...fade(1)}>
                <Card variant="glass" className="border-amber-400/50">
                  <CardContent className="p-5 flex flex-col sm:flex-row gap-4 sm:items-center">
                    <RotateCcw className="w-6 h-6 text-amber-300 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-foreground">Доработай задание «{data.returned.title}»</p>
                      {data.returned.note && <p className="text-base text-muted-foreground mt-0.5 break-words">{data.returned.note}</p>}
                    </div>
                    {data.returned.courseId && (
                      <Link
                        to={
                          data.returned.lessonId
                            ? `/dashboard/courses/${data.returned.courseId}/lesson/${data.returned.lessonId}`
                            : `/dashboard/courses/${data.returned.courseId}/assignment/${data.returned.assignmentId}`
                        }
                        className="shrink-0"
                      >
                        <Button variant="cosmic">Исправить</Button>
                      </Link>
                    )}
                  </CardContent>
                </Card>
              </motion.div>
            )}

            {/* «Мой день» for a child: ONE clear next step, then the next class with a «Войти» button. */}
            {c ? (
              <motion.div {...fade(1)}>
                <Card variant="glow">
                  <CardContent className="p-6 flex flex-col sm:flex-row gap-5 sm:items-center">
                    <VoxelPlanet seed={c.slug ?? c.courseId} from={c.colorFrom} to={c.colorTo} type={c.planetType} size={80} className="shrink-0 self-center" />
                    <div className="flex-1 min-w-0">
                      <p className="flex items-center gap-1.5 text-sm font-bold text-primary mb-1">
                        <MapPin className="w-4 h-4" /> Сейчас · {c.title}
                      </p>
                      {c.access === "TRIAL" ? (
                        <>
                          <h2 className="text-xl md:text-2xl font-display font-bold text-foreground">Пробное занятие</h2>
                          <p className="text-base text-muted-foreground mt-1">Всё о пробном занятии — на странице курса.</p>
                        </>
                      ) : next ? (
                        <>
                          <h2 className="text-xl md:text-2xl font-display font-bold text-foreground break-words">
                            {/* Methodologists often name lessons «Урок 5. …» already — don't say it twice. */}
                            {/^урок\s*\d/i.test(next.title) ? next.title : `Урок ${next.number} — ${next.title}`}
                          </h2>
                          <p className="text-base text-muted-foreground mt-1">{STEP_TEXT[next.step].text}</p>
                        </>
                      ) : (
                        <>
                          <h2 className="text-xl md:text-2xl font-display font-bold text-foreground">Планета исследована! 🎉</h2>
                          <p className="text-base text-muted-foreground mt-1">Все локации курса пройдены.</p>
                        </>
                      )}
                      <div className="flex items-center gap-3 mt-3">
                        <Progress value={c.progress} className="flex-1 h-2.5" />
                        <span className="font-heading font-bold tabular-nums text-sm text-primary">{c.progress}%</span>
                      </div>
                    </div>
                    <Link
                      to={
                        next && c.access !== "TRIAL"
                          ? `/dashboard/courses/${c.courseId}/lesson/${next.lessonId}`
                          : `/dashboard/courses/${c.courseId}`
                      }
                      className="shrink-0"
                    >
                      <Button variant="cosmic" size="lg" className="w-full sm:w-auto">
                        <Play className="w-4 h-4 mr-2" />
                        {next && c.access !== "TRIAL" ? STEP_TEXT[next.step].cta : "Открыть курс"}
                      </Button>
                    </Link>
                  </CardContent>
                </Card>
              </motion.div>
            ) : (
              <motion.div {...fade(1)}>
                <Card variant="glass">
                  <CardContent className="p-8 text-center text-base text-muted-foreground">
                    Ты пока не записан на курс. Родители могут записать тебя через менеджера школы.
                  </CardContent>
                </Card>
              </motion.div>
            )}

            {nc && (
              <motion.div {...fade(2)}>
                <Card variant="glass">
                  <CardContent className="p-5 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <CalendarClock className="w-5 h-5 text-primary shrink-0" />
                    <div>
                      <p className="text-sm text-muted-foreground">{nc.kind === "TRIAL" ? "Пробное занятие" : "Следующее занятие"}</p>
                      <p className="text-base font-bold text-foreground">
                        {fmtDay(nc.date)}, {fmtTime(nc.startMin)} · {nc.courseTitle}
                        <span className="font-normal text-muted-foreground"> · {nc.teacher}</span>
                      </p>
                    </div>
                    {nc.meetingUrl && (
                      <a href={safeHref(nc.meetingUrl)} target="_blank" rel="noreferrer" className="sm:ml-auto">
                        <Button variant={nc.today ? "cosmic" : "glass"}>
                          <Video className="w-4 h-4 mr-2" />Войти на занятие
                        </Button>
                      </a>
                    )}
                  </CardContent>
                </Card>
              </motion.div>
            )}

            {/* Stats in one quiet line instead of a second row of tiles. */}
            <motion.div {...fade(3)} className="flex flex-wrap gap-x-6 gap-y-2 text-base text-muted-foreground px-1">
              <span className="flex items-center gap-1.5"><Coins className="w-4 h-4 text-yellow-400" /><b className="text-foreground">{stats?.coins ?? 0}</b> монет</span>
              <span className="flex items-center gap-1.5"><Flame className="w-4 h-4 text-orange-500" /><b className="text-foreground">{stats?.streak ?? 0}</b> дн. подряд</span>
              <Link to="/dashboard/achievements" className="flex items-center gap-1.5 hover:text-foreground"><Trophy className="w-4 h-4 text-primary" /><b className="text-foreground">{stats?.achievements ?? 0}</b> достижений</Link>
              {data.pendingAssignments > 0 && (
                <span className="flex items-center gap-1.5"><ClipboardCheck className="w-4 h-4 text-secondary" /><b className="text-foreground">{data.pendingAssignments}</b> ДЗ к сдаче</span>
              )}
            </motion.div>
          </>
        );
      }

      case "parent":
        return (
          <motion.div {...fade(1)}>
            <SectionTitle>Мои дети</SectionTitle>
            {data.children && data.children.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.children.map((c: any) => (
                  <Card key={c.id} variant="glass">
                    <CardContent className="p-5">
                      <div className="flex items-center gap-3 mb-3">
                        <div className="w-11 h-11 rounded-full bg-gradient-to-br from-primary to-secondary flex items-center justify-center">
                          <Users className="w-5 h-5 text-white" />
                        </div>
                        <div>
                          <p className="font-bold text-foreground">{c.name} {c.surname}</p>
                          <p className="text-xs text-muted-foreground">{c.courses} курс(ов)</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <Progress value={c.progress} className="flex-1 h-2.5" />
                        <span className="font-bold text-xs text-primary">{c.progress}%</span>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <Card variant="glass">
                <CardContent className="p-8 text-center text-muted-foreground">
                  Дети пока не привязаны к вашему аккаунту.
                </CardContent>
              </Card>
            )}
          </motion.div>
        );

      default:
        return null;
    }
  };

  return (
    <DashboardLayout title="Главная">
      <div className="max-w-5xl mx-auto space-y-6">
        {greeting}
        {renderRole()}
      </div>
    </DashboardLayout>
  );
};

export default Dashboard;
