import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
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
import {
  fetchLeads,
  fetchLead,
  updateLead,
  deleteLead,
  fetchLeadOwners,
  addLeadNote,
  deleteLeadNote,
  addLeadTask,
  setLeadTaskDone,
  deleteLeadTask,
  convertLead,
  type Lead,
  type LeadDetail,
  type LeadOwner,
  type LeadStatus,
  type ConvertResult,
} from "@/api/cms";
import { listCoursesAdmin } from "@/api/courses";
import { fetchTrialSuggestions, listScheduleTeachers, minToHHMM, type Brief, type TrialOption } from "@/api/schedule";
import { LEAD_STAGES } from "@/lib/leadStages";
import { SITE } from "@/lib/site";
import TeacherDayPicker, { type DayPick } from "./TeacherDayPicker";
import {
  Loader2,
  Phone,
  Mail,
  Trash2,
  Inbox,
  Contact,
  Clock,
  Plus,
  Check,
  CalendarClock,
  UserPlus,
  Sparkles,
  Columns3,
  List,
} from "lucide-react";

// One list of stages for the kanban and the analytics funnel («Купили» — only after payment).
const STAGES = LEAD_STAGES;

const initials = (o: LeadOwner) => `${o.name[0] ?? ""}${o.surname[0] ?? ""}`.toUpperCase();
const fmtDue = (iso: string) => new Date(iso).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

