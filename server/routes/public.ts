import { Hono } from 'hono';
import { parseStatsRange } from '../../shared/schemas.ts';
import {
  findProjectByShareToken,
  queryProjectStats,
  queryRecentCustomEventDetails,
} from '../db.ts';
import { parseTzOffsetMinutes, type AppEnv } from '../types.ts';

export const publicRouter = new Hono<AppEnv>();

publicRouter.get('/share/:shareToken', (c) => {
  const shareToken = (c.req.param('shareToken') ?? '').trim();
  if (!shareToken) {
    return c.json({ error: '分享链接无效或已关闭' }, 404);
  }

  const project = findProjectByShareToken(shareToken);
  if (!project) {
    return c.json({ error: '分享链接无效或已关闭' }, 404);
  }

  const range = parseStatsRange(c.req.query('range'));
  const tzOffsetMinutes = parseTzOffsetMinutes(c.req.query('tz'));
  const stats = queryProjectStats(project.id, range, tzOffsetMinutes);

  return c.json({
    project: {
      name: project.name,
      type: project.type,
      status: project.status,
      created_at: project.created_at,
    },
    stats,
  });
});

publicRouter.get('/share/:shareToken/events/:eventName', (c) => {
  const shareToken = (c.req.param('shareToken') ?? '').trim();
  const eventName = (c.req.param('eventName') ?? '').trim();
  if (!shareToken || !eventName) {
    return c.json({ error: '分享链接无效或已关闭' }, 404);
  }

  const project = findProjectByShareToken(shareToken);
  if (!project) {
    return c.json({ error: '分享链接无效或已关闭' }, 404);
  }

  const events = queryRecentCustomEventDetails(project.id, eventName, 20).map((item) => ({
    ...item,
    user_id: null,
    client_id: `${item.client_id.slice(0, 8)}…`,
  }));
  return c.json({ event_name: eventName, events });
});
