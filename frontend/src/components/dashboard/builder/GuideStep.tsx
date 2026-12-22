import { type ClipboardEvent, type DragEvent, useEffect, useRef, useState } from "react";
import { BookOpenText, Eye, ImagePlus, Link2, Loader2, Paperclip, Pencil, Trash2, Upload } from "lucide-react";
import { getApiErrorMessage } from "@/api";
import {
  addGuideFile,
  getLessonGuide,
  LESSON_GUIDE_MAX,
  removeGuideFile,
  saveLessonGuide,
  type GuideFile,
} from "@/api/courses";
import { MATERIAL_ACCEPT, fileKind, formatSize } from "@/components/dashboard/AssignmentMaterials";
import GuideMarkdown from "@/components/dashboard/GuideMarkdown";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { imageMarkdown, linkMarkdown, splitGuideFiles } from "@/lib/guideFiles";
import StepCard from "./StepCard";

const IMAGE_ACCEPT = "image/png,image/jpeg,image/webp,image/gif";
const isPicture = (f: File) => IMAGE_ACCEPT.split(",").includes(f.type);
const isUrl = (s: string) => {
  try {
    return !!new URL(s);
  } catch {
    return false;
  }
};
const isMarkdown = (f: File) => /\.(md|markdown)$/i.test(f.name);

