import { prisma } from '../lib/prisma';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../core/AppError';
import {
  ATTACHMENT_MIMES,
  BUCKETS,
  downloadDisposition,
  extForMime,
  presignGet,
  putObject,
  removeObject,
  sniffMime,
} from '../lib/storage';
import { evaluateAchievements } from './achievement.service';
import type { ProjectCreateInput, ProjectPlanetInput } from '../schemas/project.schema';
import { ownsPlanetSkin } from './planetSkin.service';

export async function listMyProjects(studentId: string) {
  const items = await prisma.project.findMany({ where: { studentId }, orderBy: { createdAt: 'desc' } });
  return Promise.all(
    items.map(async (p) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      linkUrl: p.linkUrl,
      planetType: p.planetType,
      colorFrom: p.colorFrom,
      colorTo: p.colorTo,
      fileName: p.fileName,
      fileUrl: p.fileKey
        ? await presignGet(BUCKETS.projects, p.fileKey, 3600, downloadDisposition(p.fileName ?? 'project'))
        : null,
      createdAt: p.createdAt,
    })),
  );
}

/** Portfolio cap per student (each project may carry a file in storage). */
const MAX_PROJECTS = 60;

export async function createProject(
  studentId: string,
  input: ProjectCreateInput,
  file?: Express.Multer.File,
) {
  if ((await prisma.project.count({ where: { studentId } })) >= MAX_PROJECTS) {
    throw new ConflictError(`В системе уже ${MAX_PROJECTS} планет — удалите старую, чтобы добавить новую`);
  }
  let mime: string | null = null;
  if (file) {
    mime = sniffMime(file.buffer);
    if (!mime || !ATTACHMENT_MIMES.has(mime)) throw new BadRequestError('Файл: PDF, DOCX, ZIP или изображение');
  }
  const project = await prisma.project.create({
    data: {
      studentId,
      title: input.title,
      description: input.description || null,
      linkUrl: input.linkUrl || null,
    },
  });
  if (file && mime) {
    const key = `projects/${project.id}/file.${extForMime(mime)}`;
    await putObject(BUCKETS.projects, key, file.buffer, mime);
    await prisma.project.update({ where: { id: project.id }, data: { fileKey: key, fileName: file.originalname } });
  }
  const awarded = (await evaluateAchievements(studentId)).map((a) => a.name);
  return { ok: true, id: project.id, awarded };
}

/** Student restyles the planet of their own project. A locked type → 403 (buy it or earn it first). */
export async function setProjectPlanet(studentId: string, id: string, input: ProjectPlanetInput) {
  const p = await prisma.project.findUnique({ where: { id }, select: { studentId: true } });
  if (!p || p.studentId !== studentId) throw new NotFoundError('Проект не найден');
  if (!(await ownsPlanetSkin(studentId, input.planetType))) {
    throw new ForbiddenError('Этот вид планеты ещё не открыт: его можно получить в магазине или за достижение');
  }
  await prisma.project.update({
    where: { id },
    data: { planetType: input.planetType, colorFrom: input.colorFrom.toLowerCase(), colorTo: input.colorTo.toLowerCase() },
  });
  return { ok: true };
}

export async function deleteProject(studentId: string, id: string) {
  const p = await prisma.project.findUnique({ where: { id }, select: { studentId: true, fileKey: true } });
  if (!p) throw new NotFoundError('Проект не найден');
  if (p.studentId !== studentId) throw new ForbiddenError('Это не ваш проект');
  if (p.fileKey) await removeObject(BUCKETS.projects, p.fileKey).catch(() => {});
  await prisma.project.delete({ where: { id } });
  return { ok: true };
}
