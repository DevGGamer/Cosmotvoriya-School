/** Course statuses (server enum) → Russian labels and badge colours. Single source for all screens. */
export const COURSE_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Черновик",
  REVIEW: "На проверке",
  PUBLISHED: "Опубликован",
  ARCHIVED: "Архив",
};

export const COURSE_STATUS_CLASS: Record<string, string> = {
  DRAFT: "bg-yellow-500/20 text-yellow-300 border-yellow-500/40",
  REVIEW: "bg-sky-500/20 text-sky-300 border-sky-500/40",
  PUBLISHED: "bg-green-500/20 text-green-300 border-green-500/40",
  ARCHIVED: "bg-muted text-muted-foreground border-border",
};
