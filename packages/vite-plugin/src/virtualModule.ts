export const VIRTUAL_MODULE_ID = 'virtual:litepulse/init';
export const RESOLVED_VIRTUAL_MODULE_ID = '\0virtual:litepulse/init';

export interface VirtualInitModuleParams {
  apiUrl: string;
  appKey: string;
  auto?: boolean;
  hash?: boolean;
  trackErrors?: boolean;
  pluginVersion: string;
}

/**
 * Generates a zero-dependency, pure Web API ESM initializer module for `inject: 'module'`.
 * Only emits code for enabled options so Vite/Rollup tree-shakes unused handlers completely
 * with zero coupling to React, Vue, Node, or SSR runtimes.
 */
export function buildVirtualInitModule(params: VirtualInitModuleParams): string {
  const autoTrack = params.auto !== false;
  const trackHash = params.hash === true;
  const trackErrors = params.trackErrors === true;

  const lines: string[] = [
    '(function () {',
    "  if (typeof window === 'undefined' || typeof document === 'undefined') return;",
    '  if (window.__litepulse_loaded) return;',
    '  window.__litepulse_loaded = true;',
    `  var endpoint = ${JSON.stringify(params.apiUrl)};`,
    `  var appKey = ${JSON.stringify(params.appKey)};`,
    `  var sdkVersion = ${JSON.stringify(params.pluginVersion)};`,
    '  var disabled = false;',
    '  var lastTrackedUrl = "";',
    '  var memoryUserId = null;',
    '  var memorySessionId = null;',
    '  var memoryUtm = null;',
    '  var STORAGE_USER_KEY = "lp_uid_" + appKey;',
    '  var STORAGE_SESSION_KEY = "lp_sid_" + appKey;',
    '  var STORAGE_UTM_KEY = "lp_utm_" + appKey;',
    '  function readStore(key) {',
    '    try { return window.sessionStorage ? window.sessionStorage.getItem(key) : null; } catch (e) { return null; }',
    '  }',
    '  function writeStore(key, value) {',
    '    try {',
    '      if (!window.sessionStorage) return;',
    '      if (value) window.sessionStorage.setItem(key, value);',
    '      else window.sessionStorage.removeItem(key);',
    '    } catch (e) {}',
    '  }',
    '  function readUserId() {',
    '    if (memoryUserId) return memoryUserId;',
    '    var saved = readStore(STORAGE_USER_KEY);',
    '    if (saved) memoryUserId = saved;',
    '    return memoryUserId;',
    '  }',
    '  function getSessionId() {',
    '    if (memorySessionId) return memorySessionId;',
    '    var saved = readStore(STORAGE_SESSION_KEY);',
    '    if (saved) { memorySessionId = saved; return saved; }',
    '    var created = "s_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10);',
    '    memorySessionId = created;',
    '    writeStore(STORAGE_SESSION_KEY, created);',
    '    return created;',
    '  }',
    '  function readUtm() {',
    '    try {',
    '      var params = new URLSearchParams(window.location.search || "");',
    '      var s = (params.get("utm_source") || "").trim();',
    '      var m = (params.get("utm_medium") || "").trim();',
    '      var c = (params.get("utm_campaign") || "").trim();',
    '      if (s || m || c) {',
    '        var fresh = {};',
    '        if (s) fresh.utm_source = s;',
    '        if (m) fresh.utm_medium = m;',
    '        if (c) fresh.utm_campaign = c;',
    '        memoryUtm = fresh;',
    '        writeStore(STORAGE_UTM_KEY, JSON.stringify(fresh));',
    '        return fresh;',
    '      }',
    '    } catch (e) {}',
    '    if (memoryUtm) return memoryUtm;',
    '    try {',
    '      var raw = readStore(STORAGE_UTM_KEY);',
    '      if (raw) { memoryUtm = JSON.parse(raw); return memoryUtm; }',
    '    } catch (e) {}',
    '    return {};',
    '  }',
    trackHash
      ? '  function getPath() { var l = window.location; return l.hash ? (l.pathname || "/") + l.hash : (l.pathname || "/"); }'
      : '  function getPath() { return window.location.pathname || "/"; }',
    '  function send(eventName, props, customPath, durationMs) {',
    '    if (disabled || !eventName) return;',
    '    try {',
    '      var utm = readUtm();',
    '      var payload = {',
    '        app_key: appKey,',
    '        event: String(eventName),',
    '        platform: "web",',
    '        sdk_version: sdkVersion,',
    '        session_id: getSessionId(),',
    '        url: typeof customPath === "string" && customPath.trim() ? customPath.trim() : getPath(),',
    '        host: window.location.hostname || undefined,',
    '        referer: document.referrer || undefined,',
    '        props: props && typeof props === "object" ? props : undefined',
    '      };',
    '      if (utm.utm_source) payload.utm_source = utm.utm_source;',
    '      if (utm.utm_medium) payload.utm_medium = utm.utm_medium;',
    '      if (utm.utm_campaign) payload.utm_campaign = utm.utm_campaign;',
    '      if (durationMs && durationMs > 0) payload.duration_ms = durationMs;',
    '      var uid = readUserId();',
    '      if (uid) payload.user_id = uid;',
    '      fetch(endpoint, {',
    '        method: "POST",',
    '        headers: { "Content-Type": "application/json" },',
    '        body: JSON.stringify(payload),',
    '        keepalive: true,',
    '        mode: "cors",',
    '        credentials: "omit"',
    '      }).then(function (res) { if (res && res.status === 410) disabled = true; }).catch(function () {});',
    '    } catch (e) {}',
    '  }',
    '  function track(eventName, props) { send(eventName, props); }',
    '  function identify(userId, traits) {',
    '    var cleanId = userId == null ? "" : String(userId).trim();',
    '    memoryUserId = cleanId || null;',
    '    writeStore(STORAGE_USER_KEY, memoryUserId);',
    '    if (cleanId && traits && typeof traits === "object" && Object.keys(traits).length > 0) {',
    '      send("$identify", traits);',
    '    }',
    '  }',
  ];

  if (autoTrack) {
    lines.push(
      '  var visibleSince = document.visibilityState === "hidden" ? null : Date.now();',
      '  var accumulatedMs = 0;',
      '  function flushPageLeave(pathOverride) {',
      '    if (visibleSince !== null) {',
      '      var delta = Date.now() - visibleSince;',
      '      if (delta > 0) accumulatedMs += delta;',
      '      visibleSince = null;',
      '    }',
      '    var ms = Math.floor(accumulatedMs);',
      '    accumulatedMs = 0;',
      '    if (ms > 0) send("$pageleave", undefined, pathOverride || lastTrackedUrl || getPath(), ms);',
      '  }',
      '  function pageview(customPath) {',
      '    var path = typeof customPath === "string" && customPath.trim() ? customPath.trim() : getPath();',
      '    if (!customPath && path === lastTrackedUrl) return;',
      '    if (lastTrackedUrl) flushPageLeave(lastTrackedUrl);',
      '    lastTrackedUrl = path;',
      '    accumulatedMs = 0;',
      '    visibleSince = document.visibilityState === "hidden" ? null : Date.now();',
      '    send("$pageview", undefined, path);',
      '  }'
    );
  } else {
    lines.push(
      '  function pageview(customPath) {',
      '    var path = typeof customPath === "string" && customPath.trim() ? customPath.trim() : getPath();',
      '    if (!customPath && path === lastTrackedUrl) return;',
      '    lastTrackedUrl = path;',
      '    send("$pageview", undefined, path);',
      '  }'
    );
  }

  lines.push(
    '  function trackError(err, props) {',
    '    var message = err && typeof err.message === "string" ? err.message : String(err || "Unknown error");',
    '    var name = err && typeof err.name === "string" ? err.name : undefined;',
    '    var extra = props && typeof props === "object" ? Object.assign({}, props) : {};',
    '    extra.message = message.slice(0, 500);',
    '    if (name) extra.name = name;',
    '    send("$error", extra);',
    '  }'
  );

  if (trackErrors) {
    lines.push(
      '  window.addEventListener("error", function (e) { trackError(e && (e.error || e.message)); });',
      '  window.addEventListener("unhandledrejection", function (e) { trackError(e && e.reason, { unhandledRejection: true }); });'
    );
  }

  lines.push(
    '  document.addEventListener("click", function (e) {',
    '    if (disabled) return;',
    '    try {',
    '      var target = e.target;',
    '      if (!target || typeof target.closest !== "function") return;',
    '      var el = target.closest("[data-track]");',
    '      if (!el) return;',
    '      var eventName = (el.getAttribute("data-track") || "").trim();',
    '      if (!eventName) return;',
    '      var props = {};',
    '      for (var i = 0; i < el.attributes.length; i++) {',
    '        var attr = el.attributes[i];',
    '        if (attr.name.indexOf("data-track-") === 0) {',
    '          var key = attr.name.slice(11).replace(/-([a-z0-9])/g, function (_, ch) { return ch.toUpperCase(); });',
    '          if (key) props[key] = attr.value;',
    '        }',
    '      }',
    '      send(eventName, Object.keys(props).length ? props : undefined);',
    '    } catch (err) {}',
    '  }, true);'
  );

  if (autoTrack) {
    lines.push(
      '  pageview();',
      '  var origPush = window.history && window.history.pushState;',
      '  if (typeof origPush === "function") {',
      '    window.history.pushState = function () {',
      '      var res = origPush.apply(this, arguments);',
      '      setTimeout(function () { pageview(); }, 0);',
      '      return res;',
      '    };',
      '  }',
      '  window.addEventListener("popstate", function () { pageview(); });',
      '  document.addEventListener("visibilitychange", function () {',
      '    if (document.visibilityState === "hidden") flushPageLeave();',
      '    else if (visibleSince === null) visibleSince = Date.now();',
      '  });',
      '  window.addEventListener("pagehide", function () { flushPageLeave(); });'
    );
    if (trackHash) {
      lines.push('  window.addEventListener("hashchange", function () { pageview(); });');
    }
  }

  lines.push(
    '  var api = { track: track, pageview: pageview, identify: identify, trackError: trackError };',
    '  window.litepulse = api;',
    '  window.tracker = api;',
    '})();',
    'export {};\n'
  );

  return lines.join('\n');
}
