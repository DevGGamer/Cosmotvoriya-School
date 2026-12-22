import { useEffect, useRef, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import {
  addLesson,
  addModule,
  deleteLesson,
  deleteModule,
  reorderLessons,
  reorderModules,
  updateLesson,
  updateModule,
  uploadLessonVideo,
  getLessonVideoUrls,
  getLessonGuide,
  saveLessonGuide,
  LESSON_GUIDE_MAX,
  type CourseLesson,
  type CourseModule,
  type CourseStructure,
} from "@/api/courses";
import HomeworkEditorDialog from "@/components/dashboard/HomeworkEditorDialog";
import GuideMarkdown from "@/components/dashboard/GuideMarkdown";
import {
  BookOpenText,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Eye,
  Film,
  GraduationCap,
  GripVertical,
  Map as MapIcon,
  Pencil,
  Play,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";

/** `ids` with `from` moved to the position of `to`. */
const moveId = (ids: string[], from: string, to: string) => {
  const out = ids.filter((x) => x !== from);
  out.splice(ids.indexOf(to), 0, from);
  return out;
};

type Selection = { kind: "module" | "lesson"; id: string } | null;

interface Props {
  course: CourseStructure;
  /** Homework of the course by lesson id. */
  hw: Record<string, any>;
  /** Re-reads the course structure (keeps unsaved course fields). */
  reload: () => Promise<unknown>;
}

/** A short "saved" mark next to a field that saves itself when you leave it. */
const useSavedFlash = () => {
  const [key, setKey] = useState<string | null>(null);
  const timer = useRef<number>();
  const flash = (k: string) => {
    setKey(k);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setKey(null), 2000);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return { savedKey: key, flash };
};

const SavedMark = ({ show }: { show: boolean }) =>
  show ? (
    <span className="inline-flex items-center gap-1 text-sm text-emerald-300">
      <Check className="h-4 w-4" /> Сохранено
    </span>
  ) : null;

/** Which parts of a lesson are filled in: story video, teaching video, homework. */
const lessonParts = (l: CourseLesson, hw: Record<string, any>) => [
  { key: "story", label: "Сюжет", icon: Film, done: !!l.storyVideoKey },
  { key: "teaching", label: "Обучение", icon: GraduationCap, done: !!l.videoKey },
  { key: "homework", label: "Задание", icon: ClipboardList, done: !!hw[l.id] },
];

const PartDots = ({ lesson, hw }: { lesson: CourseLesson; hw: Record<string, any> }) => (
  <span className="flex shrink-0 items-center gap-1">
    {lessonParts(lesson, hw).map((p) => (
      <p.icon
        key={p.key}
        className={`h-3.5 w-3.5 ${p.done ? "text-emerald-400" : "text-muted-foreground/35"}`}
        aria-label={`${p.label}: ${p.done ? "есть" : "нет"}`}
      />
    ))}
  </span>
);

/** "+ Урок" / "+ Модуль": a quiet link that turns into a field with a button. */
const AddInline = ({
  label,
  placeholder,
  onAdd,
  big,
}: {
  label: string;
  placeholder: string;
  onAdd: (title: string) => Promise<unknown>;
  big?: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!value.trim()) return;
    setBusy(true);
    try {
      await onAdd(value.trim());
      setValue("");
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-primary hover:bg-primary/10 ${big ? "font-semibold" : "text-sm"}`}
      >
        <Plus className="h-4 w-4" /> {label}
      </button>
    );
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Input
        autoFocus
        value={value}
        placeholder={placeholder}
        className="h-9"
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
      />
      <Button type="submit" size="sm" variant="cosmic" className="h-9" disabled={busy || !value.trim()}>
        Добавить
      </Button>
    </form>
  );
};

const ProgramTab = ({ course, hw, reload }: Props) => {
  const { toast } = useToast();
  const modules = course.modules;
  const allLessons = modules.flatMap((m) => m.lessons);
  const [sel, setSel] = useState<Selection>(() =>
    allLessons[0] ? { kind: "lesson", id: allLessons[0].id } : modules[0] ? { kind: "module", id: modules[0].id } : null,
  );
  const [videoProgress, setVideoProgress] = useState<Record<string, number>>({});
  const { savedKey, flash } = useSavedFlash();
  const editorRef = useRef<HTMLDivElement>(null);

  // Drag to reorder: a row is draggable only while its handle is held.
  const [armed, setArmed] = useState<string | null>(null);
  const [dragging, setDragging] = useState<{ kind: "module" | "lesson"; id: string; moduleId?: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const endDrag = () => {
    setDragging(null);
    setOver(null);
    setArmed(null);
  };

  // Keep the selection valid after the structure changes (deleted lesson → its module).
  useEffect(() => {
    if (sel?.kind === "lesson" && allLessons.some((l) => l.id === sel.id)) return;
    if (sel?.kind === "module" && modules.some((m) => m.id === sel.id)) return;
    setSel(allLessons[0] ? { kind: "lesson", id: allLessons[0].id } : modules[0] ? { kind: "module", id: modules[0].id } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course]);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      const res = await fn();
      await reload();
      return res;
    } catch (e) {
      toast({ title: "Не получилось", description: getApiErrorMessage(e), variant: "destructive" });
      return undefined;
    }
  };

  const select = (s: Selection) => {
    setSel(s);
    // On a phone the editor is under the outline: bring it into view.
    if (window.matchMedia("(max-width: 1023px)").matches) {
      window.setTimeout(() => editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
  };

  const moduleIds = modules.map((m) => m.id);
  const moveModule = (ids: string[]) => run(() => reorderModules(course.id, ids));
  const moveLesson = (moduleId: string, ids: string[]) => run(() => reorderLessons(moduleId, ids));

  const handleVideo = async (lessonId: string, file: File, kind: "story" | "teaching") => {
    const key = `${lessonId}:${kind}`;
    setVideoProgress((p) => ({ ...p, [key]: 0 }));
    try {
      await uploadLessonVideo(lessonId, file, kind, (e) => {
        const pct = e.total ? Math.round((e.loaded / e.total) * 100) : 0;
        setVideoProgress((p) => ({ ...p, [key]: pct }));
      });
      toast({ title: "Видео загружено" });
      await reload();
    } catch (e) {
      toast({ title: "Видео не загрузилось", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setVideoProgress((p) => {
        const n = { ...p };
        delete n[key];
        return n;
      });
    }
  };

  const addFirstModule = async (title: string) => {
    const m = (await run(() => addModule(course.id, { title }))) as { id?: string } | undefined;
    if (m?.id) setSel({ kind: "module", id: m.id });
  };
  const addLessonTo = async (moduleId: string, title: string) => {
    const l = (await run(() => addLesson(moduleId, { title }))) as { id?: string } | undefined;
    if (l?.id) select({ kind: "lesson", id: l.id });
  };

  if (modules.length === 0) {
    return (
      <Card variant="glass">
        <CardContent className="mx-auto max-w-lg space-y-5 p-8 text-center">
          <MapIcon className="mx-auto h-10 w-10 text-primary" />
          <div className="space-y-2">
            <h2 className="font-heading text-xl font-bold text-foreground">Программа пока пустая</h2>
            <p className="text-muted-foreground">
              Курс — это планета. Модули — её регионы, уроки — локации. В каждой локации ученик смотрит сюжет, потом
              обучение и делает задание. Начните с первого модуля.
            </p>
          </div>
          <div className="text-left">
            <AddInline big label="Добавить первый модуль" placeholder="Например: Знакомство с Python" onAdd={addFirstModule} />
          </div>
        </CardContent>
      </Card>
    );
  }

  const selModule =
    sel?.kind === "module"
      ? modules.find((m) => m.id === sel.id)
      : modules.find((m) => m.lessons.some((l) => l.id === sel?.id));
  const selLesson = sel?.kind === "lesson" ? selModule?.lessons.find((l) => l.id === sel.id) : undefined;
  const mi = selModule ? moduleIds.indexOf(selModule.id) : -1;

  return (
    <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)]">
      {/* ── Outline: regions and their locations ── */}
      <Card variant="glass" className="h-fit lg:sticky lg:top-20">
        <CardContent className="space-y-3 p-3">
          {modules.map((m, i) => {
            const lessonIds = m.lessons.map((l) => l.id);
            const moduleSelected = sel?.kind === "module" && sel.id === m.id;
            return (
              <div
                key={m.id}
                draggable={armed === m.id}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  setDragging({ kind: "module", id: m.id });
                }}
                onDragEnd={endDrag}
                onDragOver={(e) => {
                  if (dragging?.kind !== "module" || dragging.id === m.id) return;
                  e.preventDefault();
                  setOver(m.id);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragging?.kind === "module" && dragging.id !== m.id) moveModule(moveId(moduleIds, dragging.id, m.id));
                  endDrag();
                }}
                className={`rounded-xl ${dragging?.id === m.id ? "opacity-50" : ""} ${over === m.id ? "ring-2 ring-primary" : ""}`}
              >
                <div className={`group flex items-center gap-1 rounded-lg ${moduleSelected ? "bg-primary/15" : "hover:bg-white/5"}`}>
                  <span
                    className="cursor-grab px-1 py-2 text-muted-foreground/50 hover:text-foreground active:cursor-grabbing"
                    title="Перетащите, чтобы поменять порядок модулей"
                    onMouseDown={() => setArmed(m.id)}
                    onMouseUp={() => setArmed(null)}
                  >
                    <GripVertical className="h-4 w-4" />
                  </span>
                  <button
                    type="button"
                    onClick={() => select({ kind: "module", id: m.id })}
                    className="min-w-0 flex-1 py-2 pr-2 text-left"
                  >
                    <span className="block text-xs font-semibold uppercase tracking-wide text-primary">Регион {i + 1}</span>
                    <span className="block line-clamp-2 font-semibold leading-snug text-foreground">{m.title}</span>
                  </button>
                </div>
                <ol className="mt-1 space-y-0.5 pl-3">
                  {m.lessons.map((l, li) => {
                    const active = sel?.kind === "lesson" && sel.id === l.id;
                    return (
                      <li
                        key={l.id}
                        draggable={armed === l.id}
                        onDragStart={(e) => {
                          e.stopPropagation();
                          e.dataTransfer.effectAllowed = "move";
                          setDragging({ kind: "lesson", id: l.id, moduleId: m.id });
                        }}
                        onDragEnd={endDrag}
                        onDragOver={(e) => {
                          if (dragging?.kind !== "lesson" || dragging.moduleId !== m.id || dragging.id === l.id) return;
                          e.preventDefault();
                          e.stopPropagation();
                          setOver(l.id);
                        }}
                        onDrop={(e) => {
                          if (dragging?.kind !== "lesson") return;
                          e.preventDefault();
                          e.stopPropagation();
                          if (dragging.moduleId === m.id && dragging.id !== l.id) moveLesson(m.id, moveId(lessonIds, dragging.id, l.id));
                          endDrag();
                        }}
                        className={`group flex items-center gap-1 rounded-lg ${active ? "bg-primary/15 ring-1 ring-primary/50" : "hover:bg-white/5"} ${
                          dragging?.id === l.id ? "opacity-50" : ""
                        } ${over === l.id ? "ring-2 ring-primary" : ""}`}
                      >
                        <span
                          className="cursor-grab px-1 py-2 text-muted-foreground/40 opacity-0 group-hover:opacity-100 hover:text-foreground active:cursor-grabbing"
                          title="Перетащите, чтобы поменять порядок уроков"
                          onMouseDown={() => setArmed(l.id)}
                          onMouseUp={() => setArmed(null)}
                        >
                          <GripVertical className="h-3.5 w-3.5" />
                        </span>
                        <button
                          type="button"
                          onClick={() => select({ kind: "lesson", id: l.id })}
                          className="flex min-w-0 flex-1 items-center gap-2 py-2 pr-2 text-left"
                        >
                          <span className="w-5 shrink-0 text-sm tabular-nums text-muted-foreground">{li + 1}.</span>
                          <span className={`min-w-0 flex-1 line-clamp-2 text-sm leading-snug ${active ? "text-foreground" : "text-foreground/85"}`}>{l.title}</span>
                          <PartDots lesson={l} hw={hw} />
                        </button>
                      </li>
                    );
                  })}
                  <li>
                    <AddInline label="Урок" placeholder="Название урока" onAdd={(t) => addLessonTo(m.id, t)} />
                  </li>
                </ol>
              </div>
            );
          })}
          <div className="border-t border-border/50 pt-3">
            <AddInline big label="Модуль" placeholder="Название модуля" onAdd={addFirstModule} />
          </div>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><Film className="h-3.5 w-3.5 text-emerald-400" /> сюжет</span>
            <span className="flex items-center gap-1"><GraduationCap className="h-3.5 w-3.5 text-emerald-400" /> обучение</span>
            <span className="flex items-center gap-1"><ClipboardList className="h-3.5 w-3.5 text-emerald-400" /> задание</span>
            <span>серым — ещё нет</span>
          </p>
        </CardContent>
      </Card>

      {/* ── Editor of the selected lesson or module ── */}
      <div ref={editorRef} className="min-w-0 scroll-mt-20">
        {selLesson && selModule ? (
          <LessonEditor
            key={selLesson.id}
            courseId={course.id}
            lesson={selLesson}
            module={selModule}
            moduleIndex={mi}
            hw={hw}
            videoProgress={videoProgress}
            savedKey={savedKey}
            onVideo={handleVideo}
            onSaved={() => reload()}
            onTitle={async (title) => {
              if (title !== selLesson.title && (await run(() => updateLesson(selLesson.id, { title }))) !== undefined) flash("title");
            }}
            onNote={async (field, value) => {
              const v = value.trim() || null;
              if (v === (selLesson[field] ?? null)) return;
              if ((await run(() => updateLesson(selLesson.id, { title: selLesson.title, [field]: v }))) !== undefined) flash(field);
            }}
            onMove={(dir) => {
              const ids = selModule.lessons.map((l) => l.id);
              const at = ids.indexOf(selLesson.id);
              moveLesson(selModule.id, moveId(ids, selLesson.id, ids[at + dir]));
            }}
            onDelete={() => {
              if (!window.confirm(`Удалить урок «${selLesson.title}»? Его видео, задание и методичка тоже удалятся.`)) return;
              run(() => deleteLesson(selLesson.id));
            }}
          />
        ) : selModule ? (
          <ModuleEditor
            key={selModule.id}
            module={selModule}
            index={mi}
            total={modules.length}
            hw={hw}
            savedKey={savedKey}
            onTitle={async (title) => {
              if (title !== selModule.title && (await run(() => updateModule(selModule.id, { title }))) !== undefined) flash("module");
            }}
            onMove={(dir) => moveModule(moveId(moduleIds, selModule.id, moduleIds[mi + dir]))}
            onOpenLesson={(id) => select({ kind: "lesson", id })}
            onAddLesson={(t) => addLessonTo(selModule.id, t)}
            onDelete={() => {
              const n = selModule.lessons.length;
              const what = n ? ` и ${n} ${n === 1 ? "урок" : n < 5 ? "урока" : "уроков"} в нём` : "";
              if (!window.confirm(`Удалить модуль «${selModule.title}»${what}?`)) return;
              run(() => deleteModule(selModule.id));
            }}
          />
        ) : null}
      </div>
    </div>
  );
};

/* ───────────────────────── Lesson editor ───────────────────────── */

const MoveButtons = ({ onUp, onDown, what }: { onUp?: () => void; onDown?: () => void; what: string }) => (
  <div className="flex items-center rounded-lg border border-border/60">
    <button
      type="button"
      className="p-2 text-muted-foreground hover:text-foreground disabled:opacity-30"
      disabled={!onUp}
      onClick={onUp}
      aria-label={`${what} выше`}
      title={`${what} выше`}
    >
      <ChevronUp className="h-4 w-4" />
    </button>
    <button
      type="button"
      className="border-l border-border/60 p-2 text-muted-foreground hover:text-foreground disabled:opacity-30"
      disabled={!onDown}
      onClick={onDown}
      aria-label={`${what} ниже`}
      title={`${what} ниже`}
    >
      <ChevronDown className="h-4 w-4" />
    </button>
  </div>
);

const StepCard = ({
  n,
  icon: Icon,
  title,
  hint,
  done,
  status,
  children,
}: {
  n?: number;
  icon: typeof Film;
  title: string;
  hint: string;
  done: boolean;
  status: string;
  children: React.ReactNode;
}) => (
  <div className="rounded-2xl border border-border/60 bg-card/40 p-4 sm:p-5">
    <div className="flex flex-wrap items-start gap-3">
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
          done ? "bg-emerald-500/15 text-emerald-300" : "bg-white/5 text-muted-foreground"
        }`}
      >
        <Icon className="h-5 w-5" />
      </span>
      {/* The status sits next to the title (under it on phones), so the hint keeps the full width. */}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="font-semibold text-foreground">
            {n ? `${n}. ` : ""}
            {title}
          </h3>
          <span
            className={`rounded-full px-2.5 py-0.5 text-sm ${
              done ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-400/10 text-amber-300"
            }`}
          >
            {status}
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
      </div>
    </div>
    <div className="mt-4 space-y-3">{children}</div>
  </div>
);

const VideoStep = ({
  n,
  kind,
  lesson,
  progress,
  savedKey,
  onVideo,
  onNote,
}: {
  n: number;
  kind: "story" | "teaching";
  lesson: CourseLesson;
  progress: number | undefined;
  savedKey: string | null;
  onVideo: (file: File) => void;
  onNote: (value: string) => void;
}) => {
  const story = kind === "story";
  const has = !!(story ? lesson.storyVideoKey : lesson.videoKey);
  const field = story ? "storyNote" : "teachingNote";
  const note = (story ? lesson.storyNote : lesson.teachingNote) ?? "";
  const [len, setLen] = useState(note.length);
  const fileRef = useRef<HTMLInputElement>(null);
  // Preview of what is uploaded: the link is asked for only when the methodologist opens it.
  const [preview, setPreview] = useState<{ open: boolean; url: string | null; loading: boolean }>({ open: false, url: null, loading: false });
  const uploadingNow = progress !== undefined;
  const wasUploading = useRef(false);
  useEffect(() => {
    // A new video was just uploaded: drop the old link so the next preview shows the new file.
    if (wasUploading.current && !uploadingNow) setPreview({ open: false, url: null, loading: false });
    wasUploading.current = uploadingNow;
  }, [uploadingNow]);
  const togglePreview = async () => {
    if (preview.open) return setPreview((p) => ({ ...p, open: false }));
    if (preview.url) return setPreview((p) => ({ ...p, open: true }));
    setPreview({ open: true, url: null, loading: true });
    try {
      const urls = await getLessonVideoUrls(lesson.id);
      setPreview({ open: true, url: story ? urls.story : urls.teaching, loading: false });
    } catch {
      setPreview({ open: true, url: null, loading: false });
    }
  };
  return (
    <StepCard
      n={n}
      icon={story ? Film : GraduationCap}
      title={story ? "Сюжет" : "Обучение"}
      hint={story ? "Короткая история: куда попал экипаж и зачем ему этот урок." : "Видео, где объясняем тему урока."}
      done={has}
      status={has ? "Видео загружено" : "Нет видео"}
    >
      <input
        ref={fileRef}
        type="file"
        accept="video/mp4,video/webm"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onVideo(f);
        }}
      />
      {progress !== undefined ? (
        <div className="flex items-center gap-3">
          <Progress value={progress} className="h-2 flex-1" />
          <span className="w-12 text-right text-sm tabular-nums text-muted-foreground">{progress}%</span>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {has && (
            <Button variant={preview.open ? "cosmic" : "glass"} size="sm" onClick={togglePreview}>
              <Play className="mr-2 h-4 w-4" /> {preview.open ? "Скрыть видео" : "Посмотреть видео"}
            </Button>
          )}
          <Button variant={has ? "ghost" : "cosmic"} size="sm" onClick={() => fileRef.current?.click()}>
            <Upload className="mr-2 h-4 w-4" /> {has ? "Заменить" : "Загрузить видео"}
          </Button>
        </div>
      )}
      {preview.open && has && !uploadingNow && (
        <div className="overflow-hidden rounded-xl border border-border/60 bg-black">
          {preview.loading ? (
            <div className="flex aspect-video items-center justify-center text-muted-foreground">Загружаем…</div>
          ) : preview.url ? (
            <video src={preview.url} controls preload="metadata" className="aspect-video w-full" />
          ) : (
            <div className="flex aspect-video items-center justify-center px-4 text-center text-muted-foreground">
              Не удалось открыть видео. Попробуйте позже.
            </div>
          )}
        </div>
      )}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={`${lesson.id}-${field}`} className="text-sm font-medium text-foreground">
            Подпись над видео <span className="font-normal text-muted-foreground">— видит ученик</span>
          </label>
          <SavedMark show={savedKey === field} />
        </div>
        <Textarea
          id={`${lesson.id}-${field}`}
          rows={3}
          maxLength={300}
          defaultValue={note}
          placeholder={story ? "О чём сюжет — одной-двумя фразами" : "Что ученик узнает из видео"}
          onChange={(e) => setLen(e.target.value.length)}
          onBlur={(e) => onNote(e.target.value)}
        />
        <p className="text-right text-xs text-muted-foreground">{len}/300 · сохраняется само</p>
      </div>
    </StepCard>
  );
};

