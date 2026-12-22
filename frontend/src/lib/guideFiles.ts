import type { GuideFile } from "@/api/courses";

/**
 * A guide refers to its pictures and files by name: ![схема](schema.png). A folder in the
 * link is ignored, so a .md written next to an images/ folder works as it is.
 */
export const isExternal = (url: string) => /^[a-z][a-z0-9+.-]*:|^\/\//i.test(url);

export const nameFromUrl = (url: string) => {
  const last = url.split(/[/\\]/).pop() ?? "";
  try {
    return decodeURIComponent(last).normalize("NFC");
  } catch {
    return last.normalize("NFC");
  }
};

export const findGuideFile = (files: GuideFile[], url: string | undefined) => {
  if (!url || isExternal(url)) return undefined;
  const name = nameFromUrl(url).toLowerCase();
  return files.find((f) => f.name.toLowerCase() === name);
};

/** Names of the guide's own pictures the text shows (code samples are skipped). */
export const imageNames = (text: string): string[] => {
  const prose = text.replace(/^(```|~~~)[\s\S]*?^\1/gm, "").replace(/`[^`\n]*`/g, "");
  const names = [...prose.matchAll(/!\[[^\]]*\]\(\s*(?:<([^>\n]+)>|((?:[^()\s]|\([^()\s]*\))+))/g)]
    .map((m) => m[1] ?? m[2])
    .filter((url) => !isExternal(url))
    .map(nameFromUrl);
  return [...new Set(names)];
};

/** Splits the files into those shown inside the text and the rest, and lists pictures not uploaded yet. */
export const splitGuideFiles = (text: string, files: GuideFile[]) => {
  const names = imageNames(text);
  const used = new Set(names.map((n) => n.toLowerCase()));
  const have = new Set(files.map((f) => f.name.toLowerCase()));
  return {
    inText: files.filter((f) => f.isImage && used.has(f.name.toLowerCase())),
    attached: files.filter((f) => !(f.isImage && used.has(f.name.toLowerCase()))),
    missing: names.filter((n) => !have.has(n.toLowerCase())),
  };
};

const target = (url: string) => (/[\s()]/.test(url) ? `<${url}>` : url);
const label = (s: string) => s.replace(/[[\]\n]/g, " ").trim();

export const imageMarkdown = (name: string) => `![${label(name.replace(/\.[^.]+$/, ""))}](${target(name)})`;
export const linkMarkdown = (text: string, url: string) => `[${label(text) || label(url)}](${target(url)})`;
