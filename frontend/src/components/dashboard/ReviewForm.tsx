import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/api";
import { addReviewFile, gradeSubmission, returnSubmission } from "@/api/courses";
import { FileText, ImagePlus, Loader2, Paperclip, RotateCcw, Send, X } from "lucide-react";

/** Quick scores as a share of the assignment's max grade, with a word for what they mean. */
const QUICK = [
  { pct: 100, label: "Отлично" },
  { pct: 80, label: "Хорошо" },
  { pct: 60, label: "Есть ошибки" },
];

const MAX_MB = 20;
const MAX_FILES = 10;
const ACCEPT = "image/png,image/jpeg,image/webp,image/gif,application/pdf,.docx,.zip";

type Pending = { key: string; file: File; preview: string | null };

const stamp = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}-${String(d.getMinutes()).padStart(2, "0")}-${String(d.getSeconds()).padStart(2, "0")}`;
};

/**
 * The teacher's check of one submission: score, a roomy comment, and files —
 * attach, drop onto the form, or paste a screenshot straight into the comment (Ctrl+V).
 * Files go up first, then the grade or the return, so the student gets everything at once.
 */
const ReviewForm = ({
  sub,
  onDone,
}: {
  sub: { id: string; assignment: { maxGrade: number; checkType: string } };
  onDone: () => void;
}) => {
  const { toast } = useToast();
  const [grade, setGrade] = useState("");
  const [comment, setComment] = useState("");
  const [files, setFiles] = useState<Pending[]>([]);
  const [busy, setBusy] = useState<null | "grade" | "return">(null);
  const [dragging, setDragging] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const max = sub.assignment.maxGrade;

  // Free the image previews when the form goes away.
  const filesRef = useRef(files);
  filesRef.current = files;
  useEffect(() => () => filesRef.current.forEach((f) => f.preview && URL.revokeObjectURL(f.preview)), []);

  const add = (list: File[]) => {
    const ok: Pending[] = [];
    for (const f of list) {
      if (f.size > MAX_MB * 1024 * 1024) {
        toast({ title: `«${f.name}» больше ${MAX_MB} МБ`, variant: "destructive" });
        continue;
      }
      ok.push({
        key: `${f.name}-${f.size}-${Math.random()}`,
        file: f,
        preview: f.type.startsWith("image/") ? URL.createObjectURL(f) : null,
      });
    }
    setFiles((prev) => {
      const next = [...prev, ...ok];
      if (next.length > MAX_FILES) toast({ title: `Не больше ${MAX_FILES} файлов`, variant: "destructive" });
      return next.slice(0, MAX_FILES);
    });
  };

  const remove = (key: string) =>
    setFiles((prev) => {
      const f = prev.find((x) => x.key === key);
      if (f?.preview) URL.revokeObjectURL(f.preview);
      return prev.filter((x) => x.key !== key);
    });

  const onPaste = (e: React.ClipboardEvent) => {
    const images = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) return; // plain text pastes as usual
    e.preventDefault();
    add(
      images.map(
        (f) => new File([f], `Скриншот ${stamp()}.${f.type.split("/")[1] || "png"}`, { type: f.type }),
      ),
    );
  };

  /** Upload what's still pending; each uploaded file leaves the list, so a retry never doubles it. */
  const uploadAll = async () => {
    for (const p of [...files]) {
      await addReviewFile(sub.id, p.file);
      remove(p.key);
    }
  };

  const submit = async (kind: "grade" | "return") => {
    const text = comment.trim();
    if (kind === "grade") {
      const g = Number(grade);
      if (grade === "" || Number.isNaN(g) || g < 0 || g > max) {
        toast({ title: `Поставьте балл от 0 до ${max}`, variant: "destructive" });
        return;
      }
    } else if (text.length < 3) {
      toast({ title: "Напишите в комментарии, что доработать", variant: "destructive" });
      return;
    }
    setBusy(kind);
    try {
      await uploadAll();
      if (kind === "grade") {
        await gradeSubmission(sub.id, {
          grade: Number(grade),
          comments: text ? [{ type: "positive", text }] : [],
        });
        toast({ title: "Оценка выставлена", description: "Ученик и родители получили уведомление." });
      } else {
        await returnSubmission(sub.id, text);
        toast({ title: "Работа возвращена на доработку", description: "Ученик получил уведомление." });
      }
      onDone();
    } catch (e) {
      toast({ title: "Не получилось", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className={`rounded-2xl border p-4 space-y-4 transition-colors ${
        dragging ? "border-primary bg-primary/10" : "border-border/50 bg-background/30"
      }`}
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types).includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        add(Array.from(e.dataTransfer.files));
      }}
    >
      <div>
        <p className="font-medium text-foreground mb-2">Оценка</p>
        <div className="flex flex-wrap items-center gap-2">
          {QUICK.map((q) => {
            const v = String(Math.round((max * q.pct) / 100));
            return (
              <Button
                key={q.pct}
                type="button"
                size="sm"
                variant={grade === v ? "cosmic" : "glass"}
                onClick={() => setGrade(v)}
              >
                {q.label} · {v}
              </Button>
            );
          })}
          <div className="flex items-center gap-2">
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={max}
              aria-label="Балл"
              placeholder="Свой"
              className="w-24 h-9"
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
            />
            <span className="text-muted-foreground">из {max}</span>
          </div>
        </div>
      </div>

      <div>
        <label htmlFor={`review-${sub.id}`} className="font-medium text-foreground block mb-2">
          Комментарий ученику
        </label>
        <Textarea
          id={`review-${sub.id}`}
          rows={5}
          maxLength={2000}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          onPaste={onPaste}
          placeholder="Что получилось хорошо, что исправить и как. Скриншот можно вставить прямо сюда — Ctrl+V."
          className="min-h-[130px] resize-y text-base leading-relaxed"
        />
        <p className="text-sm text-muted-foreground mt-1">
          Для «На доработку» комментарий обязателен — ученик увидит его как задание.
        </p>
      </div>

      <div className="space-y-2">
        {files.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {files.map((f) => (
              <li
                key={f.key}
                className="relative flex items-center gap-2 rounded-xl border border-border/60 bg-card/60 p-1.5 pr-8 max-w-[260px]"
              >
                {f.preview ? (
                  <img src={f.preview} alt="" className="w-12 h-12 rounded-lg object-cover shrink-0" />
                ) : (
                  <span className="w-12 h-12 rounded-lg bg-muted/40 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5 text-muted-foreground" />
                  </span>
                )}
                <span className="text-sm text-foreground truncate">{f.file.name}</span>
                <button
                  type="button"
                  onClick={() => remove(f.key)}
                  aria-label={`Убрать ${f.file.name}`}
                  className="absolute top-1 right-1 w-6 h-6 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/50"
                >
                  <X className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button type="button" variant="ghost" size="sm" onClick={() => pick.current?.click()}>
            <Paperclip className="w-4 h-4 mr-1.5" /> Прикрепить файл
          </Button>
          <span className="text-sm text-muted-foreground flex items-center gap-1.5">
            <ImagePlus className="w-4 h-4" /> или перетащите сюда · картинки, PDF, DOCX, ZIP до {MAX_MB} МБ
          </span>
          <input
            ref={pick}
            type="file"
            multiple
            accept={ACCEPT}
            hidden
            onChange={(e) => {
              add(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </div>
      </div>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1 border-t border-border/40">
        {sub.assignment.checkType !== "AUTO" && (
          <Button variant="glass" onClick={() => submit("return")} disabled={busy !== null}>
            {busy === "return" ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <RotateCcw className="w-4 h-4 mr-1.5" />}
            На доработку
          </Button>
        )}
        <Button variant="cosmic" onClick={() => submit("grade")} disabled={busy !== null}>
          {busy === "grade" ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Send className="w-4 h-4 mr-1.5" />}
          Оценить и отправить
        </Button>
      </div>
    </div>
  );
};

export default ReviewForm;
