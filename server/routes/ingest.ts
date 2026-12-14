import { Router } from 'express';
import type { Request, Response } from 'express';
import { findProjectByAppKey, getUvSalt, insertEventsBatch } from '../db.ts';
import type { InsertEventRow } from '../db.ts';
import { verifyToken } from '../utils/auth.ts';
import {
  computeClientId,
  extractCountry,
  isBotUserAgent,
  normalizeIngestPayload,
  parseUserAgent,
} from '../utils/telemetry.ts';

export const ingestRouter = Router();

function applyPermissiveCors(res: Response): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  if (Array.isArray(xff) && xff.length > 0) {
    return xff[0].split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || '0.0.0.0';
}

function isVerifiedSimulationRequest(req: Request, projectOwnerId: number): boolean {
  if (req.headers['x-litepulse-simulate'] !== '1') {
    return false;
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const payload = verifyToken(authHeader.slice(7).trim());
  if (!payload) {
    return false;
  }
  return payload.role === 'admin' || payload.sub === projectOwnerId;
}

ingestRouter.options('/', (_req, res) => {
  applyPermissiveCors(res);
  res.status(204).end();
});

ingestRouter.post('/', (req, res) => {
  applyPermissiveCors(res);

  const { appKey, items } = normalizeIngestPayload(req.body);
  if (!appKey) {
    res.status(400).json({ error: 'Missing required app_key' });
    return;
  }

  const project = findProjectByAppKey(appKey);
  if (!project) {
    res.status(404).json({ error: 'Unknown app_key' });
    return;
  }

  if (project.status === 'suspended') {
    res.status(410).json({ error: 'Project telemetry is suspended' });
    return;
  }

  if (items.length === 0) {
    res.status(202).json({ accepted: 0 });
    return;
  }

  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
  const ip = getClientIp(req);
  const uvSalt = getUvSalt();
  const bypassBotFilter = isVerifiedSimulationRequest(req, project.user_id);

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

    const country = extractCountry(
      item.country,
      req.headers as Record<string, string | string[] | undefined>
    );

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

  res.status(202).json({ accepted: rowsToInsert.length });
});
