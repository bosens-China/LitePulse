---
name: litepulse
description: Integrate LitePulse self-hosted analytics and telemetry with ZERO npm SDK dependencies across Web blogs/static sites, Web SaaS apps (React/Vue/TypeScript), and Desktop/CLI/Server apps (TypeScript/Node, Python, Go, Rust, Electron, Tauri). Trigger whenever the user asks to add LitePulse tracking, pageviews, declarative data-track clicks, user identify, or custom HTTP telemetry to a project.
---

# LitePulse Zero-SDK Integration Guide

LitePulse intentionally publishes **no client npm SDK**. Do NOT install any analytics npm package (`@litepulse/*`, etc.) for LitePulse:

- **Browser apps** load a single ~2 KB self-executing script: `<ORIGIN>/t.js`.
- **Desktop / CLI / Server apps** send async non-blocking JSON `POST` requests directly to `<ORIGIN>/api/v1/ingest`.

## 0. Credentials & Security Rules (Mandatory)

1. **NEVER hardcode `app_key` in global skills, shared prompts, or committed templates.**
2. Always read `<ORIGIN>` and `<APP_KEY>` from:
   - the user's current task prompt, or
   - project environment variables (`LITEPULSE_URL` / `LITEPULSE_APP_KEY`, or public frontend prefixes such as `VITE_LITEPULSE_URL` / `VITE_LITEPULSE_APP_KEY`, `NEXT_PUBLIC_LITEPULSE_URL` / `NEXT_PUBLIC_LITEPULSE_APP_KEY`).
3. Keep `app_key` project-scoped. If either `<ORIGIN>` or `<APP_KEY>` is missing, ask the user or add placeholders to `.env.example` rather than inventing values.

---

## 1. Web Blogs & Static Sites (HTML / Astro / Hugo / VitePress / Docs)

Add one `<script>` tag inside `<head>`:

```html
<script defer src="<ORIGIN>/t.js" data-key="<APP_KEY>"></script>
```

### Optional `<script>` Attributes

| Attribute | Default | Purpose |
| :--- | :--- | :--- |
| `data-key` | *(required)* | Project `app_key` (e.g. `lp_...`). |
| `data-api` | `<script-origin>/api/v1/ingest` | Custom ingestion endpoint (use when proxying `/t.js` under your own domain). |
| `data-auto` | `"true"` | Set `data-auto="false"` to disable automatic `$pageview` and SPA History tracking. |
| `data-hash` | `"false"` | Set `data-hash="true"` to include `location.hash` in paths and listen to `hashchange` (for hash-routed SPAs). |

Example with all options:

```html
<script
  defer
  src="<ORIGIN>/t.js"
  data-key="<APP_KEY>"
  data-api="<ORIGIN>/api/v1/ingest"
  data-auto="false"
  data-hash="true"
></script>
```

Built-in behavior of `/t.js`:
- Automatically tracks `$pageview` on load, patches `history.pushState`, and listens to `popstate`.
- Uses `fetch(..., { keepalive: true, mode: 'cors', credentials: 'omit' })` with zero cookies.
- Automatically trips a session circuit breaker if the server returns HTTP `410 Gone` (project suspended).

---

## 2. Web SaaS (React / Vue / Next.js / TypeScript)

### Step A: Load `/t.js`

Include `<script defer src="<ORIGIN>/t.js" data-key="<APP_KEY>"></script>` in `index.html` or your root HTML layout.

### Step B: Add TypeScript Types (Zero Dependencies)

Fetch the server-hosted declaration file directly:

```sh
curl -fsSL <ORIGIN>/t.d.ts -o src/litepulse.d.ts
```

Or create `src/litepulse.d.ts` inline (~15 lines):

```ts
export interface LitePulseTracker {
  track(eventName: string, props?: Record<string, unknown>): void;
  pageview(customPath?: string): void;
  identify(userId: string | null | undefined, traits?: Record<string, unknown>): void;
}

declare global {
  interface Window {
    litepulse?: LitePulseTracker;
    tracker?: LitePulseTracker;
    __litepulse_loaded?: boolean;
  }
}

export {};
```

### Step C: Declarative Click Tracking (`data-track`)

Prefer declarative HTML attributes for button/link click tracking—`/t.js` listens in capture phase and requires zero JS event boilerplate:

```html
<button
  data-track="upgrade_clicked"
  data-track-plan-tier="pro"
  data-track-source="pricing_hero"
>
  Upgrade to Pro
</button>
```

- `data-track="<event_name>"` sets the event name.
- Any `data-track-<kebab-key>="<value>"` attribute is converted to camelCase in `props` (e.g. `data-track-plan-tier="pro"` -> `{ planTier: "pro" }`).

