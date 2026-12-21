import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * A link typed by a user (project link, lesson room): only http(s) goes into href.
 * The server already refuses anything else; this is the second line against `javascript:` links.
 */
export const safeHref = (url: string | null | undefined): string | undefined =>
  url && /^https?:\/\//i.test(url.trim()) ? url.trim() : undefined;
