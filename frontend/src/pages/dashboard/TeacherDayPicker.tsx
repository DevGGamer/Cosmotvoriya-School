import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import {
  fetchDayAvailability,
  minToHHMM,
  toISODate,
  type DayTeacherAvailability,
} from "@/api/schedule";
import { Loader2, CalendarDays } from "lucide-react";

export interface DayPick {
  teacherId: string;
  teacherName: string;
  date: string;
  startMin: number;
}

/**
 * Day view across all teachers: pick a date → see every teacher's free slots → click one.
 * Lets the manager find "who is free at 18:00 on 27.06" without checking teachers one by one.
 */
const TeacherDayPicker = ({
  selected,
  onPick,
  durationMin = 60,
}: {
  selected: DayPick | null;
  onPick: (p: DayPick) => void;
  durationMin?: number;
}) => {
  const [date, setDate] = useState(selected?.date || toISODate(new Date()));
  const [rows, setRows] = useState<DayTeacherAvailability[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!date) return;
    setLoading(true);
    fetchDayAvailability(date, durationMin)
      .then(setRows)
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, [date, durationMin]);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <CalendarDays className="w-4 h-4 text-muted-foreground shrink-0" />
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-9" />
      </div>

      {loading ? (
        <div className="flex justify-center py-4">
          <Loader2 className="w-5 h-5 animate-spin text-primary" />
        </div>
      ) : rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">Нет преподавателей с рабочими часами в этот день.</p>
      ) : (
        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {rows.map((row) => (
            <div key={row.teacher.id} className="rounded-lg border border-border/50 bg-card/40 p-2">
              <div className="text-sm font-medium text-foreground mb-1.5">
                {row.teacher.name} {row.teacher.surname}
              </div>
              {row.freeStarts.length === 0 ? (
                <span className="text-xs text-muted-foreground">нет свободных слотов</span>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {row.freeStarts.map((m) => {
                    const isSel =
                      selected?.teacherId === row.teacher.id && selected?.date === date && selected?.startMin === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() =>
                          onPick({
                            teacherId: row.teacher.id,
                            teacherName: `${row.teacher.name} ${row.teacher.surname}`.trim(),
                            date,
                            startMin: m,
                          })
                        }
                        className={`text-xs px-2 py-1 rounded-md border transition-colors ${
                          isSel
                            ? "bg-primary text-primary-foreground border-primary"
                            : "border-border/60 bg-card/60 hover:border-primary/50 text-foreground"
                        }`}
                      >
                        {minToHHMM(m)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default TeacherDayPicker;
