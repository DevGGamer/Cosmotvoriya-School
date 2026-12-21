import { useEffect, useState } from "react";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import ReviewForm from "@/components/dashboard/ReviewForm";
import ReviewFileList from "@/components/dashboard/ReviewFileList";
import { useToast } from "@/hooks/use-toast";
import { listReviewSubmissions } from "@/api/courses";
import { getApiErrorMessage } from "@/api";
import { Loader2, User, CheckCircle2, ClipboardCheck, Paperclip, RotateCcw } from "lucide-react";

const ago = (iso?: string) => {
  if (!iso) return "";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? "сдано сегодня" : `ждёт ${days} дн.`;
};

const ReviewSubmissions = () => {
  const { toast } = useToast();
  const [subs, setSubs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  // Default tab: what still needs checking (UX audit: graded and pending used to be mixed).
  const [tab, setTab] = useState<"pending" | "reviewed">("pending");

  const load = () =>
    listReviewSubmissions()
      .then(setSubs)
      .catch((e) => toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" }))
      .finally(() => setLoading(false));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const waiting = (x: any) => x.status === "SUBMITTED" || x.status === "IN_REVIEW";
  const pending = subs
    .filter(waiting)
    // Oldest first: whoever has waited longest is checked first.
    .sort((a, b) => new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime());
  // «Проверенные» also holds work sent back for rework (waiting for the student).
  const reviewed = subs
    .filter((x) => !waiting(x))
    .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
  const shown = tab === "pending" ? pending : reviewed;

  return (
    <DashboardLayout title="Проверка заданий">
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="flex w-full rounded-xl border border-border/60 bg-card/40 p-1 sm:inline-flex sm:w-auto" role="tablist">
          {(
            [
              ["pending", `Ждут проверки · ${pending.length}`],
              ["reviewed", `Проверенные · ${reviewed.length}`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition-colors sm:flex-none sm:px-4 ${
                tab === key ? "bg-primary-strong text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : shown.length === 0 ? (
          <Card variant="glass">
            <CardContent className="py-12 text-center text-muted-foreground">
              <ClipboardCheck className="w-12 h-12 mx-auto mb-3 opacity-30" />
              {tab === "pending" ? "Всё проверено — новых работ нет 🎉" : "Проверенных работ пока нет."}
            </CardContent>
          </Card>
        ) : (
          shown.map((sub) => (
            <Card key={sub.id} variant="glass">
              <CardContent className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <User className="w-4 h-4 text-primary" />
                    <span className="font-semibold text-foreground">
                      {sub.student.name} {sub.student.surname}
                    </span>
                    <span className="text-muted-foreground">• {sub.assignment.title}</span>
                  </div>
                  {sub.status === "RETURNED" ? (
                    <Badge className="bg-amber-400/15 text-amber-300 border-amber-400/40">
                      <RotateCcw className="w-3 h-3 mr-1" />
                      На доработке
                    </Badge>
                  ) : sub.status === "REVIEWED" ? (
                    <Badge className="bg-green-500/20 text-green-400 border-green-500/40">
                      <CheckCircle2 className="w-3 h-3 mr-1" />
                      {sub.feedback?.grade}/{sub.assignment.maxGrade}
                    </Badge>
                  ) : (
                    <Badge className="bg-yellow-500/20 text-yellow-400 border-yellow-500/40">{ago(sub.submittedAt)}</Badge>
                  )}
                </div>

                {sub.returnNote && (
                  <p className="text-sm rounded-lg border border-amber-400/30 bg-amber-400/5 px-3 py-2 text-foreground/90">
                    <span className="font-semibold text-amber-300">
                      {sub.status === "RETURNED" ? "Вы вернули: " : "Повторная сдача. Вы просили: "}
                    </span>
                    {sub.returnNote}
                  </p>
                )}
                {sub.codeContent && (
                  <pre className="text-xs bg-background/60 rounded-lg p-3 overflow-x-auto font-mono text-foreground/90">
                    {sub.codeContent}
                  </pre>
                )}
                {sub.comment && <p className="text-sm text-muted-foreground">Комментарий: {sub.comment}</p>}

                {(sub.files ?? []).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {sub.files.map((f: any) => (
                      <a
                        key={f.id}
                        href={f.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 rounded-lg border border-border/50 bg-background/60 px-3 py-1.5 text-sm text-primary transition-colors hover:border-primary/50"
                      >
                        <Paperclip className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate max-w-[220px]">{f.fileName}</span>
                      </a>
                    ))}
                  </div>
                )}

                {/* What the teacher already sent: comment + files (graded or returned work). */}
                {!waiting(sub) && (sub.feedback?.comments?.[0]?.text || (sub.reviewFiles ?? []).length > 0) && (
                  <div className="rounded-xl border border-border/40 bg-background/40 p-3 space-y-2">
                    {sub.feedback?.comments?.[0]?.text && (
                      <p className="text-foreground/90 whitespace-pre-wrap">
                        <span className="text-muted-foreground">Ваш комментарий: </span>
                        {sub.feedback.comments[0].text}
                      </p>
                    )}
                    <ReviewFileList files={sub.reviewFiles ?? []} />
                  </div>
                )}

                {waiting(sub) && <ReviewForm sub={sub} onDone={load} />}
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </DashboardLayout>
  );
};

export default ReviewSubmissions;
