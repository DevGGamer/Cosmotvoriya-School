import api from "@/api";

export interface CrmAnalytics {
  totals: {
    leads: number;
    clients: number;
    newLeads: number;
    converted: number;
    conversionRate: number;
    totalRevenue: number;
    revenueThisMonth: number;
    lessonsRemaining: number;
    attended: number;
    missed: number;
    attendanceRate: number;
  };
  funnel: { status: string; label: string; count: number }[];
  bySource: { source: string; count: number }[];
  byMonth: { label: string; revenue: number }[];
  byMethod: { method: string; label: string; amount: number }[];
  managers: { id: string; name: string; leads: number; converted: number; conversionRate: number }[];
  teachers: { id: string; name: string; trials: number; converted: number; conversionRate: number }[];
}

export const fetchCrmAnalytics = () =>
  api.get<CrmAnalytics>("/api/analytics/crm").then((r) => r.data);

/**
 * The analytics as a CSV file that opens in Excel / Google Sheets: UTF-8 with BOM (Cyrillic),
 * «;» as the separator (Russian Excel locale), one block per table separated by an empty line.
 */
export function analyticsCsv(d: CrmAnalytics, at = new Date()): string {
  const cell = (v: string | number) => {
    // Text that starts like a formula (=, +, -, @, tab, CR) — e.g. a lead source typed into the
    // public form — would run in Excel; a leading apostrophe makes it plain text. Numbers stay numbers.
    const s = typeof v === "number" ? String(v) : /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows: (string | number)[][] = [
    [`Аналитика на ${at.toLocaleDateString("ru-RU")}`],
    [],
    ["Показатель", "Значение"],
    ["Выручка всего, ₽", d.totals.totalRevenue],
    ["Выручка за месяц, ₽", d.totals.revenueThisMonth],
    ["Заявок всего", d.totals.leads],
    ["Новых заявок", d.totals.newLeads],
    ["Купили", d.totals.converted],
    ["Конверсия заявок, %", d.totals.conversionRate],
    ["Клиентов", d.totals.clients],
    ["Осталось оплаченных занятий", d.totals.lessonsRemaining],
    ["Проведено занятий", d.totals.attended],
    ["Пропущено занятий", d.totals.missed],
    ["Посещаемость, %", d.totals.attendanceRate],
    [],
    ["Воронка: стадия", "Заявок"],
    ...d.funnel.map((f) => [f.label, f.count]),
    [],
    ["Месяц", "Выручка, ₽"],
    ...d.byMonth.map((m) => [m.label, m.revenue]),
    [],
    ["Способ оплаты", "Сумма, ₽"],
    ...d.byMethod.map((m) => [m.label, m.amount]),
    [],
    ["Источник заявок", "Заявок"],
    ...d.bySource.map((s) => [s.source, s.count]),
    [],
    ["Менеджер", "Заявок", "Купили", "Конверсия, %"],
    ...d.managers.map((m) => [m.name, m.leads, m.converted, m.conversionRate]),
    [],
    ["Преподаватель", "Пробных", "Купили", "Конверсия, %"],
    ...d.teachers.map((t) => [t.name, t.trials, t.converted, t.conversionRate]),
  ];
  return "\uFEFF" + rows.map((r) => r.map(cell).join(";")).join("\r\n");
}

export function downloadAnalyticsCsv(d: CrmAnalytics) {
  const blob = new Blob([analyticsCsv(d)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `analytics-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
