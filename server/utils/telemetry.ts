import crypto from 'node:crypto';
import type { DeviceType, EventPlatform, RefererCategory } from '../../shared/types.ts';

const BOT_UA_REGEX =
  /bot|crawler|spider|slurp|mediapartners|headless|lighthouse|phantomjs|puppeteer|playwright|selenium|curl\/|wget\/|python-requests|python-urllib|go-http-client|axios\/|node-fetch|scrapy|ahrefs|semrush|bingpreview|facebookexternalhit|twitterbot|discordbot|bytespider/i;

const VALID_PLATFORMS = new Set<EventPlatform>(['web', 'desktop', 'cli', 'server']);
const VALID_DEVICE_TYPES = new Set<DeviceType>(['desktop', 'mobile', 'tablet', 'other']);

const RESERVED_TOP_LEVEL_FIELDS = new Set([
  'app_key',
  'event',
  'event_name',
  'events',
  'client_id',
  'user_id',
  'platform',
  'app_version',
  'sdk_version',
  'os',
  'browser',
  'arch',
  'device_type',
  'country',
  'url',
  'path',
  'referer',
  'referrer',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'duration_ms',
  'session_id',
  'props',
  'properties',
  'timestamp',
  'created_at',
  'host',
]);

const AI_REFERER_HOSTS = new Set([
  'chatgpt.com',
  'chat.openai.com',
  'openai.com',
  'claude.ai',
  'anthropic.com',
  'perplexity.ai',
  'gemini.google.com',
  'copilot.microsoft.com',
  'deepseek.com',
  'chat.deepseek.com',
  'kimi.moonshot.cn',
  'poe.com',
  'phind.com',
  'you.com',
  'grok.com',
  'x.ai',
  'doubao.com',
  'yuanbao.tencent.com',
]);

const SEARCH_REFERER_PATTERNS = [
  /(^|\.)google\.[a-z.]+$/i,
  /(^|\.)bing\.com$/i,
  /(^|\.)baidu\.com$/i,
  /(^|\.)duckduckgo\.com$/i,
  /(^|\.)yahoo\.com$/i,
  /(^|\.)yandex\.[a-z.]+$/i,
  /(^|\.)sogou\.com$/i,
  /(^|\.)so\.com$/i,
  /(^|\.)ecosia\.org$/i,
  /(^|\.)search\.brave\.com$/i,
  /(^|\.)kagi\.com$/i,
  /(^|\.)startpage\.com$/i,
];

const SOCIAL_COMMUNITY_HOSTS = new Set([
  'github.com',
  'gist.github.com',
  'news.ycombinator.com',
  'reddit.com',
  'old.reddit.com',
  'x.com',
  'twitter.com',
  't.co',
  'v2ex.com',
  'juejin.cn',
  'zhihu.com',
  'link.zhihu.com',
  'weibo.com',
  'xiaohongshu.com',
  'bilibili.com',
  'youtube.com',
  'youtu.be',
  'linkedin.com',
  'facebook.com',
  'instagram.com',
  'threads.net',
  'mastodon.social',
  'bsky.app',
  'producthunt.com',
  'dev.to',
  'medium.com',
  'substack.com',
  'discord.com',
  't.me',
  'telegram.org',
  'mp.weixin.qq.com',
  'linux.do',
  'lobste.rs',
  'hackernews.com',
]);

