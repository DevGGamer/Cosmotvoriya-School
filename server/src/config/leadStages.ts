/**
 * The one list of CRM funnel stages, in funnel order — used by the lead schema, the kanban
 * (frontend mirrors it in src/lib/leadStages.ts) and the analytics funnel, so they never drift.
 * CONVERTED («Купили») is reached only through billing: a payment or a lesson package.
 */
export const LEAD_STAGES = [
  { key: 'NEW', label: 'Новые' },
  { key: 'CONTACTED', label: 'Связались' },
  { key: 'TRIAL_BOOKED', label: 'Записан на пробное' },
  { key: 'TRIAL_DONE', label: 'Прошёл пробное' },
  { key: 'TRIAL_MISSED', label: 'Не состоялось' },
  { key: 'ACCOUNT_CREATED', label: 'Аккаунт создан' },
  { key: 'CONVERTED', label: 'Купили' },
  { key: 'REJECTED', label: 'Отказ' },
] as const;

export type LeadStageKey = (typeof LEAD_STAGES)[number]['key'];
export const LEAD_STAGE_KEYS = LEAD_STAGES.map((s) => s.key) as [LeadStageKey, ...LeadStageKey[]];
