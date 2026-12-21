import { useEffect, useState } from "react";
import { CalendarX2, Check, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import { decideRescheduleRequest, fetchRescheduleRequests, minToHHMM, type RescheduleRequestItem } from "@/api/schedule";

const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "long" });

/** Teacher / manager / admin: parents' requests to move a lesson, confirmed in one click. */
const RescheduleRequestsCard = ({ showTeacher = false }: { showTeacher?: boolean }) => {
  const { toast } = useToast();
  const [items, setItems] = useState<RescheduleRequestItem[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = () => fetchRescheduleRequests().then(setItems).catch(() => {});
  useEffect(() => {
    load();
  }, []);

  const decide = async (id: string, approve: boolean) => {
    setBusy(id);
    try {
      await decideRescheduleRequest(id, approve);
      toast({ title: approve ? "Занятие перенесено" : "Перенос отклонён", description: "Родитель получит уведомление." });
    } catch (e) {
      toast({ title: "Не получилось", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setBusy(null);
      load();
    }
  };

  if (!items.length) return null;
  return (
    <Card variant="glass" className="border-violet-400/30">
      <CardContent className="space-y-3 p-5">
        <p className="flex items-center gap-2 font-bold text-violet-200">
          <CalendarX2 className="h-5 w-5" /> Просят перенести занятие: {items.length}
        </p>
        {items.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border/50 bg-card/40 p-3">
            <div className="min-w-[14rem] flex-1 text-sm">
              <p className="font-medium text-foreground">
                {r.student.name} · {r.course}
                {showTeacher ? <span className="font-normal text-muted-foreground"> · {r.teacher}</span> : null}
              </p>
              <p className="text-muted-foreground">
                <span className="line-through">
                  {dayLabel(r.from.date)} {minToHHMM(r.from.startMin)}
                </span>{" "}
                → <b className="text-foreground">{dayLabel(r.to.date)} {minToHHMM(r.to.startMin)}</b>
              </p>
              {r.note && <p className="text-muted-foreground">«{r.note}»</p>}
            </div>
            <div className="flex shrink-0 gap-2">
              <Button size="sm" variant="cosmic" disabled={busy === r.id} onClick={() => decide(r.id, true)}>
                <Check className="mr-1 h-4 w-4" /> Перенести
              </Button>
              <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => decide(r.id, false)}>
                <X className="mr-1 h-4 w-4" /> Отклонить
              </Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
};

export default RescheduleRequestsCard;
