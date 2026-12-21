import { Router } from 'express';
import { asyncHandler } from '../core/asyncHandler';
import { requireAuth, requireRole } from '../middleware/auth';
import { csrfProtection } from '../middleware/csrf';
import { docUpload } from '../middleware/upload';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../schemas/user.schema';
import { projectCreateSchema, projectPlanetSchema, systemStyleSchema } from '../schemas/project.schema';
import { listMyProjects, createProject, deleteProject, setProjectPlanet } from '../services/project.service';
import { myPlanetSkins, setSystemStyle } from '../services/planetSkin.service';

export const projectRouter = Router();

projectRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => res.json(await listMyProjects(req.user!.id))),
);

projectRouter.post(
  '/',
  requireAuth,
  requireRole('STUDENT'),
  csrfProtection,
  docUpload.single('file'),
  validate({ body: projectCreateSchema }),
  asyncHandler(async (req, res) => res.status(201).json(await createProject(req.user!.id, req.body, req.file))),
);

// Planet types this student can use + where the locked ones are obtained.
projectRouter.get(
  '/planet-skins',
  requireAuth,
  requireRole('STUDENT'),
  asyncHandler(async (req, res) => res.json(await myPlanetSkins(req.user!.id))),
);

// «Моя система»: star style + backdrop.
projectRouter.put(
  '/system',
  requireAuth,
  requireRole('STUDENT'),
  csrfProtection,
  validate({ body: systemStyleSchema }),
  asyncHandler(async (req, res) => res.json(await setSystemStyle(req.user!.id, req.body))),
);

projectRouter.patch(
  '/:id/planet',
  requireAuth,
  requireRole('STUDENT'),
  csrfProtection,
  validate({ params: idParamSchema, body: projectPlanetSchema }),
  asyncHandler(async (req, res) => res.json(await setProjectPlanet(req.user!.id, req.params.id, req.body))),
);

projectRouter.delete(
  '/:id',
  requireAuth,
  requireRole('STUDENT'),
  csrfProtection,
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => res.json(await deleteProject(req.user!.id, req.params.id))),
);
