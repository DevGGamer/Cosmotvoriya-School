import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { LEAD_STAGES } from "@/lib/leadStages";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import { Button } from "@/components/ui/button";
import { downloadAnalyticsCsv, fetchCrmAnalytics, type CrmAnalytics } from "@/api/analytics";
import {
  Loader2,
  Banknote,
  TrendingUp,
  Users,
  Inbox,
  Ticket,
  CalendarCheck,
  Percent,
  Filter,
  GraduationCap, Download } from "lucide-react";

const money = (n: number) => `${n.toLocaleString("ru-RU")} ₽`;

const STAGE_COLORS: Record<string, string> = Object.fromEntries(LEAD_STAGES.map((s) => [s.key, s.bar]));

const StatCard = ({ icon: Icon, label, value, tint, delay }: { icon: typeof Banknote; label: string; value: string | number; tint: string; delay: number }) => (
  <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay }}>
    <Card variant="glow" className="h-full">
      <CardContent className="p-4">
        <div className={`inline-flex p-2 rounded-xl bg-card/60 ${tint}`}>
          <Icon className="w-5 h-5" />
        </div>
        <div className="mt-2 text-2xl font-display font-bold gradient-text">{value}</div>
        <div className="text-xs text-muted-foreground">{label}</div>
      </CardContent>
    </Card>
  </motion.div>
);

const Panel = ({ icon: Icon, title, children }: { icon: typeof Banknote; title: string; children: React.ReactNode }) => (
  <Card variant="glass" className="h-full">
    <CardContent className="p-5">
      <h3 className="flex items-center gap-2 font-display font-bold text-foreground mb-4">
        <Icon className="w-4 h-4 text-primary" /> {title}
      </h3>
      {children}
    </CardContent>
  </Card>
);

