import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  build as viteBuild,
  type HtmlTagDescriptor,
  type IndexHtmlTransformContext,
  type Plugin,
  type ResolvedConfig,
} from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import astroDefaultExport, { litepulseAstro } from './astro.js';
import defaultExport, { detectFramework, litepulse, PLUGIN_VERSION } from './index.js';

type TransformResult = { html: string; tags: HtmlTagDescriptor[] } | undefined;

function createContext(
  overrides: Partial<IndexHtmlTransformContext> = {}
): IndexHtmlTransformContext {
  return {
    path: '/index.html',
    filename: '/app/index.html',
    ...overrides,
  };
}

function runConfigResolved(
  plugin: Plugin,
  command: 'build' | 'serve',
  env: Record<string, string> = {},
  extra: Partial<ResolvedConfig> = {}
): void {
  const hook = plugin.configResolved;
  if (typeof hook === 'function') {
    hook.call({} as never, { command, env, plugins: [], ...extra } as unknown as ResolvedConfig);
  }
}

function runTransform(
  plugin: Plugin,
  html: string,
  ctx: IndexHtmlTransformContext = createContext()
): TransformResult {
  const hook = plugin.transformIndexHtml;
  if (!hook || typeof hook === 'function') {
    throw new Error('Expected object form transformIndexHtml hook');
  }
  expect(hook.order === 'pre' || hook.order === 'post').toBe(true);
  return hook.handler.call({} as never, html, ctx) as TransformResult;
}

const SAMPLE_HTML = '<!doctype html><html><head><title>App</title></head><body></body></html>';