### Step D: Imperative JS / TS API

Always use optional chaining (`window.tracker?.`) so ad-blockers, SSR, or deferred script loading never throw:

```ts
// 1. Bind logged-in user for this browser session (stored in sessionStorage)
// Passing non-empty traits also emits a `$identify` event
window.tracker?.identify(user.id, { plan: user.plan });

// Clear user identity on logout
window.tracker?.identify(null);

// 2. Track custom business events with structured props
window.tracker?.track('ai_generation', {
  model: 'gpt-4o-mini',
  tokens: 840,
});

// 3. Manual pageview (e.g., when data-auto="false" or tracking virtual views)
window.tracker?.pageview('/app/checkout/success');
```

> `window.litepulse` and `window.tracker` point to the exact same object.

---

## 3. Desktop / CLI / Server (Node/TS, Electron, Tauri, Python, Go, Rust)

Send fire-and-forget async `POST` requests to `<ORIGIN>/api/v1/ingest` (`Content-Type: application/json`).

### Endpoint Contract

- **URL**: `POST <ORIGIN>/api/v1/ingest`
- **Success**: `202 Accepted` -> `{ "accepted": <number> }`
- **Limits**: Max body `1 MB`; batch `events` array up to `100` items/request; rate limit `300 req/min/IP`.
- **Single-event payload**:

```json
{
  "app_key": "<APP_KEY>",
  "event": "app_launched",
  "platform": "desktop",
  "app_version": "1.4.2",
  "client_id": "550e8400-e29b-41d4-a716-446655440000",
  "os": "macOS",
  "props": {
    "arch": "arm64"
  }
}
```

- **Batch payload** (top-level `platform`, `app_version`, `client_id`, `user_id`, `os`, `props` act as shared defaults for every item in `events`):

```json
{
  "app_key": "<APP_KEY>",
  "platform": "cli",
  "app_version": "2.1.0",
  "client_id": "550e8400-e29b-41d4-a716-446655440000",
  "events": [
    { "event": "cmd_build", "duration_ms": 420 },
    { "event": "cmd_deploy", "props": { "target": "docker" } }
  ]
}
```

### Required & Important Fields

- **`platform`**: Set `'desktop'`, `'cli'`, or `'server'` explicitly. This tells LitePulse to bypass web crawler/bot User-Agent filtering (which blocks `curl`, `python-requests`, `go-http-client`, `node-fetch`, etc. on `platform: 'web'`).
- **`client_id`**: Generate an anonymous persistent UUID once (e.g. `crypto.randomUUID()`) and persist it in the app's local config directory (max 128 chars). Never use raw PII, emails, or hardware serials.
- **`app_version`**: Semantic version of your app/CLI for version adoption breakdown.
- **Postel's Law**: Unrecognized top-level fields (like `duration_ms` above) are automatically absorbed into `props` instead of causing 400 errors.

### Mandatory Engineering Safeguards

1. **Async & Non-Blocking**: Never block UI rendering, CLI exit, or request handling. Use a short timeout (3–5s) and swallow all network/serialization errors silently.
2. **HTTP `410 Gone` Circuit Breaker (Mandatory)**: If LitePulse returns `410`, the project's telemetry Kill-Switch is active. Immediately flip an in-memory `disabled = true` flag and **stop sending all further events for the rest of the process/session**.
3. **User Opt-Out Toggle**:
   - **CLI / Server**: Honor `DO_NOT_TRACK=1` and `LITEPULSE_OPT_OUT=1` (or `<APP>_TELEMETRY=0`) before making any network call.
   - **Desktop (Electron/Tauri/Native)**: Provide a persistent settings toggle (e.g. *"Share anonymous usage statistics"*), and short-circuit telemetry when turned off.

### Reference Implementations

#### TypeScript / Node.js (Zero Dependencies)

```ts
const LITEPULSE_URL = process.env.LITEPULSE_URL ?? '<ORIGIN>';
const LITEPULSE_APP_KEY = process.env.LITEPULSE_APP_KEY ?? '';

let telemetryDisabled =
  process.env.DO_NOT_TRACK === '1' || process.env.LITEPULSE_OPT_OUT === '1';

export function trackEvent(
  event: string,
  props?: Record<string, unknown>,
  meta?: { clientId?: string; userId?: string; appVersion?: string; platform?: 'desktop' | 'cli' | 'server' }
): void {
  if (telemetryDisabled || !LITEPULSE_APP_KEY) return;

  void fetch(`${LITEPULSE_URL.replace(/\/+$/, '')}/api/v1/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(4000),
    body: JSON.stringify({
      app_key: LITEPULSE_APP_KEY,
      event,
      platform: meta?.platform ?? 'cli',
      app_version: meta?.appVersion,
      client_id: meta?.clientId,
      user_id: meta?.userId,
      props,
    }),
  })
    .then((res) => {
      if (res.status === 410) telemetryDisabled = true;
    })
    .catch(() => {});
}
```

#### Python (Stdlib Only, Non-Blocking Thread)

```python
import json, os, threading, urllib.error, urllib.request