const Analytics = () => {
  const { toast } = useToast();
  const [data, setData] = useState<CrmAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchCrmAnalytics()
      .then(setData)
      .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading) {
    return (
      <DashboardLayout title="Аналитика">
        <div className="flex justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </DashboardLayout>
    );
  }
  if (!data) return null;

  const { totals, funnel, bySource, byMonth, byMethod, managers, teachers } = data;
  const funnelMax = Math.max(1, ...funnel.map((f) => f.count));
  const monthMax = Math.max(1, ...byMonth.map((m) => m.revenue));
  const sourceMax = Math.max(1, ...bySource.map((s) => s.count));

  return (
    <DashboardLayout title="Аналитика">
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => downloadAnalyticsCsv(data)}>
            <Download className="mr-1.5 h-4 w-4" /> Скачать в Excel (CSV)
          </Button>
        </div>
        {/* Headline stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard icon={Banknote} label="Выручка всего" value={money(totals.totalRevenue)} tint="text-emerald-400" delay={0} />
          <StatCard icon={TrendingUp} label="Выручка за месяц" value={money(totals.revenueThisMonth)} tint="text-primary" delay={0.04} />
          <StatCard icon={Percent} label="Конверсия заявок" value={`${totals.conversionRate}%`} tint="text-green-400" delay={0.08} />
          <StatCard icon={Users} label="Клиентов" value={totals.clients} tint="text-blue-400" delay={0.12} />
          <StatCard icon={Inbox} label="Заявок всего" value={totals.leads} tint="text-primary" delay={0.16} />
          <StatCard icon={Inbox} label="Новых заявок" value={totals.newLeads} tint="text-amber-400" delay={0.2} />
          <StatCard icon={Ticket} label="Осталось занятий" value={totals.lessonsRemaining} tint="text-primary" delay={0.24} />
          <StatCard icon={CalendarCheck} label="Посещаемость" value={`${totals.attendanceRate}%`} tint="text-green-400" delay={0.28} />
        </div>

        <div className="grid lg:grid-cols-2 gap-4">
          {/* Funnel */}
          <Panel icon={Filter} title="Воронка заявок">
            <div className="space-y-2.5">
              {funnel.map((f) => (
                <div key={f.status}>
                  <div className="flex items-center justify-between text-sm mb-1">
                    <span className="text-muted-foreground">{f.label}</span>
                    <span className="font-display font-bold text-foreground">{f.count}</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-card/60 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${STAGE_COLORS[f.status] ?? "bg-primary"}`}
                      style={{ width: `${(f.count / funnelMax) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          {/* Revenue by month */}
          <Panel icon={Banknote} title="Выручка по месяцам">
            <div className="flex items-end justify-between gap-2 h-44 pt-2">
              {byMonth.map((m) => (
                <div key={m.label} className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full">
                  <span className="text-xs text-muted-foreground font-medium">
                    {m.revenue > 0 ? `${Math.round(m.revenue / 1000)}к` : ""}
                  </span>
                  <div
                    className="w-full max-w-[2.5rem] rounded-t-lg bg-hero-gradient transition-all"
                    style={{ height: `${Math.max(2, (m.revenue / monthMax) * 100)}%` }}
                    title={money(m.revenue)}
                  />
                  <span className="text-xs text-muted-foreground">{m.label}</span>
                </div>
              ))}
            </div>
          </Panel>

          {/* Leads by source */}
          <Panel icon={Filter} title="Источники заявок">
            {bySource.length === 0 ? (
              <p className="text-sm text-muted-foreground">Нет данных.</p>
            ) : (
              <div className="space-y-2.5">
                {bySource.map((s) => (
                  <div key={s.source}>
                    <div className="flex items-center justify-between text-sm mb-1">
                      <span className="text-foreground truncate">{s.source}</span>
                      <span className="text-muted-foreground">{s.count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-card/60 overflow-hidden">
                      <div className="h-full rounded-full bg-primary/70" style={{ width: `${(s.count / sourceMax) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          {/* Managers KPI */}
          <Panel icon={Users} title="Менеджеры">
            {managers.length === 0 ? (
              <p className="text-sm text-muted-foreground">Заявки ещё не распределены по менеджерам.</p>
            ) : (
              <div className="space-y-1">
                <div className="grid grid-cols-[1fr_auto_auto_auto] gap-3 text-xs text-muted-foreground px-2 pb-1">
                  <span>Менеджер</span>
                  <span className="text-right w-12">Заявок</span>
                  <span className="text-right w-12">Купили</span>
                  <span className="text-right w-12">Конв.</span>
                </div>
                {managers.map((m) => (
                  <div key={m.id} className="grid grid-cols-[1fr_auto_auto_auto] gap-3 items-center rounded-lg bg-card/40 px-2 py-1.5 text-sm">
                    <span className="text-foreground truncate">{m.name}</span>
                    <span className="text-right w-12 text-muted-foreground">{m.leads}</span>
                    <span className="text-right w-12 text-green-400">{m.converted}</span>
                    <span className="text-right w-12 font-medium text-foreground">{m.conversionRate}%</span>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          {/* Teachers KPI — trial → paid conversion */}
          <Panel icon={GraduationCap} title="Преподаватели (пробное → покупка)">
            {teachers.length === 0 ? (
              <p className="text-sm text-muted-foreground">Пробных занятий с преподавателями ещё не было.</p>
            ) : (
              <div className="space-y-1">
                <div className="grid grid-cols-[1fr_auto_auto_auto] gap-3 text-xs text-muted-foreground px-2 pb-1">
                  <span>Преподаватель</span>
                  <span className="text-right w-14">Пробных</span>
                  <span className="text-right w-12">Купили</span>
                  <span className="text-right w-12">Конв.</span>
                </div>
                {teachers.map((t) => (
                  <div key={t.id} className="grid grid-cols-[1fr_auto_auto_auto] gap-3 items-center rounded-lg bg-card/40 px-2 py-1.5 text-sm">
                    <span className="text-foreground truncate">{t.name}</span>
                    <span className="text-right w-14 text-muted-foreground">{t.trials}</span>
                    <span className="text-right w-12 text-green-400">{t.converted}</span>
                    <span className="text-right w-12 font-medium text-foreground">{t.conversionRate}%</span>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>

        {/* Payment methods */}
        {byMethod.length > 0 && (
          <Panel icon={Banknote} title="Платежи по способам">
            <div className="flex flex-wrap gap-2">
              {byMethod.map((m) => (
                <div key={m.method} className="rounded-xl border border-border/50 bg-card/40 px-4 py-2">
                  <div className="font-display font-bold text-emerald-400">{money(m.amount)}</div>
                  <div className="text-xs text-muted-foreground">{m.label}</div>
                </div>
              ))}
            </div>
          </Panel>
        )}
      </div>
    </DashboardLayout>
  );
};

export default Analytics;
