import { useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  createAssignment,
  updateAssignment,
  deleteAssignment,
  addAssignmentFile,
  removeAssignmentFile,
  type AssignmentFile,
} from "@/api/courses";
import { Progress } from "@/components/ui/progress";
import { MATERIAL_ACCEPT, fileKind, formatSize } from "@/components/dashboard/AssignmentMaterials";
import { getApiErrorMessage } from "@/api";
import { ClipboardList, Plus, Trash2, Save, Check, Upload, X } from "lucide-react";

interface Question {
  text: string;
  options: string[];
  correct: number;
}

interface Props {
  courseId: string;
  lessonId: string;
  existing: any | null;
  onSaved: () => void;
  /** Custom opener (the course builder uses a full button); default is a small text link. */
  trigger?: React.ReactNode;
}

const HomeworkEditorDialog = ({ lessonId, existing, onSaved, trigger }: Props) => {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState<string>(existing?.title ?? "Домашнее задание");
  const [description, setDescription] = useState<string>(existing?.description ?? "");
  const [checkType, setCheckType] = useState<string>(existing?.checkType ?? "TEACHER");
  const [maxGrade, setMaxGrade] = useState<number>(existing?.maxGrade ?? 100);
  const [questions, setQuestions] = useState<Question[]>(existing?.spec?.questions ?? []);
  // Materials: uploaded right away for a saved assignment; for a new one they wait for "Сохранить".
  const [files, setFiles] = useState<AssignmentFile[]>(existing?.files ?? []);
  const [queued, setQueued] = useState<File[]>([]);
  const [uploading, setUploading] = useState<{ name: string; pct: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const pickRef = useRef<HTMLInputElement>(null);
  const filesChanged = useRef(false);

  const uploadAll = async (id: string, list: File[]) => {
    for (const f of list) {
      setUploading({ name: f.name, pct: 0 });
      try {
        const row = await addAssignmentFile(id, f, (e) =>
          setUploading({ name: f.name, pct: e.total ? Math.round((e.loaded / e.total) * 100) : 0 }),
        );
        setFiles((prev) => [...prev, row]);
        filesChanged.current = true;
      } catch (e) {
        toast({ title: `«${f.name}» не загрузился`, description: getApiErrorMessage(e), variant: "destructive" });
      }
    }
    setUploading(null);
  };

  const addFiles = (list: FileList | File[] | null) => {
    const picked = Array.from(list ?? []);
    if (!picked.length) return;
    if (existing?.id) uploadAll(existing.id, picked);
    else setQueued((q) => [...q, ...picked]);
  };

  const removeFile = async (f: AssignmentFile) => {
    if (!window.confirm(`Убрать файл «${f.name}» из задания?`)) return;
    try {
      await removeAssignmentFile(f.id);
      setFiles((prev) => prev.filter((x) => x.id !== f.id));
      filesChanged.current = true;
    } catch (e) {
      toast({ title: "Не удалось удалить", description: getApiErrorMessage(e), variant: "destructive" });
    }
  };

  const addQuestion = () => setQuestions([...questions, { text: "", options: ["", ""], correct: 0 }]);
  const removeQuestion = (qi: number) => setQuestions(questions.filter((_, i) => i !== qi));
  const setQ = (qi: number, patch: Partial<Question>) =>
    setQuestions(questions.map((q, i) => (i === qi ? { ...q, ...patch } : q)));
  const setOption = (qi: number, oi: number, val: string) =>
    setQ(qi, { options: questions[qi].options.map((o, i) => (i === oi ? val : o)) });
  const addOption = (qi: number) => setQ(qi, { options: [...questions[qi].options, ""] });
  const removeOption = (qi: number, oi: number) => {
    const opts = questions[qi].options.filter((_, i) => i !== oi);
    const correct = Math.min(questions[qi].correct, opts.length - 1);
    setQ(qi, { options: opts, correct: Math.max(0, correct) });
  };

  const save = async () => {
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        lessonId,
        title: title || "Домашнее задание",
        description,
        maxGrade: Number(maxGrade) || 100,
        checkType,
        spec: checkType === "AUTO" ? { questions } : {},
      };
      let id = existing?.id as string | undefined;
      if (id) await updateAssignment(id, payload);
      else id = (await createAssignment(payload))?.id;
      if (queued.length && id) {
        await uploadAll(id, queued);
        setQueued([]);
      }
      toast({ title: "Задание сохранено" });
      setOpen(false);
      onSaved();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!existing?.id || !window.confirm("Удалить задание?")) return;
    try {
      await deleteAssignment(existing.id);
      toast({ title: "Задание удалено" });
      setOpen(false);
      onSaved();
    } catch (e) {
      toast({ title: "Ошибка", description: getApiErrorMessage(e), variant: "destructive" });
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o && uploading) return; // don't close in the middle of an upload
        setOpen(o);
        // Files are saved as soon as they upload: refresh the builder even without "Сохранить".
        if (!o && filesChanged.current) {
          filesChanged.current = false;
          onSaved();
        }
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <button className="inline-flex items-center text-xs px-2 text-primary hover:underline">
            <ClipboardList className="w-3.5 h-3.5 mr-1" />
            {existing ? "ДЗ ✓" : "ДЗ"}
          </button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Домашнее задание</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Название</label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Описание / условие</label>
            <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Тип проверки</label>
              <Select value={checkType} onValueChange={setCheckType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TEACHER">Проверяет учитель</SelectItem>
                  <SelectItem value="AUTO">Автопроверка (тест)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Макс. балл</label>
              <Input type="number" value={maxGrade} onChange={(e) => setMaxGrade(Number(e.target.value))} />
            </div>
          </div>

          <div className="space-y-2">
            <div>
              <p className="text-sm font-medium">Материалы к заданию</p>
              <p className="text-sm text-muted-foreground">
                Ученик увидит их первыми на вкладке «Задание». Можно несколько: PDF, DOCX, картинки, архивы ZIP/RAR/7Z,
                .unitypackage, файлы с кодом.
              </p>
            </div>
            {(files.length > 0 || queued.length > 0) && (
              <ul className="space-y-1.5">
                {files.map((f) => {
                  const k = fileKind(f.name);
                  return (
                    <li key={f.id} className="flex items-center gap-3 rounded-lg border border-border/50 bg-card/40 px-3 py-2">
                      <k.icon className="h-4 w-4 shrink-0 text-primary" />
                      <span className="min-w-0 flex-1 truncate text-sm text-foreground">{f.name}</span>
                      {f.size > 0 && <span className="shrink-0 text-sm text-muted-foreground">{formatSize(f.size)}</span>}
                      <button type="button" className="shrink-0 p-1 text-muted-foreground hover:text-destructive" aria-label={`Убрать ${f.name}`} onClick={() => removeFile(f)}>
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  );
                })}
                {queued.map((f, i) => {
                  const k = fileKind(f.name);
                  return (
                    <li key={`q${i}`} className="flex items-center gap-3 rounded-lg border border-dashed border-border/60 px-3 py-2">
                      <k.icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate text-sm text-foreground">{f.name}</span>
                      <span className="shrink-0 text-sm text-muted-foreground">загрузится при сохранении</span>
                      <button type="button" className="shrink-0 p-1 text-muted-foreground hover:text-destructive" aria-label={`Убрать ${f.name}`} onClick={() => setQueued((q) => q.filter((_, j) => j !== i))}>
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {uploading && (
              <div className="space-y-1 rounded-lg border border-primary/40 px-3 py-2">
                <p className="truncate text-sm text-foreground">Загружается «{uploading.name}» — {uploading.pct}%</p>
                <Progress value={uploading.pct} className="h-2" />
              </div>
            )}
            <input
              ref={pickRef}
              type="file"
              multiple
              hidden
              accept={MATERIAL_ACCEPT}
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              disabled={!!uploading}
              onClick={() => pickRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                if (!uploading) addFiles(e.dataTransfer.files);
              }}
              className={`flex w-full flex-col items-center gap-1 rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors disabled:opacity-50 ${
                dragOver ? "border-primary bg-primary/10" : "border-border/60 hover:border-primary/60"
              }`}
            >
              <Upload className="h-5 w-5 text-primary" />
              <span className="font-medium text-foreground">Добавить файлы</span>
              <span className="text-sm text-muted-foreground">или перетащите их сюда · до 500 МБ каждый</span>
            </button>
          </div>

          {checkType === "AUTO" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Вопросы теста</span>
                <Button variant="outline" size="sm" onClick={addQuestion}>
                  <Plus className="w-4 h-4 mr-1" /> Вопрос
                </Button>
              </div>
              {questions.length === 0 && (
                <p className="text-xs text-muted-foreground">Добавьте хотя бы один вопрос.</p>
              )}
              {questions.map((q, qi) => (
                <div key={qi} className="rounded-xl border border-border/60 p-3 space-y-2">
                  <div className="flex gap-2">
                    <Input
                      placeholder={`Вопрос ${qi + 1}`}
                      value={q.text}
                      onChange={(e) => setQ(qi, { text: e.target.value })}
                    />
                    <Button variant="ghost" size="icon" className="text-destructive shrink-0" onClick={() => removeQuestion(qi)}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">Отметьте правильный вариант ✓</p>
                  {q.options.map((opt, oi) => (
                    <div key={oi} className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setQ(qi, { correct: oi })}
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border ${
                          q.correct === oi
                            ? "bg-green-500/20 border-green-500 text-green-400"
                            : "border-border/60 text-muted-foreground"
                        }`}
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <Input
                        className="h-9"
                        placeholder={`Вариант ${String.fromCharCode(65 + oi)}`}
                        value={opt}
                        onChange={(e) => setOption(qi, oi, e.target.value)}
                      />
                      {q.options.length > 2 && (
                        <Button variant="ghost" size="icon" className="shrink-0" onClick={() => removeOption(qi, oi)}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  ))}
                  <Button variant="ghost" size="sm" onClick={() => addOption(qi)}>
                    <Plus className="w-3.5 h-3.5 mr-1" /> Вариант
                  </Button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <Button variant="cosmic" onClick={save} disabled={saving || !!uploading}>
              <Save className="w-4 h-4 mr-2" />
              {saving ? "Сохраняем…" : "Сохранить"}
            </Button>
            {existing && (
              <Button variant="ghost" className="text-destructive" onClick={remove}>
                <Trash2 className="w-4 h-4 mr-2" /> Удалить
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default HomeworkEditorDialog;
