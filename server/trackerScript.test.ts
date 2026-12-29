import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { buildTrackerScript } from './trackerScript.ts';

interface CapturedRequest {
  url: string;
  body: Record<string, unknown>;
  keepalive?: boolean;
}

function runTrackerHarness(options?: {
  nextResponseStatus?: number;
  search?: string;
  trackErrors?: boolean;
  scriptSrc?: string;
}) {
  const requests: CapturedRequest[] = [];
  let responseStatus = options?.nextResponseStatus ?? 202;
  const docListeners = new Map<string, Array<(event: unknown) => void>>();
  const winListeners = new Map<string, Array<(event: unknown) => void>>();
  const sessionStore = new Map<string, string>();
  let nowMs = 1_700_000_000_000;

  const scriptEl = {
    src: options?.scriptSrc ?? 'https://analytics.example.com/t.js',
    getAttribute(name: string) {
      if (name === 'data-key') return 'lp_1234567890abcdef';
      if (name === 'data-auto') return 'true';
      if (name === 'data-hash') return 'false';
      if (name === 'data-track-errors') return options?.trackErrors ? 'true' : null;
      return null;
    },
  };

  const loc = {
    href: `https://blog.example.com/posts/intro${options?.search ?? ''}`,
    pathname: '/posts/intro',
    search: options?.search ?? '',
    hostname: 'blog.example.com',
    hash: '',
  };

  const historyObj = {
    pushState(_state: unknown, _title: string, nextUrl?: string) {
      if (nextUrl) {
        loc.pathname = nextUrl;
      }
    },
  };

  const windowObj: Record<string, unknown> = {
    location: loc,
    history: historyObj,
    sessionStorage: {
      getItem: (k: string) => sessionStore.get(k) ?? null,
      setItem: (k: string, v: string) => sessionStore.set(k, v),
      removeItem: (k: string) => sessionStore.delete(k),
    },
    addEventListener(type: string, handler: (event: unknown) => void) {
      const list = winListeners.get(type) ?? [];
      list.push(handler);
      winListeners.set(type, list);
    },
  };

  const documentObj = {
    currentScript: scriptEl,
    referrer: 'https://github.com/trending',
    visibilityState: 'visible',
    querySelectorAll: () => [scriptEl],
    addEventListener(type: string, handler: (event: unknown) => void) {
      const list = docListeners.get(type) ?? [];
      list.push(handler);
      docListeners.set(type, list);
    },
  };

  class FakeDate extends Date {
    static override now() {
      return nowMs;
    }
  }

  const sandbox = {
    window: windowObj,
    document: documentObj,
    URL,
    Date: FakeDate,
    Error,
    setTimeout: (fn: () => void) => {
      fn();
      return 0;
    },
    fetch: (url: string, init: { body: string; keepalive?: boolean }) => {
      requests.push({
        url,
        body: JSON.parse(init.body) as Record<string, unknown>,
        keepalive: init.keepalive,
      });
      return Promise.resolve({ status: responseStatus });
    },
  };

  vm.runInNewContext(buildTrackerScript(), sandbox);

  return {
    requests,
    windowObj,
    documentObj,
    sessionStore,
    advanceTime: (ms: number) => {
      nowMs += ms;
    },
    setStatus: (status: number) => {
      responseStatus = status;
    },
    triggerClick(attrs: Record<string, string>) {
      const element = {
        getAttribute: (name: string) => attrs[name] ?? null,
        attributes: Object.entries(attrs).map(([name, value]) => ({ name, value })),
        closest: (selector: string) =>
          selector === '[data-track]' && attrs['data-track'] ? element : null,
      };
      for (const fn of docListeners.get('click') ?? []) {
        fn({ target: element });
      }
    },
    triggerDocEvent(type: string, event: unknown = {}) {
      for (const fn of docListeners.get(type) ?? []) {
        fn(event);
      }
    },
    triggerWinEvent(type: string, event: unknown = {}) {
      for (const fn of winListeners.get(type) ?? []) {
        fn(event);
      }
    },
  };
}

