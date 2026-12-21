import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { motion } from "framer-motion";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import { cancelReschedule, fetchChild, requestRenewal, type ChildDetail } from "@/api/parent";
import RescheduleDialog from "@/components/dashboard/RescheduleDialog";
import ChildReviewCard from "@/components/dashboard/ChildReviewCard";
import { proposeProjectShowcase, withdrawProjectShowcase } from "@/api/showcase";
import { Button } from "@/components/ui/button";
import PlanetSystem from "@/components/space/PlanetSystem";
import ProjectViewDialog from "@/components/dashboard/ProjectViewDialog";
import { seedColors } from "@/components/space/PixelPlanet";
import VoxelPlanet from "@/components/space/VoxelPlanet";
import {
  Loader2,
  Star,
  Coins,
  Flame,
  Ticket,
  BookOpen,
  CalendarClock,
  Trophy,
  FolderOpen,
  MessageSquare,
  ChevronRight,
  RefreshCw,
} from "lucide-react";

const pad = (n: number) => String(n).padStart(2, "0");
const fmtTime = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const fmtDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "short" });
const initials = (n: string, s: string) => `${n[0] ?? ""}${s[0] ?? ""}`.toUpperCase() || "?";

const Section = ({ icon: Icon, title, children }: { icon: typeof Star; title: string; children: React.ReactNode }) => (
  <Card variant="glass" className="h-full">
    <CardContent className="p-5">
      <h3 className="flex items-center gap-2 font-display font-bold text-foreground mb-3">
        <Icon className="w-4 h-4 text-primary" /> {title}
      </h3>
      {children}
    </CardContent>
  </Card>
);