describe('@litepulse/vite', () => {
  const originalEnv = { ...process.env };
  const tempDirs: string[] = [];

  beforeEach(() => {
    delete process.env.LITEPULSE_URL;
    delete process.env.VITE_LITEPULSE_URL;
    delete process.env.PUBLIC_LITEPULSE_URL;
    delete process.env.LITEPULSE_KEY;
    delete process.env.VITE_LITEPULSE_KEY;
    delete process.env.PUBLIC_LITEPULSE_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
    for (const dir of tempDirs.splice(0, tempDirs.length)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exports default and named litepulse plugin and reads version dynamically from package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      version: string;
    };
    expect(defaultExport).toBe(litepulse);
    expect(PLUGIN_VERSION).toBe(pkg.version);
  });

  it('injects tracker script tag into <head> during build', () => {
    const plugin = litepulse({
      url: 'https://stats.example.com/',
      appKey: 'lp_test_123',
    });
    runConfigResolved(plugin, 'build');

    const result = runTransform(plugin, SAMPLE_HTML);
    expect(result).toBeDefined();
    expect(result?.tags).toEqual([
      {
        tag: 'script',
        injectTo: 'head',
        attrs: {
          defer: true,
          src: 'https://stats.example.com/t.js',
          'data-key': 'lp_test_123',
        },
      },
    ]);
  });

  it('skips injection by default in serve (dev) mode without warning', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const plugin = litepulse({
      url: 'https://stats.example.com',
      appKey: 'lp_test_123',
    });
    runConfigResolved(plugin, 'serve');

    const result = runTransform(plugin, SAMPLE_HTML);
    expect(result).toBeUndefined();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('allows explicit enabled: true in serve mode and enabled: false in build mode', () => {
    const enabledInDev = litepulse({
      url: 'https://stats.example.com',
      appKey: 'lp_dev',
      enabled: true,
    });
    runConfigResolved(enabledInDev, 'serve');
    expect(runTransform(enabledInDev, SAMPLE_HTML)?.tags).toHaveLength(1);

    const disabledInBuild = litepulse({
      url: 'https://stats.example.com',
      appKey: 'lp_prod',
      enabled: false,
    });
    runConfigResolved(disabledInBuild, 'build');
    expect(runTransform(disabledInBuild, SAMPLE_HTML)).toBeUndefined();
  });

  it('falls back to LITEPULSE_* and VITE_LITEPULSE_* environment variables', () => {
    process.env.LITEPULSE_URL = 'https://env.example.com';
    process.env.LITEPULSE_KEY = 'lp_env_key';

    const pluginFromProcess = litepulse();
    runConfigResolved(pluginFromProcess, 'build');
    expect(runTransform(pluginFromProcess, SAMPLE_HTML)?.tags[0]?.attrs).toMatchObject({
      src: 'https://env.example.com/t.js',
      'data-key': 'lp_env_key',
    });

    delete process.env.LITEPULSE_URL;
    delete process.env.LITEPULSE_KEY;

    const pluginFromViteEnv = litepulse();
    runConfigResolved(pluginFromViteEnv, 'build', {
      VITE_LITEPULSE_URL: 'https://vite-env.example.com/sub/',
      VITE_LITEPULSE_KEY: 'lp_vite_key',
    });
    expect(runTransform(pluginFromViteEnv, SAMPLE_HTML)?.tags[0]?.attrs).toMatchObject({
      src: 'https://vite-env.example.com/sub/t.js',
      'data-key': 'lp_vite_key',
    });
  });

  it('supports optional data-hash, data-auto, data-track-errors, and custom scriptPath', () => {
    const plugin = litepulse({
      url: 'https://stats.example.com',
      appKey: 'lp_opts',
      hash: true,
      auto: false,
      trackErrors: true,
      scriptPath: 'custom/tracker.js',
    });
    runConfigResolved(plugin, 'build');

    const result = runTransform(plugin, SAMPLE_HTML);
    expect(result?.tags[0]?.attrs).toEqual({
      defer: true,
      src: 'https://stats.example.com/custom/tracker.js',
      'data-key': 'lp_opts',
      'data-hash': 'true',
      'data-auto': 'false',
      'data-track-errors': 'true',
    });
  });

  it('is idempotent for matching LitePulse script tags without blocking unrelated data-key scripts', () => {
    const plugin = litepulse({
      url: 'https://stats.example.com',
      appKey: 'lp_idem',
    });
    runConfigResolved(plugin, 'build');

    const htmlWithExistingKey =
      '<!doctype html><html><head><script defer src="https://stats.example.com/t.js" data-key="lp_idem"></script></head><body></body></html>';
    expect(runTransform(plugin, htmlWithExistingKey)).toBeUndefined();

    const htmlWithExistingSrc =
      '<!doctype html><html><head><script defer src="https://stats.example.com/t.js"></script></head><body></body></html>';
    expect(runTransform(plugin, htmlWithExistingSrc)).toBeUndefined();

    const htmlWithThirdPartyDataKey =
      '<!doctype html><html><head><script defer src="https://cdn.other.com/widget.js" data-key="other_vendor_key"></script></head><body></body></html>';
    expect(runTransform(plugin, htmlWithThirdPartyDataKey)?.tags).toHaveLength(1);
  });

  it('loads non-prefixed LITEPULSE_URL and LITEPULSE_KEY from .env file during Vite build', () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'lp-vite-env-'));
    tempDirs.push(rootDir);
    writeFileSync(
      join(rootDir, '.env'),
      'LITEPULSE_URL=https://dotenv.example.com\nLITEPULSE_KEY=lp_dotenv_key\n'
    );

    const plugin = litepulse();
    runConfigResolved(plugin, 'build', {}, { root: rootDir, envDir: rootDir, mode: 'production' });
    expect(runTransform(plugin, SAMPLE_HTML)?.tags[0]?.attrs).toMatchObject({
      src: 'https://dotenv.example.com/t.js',
      'data-key': 'lp_dotenv_key',
    });
  });

  it('supports self-hosted local scriptPath paired with normalized apiUrl', () => {
    const plugin = litepulse({
      appKey: 'lp_self_hosted',
      scriptPath: '/t.js',
      apiUrl: 'https://stats.example.com',
    });
    runConfigResolved(plugin, 'build');
    expect(runTransform(plugin, SAMPLE_HTML)?.tags[0]?.attrs).toEqual({
      defer: true,
      src: '/t.js',
      'data-key': 'lp_self_hosted',
      'data-api': 'https://stats.example.com/api/v1/ingest',
    });
  });

  it('supports localScript: true deriving data-api from url or LITEPULSE_URL', () => {
    process.env.LITEPULSE_URL = 'https://env-local.example.com/';
    const envPlugin = litepulse({
      appKey: 'lp_local_env',
      localScript: true,
    });
    runConfigResolved(envPlugin, 'build');
    expect(runTransform(envPlugin, SAMPLE_HTML)?.tags[0]?.attrs).toEqual({
      defer: true,
      src: '/t.js',
      'data-key': 'lp_local_env',
      'data-api': 'https://env-local.example.com/api/v1/ingest',
    });

    const explicitPlugin = litepulse({
      url: 'https://explicit.example.com',
      appKey: 'lp_local_custom',
      localScript: true,
      scriptPath: 'static/lp.js',
    });
    runConfigResolved(explicitPlugin, 'build');
    expect(runTransform(explicitPlugin, SAMPLE_HTML)?.tags[0]?.attrs).toEqual({
      defer: true,
      src: '/static/lp.js',
      'data-key': 'lp_local_custom',
      'data-api': 'https://explicit.example.com/api/v1/ingest',
    });
  });

  it('bundles /t.js into dist/ honoring config.base, caches locally, and falls back gracefully', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'lp-vite-bundle-'));
    tempDirs.push(rootDir);
    const cacheFile = join(rootDir, 'node_modules', '.cache', 'litepulse', 't.js');
    const mockTrackerJs = '/* litepulse tracker */(function(){window.__litepulse_loaded=true;})();';

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(mockTrackerJs, {
        status: 200,
        headers: { 'Content-Type': 'application/javascript' },
      })
    );

    const plugin = litepulse({
      url: 'https://stats.example.com',
      appKey: 'lp_bundle_key',
      bundleScript: true,
      bundleScriptTimeoutMs: 500,
    });
    runConfigResolved(plugin, 'build', {}, { root: rootDir, base: '/HangOrLa/' });

    const buildStartHook = plugin.buildStart;
    if (typeof buildStartHook !== 'function') throw new Error('Expected buildStart hook');
    await buildStartHook.call({} as never, {} as never);

    // Asset emitted into dist/ with default filename litepulse.js
    const emitFile = vi.fn();
    const generateBundleHook = plugin.generateBundle;
    if (typeof generateBundleHook !== 'function') throw new Error('Expected generateBundle hook');
    generateBundleHook.call({ emitFile } as never, {} as never, {} as never, false);
    expect(emitFile).toHaveBeenCalledWith({
      type: 'asset',
      fileName: 'litepulse.js',
      source: mockTrackerJs,
    });

    // HTML injects subpath-aware src and data-api
    expect(runTransform(plugin, SAMPLE_HTML)?.tags[0]?.attrs).toEqual({
      defer: true,
      src: '/HangOrLa/litepulse.js',
      'data-key': 'lp_bundle_key',
      'data-api': 'https://stats.example.com/api/v1/ingest',
    });
    expect(readFileSync(cacheFile, 'utf8')).toBe(mockTrackerJs);

    // Timeout/failure with warm cache emits cached script and warns concisely
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    fetchSpy.mockRejectedValueOnce(new Error('network timeout'));
    await buildStartHook.call({} as never, {} as never);
    emitFile.mockClear();
    generateBundleHook.call({ emitFile } as never, {} as never, {} as never, false);
    expect(emitFile).toHaveBeenCalledWith({
      type: 'asset',
      fileName: 'litepulse.js',
      source: mockTrackerJs,
    });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[0]).toContain('cached');

    // Cold cache + HTML fallback response -> rejects HTML and falls back to remote script tag
    const coldRoot = mkdtempSync(join(tmpdir(), 'lp-vite-cold-'));
    tempDirs.push(coldRoot);
    warnSpy.mockClear();
    fetchSpy.mockResolvedValueOnce(
      new Response('<!doctype html><html><body>404</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      })
    );
    const coldPlugin = litepulse({
      url: 'https://stats.example.com',
      appKey: 'lp_cold_key',
      bundleScript: true,
    });
    runConfigResolved(coldPlugin, 'build', {}, { root: coldRoot, base: '/HangOrLa/' });
    const coldBuildStart = coldPlugin.buildStart;
    if (typeof coldBuildStart !== 'function') throw new Error('Expected buildStart hook');
    await coldBuildStart.call({} as never, {} as never);

    emitFile.mockClear();
    const coldGenBundle = coldPlugin.generateBundle;
    if (typeof coldGenBundle !== 'function') throw new Error('Expected generateBundle hook');
    coldGenBundle.call({ emitFile } as never, {} as never, {} as never, false);
    expect(emitFile).not.toHaveBeenCalled();

    expect(runTransform(coldPlugin, SAMPLE_HTML)?.tags[0]?.attrs).toEqual({
      defer: true,
      src: 'https://stats.example.com/t.js',
      'data-key': 'lp_cold_key',
    });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[0]).toContain('falling back to remote');

    // Dev/serve mode skips fetch completely
    fetchSpy.mockClear();
    const devPlugin = litepulse({
      url: 'https://stats.example.com',
      appKey: 'lp_dev_key',
      bundleScript: true,
    });
    runConfigResolved(devPlugin, 'serve', {}, { root: coldRoot });
    const devBuildStart = devPlugin.buildStart;
    if (typeof devBuildStart !== 'function') throw new Error('Expected buildStart hook');
    await devBuildStart.call({} as never, {} as never);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('warns concisely once and never crashes when url or appKey is missing or invalid', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const missingPlugin = litepulse();
    runConfigResolved(missingPlugin, 'build');
    expect(runTransform(missingPlugin, SAMPLE_HTML)).toBeUndefined();
    expect(runTransform(missingPlugin, SAMPLE_HTML)).toBeUndefined();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[0]).toContain('[litepulse]');

    warnSpy.mockClear();

    const invalidUrlPlugin = litepulse({
      url: 'not-a-valid-url',
      appKey: 'lp_invalid',
    });
    runConfigResolved(invalidUrlPlugin, 'build');
    expect(runTransform(invalidUrlPlugin, SAMPLE_HTML)).toBeUndefined();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[0]).toContain('invalid url');
  });

  it('infers serve mode from ctx.server when configResolved was not invoked', () => {
    const plugin = litepulse({
      url: 'https://stats.example.com',
      appKey: 'lp_fallback',
    });

    const devCtx = createContext({ server: {} as IndexHtmlTransformContext['server'] });
    expect(runTransform(plugin, SAMPLE_HTML, devCtx)).toBeUndefined();
    expect(runTransform(plugin, SAMPLE_HTML, createContext())?.tags).toHaveLength(1);
  });

  it('detects React, Vue, Astro, Svelte, Solid, and Vanilla from Vite plugins or root package.json', () => {
    expect(detectFramework({ plugins: [{ name: 'vite:react-babel' }] })).toBe('react');
    expect(detectFramework({ plugins: [{ name: 'vite:vue' }] })).toBe('vue');
    expect(detectFramework({ plugins: [{ name: 'astro:build' }] })).toBe('astro');
    expect(detectFramework({ plugins: [{ name: 'vite-plugin-svelte' }] })).toBe('svelte');
    expect(detectFramework({ plugins: [{ name: 'vite-plugin-solid' }] })).toBe('solid');
    expect(detectFramework({ plugins: [] })).toBe('vanilla');

    const rootDir = mkdtempSync(join(tmpdir(), 'lp-vite-fw-'));
    tempDirs.push(rootDir);
    writeFileSync(
      join(rootDir, 'package.json'),
      JSON.stringify({ dependencies: { vue: '^3.5.0' } })
    );
    expect(detectFramework({ plugins: [], root: rootDir })).toBe('vue');
  });

  it('advises @litepulse/vite/astro for Astro and @litepulse/sdk/ssr for SvelteKit/Nuxt/VitePress', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const astroPlugin = litepulse({
      url: 'https://stats.example.com',
      appKey: 'lp_astro_warn',
    });
    runConfigResolved(astroPlugin, 'build', {}, { plugins: [{ name: 'astro:build' }] as never });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[0]).toContain('@litepulse/vite/astro');

    warnSpy.mockClear();
    const svelteKitPlugin = litepulse({
      url: 'https://stats.example.com',
      appKey: 'lp_sk_warn',
    });
    runConfigResolved(
      svelteKitPlugin,
      'build',
      {},
      { plugins: [{ name: 'vite-plugin-sveltekit-setup' }] as never }
    );
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[0]).toContain('@litepulse/sdk/ssr');
  });

  it('supports inject: "module" with real vite.build(), tree-shaking disabled features, and skipping serve', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'lp-vite-mod-'));
    tempDirs.push(rootDir);
    writeFileSync(
      join(rootDir, 'index.html'),
      '<!doctype html><html><head><title>Mod</title></head><body><div id="app"></div><script type="module" src="/main.js"></script></body></html>'
    );
    writeFileSync(join(rootDir, 'main.js'), 'document.getElementById("app").textContent = "ok";\n');

    // Default: trackErrors: false, hash: false
    const pluginMin = litepulse({
      url: 'https://stats.example.com',
      appKey: 'lp_mod_key',
      inject: 'module',
    });

    await viteBuild({
      root: rootDir,
      logLevel: 'silent',
      plugins: [pluginMin],
      build: { outDir: 'dist-min', emptyOutDir: true, minify: false },
    });

    const minHtml = readFileSync(join(rootDir, 'dist-min', 'index.html'), 'utf8');
    expect(minHtml).not.toContain('/t.js');
    expect(minHtml).not.toContain('virtual:litepulse/init');

    const minAssetsDir = join(rootDir, 'dist-min', 'assets');
    const minJs = readdirSync(minAssetsDir)
      .filter((f) => f.endsWith('.js'))
      .map((f) => readFileSync(join(minAssetsDir, f), 'utf8'))
      .join('\n');
    expect(minJs).toContain('https://stats.example.com/api/v1/ingest');
    expect(minJs).toContain('lp_mod_key');
    expect(minJs).toContain('__litepulse_loaded');
    expect(minJs).toContain('$pageview');
    expect(minJs).toContain('$pageleave');
    // Global error listeners & hash listener omitted when disabled; trackError API remains mounted
    expect(minJs).not.toContain('unhandledrejection');
    expect(minJs).toContain('trackError');
    expect(minJs).not.toContain('hashchange');
    // Zero cross-framework coupling
    expect(minJs).not.toContain('react');
    expect(minJs).not.toContain('vue');

    // Enabled: trackErrors: true, hash: true
    await viteBuild({
      root: rootDir,
      logLevel: 'silent',
      plugins: [
        litepulse({
          url: 'https://stats.example.com',
          appKey: 'lp_mod_full',
          inject: 'module',
          trackErrors: true,
          hash: true,
        }),
      ],
      build: { outDir: 'dist-full', emptyOutDir: true, minify: false },
    });

    const fullAssetsDir = join(rootDir, 'dist-full', 'assets');
    const fullJs = readdirSync(fullAssetsDir)
      .filter((f) => f.endsWith('.js'))
      .map((f) => readFileSync(join(fullAssetsDir, f), 'utf8'))
      .join('\n');
    expect(fullJs).toContain('unhandledrejection');
    expect(fullJs).toContain('trackError');
    expect(fullJs).toContain('hashchange');

    // Real vite.build() with bundleScript: true emits dist/litepulse.js with ZERO non-module Vite warnings
    const bundleRoot = mkdtempSync(join(tmpdir(), 'lp-vite-bundle-warn-'));
    tempDirs.push(bundleRoot);
    writeFileSync(
      join(bundleRoot, 'index.html'),
      '<!doctype html><html><head><title>BundleWarn</title></head><body><script type="module" src="/main.js"></script></body></html>'
    );
    writeFileSync(join(bundleRoot, 'main.js'), 'console.log("ok");\n');
    const viteWarnings: string[] = [];
    const fetchStub = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('(function(){window.__lp_real=1;})();', { status: 200 }));
    await viteBuild({
      root: bundleRoot,
      customLogger: {
        info() {},
        warn(msg) {
          viteWarnings.push(msg);
        },
        warnOnce(msg) {
          viteWarnings.push(msg);
        },
        error() {},
        clearScreen() {},
        hasErrorLogged: () => false,
        hasWarned: false,
      },
      plugins: [
        litepulse({
          url: 'https://stats.example.com',
          appKey: 'lp_bundle_nowarn',
          bundleScript: true,
        }),
      ],
      build: { outDir: 'dist', emptyOutDir: true, minify: false },
    });
    fetchStub.mockRestore();
    expect(viteWarnings.join('\n')).not.toContain('can\'t be bundled without type="module"');
    expect(readFileSync(join(bundleRoot, 'dist', 'index.html'), 'utf8')).toContain(
      'src="/litepulse.js"'
    );
    expect(readFileSync(join(bundleRoot, 'dist', 'litepulse.js'), 'utf8')).toContain(
      'window.__lp_real=1'
    );

    // serve mode skips injection
    const devPlugin = litepulse({
      url: 'https://stats.example.com',
      appKey: 'lp_mod_dev',
      inject: 'module',
    });
    runConfigResolved(devPlugin, 'serve');
    expect(runTransform(devPlugin, SAMPLE_HTML)).toBeUndefined();

    // serve mode with explicit enabled:true + bundleScript:true falls back to remote script (avoids 404)
    const devBundlePlugin = litepulse({
      url: 'https://stats.example.com',
      appKey: 'lp_dev_bundle',
      enabled: true,
      bundleScript: true,
    });
    runConfigResolved(devBundlePlugin, 'serve');
    if (typeof devBundlePlugin.buildStart === 'function') {
      await devBundlePlugin.buildStart.call({} as never, {} as never);
    }
    const devBundleResult = runTransform(devBundlePlugin, SAMPLE_HTML);
    expect(devBundleResult?.tags).toEqual([
      expect.objectContaining({
        attrs: expect.objectContaining({ src: 'https://stats.example.com/t.js' }),
      }),
    ]);
  });
});

