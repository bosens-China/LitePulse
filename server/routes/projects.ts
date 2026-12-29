import { type Context, Hono } from 'hono';
import {
  createFunnelSchema,
  createProjectSchema,
  ensureProjectSchema,
  formatZodError,
  parseRetentionDays,
  parseStatsRange,
  projectQuerySchema,
  toggleShareSchema,
  updateFunnelSchema,
  updateProjectSchema,
} from '../../shared/schemas.ts';
import type { Project } from '../../shared/types.ts';
import {
  clearProjectEvents,
  computeFunnelReport,
  createProject,
  createProjectFunnel,
  deleteProjectById,
  deleteProjectFunnel,
  ensureProject,
  findProjectById,
  findProjectFunnelById,
  listProjectFunnels,
  listProjectsForUser,
  queryProjectGeneric,
  queryProjectRetention,
  queryProjectStats,
  queryProjectVerify,
  queryProjectsOverview,
  queryRecentCustomEventDetails,
  queryUserTimeline,
  updateProject,
  updateProjectFunnel,
} from '../db.ts';
import { requireAuth, requireScope } from '../middleware/auth.ts';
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

projectsRouter.get('/', requireScope('projects:read'), (c) => {
  const projects = listProjectsForUser(c.get('authUser'));
  return c.json({ projects });
});

// Static paths MUST be registered before /:id
projectsRouter.get('/overview', requireScope('projects:read', 'stats:read'), (c) => {
  const projects = listProjectsForUser(c.get('authUser'));
  const tzOffsetMinutes = parseTzOffsetMinutes(c.req.query('tz'));
  const overview = queryProjectsOverview(projects, tzOffsetMinutes);
  return c.json(overview);
});

projectsRouter.post('/ensure', requireScope('projects:write'), async (c) => {
  const body = await readJsonBody(c);
  const parsed = ensureProjectSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }

  const result = ensureProject({
    user: c.get('authUser'),
    name: parsed.data.name,
    repo: parsed.data.repo,
    type: parsed.data.type,
    appKeyGenerator: generateAppKey,
    homepage: parsed.data.homepage,
    allowedOrigins: parsed.data.allowed_origins,
    integrationMode: parsed.data.integration_mode,
    sdkVersion: parsed.data.sdk_version,
  });

  return c.json(result, result.created ? 201 : 200);
});

projectsRouter.post('/', requireScope('projects:write'), async (c) => {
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
    repo: parsed.data.repo,
    homepage: parsed.data.homepage,
    allowedOrigins: parsed.data.allowed_origins,
    integrationMode: parsed.data.integration_mode,
    sdkVersion: parsed.data.sdk_version,
  });

  return c.json({ project }, 201);
});

projectsRouter.get('/:id', requireScope('projects:read'), (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;
  return c.json({ project: resolved.project });
});

