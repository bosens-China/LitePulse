import { type Context, Hono } from 'hono';
import {
  findProjectByAppKey,
  getUvSalt,
  insertEventsBatch,
  touchProjectIngestMeta,
} from '../db.ts';
import type { InsertEventRow } from '../db.ts';
import { consumeRateLimitBudget, getRequestClientIp } from '../middleware/rateLimit.ts';
import { readJsonBody, type AppEnv } from '../types.ts';
import { verifyToken } from '../utils/auth.ts';
import {
  computeClientId,
  detectDeviceType,
  extractCountry,
  isBotUserAgent,
  isOriginAllowed,
  normalizeIngestPayload,
  parseUserAgent,
} from '../utils/telemetry.ts';

export const ingestRouter = new Hono<AppEnv>();

const RATE_LIMIT_WINDOW_MS = 60_000;
const DEFAULT_IP_EVENTS_PER_MIN = 500;
const DEFAULT_PROJECT_EVENTS_PER_MIN = 5000;

function getIpEventsPerMinLimit(): number {
  const parsed = Number(process.env.LITEPULSE_INGEST_IP_EVENTS_PER_MIN);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : DEFAULT_IP_EVENTS_PER_MIN;
}

function getProjectEventsPerMinLimit(): number {
  const parsed = Number(process.env.LITEPULSE_INGEST_PROJECT_EVENTS_PER_MIN);
  return Number.isFinite(parsed) && parsed > 0
    ? Math.trunc(parsed)
    : DEFAULT_PROJECT_EVENTS_PER_MIN;
}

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

ingestRouter.post('/', async (c) => {
  applyPermissiveCors(c);

  const body = await readJsonBody(c);
  const { appKey, items } = normalizeIngestPayload(body);

  // Event-count-aware per-IP rate limiting (before DB lookup for invalid/flood traffic)
  const ip = getRequestClientIp(c);
  const eventCost = Math.max(1, items.length);
  const ipLimit = consumeRateLimitBudget({
    bucket: 'ingest_ip_events',
    key: ip,
    cost: eventCost,
    windowMs: RATE_LIMIT_WINDOW_MS,
    maxCost: getIpEventsPerMinLimit(),
  });
  if (!ipLimit.allowed) {
    c.header('Retry-After', String(ipLimit.retryAfterSec));
    return c.json({ error: '请求过于频繁，已超出每分钟事件限额' }, 429);
  }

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

  // Per-project minute burst cap to protect SQLite write throughput
  const projectLimit = consumeRateLimitBudget({
    bucket: 'ingest_project_events',
    key: String(project.id),
    cost: items.length,
    windowMs: RATE_LIMIT_WINDOW_MS,
    maxCost: getProjectEventsPerMinLimit(),
  });
  if (!projectLimit.allowed) {
    c.header('Retry-After', String(projectLimit.retryAfterSec));
    return c.json({ error: '该项目事件上报过于频繁，已触发分钟保护上限' }, 429);
  }

  const ua = c.req.header('user-agent') ?? '';
  const originHeader = c.req.header('origin');
  const refererHeader = c.req.header('referer');
  const uvSalt = getUvSalt();
  const bypassChecks = isVerifiedSimulationRequest(c, project.user_id);

  const webOriginAllowed =
    bypassChecks || isOriginAllowed(originHeader, refererHeader, project.allowed_origins);

  const geoHeaders: Record<string, string | undefined> = {
    'cf-ipcountry': c.req.header('cf-ipcountry'),
    'x-vercel-ip-country': c.req.header('x-vercel-ip-country'),
  };

  const rowsToInsert: InsertEventRow[] = [];
  let maxCreatedAt = 0;
  let latestSdkVersion: string | null = null;

  for (const item of items) {
    if (item.platform === 'web' && !webOriginAllowed) {
      continue;
    }

    if (!bypassChecks && isBotUserAgent(ua, item.platform)) {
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

    if (item.created_at > maxCreatedAt) {
      maxCreatedAt = item.created_at;
    }
    if (item.sdk_version) {
      latestSdkVersion = item.sdk_version;
    }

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
      utm_source: item.utm_source,
      utm_medium: item.utm_medium,
      utm_campaign: item.utm_campaign,
      arch: item.arch,
      device_type: item.device_type || detectDeviceType(ua, item.platform),
      duration_ms: item.duration_ms,
      session_id: item.session_id,
      props: JSON.stringify(item.props),
      created_at: item.created_at,
    });
  }

  if (rowsToInsert.length > 0) {
    insertEventsBatch(rowsToInsert);
    touchProjectIngestMeta(project.id, maxCreatedAt || Date.now(), latestSdkVersion);
  }

  return c.json({ accepted: rowsToInsert.length }, 202);
});
