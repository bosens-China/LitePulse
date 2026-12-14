import { type Context, Hono } from 'hono';
import {
  createProjectSchema,
  formatZodError,
  parseStatsRange,
  toggleShareSchema,
  updateProjectSchema,
} from '../../shared/schemas.ts';
import type { Project } from '../../shared/types.ts';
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
import { parseTzOffsetMinutes, readJsonBody, type AppEnv } from '../types.ts';
import { generateAppKey, generateShareToken } from '../utils/auth.ts';

export const projectsRouter = new Hono<AppEnv>();

projectsRouter.use('*', requireAuth);

function resolveAuthorizedProject(
  c: Context<AppEnv>
): { project: Project } | { response: Response } {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) {
    return { response: c.json({ error: '无效的项目 ID' }, 400) };
  }
  const project = findProjectById(id);
  if (!project) {
    return { response: c.json({ error: '项目不存在' }, 404) };
  }
  const user = c.get('authUser');
  if (user.role !== 'admin' && project.user_id !== user.id) {
    return { response: c.json({ error: '无权访问该项目' }, 403) };
  }
  return { project };
}

projectsRouter.get('/', (c) => {
  const projects = listProjectsForUser(c.get('authUser'));
  return c.json({ projects });
});

projectsRouter.post('/', async (c) => {
  const body = await readJsonBody(c);
  const parsed = createProjectSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }

  const project = createProject({
    userId: c.get('authUser').id,
    name: parsed.data.name,
    type: parsed.data.type,
    appKey: generateAppKey(),
  });

  return c.json({ project }, 201);
});

projectsRouter.patch('/:id', async (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const body = await readJsonBody(c);
  const parsed = updateProjectSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }

  const updated = updateProject(resolved.project.id, parsed.data);
  return c.json({ project: updated });
});

projectsRouter.post('/:id/reset-key', (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const updated = updateProject(resolved.project.id, { app_key: generateAppKey() });
  return c.json({ project: updated });
});

projectsRouter.post('/:id/share', async (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const body = await readJsonBody(c);
  const parsed = toggleShareSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }

  const nextToken = parsed.data.enabled
    ? resolved.project.share_token || generateShareToken()
    : null;
  const updated = updateProject(resolved.project.id, { share_token: nextToken });
  return c.json({ project: updated });
});

projectsRouter.post('/:id/clear-events', (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const deleted = clearProjectEvents(resolved.project.id);
  return c.json({ deleted });
});

projectsRouter.delete('/:id', (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  deleteProjectById(resolved.project.id);
  return c.json({ deleted: true });
});

projectsRouter.get('/:id/stats', (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const range = parseStatsRange(c.req.query('range'));
  const tzOffsetMinutes = parseTzOffsetMinutes(c.req.query('tz'));
  const stats = queryProjectStats(resolved.project.id, range, tzOffsetMinutes);
  return c.json(stats);
});

projectsRouter.get('/:id/events/:eventName', (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const eventName = (c.req.param('eventName') ?? '').trim();
  if (!eventName) {
    return c.json({ error: '事件名称不能为空' }, 400);
  }

  const events = queryRecentCustomEventDetails(resolved.project.id, eventName, 20);
  return c.json({ event_name: eventName, events });
});