describe('@litepulse/vite/astro', () => {
  const originalEnv = { ...process.env };
  const tempDirs: string[] = [];

  beforeEach(() => {
    delete process.env.LITEPULSE_URL;
    delete process.env.VITE_LITEPULSE_URL;
    delete process.env.PUBLIC_LITEPULSE_URL;
    delete process.env.LITEPULSE_KEY;
    delete process.env.VITE_LITEPULSE_KEY;
    delete process.env.PUBLIC_LITEPULSE_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
    for (const dir of tempDirs.splice(0, tempDirs.length)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exports default and named litepulseAstro integration and injects tightened head-inline loader on build', () => {
    expect(astroDefaultExport).toBe(litepulseAstro);
    const integration = litepulseAstro({
      url: 'https://stats.example.com/',
      appKey: 'lp_astro_ssr',
      apiUrl: 'https://stats.example.com',
      hash: true,
      auto: false,
      trackErrors: true,
    });
    expect(integration.name).toBe('@litepulse/vite/astro');

    const injectScript = vi.fn();
    integration.hooks['astro:config:setup']({
      command: 'build',
      injectScript,
    });

    expect(injectScript).toHaveBeenCalledTimes(1);
    const [stage, code] = injectScript.mock.calls[0] as [string, string];
    expect(stage).toBe('head-inline');
    expect(code).toContain('window.__litepulse_loaded');
    expect(code).toContain('lp_astro_ssr');
    expect(code).not.toContain('querySelector("script[data-key]")');
    expect(code).toContain('"https://stats.example.com/t.js"');
    expect(code).toContain('https://stats.example.com/api/v1/ingest');
    expect(code).toContain('data-hash');
    expect(code).toContain('data-auto');
    expect(code).toContain('data-track-errors');
  });

  it('loads PUBLIC_LITEPULSE_* / LITEPULSE_* from .env files under config.root on Astro build', () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'lp-astro-env-'));
    tempDirs.push(rootDir);
    writeFileSync(
      join(rootDir, '.env.production'),
      'PUBLIC_LITEPULSE_URL="https://astro-dotenv.example.com"\nLITEPULSE_KEY=lp_astro_dotenv\n'
    );

    const integration = litepulseAstro();
    const injectScript = vi.fn();
    integration.hooks['astro:config:setup']({
      command: 'build',
      config: { root: new URL(`file://${rootDir}/`) },
      injectScript,
    });

    expect(injectScript).toHaveBeenCalledTimes(1);
    expect(injectScript.mock.calls[0]?.[1]).toContain('https://astro-dotenv.example.com/t.js');
    expect(injectScript.mock.calls[0]?.[1]).toContain('lp_astro_dotenv');
  });

  it('supports localScript: true on Astro integration deriving data-api from url', () => {
    const integration = litepulseAstro({
      url: 'https://stats.example.com',
      appKey: 'lp_astro_local',
      localScript: true,
    });
    const injectScript = vi.fn();
    integration.hooks['astro:config:setup']({
      command: 'build',
      injectScript,
    });

    expect(injectScript).toHaveBeenCalledTimes(1);
    const code = injectScript.mock.calls[0]?.[1] as string;
    expect(code).toContain('s.src="/t.js"');
    expect(code).toContain('https://stats.example.com/api/v1/ingest');
    expect(code).toContain('lp_astro_local');
  });

  it('skips injection in Astro dev mode by default and respects PUBLIC_LITEPULSE_* env vars', () => {
    process.env.PUBLIC_LITEPULSE_URL = 'https://astro.example.com';
    process.env.PUBLIC_LITEPULSE_KEY = 'lp_public_key';

    const integration = litepulseAstro();
    const injectScript = vi.fn();
    const warn = vi.fn();

    integration.hooks['astro:config:setup']({
      command: 'dev',
      injectScript,
      logger: { warn },
    });
    expect(injectScript).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();

    integration.hooks['astro:config:setup']({
      command: 'build',
      injectScript,
      logger: { warn },
    });
    expect(injectScript).toHaveBeenCalledTimes(1);
    expect(injectScript.mock.calls[0]?.[1]).toContain('https://astro.example.com/t.js');
    expect(injectScript.mock.calls[0]?.[1]).toContain('lp_public_key');
  });

  it('warns via Astro logger and never throws when config is missing', () => {
    const integration = litepulseAstro();
    const injectScript = vi.fn();
    const warn = vi.fn();

    integration.hooks['astro:config:setup']({
      command: 'build',
      injectScript,
      logger: { warn },
    });

    expect(injectScript).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain('[litepulse]');
  });
});
