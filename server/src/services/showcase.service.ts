import { prisma } from '../lib/prisma';
import { ConflictError, ForbiddenError, NotFoundError } from '../core/AppError';
import { notify, notifyMany, parentIdsOf } from './notification.service';

/**
 * Real content for the landing page, honestly: a student's project goes to the site only with a
 * parent's consent and a methodologist's approval; a parent's review — after a manager approves it.
 * Nothing here is invented; an empty showcase hides the landing section.
 */

type Moderation = 'APPROVED' | 'REJECTED';

async function assertParentOf(parentId: string, studentId: string) {
  const link = await prisma.parentStudent.findUnique({
    where: { parentId_studentId: { parentId, studentId } },
    select: { parentId: true },
  });
  if (!link) throw new ForbiddenError('Нет доступа к этому ученику');
}

const staff = async (roles: ('ADMIN' | 'METHODOLOGIST' | 'MANAGER')[]) =>
  (await prisma.user.findMany({ where: { role: { in: roles } }, select: { id: true } })).map((u) => u.id);

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? '';
const ageOf = (birth: Date | null) => {
  if (!birth) return null;
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  if (now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())) age--;
  return age > 3 && age < 25 ? age : null;
};
const safeLink = (url: string | null) => (url && /^https?:\/\//i.test(url) ? url : null);

// ── Parent ──
export async function proposeProject(parentId: string, childId: string, projectId: string) {
  await assertParentOf(parentId, childId);
  const p = await prisma.project.findUnique({ where: { id: projectId }, select: { studentId: true, showcase: true, title: true } });
  if (!p || p.studentId !== childId) throw new NotFoundError('Проект не найден');
  if (p.showcase === 'PENDING' || p.showcase === 'APPROVED') return { showcase: p.showcase };
  await prisma.project.update({
    where: { id: projectId },
    data: { showcase: 'PENDING', showcaseConsentAt: new Date(), showcaseNote: null },
  });
  await notifyMany(await staff(['METHODOLOGIST', 'ADMIN']), {
    type: 'moderation',
    title: 'Проект ученика на сайт',
    body: `«${p.title}» — родитель согласен показать на сайте. Нужна проверка.`,
    link: '/dashboard/moderation',
  });
  return { showcase: 'PENDING' };
}

/** Consent withdrawn: the project leaves the site at once. */
export async function withdrawProject(parentId: string, childId: string, projectId: string) {
  await assertParentOf(parentId, childId);
  const p = await prisma.project.findUnique({ where: { id: projectId }, select: { studentId: true } });
  if (!p || p.studentId !== childId) throw new NotFoundError('Проект не найден');
  await prisma.project.update({ where: { id: projectId }, data: { showcase: 'NONE', showcaseConsentAt: null } });
  return { showcase: 'NONE' };
}

export async function submitReview(
  parentId: string,
  childId: string,
  input: { text: string; rating?: number; authorName: string },
) {
  await assertParentOf(parentId, childId);
  const pending = await prisma.review.findFirst({ where: { parentId, studentId: childId, status: 'PENDING' }, select: { id: true } });
  if (pending) throw new ConflictError('Предыдущий отзыв ещё на проверке');
  const r = await prisma.review.create({
    data: { parentId, studentId: childId, text: input.text.trim(), rating: input.rating ?? null, authorName: input.authorName.trim() },
  });
  await notifyMany(await staff(['MANAGER', 'ADMIN']), {
    type: 'moderation',
    title: 'Новый отзыв родителя',
    body: `${r.authorName}: «${r.text.slice(0, 120)}${r.text.length > 120 ? '…' : ''}»`,
    link: '/dashboard/moderation',
  });
  return { id: r.id, status: r.status };
}

export async function myReviews(parentId: string, childId: string) {
  await assertParentOf(parentId, childId);
  return prisma.review.findMany({
    where: { parentId, studentId: childId },
    orderBy: { createdAt: 'desc' },
    take: 5,
    select: { id: true, text: true, rating: true, authorName: true, status: true, createdAt: true },
  });
}

// ── Moderation ──
export async function listModeration(role: string) {
  const seeProjects = role === 'ADMIN' || role === 'METHODOLOGIST';
  const seeReviews = role === 'ADMIN' || role === 'MANAGER';
  const [projects, reviews] = await Promise.all([
    seeProjects
      ? prisma.project.findMany({
          where: { showcase: { in: ['PENDING', 'APPROVED'] } },
          orderBy: [{ showcase: 'desc' }, { createdAt: 'desc' }],
          take: 100,
          include: { student: { select: { name: true, surname: true, birthDate: true } } },
        })
      : Promise.resolve(null),
    seeReviews
      ? prisma.review.findMany({ where: { status: { in: ['PENDING', 'APPROVED'] } }, orderBy: [{ status: 'desc' }, { createdAt: 'desc' }], take: 100 })
      : Promise.resolve(null),
  ]);
  return {
    projects: projects?.map((p) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      linkUrl: p.linkUrl,
      planetType: p.planetType,
      colorFrom: p.colorFrom,
      colorTo: p.colorTo,
      status: p.showcase,
      consentAt: p.showcaseConsentAt,
      student: `${p.student.name} ${p.student.surname}`.trim(),
      age: ageOf(p.student.birthDate),
    })) ?? null,
    reviews: reviews?.map((r) => ({ id: r.id, authorName: r.authorName, text: r.text, rating: r.rating, status: r.status, createdAt: r.createdAt })) ?? null,
  };
}

