import { useEffect, useState } from "react";
import { CalendarX2, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import { fetchRescheduleOptions, requestReschedule, type RescheduleOptions } from "@/api/parent";
import { minToHHMM } from "@/api/schedule";
import { cn } from "@/lib/utils";

const dayLabel = (iso: string) => {
  const s = new Date(`${iso}T00:00:00`).toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/**
 * Parent: «Не сможем» — the teacher's free windows for the coming week; the chosen one goes to
 * the teacher / manager for confirmation. Nothing changes in the schedule until they confirm.
 */
const RescheduleDialog = ({
  childId,
  bookingId,
  onClose,
  onSent,
}: {
  childId: string;
  bookingId: string;
  onClose: () => void;
  onSent: () => void;
}) => {
  const { toast } = useToast();
  const [data, setData] = useState<RescheduleOptions | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [start, setStart] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    fetchRescheduleOptions(childId, bookingId)
      .then((d) => {
        setData(d);
        setDay(d.days[0]?.date ?? null);
      })
      .catch((e) => {
        toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
        onClose();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [childId, bookingId]);

  const send = async () => {
    if (!data || !day || start == null) return;
    setSending(true);
    try {
      await requestReschedule(childId, { bookingId, fromDate: data.booking.date, toDate: day, toStartMin: start, note: note.trim() || undefined });
      toast({ title: "Просьба отправлена", description: "Преподаватель или менеджер подтвердит перенос — придёт уведомление." });
      onSent();
    } catch (e) {
      toast({ title: "Не получилось", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setSending(false);
    }
  };

  const starts = data?.days.find((d) => d.date === day)?.starts ?? [];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarX2 className="h-5 w-5 text-primary" /> Перенести занятие
          </DialogTitle>
        </DialogHeader>
        {!data ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              <b className="text-foreground">{data.booking.course}</b>, {dayLabel(data.booking.date).toLowerCase()} в {minToHHMM(data.booking.startMin)} ·{" "}
              {data.booking.teacher}
            </p>
            {data.days.length === 0 ? (
              <p className="rounded-lg border border-border/50 bg-card/40 p-3 text-sm text-muted-foreground">
                На ближайшей неделе у преподавателя нет свободного времени. Напишите менеджеру — подберём вариант.
              </p>
            ) : (
              <>
                <div>
                  <p className="mb-2 text-sm font-medium text-foreground">Когда удобно?</p>
                  <div className="flex flex-wrap gap-2">
                    {data.days.map((d) => (
                      <button
                        key={d.date}
                        type="button"
                        onClick={() => {
                          setDay(d.date);
                          setStart(null);
                        }}
                        className={cn(
                          "rounded-lg border px-3 py-1.5 text-sm transition-colors",
                          day === d.date ? "border-primary bg-primary/15 text-foreground" : "border-border/60 text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {dayLabel(d.date)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {starts.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setStart(m)}
                      className={cn(
                        "rounded-lg border py-1.5 text-sm transition-colors",
                        start === m ? "border-primary bg-primary/15 text-foreground" : "border-border/60 text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {minToHHMM(m)}
                    </button>
                  ))}
                </div>
                <Textarea rows={2} placeholder="Комментарий (необязательно)" value={note} onChange={(e) => setNote(e.target.value)} />
                <Button variant="cosmic" className="w-full" disabled={start == null || sending} onClick={send}>
                  {sending ? "Отправляем…" : start == null ? "Выберите время" : `Попросить перенести на ${dayLabel(day!).toLowerCase()}, ${minToHHMM(start)}`}
                </Button>
                <p className="text-xs text-muted-foreground">Занятие останется на прежнем месте, пока перенос не подтвердят.</p>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default RescheduleDialog;