_URL = os.getenv("LITEPULSE_URL", "<ORIGIN>").rstrip("/") + "/api/v1/ingest"
_KEY = os.getenv("LITEPULSE_APP_KEY", "")
_disabled = os.getenv("DO_NOT_TRACK") == "1" or os.getenv("LITEPULSE_OPT_OUT") == "1"

def track_event(event: str, props: dict | None = None, *, client_id: str, app_version: str, platform: str = "cli") -> None:
    if _disabled or not _KEY:
        return
    payload = json.dumps({
        "app_key": _KEY,
        "event": event,
        "platform": platform,
        "app_version": app_version,
        "client_id": client_id,
        "props": props or {},
    }).encode("utf-8")

    def _send() -> None:
        global _disabled
        req = urllib.request.Request(_URL, data=payload, headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=4):
                pass
        except urllib.error.HTTPError as exc:
            if exc.code == 410:
                _disabled = True
        except Exception:
            pass

    threading.Thread(target=_send, daemon=True).start()
```

#### Go (Stdlib Only, Goroutine)

```go
package telemetry

import (
	"bytes"
	"encoding/json"
	"net/http"
	"os"
	"strings"
	"sync/atomic"
	"time"
)

var disabled atomic.Bool
var httpClient = &http.Client{Timeout: 4 * time.Second}

func init() {
	if os.Getenv("DO_NOT_TRACK") == "1" || os.Getenv("LITEPULSE_OPT_OUT") == "1" {
		disabled.Store(true)
	}
}

func Track(origin, appKey, clientID, appVersion, event string, props map[string]any) {
	if disabled.Load() || appKey == "" {
		return
	}
	body, err := json.Marshal(map[string]any{
		"app_key":     appKey,
		"event":       event,
		"platform":    "cli",
		"app_version": appVersion,
		"client_id":   clientID,
		"props":       props,
	})
	if err != nil {
		return
	}
	go func() {
		endpoint := strings.TrimRight(origin, "/") + "/api/v1/ingest"
		resp, err := httpClient.Post(endpoint, "application/json", bytes.NewReader(body))
		if err != nil {
			return
		}
		defer resp.Body.Close()
		if resp.StatusCode == http.StatusGone {
			disabled.Store(true)
		}
	}()
}
```

#### Rust (`tokio` + `reqwest`, Non-Blocking Task)

```rust
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

static DISABLED: AtomicBool = AtomicBool::new(false);

pub fn is_opted_out() -> bool {
    std::env::var("DO_NOT_TRACK").as_deref() == Ok("1")
        || std::env::var("LITEPULSE_OPT_OUT").as_deref() == Ok("1")
}

pub fn track_event(origin: String, app_key: String, client_id: String, app_version: String, event: String, props: serde_json::Value) {
    if DISABLED.load(Ordering::Relaxed) || is_opted_out() || app_key.is_empty() {
        return;
    }
    tokio::spawn(async move {
        let client = match reqwest::Client::builder().timeout(Duration::from_secs(4)).build() {
            Ok(c) => c,
            Err(_) => return,
        };
        let url = format!("{}/api/v1/ingest", origin.trim_end_matches('/'));
        let payload = serde_json::json!({
            "app_key": app_key,
            "event": event,
            "platform": "desktop",
            "app_version": app_version,
            "client_id": client_id,
            "props": props,
        });
        if let Ok(resp) = client.post(url).json(&payload).send().await {
            if resp.status().as_u16() == 410 {
                DISABLED.store(true, Ordering::Relaxed);
            }
        }
    });
}
```

---

## 4. Verification & Status Codes

| Status | Meaning | Action |
| :--- | :--- | :--- |
| `202` | Event(s) accepted (`{ "accepted": N }`) | Working normally. |
| `400` | Missing `app_key` or malformed JSON | Check JSON payload & `app_key`. |
| `404` | Unknown `app_key` | Verify key matches LitePulse project. |
| `410` | Project telemetry suspended (Kill-Switch) | Stop sending for this session (`disabled = true`). |
| `413` | Request body exceeds `1 MB` | Split into smaller batches (<= 100 events). |
| `429` | Rate limit exceeded (`300 req/min/IP`) | Batch events instead of sending per keystroke/loop. |
