import { LEAD_STAGES } from '../config/leadStages';
import { prisma } from '../lib/prisma';

const METHOD_LABELS: Record<string, string> = {
  CASH: 'Наличные',
  CARD: 'Карта',
  TRANSFER: 'Перевод',
  ONLINE: 'Онлайн',
  OTHER: 'Другое',
};
const MONTHS_RU = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];

/** CRM funnel + revenue dashboard (manager/admin). */
export async function getCrmAnalytics() {
  const now = new Date();

  // Month windows (last 6, including current) for revenue aggregation.
  const monthRanges = Array.from({ length: 6 }, (_, i) => {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (5 - i), 1));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (5 - i) + 1, 1));
    return { label: MONTHS_RU[start.getUTCMonth()], start, end };
  });

  const [
    leadsByStatus,
    leadsTotal,
    clients,
    leadsBySource,
    attendanceByStatus,
    leadsByOwner,
    convByOwner,
    packages,
    totalAgg,
    byMethodAgg,
    monthSums,
  ] = await Promise.all([
    prisma.lead.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.lead.count(),
    prisma.user.count({ where: { role: 'STUDENT' } }),
    prisma.lead.groupBy({ by: ['source'], _count: { _all: true } }),
    prisma.attendance.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.lead.groupBy({ by: ['ownerId'], _count: { _all: true } }),
    prisma.lead.groupBy({ by: ['ownerId'], where: { status: 'CONVERTED' }, _count: { _all: true } }),
    prisma.lessonPackage.findMany({ select: { totalLessons: true, usedLessons: true } }),
    // Revenue aggregated in the DB (no full-table read).
    prisma.payment.aggregate({ _sum: { amount: true } }),
    prisma.payment.groupBy({ by: ['method'], _sum: { amount: true } }),
    Promise.all(
      monthRanges.map((r) =>
        prisma.payment.aggregate({ _sum: { amount: true }, where: { createdAt: { gte: r.start, lt: r.end } } }),
      ),
    ),
  ]);

  const statusCount = (s: string) => leadsByStatus.find((x) => x.status === s)?._count._all ?? 0;
  const converted = statusCount('CONVERTED');
  const conversionRate = leadsTotal ? Math.round((converted / leadsTotal) * 100) : 0;

  const totalRevenue = totalAgg._sum.amount ?? 0;
  const byMonth = monthRanges.map((r, i) => ({ label: r.label, revenue: monthSums[i]._sum.amount ?? 0 }));
  const revenueThisMonth = byMonth[byMonth.length - 1].revenue;

  // Same stages, same order as the kanban (one list in config/leadStages.ts).
  const funnel = LEAD_STAGES.map((s) => ({ status: s.key, label: s.label, count: statusCount(s.key) }));

  const bySource = leadsBySource
    .map((r) => ({ source: r.source || 'Не указан', count: r._count._all }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const byMethod = byMethodAgg
    .map((m) => ({ method: m.method, label: METHOD_LABELS[m.method] ?? m.method, amount: m._sum.amount ?? 0 }))
    .sort((a, b) => b.amount - a.amount);

  const attCount = (s: string) => attendanceByStatus.find((x) => x.status === s)?._count._all ?? 0;
  const attended = attCount('ATTENDED');
  const missed = attCount('MISSED');
  const attendanceRate = attended + missed ? Math.round((attended / (attended + missed)) * 100) : 0;

  // Manager KPIs from Lead.ownerId.
  const ownerIds = leadsByOwner.map((o) => o.ownerId).filter((x): x is string => !!x);
  const owners = ownerIds.length
    ? await prisma.user.findMany({ where: { id: { in: ownerIds } }, select: { id: true, name: true, surname: true } })
    : [];
  const managers = owners
    .map((o) => {
      const total = leadsByOwner.find((x) => x.ownerId === o.id)?._count._all ?? 0;
      const conv = convByOwner.find((x) => x.ownerId === o.id)?._count._all ?? 0;
      return {
        id: o.id,
        name: `${o.name} ${o.surname}`.trim(),
        leads: total,
        converted: conv,
        conversionRate: total ? Math.round((conv / total) * 100) : 0,
      };
    })
    .sort((a, b) => b.leads - a.leads);

  const lessonsRemaining = packages.reduce((s, p) => s + Math.max(0, p.totalLessons - p.usedLessons), 0);

  // Teacher trial → paid conversion. A trial enrollment is one currently TRIAL or already unlocked;
  // "converted" = unlocked (unlockedAt set).
  const trialEnrollments = await prisma.enrollment.findMany({
    where: { teacherId: { not: null }, OR: [{ access: 'TRIAL' }, { unlockedAt: { not: null } }] },
    select: { teacherId: true, unlockedAt: true },
  });
  const teacherAgg = new Map<string, { trials: number; converted: number }>();
  for (const e of trialEnrollments) {
    if (!e.teacherId) continue;
    const m = teacherAgg.get(e.teacherId) ?? { trials: 0, converted: 0 };
    m.trials += 1;
    if (e.unlockedAt) m.converted += 1;
    teacherAgg.set(e.teacherId, m);
  }
  const teacherIds = [...teacherAgg.keys()];
  const teacherUsers = teacherIds.length
    ? await prisma.user.findMany({ where: { id: { in: teacherIds } }, select: { id: true, name: true, surname: true } })
    : [];
  const teachers = teacherUsers
    .map((u) => {
      const m = teacherAgg.get(u.id)!;
      return {
        id: u.id,
        name: `${u.name} ${u.surname}`.trim(),
        trials: m.trials,
        converted: m.converted,
        conversionRate: m.trials ? Math.round((m.converted / m.trials) * 100) : 0,
      };
    })
    .sort((a, b) => b.trials - a.trials);

  return {
    totals: {
      leads: leadsTotal,
      clients,
      newLeads: statusCount('NEW'),
      converted,
      conversionRate,
      totalRevenue,
      revenueThisMonth,
      lessonsRemaining,
      attended,
      missed,
      attendanceRate,
    },
    funnel,
    bySource,
    byMonth,
    byMethod,
    managers,
    teachers,
  };
}
