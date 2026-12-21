import { useEffect, useState } from "react";
import { safeHref } from "@/lib/utils";
import { useParams, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import PayBadge from "@/components/dashboard/PayBadge";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import { fetchClient360, unlockEnrollment, type Client360 } from "@/api/clients";
import BillingPanel from "./BillingPanel";
import MessagesPanel from "./MessagesPanel";
import RescheduleBooking from "./RescheduleBooking";
import ResetPasswordButton from "./ResetPasswordButton";
import {
  Loader2,
  Phone,
  Mail,
  Coins,
  Wallet,
  Flame,
  Star,
  BookOpen,
  CalendarClock,
  Trophy,
  FolderOpen,
  ExternalLink,
  Paperclip,
  Users,
  Inbox,
  ChevronRight,
  Unlock,
} from "lucide-react";

const pad = (n: number) => String(n).padStart(2, "0");
const fmtTime = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
const fmtDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "short" });
const initials = (n: string, s: string) => `${n[0] ?? ""}${s[0] ?? ""}`.toUpperCase() || "?";

const Section = ({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Phone;
  title: string;
  children: React.ReactNode;
}) => (
  <Card variant="glass" className="h-full">
    <CardContent className="p-5">
      <h3 className="flex items-center gap-2 font-display font-bold text-foreground mb-3">
        <Icon className="w-4 h-4 text-primary" /> {title}
      </h3>
      {children}
    </CardContent>
  </Card>
);