projectsRouter.patch('/:id', requireScope('projects:write'), async (c) => {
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

projectsRouter.post('/:id/reset-key', requireScope('projects:write'), (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const updated = updateProject(resolved.project.id, { app_key: generateAppKey() });
  return c.json({ project: updated });
});

projectsRouter.post('/:id/share', requireScope('projects:write'), async (c) => {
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

projectsRouter.post('/:id/clear-events', requireScope('projects:write'), (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const deleted = clearProjectEvents(resolved.project.id);
  return c.json({ deleted });
});

projectsRouter.delete('/:id', requireScope('projects:write'), (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  deleteProjectById(resolved.project.id);
  return c.json({ deleted: true });
});

projectsRouter.get('/:id/stats', requireScope('stats:read'), (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const range = parseStatsRange(c.req.query('range'));
  const tzOffsetMinutes = parseTzOffsetMinutes(c.req.query('tz'));
  const stats = queryProjectStats(resolved.project.id, range, tzOffsetMinutes);
  return c.json(stats);
});

projectsRouter.get('/:id/verify', requireScope('stats:read', 'projects:read'), (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const rawWindow = Number(c.req.query('window_minutes') ?? c.req.query('window') ?? 15);
  const windowMinutes = Number.isFinite(rawWindow) && rawWindow > 0 ? rawWindow : 15;
  const eventName = c.req.query('event_name')?.trim() || undefined;
  const report = queryProjectVerify(resolved.project.id, windowMinutes, eventName);
  return c.json(report);
});

projectsRouter.post('/:id/query', requireScope('stats:read'), async (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const body = await readJsonBody(c);
  const parsed = projectQuerySchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }

  const result = queryProjectGeneric(resolved.project.id, parsed.data);
  return c.json(result);
});

projectsRouter.get('/:id/events/:eventName', requireScope('stats:read'), (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const eventName = (c.req.param('eventName') ?? '').trim();
  if (!eventName) {
    return c.json({ error: '事件名称不能为空' }, 400);
  }

  const events = queryRecentCustomEventDetails(resolved.project.id, eventName, 20);
  return c.json({ event_name: eventName, events });
});

// Conversion Funnels CRUD + Report
projectsRouter.get('/:id/funnels', requireScope('stats:read', 'projects:read'), (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const funnels = listProjectFunnels(resolved.project.id);
  return c.json({ funnels });
});

projectsRouter.post('/:id/funnels', requireScope('projects:write'), async (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const body = await readJsonBody(c);
  const parsed = createFunnelSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }

  const funnel = createProjectFunnel(resolved.project.id, parsed.data);
  return c.json({ funnel }, 201);
});

projectsRouter.put('/:id/funnels/:funnelId', requireScope('projects:write'), async (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const funnelId = Number(c.req.param('funnelId'));
  if (!Number.isInteger(funnelId) || funnelId <= 0) {
    return c.json({ error: '无效的漏斗 ID' }, 400);
  }

  const body = await readJsonBody(c);
  const parsed = updateFunnelSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: formatZodError(parsed.error) }, 400);
  }

  const funnel = updateProjectFunnel(resolved.project.id, funnelId, parsed.data);
  if (!funnel) {
    return c.json({ error: '漏斗不存在' }, 404);
  }
  return c.json({ funnel });
});

projectsRouter.delete('/:id/funnels/:funnelId', requireScope('projects:write'), (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const funnelId = Number(c.req.param('funnelId'));
  if (!Number.isInteger(funnelId) || funnelId <= 0) {
    return c.json({ error: '无效的漏斗 ID' }, 400);
  }

  const deleted = deleteProjectFunnel(resolved.project.id, funnelId);
  if (!deleted) {
    return c.json({ error: '漏斗不存在' }, 404);
  }
  return c.json({ deleted: true });
});

projectsRouter.get('/:id/funnels/:funnelId/report', requireScope('stats:read'), (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const funnelId = Number(c.req.param('funnelId'));
  if (!Number.isInteger(funnelId) || funnelId <= 0) {
    return c.json({ error: '无效的漏斗 ID' }, 400);
  }

  const funnel = findProjectFunnelById(resolved.project.id, funnelId);
  if (!funnel) {
    return c.json({ error: '漏斗不存在' }, 404);
  }

  const range = parseStatsRange(c.req.query('range'));
  const tzOffsetMinutes = parseTzOffsetMinutes(c.req.query('tz'));
  const report = computeFunnelReport(resolved.project.id, funnel, range, tzOffsetMinutes);
  return c.json(report);
});

// Retention & Stickiness
projectsRouter.get('/:id/retention', requireScope('stats:read'), (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const days = parseRetentionDays(c.req.query('days'));
  const tzOffsetMinutes = parseTzOffsetMinutes(c.req.query('tz'));
  const retention = queryProjectRetention(resolved.project.id, days, tzOffsetMinutes);
  return c.json(retention);
});

// Single-user chronological event timeline
projectsRouter.get('/:id/users/:userId/timeline', requireScope('stats:read'), (c) => {
  const resolved = resolveAuthorizedProject(c);
  if ('response' in resolved) return resolved.response;

  const userId = (c.req.param('userId') ?? '').trim();
  if (!userId) {
    return c.json({ error: '用户 ID 不能为空' }, 400);
  }

  const rawLimit = Number(c.req.query('limit') ?? 50);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 50;
  const timeline = queryUserTimeline(resolved.project.id, userId, limit);
  return c.json(timeline);
});
