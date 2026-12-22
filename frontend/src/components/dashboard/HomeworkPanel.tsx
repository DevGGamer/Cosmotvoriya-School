import { useEffect, useRef, useState } from "react";
import ReviewFileList from "@/components/dashboard/ReviewFileList";
import AssignmentMaterials, { MATERIAL_ACCEPT, fileKind, formatSize } from "@/components/dashboard/AssignmentMaterials";
import { Progress } from "@/components/ui/progress";
import type { AssignmentFile } from "@/api/courses";
import { motion } from "framer-motion";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { getAssignment, submitAssignment } from "@/api/courses";
import { getApiErrorMessage } from "@/api";
import { CheckCircle2, Loader2, Send, ClipboardList, Code, Clock, Paperclip, RotateCcw, X } from "lucide-react";

interface Props {
  assignmentId: string;
  onDone?: () => void;
}

const FileLink = ({ name, url }: { name: string; url: string }) => (
  <a
    href={url}
    target="_blank"
    rel="noreferrer"
    className="inline-flex max-w-full items-center gap-2 rounded-lg border border-border/50 bg-card/40 px-3 py-2 text-sm text-primary transition-colors hover:border-primary/50"
  >
    <Paperclip className="w-4 h-4 shrink-0" />
    <span className="truncate">{name}</span>
  </a>
);

/** Same as the server: MAX_SUBMISSION_FILES. */
const MAX_FILES = 10;