const StatChip = ({ icon: Icon, label, value, tint }: { icon: typeof Coins; label: string; value: string | number; tint: string }) => (
  <div className="flex items-center gap-2 rounded-xl border border-border/50 bg-card/40 px-3 py-2">
    <Icon className={`w-4 h-4 ${tint}`} />
    <div>
      <div className="font-display font-bold leading-none text-foreground">{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  </div>
);

const ClientCard = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [data, setData] = useState<Client360 | null>(null);
  const [loading, setLoading] = useState(true);
  const [rescheduleId, setRescheduleId] = useState<string | null>(null);

  const load = () => {
    if (!id) return;
    fetchClient360(id)
      .then(setData)
      .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setLoading(true);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const unlock = async (enrollmentId: string) => {
    try {
      await unlockEnrollment(enrollmentId);
      toast({ title: "Курс разблокирован — полный доступ открыт" });
      load();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    }
  };

  if (loading) {
    return (
      <DashboardLayout title="Клиент" showBack>
        <div className="flex justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </DashboardLayout>
    );
  }
  if (!data) {
    return (
      <DashboardLayout title="Клиент" showBack>
        <p className="text-center text-muted-foreground py-20">Клиент не найден.</p>
      </DashboardLayout>
    );
  }

  const { student, parents, enrollments, upcomingLessons, achievements, projects, lead, stats, pay } = data;

  return (
    <DashboardLayout title={`${student.name} ${student.surname}`} showBack>
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Header */}
        <Card variant="glow">
          <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center gap-4">
            <Avatar className="w-16 h-16 border-2 border-primary/30">
              {student.avatar && <AvatarImage src={student.avatar} alt={student.name} />}
              <AvatarFallback className="bg-hero-gradient text-white font-display font-bold text-lg">
                {initials(student.name, student.surname)}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl font-display font-bold gradient-text">
                  {student.name} {student.surname}
                </h2>
                <span className="text-sm text-muted-foreground">@{student.login}</span>
                <PayBadge pay={pay} />
                {lead?.source && (
                  <Badge variant="secondary" className="gap-1">
                    <Inbox className="w-3 h-3" /> {lead.source}
                  </Badge>
                )}
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                <StatChip icon={Star} label="уровень" value={student.level} tint="text-primary" />
                <StatChip icon={Coins} label="монеты" value={student.coins} tint="text-amber-400" />
                <StatChip icon={Wallet} label="баланс" value={`${student.balance} ₽`} tint="text-emerald-400" />
                <StatChip icon={Flame} label="дней подряд" value={stats.streak} tint="text-orange-400" />
              </div>
            </div>
          </CardContent>
        </Card>

        {pay?.state === "UNPAID" && (
          <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-base text-foreground">
            <b>Занимается без оплаты.</b> В расписании есть постоянные занятия, а оплаченных занятий не осталось.
            Оформите пакет в блоке «Пакеты» ниже.
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Контакты */}
          <Section icon={Phone} title="Контакты">
            <div className="space-y-3 text-sm">
              <div>
                <div className="text-xs text-muted-foreground mb-1 flex items-center justify-between gap-2">
                  <span>Ученик · логин {student.login}</span>
                  <ResetPasswordButton userId={student.id} name={student.name} />
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {student.phone ? (
                    <a href={`tel:${student.phone}`} className="inline-flex items-center gap-1.5 text-primary hover:underline">
                      <Phone className="w-3.5 h-3.5" /> {student.phone}
                    </a>
                  ) : (
                    <span className="text-muted-foreground">телефон не указан</span>
                  )}
                  {student.email && (
                    <a href={`mailto:${student.email}`} className="inline-flex items-center gap-1.5 text-primary hover:underline">
                      <Mail className="w-3.5 h-3.5" /> {student.email}
                    </a>
                  )}
                </div>
              </div>
              {parents.length > 0 && (
                <div>
                  <div className="text-xs text-muted-foreground mb-1 flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" /> Родители
                  </div>
                  <div className="space-y-1.5">
                    {parents.map((p) => (
                      <div key={p.id} className="flex flex-wrap items-center gap-x-3">
                        <span className="text-foreground">{p.name} {p.surname}</span>
                        <ResetPasswordButton userId={p.id} name={p.name} />
                        {p.phone && (
                          <a href={`tel:${p.phone}`} className="inline-flex items-center gap-1 text-primary hover:underline text-xs">
                            <Phone className="w-3 h-3" /> {p.phone}
                          </a>
                        )}
                        {p.email && (
                          <a href={`mailto:${p.email}`} className="inline-flex items-center gap-1 text-primary hover:underline text-xs">
                            <Mail className="w-3 h-3" /> {p.email}
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {lead && (
                <div className="text-xs text-muted-foreground pt-1 border-t border-border/40">
                  Из заявки{lead.owner ? ` · менеджер ${lead.owner}` : ""} ·{" "}
                  {new Date(lead.createdAt).toLocaleDateString("ru-RU")}
                </div>
              )}
            </div>
          </Section>

          {/* Курсы */}
          <Section icon={BookOpen} title={`Курсы (${enrollments.length})`}>
            {enrollments.length === 0 ? (
              <p className="text-sm text-muted-foreground">Не записан ни на один курс.</p>
            ) : (
              <div className="space-y-3">
                {enrollments.map((e) => (
                  <div
                    key={e.courseId}
                    onClick={() => navigate(`/dashboard/courses/${e.courseId}`)}
                    role="button"
                    className="w-full text-left rounded-xl border border-border/50 bg-card/40 p-3 hover:border-primary/50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-foreground truncate flex items-center gap-2 min-w-0">
                        <span className="truncate">
                          {e.icon ? `${e.icon} ` : ""}
                          {e.title}
                        </span>
                        {e.access === "TRIAL" && (
                          <span className="text-xs px-1.5 py-0.5 rounded-full bg-amber-400/15 text-amber-300 shrink-0">
                            пробный
                          </span>
                        )}
                      </span>
                      <span className="text-xs text-muted-foreground shrink-0">{e.progress}%</span>
                    </div>
                    <Progress value={e.progress} className="h-1.5 mt-2" />
                    <div className="flex items-center justify-between mt-1.5 text-xs text-muted-foreground">
                      <span>
                        {e.completedLessons}/{e.totalLessons} уроков
                      </span>
                      <span>{e.teacher ? `Препод.: ${e.teacher}` : "без преподавателя"}</span>
                    </div>
                    {e.access === "TRIAL" && (
                      <button
                        onClick={(ev) => {
                          ev.stopPropagation();
                          unlock(e.enrollmentId);
                        }}
                        className="mt-2 w-full rounded-lg border border-primary/40 bg-primary/10 py-1.5 text-xs font-medium text-primary hover:bg-primary/20 transition-colors"
                      >
                        <Unlock className="w-3.5 h-3.5 inline mr-1 -mt-0.5" /> Открыть полный доступ
                      </button>
                    )}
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
                  <div key={l.id}>
                    <div
                      role="button"
                      onClick={() => navigate(`/dashboard/courses/${l.courseId}`)}
                      className="w-full text-left flex items-center gap-3 rounded-xl border border-border/50 bg-card/40 p-2.5 hover:border-primary/50 transition-colors cursor-pointer"
                    >
                      <div className="flex flex-col items-center justify-center rounded-lg bg-primary/10 px-2.5 py-1.5 min-w-[3.5rem]">
                        <span className="text-xs text-muted-foreground capitalize leading-none">{fmtDate(l.date)}</span>
                        <span className="font-display font-bold text-foreground leading-tight">{fmtTime(l.startMin)}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-1.5">
                          {/* Wraps instead of cutting to «Python: п…» on phones. */}
                          <span className="line-clamp-2 break-words font-medium leading-snug text-foreground">{l.courseTitle}</span>
                          {l.kind === "TRIAL" && (
                            <Badge variant="outline" className="text-xs px-1.5 py-0 border-amber-400/50 text-amber-400">
                              пробное
                            </Badge>
                          )}
                        </div>
                        <span className="text-xs text-muted-foreground">{l.teacher}</span>
                      </div>
                      <button
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setRescheduleId(rescheduleId === l.id ? null : l.id);
                        }}
                        className="text-xs text-primary hover:underline shrink-0 px-1"
                      >
                        Перенести
                      </button>
                    </div>
                    {rescheduleId === l.id && (
                      <RescheduleBooking
                        lesson={l}
                        onDone={() => {
                          setRescheduleId(null);
                          load();
                        }}
                        onCancel={() => setRescheduleId(null)}
                      />
                    )}
                  </div>
                ))}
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
                  <div
                    key={a.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-sm text-amber-200"
                    title={a.earnedAt ? new Date(a.earnedAt).toLocaleDateString("ru-RU") : undefined}
                  >
                    <span>{a.icon || "🏆"}</span>
                    {a.name}
                  </div>
                ))}
              </div>
            )}
          </Section>
        </div>

        {/* Платежи / занятия / посещаемость */}
        <BillingPanel
          clientId={student.id}
          courses={enrollments.map((e) => ({ id: e.courseId, title: e.title }))}
        />

        {/* Сообщения / коммуникации */}
        <MessagesPanel clientId={student.id} clientName={`${student.name} ${student.surname}`} />

        {/* Проекты */}
        {projects.length > 0 && (
          <Section icon={FolderOpen} title={`Проекты (${projects.length})`}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {projects.map((p) => (
                <motion.div
                  key={p.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-xl border border-border/50 bg-card/40 p-3"
                >
                  <div className="font-medium text-foreground">{p.title}</div>
                  {p.description && <p className="text-sm text-muted-foreground mt-0.5 line-clamp-2">{p.description}</p>}
                  <div className="flex flex-wrap gap-2 mt-2">
                    {p.fileUrl && (
                      <a
                        href={p.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline"
                      >
                        <Paperclip className="w-3.5 h-3.5" /> {p.fileName || "Файл"}
                      </a>
                    )}
                    {p.linkUrl && (
                      <a
                        href={safeHref(p.linkUrl)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Ссылка
                      </a>
                    )}
                  </div>
                </motion.div>
              ))}
            </div>
          </Section>
        )}
      </div>
    </DashboardLayout>
  );
};

export default ClientCard;
