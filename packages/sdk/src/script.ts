import { buildIngestUrl, pickEnv } from './runtime.js';
import type { ScriptConfig, ScriptConfigOptions } from './types.js';

export type { ScriptConfig, ScriptConfigOptions };

function resolveScriptSrc(baseUrl: string | undefined, scriptPath: string): string | null {
  const trimmedPath = scriptPath.trim() || '/t.js';

  if (/^https?:\/\//i.test(trimmedPath)) {
    try {
      const parsed = new URL(trimmedPath);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString();
      }
      return null;
    } catch {
      return null;
    }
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

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Returns standard `<script defer ...>` props for 1-line SSR integration in Next.js, Nuxt, SvelteKit, etc.
 * Returns `null` when disabled or when required `url` / `appKey` is missing or invalid.
 */
export function getScriptConfig(options: ScriptConfigOptions = {}): ScriptConfig | null {
  if (options.enabled === false) {
    return null;
  }

  const url =
    options.url !== undefined
      ? options.url.trim()
      : pickEnv(
          'LITEPULSE_URL',
          'NEXT_PUBLIC_LITEPULSE_URL',
          'NUXT_PUBLIC_LITEPULSE_URL',
          'PUBLIC_LITEPULSE_URL',
          'VITE_LITEPULSE_URL'
        );
  const appKey =
    options.appKey !== undefined
      ? options.appKey.trim()
      : pickEnv(
          'LITEPULSE_KEY',
          'NEXT_PUBLIC_LITEPULSE_KEY',
          'NUXT_PUBLIC_LITEPULSE_KEY',
          'PUBLIC_LITEPULSE_KEY',
          'VITE_LITEPULSE_KEY'
        );

  if (!appKey) {
    return null;
  }

  const scriptPath = options.scriptPath?.trim() || '/t.js';
  const rawApiUrl = options.apiUrl?.trim();
  const explicitApiUrl = rawApiUrl ? (buildIngestUrl(rawApiUrl) ?? rawApiUrl) : undefined;

  let src: string | null;
  let dataApi: string | undefined = explicitApiUrl;

  if (options.localScript === true) {
    const derivedApiUrl = explicitApiUrl ?? (url ? buildIngestUrl(url) : null);
    if (!derivedApiUrl) {
      return null;
    }
    src =
      /^https?:\/\//i.test(scriptPath) || scriptPath.startsWith('/')
        ? scriptPath
        : `/${scriptPath}`;
    dataApi = derivedApiUrl;
  } else {
    const isSelfHostedLocalScript =
      Boolean(explicitApiUrl) &&
      ((options.url === undefined && Boolean(options.scriptPath?.trim().startsWith('/'))) ||
        (!url && scriptPath.startsWith('/')));
    src = isSelfHostedLocalScript ? scriptPath : resolveScriptSrc(url, scriptPath);
  }

  if (!src) {
    return null;
  }

  const config: ScriptConfig = {
    src,
    defer: true,
    'data-key': appKey,
  };

  if (dataApi) {
    config['data-api'] = dataApi;
  }
  if (options.hash === true) {
    config['data-hash'] = 'true';
  }
  if (options.auto === false) {
    config['data-auto'] = 'false';
  }
  if (options.trackErrors === true) {
    config['data-track-errors'] = 'true';
  }

  return config;
}

/**
 * Builds an HTML `<script defer ...></script>` tag string for SSR templates.
 * Returns an empty string when disabled or when required `url` / `appKey` is missing or invalid.
 */
export function buildScriptTag(options: ScriptConfigOptions = {}): string {
  const config = getScriptConfig(options);
  if (!config) {
    return '';
  }

  const parts: string[] = [
    '<script defer',
    `src="${escapeHtmlAttr(config.src)}"`,
    `data-key="${escapeHtmlAttr(config['data-key'])}"`,
  ];

  if (config['data-api']) {
    parts.push(`data-api="${escapeHtmlAttr(config['data-api'])}"`);
  }
  if (config['data-hash']) {
    parts.push('data-hash="true"');
  }
  if (config['data-auto']) {
    parts.push('data-auto="false"');
  }
  if (config['data-track-errors']) {
    parts.push('data-track-errors="true"');
  }

  return `${parts.join(' ')}></script>`;
}
