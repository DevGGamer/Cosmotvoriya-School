import { useMemo } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { GuideFile } from "@/api/courses";
import { findGuideFile, isExternal, nameFromUrl } from "@/lib/guideFiles";

/**
 * A lesson guide as the teacher reads it. Raw HTML in the text is not rendered and unsafe
 * link schemes are dropped (react-markdown defaults), so pasted text can't run anything.
 */
const base: Components = {
  h1: ({ children }) => <h2 className="mt-8 font-heading text-xl font-bold text-foreground first:mt-0 sm:text-2xl">{children}</h2>,
  h2: ({ children }) => (
    <h3 className="mt-8 border-b border-border/50 pb-2 font-heading text-lg font-bold text-foreground first:mt-0 sm:text-xl">{children}</h3>
  ),
  h3: ({ children }) => <h4 className="mt-6 text-lg font-bold text-foreground first:mt-0">{children}</h4>,
  h4: ({ children }) => <h5 className="mt-5 font-bold text-foreground first:mt-0">{children}</h5>,
  p: ({ children }) => <p className="leading-relaxed">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
  ul: ({ children }) => <ul className="list-disc space-y-1.5 pl-6">{children}</ul>,
  ol: ({ children, start }) => (
    <ol start={start} className="list-decimal space-y-1.5 pl-6">
      {children}
    </ol>
  ),
  blockquote: ({ children }) => <blockquote className="space-y-3 border-l-2 border-primary/60 pl-4 text-foreground">{children}</blockquote>,
  hr: () => <hr className="border-border/50" />,
  table: ({ children }) => (
    <div className="overflow-x-auto rounded-xl border border-border/60">
      <table className="w-full min-w-[36rem] text-left text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border-b border-border/60 bg-white/5 px-3 py-2 font-semibold text-foreground">{children}</th>,
  td: ({ children }) => <td className="border-b border-border/30 px-3 py-2 align-top">{children}</td>,
  // Code keeps its lines and scrolls; plain text blocks (a homework text) wrap.
  pre: ({ children }) => (
    <pre className="overflow-x-auto rounded-xl bg-black/40 p-4 text-sm leading-relaxed text-foreground [&>code.language-text]:whitespace-pre-wrap [&>code]:bg-transparent [&>code]:p-0">
      {children}
    </pre>
  ),
  code: ({ className, children }) => (
    <code className={`rounded bg-white/10 px-1.5 py-0.5 font-mono text-[0.9em] text-foreground ${className ?? ""}`}>{children}</code>
  ),
};

const LINK = "text-primary underline underline-offset-2";

/** Links and pictures: a relative address means a file of this lesson, found by its name. */
const withFiles = (files: GuideFile[]): Components => ({
  ...base,
  a: ({ href, children }) => {
    const file = findGuideFile(files, href);
    const url = file ? file.url : href && isExternal(href) ? href : null;
    if (!url) return <>{children}</>;
    return (
      <a href={url} target="_blank" rel="noreferrer" className={LINK}>
        {children}
      </a>
    );
  },
  img: ({ src, alt }) => {
    const address = typeof src === "string" ? src : "";
    const file = findGuideFile(files, address);
    if (file?.viewUrl) {
      return (
        <a href={file.viewUrl} target="_blank" rel="noreferrer" className="block w-fit max-w-full">
          <img src={file.viewUrl} alt={alt ?? ""} loading="lazy" className="h-auto max-h-[80vh] max-w-full rounded-xl border border-border/60" />
        </a>
      );
    }
    // Pictures of other sites are blocked by the page's security policy: give a link instead.
    const url = file ? file.url : isExternal(address) ? address : null;
    if (url) {
      return (
        <a href={url} target="_blank" rel="noreferrer" className={LINK}>
          {alt || nameFromUrl(address) || "Картинка"}
        </a>
      );
    }
    return (
      <span className="inline-block rounded-lg border border-dashed border-border px-3 py-1.5 text-sm text-muted-foreground">
        Нет картинки {nameFromUrl(address) || alt}
      </span>
    );
  },
});

const GuideMarkdownView = ({ content, files }: { content: string; files: GuideFile[] }) => {
  const components = useMemo(() => withFiles(files), [files]);
  return (
    <div className="space-y-4 break-words text-base text-foreground/85">
      <Markdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </Markdown>
    </div>
  );
};

export default GuideMarkdownView;
