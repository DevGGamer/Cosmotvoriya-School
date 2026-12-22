import { lazy, Suspense } from "react";
import { Loader2 } from "lucide-react";
import type { GuideFile } from "@/api/courses";

// The Markdown parser is loaded only when a guide is actually shown.
const View = lazy(() => import("./GuideMarkdownView"));

const GuideMarkdown = ({ content, files }: { content: string; files: GuideFile[] }) => (
  <Suspense
    fallback={
      <div className="flex justify-center py-10">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    }
  >
    <View content={content} files={files} />
  </Suspense>
);

export default GuideMarkdown;
