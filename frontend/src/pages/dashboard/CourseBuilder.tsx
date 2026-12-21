import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import PlanetEditor from "@/components/space/PlanetEditor";
import VoxelPlanet, { defaultPlanetType } from "@/components/space/VoxelPlanet";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import {
  deleteCourse,
  getCourse,
  listCourseAssignments,
  updateCourse,
  uploadLessonPlan,
  type CourseStructure,
} from "@/api/courses";
import CoursePublishPanel from "@/components/dashboard/CoursePublishPanel";
import ProgramTab from "@/components/dashboard/builder/ProgramTab";
import { CheckCircle2, ExternalLink, FileText, Loader2, Plus, Save, Trash2, Undo2 } from "lucide-react";

const Field = ({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  htmlFor?: string;
  children: React.ReactNode;
}) => (
  <div className="space-y-1.5">
    <label htmlFor={htmlFor} className="text-sm font-medium text-foreground">
      {label}
    </label>
    {children}
    {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
  </div>
);

const Section = ({ title, hint, action, children }: { title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode }) => (
  <Card variant="glass">
    <CardContent className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-[14rem] flex-1">
          <h2 className="font-heading text-lg font-bold text-foreground">{title}</h2>
          {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </CardContent>
  </Card>
);

const plural = (n: number, forms: [string, string, string]) => {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b === 1) return forms[0];
  if (b >= 2 && b <= 4) return forms[1];
  return forms[2];
};

/** Everything on the course page that is saved with one "Сохранить" (not the program, which saves itself). */
type Form = {
  title: string;
  description: string;
  ageRange: string;
  difficulty: string;
  durationText: string;
  icon: string;
  price: string;
  rating: string;
  skills: string;
  salesPitch: string;
  colorFrom: string;
  colorTo: string;
  planetType: string;
  importance: string;
  skillsGained: { category: string; items: string }[];
  projects: { title: string; description: string }[];
  instructors: { name: string; role: string; experience: string }[];
};

const toForm = (c: CourseStructure): Form => ({
  title: c.title,
  description: c.description ?? "",
  ageRange: c.ageRange ?? "",
  difficulty: c.difficulty ?? "",
  durationText: c.durationText ?? "",
  icon: c.icon ?? "",
  price: c.price == null ? "" : String(c.price),
  rating: c.rating == null ? "" : String(c.rating),
  skills: (c.skills ?? []).join(", "),
  salesPitch: c.salesPitch ?? "",
  colorFrom: c.colorFrom && /^#/.test(c.colorFrom) ? c.colorFrom : "#7c3aed",
  colorTo: c.colorTo && /^#/.test(c.colorTo) ? c.colorTo : "#4f46e5",
  planetType: c.planetType ?? defaultPlanetType(c.slug),
  importance: (c as { importance?: string | null }).importance ?? "",
  skillsGained: (c.skillsGained ?? []).map((g) => ({ category: g.category ?? "", items: (g.items ?? []).join(", ") })),
  projects: (c.projectsShowcase ?? []).map((p) => ({ title: p.title ?? "", description: p.description ?? "" })),
  instructors: (c.instructorsShowcase ?? []).map((i) => ({ name: i.name ?? "", role: i.role ?? "", experience: i.experience ?? "" })),
});

const list = (s: string) =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

const toPayload = (f: Form) => ({
  title: f.title.trim(),
  description: f.description,
  ageRange: f.ageRange,
  difficulty: f.difficulty,
  durationText: f.durationText,
  icon: f.icon,
  price: f.price === "" ? null : Number(f.price),
  rating: f.rating === "" ? null : Number(f.rating),
  skills: list(f.skills),
  salesPitch: f.salesPitch,
  colorFrom: f.colorFrom,
  colorTo: f.colorTo,
  planetType: f.planetType,
  importance: f.importance.trim() || null,
  skillsGained: f.skillsGained
    .filter((g) => g.category.trim())
    .map((g) => ({ category: g.category.trim(), items: list(g.items) })),
  projectsShowcase: f.projects
    .filter((p) => p.title.trim())
    .map((p) => ({ title: p.title.trim(), description: p.description.trim() })),
  instructorsShowcase: f.instructors
    .filter((i) => i.name.trim())
    .map((i) => ({ name: i.name.trim(), role: i.role.trim(), experience: i.experience.trim() })),
});

const CourseBuilder = () => {
  const { courseId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const planInputRef = useRef<HTMLInputElement>(null);

  const [course, setCourse] = useState<CourseStructure | null>(null);
  const [hw, setHw] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [form, setForm] = useState<Form | null>(null);
  const [saved, setSaved] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("program");

  /** Re-reads the course. The form is reset only when asked: edits not saved yet survive program changes. */
  const load = async (resetForm: boolean) => {
    const [c, assignments] = await Promise.all([getCourse(courseId!), listCourseAssignments(courseId!)]);
    setCourse(c);
    setVersion((v) => v + 1);
    const map: Record<string, any> = {};
    for (const a of assignments) if (a.lessonId) map[a.lessonId] = a;
    setHw(map);
    if (resetForm) {
      const f = toForm(c);
      setForm(f);
      setSaved(JSON.stringify(f));
    }
    return c;
  };
  const reload = () => load(false).catch(() => undefined);

  useEffect(() => {
    load(true)
      .then((c) => {
        // A fresh course opens on "О курсе"; one with a program — on the program.
        if (!c.modules.length && (c.description ?? "").length < 20) setTab("about");
      })
      .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId]);

  const dirty = form !== null && JSON.stringify(form) !== saved;

  // Leaving the page with unsaved edits asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => (f ? { ...f, [key]: value } : f));

  const save = async () => {
    if (!form) return;
    if (!form.title.trim()) {
      setTab("about");
      toast({ title: "Добавьте название курса", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      await updateCourse(courseId!, toPayload(form));
      await load(true);
      toast({ title: "Сохранено" });
    } catch (e) {
      toast({ title: "Не сохранилось", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const discard = () => course && setForm(JSON.parse(saved));

  const handlePlan = async (file: File) => {
    try {
      await uploadLessonPlan(courseId!, file);
      await reload();
      toast({ title: "План занятий загружен" });
    } catch (e) {
      toast({ title: "Не загрузилось", description: getApiErrorMessage(e), variant: "destructive" });
    }
  };

  const removeCourse = async () => {
    if (!window.confirm("Удалить курс со всеми модулями и уроками? Это нельзя отменить.")) return;
    try {
      await deleteCourse(courseId!);
      toast({ title: "Курс удалён" });
      navigate("/dashboard/methodologist");
    } catch (e) {
      toast({ title: "Не удалось удалить", description: getApiErrorMessage(e), variant: "destructive" });
    }
  };

  const stats = useMemo(() => {
    const lessons = course?.modules.flatMap((m) => m.lessons) ?? [];
    return {
      modules: course?.modules.length ?? 0,
      lessons: lessons.length,
      videos: lessons.reduce((n, l) => n + (l.storyVideoKey ? 1 : 0) + (l.videoKey ? 1 : 0), 0),
      homework: lessons.filter((l) => hw[l.id]).length,
    };
  }, [course, hw]);

  if (loading || !form) {
    return (
      <DashboardLayout showBack title="Редактор курса">
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : (
          <p className="py-16 text-center text-muted-foreground">Курс не найден.</p>
        )}
      </DashboardLayout>
    );
  }
  const c = course!;

  return (
    <DashboardLayout showBack title="Редактор курса">
      <div className="mx-auto max-w-6xl space-y-4">
        {/* ── Course header: planet, name, how much is done, publishing ── */}
        <Card variant="glass">
          <CardContent className="p-5 sm:p-6">
            {/* Phones: planet + text on one row, the button below at full width (side by side the
                text column got squeezed to a few letters). */}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
              <div className="flex min-w-0 flex-1 items-center gap-4 sm:gap-5">
                <VoxelPlanet
                  seed={c.slug}
                  from={form.colorFrom}
                  to={form.colorTo}
                  type={form.planetType}
                  className="h-14 w-14 shrink-0 sm:h-[72px] sm:w-[72px]"
                />
                <div className="min-w-0 flex-1">
                  <h1 className="break-words font-heading text-xl font-bold leading-tight text-foreground sm:truncate sm:text-2xl">
                    {form.title || "Без названия"}
                  </h1>
                  <p className="mt-1 text-muted-foreground">
                    <span className="whitespace-nowrap">
                      {stats.modules} {plural(stats.modules, ["модуль", "модуля", "модулей"])}
                    </span>{" "}
                    ·{" "}
                    <span className="whitespace-nowrap">
                      {stats.lessons} {plural(stats.lessons, ["урок", "урока", "уроков"])}
                    </span>
                    {stats.lessons > 0 && (
                      <>
                        {" "}
                        · <span className="whitespace-nowrap">видео {stats.videos} из {stats.lessons * 2}</span> ·{" "}
                        <span className="whitespace-nowrap">заданий {stats.homework} из {stats.lessons}</span>
                      </>
                    )}
                  </p>
                </div>
              </div>
              {c.status === "PUBLISHED" && (
                <a href={`/course/${c.slug}`} target="_blank" rel="noreferrer" className="w-full sm:w-auto">
                  <Button variant="glass" size="sm" className="w-full sm:w-auto">
                    <ExternalLink className="mr-2 h-4 w-4" /> Страница на сайте
                  </Button>
                </a>
              )}
            </div>
            <div className="mt-5 border-t border-border/50 pt-5">
              <CoursePublishPanel bare courseId={c.id} status={c.status} reviewNote={c.reviewNote} version={version} onChanged={reload} />
            </div>
          </CardContent>
        </Card>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="mb-2 h-auto w-full justify-start gap-1 overflow-x-auto bg-card/50 p-1">
            <TabsTrigger value="program" className="px-4 py-2">Программа</TabsTrigger>
            <TabsTrigger value="about" className="px-4 py-2">О курсе</TabsTrigger>
            <TabsTrigger value="showcase" className="px-4 py-2">Страница курса</TabsTrigger>
            <TabsTrigger value="manager" className="px-4 py-2">Для менеджера</TabsTrigger>
          </TabsList>

          {/* ── Program: modules and lessons, each change saves itself ── */}
          <TabsContent value="program">
            <ProgramTab course={c} hw={hw} reload={reload} />
          </TabsContent>

          {/* ── About: what parents see on the course card ── */}
          <TabsContent value="about" className="space-y-4">
            <Section title="Главное" hint="Это видят родители на сайте и в карточке курса.">
              <Field label="Название" htmlFor="c-title">
                <Input id="c-title" value={form.title} onChange={(e) => set("title", e.target.value)} className="h-11 text-base" />
              </Field>
              <Field
                label="Описание"
                htmlFor="c-desc"
                hint={
                  form.description.trim().length < 20 ? (
                    <span className="text-amber-300">Минимум 20 символов, иначе курс не отправить на проверку ({form.description.trim().length}/20)</span>
                  ) : (
                    "Две-три фразы: что ребёнок будет делать на курсе."
                  )
                }
              >
                <Textarea id="c-desc" rows={4} value={form.description} onChange={(e) => set("description", e.target.value)} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Возраст" htmlFor="c-age">
                  <Input id="c-age" value={form.ageRange} onChange={(e) => set("ageRange", e.target.value)} placeholder="10–14 лет" />
                </Field>
                <Field label="Уровень" htmlFor="c-level">
                  <Input id="c-level" value={form.difficulty} onChange={(e) => set("difficulty", e.target.value)} placeholder="С нуля" />
                </Field>
                <Field label="Длительность" htmlFor="c-dur">
                  <Input id="c-dur" value={form.durationText} onChange={(e) => set("durationText", e.target.value)} placeholder="16 занятий по 60 минут" />
                </Field>
                <Field label="Цена, ₽" htmlFor="c-price">
                  <Input id="c-price" type="number" min={0} value={form.price} onChange={(e) => set("price", e.target.value)} placeholder="6900" />
                </Field>
              </div>
            </Section>

            <Section title="Как выглядит курс" hint="Планета курса — на сайте, в каталоге и на карте курса у ученика.">
              <div className="rounded-2xl border border-border/60 p-4">
                <PlanetEditor
                  seed={c.slug}
                  value={{ planetType: form.planetType, colorFrom: form.colorFrom, colorTo: form.colorTo }}
                  onChange={(v) => setForm((f) => (f ? { ...f, planetType: v.planetType, colorFrom: v.colorFrom, colorTo: v.colorTo } : f))}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Иконка (эмодзи)" htmlFor="c-icon" hint="Показывается в списках курсов.">
                  <Input id="c-icon" value={form.icon} onChange={(e) => set("icon", e.target.value)} placeholder="🐍" />
                </Field>
                <Field label="Рейтинг (0–5)" htmlFor="c-rating" hint="Только настоящий, по отзывам. Пусто — не показываем.">
                  <Input id="c-rating" type="number" min={0} max={5} step={0.1} value={form.rating} onChange={(e) => set("rating", e.target.value)} />
                </Field>
              </div>
              <Field label="Навыки на карточке" htmlFor="c-skills" hint="Через запятую: Python, алгоритмы, игры.">
                <Input id="c-skills" value={form.skills} onChange={(e) => set("skills", e.target.value)} />
              </Field>
            </Section>

            <div className="flex justify-end">
              <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={removeCourse}>
                <Trash2 className="mr-2 h-4 w-4" /> Удалить курс
              </Button>
            </div>
          </TabsContent>

          {/* ── Showcase: blocks of the public course page ── */}
          <TabsContent value="showcase" className="space-y-4">
            <p className="text-muted-foreground">
              Блоки страницы курса на сайте. Пустой блок не показывается. «Программа курса» на странице собирается сама из
              вкладки «Программа».
            </p>
            <Section title="Почему этот курс важен?">
              <Textarea
                rows={4}
                maxLength={1500}
                placeholder="Чем курс полезен ребёнку: что он сможет делать после, зачем это в жизни и в учёбе. Только правда — без обещаний, которые школа не проверяла."
                value={form.importance}
                onChange={(e) => set("importance", e.target.value)}
              />
            </Section>

            <Section
              title="Навыки после курса"
              hint="Группы навыков, например «Программирование» и «Как думать»."
              action={
                <Button size="sm" variant="glass" onClick={() => set("skillsGained", [...form.skillsGained, { category: "", items: "" }])}>
                  <Plus className="mr-1 h-4 w-4" /> Группа
                </Button>
              }
            >
              {form.skillsGained.map((g, i) => (
                <div key={i} className="space-y-2 rounded-xl border border-border/50 p-3">
                  <div className="flex gap-2">
                    <Input
                      placeholder="Группа навыков"
                      value={g.category}
                      onChange={(e) => set("skillsGained", form.skillsGained.map((x, j) => (j === i ? { ...x, category: e.target.value } : x)))}
                    />
                    <Button variant="ghost" size="icon" className="shrink-0 text-destructive" aria-label="Удалить группу" onClick={() => set("skillsGained", form.skillsGained.filter((_, j) => j !== i))}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <Input
                    placeholder="Навыки через запятую: Python, ООП, отладка"
                    value={g.items}
                    onChange={(e) => set("skillsGained", form.skillsGained.map((x, j) => (j === i ? { ...x, items: e.target.value } : x)))}
                  />
                </div>
              ))}
            </Section>

            <Section
              title="Проекты курса"
              hint="Что ученик сделает своими руками."
              action={
                <Button size="sm" variant="glass" onClick={() => set("projects", [...form.projects, { title: "", description: "" }])}>
                  <Plus className="mr-1 h-4 w-4" /> Проект
                </Button>
              }
            >
              {form.projects.map((p, i) => (
                <div key={i} className="space-y-2 rounded-xl border border-border/50 p-3">
                  <div className="flex gap-2">
                    <Input
                      placeholder="Название проекта"
                      value={p.title}
                      onChange={(e) => set("projects", form.projects.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
                    />
                    <Button variant="ghost" size="icon" className="shrink-0 text-destructive" aria-label="Удалить проект" onClick={() => set("projects", form.projects.filter((_, j) => j !== i))}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <Textarea
                    rows={2}
                    placeholder="Коротко, что это за проект"
                    value={p.description}
                    onChange={(e) => set("projects", form.projects.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))}
                  />
                </div>
              ))}
            </Section>

            <Section
              title="Преподаватели"
              hint="Имя, должность и опыт."
              action={
                <Button size="sm" variant="glass" onClick={() => set("instructors", [...form.instructors, { name: "", role: "", experience: "" }])}>
                  <Plus className="mr-1 h-4 w-4" /> Преподаватель
                </Button>
              }
            >
              {form.instructors.map((ins, i) => (
                <div key={i} className="space-y-2 rounded-xl border border-border/50 p-3">
                  <div className="flex gap-2">
                    <Input
                      placeholder="Имя"
                      value={ins.name}
                      onChange={(e) => set("instructors", form.instructors.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                    />
                    <Button variant="ghost" size="icon" className="shrink-0 text-destructive" aria-label="Удалить преподавателя" onClick={() => set("instructors", form.instructors.filter((_, j) => j !== i))}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      placeholder="Должность"
                      value={ins.role}
                      onChange={(e) => set("instructors", form.instructors.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))}
                    />
                    <Input
                      placeholder="Опыт, например 7 лет"
                      value={ins.experience}
                      onChange={(e) => set("instructors", form.instructors.map((x, j) => (j === i ? { ...x, experience: e.target.value } : x)))}
                    />
                  </div>
                </div>
              ))}
            </Section>
          </TabsContent>

          {/* ── For the manager: only staff see this ── */}
          <TabsContent value="manager" className="space-y-4">
            <Section title="Скрипт продаж" hint="Видит только менеджер в каталоге курсов — на сайт и ученикам не попадает.">
              <Textarea
                rows={6}
                value={form.salesPitch}
                onChange={(e) => set("salesPitch", e.target.value)}
                placeholder="Кому подходит курс, чем отличается, что ответить на частые вопросы родителей"
              />
            </Section>
            <Section title="План занятий" hint="Документ PDF или DOCX. Менеджер скачивает его для родителей.">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={planInputRef}
                  type="file"
                  accept="application/pdf,.pdf,.docx"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) handlePlan(f);
                  }}
                />
                <Button variant={c.lessonPlanKey ? "glass" : "cosmic"} onClick={() => planInputRef.current?.click()}>
                  <FileText className="mr-2 h-4 w-4" /> {c.lessonPlanKey ? "Заменить план" : "Загрузить план"}
                </Button>
                {c.lessonPlanKey && (
                  <span className="flex items-center gap-1 text-green-400">
                    <CheckCircle2 className="h-4 w-4" /> План загружен
                  </span>
                )}
              </div>
            </Section>
          </TabsContent>
        </Tabs>

        {/* ── One save for the course fields; the program saves itself ── */}
        {dirty && (
          <div className="sticky bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30">
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-primary/50 bg-card/95 px-4 py-3 shadow-2xl backdrop-blur">
              <span className="min-w-[12rem] flex-1 font-medium text-foreground">Есть несохранённые изменения</span>
              <Button variant="ghost" onClick={discard} disabled={saving}>
                <Undo2 className="mr-2 h-4 w-4" /> Отменить
              </Button>
              <Button variant="cosmic" onClick={save} disabled={saving}>
                <Save className="mr-2 h-4 w-4" /> {saving ? "Сохраняем…" : "Сохранить"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default CourseBuilder;