export interface NormalizedEventInput {
  event_name: string;
  client_id: string | null;
  user_id: string | null;
  platform: EventPlatform;
  app_version: string | null;
  sdk_version: string | null;
  os: string | null;
  browser: string | null;
  arch: string | null;
  device_type: DeviceType | null;
  country: string | null;
  url: string | null;
  referer: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  duration_ms: number | null;
  session_id: string | null;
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

export function detectDeviceType(
  ua: string | undefined | null,
  platform: EventPlatform = 'web'
): DeviceType {
  const text = ua ?? '';
  if (platform === 'desktop' || platform === 'cli') {
    return 'desktop';
  }
  if (platform === 'server') {
    return 'other';
  }
  if (/ipad|tablet|playbook|silk/i.test(text) || (/android/i.test(text) && !/mobile/i.test(text))) {
    return 'tablet';
  }
  if (/iphone|ipod|android.*mobile|mobile|blackberry|iemobile|opera mini/i.test(text)) {
    return 'mobile';
  }
  const { os } = parseUserAgent(text, platform);
  if (
    os === 'macOS' ||
    os === 'Windows' ||
    os === 'Linux' ||
    /chrome|firefox|safari|edg/i.test(text)
  ) {
    return 'desktop';
  }
  return 'other';
}

export function classifyReferer(referer: string | null | undefined): RefererCategory {
  if (!referer || !referer.trim()) {
    return 'direct';
  }
  const host = referer
    .trim()
    .toLowerCase()
    .replace(/^www\./, '');
  if (!host) {
    return 'direct';
  }
  if (AI_REFERER_HOSTS.has(host)) {
    return 'ai';
  }
  for (const pattern of SEARCH_REFERER_PATTERNS) {
    if (pattern.test(host)) {
      return 'search';
    }
  }
  if (SOCIAL_COMMUNITY_HOSTS.has(host)) {
    return 'social_community';
  }
  for (const socialHost of SOCIAL_COMMUNITY_HOSTS) {
    if (host.endsWith(`.${socialHost}`)) {
      return 'social_community';
    }
  }
  return 'referral';
}

export function isOriginAllowed(
  originHeader: string | undefined | null,
  refererHeader: string | undefined | null,
  allowedOrigins: string[]
): boolean {
  if (!allowedOrigins || allowedOrigins.length === 0) {
    return true;
  }

  const candidateRaw = originHeader?.trim() || refererHeader?.trim() || '';
  if (!candidateRaw) {
    return false;
  }

  let parsedCandidate: URL;
  try {
    parsedCandidate = new URL(candidateRaw);
  } catch {
    return false;
  }

  const candidateOrigin = parsedCandidate.origin.toLowerCase();
  const candidateHost = parsedCandidate.hostname.toLowerCase();

  for (const rawAllowed of allowedOrigins) {
    const rule = rawAllowed.trim().toLowerCase();
    if (!rule) continue;

    if (rule === '*') {
      return true;
    }

    // Full origin rule (e.g. https://app.example.com or http://localhost:3000)
    if (rule.startsWith('http://') || rule.startsWith('https://')) {
      try {
        const parsedRule = new URL(rule);
        if (parsedRule.origin.toLowerCase() === candidateOrigin) {
          return true;
        }
      } catch {
        // Ignore malformed rule
      }
      continue;
    }

    // Wildcard subdomain rule (e.g. *.example.com)
    if (rule.startsWith('*.')) {
      const suffix = rule.slice(2);
      if (suffix && (candidateHost === suffix || candidateHost.endsWith(`.${suffix}`))) {
        return true;
      }
      continue;
    }

    // Plain hostname rule (e.g. example.com)
    if (candidateHost === rule) {
      return true;
    }
  }

  return false;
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

export function normalizeDeviceType(raw: unknown): DeviceType | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const lower = raw.trim().toLowerCase() as DeviceType;
  return VALID_DEVICE_TYPES.has(lower) ? lower : null;
}

export function normalizeArch(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const lower = raw.trim().toLowerCase();
  if (!lower) {
    return null;
  }
  if (lower === 'x86_64' || lower === 'amd64') return 'x64';
  if (lower === 'aarch64') return 'arm64';
  return lower.slice(0, 32);
}

export function normalizeDurationMs(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return null;
  }
  const rounded = Math.round(raw);
  if (rounded <= 0 || rounded > 86_400_000) {
    return null;
  }
  return rounded;
}

function extractUtmFromRawUrl(rawUrl: unknown): {
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
} {
  if (typeof rawUrl !== 'string' || !rawUrl.includes('?')) {
    return { utm_source: null, utm_medium: null, utm_campaign: null };
  }
  try {
    const parsed = /^https?:\/\//i.test(rawUrl.trim())
      ? new URL(rawUrl.trim())
      : new URL(
          rawUrl.trim().startsWith('/') ? rawUrl.trim() : `/${rawUrl.trim()}`,
          'https://local.invalid'
        );
    const getParam = (name: string) => {
      const val = parsed.searchParams.get(name)?.trim();
      return val ? val.slice(0, 128) : null;
    };
    return {
      utm_source: getParam('utm_source'),
      utm_medium: getParam('utm_medium'),
      utm_campaign: getParam('utm_campaign'),
    };
  } catch {
    return { utm_source: null, utm_medium: null, utm_campaign: null };
  }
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
  const rawUrlValue = mergedTop.url ?? mergedTop.path;
  const { path: urlPath, host: urlHost } = normalizeUrlPath(rawUrlValue);
  const urlUtm = extractUtmFromRawUrl(rawUrlValue);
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
    sdk_version: asCleanString(mergedTop.sdk_version ?? baseProps.sdk_version, 64),
    os: asCleanString(mergedTop.os, 64),
    browser: asCleanString(mergedTop.browser, 64),
    arch: normalizeArch(mergedTop.arch),
    device_type: normalizeDeviceType(mergedTop.device_type),
    country: asCleanString(mergedTop.country, 32),
    url: urlPath,
    referer: cleanReferer(mergedTop.referer ?? mergedTop.referrer, ownHost),
    utm_source: asCleanString(mergedTop.utm_source, 128) ?? urlUtm.utm_source,
    utm_medium: asCleanString(mergedTop.utm_medium, 128) ?? urlUtm.utm_medium,
    utm_campaign: asCleanString(mergedTop.utm_campaign, 128) ?? urlUtm.utm_campaign,
    duration_ms: normalizeDurationMs(mergedTop.duration_ms),
    session_id: asCleanString(mergedTop.session_id, 128),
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
