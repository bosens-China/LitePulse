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
      endpoint = scriptUrl.origin + '/api/v1/ingest';
    } catch (e) {
      endpoint = '/api/v1/ingest';
    }
  }

  var autoTrack = script.getAttribute('data-auto') !== 'false';
  var trackHash = script.getAttribute('data-hash') === 'true';

  var disabled = false;
  var lastTrackedUrl = '';
  var memoryUserId = null;
  var STORAGE_USER_KEY = 'lp_uid_' + appKey;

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

  function send(eventName, props, customPath) {
    if (disabled || !eventName) return;
    try {
      var payload = {
        app_key: appKey,
        event: String(eventName),
        platform: 'web',
        url: typeof customPath === 'string' && customPath.trim() ? customPath.trim() : getCurrentPath(),
        host: window.location.hostname || undefined,
        referer: document.referrer || undefined,
        props: props && typeof props === 'object' ? props : undefined
      };
      var uid = readUserId();
      if (uid) {
        payload.user_id = uid;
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

  function pageview(customPath) {
    var path = typeof customPath === 'string' && customPath.trim() ? customPath.trim() : getCurrentPath();
    if (!customPath && path === lastTrackedUrl) return;
    lastTrackedUrl = path;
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
    identify: identify
  };

  window.litepulse = api;
  window.tracker = api;
})();
`;
}
