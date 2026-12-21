import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { getApiErrorMessage } from "@/api";
import { getCourseReadiness, publishCourse, returnCourse, submitCourseForReview, updateCourse } from "@/api/courses";
import { COURSE_STATUS_CLASS, COURSE_STATUS_LABELS } from "@/lib/courseStatus";
import { CheckCircle2, CircleAlert, Globe, Send, Undo2, Archive } from "lucide-react";

interface Props {
  courseId: string;
  status: string;
  reviewNote: string | null;
  /** Bumped by the builder after every save so the readiness list stays current. */
  version: number;
  onChanged: () => void;
  /** Render without its own card (the course builder puts it inside the course header). */
  bare?: boolean;
}

/**
 * Publishing is a two-person flow: the methodologist sends a finished course for review,
 * the admin publishes it or returns it with a note. The server enforces the same rules.
 */
const CoursePublishPanel = ({ courseId, status, reviewNote, version, onChanged, bare }: Props) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const isAdmin = user?.role === "admin";
  const [problems, setProblems] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [returning, setReturning] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    getCourseReadiness(courseId).then(setProblems).catch(() => setProblems(null));
  }, [courseId, version, status]);

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast({ title: done });
      setReturning(false);
      setNote("");
      onChanged();
    } catch (e) {
      toast({ title: "Не получилось", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const ready = problems !== null && problems.length === 0;
  const editable = status === "DRAFT" || status === "ARCHIVED";

  const body = (
    <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-muted-foreground">Статус</span>
          <Badge className={COURSE_STATUS_CLASS[status]}>{COURSE_STATUS_LABELS[status] ?? status}</Badge>
          {status === "PUBLISHED" && (
            <span className="text-sm text-muted-foreground flex items-center gap-1">
              <Globe className="w-4 h-4" /> Курс виден на сайте
            </span>
          )}
          {status === "REVIEW" && !isAdmin && (
            <span className="text-sm text-muted-foreground">Ждёт проверки администратором</span>
          )}
        </div>

        {status === "DRAFT" && reviewNote && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
            <b>Вернули на доработку:</b> {reviewNote}
          </div>
        )}

        {status !== "PUBLISHED" && problems && problems.length > 0 && (
          <div className="text-sm">
            <p className="flex items-center gap-2 text-foreground font-medium mb-1">
              <CircleAlert className="w-4 h-4 text-amber-300" /> Чтобы опубликовать, заполните:
            </p>
            <p className="text-muted-foreground pl-6">{problems.join(", ")}</p>
          </div>
        )}
        {status !== "PUBLISHED" && ready && (
          <p className="flex items-center gap-2 text-sm text-green-300">
            <CheckCircle2 className="w-4 h-4" /> Всё заполнено, курс можно отправлять
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          {editable && (
            <Button
              variant="cosmic"
              disabled={busy || !ready}
              onClick={() => act(() => submitCourseForReview(courseId), "Курс отправлен на проверку")}
            >
              <Send className="w-4 h-4 mr-2" /> Отправить на проверку
            </Button>
          )}
          {isAdmin && status !== "PUBLISHED" && (
            <Button
              variant={editable ? "outline" : "cosmic"}
              disabled={busy || !ready}
              onClick={() => act(() => publishCourse(courseId), "Курс опубликован")}
            >
              <Globe className="w-4 h-4 mr-2" /> Опубликовать
            </Button>
          )}
          {isAdmin && (status === "REVIEW" || status === "PUBLISHED") && !returning && (
            <Button variant="outline" disabled={busy} onClick={() => setReturning(true)}>
              <Undo2 className="w-4 h-4 mr-2" />
              {status === "PUBLISHED" ? "Снять с публикации" : "Вернуть на доработку"}
            </Button>
          )}
          {isAdmin && status === "DRAFT" && (
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => act(() => updateCourse(courseId, { status: "ARCHIVED" }), "Курс в архиве")}
            >
              <Archive className="w-4 h-4 mr-2" /> В архив
            </Button>
          )}
        </div>

        {returning && (
          <div className="space-y-2">
            <label htmlFor="course-return-note" className="text-sm font-medium text-foreground">
              Что доработать? Методист увидит это сообщение
            </label>
            <Textarea
              id="course-return-note"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Например: добавьте описание для родителей и второй урок"
            />
            <div className="flex gap-2">
              <Button
                variant="cosmic"
                disabled={busy || note.trim().length < 3}
                onClick={() => act(() => returnCourse(courseId, note.trim()), "Курс возвращён методисту")}
              >
                Отправить
              </Button>
              <Button variant="ghost" onClick={() => setReturning(false)}>
                Отмена
              </Button>
            </div>
          </div>
        )}
    </div>
  );
  if (bare) return body;
  return (
    <Card variant="glass" className="mb-4">
      <CardContent className="p-5">{body}</CardContent>
    </Card>
  );
};

export default CoursePublishPanel;
