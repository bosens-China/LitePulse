import { readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import {
  type HtmlTagDescriptor,
  type IndexHtmlTransformContext,
  loadEnv,
  type Plugin,
  type ResolvedConfig,
} from 'vite';
import {
  isHtmlPayload,
  joinViteBase,
  type LitePulseViteOptions,
  normalizeApiUrl,
  PLUGIN_VERSION,
  resolveScriptConfig,
} from './shared.js';
import {
  buildVirtualInitModule,
  RESOLVED_VIRTUAL_MODULE_ID,
  VIRTUAL_MODULE_ID,
} from './virtualModule.js';

export type { LitePulseViteOptions };
export { PLUGIN_VERSION };

export type DetectedFramework =
  'astro' | 'sveltekit' | 'nuxt' | 'vitepress' | 'react' | 'vue' | 'svelte' | 'solid' | 'vanilla';

export interface DetectFrameworkInput {
  plugins?: ReadonlyArray<{ name?: string } | null | undefined>;
  root?: string;
}

const DEFAULT_BUNDLE_TIMEOUT_MS = 3000;
const DEFAULT_BUNDLE_FILE_NAME = 'litepulse.js';

function detectFrameworkFromPlugins(
  plugins: ReadonlyArray<{ name?: string } | null | undefined> | undefined
): DetectedFramework | null {
  if (!plugins || plugins.length === 0) {
    return null;
  }
  const names = plugins
    .map((p) => (p && typeof p.name === 'string' ? p.name.toLowerCase() : ''))
    .filter(Boolean);

  if (
    names.some((name) => name === 'astro' || name.startsWith('astro:') || name.startsWith('astro-'))
  ) {
    return 'astro';
  }
  if (
    names.some((name) => name.includes('sveltekit') || name.startsWith('vite-plugin-sveltekit'))
  ) {
    return 'sveltekit';
  }
  if (names.some((name) => name === 'nuxt' || name.startsWith('nuxt:'))) {
    return 'nuxt';
  }
  if (names.some((name) => name === 'vitepress' || name.startsWith('vitepress:'))) {
    return 'vitepress';
  }
  if (
    names.some(
      (name) =>
        name.startsWith('vite:react') ||
        name.includes('plugin-react') ||
        name.includes('react-refresh') ||
        name.includes('react-swc')
    )
  ) {
    return 'react';
  }
  if (names.some((name) => name.startsWith('vite:vue') || name.includes('plugin-vue'))) {
    return 'vue';
  }
  if (names.some((name) => name.includes('vite-plugin-svelte') || name.startsWith('svelte'))) {
    return 'svelte';
  }
  if (names.some((name) => name.includes('vite-plugin-solid') || name === 'solid')) {
    return 'solid';
  }
  return null;
}

function detectFrameworkFromPackageJson(root: string | undefined): DetectedFramework | null {
  if (!root) {
    return null;
  }
  try {
    const raw = readFileSync(join(root, 'package.json'), 'utf8');
    const pkg = JSON.parse(raw) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const allDeps = {
      ...(pkg.dependencies ?? {}),
      ...(pkg.devDependencies ?? {}),
    };
    if ('astro' in allDeps) return 'astro';
    if ('@sveltejs/kit' in allDeps) return 'sveltekit';
    if ('nuxt' in allDeps) return 'nuxt';
    if ('vitepress' in allDeps) return 'vitepress';
    if ('react' in allDeps || 'react-dom' in allDeps) return 'react';
    if ('vue' in allDeps) return 'vue';
    if ('svelte' in allDeps) return 'svelte';
    if ('solid-js' in allDeps) return 'solid';
  } catch {
    // Missing or unreadable package.json
  }
  return null;
}

/**
 * Detects the active frontend framework from Vite's resolved plugins or root `package.json`.
 * SPA frameworks (React/Vue/Svelte/Solid) automatically rely on `/t.js` history/hash tracking
 * without requiring manual router hooks.
 */
export function detectFramework(config?: DetectFrameworkInput): DetectedFramework {
  return (
    detectFrameworkFromPlugins(config?.plugins) ??
    detectFrameworkFromPackageJson(config?.root) ??
    'vanilla'
  );
}

function extractAttrValue(tag: string, attrName: string): string | undefined {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = tag.match(re);
  if (!match) {
    return undefined;
  }
  return match[1] ?? match[2] ?? match[3];
}

function hasExistingTrackerScript(html: string, scriptSrc: string, appKey: string): boolean {
  if (html.includes('window.__litepulse_loaded')) {
    return true;
  }
  const scriptTags = html.match(/<script\b[^>]*>/gi);
  if (!scriptTags) {
    return false;
  }
  return scriptTags.some((tag) => {
    const src = extractAttrValue(tag, 'src');
    if (src && src === scriptSrc) {
      return true;
    }
    const key = extractAttrValue(tag, 'data-key');
    if (key && key === appKey) {
      return true;
    }
    return false;
  });
}

function safeLoadViteEnv(config: ResolvedConfig): Record<string, string | undefined> {
  const merged: Record<string, string | undefined> = {
    ...((config.env ?? {}) as Record<string, string | undefined>),
  };
  const envDir = config.envDir || config.root;
  const mode = config.mode || 'production';
  if (envDir) {
    try {
      const loaded = loadEnv(mode, envDir, '');
      Object.assign(merged, loaded);
    } catch {
      // Ignore if loadEnv cannot read directory (e.g. mocked config in unit tests)
    }
  }
  return merged;
}

function createTimeoutSignal(timeoutMs: number): {
  signal: AbortSignal | undefined;
  cleanup: () => void;
} {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    try {
      return { signal: AbortSignal.timeout(timeoutMs), cleanup: () => {} };
    } catch {
      // Fallback below
    }
  }
  if (typeof AbortController !== 'undefined') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
    return { signal: controller.signal, cleanup: () => clearTimeout(timer) };
  }
  return { signal: undefined, cleanup: () => {} };
}

