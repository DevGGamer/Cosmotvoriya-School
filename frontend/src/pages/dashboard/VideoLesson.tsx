import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SITE } from "@/lib/site";
import { useParams, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import VoxelPlanet from "@/components/space/VoxelPlanet";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import HomeworkPanel from "@/components/dashboard/HomeworkPanel";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { getLesson, completeLesson } from "@/api/courses";
import { getApiErrorMessage } from "@/api";
import {
  Video,
  RotateCcw,
  Coins,
  Trophy,
  Flag,
  Loader2,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Check,
  Map,
  Lock,
} from "lucide-react";

/**
 * Video with best-effort content protection:
 *  - native download / right-click "save" / Picture-in-Picture disabled
 *  - paused when the tab is hidden (deters background screen capture)
 *  - a roaming, traceable watermark (viewer's name + login) burned over the
 *    frame so any screenshot/recording is identifiable
 * NB: the web cannot truly block OS screenshots/recording — this raises the
 * effort + makes leaks traceable; real prevention needs DRM (EME/Widevine).
 */
const ProtectedVideo = ({
  url,
  onEnded,
  endAction,
}: {
  url: string | null;
  onEnded?: () => void;
  /** Shown over the frame when the video ends: the next step, so nobody hunts for the button. */
  endAction?: { label: string; onClick: () => void } | null;
}) => {
  const { user } = useAuth();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ended, setEnded] = useState(false);
  const mark =
    ([user?.name, user?.surname].filter(Boolean).join(" ") + (user?.login ? ` · ${user.login}` : "")).trim() ||
    SITE.brand;

  useEffect(() => {
    const onVis = () => {
      if (document.hidden) videoRef.current?.pause();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const frame = "relative select-none rounded-2xl overflow-hidden border border-border/60 bg-black shadow-[var(--shadow-card)]";

  if (!url) {
    return (
      <div className={frame}>
        <div className="aspect-video flex flex-col items-center justify-center bg-card/80 text-muted-foreground">
          <Video className="w-10 h-10 mb-2 opacity-40" />
          <p>Видео ещё не загружено</p>
        </div>
      </div>
    );
  }

  const replay = () => {
    setEnded(false);
    const v = videoRef.current;
    if (v) {
      v.currentTime = 0;
      void v.play().catch(() => {});
    }
  };

  return (
    <div className={frame}>
      <video
        ref={videoRef}
        src={url}
        controls
        controlsList="nodownload noremoteplayback noplaybackrate"
        disablePictureInPicture
        draggable={false}
        onContextMenu={(e) => e.preventDefault()}
        onPlay={() => setEnded(false)}
        onEnded={() => {
          setEnded(true);
          onEnded?.();
        }}
        className="w-full block aspect-video bg-black"
      />
      <motion.span
        aria-hidden
        className="pointer-events-none absolute z-10 text-[11px] font-semibold text-white/25 [text-shadow:0_1px_3px_rgba(0,0,0,0.8)] whitespace-nowrap"
        initial={{ left: "6%", top: "10%" }}
        animate={{ left: ["6%", "66%", "28%", "60%", "6%"], top: ["10%", "68%", "44%", "18%", "10%"] }}
        transition={{ duration: 28, repeat: Infinity, ease: "linear" }}
      >
        {mark}
      </motion.span>
      {ended && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-background/80 backdrop-blur-sm p-4 text-center"
        >
          <p className="font-heading text-xl font-bold text-foreground">Видео закончилось</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button variant="glass" onClick={replay}>
              <RotateCcw className="w-4 h-4 mr-2" /> Посмотреть ещё раз
            </Button>
            {endAction && (
              <Button variant="cosmic" onClick={endAction.onClick}>
                {endAction.label} <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            )}
          </div>
        </motion.div>
      )}
    </div>
  );
};

type StepKey = "story" | "teaching" | "homework";
type Step = { key: StepKey; label: string; hint: string };

const STEP_INFO: Record<StepKey, { label: string; hint: string }> = {
  story: { label: "Сюжет", hint: "Что происходит на планете? Короткое видео подводит к уроку." },
  teaching: { label: "Обучение", hint: "Смотрите и повторяйте за преподавателем. Видео можно ставить на паузу." },
  homework: { label: "Задание", hint: "Выполните и отправьте задание — после этого локацию можно завершить." },
};

/** Steps already watched, remembered per lesson on this device. */
const seenKey = (id: string) => `lesson-seen:${id}`;
const readSeen = (id: string): StepKey[] => {
  try {
    return JSON.parse(localStorage.getItem(seenKey(id)) || "[]");
  } catch {
    return [];
  }
};

/** Connected steps: done ones get a tick, the current one is filled. */
const Stepper = ({
  steps,
  cur,
  isDone,
  onPick,
}: {
  steps: Step[];
  cur: number;
  isDone: (s: Step) => boolean;
  onPick: (i: number) => void;
}) => (
  <ol className="flex items-center">
    {steps.map((s, i) => {
      const active = i === cur;
      const done = isDone(s);
      return (
        <li key={s.key} className={`flex items-center ${i < steps.length - 1 ? "flex-1" : ""}`}>
          <button
            type="button"
            onClick={() => onPick(i)}
            aria-current={active ? "step" : undefined}
            className="flex items-center gap-2 rounded-full pr-2 group"
            aria-label={s.label}
          >
            <span
              className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center font-bold border-2 transition-colors ${
                active
                  ? "bg-primary border-primary text-white"
                  : done
                    ? "bg-primary/15 border-primary/60 text-primary"
                    : "border-border text-muted-foreground group-hover:border-primary/50"
              }`}
            >
              {done && !active ? <Check className="w-4 h-4" /> : i + 1}
            </span>
            {/* Phones: three labels don't fit in a row; only the current step keeps its name. */}
            <span className={`font-medium ${active ? "text-foreground" : "hidden text-muted-foreground sm:inline"}`}>{s.label}</span>
          </button>
          {i < steps.length - 1 && (
            <span className={`flex-1 h-0.5 mx-2 sm:mx-3 rounded-full ${done ? "bg-primary/60" : "bg-border"}`} />
          )}
        </li>
      );
    })}
  </ol>
);

const VideoLesson = () => {
  const { courseId, lessonId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [lesson, setLesson] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [finishing, setFinishing] = useState(false);
  const [step, setStep] = useState(0);
  const [seen, setSeen] = useState<StepKey[]>([]);
  const [result, setResult] = useState<{ coinsAwarded: number; awarded: string[]; progress: number } | null>(null);

  const load = useCallback(() => {
    return getLesson(lessonId!)
      .then(setLesson)
      .catch(() => setLesson(null));
  }, [lessonId]);

  useEffect(() => {
    setLoading(true);
    setStep(0); // start each lesson from its first part
    setResult(null);
    setSeen(readSeen(lessonId!));
    load().finally(() => setLoading(false));
  }, [load, lessonId]);

  // The lesson is split into ordered parts; only include parts that exist.
  const steps = useMemo<Step[]>(() => {
    if (!lesson) return [];
    const keys: StepKey[] = [];
    if (lesson.storyVideoUrl) keys.push("story");
    if (lesson.videoUrl) keys.push("teaching");
    if (lesson.homework) keys.push("homework");
    if (keys.length === 0) keys.push("teaching");
    return keys.map((key) => ({ key, ...STEP_INFO[key] }));
  }, [lesson]);

  const markSeen = (key: StepKey) =>
    setSeen((prev) => {
      if (prev.includes(key)) return prev;
      const next = [...prev, key];
      localStorage.setItem(seenKey(lessonId!), JSON.stringify(next));
      return next;
    });

  const goRoadmap = () => navigate(`/dashboard/courses/${courseId}`);
  const goLesson = (id: string) => navigate(`/dashboard/courses/${courseId}/lesson/${id}`);

  const finish = async () => {
    setFinishing(true);
    try {
      const r = await completeLesson(lessonId!);
      setResult({ coinsAwarded: r.coinsAwarded ?? 0, awarded: r.awarded ?? [], progress: r.progress ?? 0 });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      toast({ title: "Не получилось", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setFinishing(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout showBack title="Урок">
        <div className="flex justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </DashboardLayout>
    );
  }
  if (!lesson) {
    return (
      <DashboardLayout showBack title="Урок">
        <p className="text-center text-muted-foreground py-16">Урок недоступен или вы не записаны на курс.</p>
      </DashboardLayout>
    );
  }

  const course = lesson.course ?? {};
  const planet = (size: string) => (
    <VoxelPlanet
      seed={course.slug ?? lesson.courseId}
      from={course.colorFrom}
      to={course.colorTo}
      type={course.planetType}
      className={size}
    />
  );

  // ── Location done: the reward, then where to go next ──
  if (result) {
    return (
      <DashboardLayout showBack title={course.title ?? "Урок"}>
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          className="max-w-xl mx-auto glass-card rounded-3xl p-6 md:p-8 text-center"
        >
          <div className="flex justify-center mb-2">{planet("w-32 h-32")}</div>
          <p className="text-primary font-medium">Локация {lesson.index} из {lesson.total}</p>
          <h2 className="font-heading text-2xl font-bold text-foreground mt-1">Локация пройдена!</h2>
          <p className="text-muted-foreground mt-1 break-words">{lesson.title}</p>

          <div className="flex flex-wrap justify-center gap-2 mt-5">
            {result.coinsAwarded > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 text-amber-300 px-4 py-1.5 font-bold">
                <Coins className="w-4 h-4" /> +{result.coinsAwarded} монет
              </span>
            )}
            {result.awarded.map((name) => (
              <span
                key={name}
                className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 text-primary px-4 py-1.5 font-medium"
              >
                <Trophy className="w-4 h-4" /> {name}
              </span>
            ))}
          </div>

          <div className="mt-6 text-left">
            <div className="flex justify-between mb-2">
              <span className="font-bold text-foreground">Исследовано {result.progress}%</span>
            </div>
            <Progress value={result.progress} className="h-2.5" />
          </div>

          <div className="flex flex-col sm:flex-row gap-3 mt-6">
            {lesson.nextLessonId ? (
              <Button variant="cosmic" className="sm:flex-1" onClick={() => goLesson(lesson.nextLessonId)}>
                Следующая локация <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            ) : (
              <p className="flex-1 font-bold text-green-400 self-center">Планета исследована полностью!</p>
            )}
            <Button variant="glass" className="sm:flex-1" onClick={goRoadmap}>
              <Map className="w-4 h-4 mr-2" /> Карта планеты
            </Button>
          </div>
          {lesson.nextLessonTitle && (
            <p className="text-sm text-muted-foreground mt-3 break-words">Дальше: {lesson.nextLessonTitle}</p>
          )}
        </motion.div>
      </DashboardLayout>
    );
  }

  const cur = Math.min(step, steps.length - 1);
  const current = steps[cur];
  const isLast = cur >= steps.length - 1;
  const hw = lesson.homework;
  const isDone = (s: Step) =>
    s.key === "homework"
      ? !!hw?.submitted && hw.status !== "RETURNED"
      : lesson.completed || seen.includes(s.key);
  const goNextStep = () => {
    markSeen(current.key);
    setStep(cur + 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  // The methodologist's own words about the video beat the generic hint.
  const hintFor = (key: StepKey) =>
    (key === "story" ? lesson.storyNote : key === "teaching" ? lesson.teachingNote : null) || STEP_INFO[key].hint;
  const nextLabel = !isLast ? `Дальше: ${steps[cur + 1].label}` : null;

  return (
    <DashboardLayout showBack title={course.title ?? "Урок"}>
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Where you are */}
        <div className="flex items-center gap-4">
          <div className="hidden sm:block shrink-0">{planet("w-14 h-14")}</div>
          <div className="min-w-0 flex-1">
            <p className="text-sm text-muted-foreground break-words">
              Регион {lesson.moduleIndex} · {lesson.moduleTitle} · локация {lesson.index} из {lesson.total}
            </p>
            <h1 className="font-heading text-xl md:text-2xl font-bold text-foreground leading-tight break-words">
              {lesson.title}
            </h1>
          </div>
          {lesson.completed && (
            <span className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-green-500/15 text-green-400 px-3 py-1 text-sm font-medium shrink-0">
              <CheckCircle2 className="w-4 h-4" /> Пройдена
            </span>
          )}
          <Button variant="ghost" size="sm" onClick={goRoadmap} className="shrink-0">
            <Map className="w-4 h-4 sm:mr-2" />
            <span className="hidden sm:inline">Карта</span>
          </Button>
        </div>

        {steps.length > 1 && (
          <Stepper
            steps={steps}
            cur={cur}
            isDone={isDone}
            onPick={(i) => {
              if (i > cur) markSeen(current.key);
              setStep(i);
            }}
          />
        )}

        {/* The current part */}
        <section className="space-y-3">
          {/* The stepper already names the step; a lone step gets its name here. */}
          <div>
            {steps.length === 1 && (
              <h2 className="font-heading text-lg font-bold text-foreground">{current.label}</h2>
            )}
            <p className="text-muted-foreground whitespace-pre-line">{hintFor(current.key)}</p>
          </div>
          {current.key === "story" && (
            <ProtectedVideo
              key="story"
              url={lesson.storyVideoUrl}
              onEnded={() => markSeen("story")}
              endAction={nextLabel ? { label: nextLabel, onClick: goNextStep } : null}
            />
          )}
          {current.key === "teaching" && (
            <ProtectedVideo
              key="teaching"
              url={lesson.videoUrl}
              onEnded={() => markSeen("teaching")}
              endAction={nextLabel ? { label: nextLabel, onClick: goNextStep } : null}
            />
          )}
          {current.key === "homework" && hw && <HomeworkPanel assignmentId={hw.id} onDone={load} />}
        </section>

        {/* Navigation */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-border/40">
          {cur > 0 ? (
            <Button variant="ghost" onClick={() => setStep(cur - 1)}>
              <ArrowLeft className="w-4 h-4 mr-2" />
              Назад: {steps[cur - 1].label}
            </Button>
          ) : lesson.prevLessonId ? (
            <Button variant="ghost" onClick={() => goLesson(lesson.prevLessonId)}>
              <ArrowLeft className="w-4 h-4 mr-2" />
              Предыдущая локация
            </Button>
          ) : (
            <span />
          )}

          <div className="flex flex-col items-stretch sm:items-end gap-1.5">
            {!isLast ? (
              <Button variant="cosmic" onClick={goNextStep}>
                {nextLabel}
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            ) : lesson.completed ? (
              lesson.nextLessonId ? (
                <Button variant="cosmic" onClick={() => goLesson(lesson.nextLessonId)}>
                  Следующая локация
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              ) : (
                <Button variant="cosmic" onClick={goRoadmap}>
                  <Map className="w-4 h-4 mr-2" />К карте планеты
                </Button>
              )
            ) : (
              lesson.canProceed ? (
                <Button variant="cosmic" onClick={finish} disabled={finishing}>
                  <Flag className="w-4 h-4 mr-2" />
                  {finishing ? "Сохраняем…" : "Завершить локацию"}
                </Button>
              ) : (
                // One action at a time: while the task isn't sent, its own button is the only purple one.
                <p className="flex items-center gap-2 text-sm text-muted-foreground sm:text-right">
                  <Lock className="w-4 h-4 shrink-0" /> Отправьте задание — и локацию можно будет завершить
                </p>
              )
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
};

export default VideoLesson;
