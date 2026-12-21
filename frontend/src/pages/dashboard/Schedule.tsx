import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import WeekCalendar, {
  expandSlotsToCells,
  cellsToSlots,
  courseColors,
  useNow,
  weekOccurrences,
  type Occurrence,
} from "@/components/dashboard/WeekCalendar";
import VoxelPlanet from "@/components/space/VoxelPlanet";
import { safeHref } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import { listCoursesAdmin } from "@/api/courses";
import {
  getWeek,
  getMyAvailability,
  setMyAvailability,
  listScheduleTeachers,
  listScheduleStudents,
  createBooking,
  deleteBooking,
  getCalendarToken,
  rotateCalendarToken,
  calendarFeedUrl,
  mondayOf,
  toISODate,
  minToHHMM,
  WEEKDAYS,
  type WeekData,
  type Booking,
  type Brief,
  type Slot,
} from "@/api/schedule";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pencil,
  Save,
  Plus,
  Trash2,
  CalendarClock,
  CalendarPlus,
  Copy,
  Check,
  X,
  Video,
} from "lucide-react";

const hhmmToMin = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + (m || 0);
};

const Schedule = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const role = user?.role ?? "student";

  const [week, setWeek] = useState(() => mondayOf(new Date()));
  const [data, setData] = useState<WeekData>({ slots: [], bookings: [], needTeacher: false });
  const [loading, setLoading] = useState(true);

  // teacher availability editing
  const [editMode, setEditMode] = useState(false);
  const [editCells, setEditCells] = useState<Set<string>>(new Set());
  const [savingAvail, setSavingAvail] = useState(false);

  // manager: selected teacher + booking
  const [teacherId, setTeacherId] = useState<string>("");
  const [teachers, setTeachers] = useState<Brief[]>([]);
  const [students, setStudents] = useState<Brief[]>([]);
  const [courses, setCourses] = useState<{ id: string; title: string }[]>([]);
  const [booking, setBooking] = useState<{ weekday: number; startMin: number } | null>(null);

  const isTeacher = role === "teacher";
  const isManager = role === "admin" || role === "manager";

  const load = useCallback(() => {
    setLoading(true);
    return getWeek(toISODate(week), isManager ? teacherId || undefined : undefined)
      .then(setData)
      .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [week, teacherId, isManager]);

  useEffect(() => {
    load();
  }, [load]);

  // manager lookups
  useEffect(() => {
    if (!isManager) return;
    listScheduleTeachers().then(setTeachers).catch(() => {});
    listScheduleStudents().then(setStudents).catch(() => {});
    listCoursesAdmin()
      .then((cs: any[]) => setCourses(cs.map((c) => ({ id: c.id, title: c.title }))))
      .catch(() => {});
  }, [isManager]);

  const workingCells = useMemo(
    () => (editMode ? editCells : expandSlotsToCells(data.slots)),
    [editMode, editCells, data.slots],
  );

  const startEdit = async () => {
    const slots = await getMyAvailability().catch(() => data.slots);
    setEditCells(expandSlotsToCells(slots));
    setEditMode(true);
  };
  const saveEdit = async () => {
    setSavingAvail(true);
    try {
      await setMyAvailability(cellsToSlots(editCells) as Slot[]);
      toast({ title: "Рабочее время сохранено" });
      setEditMode(false);
      load();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setSavingAvail(false);
    }
  };

  const onCellClick = (weekday: number, startMin: number, working: boolean) => {
    if (editMode) {
      const key = `${weekday}:${startMin}`;
      setEditCells((prev) => {
        const n = new Set(prev);
        if (n.has(key)) n.delete(key);
        else n.add(key);
        return n;
      });
      return;
    }
    if (isManager && teacherId) {
      if (!working) {
        toast({ title: "Вне рабочего времени", description: "Ставить занятия можно только в рабочих часах преподавателя." });
        return;
      }
      setBooking({ weekday, startMin });
    }
  };

  const openCourse = (b: Booking) => navigate(`/dashboard/courses/${b.course.id}`);

  const removeBooking = async (b: Booking) => {
    if (!isManager) return openCourse(b);
    if (!window.confirm(`Удалить занятие «${b.course.title}»${b.seriesId ? " (вся серия)" : ""}?`)) return;
    try {
      await deleteBooking(b.id);
      toast({ title: "Занятие удалено" });
      load();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    }
  };

  const person = (b: Booking) =>
    isTeacher || isManager
      ? `${b.student.name} ${b.student.surname[0] ?? ""}.`
      : `${b.teacher.name} ${b.teacher.surname}`;

  const now = useNow();
  const thisWeek = mondayOf(now).getTime() === week.getTime();
  const occ = useMemo(() => weekOccurrences(data.bookings, week), [data.bookings, week]);
  const next = thisWeek ? occ.find((o) => o.end > now) : undefined;
  const shiftWeek = (n: number) => setWeek((w) => new Date(w.getFullYear(), w.getMonth(), w.getDate() + 7 * n));
  // The phone gets a list of the week by day instead of a seven-column grid (managers and the
  // working-time editor keep the grid: they click on its cells).
  const agenda = !isManager && !editMode;

  return (
    <DashboardLayout title="Расписание">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Week switcher + actions */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center rounded-2xl glass-card p-1">
            <Button variant="ghost" size="icon" aria-label="Прошлая неделя" onClick={() => shiftWeek(-1)}>
              <ChevronLeft className="w-5 h-5" />
            </Button>
            <Button variant={thisWeek ? "ghost" : "glass"} size="sm" className="px-4" onClick={() => setWeek(mondayOf(new Date()))}>
              Сегодня
            </Button>
            <Button variant="ghost" size="icon" aria-label="Следующая неделя" onClick={() => shiftWeek(1)}>
              <ChevronRight className="w-5 h-5" />
            </Button>
          </div>
          <div>
            <h2 className="font-heading text-lg sm:text-xl text-foreground leading-tight">{weekRange(week)}</h2>
            <p className="text-sm text-muted-foreground">{thisWeek ? "Эта неделя" : weekDistance(week, now)}</p>
          </div>

          {/* Actions stay together: they wrap to the next line as one group, never one by one. */}
          <div className="flex items-center gap-2 ml-auto w-full sm:w-auto">
            {isManager && (
              <Select value={teacherId} onValueChange={setTeacherId}>
                <SelectTrigger className="w-full sm:w-64">
                  <SelectValue placeholder="Выберите преподавателя" />
                </SelectTrigger>
                <SelectContent>
                  {teachers.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name} {t.surname}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {isTeacher && !editMode && (
              <Button variant="glass" onClick={startEdit}>
                <Pencil className="w-4 h-4 mr-2" /> Рабочее время
              </Button>
            )}
            {/* A manager has no lessons of their own: their calendar feed would be empty. */}
            {!isManager && <SubscribeDialog />}
          </div>
        </div>

        {isTeacher && editMode && (
          <div className="glass-card rounded-2xl p-4 flex flex-wrap items-center gap-3 border-primary/40">
            <Pencil className="w-5 h-5 text-primary shrink-0" />
            <div className="flex-1 min-w-[240px]">
              <p className="font-semibold text-foreground">Отметьте, когда вы готовы вести занятия</p>
              <p className="text-sm text-muted-foreground">
                Нажимайте на клетки по 30 минут. Время повторяется каждую неделю — менеджер ставит занятия только в него.
              </p>
            </div>
            <div className="flex gap-2 shrink-0 ml-auto">
              <Button variant="ghost" onClick={() => setEditMode(false)}>
                <X className="w-4 h-4 mr-1" /> Отмена
              </Button>
              <Button variant="cosmic" onClick={saveEdit} disabled={savingAvail}>
                <Save className="w-4 h-4 mr-2" /> {savingAvail ? "Сохраняем…" : "Сохранить"}
              </Button>
            </div>
          </div>
        )}

        {isManager && !teacherId ? (
          <div className="glass-card rounded-3xl py-16 px-6 text-center">
            <CalendarClock className="w-12 h-12 mx-auto mb-4 text-primary/60" />
            <p className="text-lg font-semibold text-foreground">Выберите преподавателя</p>
            <p className="text-muted-foreground mt-1 max-w-md mx-auto">
              Покажем его рабочее время и занятия на неделю. Нажмите на свободную клетку в рабочих часах, чтобы поставить занятие.
            </p>
          </div>
        ) : loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : (
          <>
            {next && !editMode && !isManager && <NextLessonCard o={next} now={now} person={person} isStudent={role === "student"} onOpen={openCourse} />}

            {occ.length === 0 && !editMode && !isManager && (
              <div className="glass-card rounded-2xl p-5 flex items-center gap-4">
                <CalendarClock className="w-8 h-8 text-primary/60 shrink-0" />
                <div>
                  <p className="font-semibold text-foreground">На этой неделе занятий нет</p>
                  <p className="text-sm text-muted-foreground">
                    {isTeacher
                      ? "Занятия ставит менеджер в ваше рабочее время."
                      : "Занятия ставит менеджер школы — когда появятся, они будут здесь и в уведомлениях."}
                  </p>
                </div>
              </div>
            )}

            <div className={agenda ? "hidden md:block" : ""}>
              <WeekCalendar
                weekStart={week}
                workingCells={workingCells}
                bookings={editMode ? [] : data.bookings}
                editing={editMode}
                onCellClick={(isTeacher && editMode) || (isManager && teacherId) ? onCellClick : undefined}
                onBookingClick={isManager ? removeBooking : openCourse}
                person={
                  isTeacher || isManager
                    ? { title: (b) => person(b), extra: (b) => b.course.title, short: true } // staff look for the child first
                    : { title: (b) => b.course.title, extra: (b) => person(b) }
                }
                clickHint={isManager ? "нажмите, чтобы удалить" : "открыть курс"}
              />
            </div>
            {agenda && occ.length > 0 && (
              <div className="md:hidden">
                <Agenda occ={occ} now={now} person={person} onOpen={openCourse} />
              </div>
            )}

            {!editMode && (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 rounded-md bg-gradient-to-br from-primary/70 to-secondary/50 border border-white/10" />
                  Постоянное — каждую неделю
                </span>
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 rounded-md border border-dashed border-amber-300/80 bg-amber-400/10" />
                  Пробное
                </span>
                {(isTeacher || isManager) && (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 rounded-md bg-primary/[0.15]" />
                    Рабочее время
                  </span>
                )}
                {isManager && (
                  <span className="basis-full md:basis-auto md:ml-auto">
                    Свободная клетка в рабочих часах — поставить занятие, плашка — удалить.
                  </span>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {booking && (
        <BookingDialog
          teacherId={teacherId}
          week={week}
          slot={booking}
          students={students}
          courses={courses}
          onClose={() => setBooking(null)}
          onSaved={() => {
            setBooking(null);
            load();
          }}
        />
      )}
    </DashboardLayout>
  );
};

// ── Dates in words ──
const MONTH = (d: Date) => d.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
const weekRange = (monday: Date) => {
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return monday.getMonth() === sunday.getMonth()
    ? `${monday.getDate()}–${MONTH(sunday)}`
    : `${MONTH(monday)} – ${MONTH(sunday)}`;
};
const weekDistance = (monday: Date, now: Date) => {
  const n = Math.round((monday.getTime() - mondayOf(now).getTime()) / (7 * 864e5));
  if (n === 1) return "Следующая неделя";
  if (n === -1) return "Прошлая неделя";
  const abs = Math.abs(n);
  const word = abs % 10 === 1 && abs % 100 !== 11 ? "неделю" : [2, 3, 4].includes(abs % 10) && ![12, 13, 14].includes(abs % 100) ? "недели" : "недель";
  return n > 0 ? `Через ${abs} ${word}` : `${abs} ${word} назад`;
};
const dayWord = (d: Date, now: Date) => {
  const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 864e5);
  if (days === 0) return "Сегодня";
  if (days === 1) return "Завтра";
  return d.toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" }).replace(/^./, (c) => c.toUpperCase());
};
const timeRange = (b: Booking) => `${minToHHMM(b.startMin)}–${minToHHMM(b.startMin + b.durationMin)}`;

/** The coming lesson of this week, with the planet of its course and the way into the room. */
const NextLessonCard = ({
  o,
  now,
  person,
  isStudent,
  onOpen,
}: {
  o: Occurrence;
  now: Date;
  person: (b: Booking) => string;
  isStudent: boolean;
  onOpen: (b: Booking) => void;
}) => {
  const b = o.booking;
  const [c1, c2] = courseColors(b);
  const live = o.start <= now;
  const soon = !live && o.start.getTime() - now.getTime() <= 15 * 60_000;
  const room = safeHref(b.teacher.meetingUrl);
  return (
    <div
      className="glass-card rounded-3xl p-4 sm:p-5 flex flex-wrap items-center gap-4 sm:gap-5"
      style={{ background: `radial-gradient(circle at 0% 50%, ${c1}30, transparent 55%), radial-gradient(circle at 100% 0%, ${c2}1f, transparent 50%)` }}
    >
      <VoxelPlanet seed={b.course.slug ?? b.course.id} from={c1} to={c2} type={b.course.planetType} size={72} title={`Планета «${b.course.title}»`} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-primary">
          {live ? "Идёт сейчас" : b.kind === "TRIAL" ? "Пробное занятие" : "Ближайшее занятие"}
        </p>
        <p className="font-heading text-lg sm:text-xl text-foreground leading-snug">
          {dayWord(o.start, now)}, <span className="whitespace-nowrap">{timeRange(b)}</span>
        </p>
        <p className="text-muted-foreground truncate">
          {b.course.title} · {person(b)}
        </p>
      </div>
      <div className="flex flex-wrap gap-2 w-full sm:w-auto">
        {room && (
          <a href={room} target="_blank" rel="noreferrer" className="flex-1 sm:flex-none">
            <Button variant={live || soon || dayWord(o.start, now) === "Сегодня" ? "cosmic" : "glass"} className="w-full">
              <Video className="w-4 h-4 mr-2" /> Войти на занятие
            </Button>
          </a>
        )}
        {isStudent && (
          <Button variant="ghost" className="flex-1 sm:flex-none" onClick={() => onOpen(b)}>
            Карта курса
          </Button>
        )}
      </div>
    </div>
  );
};

/** Phone view: the week as a list by day (only days with lessons). */
const Agenda = ({
  occ,
  now,
  person,
  onOpen,
}: {
  occ: Occurrence[];
  now: Date;
  person: (b: Booking) => string;
  onOpen: (b: Booking) => void;
}) => {
  const days = [...new Set(occ.map((o) => o.iso))];
  return (
    <div className="space-y-5">
      {days.map((iso) => {
        const list = occ.filter((o) => o.iso === iso);
        const today = toISODate(now) === iso;
        return (
          <section key={iso} className="space-y-2">
            <h3 className={`text-sm font-semibold uppercase tracking-wide ${today ? "text-primary" : "text-muted-foreground"}`}>
              {dayWord(list[0].start, now)}
              {today || dayWord(list[0].start, now) === "Завтра"
                ? ` · ${list[0].start.toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}`
                : ""}
            </h3>
            {list.map((o) => {
              const b = o.booking;
              const [c1, c2] = courseColors(b);
              const past = o.end <= now;
              const live = o.start <= now && now < o.end;
              const room = today && !past ? safeHref(b.teacher.meetingUrl) : undefined;
              return (
                <div
                  key={`${b.id}:${iso}`}
                  className={`glass-card rounded-2xl p-3 flex items-center gap-3 ${past ? "opacity-60" : ""} ${
                    b.kind === "TRIAL" ? "border-dashed border-amber-300/60" : ""
                  } ${live ? "ring-2 ring-primary/70" : ""}`}
                  style={{ boxShadow: `inset 3px 0 0 ${c1}` }}
                >
                  <button type="button" onClick={() => onOpen(b)} className="flex items-center gap-3 min-w-0 flex-1 text-left">
                    <VoxelPlanet seed={b.course.slug ?? b.course.id} from={c1} to={c2} type={b.course.planetType} size={44} spin={false} />
                    <span className="min-w-0">
                      <span className="block text-sm text-muted-foreground tabular-nums">
                        {timeRange(b)}
                        {live ? " · идёт сейчас" : b.kind === "TRIAL" ? " · пробное" : b.kind === "ONCE" ? " · перенесено" : ""}
                      </span>
                      <span className="block font-semibold text-foreground truncate">{b.course.title}</span>
                      <span className="block text-sm text-muted-foreground truncate">{person(b)}</span>
                    </span>
                  </button>
                  {room && (
                    <a href={room} target="_blank" rel="noreferrer" aria-label="Войти на занятие">
                      <Button variant={live ? "cosmic" : "glass"} size="icon">
                        <Video className="w-4 h-4" />
                      </Button>
                    </a>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
};

// ── Booking dialog (manager) ──
const BookingDialog = ({
  teacherId,
  week,
  slot,
  students,
  courses,
  onClose,
  onSaved,
}: {
  teacherId: string;
  week: Date;
  slot: { weekday: number; startMin: number };
  students: Brief[];
  courses: { id: string; title: string }[];
  onClose: () => void;
  onSaved: () => void;
}) => {
  const { toast } = useToast();
  const [studentId, setStudentId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [kind, setKind] = useState<"TRIAL" | "REGULAR">("REGULAR");
  const [duration, setDuration] = useState(60);
  const [slots, setSlots] = useState<{ weekday: number; startMin: number }[]>([slot]);
  const [saving, setSaving] = useState(false);

  const trialDate = useMemo(() => {
    const d = new Date(week);
    d.setDate(d.getDate() + slot.weekday);
    return d;
  }, [week, slot.weekday]);

  const save = async () => {
    if (!studentId || !courseId) {
      toast({ title: "Выберите ученика и курс", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const base = { teacherId, studentId, courseId, durationMin: duration };
      const payload =
        kind === "TRIAL"
          ? { ...base, kind: "TRIAL", date: toISODate(trialDate), startMin: slot.startMin }
          : { ...base, kind: "REGULAR", slots };
      const res = await createBooking(payload);
      toast({ title: "Занятие поставлено", description: res.count > 1 ? `${res.count} в неделю` : undefined });
      onSaved();
    } catch (e) {
      toast({ title: "Не получилось", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Поставить занятие</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Ученик</label>
            <Select value={studentId} onValueChange={setStudentId}>
              <SelectTrigger>
                <SelectValue placeholder="Выберите ученика" />
              </SelectTrigger>
              <SelectContent>
                {students.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name} {s.surname}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Курс</label>
            <Select value={courseId} onValueChange={setCourseId}>
              <SelectTrigger>
                <SelectValue placeholder="Выберите курс" />
              </SelectTrigger>
              <SelectContent>
                {courses.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Тип</label>
              <Select value={kind} onValueChange={(v) => setKind(v as "TRIAL" | "REGULAR")}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="REGULAR">Постоянное (каждую неделю)</SelectItem>
                  <SelectItem value="TRIAL">Пробное (один раз)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Длительность, мин</label>
              <Input type="number" min={15} step={15} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
            </div>
          </div>

          {kind === "TRIAL" ? (
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Дата и время</label>
              <div className="flex items-center gap-2 text-sm">
                <span className="rounded-lg border border-border/50 bg-card/40 px-3 py-2">
                  {WEEKDAYS[slot.weekday]}, {trialDate.getDate()}.{String(trialDate.getMonth() + 1).padStart(2, "0")} • {minToHHMM(slot.startMin)}
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="text-sm font-medium">Дни и время (можно несколько в неделю)</label>
              {slots.map((s, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Select value={String(s.weekday)} onValueChange={(v) => setSlots(slots.map((x, j) => (j === i ? { ...x, weekday: Number(v) } : x)))}>
                    <SelectTrigger className="w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {WEEKDAYS.map((d, wd) => (
                        <SelectItem key={wd} value={String(wd)}>
                          {d}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    type="time"
                    step={1800}
                    value={minToHHMM(s.startMin)}
                    onChange={(e) => setSlots(slots.map((x, j) => (j === i ? { ...x, startMin: hhmmToMin(e.target.value) } : x)))}
                    className="w-32"
                  />
                  {slots.length > 1 && (
                    <Button variant="ghost" size="icon" className="text-destructive" onClick={() => setSlots(slots.filter((_, j) => j !== i))}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              ))}
              <Button variant="outline" size="sm" onClick={() => setSlots([...slots, { weekday: slot.weekday, startMin: slot.startMin }])}>
                <Plus className="w-4 h-4 mr-1" /> Ещё день
              </Button>
            </div>
          )}

          <Button variant="cosmic" className="w-full" onClick={save} disabled={saving}>
            {saving ? "Ставим…" : "Поставить занятие"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

// ── Google/Apple/Outlook subscription (iCal feed) ──
const SubscribeDialog = () => {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open && !url) {
      getCalendarToken()
        .then((t) => setUrl(calendarFeedUrl(t)))
        .catch(() => {});
    }
  }, [open, url]);

  const [rotating, setRotating] = useState(false);
  const rotate = async () => {
    setRotating(true);
    try {
      setUrl(calendarFeedUrl(await rotateCalendarToken()));
      toast({ title: "Ссылка заменена", description: "Старая больше не работает — добавьте в календарь новую." });
    } catch {
      toast({ title: "Не получилось заменить ссылку", variant: "destructive" });
    } finally {
      setRotating(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast({ title: "Скопируйте ссылку вручную" });
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" title="Подписаться в Google, Apple или Outlook Calendar" aria-label="В свой календарь">
          <CalendarPlus className="w-4 h-4 xl:mr-2" />
          <span className="hidden xl:inline">В свой календарь</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Подписка на расписание</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            Добавьте эту приватную ссылку в Google Calendar: «Другие календари» → «+» → «Подписаться по URL».
            Занятия появятся отдельным календарём и будут обновляться автоматически. Ссылка работает и в Apple / Outlook Calendar.
          </p>
          <div className="flex gap-2">
            <Input
              readOnly
              value={url || "Получаем ссылку…"}
              className="font-mono text-xs"
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button variant="cosmic" size="icon" onClick={copy} disabled={!url}>
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Ссылка приватная — не делитесь ей. Google обновляет подписку раз в несколько часов.
          </p>
          <button
            type="button"
            onClick={rotate}
            disabled={!url || rotating}
            className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:opacity-50"
          >
            Ссылка попала к чужим? Выпустить новую
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default Schedule;
