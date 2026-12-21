import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import EmptyState from "@/components/dashboard/EmptyState";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import { fetchTeacherTrials, setTrialOutcome, minToHHMM, type TeacherTrial } from "@/api/schedule";
import { Sparkles, Loader2, CheckCircle2, XCircle, CalendarClock } from "lucide-react";

const fmtDate = (iso: string | null) =>
  iso ? new Date(`${iso}T00:00:00`).toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "long" }) : "—";

const TrialCard = ({ trial, onSaved }: { trial: TeacherTrial; onSaved: () => void }) => {
  const { toast } = useToast();
  const [feedback, setFeedback] = useState(trial.feedback ?? "");
  const [saving, setSaving] = useState<"ATTENDED" | "MISSED" | null>(null);
  const resolved = trial.outcome !== "PENDING";

  const submit = async (outcome: "ATTENDED" | "MISSED") => {
    setSaving(outcome);
    try {
      await setTrialOutcome(trial.id, { outcome, feedback });
      toast({ title: outcome === "ATTENDED" ? "Отмечено: пробное прошло" : "Отмечено: не состоялось" });
      onSaved();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setSaving(null);
    }
  };

  return (
    <Card variant={resolved ? "glass" : "glow"} className="h-full">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-display font-bold text-foreground truncate">
              {trial.student.name} {trial.student.surname}
            </h3>
            <p className="text-sm text-muted-foreground truncate">
              {trial.course.icon ? `${trial.course.icon} ` : ""}
              {trial.course.title}
            </p>
          </div>
          {trial.outcome === "ATTENDED" ? (
            <span className="text-xs px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-300 shrink-0">прошло</span>
          ) : trial.outcome === "MISSED" ? (
            <span className="text-xs px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 shrink-0">не состоялось</span>
          ) : (
            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300 shrink-0">ожидает</span>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <CalendarClock className="w-3.5 h-3.5" /> {fmtDate(trial.date)} в {minToHHMM(trial.startMin)}
        </div>

        <Textarea
          rows={2}
          placeholder="Обратная связь по занятию (видна менеджеру)…"
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
        />

        <div className="flex gap-2">
          <Button
            variant="cosmic"
            size="sm"
            className="flex-1"
            onClick={() => submit("ATTENDED")}
            disabled={saving !== null}
          >
            <CheckCircle2 className="w-4 h-4 mr-1.5" />
            {saving === "ATTENDED" ? "…" : "Прошло"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="flex-1 border-rose-400/40 text-rose-300 hover:bg-rose-500/10"
            onClick={() => submit("MISSED")}
            disabled={saving !== null}
          >
            <XCircle className="w-4 h-4 mr-1.5" />
            {saving === "MISSED" ? "…" : "Не состоялось"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

const TeacherTrials = () => {
  const { toast } = useToast();
  const [trials, setTrials] = useState<TeacherTrial[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () =>
    fetchTeacherTrials()
      .then(setTrials)
      .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
      .finally(() => setLoading(false));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pending = trials.filter((t) => t.outcome === "PENDING");
  const resolved = trials.filter((t) => t.outcome !== "PENDING");

  return (
    <DashboardLayout title="Пробные занятия">
      <div className="max-w-4xl mx-auto space-y-6">
        <p className="text-sm text-muted-foreground">
          Отметьте, как прошло пробное занятие, и оставьте обратную связь — менеджер увидит её в воронке.
        </p>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : trials.length === 0 ? (
          <EmptyState icon={Sparkles} title="Пробных занятий нет" description="Сюда попадут пробные занятия, которые назначит менеджер." />
        ) : (
          <>
            {pending.length > 0 && (
              <div className="space-y-3">
                <h2 className="font-display font-bold text-foreground">Ожидают отметки ({pending.length})</h2>
                <div className="grid sm:grid-cols-2 gap-4">
                  {pending.map((t, i) => (
                    <motion.div key={t.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                      <TrialCard trial={t} onSaved={load} />
                    </motion.div>
                  ))}
                </div>
              </div>
            )}
            {resolved.length > 0 && (
              <div className="space-y-3">
                <h2 className="font-display font-bold text-muted-foreground">Проведённые ({resolved.length})</h2>
                <div className="grid sm:grid-cols-2 gap-4">
                  {resolved.map((t) => (
                    <TrialCard key={t.id} trial={t} onSaved={load} />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default TeacherTrials;
