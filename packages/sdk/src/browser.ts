import { buildIngestUrl, safeJsonStringify } from './runtime.js';
import type { BrowserTracker, BrowserTrackerOptions } from './types.js';
import { SDK_VERSION } from './version.js';

export type { BrowserTracker, BrowserTrackerOptions };

interface BrowserWindowLike {
  location?: {
    pathname?: string;
    hash?: string;
    search?: string;
    hostname?: string;
  };
  document?: {
    referrer?: string;
    visibilityState?: string;
    addEventListener?: (type: string, listener: (...args: unknown[]) => void) => void;
    removeEventListener?: (type: string, listener: (...args: unknown[]) => void) => void;
  };
  navigator?: {
    doNotTrack?: string | null;
  };
  history?: {
    pushState?: (...args: unknown[]) => unknown;
  };
  sessionStorage?: {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
    removeItem: (key: string) => void;
  };
  addEventListener?: (type: string, listener: (...args: unknown[]) => void) => void;
  removeEventListener?: (type: string, listener: (...args: unknown[]) => void) => void;
}

interface UtmParams {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
}

function getWindow(): BrowserWindowLike | undefined {
  const win = (globalThis as { window?: unknown }).window;
  if (win && typeof win === 'object') {
    return win as BrowserWindowLike;
  }
  return undefined;
}

