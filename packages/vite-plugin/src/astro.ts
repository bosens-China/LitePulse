import {
  type LitePulseViteOptions,
  loadDotEnvFiles,
  PLUGIN_VERSION,
  resolveScriptConfig,
} from './shared.js';

export type LitePulseAstroOptions = LitePulseViteOptions;
export { PLUGIN_VERSION };

export type AstroInjectedScriptStage = 'head-inline' | 'before-hydration' | 'page' | 'page-ssr';

export interface AstroConfigSetupParams {
  command: 'dev' | 'build' | 'preview' | 'sync';
  config?: {
    root?: URL | string;
    mode?: string;
  };
  injectScript: (stage: AstroInjectedScriptStage, content: string) => void;
  logger?: {
    info?: (message: string) => void;
    warn?: (message: string) => void;
  };
}

export interface AstroIntegrationLike {
  name: string;
  hooks: {
    'astro:config:setup': (params: AstroConfigSetupParams) => void;
  };
}

function buildHeadInlineLoader(params: {
  scriptSrc: string;
  appKey: string;
  apiUrl?: string;
  hash?: boolean;
  auto?: boolean;
  trackErrors?: boolean;
}): string {
  const srcJson = JSON.stringify(params.scriptSrc);
  const keyJson = JSON.stringify(params.appKey);
  const selector = `script[src=${srcJson}],script[data-key=${keyJson}]`;

  const lines: string[] = [
    '(function(){',
    'if(typeof document==="undefined")return;',
    'if(window.__litepulse_loaded)return;',
    `if(document.querySelector(${JSON.stringify(selector)}))return;`,
    'var s=document.createElement("script");',
    's.defer=true;',
    `s.src=${srcJson};`,
    `s.setAttribute("data-key",${keyJson});`,
  ];

  if (params.apiUrl) {
    lines.push(`s.setAttribute("data-api",${JSON.stringify(params.apiUrl)});`);
  }
  if (params.hash === true) {
    lines.push('s.setAttribute("data-hash","true");');
  }
  if (params.auto === false) {
    lines.push('s.setAttribute("data-auto","false");');
  }
  if (params.trackErrors === true) {
    lines.push('s.setAttribute("data-track-errors","true");');
  }

  lines.push('(document.head||document.documentElement).appendChild(s);');
  lines.push('})();');
  return lines.join('');
}

/**
 * Astro integration adapter supporting both Astro SSG and Astro SSR without modifying Layout files.
 * Injects an idempotent head-inline loader during `astro build` (disabled in `dev` by default).
 */
export function litepulseAstro(options: LitePulseAstroOptions = {}): AstroIntegrationLike {
  return {
    name: '@litepulse/vite/astro',
    hooks: {
      'astro:config:setup'({ command, config, injectScript, logger }) {
        const enabled =
          typeof options.enabled === 'boolean' ? options.enabled : command === 'build';

        if (!enabled) {
          return;
        }

        const warn = (msg: string) => {
          if (typeof logger?.warn === 'function') {
            logger.warn(msg);
          } else {
            console.warn(msg);
          }
        };

        const mode = config?.mode ?? (command === 'build' ? 'production' : 'development');
        const dotEnv = loadDotEnvFiles(config?.root, mode);
        const resolved = resolveScriptConfig(options, dotEnv);

        if (!resolved.ok) {
          warn(`[litepulse] Skipping Astro injection: ${resolved.reason}.`);
          return;
        }

        const loaderCode = buildHeadInlineLoader({
          scriptSrc: resolved.scriptSrc,
          appKey: resolved.appKey,
          apiUrl: resolved.dataApi,
          hash: options.hash,
          auto: options.auto,
          trackErrors: options.trackErrors,
        });

        injectScript('head-inline', loaderCode);
      },
    },
  };
}

export default litepulseAstro;