const HomeworkPanel = ({ assignmentId, onDone }: Props) => {
  const { toast } = useToast();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [code, setCode] = useState("");
  const [comment, setComment] = useState("");
  const [picked, setPicked] = useState<File[]>([]);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [submitting, setSubmitting] = useState(false);
  // Auto-checked quiz: the student may retake it (the server limits attempts, best result counts).
  const [retake, setRetake] = useState(false);

  const load = () =>
    getAssignment(assignmentId)
      .then((d) => {
        setData(d);
        setRetake(false);
        // Returned for rework: start from the previous solution, not an empty field.
        if (d?.submission?.status === "RETURNED") setCode(d.submission.codeContent ?? "");
      })
      .catch(() => setData(null))
      .finally(() => setLoading(false));

  useEffect(() => {
    setLoading(true);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignmentId]);

  if (loading) {
    return (
      <div className="flex justify-center py-8">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }
  if (!data?.assignment) return <p className="text-muted-foreground text-sm">Задание недоступно.</p>;

  const { assignment, submission } = data;
  const isAuto = assignment.checkType === "AUTO";
  const questions: { text: string; options: string[] }[] = assignment.spec?.questions ?? [];
  const materials = (assignment.files ?? []) as AssignmentFile[];

  const returned = submission?.status === "RETURNED";
  const prevFiles = (submission?.files ?? []) as { id: string; fileName: string }[];
  const AUTO_MAX_ATTEMPTS = 3; // same as the server (assignment.service)
  const attemptsLeft = isAuto && submission ? Math.max(0, AUTO_MAX_ATTEMPTS - (submission.attempts ?? 1)) : 0;

  if (submission && !returned && !retake) {
    const fb = submission.feedback;
    const files = (submission.files ?? []) as { id: string; fileName: string; url: string }[];
    return (
      <div className="space-y-4">
        <AssignmentMaterials files={materials} />
      <Card variant="glass" className="border-green-500/40">
        <CardContent className="p-5 space-y-3">
          <div className="flex items-center gap-3">
            {fb ? <CheckCircle2 className="w-6 h-6 text-green-500" /> : <Clock className="w-6 h-6 text-yellow-400" />}
            <div>
              <p className="font-bold text-foreground">{fb ? "Задание проверено" : "Задание сдано"}</p>
              <p className="text-sm text-muted-foreground">
                {fb ? `Оценка: ${fb.grade}/${assignment.maxGrade}` : "Ожидает проверки преподавателем"}
              </p>
            </div>
          </div>
          {fb && (fb.comments ?? []).some((c: { text?: string }) => c.text) && (
            <div className="rounded-xl border border-border/50 bg-background/40 p-3">
              <p className="text-sm text-muted-foreground mb-1">Комментарий преподавателя</p>
              {(fb.comments as { text: string }[]).map((c, i) => (
                <p key={i} className="text-foreground whitespace-pre-wrap">
                  {c.text}
                </p>
              ))}
            </div>
          )}
          <ReviewFileList files={submission.reviewFiles ?? []} title="Файлы от преподавателя" />
          {isAuto && (
            attemptsLeft > 0 ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setAnswers({});
                  setRetake(true);
                }}
              >
                <RotateCcw className="w-4 h-4 mr-2" /> Пройти тест ещё раз · попыток осталось: {attemptsLeft}
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">Попытки закончились — засчитан лучший результат.</p>
            )
          )}
          {files.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Ваш файл:</p>
              <div className="flex flex-wrap gap-2">
                {files.map((f) => (
                  <FileLink key={f.id} name={f.fileName} url={f.url} />
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      </div>
    );
  }

  const submit = async () => {
    setSubmitting(true);
    try {
      const payload = isAuto
        ? { answers: questions.map((_, i) => answers[i] ?? -1) }
        : { codeContent: code, comment, files: picked };
      if (picked.length) setUploadPct(0);
      const res = await submitAssignment(assignmentId, payload, (e) =>
        setUploadPct(e.total ? Math.round((e.loaded / e.total) * 100) : 0),
      );
      setPicked([]);
      if (res.auto) {
        toast({
          title: `Результат: ${res.grade}/${res.maxGrade}`,
          description:
            res.bestGrade > res.grade
              ? `Верно ${res.correct} из ${res.total}. Засчитан лучший результат: ${res.bestGrade}/${res.maxGrade}`
              : `Верно ${res.correct} из ${res.total}`,
        });
      } else {
        toast({
          title: returned ? "Исправленная работа отправлена 🚀" : "Задание отправлено 🚀",
          description: "Преподаватель проверит работу.",
        });
      }
      await load();
      onDone?.();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setSubmitting(false);
      setUploadPct(null);
    }
  };

  const addPicked = (list: FileList | null) => {
    const add = Array.from(list ?? []);
    if (!add.length) return;
    setPicked((cur) => {
      const next = [...cur, ...add.filter((f) => !cur.some((c) => c.name === f.name && c.size === f.size))];
      if (next.length > MAX_FILES) toast({ title: `Можно прикрепить не больше ${MAX_FILES} файлов` });
      return next.slice(0, MAX_FILES);
    });
  };

  const allAnswered = !isAuto || questions.every((_, i) => answers[i] !== undefined);

  return (
    <div className="space-y-4">
      <AssignmentMaterials files={materials} />
    <Card variant="glass">
      <CardContent className="p-5 space-y-4">
        <div className="flex items-center gap-2">
          {isAuto ? <ClipboardList className="w-5 h-5 text-secondary" /> : <Code className="w-5 h-5 text-secondary" />}
          <h3 className="font-display font-bold text-foreground">{assignment.title}</h3>
        </div>
        {returned && (
          <div className="flex gap-3 rounded-xl border border-amber-400/40 bg-amber-400/10 p-4">
            <RotateCcw className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-foreground">Преподаватель просит доработать</p>
              {submission.returnNote && (
                <p className="text-base text-foreground/90 mt-1 whitespace-pre-wrap">{submission.returnNote}</p>
              )}
              <div className="mt-2">
                <ReviewFileList files={submission.reviewFiles ?? []} />
              </div>
              <p className="text-sm text-muted-foreground mt-1">Исправь решение ниже и отправь заново.</p>
            </div>
          </div>
        )}
        {assignment.description && <p className="whitespace-pre-line break-words text-sm text-muted-foreground">{assignment.description}</p>}


        {isAuto ? (
          <div className="space-y-5">
            {questions.map((q, qi) => (
              <div key={qi} className="space-y-2">
                <p className="font-semibold text-foreground">
                  {qi + 1}. {q.text}
                </p>
                <div className="space-y-2">
                  {q.options.map((opt, oi) => {
                    const selected = answers[qi] === oi;
                    return (
                      <button
                        key={oi}
                        onClick={() => setAnswers({ ...answers, [qi]: oi })}
                        className={`w-full text-left px-4 py-2.5 rounded-xl border transition-all ${
                          selected
                            ? "border-primary bg-primary/15 text-foreground"
                            : "border-border/60 bg-card/40 text-muted-foreground hover:border-primary/40"
                        }`}
                      >
                        <span className="font-bold text-xs mr-2 text-primary">{String.fromCharCode(65 + oi)}</span>
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            <Textarea
              rows={8}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Вставьте код решения…"
              className="font-mono text-sm"
            />
            <Textarea
              rows={2}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Комментарий (необязательно)"
            />
            <input
              ref={fileRef}
              type="file"
              multiple
              hidden
              accept={MATERIAL_ACCEPT}
              onChange={(e) => {
                addPicked(e.target.files);
                e.target.value = "";
              }}
            />
            {returned && prevFiles.length > 0 && picked.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Файлы из прошлой сдачи ({prevFiles.map((f) => f.fileName).join(", ")}) останутся. Прикрепите новые — они
                заменят прошлые.
              </p>
            )}
            {picked.length > 0 && (
              <ul className="space-y-2">
                {picked.map((f, i) => {
                  const k = fileKind(f.name);
                  return (
                    <li
                      key={`${f.name}:${f.size}:${i}`}
                      className="flex items-center gap-3 rounded-xl border border-primary/40 bg-primary/[0.06] px-3 py-2.5"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                        <k.icon className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block break-all font-medium text-foreground">{f.name}</span>
                        <span className="block text-sm text-muted-foreground">
                          {k.label} · {formatSize(f.size)}
                        </span>
                      </span>
                      <button
                        type="button"
                        disabled={submitting}
                        className="shrink-0 p-1 text-muted-foreground hover:text-destructive disabled:opacity-40"
                        aria-label={`Убрать ${f.name}`}
                        onClick={() => setPicked((list) => list.filter((_, j) => j !== i))}
                      >
                        <X className="h-5 w-5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {picked.length < MAX_FILES && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  if (!submitting) addPicked(e.dataTransfer.files);
                }}
                className={`flex w-full items-center gap-3 rounded-xl border-2 border-dashed px-4 py-3 text-left transition-colors disabled:opacity-50 ${
                  dragOver ? "border-primary bg-primary/10" : "border-border/60 hover:border-primary/60"
                }`}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                  <Paperclip className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <span className="block font-medium text-foreground">
                    {picked.length ? "Добавить ещё файлы" : "Прикрепить файлы"}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    Необязательно · до {MAX_FILES} файлов: архивы, .unitypackage, картинки, PDF, код. Можно перетащить сюда
                  </span>
                </span>
              </button>
            )}
            {uploadPct !== null && (
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">Отправляем файлы — {uploadPct}%</p>
                <Progress value={uploadPct} className="h-2" />
              </div>
            )}
          </div>
        )}

        <motion.div whileTap={{ scale: 0.98 }}>
          <Button variant="cosmic" className="w-full" onClick={submit} disabled={submitting || !allAnswered}>
            <Send className="w-4 h-4 mr-2" />
            {submitting ? "Отправляем…" : "Сдать задание"}
          </Button>
        </motion.div>
      </CardContent>
    </Card>
    </div>
  );
};

export default HomeworkPanel;
