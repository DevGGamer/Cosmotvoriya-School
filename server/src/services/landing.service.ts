import { prisma } from '../lib/prisma';
import type { LandingUpdateInput } from '../schemas/landing.schema';

/** Public: visible sections as a `{ key: content }` map for easy consumption. */
export async function getPublicLanding(): Promise<Record<string, unknown>> {
  const sections = await prisma.landingSection.findMany({
    where: { visible: true },
    orderBy: { order: 'asc' },
  });
  const map: Record<string, unknown> = {};
  for (const s of sections) map[s.key] = s.content;
  return map;
}

/** Admin: all sections (incl. hidden) with metadata. */
export function listSections() {
  return prisma.landingSection.findMany({ orderBy: { order: 'asc' } });
}

/** Admin: upsert a section by key. */
export function upsertSection(key: string, input: LandingUpdateInput) {
  return prisma.landingSection.upsert({
    where: { key },
    update: {
      content: input.content ?? {},
      ...(input.visible !== undefined ? { visible: input.visible } : {}),
      ...(input.order !== undefined ? { order: input.order } : {}),
    },
    create: {
      key,
      content: input.content ?? {},
      visible: input.visible ?? true,
      order: input.order ?? 0,
    },
  });
}
