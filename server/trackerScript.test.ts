import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { buildTrackerScript } from './trackerScript.ts';

interface CapturedRequest {
  url: string;
  body: Record<string, unknown>;
}

function runTrackerHarness(nextResponseStatus = 202) {
  const requests: CapturedRequest[] = [];
  let responseStatus = nextResponseStatus;
  let clickListener: ((event: unknown) => void) | null = null;
  const sessionStore = new Map<string, string>();

  const scriptEl = {
    src: 'https://analytics.example.com/t.js',
    getAttribute(name: string) {
      if (name === 'data-key') return 'lp_1234567890abcdef';
      if (name === 'data-auto') return 'true';
      if (name === 'data-hash') return 'false';
      return null;
    },
  };

  const loc = {
    href: 'https://blog.example.com/posts/intro',
    pathname: '/posts/intro',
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
    addEventListener() {},
  };

  const documentObj = {
    currentScript: scriptEl,
    referrer: 'https://github.com/trending',
    querySelectorAll: () => [scriptEl],
    addEventListener(type: string, handler: (event: unknown) => void) {
      if (type === 'click') {
        clickListener = handler;
      }
    },
  };

  const sandbox = {
    window: windowObj,
    document: documentObj,
    URL,
    setTimeout: (fn: () => void) => {
      fn();
      return 0;
    },
    fetch: (url: string, init: { body: string }) => {
      requests.push({ url, body: JSON.parse(init.body) as Record<string, unknown> });
      return Promise.resolve({ status: responseStatus });
    },
  };

  vm.runInNewContext(buildTrackerScript(), sandbox);

  return {
    requests,
    windowObj,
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
      clickListener?.({ target: element });
    },
  };
}

describe('tracker script (/t.js)', () => {
  it('auto-tracks pageview, deduplicates pushState, handles data-track, identify, and 410 circuit breaker', async () => {
    const harness = runTrackerHarness(202);
    const tracker = harness.windowObj.tracker as {
      track: (event: string, props?: Record<string, unknown>) => void;
      identify: (userId: string, traits?: Record<string, unknown>) => void;
    };

    // 1. Initial automatic $pageview
    expect(harness.requests).toHaveLength(1);
    expect(harness.requests[0].url).toBe('https://analytics.example.com/api/v1/ingest');
    expect(harness.requests[0].body).toMatchObject({
      app_key: 'lp_1234567890abcdef',
      event: '$pageview',
      url: '/posts/intro',
      referer: 'https://github.com/trending',
    });

    // 2. SPA pushState tracks new route and ignores duplicate route
    const history = harness.windowObj.history as {
      pushState: (s: unknown, t: string, u: string) => void;
    };
    history.pushState({}, '', '/posts/intro');
    expect(harness.requests).toHaveLength(1);
    history.pushState({}, '', '/pricing');
    expect(harness.requests).toHaveLength(2);
    expect(harness.requests[1].body.url).toBe('/pricing');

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
});
