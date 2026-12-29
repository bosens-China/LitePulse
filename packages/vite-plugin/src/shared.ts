import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface LitePulseViteOptions {
  /** LitePulse server origin (e.g. "https://stats.example.com"). Falls back to LITEPULSE_URL / VITE_LITEPULSE_URL / PUBLIC_LITEPULSE_URL. */
  url?: string;
  /** Project app key (e.g. "lp_xxx"). Falls back to LITEPULSE_KEY / VITE_LITEPULSE_KEY / PUBLIC_LITEPULSE_KEY. */
  appKey?: string;
  /** Enable or disable injection. Defaults to enabled in `build` only and disabled in `serve` (dev). */
  enabled?: boolean;
  /** Injection mode: `'script'` (default `<head>` tag) or `'module'` (Vite virtual module bundled into JS graph with tree shaking). */
  inject?: 'script' | 'module';
  /** Enable hash-based route tracking (`data-hash="true"`). */
  hash?: boolean;
  /** Enable automatic pageview tracking. Set `false` to emit `data-auto="false"`. */
  auto?: boolean;
  /** Enable uncaught error tracking (`data-track-errors="true"`). */
  trackErrors?: boolean;
  /** Tracker script path relative to `url`, full URL, or local path (e.g. `"/t.js"`) when paired with `localScript: true` or `apiUrl`. Defaults to `"/t.js"`. */
  scriptPath?: string;
  /** Self-host `/t.js` locally: emits `src: scriptPath` (default `"/t.js"`) and auto-derives `data-api` from `apiUrl` or `url` / `LITEPULSE_URL`. */
  localScript?: boolean;
  /** Custom ingest API origin or endpoint (`data-api`), auto-appends `/api/v1/ingest` if bare origin. */
  apiUrl?: string;
  /** Fetch `${url}${scriptPath}` at build time (3s timeout -> local cache -> remote fallback) and emit it into `dist/`. Build-only. */
  bundleScript?: boolean;
  /** Timeout in ms when fetching remote `/t.js` for `bundleScript: true`. Defaults to `3000`. */
  bundleScriptTimeoutMs?: number;
  /** Asset file name emitted into `dist/` when `bundleScript: true`. Defaults to `"litepulse.js"`. */
  bundleScriptFileName?: string;
  /** Cache directory for `bundleScript: true` fallback. Defaults to `node_modules/.cache/litepulse` under Vite root. */
  cacheDir?: string;
}

function readPackageVersion(): string {
  try {
    const raw = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    const parsed = JSON.parse(raw) as { version?: unknown };
    if (typeof parsed.version === 'string' && parsed.version.trim()) {
      return parsed.version.trim();
    }
  } catch {
    // Ignore filesystem errors in bundled environments
  }
  return '0.0.0';
}

export const PLUGIN_VERSION = readPackageVersion();

export function pickNonEmpty(...values: Array<string | undefined>): string | undefined {
  for (const value of values) {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed) {
        return trimmed;
      }
    }
  }
  return undefined;
}

export function normalizeApiUrl(rawApiUrl: string | undefined): string | undefined {
  if (!rawApiUrl) {
    return undefined;
  }
  const trimmed = rawApiUrl.trim();
  if (!trimmed) {
    return undefined;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return undefined;
    }
    const cleanBase = trimmed.replace(/\/+$/, '');
    return cleanBase.endsWith('/api/v1/ingest') ? cleanBase : `${cleanBase}/api/v1/ingest`;
  } catch {
    return undefined;
  }
}

export function buildScriptSrc(
  baseUrl: string | undefined,
  scriptPath: string,
  options: { allowLocalRelative?: boolean } = {}
): string | null {
  const trimmedPath = scriptPath.trim() || '/t.js';
  if (/^https?:\/\//i.test(trimmedPath)) {
    try {
      const parsedScript = new URL(trimmedPath);
      if (parsedScript.protocol === 'http:' || parsedScript.protocol === 'https:') {
        return parsedScript.toString();
      }
      return null;
    } catch {
      return null;
    }
  }

  if (options.allowLocalRelative) {
    return trimmedPath.startsWith('/') ? trimmedPath : `/${trimmedPath}`;
  }

  if (!baseUrl) {
    return null;
  }

  let parsedBase: URL;
  try {
    parsedBase = new URL(baseUrl);
  } catch {
    return null;
  }

  if (parsedBase.protocol !== 'http:' && parsedBase.protocol !== 'https:') {
    return null;
  }

  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanPath = trimmedPath.startsWith('/') ? trimmedPath : `/${trimmedPath}`;
  return `${cleanBase}${cleanPath}`;
}

export function joinViteBase(base: string | undefined, fileName: string): string {
  const cleanFile = fileName.replace(/^\/+/, '') || 'litepulse.js';
  if (!base || base === '/') {
    return `/${cleanFile}`;
  }
  if (base === './') {
    return `./${cleanFile}`;
  }
  const cleanBase = base.endsWith('/') ? base : `${base}/`;
  return `${cleanBase}${cleanFile}`;
}

export function isHtmlPayload(content: string, contentType: string): boolean {
  const lowerType = contentType.toLowerCase();
  const trimmedStart = content.trimStart().toLowerCase();
  return (
    lowerType.includes('text/html') ||
    trimmedStart.startsWith('<!doctype') ||
    trimmedStart.startsWith('<html')
  );
}