async function fetchTrackerScriptWithCache(params: {
  remoteUrl: string;
  timeoutMs: number;
  cacheFile: string;
}): Promise<{ source?: string; fromCache: boolean; error?: string }> {
  const { remoteUrl, timeoutMs, cacheFile } = params;
  const { signal, cleanup } = createTimeoutSignal(timeoutMs);

  let fetchError: string | undefined;
  try {
    const res = await globalThis.fetch(remoteUrl, {
      method: 'GET',
      headers: { Accept: 'application/javascript, text/javascript, */*' },
      signal,
    });
    if (res.status !== 200) {
      fetchError = `HTTP ${res.status}`;
    } else {
      const contentType = res.headers.get('content-type') ?? '';
      const text = await res.text();
      if (!text.trim()) {
        fetchError = 'empty response';
      } else if (isHtmlPayload(text, contentType)) {
        fetchError = `unexpected HTML response (${contentType || 'unknown'})`;
      } else {
        // Best-effort cache write
        try {
          await mkdir(resolve(cacheFile, '..'), { recursive: true });
          await writeFile(cacheFile, text, 'utf8');
        } catch {
          // Ignore cache write errors on read-only filesystems
        }
        return { source: text, fromCache: false };
      }
    }
  } catch (err) {
    fetchError = err instanceof Error ? err.message : String(err);
  } finally {
    cleanup();
  }

  // Fallback to local cache
  try {
    const cached = await readFile(cacheFile, 'utf8');
    if (cached.trim() && !isHtmlPayload(cached, '')) {
      return { source: cached, fromCache: true, error: fetchError };
    }
  } catch {
    // No usable cache file
  }

  return { fromCache: false, error: fetchError };
}

