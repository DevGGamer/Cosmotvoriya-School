import type { LeadStatus } from "@/api/cms";

/**
 * CRM funnel stages in funnel order. Mirrors server/src/config/leadStages.ts — the kanban and
 * the analytics funnel both read this list. «Купили» is set by billing (first payment/package).
 */
export const LEAD_STAGES: { key: LeadStatus; label: string; ring: string; bar: string }[] = [
  { key: "NEW", label: "Новые", ring: "border-t-primary", bar: "bg-primary" },
  { key: "CONTACTED", label: "Связались", ring: "border-t-blue-400", bar: "bg-blue-400" },
  { key: "TRIAL_BOOKED", label: "Записан на пробное", ring: "border-t-amber-400", bar: "bg-amber-400" },
  { key: "TRIAL_DONE", label: "Прошёл пробное", ring: "border-t-teal-400", bar: "bg-teal-400" },
  { key: "TRIAL_MISSED", label: "Не состоялось", ring: "border-t-rose-400", bar: "bg-rose-400" },
  { key: "ACCOUNT_CREATED", label: "Аккаунт создан", ring: "border-t-indigo-400", bar: "bg-indigo-400" },
  { key: "CONVERTED", label: "Купили", ring: "border-t-green-500", bar: "bg-green-500" },
  { key: "REJECTED", label: "Отказ", ring: "border-t-muted-foreground", bar: "bg-muted-foreground" },
];