export function resolveEnvConfig(
  options: Pick<LitePulseViteOptions, 'url' | 'appKey'>,
  extraEnv: Record<string, string | undefined> = {}
): { url?: string; appKey?: string } {
  const procEnv = typeof process !== 'undefined' && process.env ? process.env : {};
  const url =
    options.url !== undefined
      ? options.url.trim() || undefined
      : pickNonEmpty(
          procEnv.LITEPULSE_URL,
          extraEnv.LITEPULSE_URL,
          procEnv.VITE_LITEPULSE_URL,
          extraEnv.VITE_LITEPULSE_URL,
          procEnv.PUBLIC_LITEPULSE_URL,
          extraEnv.PUBLIC_LITEPULSE_URL
        );
  const appKey =
    options.appKey !== undefined
      ? options.appKey.trim() || undefined
      : pickNonEmpty(
          procEnv.LITEPULSE_KEY,
          extraEnv.LITEPULSE_KEY,
          procEnv.VITE_LITEPULSE_KEY,
          extraEnv.VITE_LITEPULSE_KEY,
          procEnv.PUBLIC_LITEPULSE_KEY,
          extraEnv.PUBLIC_LITEPULSE_KEY
        );
  return { url, appKey };
}

export function resolveScriptConfig(
  options: LitePulseViteOptions,
  extraEnv: Record<string, string | undefined> = {}
):
  | {
      ok: true;
      scriptSrc: string;
      appKey: string;
      dataApi?: string;
      url?: string;
      remoteScriptSrc?: string;
    }
  | { ok: false; reason: string } {
  const { url, appKey } = resolveEnvConfig(options, extraEnv);
  const explicitApiUrl = options.apiUrl ? normalizeApiUrl(options.apiUrl) : undefined;
  if (options.apiUrl && !explicitApiUrl) {
    return { ok: false, reason: `invalid apiUrl "${options.apiUrl}"` };
  }

  const scriptPath = options.scriptPath?.trim() || '/t.js';
  const remoteScriptSrc = url ? (buildScriptSrc(url, scriptPath) ?? undefined) : undefined;

  if (options.localScript === true) {
    const derivedApiUrl = explicitApiUrl ?? (url ? normalizeApiUrl(url) : undefined);
    const missing: string[] = [];
    if (!derivedApiUrl) {
      missing.push('url/apiUrl (LITEPULSE_URL / VITE_LITEPULSE_URL / PUBLIC_LITEPULSE_URL)');
    }
    if (!appKey) {
      missing.push('appKey (LITEPULSE_KEY / VITE_LITEPULSE_KEY / PUBLIC_LITEPULSE_KEY)');
    }
    if (missing.length > 0) {
      return { ok: false, reason: `missing ${missing.join(' and ')}` };
    }
    const localSrc = buildScriptSrc(undefined, scriptPath, { allowLocalRelative: true });
    if (!localSrc) {
      return { ok: false, reason: `invalid scriptPath "${scriptPath}"` };
    }
    return {
      ok: true,
      scriptSrc: localSrc,
      appKey: appKey!,
      dataApi: derivedApiUrl,
      url,
      remoteScriptSrc,
    };
  }

  const isSelfHostedLocal =
    Boolean(explicitApiUrl) &&
    ((options.url === undefined && Boolean(options.scriptPath?.trim().startsWith('/'))) ||
      (!url && scriptPath.startsWith('/')));

  if (!appKey || (!url && !isSelfHostedLocal)) {
    const missing: string[] = [];
    if (!url && !isSelfHostedLocal) {
      missing.push('url (LITEPULSE_URL / VITE_LITEPULSE_URL / PUBLIC_LITEPULSE_URL)');
    }
    if (!appKey) {
      missing.push('appKey (LITEPULSE_KEY / VITE_LITEPULSE_KEY / PUBLIC_LITEPULSE_KEY)');
    }
    return { ok: false, reason: `missing ${missing.join(' and ')}` };
  }

  const scriptSrc = buildScriptSrc(url, scriptPath, { allowLocalRelative: isSelfHostedLocal });
  if (!scriptSrc) {
    return { ok: false, reason: `invalid url "${url}"` };
  }

  return {
    ok: true,
    scriptSrc,
    appKey,
    dataApi: explicitApiUrl,
    url,
    remoteScriptSrc,
  };
}

export function parseDotEnv(content: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const stripped = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eqIndex = stripped.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = stripped.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      continue;
    }
    let val = stripped.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      const quote = val[0];
      val = val.slice(1, -1);
      if (quote === '"') {
        val = val.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      }
    } else {
      const commentIdx = val.indexOf(' #');
      if (commentIdx >= 0) {
        val = val.slice(0, commentIdx).trim();
      }
    }
    out[key] = val;
  }
  return out;
}

export function loadDotEnvFiles(
  root: string | URL | undefined,
  mode = 'production'
): Record<string, string> {
  if (!root) {
    return {};
  }
  let rootDir: string;
  try {
    if (root instanceof URL) {
      rootDir = fileURLToPath(root);
    } else if (root.startsWith('file:')) {
      rootDir = fileURLToPath(root);
    } else {
      rootDir = root;
    }
  } catch {
    return {};
  }

  const files = ['.env', '.env.local', `.env.${mode}`, `.env.${mode}.local`];
  const merged: Record<string, string> = {};
  for (const filename of files) {
    try {
      const content = readFileSync(join(rootDir, filename), 'utf8');
      Object.assign(merged, parseDotEnv(content));
    } catch {
      // Missing or unreadable env file
    }
  }
  return merged;
}
