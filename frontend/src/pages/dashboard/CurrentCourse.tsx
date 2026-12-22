import { useEffect, useState } from "react";
import { safeHref } from "@/lib/utils";
import { useParams, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import EmptyState from "@/components/dashboard/EmptyState";
import { getCourseRoadmap } from "@/api/courses";
import VoxelPlanet from "@/components/space/VoxelPlanet";
import { SITE } from "@/lib/site";
import { useAuth } from "@/contexts/AuthContext";
import {
  Check,
  Lock,
  Play,
  Loader2,
  ArrowRight,
  Trophy,
  BookOpen,
  BookOpenText,
  Video,
  Sparkles,
  MapPin,
  CalendarClock,
  User as UserIcon,
} from "lucide-react";

const fmtTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

interface RoadLesson {
  id: string;
  title: string;
  completed: boolean;
  locked: boolean;
  current: boolean;
  hasStory: boolean;
  hasVideo: boolean;
  hasHomework: boolean;
  homeworkStatus?: string | null;
  /** Only for those who may read it: teachers of the course, methodologists, admins. */
  hasGuide?: boolean;
}

const tint = (hex?: string | null) => (hex && /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#9a6cf6");

/** One location on the trail: a node on the line + a card with its name and state. */
const LocationRow = ({
  lesson,
  number,
  first,
  last,
  onOpen,
}: {
  lesson: RoadLesson;
  number: number;
  first: boolean;
  last: boolean;
  onOpen: () => void;
}) => {
  const { completed, locked, current } = lesson;
  const returned = lesson.homeworkStatus === "RETURNED";
  const node = completed
    ? "bg-primary-strong text-white"
    : current
      ? "bg-primary text-white pulse-glow ring-4 ring-primary/25"
      : "bg-muted/40 text-muted-foreground";

  return (
    <li className="relative flex gap-4">
      {/* the trail: dashed line through the node column, joined between rows */}
      <div className="relative w-12 shrink-0 flex justify-center">
        {!first && <span className="absolute top-0 h-1/2 w-1 trail-dash" />}
        {!last && <span className="absolute bottom-0 h-1/2 w-1 trail-dash" />}
        <button
          type="button"
          onClick={locked ? undefined : onOpen}
          disabled={locked}
          aria-label={lesson.title}
          className={`relative z-10 my-auto w-12 h-12 rounded-full flex items-center justify-center transition-transform ${node} ${
            locked ? "cursor-not-allowed" : "hover:scale-110"
          }`}
        >
          {completed ? (
            <Check className="w-6 h-6" />
          ) : locked ? (
            <Lock className="w-5 h-5" />
          ) : (
            <Play className="w-5 h-5" />
          )}
        </button>
      </div>

      <div className="flex-1 min-w-0 py-2">
        <button
          type="button"
          onClick={locked ? undefined : onOpen}
          disabled={locked}
          className={`w-full text-left rounded-2xl border px-4 py-3 transition-colors ${
            current
              ? "border-primary/60 bg-primary/10 hover:bg-primary/15"
              : locked
                ? "border-border/30 bg-card/20 cursor-not-allowed"
                : "border-border/50 bg-card/50 hover:border-primary/50"
          }`}
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className={`text-sm ${current ? "text-primary font-bold" : "text-muted-foreground"}`}>
              {current ? (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" /> Вы здесь
                </span>
              ) : (
                `Локация ${number}`
              )}
            </span>
            {returned && (
              <span className="rounded-full bg-amber-400/15 text-amber-300 px-2.5 py-0.5 text-xs font-medium">
                Задание на доработке
              </span>
            )}
            {lesson.hasGuide && (
              <span className="inline-flex items-center gap-1 text-sm text-emerald-300">
                <BookOpenText className="h-3.5 w-3.5" /> Методичка
              </span>
            )}
            {completed && !returned && <span className="text-sm text-green-400">Пройдена</span>}
          </div>
          <p className={`font-bold mt-0.5 ${locked ? "text-muted-foreground" : "text-foreground"}`}>{lesson.title}</p>
          <div className="flex flex-wrap items-center justify-between gap-2 mt-1 empty:hidden">
            {locked && <span className="text-sm text-muted-foreground">Откроется после предыдущей локации</span>}
            {current && (
              <span className="ml-auto inline-flex items-center gap-1 text-sm font-bold text-primary">
                {lesson.completed ? "Повторить" : "Продолжить"} <ArrowRight className="w-4 h-4" />
              </span>
            )}
          </div>
        </button>
      </div>
    </li>
  );
};

const CurrentCourse = () => {
  const { courseId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    getCourseRoadmap(courseId!)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [courseId]);

  if (loading) {
    return (
      <DashboardLayout showBack title="Курс">
        <div className="flex justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </DashboardLayout>
    );
  }
  if (!data?.course) {
    return (
      <DashboardLayout showBack title="Курс">
        <EmptyState icon={BookOpen} title="Курс недоступен" description="Курс не найден или вы не записаны на него." />
      </DashboardLayout>
    );
  }

  // Trial access — locked roadmap; show course info + teacher + connect link instead.
  if (data.access === "TRIAL") {
    const t = data.trial || {};
    return (
      <DashboardLayout showBack title={data.course.title}>
        <div className="max-w-2xl mx-auto space-y-5">
          <Card variant="glow">
            <CardContent className="p-6">
              <div className="flex items-center gap-4">
                <VoxelPlanet
                  seed={data.course.slug ?? data.course.id}
                  from={data.course.colorFrom}
                  to={data.course.colorTo}
                  type={data.course.planetType}
                  size={80}
                  className="shrink-0"
                />
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 text-amber-300 px-3 py-1 text-xs font-medium mb-2">
                    <Sparkles className="w-3.5 h-3.5" /> Пробное занятие
                  </span>
                  <h2 className="font-heading text-2xl font-bold text-foreground leading-tight">Планета «{data.course.title}»</h2>
                </div>
              </div>
              {data.course.description && <p className="text-muted-foreground mt-4">{data.course.description}</p>}
            </CardContent>
          </Card>

          <Card variant="glass">
            <CardContent className="p-6 space-y-4">
              <h3 className="font-display font-bold text-foreground flex items-center gap-2">
                <Video className="w-4 h-4 text-primary" /> Ваше пробное занятие
              </h3>
              {t.booking?.date && (
                <div className="flex items-center gap-2 text-sm text-foreground">
                  <CalendarClock className="w-4 h-4 text-muted-foreground" />
                  {new Date(`${t.booking.date}T00:00:00`).toLocaleDateString("ru-RU", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  })}{" "}
                  в {fmtTime(t.booking.startMin)}
                </div>
              )}
              {t.teacher && (
                <div className="flex items-center gap-2 text-sm text-foreground">
                  <UserIcon className="w-4 h-4 text-muted-foreground" /> Преподаватель: {t.teacher.name} {t.teacher.surname}
                </div>
              )}
              {t.teacher?.meetingUrl ? (
                <Button variant="cosmic" className="w-full" asChild>
                  <a href={safeHref(t.teacher.meetingUrl)} target="_blank" rel="noreferrer">
                    <Video className="w-4 h-4 mr-2" /> Подключиться к занятию
                  </a>
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Ссылка на занятие появится здесь — уточните у менеджера или преподавателя.
                </p>
              )}
            </CardContent>
          </Card>

          {data.modules?.length > 0 && (
            <Card variant="glass">
              <CardContent className="p-6">
                <h3 className="font-display font-bold text-foreground flex items-center gap-2 mb-3">
                  <Lock className="w-4 h-4 text-muted-foreground" /> Регионы планеты
                </h3>
                <ul className="space-y-2">
                  {data.modules.map((m: any, i: number) => (
                    <li key={m.id} className="flex items-center gap-2 text-sm text-muted-foreground">
                      <span className="font-bold text-primary">Регион {i + 1}</span>
                      {m.title}
                      <span className="ml-auto">{m.lessons.length} лок.</span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground mt-4">
                  Все локации планеты откроются после покупки курса.
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      </DashboardLayout>
    );
  }

  // Teachers and methodologists have no progress of their own: a location opens its guide.
  const readsGuides = ["teacher", "methodologist", "admin"].includes(user?.role ?? "");
  const openLesson = (id: string) => navigate(`/dashboard/courses/${courseId}/lesson/${id}${readsGuides ? "/guide" : ""}`);
  const all: RoadLesson[] = data.modules.flatMap((m: any) => m.lessons);
  const current = all.find((l) => l.current) ?? null;
  const finished = data.total > 0 && data.done >= data.total;
  const regionsDone = data.modules.filter(
    (m: any) => m.lessons.length > 0 && m.lessons.every((l: RoadLesson) => l.completed),
  ).length;
  let counter = 0;

  return (
    <DashboardLayout showBack title={data.course.title}>
      <div className="max-w-6xl mx-auto grid gap-6 lg:grid-cols-[300px_1fr] items-start">
        {/* Planet panel: what this planet is, how far you got, one button to go on */}
        <aside className="glass-card rounded-3xl p-5 lg:p-6 lg:sticky lg:top-24">
          <div className="flex lg:flex-col items-center gap-4 lg:gap-2 lg:text-center">
            <div
              className="shrink-0 rounded-full flex items-center justify-center"
              style={{
                background: `radial-gradient(circle, ${tint(data.course.colorFrom)}40 0%, ${tint(data.course.colorTo)}12 50%, transparent 72%)`,
              }}
            >
              <VoxelPlanet
                seed={data.course.slug ?? data.course.id}
                from={data.course.colorFrom}
                to={data.course.colorTo}
                type={data.course.planetType}
                className="w-24 h-24 lg:w-44 lg:h-44"
                title={`Планета «${data.course.title}»`}
              />
            </div>
            <div className="min-w-0 flex-1 lg:w-full">
              <p className="text-sm font-medium text-primary">Планета {SITE.brandGen}</p>
              <h2 className="font-heading text-xl font-bold text-foreground leading-tight break-words">
                {data.course.title}
              </h2>
            </div>
          </div>

          {!readsGuides && (
            <div className="mt-5">
              <div className="flex items-baseline justify-between gap-2 mb-2">
                <span className="font-bold text-foreground">Исследовано {data.progress}%</span>
                <span className="text-sm text-muted-foreground">
                  {data.done} из {data.total}
                </span>
              </div>
              <Progress value={data.progress} className="h-2.5" />
              <p className="text-sm text-muted-foreground mt-2">
                Регионов пройдено: {regionsDone} из {data.modules.length}
              </p>
            </div>
          )}

          {current ? (
            <div className="mt-5">
              <p className="text-sm text-muted-foreground">Следующая локация</p>
              <p className="font-bold text-foreground mb-3 break-words">{current.title}</p>
              <Button variant="cosmic" className="w-full" onClick={() => openLesson(current.id)}>
                <Play className="w-4 h-4 mr-2" />
                {data.done === 0 ? "Начать" : "Продолжить"}
              </Button>
            </div>
          ) : finished ? (
            <div className="mt-5 rounded-2xl bg-green-500/10 border border-green-500/30 p-4 text-center">
              <Trophy className="w-6 h-6 text-green-400 mx-auto mb-1" />
              <p className="font-bold text-foreground">Планета исследована!</p>
              <p className="text-sm text-muted-foreground">Любую локацию можно пройти ещё раз.</p>
            </div>
          ) : null}
        </aside>

        {/* The trail across the regions */}
        {data.modules.length === 0 ? (
          <EmptyState icon={BookOpen} title="Уроков пока нет" description="Методист ещё наполняет курс." />
        ) : (
          <div className="space-y-5">
            {data.modules.map((m: any, mi: number) => {
              const lessons: RoadLesson[] = m.lessons;
              const doneHere = lessons.filter((l) => l.completed).length;
              const closed = lessons.length > 0 && lessons.every((l) => l.locked);
              const color = tint(mi % 2 === 0 ? data.course.colorFrom : data.course.colorTo);
              return (
                <motion.section
                  key={m.id}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-40px" }}
                  className={`rounded-3xl border p-4 md:p-5 ${closed ? "opacity-70" : ""}`}
                  style={{ backgroundColor: `${color}0d`, borderColor: `${color}30` }}
                >
                  <header className="flex items-center gap-3 mb-3">
                    <span
                      className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center font-heading font-bold text-white"
                      style={{ backgroundColor: `${color}aa` }}
                    >
                      {closed ? <Lock className="w-4 h-4" /> : mi + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-muted-foreground">Регион {mi + 1}</p>
                      <h3 className="font-heading font-bold text-foreground leading-tight break-words">{m.title}</h3>
                    </div>
                    <span className="text-sm text-muted-foreground shrink-0">
                      {readsGuides ? `${lessons.length} лок.` : `${doneHere} из ${lessons.length}`}
                    </span>
                  </header>
                  {lessons.length === 0 ? (
                    <p className="text-sm text-muted-foreground pl-1">Локаций пока нет.</p>
                  ) : (
                    <ol>
                      {lessons.map((l, li) => {
                        counter += 1;
                        return (
                          <LocationRow
                            key={l.id}
                            lesson={l}
                            number={counter}
                            first={li === 0}
                            last={li === lessons.length - 1}
                            onOpen={() => openLesson(l.id)}
                          />
                        );
                      })}
                    </ol>
                  )}
                </motion.section>
              );
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default CurrentCourse;
