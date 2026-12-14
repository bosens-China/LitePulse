import crypto from 'node:crypto';
import type { EventPlatform } from '../../shared/types.ts';

const BOT_UA_REGEX =
  /bot|crawler|spider|slurp|mediapartners|headless|lighthouse|phantomjs|puppeteer|playwright|selenium|curl\/|wget\/|python-requests|python-urllib|go-http-client|axios\/|node-fetch|scrapy|ahrefs|semrush|bingpreview|facebookexternalhit|twitterbot|discordbot|bytespider/i;

const VALID_PLATFORMS = new Set<EventPlatform>(['web', 'desktop', 'cli', 'server']);

const RESERVED_TOP_LEVEL_FIELDS = new Set([
  'app_key',
  'event',
  'event_name',
  'events',
  'client_id',
  'user_id',
  'platform',
  'app_version',
  'os',
  'browser',
  'country',
  'url',
  'path',
  'referer',
  'referrer',
  'props',
  'properties',
  'timestamp',
  'created_at',
  'host',
]);

export interface NormalizedEventInput {
  event_name: string;
  client_id: string | null;
  user_id: string | null;
  platform: EventPlatform;
  app_version: string | null;
  os: string | null;
  browser: string | null;
  country: string | null;
  url: string | null;
  referer: string | null;
  host: string | null;
  props: Record<string, unknown>;
  created_at: number;
}

export function isBotUserAgent(ua: string | undefined | null, platform: EventPlatform): boolean {
  if (platform === 'desktop' || platform === 'cli' || platform === 'server') {
    return false;
  }
  if (!ua || !ua.trim()) {
    return false;
  }
  return BOT_UA_REGEX.test(ua);
}

export function computeClientId(params: {
  providedClientId?: string | null;
  projectId: number;
  ip: string;
  ua: string;
  salt: string;
  timestampMs?: number;
}): string {
  const trimmed = params.providedClientId?.trim();
  if (trimmed) {
    return trimmed.slice(0, 128);
  }
  const date = new Date(params.timestampMs ?? Date.now());
  const dayKey = date.toISOString().slice(0, 10); // YYYY-MM-DD
  const raw = `${dayKey}|${params.projectId}|${params.ip}|${params.ua}|${params.salt}`;
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
}

export function parseUserAgent(
  ua: string | undefined | null,
  platform: EventPlatform = 'web'
): { os: string; browser: string } {
  const text = ua ?? '';

  let os = 'Other';
  if (/iphone|ipad|ipod/i.test(text)) {
    os = 'iOS';
  } else if (/android/i.test(text)) {
    os = 'Android';
  } else if (/mac os x|macintosh|darwin|macos/i.test(text)) {
    os = 'macOS';
  } else if (/windows|win32|win64/i.test(text)) {
    os = 'Windows';
  } else if (/linux|ubuntu|debian|fedora|arch/i.test(text)) {
    os = 'Linux';
  }

  let browser =
    platform === 'desktop' || platform === 'cli' || platform === 'server' ? 'App' : 'Other';
  if (platform === 'web') {
    if (/edg\//i.test(text) || /edge\//i.test(text)) {
      browser = 'Edge';
    } else if (/opr\//i.test(text) || /opera/i.test(text)) {
      browser = 'Opera';
    } else if (/firefox|fxios/i.test(text)) {
      browser = 'Firefox';
    } else if (/chrome|crios|chromium/i.test(text)) {
      browser = 'Chrome';
    } else if (/safari/i.test(text)) {
      browser = 'Safari';
    } else if (/electron|tauri/i.test(text)) {
      browser = 'App';
    }
  } else if (/electron|tauri/i.test(text)) {
    browser = 'App';
  }

  return { os, browser };
}

export function normalizePlatform(raw: unknown): EventPlatform {
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase() as EventPlatform;
    if (VALID_PLATFORMS.has(lower)) {
      return lower;
    }
  }
  return 'web';
}

export function normalizeUrlPath(rawUrl: unknown): { path: string | null; host: string | null } {
  if (typeof rawUrl !== 'string') {
    return { path: null, host: null };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { path: null, host: null };
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const rawHash = parsed.hash ? parsed.hash.split('?')[0] : '';
      const cleanHash = rawHash.length > 1 ? rawHash : '';
      const path = `${parsed.pathname || '/'}${cleanHash}`.slice(0, 512);
      return { path, host: parsed.hostname.toLowerCase().replace(/^www\./, '') };
    } catch {
      return { path: trimmed.slice(0, 512), host: null };
    }
  }
  const hashIndex = trimmed.indexOf('#');
  const beforeHash = hashIndex >= 0 ? trimmed.slice(0, hashIndex) : trimmed;
  const rawHashPart = hashIndex >= 0 ? trimmed.slice(hashIndex).split('?')[0] : '';
  const hashPart = rawHashPart.length > 1 ? rawHashPart : '';
  const cleanPathname = beforeHash.split('?')[0] || '/';
  const normalizedPathname = cleanPathname.startsWith('/') ? cleanPathname : `/${cleanPathname}`;
  return { path: `${normalizedPathname}${hashPart}`.slice(0, 512), host: null };
}