function generateSessionId(): string {
  const cryptoObj = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (typeof cryptoObj?.randomUUID === 'function') {
    try {
      return `s_${cryptoObj.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    } catch {
      // Fallback below
    }
  }
  return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function readUtmFromSearch(search: string | undefined): UtmParams {
  if (!search) {
    return {};
  }
  try {
    const params = new URLSearchParams(search);
    const out: UtmParams = {};
    const source = params.get('utm_source')?.trim();
    const medium = params.get('utm_medium')?.trim();
    const campaign = params.get('utm_campaign')?.trim();
    if (source) out.utm_source = source;
    if (medium) out.utm_medium = medium;
    if (campaign) out.utm_campaign = campaign;
    return out;
  } catch {
    return {};
  }
}

/**
 * Tiny bundled browser tracker using pure `fetch` + `history.pushState`/`popstate`/`hashchange`
 * auto-tracking, landing UTM persistence, `session_id`, `$pageleave` stay duration, and `sdk_version`.
 * Useful for strict CSP environments or frameworks that prefer bundling over external `/t.js`.
 */
export function createBrowserTracker(options: BrowserTrackerOptions): BrowserTracker {
  const noopTracker: BrowserTracker = {
    track: () => {},
    pageview: () => {},
    identify: () => {},
    trackError: () => {},
    destroy: () => {},
  };

  const win = getWindow();
  const ingestUrl = buildIngestUrl(options?.url);
  const appKey = options?.appKey?.trim() ?? '';
  if (!win || !ingestUrl || !appKey || options.enabled === false) {
    return noopTracker;
  }

  const respectDoNotTrack = options.respectDoNotTrack ?? true;
  if (respectDoNotTrack && win.navigator?.doNotTrack === '1') {
    return noopTracker;
  }

  const autoTrack = options.auto ?? true;
  const trackHash = options.hash === true;
  const trackErrors = options.trackErrors === true;
  const fetchFn =
    options.fetch ?? (typeof globalThis.fetch === 'function' ? globalThis.fetch : null);
  if (!fetchFn) {
    return noopTracker;
  }

  const storageUserKey = `lp_uid_${appKey}`;
  const storageSessionKey = `lp_sid_${appKey}`;
  const storageUtmKey = `lp_utm_${appKey}`;

  let disabled = false;
  let destroyed = false;
  let lastTrackedUrl = '';
  let memoryUserId: string | null = null;
  let memorySessionId: string | null = null;
  let memoryUtm: UtmParams | null = null;

  let pageVisibleSince: number | null =
    win.document?.visibilityState === 'hidden' ? null : Date.now();
  let pageAccumulatedMs = 0;

  const readUserId = (): string | null => {
    if (memoryUserId) return memoryUserId;
    try {
      const saved = win.sessionStorage?.getItem(storageUserKey);
      if (saved) {
        memoryUserId = saved;
        return saved;
      }
    } catch {
      // Ignore restricted storage
    }
    return null;
  };

  const saveUserId = (uid: string | null): void => {
    memoryUserId = uid;
    try {
      if (uid) {
        win.sessionStorage?.setItem(storageUserKey, uid);
      } else {
        win.sessionStorage?.removeItem(storageUserKey);
      }
    } catch {
      // Ignore restricted storage
    }
  };

  const readOrCreateSessionId = (): string => {
    if (memorySessionId) return memorySessionId;
    try {
      const saved = win.sessionStorage?.getItem(storageSessionKey);
      if (saved) {
        memorySessionId = saved;
        return saved;
      }
    } catch {
      // Ignore restricted storage
    }
    const created = generateSessionId();
    memorySessionId = created;
    try {
      win.sessionStorage?.setItem(storageSessionKey, created);
    } catch {
      // Ignore restricted storage
    }
    return created;
  };

  const readPersistedUtm = (): UtmParams => {
    const fresh = readUtmFromSearch(win.location?.search);
    if (Object.keys(fresh).length > 0) {
      memoryUtm = fresh;
      try {
        win.sessionStorage?.setItem(storageUtmKey, JSON.stringify(fresh));
      } catch {
        // Ignore restricted storage
      }
      return fresh;
    }

    if (memoryUtm) return memoryUtm;
    try {
      const raw = win.sessionStorage?.getItem(storageUtmKey);
      if (raw) {
        const parsed = JSON.parse(raw) as UtmParams;
        if (parsed && typeof parsed === 'object') {
          memoryUtm = parsed;
          return parsed;
        }
      }
    } catch {
      // Ignore restricted storage
    }
    return {};
  };

  const getCurrentPath = (): string => {
    const loc = win.location;
    const pathname = loc?.pathname || '/';
    if (trackHash && loc?.hash) {
      return `${pathname}${loc.hash}`;
    }
    return pathname;
  };

  const send = (
    eventName: string,
    props?: Record<string, unknown>,
    customPath?: string,
    extraFields?: { duration_ms?: number }
  ): void => {
    if (disabled || destroyed) return;
    const cleanEvent = typeof eventName === 'string' ? eventName.trim() : '';
    if (!cleanEvent) return;

    try {
      const utm = readPersistedUtm();
      const payload: Record<string, unknown> = {
        app_key: appKey,
        event: cleanEvent,
        platform: 'web',
        sdk_version: SDK_VERSION,
        session_id: readOrCreateSessionId(),
        url:
          typeof customPath === 'string' && customPath.trim()
            ? customPath.trim()
            : getCurrentPath(),
        host: win.location?.hostname || undefined,
        referer: win.document?.referrer || undefined,
        ...utm,
      };
      if (extraFields?.duration_ms !== undefined && extraFields.duration_ms > 0) {
        payload.duration_ms = extraFields.duration_ms;
      }
      if (props && typeof props === 'object' && !Array.isArray(props)) {
        payload.props = { ...props };
      }
      const uid = readUserId();
      if (uid) {
        payload.user_id = uid;
      }

      const body = safeJsonStringify(payload);
      if (!body) return;

      void fetchFn(ingestUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
        mode: 'cors',
        credentials: 'omit',
      })
        .then((res) => {
          if (res && res.status === 410) {
            disabled = true;
          }
        })
        .catch(() => {});
    } catch {
      // Never throw
    }
  };

  const pauseAndAccumulate = (): void => {
    if (pageVisibleSince !== null) {
      const delta = Date.now() - pageVisibleSince;
      if (delta > 0) {
        pageAccumulatedMs += delta;
      }
      pageVisibleSince = null;
    }
  };

  const resumeVisibleTimer = (): void => {
    if (pageVisibleSince === null) {
      pageVisibleSince = Date.now();
    }
  };

  const flushPageLeave = (pathOverride?: string): void => {
    pauseAndAccumulate();
    const durationMs = Math.floor(pageAccumulatedMs);
    pageAccumulatedMs = 0;
    if (durationMs > 0) {
      send('$pageleave', undefined, pathOverride ?? (lastTrackedUrl || getCurrentPath()), {
        duration_ms: durationMs,
      });
    }
  };

  const pageview = (customPath?: string): void => {
    const path =
      typeof customPath === 'string' && customPath.trim() ? customPath.trim() : getCurrentPath();
    if (!customPath && path === lastTrackedUrl) {
      return;
    }
    if (lastTrackedUrl) {
      flushPageLeave(lastTrackedUrl);
    }
    lastTrackedUrl = path;
    pageAccumulatedMs = 0;
    pageVisibleSince = win.document?.visibilityState === 'hidden' ? null : Date.now();
    send('$pageview', undefined, path);
  };

  const track = (event: string, props?: Record<string, unknown>): void => {
    send(event, props);
  };

  const identify = (userId: string | null, traits?: Record<string, unknown>): void => {
    const cleanId = userId == null ? '' : String(userId).trim();
    saveUserId(cleanId || null);
    if (
      cleanId &&
      traits &&
      typeof traits === 'object' &&
      !Array.isArray(traits) &&
      Object.keys(traits).length > 0
    ) {
      send('$identify', traits);
    }
  };

  const trackError = (error: unknown, props?: Record<string, unknown>): void => {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
          ? error
          : String(error ?? 'Unknown error');
    const name = error instanceof Error ? error.name : undefined;
    send('$error', {
      ...(props ?? {}),
      message: message.slice(0, 500),
      ...(name ? { name } : {}),
    });
  };

  const cleanups: Array<() => void> = [];

  if (autoTrack) {
    pageview();

    const origPushState = win.history?.pushState;
    if (win.history && typeof origPushState === 'function') {
      const wrappedPushState = (...args: unknown[]) => {
        const result = origPushState.apply(win.history, args);
        pageview();
        return result;
      };
      win.history.pushState = wrappedPushState;
      cleanups.push(() => {
        if (win.history && win.history.pushState === wrappedPushState) {
          win.history.pushState = origPushState;
        }
      });
    }

    const onPopState = () => pageview();
    win.addEventListener?.('popstate', onPopState);
    cleanups.push(() => win.removeEventListener?.('popstate', onPopState));

    if (trackHash) {
      const onHashChange = () => pageview();
      win.addEventListener?.('hashchange', onHashChange);
      cleanups.push(() => win.removeEventListener?.('hashchange', onHashChange));
    }

    const onVisibilityChange = () => {
      if (win.document?.visibilityState === 'hidden') {
        flushPageLeave();
      } else {
        resumeVisibleTimer();
      }
    };
    const onPageHide = () => flushPageLeave();

    win.document?.addEventListener?.('visibilitychange', onVisibilityChange);
    win.addEventListener?.('pagehide', onPageHide);
    cleanups.push(() => {
      win.document?.removeEventListener?.('visibilitychange', onVisibilityChange);
      win.removeEventListener?.('pagehide', onPageHide);
    });
  }

  if (trackErrors) {
    const onError = (evt: unknown) => {
      const errEvt = evt as { message?: string; error?: unknown };
      trackError(errEvt?.error ?? errEvt?.message ?? 'Uncaught error');
    };
    const onUnhandledRejection = (evt: unknown) => {
      const rejEvt = evt as { reason?: unknown };
      trackError(rejEvt?.reason ?? 'Unhandled promise rejection', { unhandledRejection: true });
    };
    win.addEventListener?.('error', onError);
    win.addEventListener?.('unhandledrejection', onUnhandledRejection);
    cleanups.push(() => {
      win.removeEventListener?.('error', onError);
      win.removeEventListener?.('unhandledrejection', onUnhandledRejection);
    });
  }

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    for (const fn of cleanups.splice(0, cleanups.length)) {
      try {
        fn();
      } catch {
        // Ignore cleanup errors
      }
    }
  };

  return {
    track,
    pageview,
    identify,
    trackError,
    destroy,
  };
}