/** Teacher's guide: Markdown pasted or loaded from a file. Saves itself; students never see it. */
const GuideStep = ({ lessonId }: { lessonId: string }) => {
  const { toast } = useToast();
  const [state, setState] = useState<"loading" | "error" | "ready">("loading");
  const [text, setText] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const latest = useRef({ text: "", saved: "" });
  latest.current = { text, saved };

  const load = () => {
    setState("loading");
    getLessonGuide(lessonId)
      .then((g) => {
        setText(g.content);
        setSaved(g.content);
        setState("ready");
      })
      // Never show an empty field here: typing into it would overwrite the stored guide.
      .catch(() => setState("error"));
  };
  useEffect(load, [lessonId]);

  const save = async (value: string) => {
    if (value === latest.current.saved) return;
    setBusy(true);
    try {
      await saveLessonGuide(lessonId, value);
      setSaved(value);
    } catch (e) {
      toast({ title: "Методичка не сохранилась", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  // Save a moment after typing stops, and whatever is left when another lesson is opened.
  useEffect(() => {
    if (state !== "ready" || text === saved) return;
    const t = window.setTimeout(() => save(text), 1500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  useEffect(
    () => () => {
      if (latest.current.text !== latest.current.saved) void saveLessonGuide(lessonId, latest.current.text).catch(() => {});
    },
    [lessonId],
  );

  const loadFile = async (file: File) => {
    const value = (await file.text()).replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
    if (value.length > LESSON_GUIDE_MAX) {
      toast({ title: "Файл слишком большой", description: "Методичка — до 200 000 символов.", variant: "destructive" });
      return;
    }
    if (text.trim() && !window.confirm("Заменить текущую методичку текстом из файла?")) return;
    setText(value);
    setPreview(true);
  };

  const has = !!text.trim();
  return (
    <StepCard
      icon={BookOpenText}
      title="Методичка преподавателю"
      hint="Ученик её не видит."
      done={has}
      status={state === "loading" ? "Загружаем…" : state === "error" ? "Не загрузилась" : has ? "Методичка есть" : "Нет методички"}
    >
      {state === "error" && (
        <Button variant="glass" size="sm" onClick={load}>
          Попробовать ещё раз
        </Button>
      )}
      {state === "ready" && (
        <>
          <input
            ref={fileRef}
            type="file"
            accept=".md,.markdown,.txt,text/markdown,text/plain"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void loadFile(f);
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant={has ? "glass" : "cosmic"} size="sm" onClick={() => fileRef.current?.click()}>
              <Upload className="mr-2 h-4 w-4" /> Загрузить .md
            </Button>
            {has && (
              <Button variant="ghost" size="sm" onClick={() => setPreview((p) => !p)}>
                {preview ? <Pencil className="mr-2 h-4 w-4" /> : <Eye className="mr-2 h-4 w-4" />}
                {preview ? "Редактировать" : "Как увидит преподаватель"}
              </Button>
            )}
            <span className="text-sm text-muted-foreground sm:ml-auto" aria-live="polite">
              {busy ? "Сохраняем…" : text !== saved ? "Не сохранено" : has ? "Сохранено" : ""}
            </span>
          </div>
          {preview && has ? (
            <div className="max-h-[70vh] overflow-y-auto rounded-xl border border-border/60 bg-background/40 p-4 sm:p-5">
              <GuideMarkdown content={text} />
            </div>
          ) : (
            <Textarea
              rows={12}
              maxLength={LESSON_GUIDE_MAX}
              value={text}
              aria-label="Текст методички"
              placeholder="Вставьте методичку в формате Markdown или загрузите файл .md"
              className="font-mono text-sm leading-relaxed"
              onChange={(e) => setText(e.target.value)}
              onBlur={() => save(text)}
            />
          )}
        </>
      )}
    </StepCard>
  );
};

const homeworkSummary = (a: any) => {
  if (!a) return "";
  const parts = [a.checkType === "AUTO" ? `Тест с автопроверкой · вопросов: ${a.spec?.questions?.length ?? 0}` : "Проверяет преподаватель"];
  const n = a.files?.length ?? 0;
  if (n) parts.push(`материалов: ${n}`);
  return parts.join(" · ");
};

const LessonEditor = ({
  courseId,
  lesson,
  module,
  moduleIndex,
  hw,
  videoProgress,
  savedKey,
  onVideo,
  onSaved,
  onTitle,
  onNote,
  onMove,
  onDelete,
}: {
  courseId: string;
  lesson: CourseLesson;
  module: CourseModule;
  moduleIndex: number;
  hw: Record<string, any>;
  videoProgress: Record<string, number>;
  savedKey: string | null;
  onVideo: (lessonId: string, file: File, kind: "story" | "teaching") => void;
  onSaved: () => void;
  onTitle: (title: string) => void;
  onNote: (field: "storyNote" | "teachingNote", value: string) => void;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
}) => {
  const idx = module.lessons.findIndex((l) => l.id === lesson.id);
  const homework = hw[lesson.id] ?? null;
  const done = lessonParts(lesson, hw).filter((p) => p.done).length;
  return (
    <Card variant="glass">
      <CardContent className="space-y-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <p className="w-full min-w-0 text-sm text-muted-foreground sm:w-auto sm:min-w-[14rem] sm:flex-1">
            Регион {moduleIndex + 1} · {module.title} · локация {idx + 1} из {module.lessons.length}
          </p>
          <MoveButtons
            what="Урок"
            onUp={idx > 0 ? () => onMove(-1) : undefined}
            onDown={idx < module.lessons.length - 1 ? () => onMove(1) : undefined}
          />
          <Button variant="ghost" size="sm" className="ml-auto text-destructive hover:text-destructive sm:ml-0" onClick={onDelete}>
            <Trash2 className="mr-2 h-4 w-4" /> Удалить урок
          </Button>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={`${lesson.id}-title`} className="text-sm font-medium text-foreground">
              Название урока
            </label>
            <SavedMark show={savedKey === "title"} />
          </div>
          <Input
            id={`${lesson.id}-title`}
            defaultValue={lesson.title}
            className="h-12 font-heading text-base font-bold sm:text-lg"
            onBlur={(e) => (e.target.value.trim() ? onTitle(e.target.value.trim()) : (e.target.value = lesson.title))}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          />
          <p className="text-sm text-muted-foreground">
            Готово {done} из 3. Ученик проходит урок по шагам: сюжет → обучение → задание.
          </p>
        </div>

        <VideoStep
          n={1}
          kind="story"
          lesson={lesson}
          progress={videoProgress[`${lesson.id}:story`]}
          savedKey={savedKey}
          onVideo={(f) => onVideo(lesson.id, f, "story")}
          onNote={(v) => onNote("storyNote", v)}
        />
        <VideoStep
          n={2}
          kind="teaching"
          lesson={lesson}
          progress={videoProgress[`${lesson.id}:teaching`]}
          savedKey={savedKey}
          onVideo={(f) => onVideo(lesson.id, f, "teaching")}
          onNote={(v) => onNote("teachingNote", v)}
        />
        <StepCard
          n={3}
          icon={ClipboardList}
          title="Задание"
          hint="Пока задание не сдано, следующая локация закрыта."
          done={!!homework}
          status={homework ? "Задание есть" : "Нет задания"}
        >
          {homework && (
            <div className="rounded-xl bg-white/[0.03] px-4 py-3">
              <p className="font-medium text-foreground">{homework.title}</p>
              <p className="text-sm text-muted-foreground">{homeworkSummary(homework)}</p>
            </div>
          )}
          <HomeworkEditorDialog
            key={`${lesson.id}:${homework?.id ?? "new"}:${homework?.updatedAt ?? ""}`}
            courseId={courseId}
            lessonId={lesson.id}
            existing={homework}
            onSaved={onSaved}
            trigger={
              <Button variant={homework ? "glass" : "cosmic"} size="sm">
                <ClipboardList className="mr-2 h-4 w-4" /> {homework ? "Изменить задание" : "Создать задание"}
              </Button>
            }
          />
        </StepCard>
        <GuideStep key={lesson.id} lessonId={lesson.id} />
      </CardContent>
    </Card>
  );
};

/* ───────────────────────── Module editor ───────────────────────── */

const ModuleEditor = ({
  module,
  index,
  total,
  hw,
  savedKey,
  onTitle,
  onMove,
  onOpenLesson,
  onAddLesson,
  onDelete,
}: {
  module: CourseModule;
  index: number;
  total: number;
  hw: Record<string, any>;
  savedKey: string | null;
  onTitle: (title: string) => void;
  onMove: (dir: -1 | 1) => void;
  onOpenLesson: (id: string) => void;
  onAddLesson: (title: string) => Promise<unknown>;
  onDelete: () => void;
}) => (
  <Card variant="glass">
    <CardContent className="space-y-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <p className="w-full min-w-0 text-sm font-semibold uppercase tracking-wide text-primary sm:w-auto sm:flex-1">Регион {index + 1}</p>
        <MoveButtons
          what="Модуль"
          onUp={index > 0 ? () => onMove(-1) : undefined}
          onDown={index < total - 1 ? () => onMove(1) : undefined}
        />
        <Button variant="ghost" size="sm" className="ml-auto text-destructive hover:text-destructive sm:ml-0" onClick={onDelete}>
          <Trash2 className="mr-2 h-4 w-4" /> Удалить модуль
        </Button>
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={`${module.id}-title`} className="text-sm font-medium text-foreground">
            Название модуля
          </label>
          <SavedMark show={savedKey === "module"} />
        </div>
        <Input
          id={`${module.id}-title`}
          defaultValue={module.title}
          className="h-12 font-heading text-base font-bold sm:text-lg"
          onBlur={(e) => (e.target.value.trim() ? onTitle(e.target.value.trim()) : (e.target.value = module.title))}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        />
      </div>
      <div className="space-y-2">
        <h3 className="font-semibold text-foreground">Уроки модуля</h3>
        {module.lessons.length === 0 && <p className="text-muted-foreground">Уроков пока нет — добавьте первый.</p>}
        {module.lessons.map((l, i) => (
          <button
            key={l.id}
            type="button"
            onClick={() => onOpenLesson(l.id)}
            className="flex w-full items-center gap-3 rounded-xl border border-border/60 bg-card/40 px-4 py-3 text-left hover:border-primary/50"
          >
            <span className="w-6 shrink-0 tabular-nums text-muted-foreground">{i + 1}.</span>
            <span className="min-w-0 flex-1 truncate font-medium text-foreground">{l.title}</span>
            <PartDots lesson={l} hw={hw} />
          </button>
        ))}
        <AddInline label="Добавить урок" placeholder="Название урока" onAdd={onAddLesson} />
      </div>
    </CardContent>
  </Card>
);

export default ProgramTab;