export function cleanReferer(rawReferer: unknown, ownHost?: string | null): string | null {
  if (typeof rawReferer !== 'string') {
    return null;
  }
  const trimmed = rawReferer.trim();
  if (!trimmed) {
    return null;
  }

  let host: string | null = null;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      host = new URL(trimmed).hostname.toLowerCase();
    } catch {
      return null;
    }
  } else if (!trimmed.includes('/') && trimmed.includes('.')) {
    host = trimmed.toLowerCase();
  } else {
    try {
      host = new URL(`https://${trimmed}`).hostname.toLowerCase();
    } catch {
      return null;
    }
  }

  if (!host) {
    return null;
  }
  host = host.replace(/^www\./, '');
  const cleanOwn = ownHost?.toLowerCase().replace(/^www\./, '') ?? null;
  if (cleanOwn && host === cleanOwn) {
    return null;
  }
  return host.slice(0, 255);
}

export function extractCountry(
  explicitCountry: unknown,
  headers: Record<string, string | string[] | undefined>
): string {
  const direct = typeof explicitCountry === 'string' ? explicitCountry.trim() : '';
  if (direct) {
    return direct.slice(0, 32);
  }
  const cf = headers['cf-ipcountry'];
  const vercel = headers['x-vercel-ip-country'];
  const candidate = Array.isArray(cf) ? cf[0] : cf || (Array.isArray(vercel) ? vercel[0] : vercel);
  if (
    typeof candidate === 'string' &&
    candidate.trim() &&
    candidate.trim().toUpperCase() !== 'XX'
  ) {
    return candidate.trim().toUpperCase().slice(0, 32);
  }
  return 'Unknown';
}

function asCleanString(value: unknown, maxLength = 255): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

function asPlainObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return { ...(value as Record<string, unknown>) };
  }
  return {};
}

function normalizeSingleItem(
  rawItem: Record<string, unknown>,
  defaults: Record<string, unknown>,
  nowMs: number
): NormalizedEventInput | null {
  const mergedTop: Record<string, unknown> = { ...defaults, ...rawItem };
  const eventName = asCleanString(mergedTop.event ?? mergedTop.event_name, 128);
  if (!eventName) {
    return null;
  }

  const platform = normalizePlatform(mergedTop.platform);
  const { path: urlPath, host: urlHost } = normalizeUrlPath(mergedTop.url ?? mergedTop.path);
  const explicitHost = asCleanString(mergedTop.host, 255);
  const ownHost = explicitHost || urlHost;

  const baseProps = {
    ...asPlainObject(defaults.props ?? defaults.properties),
    ...asPlainObject(rawItem.props ?? rawItem.properties),
  };

  // Postel's Law: absorb unrecognized top-level keys into props instead of rejecting
  for (const [key, value] of Object.entries(mergedTop)) {
    if (!RESERVED_TOP_LEVEL_FIELDS.has(key) && value !== undefined) {
      baseProps[key] = value;
    }
  }

  let createdAt = nowMs;
  const rawTs = mergedTop.created_at ?? mergedTop.timestamp;
  if (typeof rawTs === 'number' && Number.isFinite(rawTs)) {
    // Support seconds or milliseconds within a sane range (year 2000 to +1 day future)
    const candidate = rawTs < 1e12 ? Math.floor(rawTs * 1000) : Math.floor(rawTs);
    const maxFuture = nowMs + 86_400_000;
    if (candidate >= 946_684_800_000 && candidate <= maxFuture) {
      createdAt = candidate;
    }
  }

  return {
    event_name: eventName,
    client_id: asCleanString(mergedTop.client_id, 128),
    user_id: asCleanString(mergedTop.user_id, 128),
    platform,
    app_version: asCleanString(mergedTop.app_version, 64),
    os: asCleanString(mergedTop.os, 64),
    browser: asCleanString(mergedTop.browser, 64),
    country: asCleanString(mergedTop.country, 32),
    url: urlPath,
    referer: cleanReferer(mergedTop.referer ?? mergedTop.referrer, ownHost),
    host: ownHost,
    props: baseProps,
    created_at: createdAt,
  };
}

export function normalizeIngestPayload(
  body: unknown,
  nowMs = Date.now()
): { appKey: string | null; items: NormalizedEventInput[] } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { appKey: null, items: [] };
  }

  const record = body as Record<string, unknown>;
  const appKey = asCleanString(record.app_key, 128);
  if (!appKey) {
    return { appKey: null, items: [] };
  }

  if (Array.isArray(record.events)) {
    const sharedDefaults: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(record)) {
      if (k !== 'events' && k !== 'event' && k !== 'event_name') {
        sharedDefaults[k] = v;
      }
    }
    const items: NormalizedEventInput[] = [];
    for (const entry of record.events.slice(0, 100)) {
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        const normalized = normalizeSingleItem(
          entry as Record<string, unknown>,
          sharedDefaults,
          nowMs
        );
        if (normalized) {
          items.push(normalized);
        }
      }
    }
    return { appKey, items };
  }

  const single = normalizeSingleItem(record, {}, nowMs);
  return { appKey, items: single ? [single] : [] };
}
