import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import { updateBooking, minToHHMM } from "@/api/schedule";
import type { ClientLesson } from "@/api/clients";
import TeacherDayPicker, { type DayPick } from "./TeacherDayPicker";
import { CalendarClock, X } from "lucide-react";

/** Inline trial-lesson reschedule: pick a new teacher/date/time from the all-teachers day view. */
const RescheduleBooking = ({
  lesson,
  onDone,
  onCancel,
}: {
  lesson: ClientLesson;
  onDone: () => void;
  onCancel: () => void;
}) => {
  const { toast } = useToast();
  const [pick, setPick] = useState<DayPick | null>({
    teacherId: lesson.teacherId,
    teacherName: lesson.teacher,
    date: lesson.date,
    startMin: lesson.startMin,
  });
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!pick) {
      toast({ title: "Выберите слот", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      await updateBooking(lesson.id, { teacherId: pick.teacherId, date: pick.date, startMin: pick.startMin });
      toast({ title: "Занятие перенесено" });
      onDone();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-2 rounded-lg border border-primary/30 bg-primary/5 p-2.5 space-y-2" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-foreground flex items-center gap-1.5">
          <CalendarClock className="w-3.5 h-3.5" /> Перенести занятие
        </span>
        <button onClick={onCancel} className="text-muted-foreground hover:text-foreground">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <TeacherDayPicker selected={pick} onPick={setPick} durationMin={lesson.durationMin || 60} />
      {pick && (
        <p className="text-xs text-foreground">
          Новое: <b>{pick.teacherName}</b>,{" "}
          {new Date(`${pick.date}T00:00:00`).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}{" "}
          {minToHHMM(pick.startMin)}
        </p>
      )}
      <Button variant="cosmic" size="sm" className="w-full h-8 text-xs" onClick={save} disabled={saving}>
        {saving ? "…" : "Сохранить перенос"}
      </Button>
    </div>
  );
};

export default RescheduleBooking;
