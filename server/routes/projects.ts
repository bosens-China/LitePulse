import { Router } from 'express';
import type { Request, Response } from 'express';
import type { Project, ProjectStatus, ProjectType, StatsRange } from '../../shared/types.ts';
import {
  clearProjectEvents,
  createProject,
  deleteProjectById,
  findProjectById,
  listProjectsForUser,
  queryProjectStats,
  queryRecentCustomEventDetails,
  updateProject,
} from '../db.ts';
import { requireAuth } from '../middleware/auth.ts';
import { generateAppKey, generateShareToken } from '../utils/auth.ts';

export const projectsRouter = Router();

projectsRouter.use(requireAuth);

const VALID_TYPES = new Set<ProjectType>(['web', 'saas', 'desktop']);
const VALID_STATUSES = new Set<ProjectStatus>(['active', 'suspended']);
const VALID_RANGES = new Set<StatsRange>(['24h', '7d', '30d']);

function resolveAuthorizedProject(req: Request, res: Response): Project | null {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: '无效的项目 ID' });
    return null;
  }
  const project = findProjectById(id);
  if (!project) {
    res.status(404).json({ error: '项目不存在' });
    return null;
  }
  const user = req.authUser!;
  if (user.role !== 'admin' && project.user_id !== user.id) {
    res.status(403).json({ error: '无权访问该项目' });
    return null;
  }
  return project;
}

projectsRouter.get('/', (req, res) => {
  const projects = listProjectsForUser(req.authUser!);
  res.json({ projects });
});

projectsRouter.post('/', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const typeRaw = typeof req.body?.type === 'string' ? req.body.type.trim().toLowerCase() : 'web';
  const type = VALID_TYPES.has(typeRaw as ProjectType) ? (typeRaw as ProjectType) : 'web';

  if (name.length < 1 || name.length > 64) {
    res.status(400).json({ error: '项目名称长度需在 1 到 64 个字符之间' });
    return;
  }

  const project = createProject({
    userId: req.authUser!.id,
    name,
    type,
    appKey: generateAppKey(),
  });

  res.status(201).json({ project });
});

projectsRouter.patch('/:id', (req, res) => {
  const project = resolveAuthorizedProject(req, res);
  if (!project) return;

  const patch: Partial<{ name: string; type: ProjectType; status: ProjectStatus }> = {};

  if (req.body?.name !== undefined) {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    if (name.length < 1 || name.length > 64) {
      res.status(400).json({ error: '项目名称长度需在 1 到 64 个字符之间' });
      return;
    }
    patch.name = name;
  }

  if (req.body?.type !== undefined) {
    const typeRaw = typeof req.body.type === 'string' ? req.body.type.trim().toLowerCase() : '';
    if (!VALID_TYPES.has(typeRaw as ProjectType)) {
      res.status(400).json({ error: '无效的项目类型' });
      return;
    }
    patch.type = typeRaw as ProjectType;
  }

  if (req.body?.status !== undefined) {
    const statusRaw = typeof req.body.status === 'string' ? req.body.status.trim().toLowerCase() : '';
    if (!VALID_STATUSES.has(statusRaw as ProjectStatus)) {
      res.status(400).json({ error: '无效的项目状态' });
      return;
    }
    patch.status = statusRaw as ProjectStatus;
  }

  const updated = updateProject(project.id, patch);
  res.json({ project: updated });
});

projectsRouter.post('/:id/reset-key', (req, res) => {
  const project = resolveAuthorizedProject(req, res);
  if (!project) return;

  const updated = updateProject(project.id, { app_key: generateAppKey() });
  res.json({ project: updated });
});

projectsRouter.post('/:id/share', (req, res) => {
  const project = resolveAuthorizedProject(req, res);
  if (!project) return;

  const enabled = Boolean(req.body?.enabled);
  const nextToken = enabled ? project.share_token || generateShareToken() : null;
  const updated = updateProject(project.id, { share_token: nextToken });
  res.json({ project: updated });
});

projectsRouter.post('/:id/clear-events', (req, res) => {
  const project = resolveAuthorizedProject(req, res);
  if (!project) return;

  const deleted = clearProjectEvents(project.id);
  res.json({ deleted });
});

projectsRouter.delete('/:id', (req, res) => {
  const project = resolveAuthorizedProject(req, res);
  if (!project) return;

  deleteProjectById(project.id);
  res.json({ deleted: true });
});

projectsRouter.get('/:id/stats', (req, res) => {
  const project = resolveAuthorizedProject(req, res);
  if (!project) return;

  const rangeParam = typeof req.query.range === 'string' ? req.query.range : '7d';
  const range: StatsRange = VALID_RANGES.has(rangeParam as StatsRange) ? (rangeParam as StatsRange) : '7d';
  const stats = queryProjectStats(project.id, range);
  res.json(stats);
});

projectsRouter.get('/:id/events/:eventName', (req, res) => {
  const project = resolveAuthorizedProject(req, res);
  if (!project) return;

  const eventName = typeof req.params.eventName === 'string' ? req.params.eventName.trim() : '';
  if (!eventName) {
    res.status(400).json({ error: '事件名称不能为空' });
    return;
  }

  const events = queryRecentCustomEventDetails(project.id, eventName, 20);
  res.json({ event_name: eventName, events });
});
