import { type Context, Hono } from 'hono';
import { findProjectByAppKey, getUvSalt, insertEventsBatch } from '../db.ts';
import type { InsertEventRow } from '../db.ts';
import { createRateLimiter, getRequestClientIp } from '../middleware/rateLimit.ts';
import { readJsonBody, type AppEnv } from '../types.ts';
import { verifyToken } from '../utils/auth.ts';
import {
  computeClientId,
  extractCountry,
  isBotUserAgent,
  normalizeIngestPayload,
  parseUserAgent,
} from '../utils/telemetry.ts';

export const ingestRouter = new Hono<AppEnv>();

const ingestRateLimit = createRateLimiter({
  bucket: 'ingest',
  windowMs: 60_000,
  maxRequests: 300,
  withPermissiveCors: true,
});

function applyPermissiveCors(c: Context<AppEnv>): void {
  c.header('Access-Control-Allow-Origin', '*');
  c.header('Access-Control-Allow-Methods', 'POST, OPTIONS');
  c.header(
    'Access-Control-Allow-Headers',
    'Content-Type, Accept, Authorization, X-LitePulse-Simulate'
  );
  c.header('Access-Control-Max-Age', '86400');
}

function isVerifiedSimulationRequest(c: Context<AppEnv>, projectOwnerId: number): boolean {
  if (c.req.header('x-litepulse-simulate') !== '1') {
    return false;
  }
  const authHeader = c.req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const payload = verifyToken(authHeader.slice(7).trim());
  if (!payload) {
    return false;
  }
  return payload.role === 'admin' || payload.sub === projectOwnerId;
}

ingestRouter.options('/', (c) => {
  applyPermissiveCors(c);
  return c.body(null, 204);
});

ingestRouter.post('/', ingestRateLimit, async (c) => {
  applyPermissiveCors(c);

  const body = await readJsonBody(c);
  const { appKey, items } = normalizeIngestPayload(body);
  if (!appKey) {
    return c.json({ error: 'Missing required app_key' }, 400);
  }

  const project = findProjectByAppKey(appKey);
  if (!project) {
    return c.json({ error: 'Unknown app_key' }, 404);
  }

  if (project.status === 'suspended') {
    return c.json({ error: 'Project telemetry is suspended' }, 410);
  }

  if (items.length === 0) {
    return c.json({ accepted: 0 }, 202);
  }

  const ua = c.req.header('user-agent') ?? '';
  const ip = getRequestClientIp(c);
  const uvSalt = getUvSalt();
  const bypassBotFilter = isVerifiedSimulationRequest(c, project.user_id);

  const geoHeaders: Record<string, string | undefined> = {
    'cf-ipcountry': c.req.header('cf-ipcountry'),
    'x-vercel-ip-country': c.req.header('x-vercel-ip-country'),
  };

  const rowsToInsert: InsertEventRow[] = [];

  for (const item of items) {
    if (!bypassBotFilter && isBotUserAgent(ua, item.platform)) {
      continue;
    }

    const parsedUa = parseUserAgent(ua, item.platform);
    const clientId = computeClientId({
      providedClientId: item.client_id,
      projectId: project.id,
      ip,
      ua,
      salt: uvSalt,
      timestampMs: item.created_at,
    });

    const country = extractCountry(item.country, geoHeaders);

    rowsToInsert.push({
      project_id: project.id,
      event_name: item.event_name,
      client_id: clientId,
      user_id: item.user_id,
      platform: item.platform,
      app_version: item.app_version,
      os: item.os || parsedUa.os,
      browser: item.browser || parsedUa.browser,
      country,
      url: item.url,
      referer: item.referer,
      props: JSON.stringify(item.props),
      created_at: item.created_at,
    });
  }

  if (rowsToInsert.length > 0) {
    insertEventsBatch(rowsToInsert);
  }

  return c.json({ accepted: rowsToInsert.length }, 202);
});
