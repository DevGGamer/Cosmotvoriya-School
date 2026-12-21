import { FileText } from "lucide-react";
import type { ReviewFile } from "@/api/courses";

/** Files the teacher attached to a check: images as thumbnails, everything else as a named chip. */
const ReviewFileList = ({ files, title }: { files: ReviewFile[]; title?: string }) => {
  if (files.length === 0) return null;
  return (
    <div>
      {title && <p className="text-sm text-muted-foreground mb-2">{title}</p>}
      <ul className="flex flex-wrap gap-2">
        {files.map((f) => (
          <li key={f.id}>
            <a
              href={f.url ?? undefined}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 rounded-xl border border-border/60 bg-card/60 p-1.5 pr-3 max-w-[260px] hover:border-primary/50 transition-colors"
            >
              {f.mime.startsWith("image/") && f.url ? (
                <img src={f.url} alt="" className="w-14 h-14 rounded-lg object-cover shrink-0" />
              ) : (
                <span className="w-14 h-14 rounded-lg bg-muted/40 flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5 text-muted-foreground" />
                </span>
              )}
              <span className="text-sm text-primary truncate">{f.fileName}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default ReviewFileList;
