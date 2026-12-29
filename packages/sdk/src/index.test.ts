import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runCli } from './cli.js';
import { createBrowserTracker as createBrowserFromSubpath } from './browser.js';
import {
  createClient as createClientFromSubpath,
  reportPulse as reportPulseFromSubpath,
  sendBatch as sendBatchFromSubpath,
  sendEvent as sendEventFromSubpath,
} from './node.js';
import {
  buildScriptTag as buildScriptTagFromSubpath,
  getScriptConfig as getScriptConfigFromSubpath,
} from './ssr.js';
import {
  buildScriptTag,
  createBrowserTracker,
  createClient,
  getScriptConfig,
  getSdkVersion,
  reportPulse,
  sendBatch,
  sendEvent,
} from './index.js';

function createOkResponse(status = 202): Response {
  return new Response(JSON.stringify({ accepted: 1 }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('@litepulse/sdk', () => {
  const originalEnv = { ...process.env };
  const tempDirs: string[] = [];

  beforeEach(() => {
    delete process.env.LITEPULSE_URL;
    delete process.env.LITEPULSE_KEY;
    delete process.env.NEXT_PUBLIC_LITEPULSE_URL;
    delete process.env.NEXT_PUBLIC_LITEPULSE_KEY;
    delete process.env.DO_NOT_TRACK;
    delete process.env.CI;
    delete process.env.LITEPULSE_DISABLED;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
    vi.useRealTimers();
    for (const dir of tempDirs.splice(0, tempDirs.length)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reads sdk_version from build-time generated constant and auto-populates os & arch', async () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      version: string;
    };
    expect(getSdkVersion()).toBe(pkg.version);

    const fetchMock = vi.fn().mockResolvedValue(createOkResponse());
    await reportPulse('cli.init', {
      url: 'https://stats.example.com/',
      appKey: 'lp_cli_key',
      platform: 'cli',
      appVersion: '2.3.4',
      props: { template: 'vite' },
      fetch: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [endpoint, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(endpoint).toBe('https://stats.example.com/api/v1/ingest');
    expect(init.method).toBe('POST');

    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.app_key).toBe('lp_cli_key');
    expect(body.platform).toBe('cli');
    expect(body.app_version).toBe('2.3.4');
    expect(body.sdk_version).toBe(pkg.version);
    expect(typeof body.os).toBe('string');
    expect(typeof body.arch).toBe('string');
    expect(body.events).toEqual([
      expect.objectContaining({
        event: 'cli.init',
        props: { template: 'vite' },
      }),
    ]);
  });

  it('supports object-style reportPulse and env fallbacks', async () => {
    process.env.LITEPULSE_URL = 'https://env.example.com';
    process.env.LITEPULSE_KEY = 'lp_env_key';

    const fetchMock = vi.fn().mockResolvedValue(createOkResponse());
    await reportPulse({
      event: 'server.billing.paid',
      platform: 'server',
      userId: 'usr_42',
      headers: { 'X-Internal-Source': 'billing-worker' },
      props: { amount: 2900 },
      fetch: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.headers).toMatchObject({
      'Content-Type': 'application/json',
      'X-Internal-Source': 'billing-worker',
    });

    const body = JSON.parse(String(init.body)) as {
      app_key: string;
      platform: string;
      events: Array<{ event: string; user_id?: string; props?: Record<string, unknown> }>;
    };
    expect(body.app_key).toBe('lp_env_key');
    expect(body.platform).toBe('server');
    expect(body.events[0]?.user_id).toBe('usr_42');
    expect(body.events[0]?.props).toEqual({ amount: 2900 });
  });

  it('skips sending when DO_NOT_TRACK=1, CI=true, or LITEPULSE_DISABLED=1 by default', async () => {
    const fetchMock = vi.fn().mockResolvedValue(createOkResponse());

    process.env.DO_NOT_TRACK = '1';
    await reportPulse('cli.dnt', {
      url: 'https://stats.example.com',
      appKey: 'lp_key',
      fetch: fetchMock,
    });
    expect(fetchMock).not.toHaveBeenCalled();

    delete process.env.DO_NOT_TRACK;
    process.env.CI = 'true';
    await reportPulse('cli.ci', {
      url: 'https://stats.example.com',
      appKey: 'lp_key',
      fetch: fetchMock,
    });
    expect(fetchMock).not.toHaveBeenCalled();

    delete process.env.CI;
    process.env.LITEPULSE_DISABLED = '1';
    await reportPulse('cli.disabled', {
      url: 'https://stats.example.com',
      appKey: 'lp_key',
      fetch: fetchMock,
    });
    expect(fetchMock).not.toHaveBeenCalled();

    // Explicit opt-out of DNT/CI check
    await reportPulse('cli.force', {
      url: 'https://stats.example.com',
      appKey: 'lp_key',
      respectDoNotTrack: false,
      fetch: fetchMock,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('batches events up to batchSize and flushes via unref() timer without blocking CLI exit', async () => {
    const unrefSpy = vi.fn();
    const origSetTimeout = globalThis.setTimeout;
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
      fn: (...args: unknown[]) => void,
      ms?: number
    ) => {
      const handle = origSetTimeout(fn, ms);
      const origUnref = handle.unref.bind(handle);
      return Object.assign(handle, {
        unref: () => {
          unrefSpy();
          return origUnref();
        },
      });
    }) as typeof setTimeout);

    const fetchMock = vi.fn().mockResolvedValue(createOkResponse());
    const client = createClient({
      url: 'https://stats.example.com',
      appKey: 'lp_batch',
      platform: 'cli',
      batchSize: 3,
      flushIntervalMs: 10_000,
      fetch: fetchMock,
    });

    client.track('step.1');
    expect(unrefSpy).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();

    client.track('step.2');
    expect(fetchMock).not.toHaveBeenCalled();

    // Reaching batchSize triggers immediate flush
    client.track('step.3');
    await client.flush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body)) as {
      events: Array<{ event: string }>;
    };
    expect(body.events.map((e) => e.event)).toEqual(['step.1', 'step.2', 'step.3']);

    await client.close();
    setTimeoutSpy.mockRestore();
  });

  it('supports identify() updating userId and sending $identify with traits', async () => {
    const fetchMock = vi.fn().mockResolvedValue(createOkResponse());
    const client = createClient({
      url: 'https://stats.example.com',
      appKey: 'lp_identify',
      platform: 'desktop',
      batchSize: 10,
      flushIntervalMs: 0,
      fetch: fetchMock,
    });

    client.identify('user_99', { plan: 'pro' });
    client.track('feature.used', { name: 'export' });
    await client.close();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body)) as {
      events: Array<{ event: string; user_id?: string; props?: Record<string, unknown> }>;
    };
    expect(body.events).toHaveLength(2);
    expect(body.events[0]).toMatchObject({
      event: '$identify',
      user_id: 'user_99',
      props: { plan: 'pro' },
    });
    expect(body.events[1]).toMatchObject({
      event: 'feature.used',
      user_id: 'user_99',
      props: { name: 'export' },
    });
  });

  it('swallows network errors, timeouts, and circular props without throwing', async () => {
    const slowFetch = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
        });
      });
    });

    const start = Date.now();
    await expect(
      reportPulse('cli.timeout', {
        url: 'https://stats.example.com',
        appKey: 'lp_timeout',
        platform: 'cli',
        timeoutMs: 30,
        fetch: slowFetch as unknown as typeof globalThis.fetch,
      })
    ).resolves.toBeUndefined();
    expect(Date.now() - start).toBeLessThan(500);
    expect(slowFetch).toHaveBeenCalledTimes(1);

    const failingFetch = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(
      reportPulse('cli.network_err', {
        url: 'https://stats.example.com',
        appKey: 'lp_err',
        fetch: failingFetch,
      })
    ).resolves.toBeUndefined();

    // Circular object should never crash track/flush
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    const okFetch = vi.fn().mockResolvedValue(createOkResponse());
    await expect(
      reportPulse('cli.circular', {
        url: 'https://stats.example.com',
        appKey: 'lp_circ',
        props: circular,
        fetch: okFetch,
      })
    ).resolves.toBeUndefined();
    expect(okFetch).not.toHaveBeenCalled();
  });

  it('trips permanent 410 circuit breaker when project telemetry is suspended', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ error: 'Project telemetry is suspended' }), { status: 410 })
      );

    const client = createClient({
      url: 'https://stats.example.com',
      appKey: 'lp_suspended',
      platform: 'server',
      batchSize: 10,
      flushIntervalMs: 0,
      fetch: fetchMock,
    });

    client.track('event.first');
    await client.flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Subsequent events & flushes must be silently dropped without calling fetch again
    client.track('event.second');
    client.track('event.third');
    await client.flush();
    await client.close();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('works seamlessly in Chrome Extension MV3 Service Worker environment (no process global)', async () => {
    vi.stubGlobal('process', undefined);
    vi.stubGlobal('navigator', {
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130.0.0.0',
      doNotTrack: null,
    });

    const fetchMock = vi.fn().mockResolvedValue(createOkResponse());
    const client = createClient({
      url: 'https://stats.example.com',
      appKey: 'lp_sw_key',
      platform: 'web',
      appVersion: '0.5.0',
      clientId: 'ext_install_abc',
      flushIntervalMs: 0,
      fetch: fetchMock,
    });

    client.track('extension.action_clicked', { tabCount: 4 });
    await client.close();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body)) as Record<
      string,
      unknown
    >;
    expect(body.app_key).toBe('lp_sw_key');
    expect(body.platform).toBe('web');
    expect(body.os).toBe('macOS');
    expect(body.sdk_version).toBe(getSdkVersion());
    expect(body.events).toEqual([
      expect.objectContaining({
        event: 'extension.action_clicked',
        client_id: 'ext_install_abc',
        props: { tabCount: 4 },
      }),
    ]);
  });

  it('exposes low-level sendEvent and sendBatch primitives with 100-event chunking', async () => {
    const fetchMock = vi.fn().mockResolvedValue(createOkResponse());

    const singleRes = await sendEvent(
      {
        url: 'https://stats.example.com',
        appKey: 'lp_low',
        platform: 'server',
        fetch: fetchMock,
      },
      { event: 'payment_succeeded', userId: 'u1', props: { amount: 99 } }
    );
    expect(singleRes).toEqual({ ok: true, status: 202, sentCount: 1, failedCount: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockClear();
    const many = Array.from({ length: 120 }, (_, i) => ({ event: `batch.${i}` }));
    const batchRes = await sendBatch(
      {
        url: 'https://stats.example.com',
        appKey: 'lp_low',
        platform: 'server',
        fetch: fetchMock,
      },
      many
    );
    expect(batchRes).toMatchObject({ ok: true, sentCount: 120, failedCount: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstBatch = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body)) as {
      events: unknown[];
    };
    const secondBatch = JSON.parse(String((fetchMock.mock.calls[1]?.[1] as RequestInit).body)) as {
      events: unknown[];
    };
    expect(firstBatch.events).toHaveLength(100);
    expect(secondBatch.events).toHaveLength(20);

    // Partial chunk failure must surface ok: false with accurate sentCount/failedCount
    const partialFetch = vi
      .fn()
      .mockResolvedValueOnce(new Response('Server Error', { status: 500 }))
      .mockResolvedValueOnce(createOkResponse());
    const partialRes = await sendBatch(
      {
        url: 'https://stats.example.com',
        appKey: 'lp_low',
        platform: 'server',
        fetch: partialFetch,
      },
      many
    );
    expect(partialRes).toMatchObject({ ok: false, sentCount: 20, failedCount: 100 });
  });

  it('builds Next.js/SSR script props and HTML tags via getScriptConfig and buildScriptTag', () => {
    process.env.NEXT_PUBLIC_LITEPULSE_URL = 'https://stats.example.com/';
    process.env.NEXT_PUBLIC_LITEPULSE_KEY = 'lp_next_123';

    expect(getScriptConfig({ hash: true, auto: false, trackErrors: true })).toEqual({
      src: 'https://stats.example.com/t.js',
      defer: true,
      'data-key': 'lp_next_123',
      'data-hash': 'true',
      'data-auto': 'false',
      'data-track-errors': 'true',
    });

    const tag = buildScriptTag({
      url: 'https://stats.example.com',
      appKey: 'lp_ssr',
      apiUrl: 'https://stats.example.com',
      scriptPath: '/t.js',
    });
    expect(tag).toBe(
      '<script defer src="https://stats.example.com/t.js" data-key="lp_ssr" data-api="https://stats.example.com/api/v1/ingest"></script>'
    );

    // enabled: false suppresses script config and tag generation
    expect(
      getScriptConfig({
        url: 'https://stats.example.com',
        appKey: 'lp_ssr',
        enabled: false,
      })
    ).toBeNull();
    expect(
      buildScriptTag({
        url: 'https://stats.example.com',
        appKey: 'lp_ssr',
        enabled: false,
      })
    ).toBe('');

    // localScript: true emits local src and auto-derives data-api from LITEPULSE_URL / url
    process.env.LITEPULSE_URL = 'https://env-local.example.com/';
    expect(
      getScriptConfig({
        appKey: 'lp_local_env',
        localScript: true,
      })
    ).toEqual({
      src: '/t.js',
      defer: true,
      'data-key': 'lp_local_env',
      'data-api': 'https://env-local.example.com/api/v1/ingest',
    });

    expect(
      buildScriptTag({
        url: 'https://explicit.example.com',
        appKey: 'lp_local_exp',
        localScript: true,
        scriptPath: 'assets/lp.js',
      })
    ).toBe(
      '<script defer src="/assets/lp.js" data-key="lp_local_exp" data-api="https://explicit.example.com/api/v1/ingest"></script>'
    );

    // localScript: true without any url or apiUrl returns null
    delete process.env.LITEPULSE_URL;
    delete process.env.NEXT_PUBLIC_LITEPULSE_URL;
    expect(
      getScriptConfig({
        appKey: 'lp_local_missing',
        localScript: true,
      })
    ).toBeNull();
  });

  it('exposes clean subpath entries ./browser, ./node, and ./ssr', () => {
    expect(createBrowserFromSubpath).toBe(createBrowserTracker);
    expect(createClientFromSubpath).toBe(createClient);
    expect(reportPulseFromSubpath).toBe(reportPulse);
    expect(sendEventFromSubpath).toBe(sendEvent);
    expect(sendBatchFromSubpath).toBe(sendBatch);
    expect(getScriptConfigFromSubpath).toBe(getScriptConfig);
    expect(buildScriptTagFromSubpath).toBe(buildScriptTag);

    // Self-hosted /t.js without explicit url preserves local scriptPath even when LITEPULSE_URL is set in env
    process.env.LITEPULSE_URL = 'https://env-ignored.example.com';
    expect(
      getScriptConfig({
        appKey: 'lp_local',
        scriptPath: '/t.js',
        apiUrl: 'https://stats.example.com/api/v1/ingest',
      })
    ).toEqual({
      src: '/t.js',
      defer: true,
      'data-key': 'lp_local',
      'data-api': 'https://stats.example.com/api/v1/ingest',
    });

    // Self-hosted /t.js with explicit empty url also preserves local scriptPath
    expect(
      getScriptConfig({
        url: '',
        appKey: 'lp_local',
        scriptPath: '/t.js',
        apiUrl: 'https://stats.example.com/api/v1/ingest',
      })
    ).toEqual({
      src: '/t.js',
      defer: true,
      'data-key': 'lp_local',
      'data-api': 'https://stats.example.com/api/v1/ingest',
    });
  });

  it('supports bundled createBrowserTracker with UTM persistence, session_id, $pageleave duration, and destroy()', () => {
    const winListeners = new Map<string, Set<(...args: unknown[]) => void>>();
    const docListeners = new Map<string, Set<(...args: unknown[]) => void>>();
    const sessionStore = new Map<string, string>();
    const mockLocation = {
      pathname: '/pricing',
      hash: '',
      search: '?utm_source=twitter&utm_campaign=launch',
      hostname: 'app.example.com',
    };
    const origPushState = vi.fn((_state: unknown, _title: string, nextUrl?: string) => {
      if (typeof nextUrl === 'string') {
        mockLocation.pathname = nextUrl;
        mockLocation.search = '';
      }
    });
    const mockDocument = {
      referrer: 'https://google.com/search?q=litepulse',
      visibilityState: 'visible',
      addEventListener: (type: string, fn: (...args: unknown[]) => void) => {
        if (!docListeners.has(type)) docListeners.set(type, new Set());
        docListeners.get(type)?.add(fn);
      },
      removeEventListener: (type: string, fn: (...args: unknown[]) => void) => {
        docListeners.get(type)?.delete(fn);
      },
    };
    const mockWindow = {
      location: mockLocation,
      document: mockDocument,
      navigator: { doNotTrack: null },
      history: { pushState: origPushState },
      sessionStorage: {
        getItem: (k: string) => sessionStore.get(k) ?? null,
        setItem: (k: string, v: string) => void sessionStore.set(k, v),
        removeItem: (k: string) => void sessionStore.delete(k),
      },
      addEventListener: (type: string, fn: (...args: unknown[]) => void) => {
        if (!winListeners.has(type)) winListeners.set(type, new Set());
        winListeners.get(type)?.add(fn);
      },
      removeEventListener: (type: string, fn: (...args: unknown[]) => void) => {
        winListeners.get(type)?.delete(fn);
      },
    };
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-29T10:00:00.000Z'));
    vi.stubGlobal('window', mockWindow);

    const fetchMock = vi.fn().mockResolvedValue(createOkResponse());
    const tracker = createBrowserTracker({
      url: 'https://stats.example.com',
      appKey: 'lp_browser',
      hash: true,
      fetch: fetchMock,
    });

    // Initial auto pageview with UTM, session_id, and sdk_version
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const firstPayload = JSON.parse(
      String((fetchMock.mock.calls[0]?.[1] as RequestInit).body)
    ) as Record<string, unknown>;
    expect(firstPayload).toMatchObject({
      app_key: 'lp_browser',
      event: '$pageview',
      platform: 'web',
      sdk_version: getSdkVersion(),
      url: '/pricing',
      utm_source: 'twitter',
      utm_campaign: 'launch',
    });
    expect(typeof firstPayload.session_id).toBe('string');
    const sessionId = firstPayload.session_id;

    // Advance visible time, then hide tab -> sends $pageleave with exact duration_ms
    vi.advanceTimersByTime(5000);
    mockDocument.visibilityState = 'hidden';
    for (const fn of docListeners.get('visibilitychange') ?? []) fn();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const leavePayload = JSON.parse(
      String((fetchMock.mock.calls[1]?.[1] as RequestInit).body)
    ) as Record<string, unknown>;
    expect(leavePayload).toMatchObject({
      event: '$pageleave',
      url: '/pricing',
      duration_ms: 5000,
      session_id: sessionId,
      utm_source: 'twitter',
    });

    // Returning and hiding again must NOT double-count earlier 5000ms
    mockDocument.visibilityState = 'visible';
    for (const fn of docListeners.get('visibilitychange') ?? []) fn();
    vi.advanceTimersByTime(2000);
    mockDocument.visibilityState = 'hidden';
    for (const fn of docListeners.get('visibilitychange') ?? []) fn();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const secondLeave = JSON.parse(
      String((fetchMock.mock.calls[2]?.[1] as RequestInit).body)
    ) as Record<string, unknown>;
    expect(secondLeave.duration_ms).toBe(2000);

    // SPA navigation via history.pushState keeps landing UTM & session_id even after search clears
    mockDocument.visibilityState = 'visible';
    mockWindow.history.pushState({}, '', '/checkout');
    const navPayload = JSON.parse(
      String((fetchMock.mock.calls[3]?.[1] as RequestInit).body)
    ) as Record<string, unknown>;
    expect(navPayload).toMatchObject({
      event: '$pageview',
      url: '/checkout',
      session_id: sessionId,
      utm_source: 'twitter',
      utm_campaign: 'launch',
    });

    // destroy() restores original history.pushState and detaches listeners
    tracker.destroy();
    expect(mockWindow.history.pushState).toBe(origPushState);
    expect(winListeners.get('popstate')?.size ?? 0).toBe(0);
    expect(winListeners.get('hashchange')?.size ?? 0).toBe(0);
    expect(winListeners.get('pagehide')?.size ?? 0).toBe(0);
    expect(docListeners.get('visibilitychange')?.size ?? 0).toBe(0);
  });

  it('runs CLI pull-script to download /t.js with --format json support', async () => {
    const workDir = mkdtempSync(join(tmpdir(), 'lp-sdk-cli-'));
    tempDirs.push(workDir);

    const outLines: string[] = [];
    const errLines: string[] = [];
    const mockScript = '(function(){console.log("litepulse");})();\n';
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(mockScript, {
        status: 200,
        headers: { 'Content-Type': 'application/javascript' },
      })
    );

    const exitCode = await runCli(
      [
        'pull-script',
        '--url',
        'https://stats.example.com/',
        '--out',
        'public/t.js',
        '--format',
        'json',
      ],
      {
        fetch: fetchMock,
        cwd: workDir,
        stdout: (line) => outLines.push(line),
        stderr: (line) => errLines.push(line),
      }
    );

    expect(exitCode).toBe(0);
    expect(errLines).toHaveLength(0);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://stats.example.com/t.js',
      expect.objectContaining({ method: 'GET' })
    );

    const json = JSON.parse(outLines[0] ?? '{}') as {
      ok: boolean;
      url: string;
      out: string;
      bytes: number;
      sha256: string;
    };
    expect(json.ok).toBe(true);
    expect(json.url).toBe('https://stats.example.com/t.js');
    expect(json.bytes).toBe(Buffer.byteLength(mockScript, 'utf8'));
    expect(json.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(readFileSync(join(workDir, 'public/t.js'), 'utf8')).toBe(mockScript);

    // Missing URL returns exit code 1 with structured JSON error
    outLines.length = 0;
    const missingCode = await runCli(['pull-script', '--format', 'json'], {
      fetch: fetchMock,
      cwd: workDir,
      stdout: (line) => outLines.push(line),
      stderr: (line) => errLines.push(line),
    });
    expect(missingCode).toBe(1);
    expect(JSON.parse(outLines[0] ?? '{}')).toMatchObject({ ok: false });

    // SPA HTML fallback must be rejected instead of overwriting public/t.js
    const htmlFetch = vi.fn().mockResolvedValue(
      new Response('<!doctype html><html><body>SPA</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
    );
    outLines.length = 0;
    const htmlCode = await runCli(
      [
        'pull-script',
        '--url',
        'https://spa.example.com',
        '--out',
        'public/t.js',
        '--format',
        'json',
      ],
      {
        fetch: htmlFetch,
        cwd: workDir,
        stdout: (line) => outLines.push(line),
        stderr: (line) => errLines.push(line),
      }
    );
    expect(htmlCode).toBe(1);
    expect(JSON.parse(outLines[0] ?? '{}')).toMatchObject({ ok: false });
    expect(readFileSync(join(workDir, 'public/t.js'), 'utf8')).toBe(mockScript);
  });
});