describe('tracker script (/t.js)', () => {
  it('auto-tracks pageview, deduplicates pushState, handles data-track, identify, and 410 circuit breaker', async () => {
    const harness = runTrackerHarness({ nextResponseStatus: 202 });
    const tracker = harness.windowObj.tracker as {
      track: (event: string, props?: Record<string, unknown>) => void;
      identify: (userId: string, traits?: Record<string, unknown>) => void;
    };

    // 1. Initial automatic $pageview with session_id (zero cookies)
    expect(harness.requests).toHaveLength(1);
    expect(harness.requests[0].url).toBe('https://analytics.example.com/api/v1/ingest');
    expect(harness.requests[0].body).toMatchObject({
      app_key: 'lp_1234567890abcdef',
      event: '$pageview',
      url: '/posts/intro',
      referer: 'https://github.com/trending',
    });
    expect(typeof harness.requests[0].body.session_id).toBe('string');
    const sessionId = harness.requests[0].body.session_id as string;
    expect(sessionId.startsWith('s_')).toBe(true);

    // 2. SPA pushState tracks new route and ignores duplicate route
    const history = harness.windowObj.history as {
      pushState: (s: unknown, t: string, u: string) => void;
    };
    history.pushState({}, '', '/posts/intro');
    expect(harness.requests).toHaveLength(1);
    history.pushState({}, '', '/pricing');
    expect(harness.requests).toHaveLength(2);
    expect(harness.requests[1].body.url).toBe('/pricing');
    expect(harness.requests[1].body.session_id).toBe(sessionId);

    // 3. Declarative data-track click delegation converts data-track-* to camelCase props
    harness.triggerClick({
      'data-track': 'click_upgrade',
      'data-track-plan': 'pro',
      'data-track-cta-source': 'hero_banner',
    });
    expect(harness.requests).toHaveLength(3);
    expect(harness.requests[2].body).toMatchObject({
      event: 'click_upgrade',
      props: { plan: 'pro', ctaSource: 'hero_banner' },
    });

    // 4. identify() attaches user_id to subsequent events
    tracker.identify('user_77');
    tracker.track('ai_chat', { tokens: 300 });
    expect(harness.requests).toHaveLength(4);
    expect(harness.requests[3].body).toMatchObject({
      event: 'ai_chat',
      user_id: 'user_77',
      props: { tokens: 300 },
    });

    // 5. HTTP 410 Gone shuts down all subsequent telemetry in the session
    harness.setStatus(410);
    tracker.track('should_trigger_kill_switch');
    await Promise.resolve();
    expect(harness.requests).toHaveLength(5);

    tracker.track('must_be_dropped');
    harness.triggerClick({ 'data-track': 'must_also_be_dropped' });
    expect(harness.requests).toHaveLength(5);
  });

  it('extracts UTM params, reports stay duration on visibilitychange/pagehide without duplicates, and tracks errors', () => {
    const harness = runTrackerHarness({
      search: '?utm_source=hackernews&utm_medium=social&utm_campaign=v2_launch',
      trackErrors: true,
    });
    const tracker = harness.windowObj.tracker as {
      trackError: (err: unknown, extra?: Record<string, unknown>) => void;
    };

    // Initial $pageview carries extracted UTM params
    expect(harness.requests).toHaveLength(1);
    expect(harness.requests[0].body).toMatchObject({
      event: '$pageview',
      utm_source: 'hackernews',
      utm_medium: 'social',
      utm_campaign: 'v2_launch',
    });

    // Advance 4.5s then hide tab -> sends $pageleave with keepalive: true and duration_ms
    harness.advanceTime(4500);
    harness.documentObj.visibilityState = 'hidden';
    harness.triggerDocEvent('visibilitychange');

    expect(harness.requests).toHaveLength(2);
    expect(harness.requests[1].keepalive).toBe(true);
    expect(harness.requests[1].body).toMatchObject({
      event: '$pageleave',
      duration_ms: 4500,
    });

    // Immediate pagehide right after visibilitychange does NOT double-send
    harness.triggerWinEvent('pagehide');
    expect(harness.requests).toHaveLength(2);

    // Returning to visible tab and hiding again reports only the new segment (no double-counting)
    harness.advanceTime(10000); // hidden time should not be counted
    harness.documentObj.visibilityState = 'visible';
    harness.triggerDocEvent('visibilitychange');
    harness.advanceTime(2500);
    harness.documentObj.visibilityState = 'hidden';
    harness.triggerDocEvent('visibilitychange');

    expect(harness.requests).toHaveLength(3);
    expect(harness.requests[2].body).toMatchObject({
      event: '$pageleave',
      duration_ms: 2500,
    });

    // Uncaught error listener when data-track-errors="true"
    harness.triggerWinEvent('error', {
      message: 'ReferenceError: foo is not defined',
      filename: '/app.js',
      lineno: 42,
      colno: 8,
    });
    expect(harness.requests).toHaveLength(4);
    expect(harness.requests[3].body).toMatchObject({
      event: '$error',
      props: {
        message: 'ReferenceError: foo is not defined',
        filename: '/app.js',
        lineno: 42,
        colno: 8,
        type: 'error',
      },
    });

    // Manual tracker.trackError helper
    tracker.trackError(new Error('Checkout failed'), { step: 'stripe' });
    expect(harness.requests).toHaveLength(5);
    expect(harness.requests[4].body).toMatchObject({
      event: '$error',
      props: {
        name: 'Error',
        message: 'Checkout failed',
        step: 'stripe',
      },
    });
  });

  it('preserves subpath prefix when deriving default ingest endpoint from script.src', () => {
    const subHarness = runTrackerHarness({
      scriptSrc: 'https://analytics.example.com/litepulse/t.js',
    });
    expect(subHarness.requests).toHaveLength(1);
    expect(subHarness.requests[0].url).toBe(
      'https://analytics.example.com/litepulse/api/v1/ingest'
    );

    const nestedHarness = runTrackerHarness({
      scriptSrc: 'https://analytics.example.com/tools/pulse/t.js?v=2',
    });
    expect(nestedHarness.requests).toHaveLength(1);
    expect(nestedHarness.requests[0].url).toBe(
      'https://analytics.example.com/tools/pulse/api/v1/ingest'
    );
  });
});
