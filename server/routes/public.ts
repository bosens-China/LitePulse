import { Router } from 'express';
import type { StatsRange } from '../../shared/types.ts';
import {
  findProjectByShareToken,
  queryProjectStats,
  queryRecentCustomEventDetails,
} from '../db.ts';

export const publicRouter = Router();

const VALID_RANGES = new Set<StatsRange>(['24h', '7d', '30d']);

publicRouter.get('/share/:shareToken', (req, res) => {
  const shareToken = typeof req.params.shareToken === 'string' ? req.params.shareToken.trim() : '';
  if (!shareToken) {
    res.status(404).json({ error: '分享链接无效或已关闭' });
    return;
  }

  const project = findProjectByShareToken(shareToken);
  if (!project) {
    res.status(404).json({ error: '分享链接无效或已关闭' });
    return;
  }

  const rangeParam = typeof req.query.range === 'string' ? req.query.range : '7d';
  const range: StatsRange = VALID_RANGES.has(rangeParam as StatsRange) ? (rangeParam as StatsRange) : '7d';
  const stats = queryProjectStats(project.id, range);

  res.json({
    project: {
      name: project.name,
      type: project.type,
      status: project.status,
      created_at: project.created_at,
    },
    stats,
  });
});

publicRouter.get('/share/:shareToken/events/:eventName', (req, res) => {
  const shareToken = typeof req.params.shareToken === 'string' ? req.params.shareToken.trim() : '';
  const eventName = typeof req.params.eventName === 'string' ? req.params.eventName.trim() : '';
  if (!shareToken || !eventName) {
    res.status(404).json({ error: '分享链接无效或已关闭' });
    return;
  }

  const project = findProjectByShareToken(shareToken);
  if (!project) {
    res.status(404).json({ error: '分享链接无效或已关闭' });
    return;
  }

  const events = queryRecentCustomEventDetails(project.id, eventName, 20);
  res.json({ event_name: eventName, events });
});