export function litepulse(options: LitePulseViteOptions = {}): Plugin {
  let command: 'build' | 'serve' | undefined;
  let viteRoot: string | undefined;
  let viteBase = '/';
  let viteEnv: Record<string, string | undefined> = {};
  let detectedFramework: DetectedFramework = 'vanilla';
  let warnedMissingConfig = false;
  let warnedFrameworkAdapter = false;
  let bundledSource: string | null = null;
  let bundledFallbackRemote = false;

  const isEnabled = (ctx?: IndexHtmlTransformContext): boolean => {
    if (typeof options.enabled === 'boolean') {
      return options.enabled;
    }
    if (command !== undefined) {
      return command === 'build';
    }
    return !ctx?.server;
  };

  const bundleFileName =
    (options.bundleScriptFileName?.trim() || DEFAULT_BUNDLE_FILE_NAME).replace(/^\/+/, '') ||
    DEFAULT_BUNDLE_FILE_NAME;

  const getCacheFilePath = (): string => {
    const baseDir = options.cacheDir
      ? resolve(viteRoot || process.cwd(), options.cacheDir)
      : resolve(viteRoot || process.cwd(), 'node_modules', '.cache', 'litepulse');
    return join(baseDir, 't.js');
  };

  return {
    name: 'litepulse',

    configResolved(config: ResolvedConfig) {
      command = config.command;
      viteRoot = config.root;
      viteBase = config.base || '/';
      viteEnv = safeLoadViteEnv(config);
      detectedFramework = detectFramework(config);
      warnedMissingConfig = false;
      warnedFrameworkAdapter = false;
      bundledSource = null;
      bundledFallbackRemote = false;

      if (isEnabled() && !warnedFrameworkAdapter) {
        if (detectedFramework === 'astro') {
          warnedFrameworkAdapter = true;
          console.warn(
            '[litepulse] Astro detected. For Astro SSG and SSR, prefer importing `litepulseAstro` from "@litepulse/vite/astro" in astro.config.* so all pages are injected automatically.'
          );
        } else if (
          detectedFramework === 'sveltekit' ||
          detectedFramework === 'nuxt' ||
          detectedFramework === 'vitepress'
        ) {
          warnedFrameworkAdapter = true;
          console.warn(
            `[litepulse] ${detectedFramework} detected. Meta-frameworks often bypass Vite's transformIndexHtml hook; prefer \`getScriptConfig\` / \`buildScriptTag\` from "@litepulse/sdk/ssr" in your app head/layout config.`
          );
        }
      }
    },

    resolveId(id: string) {
      if (id === VIRTUAL_MODULE_ID) {
        return RESOLVED_VIRTUAL_MODULE_ID;
      }
      return undefined;
    },

    load(id: string) {
      if (id !== RESOLVED_VIRTUAL_MODULE_ID) {
        return undefined;
      }
      if (!isEnabled() || options.inject !== 'module') {
        return 'export {};\n';
      }
      const resolved = resolveScriptConfig(options, viteEnv);
      if (!resolved.ok) {
        if (!warnedMissingConfig) {
          warnedMissingConfig = true;
          console.warn(`[litepulse] Skipping module injection: ${resolved.reason}.`);
        }
        return 'export {};\n';
      }
      const ingestApiUrl =
        resolved.dataApi ?? (resolved.url ? normalizeApiUrl(resolved.url) : undefined);
      if (!ingestApiUrl) {
        if (!warnedMissingConfig) {
          warnedMissingConfig = true;
          console.warn(
            '[litepulse] Skipping module injection: missing url/apiUrl for ingest endpoint.'
          );
        }
        return 'export {};\n';
      }
      return buildVirtualInitModule({
        apiUrl: ingestApiUrl,
        appKey: resolved.appKey,
        auto: options.auto,
        hash: options.hash,
        trackErrors: options.trackErrors,
        pluginVersion: PLUGIN_VERSION,
      });
    },

    async buildStart() {
      warnedMissingConfig = false;
      bundledSource = null;
      bundledFallbackRemote = false;

      if (
        !isEnabled() ||
        command !== 'build' ||
        options.inject === 'module' ||
        options.bundleScript !== true
      ) {
        return;
      }

      const resolved = resolveScriptConfig(options, viteEnv);
      if (!resolved.ok) {
        if (!warnedMissingConfig) {
          warnedMissingConfig = true;
          console.warn(`[litepulse] Skipping tracker bundle: ${resolved.reason}.`);
        }
        return;
      }

      const remoteUrl =
        resolved.remoteScriptSrc ??
        (resolved.scriptSrc.startsWith('http') ? resolved.scriptSrc : undefined);
      if (!remoteUrl) {
        if (!warnedMissingConfig) {
          warnedMissingConfig = true;
          console.warn(
            '[litepulse] Skipping tracker bundle: missing remote url for fetching /t.js.'
          );
        }
        return;
      }

      const timeoutMs =
        typeof options.bundleScriptTimeoutMs === 'number' &&
        Number.isFinite(options.bundleScriptTimeoutMs) &&
        options.bundleScriptTimeoutMs > 0
          ? Math.floor(options.bundleScriptTimeoutMs)
          : DEFAULT_BUNDLE_TIMEOUT_MS;

      const cacheFile = getCacheFilePath();
      const fetched = await fetchTrackerScriptWithCache({
        remoteUrl,
        timeoutMs,
        cacheFile,
      });

      if (fetched.source) {
        bundledSource = fetched.source;
        if (fetched.fromCache) {
          console.warn(
            `[litepulse] Failed to fetch ${remoteUrl} (${fetched.error ?? 'unknown error'}); using cached script from ${cacheFile}.`
          );
        }
      } else {
        bundledFallbackRemote = true;
        console.warn(
          `[litepulse] Failed to fetch ${remoteUrl} (${fetched.error ?? 'unknown error'}) and no cache found; falling back to remote script tag.`
        );
      }
    },

    generateBundle() {
      if (
        !isEnabled() ||
        options.inject === 'module' ||
        options.bundleScript !== true ||
        !bundledSource
      ) {
        return;
      }
      this.emitFile({
        type: 'asset',
        fileName: bundleFileName,
        source: bundledSource,
      });
    },

    transformIndexHtml: {
      // Root-relative local/bundled classic scripts inject in `post` to avoid Vite's non-module bundling warning
      order:
        options.inject !== 'module' &&
        (options.bundleScript === true || options.localScript === true || Boolean(options.apiUrl))
          ? 'post'
          : 'pre',
      handler(html: string, ctx: IndexHtmlTransformContext) {
        if (!isEnabled(ctx)) {
          return undefined;
        }

        const resolved = resolveScriptConfig(options, viteEnv);
        if (!resolved.ok) {
          if (!warnedMissingConfig) {
            warnedMissingConfig = true;
            console.warn(`[litepulse] Skipping tracker injection: ${resolved.reason}.`);
          }
          return undefined;
        }

        if (options.inject === 'module') {
          const ingestApiUrl =
            resolved.dataApi ?? (resolved.url ? normalizeApiUrl(resolved.url) : undefined);
          if (!ingestApiUrl) {
            if (!warnedMissingConfig) {
              warnedMissingConfig = true;
              console.warn(
                '[litepulse] Skipping module injection: missing url/apiUrl for ingest endpoint.'
              );
            }
            return undefined;
          }
          if (
            html.includes(VIRTUAL_MODULE_ID) ||
            hasExistingTrackerScript(html, resolved.scriptSrc, resolved.appKey)
          ) {
            return undefined;
          }
          return {
            html,
            tags: [
              {
                tag: 'script',
                attrs: { type: 'module' },
                children: `import '${VIRTUAL_MODULE_ID}';`,
                injectTo: 'body',
              },
            ],
          };
        }

        let scriptSrc = resolved.scriptSrc;
        let dataApi = resolved.dataApi;

        if (options.bundleScript === true) {
          if (bundledSource) {
            scriptSrc = joinViteBase(viteBase, bundleFileName);
            dataApi =
              resolved.dataApi ?? (resolved.url ? normalizeApiUrl(resolved.url) : undefined);
          } else if (bundledFallbackRemote && resolved.remoteScriptSrc) {
            scriptSrc = resolved.remoteScriptSrc;
          }
        }

        if (hasExistingTrackerScript(html, scriptSrc, resolved.appKey)) {
          return undefined;
        }

        const attrs: Record<string, string | boolean> = {
          defer: true,
          src: scriptSrc,
          'data-key': resolved.appKey,
        };

        if (dataApi) {
          attrs['data-api'] = dataApi;
        }
        if (options.hash === true) {
          attrs['data-hash'] = 'true';
        }
        if (options.auto === false) {
          attrs['data-auto'] = 'false';
        }
        if (options.trackErrors === true) {
          attrs['data-track-errors'] = 'true';
        }

        const tag: HtmlTagDescriptor = {
          tag: 'script',
          attrs,
          injectTo: 'head',
        };

        return {
          html,
          tags: [tag],
        };
      },
    },
  };
}

export default litepulse;
