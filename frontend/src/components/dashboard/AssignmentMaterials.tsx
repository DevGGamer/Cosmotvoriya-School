import { Download, FileArchive, FileCode2, FileImage, FileText, Box, File as FileIcon } from "lucide-react";
import type { AssignmentFile } from "@/api/courses";

/** Accept list for the material picker — the server checks the real type by its bytes. */
export const MATERIAL_ACCEPT =
  ".pdf,.docx,.zip,.rar,.7z,.gz,.tgz,.unitypackage,image/*,.txt,.md,.py,.cs,.js,.ts,.html,.css,.json,.lua,.java,.cpp,.c,.h";

export const formatSize = (bytes: number) => {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} КБ`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0).replace(".", ",")} МБ`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1).replace(".", ",")} ГБ`;
};

const ext = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? "";

/** Icon and a short word for the kind of file, by its extension. */
export const fileKind = (name: string): { icon: typeof FileIcon; label: string } => {
  const e = ext(name);
  if (e === "unitypackage") return { icon: Box, label: "Пакет Unity" };
  if (["zip", "rar", "7z", "gz", "tgz"].includes(e)) return { icon: FileArchive, label: "Архив" };
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(e)) return { icon: FileImage, label: "Картинка" };
  if (["pdf", "docx", "txt", "md"].includes(e)) return { icon: FileText, label: "Документ" };
  if (["py", "cs", "js", "ts", "html", "css", "json", "lua", "java", "cpp", "c", "h"].includes(e))
    return { icon: FileCode2, label: "Код" };
  return { icon: FileIcon, label: "Файл" };
};

/**
 * Materials of an assignment for the student: shown first on the «Задание» step, before
 * the task text, so the files needed to do the work are found right away.
 * The teacher gets the files of a lesson guide in the same form (`title`).
 */
const AssignmentMaterials = ({ files, title = "Материалы к заданию" }: { files: AssignmentFile[]; title?: string }) => {
  if (!files.length) return null;
  return (
    <section className="glass-card rounded-2xl border border-primary/30 p-4 sm:p-5">
      <h3 className="mb-3 font-display font-bold text-foreground">
        {title} <span className="font-normal text-muted-foreground">· {files.length}</span>
      </h3>
      <ul className="space-y-2">
        {files.map((f) => {
          const kind = fileKind(f.name);
          const size = formatSize(f.size);
          return (
            <li key={f.id}>
              <a
                href={f.url ?? undefined}
                target="_blank"
                rel="noreferrer"
                download
                className="group flex items-center gap-3 rounded-xl border border-border/60 bg-card/60 px-3 py-2.5 transition-colors hover:border-primary/60"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                  <kind.icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block break-all font-medium text-foreground">{f.name}</span>
                  <span className="block text-sm text-muted-foreground">
                    {kind.label}
                    {size && ` · ${size}`}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground group-hover:text-primary">
                  <span className="hidden sm:inline">Скачать</span>
                  <Download className="h-5 w-5" aria-hidden />
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default AssignmentMaterials;
