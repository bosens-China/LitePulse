/**
 * Generates the zero-dependency, self-executing (IIFE) client tracker script served at GET /t.js.
 */
export function buildTrackerScript(): string {
  return `(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__litepulse_loaded) return;
  window.__litepulse_loaded = true;

  var script = document.currentScript || (function () {
    var list = document.querySelectorAll('script[data-key]');
    return list.length ? list[list.length - 1] : null;
  })();

  if (!script) return;

  var appKey = (script.getAttribute('data-key') || '').trim();
  if (!appKey) return;

  var apiAttr = (script.getAttribute('data-api') || '').trim();
  var endpoint = apiAttr;
  if (!endpoint) {
    try {
      var scriptUrl = new URL(script.src, window.location.href);
      var basePath = (scriptUrl.pathname || '').replace(/\\/[^/]*$/, '');
      endpoint = scriptUrl.origin + basePath + '/api/v1/ingest';
    } catch (e) {
      endpoint = '/api/v1/ingest';
    }
  }

  var autoTrack = script.getAttribute('data-auto') !== 'false';
  var trackHash = script.getAttribute('data-hash') === 'true';
  var trackErrors = script.getAttribute('data-track-errors') === 'true';

  var disabled = false;
  var lastTrackedUrl = '';
  var memoryUserId = null;
  var memorySessionId = null;
  var STORAGE_USER_KEY = 'lp_uid_' + appKey;
  var STORAGE_SESSION_KEY = 'lp_sid_' + appKey;

  var utmState = {
    utm_source: null,
    utm_medium: null,
    utm_campaign: null
  };

  var pageStartedAt = Date.now();
  var pageAccumulatedMs = 0;
  var pageIsVisible = document.visibilityState !== 'hidden';
  var leaveReported = false;

  function generateSessionId() {
    var ts = Date.now().toString(36);
    var rnd = Math.random().toString(36).slice(2, 10);
    return 's_' + ts + '_' + rnd;
  }

  function getSessionId() {
    if (memorySessionId) return memorySessionId;
    try {
      if (window.sessionStorage) {
        var existing = window.sessionStorage.getItem(STORAGE_SESSION_KEY);
        if (existing) {
          memorySessionId = existing;
          return existing;
        }
        var created = generateSessionId();
        window.sessionStorage.setItem(STORAGE_SESSION_KEY, created);
        memorySessionId = created;
        return created;
      }
    } catch (e) {}
    memorySessionId = generateSessionId();
    return memorySessionId;
  }

  function extractUtmParams() {
    try {
      var search = window.location && window.location.search ? window.location.search : '';
      if (!search) return;
      var query = search.charAt(0) === '?' ? search.slice(1) : search;
      if (!query) return;
      var pairs = query.split('&');
      for (var i = 0; i < pairs.length; i++) {
        var idx = pairs[i].indexOf('=');
        if (idx <= 0) continue;
        var k = decodeURIComponent(pairs[i].slice(0, idx)).trim();
        if (k === 'utm_source' || k === 'utm_medium' || k === 'utm_campaign') {
          var v = decodeURIComponent(pairs[i].slice(idx + 1).replace(/\\+/g, ' ')).trim();
          if (v) {
            utmState[k] = v.slice(0, 128);
          }
        }
      }
    } catch (e) {}
  }

  extractUtmParams();

  function readUserId() {
    if (memoryUserId) return memoryUserId;
    try {
      var saved = window.sessionStorage ? window.sessionStorage.getItem(STORAGE_USER_KEY) : null;
      if (saved) {
        memoryUserId = saved;
        return saved;
      }
    } catch (e) {}
    return null;
  }

  function saveUserId(uid) {
    memoryUserId = uid;
    try {
      if (window.sessionStorage) {
        if (uid) {
          window.sessionStorage.setItem(STORAGE_USER_KEY, uid);
        } else {
          window.sessionStorage.removeItem(STORAGE_USER_KEY);
        }
      }
    } catch (e) {}
  }

  function getCurrentPath() {
    var loc = window.location;
    if (trackHash && loc.hash) {
      return (loc.pathname || '/') + loc.hash;
    }
    return loc.pathname || '/';
  }

  function send(eventName, props, customPath, extraFields) {
    if (disabled || !eventName) return;
    try {
      var payload = {
        app_key: appKey,
        event: String(eventName),
        platform: 'web',
        session_id: getSessionId(),
        url: typeof customPath === 'string' && customPath.trim() ? customPath.trim() : getCurrentPath(),
        host: window.location.hostname || undefined,
        referer: document.referrer || undefined,
        props: props && typeof props === 'object' ? props : undefined
      };
      if (utmState.utm_source) payload.utm_source = utmState.utm_source;
      if (utmState.utm_medium) payload.utm_medium = utmState.utm_medium;
      if (utmState.utm_campaign) payload.utm_campaign = utmState.utm_campaign;
      var uid = readUserId();
      if (uid) {
        payload.user_id = uid;
      }
      if (extraFields && typeof extraFields === 'object') {
        for (var fk in extraFields) {
          if (Object.prototype.hasOwnProperty.call(extraFields, fk) && extraFields[fk] !== undefined) {
            payload[fk] = extraFields[fk];
          }
        }
      }
      fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
        mode: 'cors',
        credentials: 'omit'
      }).then(function (res) {
        if (res && res.status === 410) {
          disabled = true;
        }
      }).catch(function () {});
    } catch (e) {}
  }

  function resetPageTimer() {
    pageStartedAt = Date.now();
    pageAccumulatedMs = 0;
    pageIsVisible = document.visibilityState !== 'hidden';
    leaveReported = false;
  }

  function flushPageLeave() {
    if (disabled || leaveReported) return;
    var now = Date.now();
    if (pageIsVisible) {
      pageAccumulatedMs += Math.max(0, now - pageStartedAt);
      pageIsVisible = false;
    }
    leaveReported = true;
    var durationMs = Math.max(1, Math.min(86400000, Math.round(pageAccumulatedMs)));
    pageAccumulatedMs = 0;
    send('$pageleave', undefined, lastTrackedUrl || getCurrentPath(), { duration_ms: durationMs });
  }

  function pageview(customPath) {
    extractUtmParams();
    var path = typeof customPath === 'string' && customPath.trim() ? customPath.trim() : getCurrentPath();
    if (!customPath && path === lastTrackedUrl) return;
    lastTrackedUrl = path;
    resetPageTimer();
    send('$pageview', undefined, path);
  }

  function track(eventName, props) {
    send(eventName, props);
  }

  function identify(userId, traits) {
    var cleanId = userId == null ? '' : String(userId).trim();
    saveUserId(cleanId || null);
    if (cleanId && traits && typeof traits === 'object' && Object.keys(traits).length > 0) {
      send('$identify', traits);
    }
  }

  function trackError(errorOrMessage, extraProps) {
    var props = {};
    if (extraProps && typeof extraProps === 'object') {
      for (var k in extraProps) {
        if (Object.prototype.hasOwnProperty.call(extraProps, k)) {
          props[k] = extraProps[k];
        }
      }
    }
    if (errorOrMessage instanceof Error) {
      props.name = errorOrMessage.name || 'Error';
      props.message = String(errorOrMessage.message || '').slice(0, 500);
      if (errorOrMessage.stack) {
        props.stack = String(errorOrMessage.stack).slice(0, 1000);
      }
    } else if (typeof errorOrMessage === 'string') {
      props.message = errorOrMessage.slice(0, 500);
    } else if (errorOrMessage && typeof errorOrMessage === 'object') {
      if (errorOrMessage.message) {
        props.message = String(errorOrMessage.message).slice(0, 500);
      }
      if (errorOrMessage.name) {
        props.name = String(errorOrMessage.name).slice(0, 128);
      }
    } else {
      props.message = String(errorOrMessage || 'Unknown error').slice(0, 500);
    }
    send('$error', props);
  }

  function toCamelCase(str) {
    return str.replace(/-([a-z0-9])/g, function (_, ch) {
      return ch.toUpperCase();
    });
  }

  // Declarative HTMX-style click tracking via capture-phase delegation
  document.addEventListener('click', function (e) {
    if (disabled) return;
    try {
      var target = e.target;
      if (!target || typeof target.closest !== 'function') return;
      var el = target.closest('[data-track]');
      if (!el) return;
      var eventName = (el.getAttribute('data-track') || '').trim();
      if (!eventName) return;
      var props = {};
      var attrs = el.attributes;
      for (var i = 0; i < attrs.length; i++) {
        var attr = attrs[i];
        if (attr.name.indexOf('data-track-') === 0) {
          var propKey = toCamelCase(attr.name.slice(11));
          if (propKey) {
            props[propKey] = attr.value;
          }
        }
      }
      send(eventName, Object.keys(props).length ? props : undefined);
    } catch (err) {}
  }, true);

  // Page stay duration reporting via visibilitychange + pagehide (keepalive fetch)
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      flushPageLeave();
    } else {
      pageStartedAt = Date.now();
      pageIsVisible = true;
      leaveReported = false;
    }
  });

  window.addEventListener('pagehide', function () {
    flushPageLeave();
  });

  // Optional automatic uncaught error reporting
  if (trackErrors) {
    window.addEventListener('error', function (ev) {
      try {
        var msg = (ev && ev.message) || 'Uncaught error';
        var extra = { type: 'error' };
        if (ev && ev.filename) extra.filename = String(ev.filename).slice(0, 255);
        if (ev && ev.lineno) extra.lineno = ev.lineno;
        if (ev && ev.colno) extra.colno = ev.colno;
        trackError((ev && ev.error) || msg, extra);
      } catch (e) {}
    });

    window.addEventListener('unhandledrejection', function (ev) {
      try {
        var reason = ev && ev.reason;
        trackError(reason || 'Unhandled promise rejection', { type: 'unhandledrejection' });
      } catch (e) {}
    });
  }

  if (autoTrack) {
    pageview();

    var origPushState = window.history && window.history.pushState;
    if (typeof origPushState === 'function') {
      window.history.pushState = function () {
        var result = origPushState.apply(this, arguments);
        setTimeout(function () { pageview(); }, 0);
        return result;
      };
    }

    window.addEventListener('popstate', function () {
      pageview();
    });

    if (trackHash) {
      window.addEventListener('hashchange', function () {
        pageview();
      });
    }
  }

  var api = {
    track: track,
    pageview: pageview,
    identify: identify,
    trackError: trackError
  };

  window.litepulse = api;
  window.tracker = api;
})();
`;
}