const LeadsPipeline = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [owners, setOwners] = useState<LeadOwner[]>([]);
  const [loading, setLoading] = useState(true);
  const [mineOnly, setMineOnly] = useState(false);
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  // Board (kanban) or a list sorted by the nearest task; remembered per browser. With no saved
  // choice a phone starts on the list: the board there shows one column at a time.
  const [view, setView] = useState<"board" | "list">(() => {
    const saved = localStorage.getItem("leads.view");
    if (saved === "list" || saved === "board") return saved;
    return window.matchMedia("(max-width: 767px)").matches ? "list" : "board";
  });
  const switchView = (v: "board" | "list") => {
    setView(v);
    localStorage.setItem("leads.view", v);
  };

  const load = () =>
    fetchLeads()
      .then(setLeads)
      .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
      .finally(() => setLoading(false));

  useEffect(() => {
    load();
    fetchLeadOwners().then(setOwners).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return leads.filter((l) => {
      if (mineOnly && l.ownerId !== user?.id) return false;
      if (!needle) return true;
      return [l.name, l.phone, l.email, l.childName].some((v) => v?.toLowerCase().includes(needle));
    });
  }, [leads, q, mineOnly, user?.id]);

  const move = async (id: string, status: LeadStatus) => {
    const lead = leads.find((l) => l.id === id);
    if (!lead || lead.status === status) return;
    setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, status } : l))); // optimistic
    try {
      await updateLead(id, { status });
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
      load();
    }
  };

  return (
    <DashboardLayout title="Воронка заявок">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 justify-between">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Inbox className="w-4 h-4" /> {leads.length} заявок • {leads.filter((l) => !l.read).length} новых
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input placeholder="Поиск по имени/телефону…" value={q} onChange={(e) => setQ(e.target.value)} className="w-full sm:w-56 h-9" />
            <Button variant={mineOnly ? "cosmic" : "glass"} size="sm" onClick={() => setMineOnly((v) => !v)}>
              {mineOnly ? "Мои" : "Все"}
            </Button>
            <div className="inline-flex rounded-lg border border-border/60 bg-card/40 p-0.5">
              <button
                onClick={() => switchView("board")}
                aria-pressed={view === "board"}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-semibold ${view === "board" ? "bg-primary-strong text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                <Columns3 className="w-4 h-4" /> Доска
              </button>
              <button
                onClick={() => switchView("list")}
                aria-pressed={view === "list"}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-semibold ${view === "list" ? "bg-primary-strong text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                <List className="w-4 h-4" /> Список
              </button>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : view === "list" ? (
          <LeadList leads={filtered} onOpen={setOpenId} />
        ) : (
          <div className="flex gap-3 overflow-x-auto pb-3">
            {STAGES.map((stage) => {
              const items = filtered.filter((l) => l.status === stage.key);
              const drop = {
                onDragOver: (e: React.DragEvent) => e.preventDefault(),
                onDrop: (e: React.DragEvent) => {
                  e.preventDefault();
                  move(e.dataTransfer.getData("text/plain"), stage.key);
                },
              };
              // Empty stage: a narrow strip (still a drop target) so 7 stages fit a laptop screen.
              if (items.length === 0) {
                return (
                  <div
                    key={stage.key}
                    {...drop}
                    title={stage.label}
                    className={`w-11 shrink-0 rounded-2xl border border-t-2 ${stage.ring} border-border/50 bg-card/20 py-3 flex flex-col items-center gap-2 min-h-[60vh]`}
                  >
                    <span className="text-xs text-muted-foreground tabular-nums">0</span>
                    <span className="text-sm font-semibold text-muted-foreground [writing-mode:vertical-rl] rotate-180 whitespace-nowrap">
                      {stage.label}
                    </span>
                  </div>
                );
              }
              return (
                <div
                  key={stage.key}
                  {...drop}
                  className={`w-64 shrink-0 rounded-2xl border border-t-2 ${stage.ring} border-border/50 bg-card/30 p-2 min-h-[60vh]`}
                >
                  <div className="flex items-center justify-between px-2 py-1.5">
                    <span className="text-sm font-semibold text-foreground">{stage.label}</span>
                    <span className="text-xs text-muted-foreground">{items.length}</span>
                  </div>
                  <div className="space-y-2">
                    {items.map((l) => (
                      <LeadCard key={l.id} lead={l} onOpen={() => setOpenId(l.id)} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {openId && (
        <LeadDialog
          id={openId}
          owners={owners}
          onClose={() => setOpenId(null)}
          onChanged={load}
        />
      )}
    </DashboardLayout>
  );
};

/** List view: every lead in one table, overdue and nearest tasks first, leads without a task last. */
const LeadList = ({ leads, onOpen }: { leads: Lead[]; onOpen: (id: string) => void }) => {
  const due = (l: Lead) => (l.nextTask?.dueAt ? new Date(l.nextTask.dueAt).getTime() : Number.POSITIVE_INFINITY);
  const rows = [...leads].sort((a, b) => due(a) - due(b) || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const stage = (k: LeadStatus) => STAGES.find((s) => s.key === k)?.label ?? k;
  if (rows.length === 0) return <p className="text-base text-muted-foreground py-10 text-center">Заявок не найдено.</p>;
  return (
    <div className="rounded-2xl border border-border/50 bg-card/30 divide-y divide-border/40">
      {rows.map((l) => {
        const overdue = l.nextTask?.dueAt && new Date(l.nextTask.dueAt) < new Date();
        return (
          <button
            key={l.id}
            onClick={() => onOpen(l.id)}
            className="w-full text-left grid gap-x-4 gap-y-1 px-4 py-3 hover:bg-card/60 transition-colors sm:grid-cols-[minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,1.4fr)_minmax(0,1fr)] sm:items-center"
          >
            <span className="min-w-0">
              <span className="font-semibold text-foreground flex items-center gap-1.5">
                {!l.read && <span className="w-2 h-2 rounded-full bg-primary shrink-0" />}
                <span className="truncate">{l.name}</span>
              </span>
              <span className="text-sm text-muted-foreground truncate block">
                {l.childName ? `Ребёнок: ${l.childName}` : l.phone}
              </span>
            </span>
            <span className="text-sm text-foreground">{stage(l.status)}</span>
            <span className={`text-sm truncate ${l.nextTask ? (overdue ? "text-red-400" : "text-amber-400") : "text-muted-foreground"}`}>
              {l.nextTask ? `${l.nextTask.title}${l.nextTask.dueAt ? ` • ${fmtDue(l.nextTask.dueAt)}` : ""}` : "Нет задачи"}
            </span>
            <span className="text-sm text-muted-foreground">{l.owner ? `${l.owner.name} ${l.owner.surname}` : "—"}</span>
          </button>
        );
      })}
    </div>
  );
};

const daysWord = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? "день" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "дня" : "дней");

/** Follow-up text for a stalled lead, by stage. */
const followUpText = (lead: LeadDetail) => {
  const hi = `Здравствуйте${lead.name ? `, ${lead.name.split(/\s+/)[0]}` : ""}! Это онлайн-школа «${SITE.brand}».`;
  const child = lead.childName ? ` для ${lead.childName}` : "";
  if (lead.status === "TRIAL_DONE")
    return `${hi} Как вам пробное занятие${child}? Ответим на вопросы и поможем выбрать формат обучения — когда вам удобно созвониться?`;
  if (lead.status === "TRIAL_MISSED")
    return `${hi} Жаль, что пробное занятие${child} не состоялось. Давайте подберём другое удобное время?`;
  return `${hi} Вы оставляли заявку на занятия${child}. Когда вам удобно созвониться? Расскажем про бесплатный пробный урок.`;
};

/** Lead stalled for days: three one-click next steps — the manager decides, the click is quick. */
const StuckActions = ({ lead, onDone }: { lead: LeadDetail; onDone: () => void }) => {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast({ title: ok });
      onDone();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };
  const callTomorrow = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(10, 0, 0, 0);
    return run(() => addLeadTask(lead.id, "Перезвонить", d.toISOString()), "Задача на завтра, 10:00");
  };
  const sendTemplate = () => {
    const text = followUpText(lead);
    if (lead.email) {
      window.open(`mailto:${lead.email}?subject=${encodeURIComponent(`Онлайн-школа «${SITE.brand}»`)}&body=${encodeURIComponent(text)}`, "_blank");
    } else {
      navigator.clipboard?.writeText(text).catch(() => {});
    }
    return run(
      () => addLeadNote(lead.id, `Отправлен шаблон: «${text}»`),
      lead.email ? "Письмо открыто в почте, отметка в заметках" : "Текст скопирован — отправьте в мессенджер",
    );
  };
  const reject = () => run(() => updateLead(lead.id, { status: "REJECTED" }), "Перенесено в «Отказ»");
  return (
    <div className="rounded-lg border border-amber-400/40 bg-amber-400/5 p-3 space-y-2">
      <p className="text-sm text-amber-200">
        Без движения {lead.stuckDays} {daysWord(lead.stuckDays ?? 0)} и без задачи. Что дальше?
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={callTomorrow}>
          <CalendarClock className="mr-1.5 h-4 w-4" /> Перезвонить завтра
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={sendTemplate}>
          <Mail className="mr-1.5 h-4 w-4" /> {lead.email ? "Отправить шаблон" : "Скопировать шаблон"}
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={reject} className="text-rose-300 hover:text-rose-200">
          В отказ
        </Button>
      </div>
    </div>
  );
};

const LeadCard = ({ lead, onOpen }: { lead: Lead; onOpen: () => void }) => {
  const overdue = lead.nextTask?.dueAt && new Date(lead.nextTask.dueAt) < new Date();
  return (
    <button
      draggable
      onDragStart={(e) => e.dataTransfer.setData("text/plain", lead.id)}
      onClick={onOpen}
      className="w-full text-left rounded-xl border border-border/50 bg-card/60 p-3 hover:border-primary/50 transition-colors cursor-grab active:cursor-grabbing"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="font-semibold text-foreground text-sm flex items-center gap-1.5">
          {!lead.read && <span className="w-2 h-2 rounded-full bg-primary shrink-0" />}
          {lead.name}
        </span>
        {lead.owner && (
          <span className="shrink-0 w-6 h-6 rounded-full bg-gradient-to-br from-primary to-secondary text-white text-[10px] font-bold flex items-center justify-center" title={`${lead.owner.name} ${lead.owner.surname}`}>
            {initials(lead.owner)}
          </span>
        )}
      </div>
      {lead.childName && <p className="text-xs text-muted-foreground mt-0.5">Ребёнок: {lead.childName}{lead.childAge ? `, ${lead.childAge}` : ""}</p>}
      <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-muted-foreground">
        {lead.source && <span className="rounded bg-muted px-1.5 py-0.5">{lead.source}</span>}
        {lead.courseSlug && <span className="rounded bg-muted px-1.5 py-0.5">{lead.courseSlug}</span>}
        {lead.noteCount ? <span className="opacity-80">📝 {lead.noteCount}</span> : null}
      </div>
      {lead.stuckDays ? (
        <div className="mt-1.5 text-xs text-amber-300">Без движения {lead.stuckDays} {daysWord(lead.stuckDays)}</div>
      ) : null}
      {lead.nextTask && (
        <div className={`mt-1.5 flex items-center gap-1 text-xs ${overdue ? "text-red-400" : "text-amber-400"}`}>
          <CalendarClock className="w-3 h-3" />
          {lead.nextTask.title}
          {lead.nextTask.dueAt ? ` • ${fmtDue(lead.nextTask.dueAt)}` : ""}
        </div>
      )}
    </button>
  );
};

const LeadDialog = ({
  id,
  owners,
  onClose,
  onChanged,
}: {
  id: string;
  owners: LeadOwner[];
  onClose: () => void;
  onChanged: () => void;
}) => {
  const { toast } = useToast();
  const [lead, setLead] = useState<LeadDetail | null>(null);
  const [note, setNote] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDue, setTaskDue] = useState("");

  const reload = () => fetchLead(id).then(setLead).catch(() => {});

  useEffect(() => {
    fetchLead(id).then((l) => {
      setLead(l);
      if (!l.read) updateLead(id, { read: true }).then(onChanged).catch(() => {});
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const patch = async (data: Parameters<typeof updateLead>[1]) => {
    try {
      await updateLead(id, data);
      reload();
      onChanged();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    }
  };

  const submitNote = async () => {
    if (!note.trim()) return;
    await addLeadNote(id, note.trim()).catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }));
    setNote("");
    reload();
    onChanged();
  };
  const submitTask = async () => {
    if (!taskTitle.trim()) return;
    const iso = taskDue ? new Date(taskDue).toISOString() : null;
    await addLeadTask(id, taskTitle.trim(), iso).catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }));
    setTaskTitle("");
    setTaskDue("");
    reload();
    onChanged();
  };

  const removeLead = async () => {
    if (!window.confirm("Удалить заявку?")) return;
    await deleteLead(id);
    onChanged();
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{lead?.name ?? "Заявка"}</DialogTitle>
        </DialogHeader>
        {!lead ? (
          <div className="flex justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : (
          <div className="space-y-4">
            {/* Contacts */}
            <div className="flex flex-wrap gap-3 text-sm">
              {lead.phone && (
                <a href={`tel:${lead.phone}`} className="inline-flex items-center gap-1.5 text-primary hover:underline">
                  <Phone className="w-4 h-4" /> {lead.phone}
                </a>
              )}
              {lead.email && (
                <a href={`mailto:${lead.email}`} className="inline-flex items-center gap-1.5 text-primary hover:underline">
                  <Mail className="w-4 h-4" /> {lead.email}
                </a>
              )}
            </div>
            {(lead.childName || lead.childAge) && (
              <p className="text-sm text-muted-foreground">Ребёнок: {lead.childName ?? "—"}{lead.childAge ? `, ${lead.childAge} лет` : ""}</p>
            )}
            {lead.message && <p className="text-sm text-foreground/80 rounded-lg bg-card/50 p-3">{lead.message}</p>}

            {/* Trial lesson outcome + teacher feedback */}
            {lead.trial && (
              <div className="rounded-lg border border-border/50 bg-card/40 p-3 text-sm space-y-1.5">
                <div className="flex items-center gap-2 font-medium text-foreground">
                  <CalendarClock className="w-4 h-4 text-primary" /> Пробное занятие
                  <span
                    className={`text-xs px-1.5 py-0.5 rounded-full ${
                      lead.trial.outcome === "ATTENDED"
                        ? "bg-teal-500/15 text-teal-300"
                        : lead.trial.outcome === "MISSED"
                          ? "bg-rose-500/15 text-rose-300"
                          : "bg-amber-400/15 text-amber-300"
                    }`}
                  >
                    {lead.trial.outcome === "ATTENDED" ? "прошло" : lead.trial.outcome === "MISSED" ? "не состоялось" : "ожидается"}
                  </span>
                </div>
                {lead.trial.date && (
                  <div className="text-xs text-muted-foreground">
                    {new Date(`${lead.trial.date}T00:00:00`).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}{" "}
                    {minToHHMM(lead.trial.startMin)}
                    {lead.trial.teacher ? ` • ${lead.trial.teacher}` : ""}
                  </div>
                )}
                {lead.trial.feedback ? (
                  <p className="text-muted-foreground whitespace-pre-wrap">«{lead.trial.feedback}»</p>
                ) : (
                  <p className="text-xs text-muted-foreground">Обратная связь преподавателя пока не оставлена.</p>
                )}
              </div>
            )}

            {lead.stuckDays ? <StuckActions lead={lead} onDone={() => { reload(); onChanged(); }} /> : null}

            {/* Convert to client */}
            <ConvertSection lead={lead} onConverted={() => { reload(); onChanged(); }} />

            {/* Stage / owner / source */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Стадия</label>
                <Select value={lead.status} onValueChange={(v) => patch({ status: v })}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {STAGES.map((s) => (
                      <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Ответственный</label>
                <Select value={lead.ownerId ?? "none"} onValueChange={(v) => patch({ ownerId: v === "none" ? null : v })}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Не назначен</SelectItem>
                    {owners.map((o) => (
                      <SelectItem key={o.id} value={o.id}>{o.name} {o.surname}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Источник</label>
              <Input defaultValue={lead.source ?? ""} onBlur={(e) => e.target.value !== (lead.source ?? "") && patch({ source: e.target.value })} className="h-9" />
            </div>

            {/* Tasks */}
            <div className="space-y-2">
              <span className="text-sm font-semibold text-foreground">Задачи</span>
              {lead.tasks.map((t) => (
                <div key={t.id} className="flex items-center gap-2 text-sm">
                  <button
                    onClick={async () => { await setLeadTaskDone(t.id, !t.done); reload(); onChanged(); }}
                    className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 ${t.done ? "bg-green-500/20 border-green-500 text-green-400" : "border-border"}`}
                  >
                    {t.done && <Check className="w-3 h-3" />}
                  </button>
                  <span className={`flex-1 ${t.done ? "line-through text-muted-foreground" : "text-foreground"}`}>
                    {t.title}
                    {t.dueAt && <span className="text-xs text-amber-400 ml-2"><Clock className="w-3 h-3 inline mb-0.5" /> {fmtDue(t.dueAt)}</span>}
                  </span>
                  <button onClick={async () => { await deleteLeadTask(t.id); reload(); }} className="text-destructive shrink-0">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              <div className="flex gap-2">
                <Input placeholder="Новая задача (перезвонить…)" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} className="h-9" />
                <Input type="datetime-local" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} className="h-9 w-44" />
                <Button variant="cosmic" size="icon" className="shrink-0" onClick={submitTask}><Plus className="w-4 h-4" /></Button>
              </div>
            </div>

            {/* Notes */}
            <div className="space-y-2">
              <span className="text-sm font-semibold text-foreground">Заметки</span>
              {lead.notes.map((n) => (
                <div key={n.id} className="rounded-lg bg-card/50 p-2.5 text-sm group">
                  <div className="flex items-center justify-between text-xs text-muted-foreground mb-0.5">
                    <span>{n.authorName} • {new Date(n.createdAt).toLocaleString("ru-RU")}</span>
                    <button onClick={async () => { await deleteLeadNote(n.id); reload(); }} className="text-destructive opacity-0 group-hover:opacity-100">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-foreground/90 whitespace-pre-wrap">{n.text}</p>
                </div>
              ))}
              <div className="flex gap-2">
                <Textarea rows={2} placeholder="Добавить заметку…" value={note} onChange={(e) => setNote(e.target.value)} />
                <Button variant="cosmic" size="icon" className="shrink-0 self-end" onClick={submitNote}><Plus className="w-4 h-4" /></Button>
              </div>
            </div>

            <div className="flex justify-between pt-1">
              <span className="text-xs text-muted-foreground self-center">
                {new Date(lead.createdAt).toLocaleDateString("ru-RU")}
              </span>
              <Button variant="ghost" className="text-destructive" onClick={removeLead}>
                <Trash2 className="w-4 h-4 mr-2" /> Удалить
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

// ── Convert lead → client ──
const splitName = (full: string | null) => {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  return { name: parts[0] ?? "", surname: parts.slice(1).join(" ") };
};

const CredRow = ({ label, cred }: { label: string; cred: { login: string; password: string; name: string } }) => (
  <div className="rounded bg-card/60 p-2">
    <div className="text-xs text-muted-foreground">
      {label}: {cred.name}
    </div>
    <div className="font-mono text-xs">
      логин: <b className="text-foreground">{cred.login}</b> • пароль: <b className="text-foreground">{cred.password}</b>
    </div>
  </div>
);

const ConvertSection = ({ lead, onConverted }: { lead: LeadDetail; onConverted: () => void }) => {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<ConvertResult | null>(null);
  const child = splitName(lead.childName);
  const parent = splitName(lead.name);
  const [studentName, setStudentName] = useState(child.name || parent.name);
  const [studentSurname, setStudentSurname] = useState(child.surname);
  const [parentName, setParentName] = useState(parent.name);
  const [parentSurname, setParentSurname] = useState(parent.surname);
  const [createParent, setCreateParent] = useState(true);
  const [sendAccess, setSendAccess] = useState(true);
  const [courseId, setCourseId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [courses, setCourses] = useState<{ id: string; title: string }[]>([]);
  const [teachers, setTeachers] = useState<Brief[]>([]);
  // Trial booking (slot chosen via the all-teachers day picker)
  const [trial, setTrial] = useState(false);
  const [trialDate, setTrialDate] = useState("");
  const [trialStartMin, setTrialStartMin] = useState("");
  const [trialTeacherName, setTrialTeacherName] = useState("");
  const TRIAL_DURATION = 60;

  useEffect(() => {
    if (!open) return;
    listCoursesAdmin()
      .then((cs: any[]) => {
        setCourses(cs.map((c) => ({ id: c.id, title: c.title })));
        const match = cs.find((c) => c.slug === lead.courseSlug);
        if (match) setCourseId(match.id);
      })
      .catch(() => {});
    listScheduleTeachers().then(setTeachers).catch(() => {});
  }, [open, lead.courseSlug]);

  // Three ready options (teacher + time) as soon as the trial box is ticked.
  const [options, setOptions] = useState<TrialOption[] | null>(null);
  useEffect(() => {
    if (!trial || !courseId) return;
    setOptions(null);
    fetchTrialSuggestions(courseId, TRIAL_DURATION).then(setOptions).catch(() => setOptions([]));
  }, [trial, courseId]);

  const onPickSlot = (p: DayPick) => {
    setTeacherId(p.teacherId);
    setTrialTeacherName(p.teacherName);
    setTrialDate(p.date);
    setTrialStartMin(String(p.startMin));
  };

  const convert = async () => {
    if (!studentName.trim()) {
      toast({ title: "Укажите имя ученика", variant: "destructive" });
      return;
    }
    if (trial && (!courseId || !teacherId || !trialDate || !trialStartMin)) {
      toast({ title: "Для пробного укажите курс, преподавателя, дату и время", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const res = await convertLead(lead.id, {
        studentName,
        studentSurname,
        createParent,
        parentName,
        parentSurname,
        courseId,
        teacherId,
        trial,
        trialDate: trial ? trialDate : "",
        trialStartMin: trial && trialStartMin ? Number(trialStartMin) : undefined,
        trialDurationMin: TRIAL_DURATION,
        sendAccess: Boolean(lead.email) && sendAccess,
      });
      setResult(res);
      onConverted();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  if (result) {
    return (
      <div className="rounded-lg border border-green-500/40 bg-green-500/10 p-3 space-y-2 text-sm">
        <div className="flex items-center gap-2 text-green-300 font-semibold">
          <Sparkles className="w-4 h-4" /> Клиент создан!
        </div>
        {result.access?.sent ? (
          <p className="flex items-center gap-1.5 text-xs text-green-300">
            <Mail className="h-3.5 w-3.5 shrink-0" /> Доступы и инструкция отправлены на {result.access.to}
          </p>
        ) : result.access?.reason === "no_smtp" ? (
          <p className="text-xs text-amber-300">Почта не настроена — передайте доступы родителю сами.</p>
        ) : result.access?.reason === "failed" ? (
          <p className="text-xs text-amber-300">Письмо на {result.access.to} не ушло — передайте доступы сами.</p>
        ) : null}
        <p className="text-xs text-muted-foreground">Пароли больше не показываются — при необходимости их можно сбросить в карточке клиента.</p>
        <CredRow label="Ученик" cred={result.student} />
        {result.parent && <CredRow label="Родитель" cred={result.parent} />}
        {result.trialBooked && (
          <p className="text-xs text-green-300">Пробное занятие добавлено в расписание ✓</p>
        )}
        {lead.studentId && (
          <Button variant="cosmic" size="sm" className="w-full" onClick={() => navigate(`/dashboard/clients/${lead.studentId}`)}>
            <Contact className="w-4 h-4 mr-2" /> Открыть карточку клиента
          </Button>
        )}
      </div>
    );
  }

  if (lead.studentId) {
    return (
      <div className="rounded-lg border border-green-500/40 bg-green-500/10 p-3 text-sm space-y-2">
        <div className="flex items-center gap-2 text-green-300">
          <Sparkles className="w-4 h-4 shrink-0" /> Заявка сконвертирована — клиент создан.
        </div>
        <Button variant="cosmic" size="sm" className="w-full" onClick={() => navigate(`/dashboard/clients/${lead.studentId}`)}>
          <Contact className="w-4 h-4 mr-2" /> Открыть карточку клиента
        </Button>
      </div>
    );
  }

  if (!open) {
    return (
      <Button variant="cosmic" className="w-full" onClick={() => setOpen(true)}>
        <UserPlus className="w-4 h-4 mr-2" /> Конвертировать в клиента
      </Button>
    );
  }

  return (
    <div className="rounded-lg border border-primary/40 bg-primary/5 p-3 space-y-3">
      <div className="font-semibold text-sm text-foreground">Создать клиента из заявки</div>
      <div className="grid grid-cols-2 gap-2">
        <Input placeholder="Имя ученика" value={studentName} onChange={(e) => setStudentName(e.target.value)} className="h-9" />
        <Input placeholder="Фамилия" value={studentSurname} onChange={(e) => setStudentSurname(e.target.value)} className="h-9" />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={createParent} onChange={(e) => setCreateParent(e.target.checked)} className="w-4 h-4 accent-primary" />
        Создать аккаунт родителя
      </label>
      {createParent && (
        <div className="grid grid-cols-2 gap-2">
          <Input placeholder="Имя родителя" value={parentName} onChange={(e) => setParentName(e.target.value)} className="h-9" />
          <Input placeholder="Фамилия" value={parentSurname} onChange={(e) => setParentSurname(e.target.value)} className="h-9" />
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Select value={courseId} onValueChange={setCourseId}>
          <SelectTrigger className="h-9"><SelectValue placeholder="Курс (опц.)" /></SelectTrigger>
          <SelectContent>
            {courses.map((c) => (
              <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {!trial && (
          <Select value={teacherId} onValueChange={setTeacherId}>
            <SelectTrigger className="h-9"><SelectValue placeholder="Учитель (опц.)" /></SelectTrigger>
            <SelectContent>
              {teachers.map((t) => (
                <SelectItem key={t.id} value={t.id}>{t.name} {t.surname}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {courseId && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={trial}
            onChange={(e) => {
              setTrial(e.target.checked);
              if (e.target.checked) {
                setTeacherId("");
                setTrialDate("");
                setTrialStartMin("");
                setTrialTeacherName("");
              }
            }}
            className="w-4 h-4 accent-primary"
          />
          Пробное занятие (курс заблокирован до покупки)
        </label>
      )}
      {trial && (
        <div className="rounded-lg border border-amber-400/30 bg-amber-400/5 p-2.5 space-y-2">
          {options && options.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-foreground">Предлагаем</p>
              {options.map((o) => {
                const picked = teacherId === o.teacherId && trialDate === o.date && trialStartMin === String(o.startMin);
                return (
                  <button
                    key={`${o.teacherId}-${o.date}-${o.startMin}`}
                    type="button"
                    onClick={() => onPickSlot({ teacherId: o.teacherId, teacherName: o.teacherName, date: o.date, startMin: o.startMin })}
                    className={`w-full rounded-lg border px-3 py-2 text-left transition-colors ${
                      picked ? "border-primary bg-primary/15" : "border-border/60 bg-card/40 hover:border-primary/60"
                    }`}
                  >
                    <span className="block text-sm text-foreground">
                      <b>
                        {new Date(`${o.date}T00:00:00`).toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "long" })},{" "}
                        {minToHHMM(o.startMin)}
                      </b>{" "}
                      · {o.teacherName}
                    </span>
                    <span className="block text-xs text-muted-foreground">{o.reasons.join(" · ")}</span>
                  </button>
                );
              })}
            </div>
          )}
          {options && options.length === 0 && (
            <p className="text-xs text-muted-foreground">На ближайшую неделю удобных окон нет — выберите дату вручную.</p>
          )}
          <p className="text-xs text-amber-300">Или выберите дату — покажем всех преподавателей и их свободные слоты.</p>
          <TeacherDayPicker
            selected={
              teacherId && trialDate && trialStartMin
                ? { teacherId, teacherName: trialTeacherName, date: trialDate, startMin: Number(trialStartMin) }
                : null
            }
            onPick={onPickSlot}
          />
          {teacherId && trialDate && trialStartMin && (
            <p className="text-xs text-foreground">
              Выбрано: <b>{trialTeacherName}</b>,{" "}
              {new Date(`${trialDate}T00:00:00`).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}{" "}
              {minToHHMM(Number(trialStartMin))}
            </p>
          )}
        </div>
      )}

      {lead.email ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={sendAccess} onChange={(e) => setSendAccess(e.target.checked)} className="w-4 h-4 accent-primary" />
          <span className="min-w-0">
            Отправить логины и инструкцию на <b className="break-all">{lead.email}</b>
          </span>
        </label>
      ) : (
        <p className="text-xs text-muted-foreground">В заявке нет email — доступы передадите сами после создания.</p>
      )}

      <div className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Отмена</Button>
        <Button variant="cosmic" size="sm" className="flex-1" onClick={convert} disabled={saving}>
          {saving ? "Создаём…" : "Создать клиента"}
        </Button>
      </div>
    </div>
  );
};

export default LeadsPipeline;