export async function moderateProject(id: string, status: Moderation, note: string | undefined, moderatorId: string) {
  const p = await prisma.project.findUnique({ where: { id }, select: { studentId: true, title: true, showcaseConsentAt: true } });
  if (!p) throw new NotFoundError('Проект не найден');
  if (status === 'APPROVED' && !p.showcaseConsentAt) throw new ConflictError('Нет согласия родителя на показ');
  await prisma.project.update({ where: { id }, data: { showcase: status, showcaseNote: status === 'REJECTED' ? note?.trim() || null : null } });
  const to = [p.studentId, ...(await parentIdsOf(p.studentId))];
  await notifyMany(to, {
    type: 'moderation_result',
    title: status === 'APPROVED' ? 'Проект на сайте школы!' : 'Проект не попал на сайт',
    body: status === 'APPROVED' ? `«${p.title}» теперь в разделе «Что создают наши ученики».` : `«${p.title}»${note ? `: ${note}` : ''}`,
    link: '/dashboard/projects',
  });
  void moderatorId;
  return { ok: true, status };
}

export async function moderateReview(id: string, status: Moderation, moderatorId: string) {
  const r = await prisma.review.findUnique({ where: { id }, select: { parentId: true } });
  if (!r) throw new NotFoundError('Отзыв не найден');
  await prisma.review.update({ where: { id }, data: { status, moderatedById: moderatorId, moderatedAt: new Date() } });
  if (status === 'APPROVED') {
    await notify(r.parentId, { type: 'moderation_result', title: 'Спасибо за отзыв!', body: 'Он опубликован на сайте школы.' });
  }
  return { ok: true, status };
}

// ── Public ──
export async function publicShowcase() {
  const [projects, reviews] = await Promise.all([
    prisma.project.findMany({
      where: { showcase: 'APPROVED', showcaseConsentAt: { not: null } },
      orderBy: { createdAt: 'desc' },
      take: 12,
      include: { student: { select: { name: true, birthDate: true } } },
    }),
    prisma.review.findMany({ where: { status: 'APPROVED' }, orderBy: { createdAt: 'desc' }, take: 12 }),
  ]);
  return {
    projects: projects.map((p) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      linkUrl: safeLink(p.linkUrl),
      planetType: p.planetType,
      colorFrom: p.colorFrom,
      colorTo: p.colorTo,
      author: firstName(p.student.name), // first name only — no surname on a public page
      age: ageOf(p.student.birthDate),
    })),
    reviews: reviews.map((r) => ({ id: r.id, authorName: r.authorName, text: r.text, rating: r.rating, createdAt: r.createdAt })),
  };
}

/** After a student finishes a whole module, invite their parents to leave a review — once per module. */
export async function inviteReviewAfterModule(studentId: string, lessonId: string) {
  const lesson = await prisma.lesson.findUnique({ where: { id: lessonId }, select: { moduleId: true, module: { select: { title: true } } } });
  if (!lesson) return;
  const [total, done] = await Promise.all([
    prisma.lesson.count({ where: { moduleId: lesson.moduleId } }),
    prisma.lessonProgress.count({ where: { studentId, lesson: { moduleId: lesson.moduleId } } }),
  ]);
  if (!total || done < total) return;
  const claimed = await prisma.reminderLog.createMany({ data: [{ key: `review:${studentId}:${lesson.moduleId}` }], skipDuplicates: true });
  if (claimed.count !== 1) return;
  const parents = await parentIdsOf(studentId);
  if (!parents.length) return;
  await notifyMany(parents, {
    type: 'review_invite',
    title: `Модуль «${lesson.module.title}» пройден!`,
    body: 'Расскажите, как вам учёба — отзыв поможет другим родителям выбрать школу.',
    link: `/dashboard/children/${studentId}`,
  });
}