const Chip = ({ icon: Icon, label, value, tint }: { icon: typeof Star; label: string; value: string | number; tint: string }) => (
  <div className="flex items-center gap-2 rounded-xl border border-border/50 bg-card/40 px-3 py-2">
    <Icon className={`w-4 h-4 ${tint}`} />
    <div>
      <div className="font-display font-bold leading-none text-foreground">{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  </div>
);

const ParentChildCard = () => {
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();
  const [data, setData] = useState<ChildDetail | null>(null);
  const [renewing, setRenewing] = useState(false);
  const [renewSent, setRenewSent] = useState(false);

  const renew = async () => {
    if (!id) return;
    setRenewing(true);
    try {
      const res = await requestRenewal(id);
      setRenewSent(true);
      toast({
        title: res.alreadyRequested ? "Запрос уже у менеджера" : "Запрос отправлен",
        description: "Менеджер школы свяжется с вами, чтобы продлить обучение.",
      });
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setRenewing(false);
    }
  };
  const [loading, setLoading] = useState(true);
  const [moving, setMoving] = useState<string | null>(null);
  const [openProject, setOpenProject] = useState<string | null>(null);
  const reloadChild = () => (id ? fetchChild(id).then(setData).catch(() => {}) : undefined);
  const toggleShowcase = async (projectId: string, show: boolean) => {
    if (
      show &&
      !window.confirm(
        "Разрешаю показать этот проект на сайте школы: название, описание, ссылку и имя ребёнка (без фамилии). Согласие можно отозвать в любой момент.",
      )
    )
      return;
    try {
      if (show) await proposeProjectShowcase(id!, projectId);
      else await withdrawProjectShowcase(id!, projectId);
      toast({ title: show ? "Отправлено на проверку методисту" : "Проект убран с сайта" });
      reloadChild();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    }
  };
  const withdraw = async (reqId: string) => {
    try {
      await cancelReschedule(reqId);
      toast({ title: "Просьба о переносе отменена" });
      reloadChild();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    }
  };

  useEffect(() => {
    if (!id) return;
    fetchChild(id)
      .then(setData)
      .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (loading) {
    return (
      <DashboardLayout title="Ребёнок" showBack>
        <div className="flex justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </DashboardLayout>
    );
  }
  if (!data) {
    return (
      <DashboardLayout title="Ребёнок" showBack>
        <p className="text-center text-muted-foreground py-20">Не найдено.</p>
      </DashboardLayout>
    );
  }

  const { student, streak, lessonsRemaining, payState, courses, upcomingLessons, achievements, projects, feedback } = data;

  return (
    <DashboardLayout title={`${student.name} ${student.surname}`} showBack>
      <div className="max-w-5xl mx-auto space-y-5">
        <Card variant="glow">
          <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center gap-4">
            <Avatar className="w-16 h-16 border-2 border-primary/30">
              {student.avatar && <AvatarImage src={student.avatar} alt={student.name} />}
              <AvatarFallback className="bg-hero-gradient text-white font-display font-bold text-lg">
                {initials(student.name, student.surname)}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <h2 className="text-xl font-display font-bold gradient-text">
                {student.name} {student.surname}
              </h2>
              <div className="flex flex-wrap gap-2 mt-3">
                <Chip icon={Star} label="уровень" value={student.level} tint="text-primary" />
                <Chip icon={Coins} label="монеты" value={student.coins} tint="text-amber-400" />
                <Chip icon={Flame} label="дней подряд" value={streak} tint="text-orange-400" />
                <Chip icon={Ticket} label="осталось занятий" value={lessonsRemaining} tint="text-emerald-400" />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Renewal: explained in plain words, one click sends the request to the manager. */}
        <Card variant="glass" className={payState === "UNPAID" ? "border-red-500/40" : payState === "LOW" ? "border-amber-400/50" : ""}>
          <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center gap-4">
            <Ticket className={`w-6 h-6 shrink-0 ${payState === "UNPAID" ? "text-red-300" : payState === "LOW" ? "text-amber-300" : "text-emerald-400"}`} />
            <div className="flex-1 min-w-0">
              <p className="font-bold text-foreground">
                {payState === "UNPAID"
                  ? "Оплаченные занятия закончились"
                  : `Осталось оплаченных занятий: ${lessonsRemaining}`}
              </p>
              <p className="text-base text-muted-foreground mt-0.5">
                {payState === "UNPAID" || payState === "LOW"
                  ? "Занятия по расписанию продолжаются. Чтобы не было перерыва, продлите обучение — менеджер свяжется с вами и поможет оплатить."
                  : "Когда занятий останется мало, мы напомним. Продлить можно в любой момент."}
              </p>
            </div>
            <Button
              variant={payState === "UNPAID" || payState === "LOW" ? "cosmic" : "glass"}
              className="shrink-0"
              disabled={renewing || renewSent}
              onClick={renew}
            >
              <RefreshCw className="w-4 h-4 mr-2" />
              {renewSent ? "Запрос отправлен" : "Продлить обучение"}
            </Button>
          </CardContent>
        </Card>

        <div className="grid md:grid-cols-2 gap-4">
          {/* Курсы */}
          <Section icon={BookOpen} title={`Курсы (${courses.length})`}>
            {courses.length === 0 ? (
              <p className="text-sm text-muted-foreground">Нет курсов.</p>
            ) : (
              <div className="space-y-3">
                {courses.map((c) => (
                  <div key={c.courseId} className="rounded-xl border border-border/50 bg-card/40 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-foreground truncate flex items-center gap-2 min-w-0">
                        <span className="truncate">{c.icon ? `${c.icon} ` : ""}{c.title}</span>
                        {c.access === "TRIAL" && (
                          <span className="text-xs px-1.5 py-0.5 rounded-full bg-amber-400/15 text-amber-300 shrink-0">пробный</span>
                        )}
                      </span>
                      <span className="text-xs text-muted-foreground shrink-0">{c.progress}%</span>
                    </div>
                    <Progress value={c.progress} className="h-1.5 mt-2" />
                    <div className="flex items-center justify-between mt-1.5 text-xs text-muted-foreground">
                      <span>{c.completedLessons}/{c.totalLessons} уроков</span>
                      <span>{c.teacher ? `Препод.: ${c.teacher}` : "без преподавателя"}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>

          {/* Ближайшие занятия */}
          <Section icon={CalendarClock} title="Ближайшие занятия">
            {upcomingLessons.length === 0 ? (
              <p className="text-sm text-muted-foreground">Занятий в расписании нет.</p>
            ) : (
              <div className="space-y-2">
                {upcomingLessons.map((l) => (
                  // The action sits under the text, not beside it: the course and teacher get the whole width.
                  <div key={l.id} className="flex items-start gap-3 rounded-xl border border-border/50 bg-card/40 p-3">
                    <div className="flex flex-col items-center justify-center rounded-lg bg-primary/10 px-2.5 py-1.5 min-w-[4rem] shrink-0">
                      <span className="text-xs text-muted-foreground capitalize leading-none whitespace-nowrap">{fmtDate(l.date)}</span>
                      <span className="font-bold text-foreground leading-tight tabular-nums">{fmtTime(l.startMin)}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-1.5">
                        <span className="font-medium text-foreground leading-snug">{l.courseTitle}</span>
                        {l.kind === "TRIAL" && (
                          <Badge variant="outline" className="text-xs px-1.5 py-0 border-amber-400/50 text-amber-400">пробное</Badge>
                        )}
                      </div>
                      <span className="block text-sm text-muted-foreground truncate">{l.teacher}</span>
                      {l.pendingMove ? (
                        <div className="mt-1.5 text-sm">
                          <span className="text-amber-300">
                            Просите перенести на {fmtDate(l.pendingMove.date)}, {fmtTime(l.pendingMove.startMin)} — ждём подтверждения.
                          </span>{" "}
                          <button type="button" className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline" onClick={() => withdraw(l.pendingMove!.id)}>
                            Отменить просьбу
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="mt-1.5 text-sm font-medium text-primary underline-offset-2 hover:underline"
                          onClick={() => setMoving(l.id)}
                        >
                          Не сможем прийти
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {moving && id && (
                  <RescheduleDialog
                    childId={id}
                    bookingId={moving}
                    onClose={() => setMoving(null)}
                    onSent={() => {
                      setMoving(null);
                      reloadChild();
                    }}
                  />
                )}
              </div>
            )}
          </Section>

          {/* Достижения */}
          <Section icon={Trophy} title={`Достижения (${achievements.earned}/${achievements.total})`}>
            {achievements.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">Пока нет заработанных достижений.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {achievements.items.map((a) => (
                  <div key={a.id} className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-sm text-amber-200">
                    <span>{a.icon || "🏆"}</span>
                    {a.name}
                  </div>
                ))}
              </div>
            )}
          </Section>

          {/* Обратная связь по занятиям */}
          <Section icon={MessageSquare} title="Обратная связь по занятиям">
            {feedback.length === 0 ? (
              <p className="text-sm text-muted-foreground">Пока нет проверенных работ.</p>
            ) : (
              <div className="space-y-2">
                {feedback.map((f) => (
                  <div key={f.id} className="rounded-xl border border-border/50 bg-card/40 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-foreground truncate">{f.title}</span>
                      <span className="text-sm font-display font-bold text-primary shrink-0">{f.grade}/{f.maxGrade}</span>
                    </div>
                    {f.comment && <p className="text-sm text-muted-foreground mt-1">{f.comment}</p>}
                    <div className="text-xs text-muted-foreground mt-1">
                      {new Date(f.reviewedAt).toLocaleDateString("ru-RU")}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>
        </div>

        {/* Проекты */}
        {projects.length > 0 && (
          <Section icon={FolderOpen} title={`Звёздная система: проекты (${projects.length})`}>
            {/* Each project of the child is a planet in their own system — same view as the child's. */}
            <PlanetSystem
              centerLabel={student.name}
              star={student.system?.star}
              backdrop={student.system?.backdrop}
              period={18}
              bodies={projects.map((p) => {
                const [from, to] = seedColors(p.id);
                return {
                  id: p.id,
                  seed: p.id,
                  label: p.title,
                  from: p.colorFrom ?? from,
                  to: p.colorTo ?? to,
                  type: p.planetType,
                  onSelect: () => setOpenProject(p.id),
                };
              })}
            />
            <div className="grid sm:grid-cols-2 gap-3 mt-4">
              {projects.map((p) => (
                <div key={p.id} className="rounded-xl border border-border/50 bg-card/40 p-3">
                  {/* The whole top of the card opens the project. */}
                  <button
                    type="button"
                    onClick={() => setOpenProject(p.id)}
                    className="group w-full text-left flex items-start gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <VoxelPlanet
                      seed={p.id}
                      from={p.colorFrom ?? seedColors(p.id)[0]}
                      to={p.colorTo ?? seedColors(p.id)[1]}
                      type={p.planetType}
                      size={44}
                      spin={false}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-foreground group-hover:text-primary transition-colors truncate">{p.title}</span>
                      <span className="block text-sm text-muted-foreground line-clamp-2">
                        {p.description || [p.previewUrl ? "Картинка" : p.fileUrl ? "Файл" : null, p.linkUrl ? "ссылка" : null].filter(Boolean).join(" и ") || "Только название"}
                      </span>
                      <span className="mt-1 inline-flex items-center gap-1 text-xs text-primary">
                        Открыть проект <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </span>
                  </button>
                  <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border/40 pt-2 text-xs">
                    {p.showcase === "APPROVED" ? (
                      <>
                        <span className="text-teal-300">На сайте школы</span>
                        <button className="text-muted-foreground hover:text-foreground" onClick={() => toggleShowcase(p.id, false)}>
                          Убрать
                        </button>
                      </>
                    ) : p.showcase === "PENDING" ? (
                      <>
                        <span className="text-amber-300">На проверке у методиста</span>
                        <button className="text-muted-foreground hover:text-foreground" onClick={() => toggleShowcase(p.id, false)}>
                          Отозвать
                        </button>
                      </>
                    ) : (
                      <>
                        {p.showcase === "REJECTED" && (
                          <span className="text-muted-foreground">Не прошёл проверку{p.showcaseNote ? `: ${p.showcaseNote}` : ""}.</span>
                        )}
                        <button className="text-primary hover:underline" onClick={() => toggleShowcase(p.id, true)}>
                          Показать на сайте школы
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Section>
        )}

        <ChildReviewCard childId={id!} childName={student.name} />

        <ProjectViewDialog
          project={projects.find((p) => p.id === openProject) ?? null}
          author={student.name}
          onClose={() => setOpenProject(null)}
        />
      </div>
    </DashboardLayout>
  );
};

export default ParentChildCard;