/** Teacher's guide: Markdown text with pictures and links, plus files. The text saves itself. */
const GuideStep = ({ lessonId }: { lessonId: string }) => {
  const { toast } = useToast();
  const [state, setState] = useState<"loading" | "error" | "ready">("loading");
  const [text, setText] = useState("");
  const [saved, setSaved] = useState("");
  const [files, setFiles] = useState<GuideFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<{ name: string; pct: number } | null>(null);
  const [preview, setPreview] = useState(false);
  const [link, setLink] = useState<{ url: string; label: string } | null>(null);
  const mdRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const latest = useRef({ text: "", saved: "" });
  latest.current = { text, saved };

  const load = () => {
    setState("loading");
    getLessonGuide(lessonId)
      .then((g) => {
        setText(g.content);
        setSaved(g.content);
        setFiles(g.files);
        setState("ready");
      })
      // Never show an empty field here: typing into it would overwrite the stored guide.
      .catch(() => setState("error"));
  };
  useEffect(load, [lessonId]);

  const save = async (value: string) => {
    if (value === latest.current.saved) return;
    setBusy(true);
    try {
      await saveLessonGuide(lessonId, value);
      setSaved(value);
    } catch (e) {
      toast({ title: "Методичка не сохранилась", description: getApiErrorMessage(e), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  // Save a moment after typing stops, and whatever is left when another lesson is opened.
  useEffect(() => {
    if (state !== "ready" || text === saved) return;
    const t = window.setTimeout(() => save(text), 1500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  useEffect(
    () => () => {
      if (latest.current.text !== latest.current.saved) void saveLessonGuide(lessonId, latest.current.text).catch(() => {});
    },
    [lessonId],
  );

  /** Puts Markdown where the cursor is (instead of the selection). `block` — on a line of its own. */
  const insert = (md: string, block = false) => {
    const { text: now } = latest.current;
    const from = Math.min(areaRef.current?.selectionStart ?? now.length, now.length);
    const to = Math.min(areaRef.current?.selectionEnd ?? from, now.length);
    const before = now.slice(0, from);
    const after = now.slice(to);
    const lead = !block || !before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
    const tail = !block || after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
    const next = before + lead + md + tail + after;
    if (next.length > LESSON_GUIDE_MAX) {
      toast({ title: "Методичка — до 200 000 символов", variant: "destructive" });
      return;
    }
    latest.current.text = next; // several pictures in a row: the next one goes after this one
    setText(next);
    const caret = (before + lead + md).length;
    // A timer, not an animation frame: frames stop while the tab is in the background.
    window.setTimeout(() => {
      if (!block) areaRef.current?.focus();
      areaRef.current?.setSelectionRange(caret, caret);
    });
  };

  /** Uploads one by one; pictures meant for the text are inserted at the cursor. */
  const upload = async (list: File[], intoText: boolean) => {
    if (uploading) {
      toast({ title: "Дождитесь конца загрузки" });
      return;
    }
    for (const file of list) {
      setUploading({ name: file.name, pct: 0 });
      try {
        const added = await addGuideFile(lessonId, file, (e) =>
          setUploading({ name: file.name, pct: e.total ? Math.round((e.loaded / e.total) * 100) : 0 }),
        );
        setFiles((f) => [...f, added]);
        if (intoText && added.isImage) {
          insert(imageMarkdown(added.name), true);
          await new Promise((r) => window.setTimeout(r, 50)); // let the cursor move past the picture
        }
      } catch (e) {
        toast({ title: `Не загрузился «${file.name}»`, description: getApiErrorMessage(e), variant: "destructive" });
      }
    }
    setUploading(null);
  };

  const loadText = async (file: File) => {
    const value = (await file.text()).replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
    if (value.length > LESSON_GUIDE_MAX) {
      toast({ title: "Файл слишком большой", description: "Методичка — до 200 000 символов.", variant: "destructive" });
      return;
    }
    if (latest.current.text.trim() && !window.confirm("Заменить текущую методичку текстом из файла?")) return;
    setText(value);
    setPreview(true);
  };

  /** Pasted or dropped: pictures go into the text, a .md replaces it, anything else is attached. */
  const take = async (list: File[]) => {
    const md = list.find(isMarkdown);
    if (md) await loadText(md);
    const rest = list.filter((f) => f !== md);
    // Next to a .md the pictures are already mentioned in it.
    const pictures = md || preview ? [] : rest.filter(isPicture);
    const others = rest.filter((f) => !pictures.includes(f));
    if (pictures.length) await upload(pictures, true);
    if (others.length) await upload(others, false);
  };

  const onPaste = (e: ClipboardEvent) => {
    const list = Array.from(e.clipboardData.files);
    // Text copied from Word or Excel also carries a picture of itself: keep the text.
    if (!list.length || e.clipboardData.types.includes("text/plain")) return;
    e.preventDefault();
    void take(list.map((f) => (f.name === "image.png" ? new File([f], "скриншот.png", { type: f.type }) : f)));
  };
  const onDrop = (e: DragEvent) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    void take(Array.from(e.dataTransfer.files));
  };

  const remove = async (f: GuideFile, inText: boolean) => {
    if (!window.confirm(inText ? `«${f.name}» есть в тексте методички. Удалить?` : `Удалить «${f.name}»?`)) return;
    try {
      await removeGuideFile(f.id);
      setFiles((list) => list.filter((x) => x.id !== f.id));
    } catch (e) {
      toast({ title: "Файл не удалился", description: getApiErrorMessage(e), variant: "destructive" });
    }
  };

  const openLink = () => {
    const el = areaRef.current;
    setLink({ url: "", label: el ? text.slice(el.selectionStart, el.selectionEnd) : "" });
  };
  const addLink = () => {
    if (!link) return;
    const raw = link.url.trim();
    const url = /^(https?:\/\/|mailto:)/i.test(raw) ? raw : `https://${raw}`;
    if (!raw || !isUrl(url)) {
      toast({ title: "Проверьте адрес ссылки", variant: "destructive" });
      return;
    }
    setLink(null);
    insert(linkMarkdown(link.label.trim() || raw, url));
  };

  const pick = (ref: typeof mdRef, accept: string, onFiles: (list: File[]) => void) => (
    <input
      ref={ref}
      type="file"
      multiple
      accept={accept}
      hidden
      onChange={(e) => {
        const list = Array.from(e.target.files ?? []);
        e.target.value = "";
        if (list.length) onFiles(list);
      }}
    />
  );

  const has = !!text.trim();
  const { inText, attached, missing } = splitGuideFiles(text, files);
  const fileRow = (f: GuideFile, used: boolean) => {
    const kind = fileKind(f.name);
    return (
      <li key={f.id} className="flex items-center gap-3 rounded-xl border border-border/60 bg-card/60 px-3 py-2">
        {f.isImage && f.viewUrl ? (
          <img src={f.viewUrl} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
        ) : (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <kind.icon className="h-5 w-5" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <a href={f.url ?? undefined} className="block break-all font-medium text-foreground hover:text-primary">
            {f.name}
          </a>
          <span className="block text-sm text-muted-foreground">{[used && "В тексте", formatSize(f.size)].filter(Boolean).join(" · ")}</span>
        </span>
        <Button variant="ghost" size="icon" aria-label={`Удалить ${f.name}`} onClick={() => remove(f, used)}>
          <Trash2 className="h-4 w-4" />
        </Button>
      </li>
    );
  };

  return (
    <StepCard
      icon={BookOpenText}
      title="Методичка преподавателю"
      hint="Ученик её не видит."
      done={has || files.length > 0}
      status={state === "loading" ? "Загружаем…" : state === "error" ? "Не загрузилась" : has || files.length ? "Методичка есть" : "Нет методички"}
    >
      {state === "error" && (
        <Button variant="glass" size="sm" onClick={load}>
          Попробовать ещё раз
        </Button>
      )}
      {state === "ready" && (
        <div className="space-y-4" onDrop={onDrop} onDragOver={(e) => e.preventDefault()}>
          {pick(mdRef, `.md,.markdown,.txt,text/markdown,text/plain,${IMAGE_ACCEPT}`, async (list) => {
            const md = list.find((f) => !isPicture(f));
            if (md) await loadText(md);
            const pictures = list.filter(isPicture);
            if (pictures.length) await upload(pictures, false);
          })}
          {pick(imageRef, IMAGE_ACCEPT, (list) => void upload(list, true))}
          {pick(filesRef, MATERIAL_ACCEPT, (list) => void upload(list, false))}

          <div className="flex flex-wrap items-center gap-2">
            <Button variant={has ? "glass" : "cosmic"} size="sm" onClick={() => mdRef.current?.click()}>
              <Upload className="mr-2 h-4 w-4" /> Загрузить .md
            </Button>
            {!preview && (
              <>
                <Button variant="glass" size="sm" disabled={!!uploading} onClick={() => imageRef.current?.click()}>
                  <ImagePlus className="mr-2 h-4 w-4" /> Картинка
                </Button>
                <Button variant="glass" size="sm" onClick={openLink}>
                  <Link2 className="mr-2 h-4 w-4" /> Ссылка
                </Button>
              </>
            )}
            <Button variant="glass" size="sm" disabled={!!uploading} onClick={() => filesRef.current?.click()}>
              <Paperclip className="mr-2 h-4 w-4" /> Файлы
            </Button>
            {has && (
              <Button variant="ghost" size="sm" onClick={() => setPreview((p) => !p)}>
                {preview ? <Pencil className="mr-2 h-4 w-4" /> : <Eye className="mr-2 h-4 w-4" />}
                {preview ? "Редактировать" : "Как увидит преподаватель"}
              </Button>
            )}
            <span className="text-sm text-muted-foreground sm:ml-auto" aria-live="polite">
              {busy ? "Сохраняем…" : text !== saved ? "Не сохранено" : has ? "Сохранено" : ""}
            </span>
          </div>

          {uploading && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
              <span className="min-w-0 break-all">
                {uploading.name} · {uploading.pct}%
              </span>
            </p>
          )}
          {missing.length > 0 && !uploading && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-sm text-amber-200">
              <span className="min-w-0 flex-[1_1_16rem] break-words">Не загружены картинки: {missing.join(", ")}</span>
              <Button variant="glass" size="sm" onClick={() => filesRef.current?.click()}>
                Загрузить
              </Button>
            </div>
          )}

          {attached.length > 0 && (
            <ul className="space-y-2" aria-label="Файлы к уроку">
              {attached.map((f) => fileRow(f, false))}
            </ul>
          )}

          {preview && has ? (
            <div className="max-h-[70vh] overflow-y-auto rounded-xl border border-border/60 bg-background/40 p-4 sm:p-5">
              <GuideMarkdown content={text} files={files} />
            </div>
          ) : (
            <Textarea
              ref={areaRef}
              rows={12}
              maxLength={LESSON_GUIDE_MAX}
              value={text}
              aria-label="Текст методички"
              placeholder="Вставьте методичку в формате Markdown или загрузите файл .md"
              className="font-mono text-sm leading-relaxed"
              onChange={(e) => setText(e.target.value)}
              onPaste={onPaste}
              onBlur={() => save(text)}
            />
          )}

          {inText.length > 0 && (
            <ul className="space-y-2" aria-label="Картинки в тексте">
              {inText.map((f) => fileRow(f, true))}
            </ul>
          )}

          <Dialog open={!!link} onOpenChange={(open) => !open && setLink(null)}>
            <DialogContent className="max-w-md" onCloseAutoFocus={(e) => e.preventDefault()}>
              <DialogHeader>
                <DialogTitle>Ссылка</DialogTitle>
              </DialogHeader>
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  addLink();
                }}
              >
                <div className="space-y-1.5">
                  <Label htmlFor="guide-link-url">Адрес</Label>
                  <Input
                    id="guide-link-url"
                    autoFocus
                    inputMode="url"
                    placeholder="https://"
                    value={link?.url ?? ""}
                    onChange={(e) => setLink((l) => l && { ...l, url: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="guide-link-label">Текст</Label>
                  <Input
                    id="guide-link-label"
                    value={link?.label ?? ""}
                    onChange={(e) => setLink((l) => l && { ...l, label: e.target.value })}
                  />
                </div>
                <Button type="submit" variant="cosmic" className="w-full">
                  Вставить
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      )}
    </StepCard>
  );
};

export default GuideStep;
