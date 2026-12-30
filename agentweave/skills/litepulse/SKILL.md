---
name: litepulse
description: Manage LitePulse projects across multiple repositories via Agent Token APIs (overview, ensure, verify, query, funnels, update) and integrate standardized telemetry using @litepulse/vite (Vite React/Vue/PWA, bundleScript/localScript), @litepulse/vite/astro (Astro SSG & SSR), @litepulse/sdk (/ssr, /browser, /node tree-shakable subpaths, pull-script CLI), /t.js (static HTML/docs), or HTTP POST /api/v1/ingest (Python/Go/Rust). Trigger whenever adding, auditing, verifying, upgrading, or querying LitePulse analytics.
---

# LitePulse V2 — AI-Agent-First Integration & Analytics Guide

Follow the **single canonical path** for each scenario below. Never invent custom tracking wrappers or manual SPA router hooks when the standard package or `/t.js` handles it automatically.

---

## 0. Security & Commercial Guardrails (Mandatory)

1. **NEVER commit `LITEPULSE_TOKEN`** (`lp_pat_...`) to any business repository, tracked `.env`, or frontend bundle. Keep `LITEPULSE_URL` and `LITEPULSE_TOKEN` only in the operator/agent environment.
2. **Store project config in env vars, never hardcoded**: place `LITEPULSE_URL` and `LITEPULSE_KEY` (project `app_key`) in **GitHub Actions Variables** or deployment platform env vars (Vercel / Cloudflare / Docker). Put empty placeholders only in `.env.example`.
3. **Configure `allowed_origins` on web/SaaS projects** (e.g. `["example.com", "www.example.com"]`) so `localhost` and preview traffic are silently dropped server-side.
4. **Report critical commercial conversion events from the trusted backend ONLY**: billing/revenue events (`payment_succeeded`, `subscription_renewed`, `refund_issued`) **MUST** be emitted from the server via `@litepulse/sdk` (`platform: 'server'`) inside verified webhook/checkout handlers—never from the frontend browser.

---

## 1. Agent Token Multi-Repo Workflow

Requires two environment variables in your operator/agent shell (target origin defaults to `<ORIGIN>` when served from `/skill.md`):
- `LITEPULSE_URL` — your LitePulse server origin (no trailing slash, e.g. `<ORIGIN>`).
- `LITEPULSE_TOKEN` — an Agent Token (`lp_pat_...`, scopes: `projects:read`, `projects:write`, `stats:read`). Never commit into target repos.

### Step 0: Preflight Check & Onboarding (Run First)

Before calling any management or query API, silently check whether both env vars are available (never echo or log the token value):

```sh
[ -n "$LITEPULSE_URL" ] && echo "LITEPULSE_URL=set ($LITEPULSE_URL)" || echo "LITEPULSE_URL=missing"
[ -n "$LITEPULSE_TOKEN" ] && echo "LITEPULSE_TOKEN=set" || echo "LITEPULSE_TOKEN=missing"
```

- **If `LITEPULSE_URL` or `LITEPULSE_TOKEN` is missing**, pause and ask the user in one concise prompt:
  1. **LitePulse domain / URL** (`LITEPULSE_URL`, e.g. `https://stats.example.com`, no trailing slash). If this guide was fetched from `/skill.md`, reuse the instance URL from the banner above and just confirm it.
  2. **Agent API Token** (`LITEPULSE_TOKEN`, starts with `lp_pat_`): instruct the user to open their LitePulse console → **System Settings → Agent API Token** and generate one (enable `projects:read`, `projects:write`, `stats:read` for repo integration/management, or `stats:read` alone for read-only analytics).
  3. **Single-repo fallback**: if the user only needs to integrate one repo and already has its project `app_key` (`lp_...`), skip Section 1 and jump straight to Section 2.
- **Persist safely & verify**:
  - Recommend saving both exports globally in `~/.zshrc` or `~/.bashrc` (`export LITEPULSE_URL="..."` and `export LITEPULSE_TOKEN="lp_pat_..."`) instead of any repository file. Never write `LITEPULSE_TOKEN` to tracked files or `.env` inside business repos.
  - Once set, verify connectivity with Step 1 (`GET $LITEPULSE_URL/api/v1/projects/overview`). On `401`/`403`, tell the user the token is invalid, revoked, or missing the required scope rather than retrying blindly.

All project management endpoints below use the canonical `/api/v1/projects/...` prefix.

### Step 1: Discover & Audit Portfolio (`GET /api/v1/projects/overview`)

Inspect all projects, health (`active` | `stale` | `never` | `suspended`), `integration_mode`, `sdk_version`, and `last_event_at` before editing repos:

```sh
curl -fsSL "$LITEPULSE_URL/api/v1/projects/overview" \
  -H "Authorization: Bearer $LITEPULSE_TOKEN"
```

Response shape (`200 OK`):

```json
{
  "items": [
    {
      "project": {
        "id": 1,
        "name": "My App",
        "type": "saas",
        "app_key": "lp_...",
        "status": "active",
        "repo": "owner/my-app",
        "homepage": "https://myapp.com",
        "allowed_origins": ["myapp.com"],
        "integration_mode": "vite",
        "sdk_version": null,
        "last_event_at": 1735400000000
      },
      "today_uv": 12,
      "today_pv": 34,
      "yesterday_uv": 10,
      "yesterday_pv": 20,
      "uv_delta_pct": 20,
      "pv_delta_pct": 70,
      "sparkline_7d": [{ "date": "2026-12-23", "uv": 8, "pv": 15 }],
      "online_5m": 2,
      "last_event_at": 1735400000000,
      "health": "active"
    }
  ],
  "generated_at": 1735400000000
}
```

### Step 2: Idempotently Ensure Project or Update Metadata (`POST /api/v1/projects/ensure`, `PATCH /api/v1/projects/:id`)

`ensure` finds an existing project by `repo` (or matches existing `name` without a `repo`) or creates it—zero duplicates across batch runs. Returns `201` (`created: true`) or `200` (`created: false`) with `{ project: { id, app_key, ... }, created }`:

```sh
curl -fsSL -X POST "$LITEPULSE_URL/api/v1/projects/ensure" \
  -H "Authorization: Bearer $LITEPULSE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "repo": "owner/my-app",
    "name": "My App",
    "type": "saas",
    "homepage": "https://myapp.com",
    "allowed_origins": ["myapp.com", "www.myapp.com"],
    "integration_mode": "vite"
  }'
```

- `type`: `"web"` | `"saas"` | `"desktop"` (optional; defaults to `"web"`, invalid values return `400`).
- `integration_mode`: `"vite"` | `"script"` | `"sdk"` | `"http"`

To update an existing project's metadata (scope `projects:write`), call `PATCH /api/v1/projects/:id`:

```sh
curl -fsSL -X PATCH "$LITEPULSE_URL/api/v1/projects/<PROJECT_ID>" \
  -H "Authorization: Bearer $LITEPULSE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "allowed_origins": ["myapp.com", "www.myapp.com"], "integration_mode": "vite" }'
```

Accepts any subset of `{ name, type, status, repo, homepage, allowed_origins, integration_mode, sdk_version }`; returns `{ project }`.

### Step 3: Post-Integration Verification Loop (`GET /api/v1/projects/:id/verify`)

After integrating, send an `integration_probe` event (or emit a real event from your build/e2e test) and verify specifically with `event_name` + `window_minutes` so existing traffic never causes a false positive:

```sh
# 1. Send a synthetic probe event (use platform "cli" so web bot filters & origin checks don't drop it)
curl -fsSL -X POST "$LITEPULSE_URL/api/v1/ingest" \
  -H "Content-Type: application/json" \
  -d '{"app_key":"<APP_KEY>","event":"integration_probe","platform":"cli","client_id":"verify-probe"}'

# 2. Verify that exact probe event landed within the last 5 minutes
curl -fsSL "$LITEPULSE_URL/api/v1/projects/<PROJECT_ID>/verify?event_name=integration_probe&window_minutes=5" \
  -H "Authorization: Bearer $LITEPULSE_TOKEN"
```

Response shape (`200 OK`):

```json
{
  "project_id": 1,
  "verified": true,
  "window_minutes": 5,
  "event_count": 1,
  "last_event_at": 1735400000000,
  "recent_events": [
    {
      "event_name": "integration_probe",
      "platform": "cli",
      "url": null,
      "app_version": null,
      "created_at": 1735400000000
    }
  ]
}
```

### Step 4: On-Demand Business Analytics (`POST /api/v1/projects/:id/query`)

Query project-specific metrics directly via read-only aggregation (scope `stats:read`):
- `range`: `"today"` | `"yesterday"` | `"24h"` | `"7d"` | `"30d"` | `"90d"`
- `group_by`: built-in (`event_name`, `platform`, `utm_source`, `utm_medium`, `utm_campaign`, `country`, `os`, `browser`, `arch`, `device_type`, `app_version`, `url`, `referer`) or `props.<key>` (`^[a-zA-Z0-9_]+$`)
- `metrics`: `count`, `unique_users`, `sum:props.<key>`, `avg:props.<key>`

**Example A — SaaS revenue grouped by plan (last 30d):**

```sh
curl -fsSL -X POST "$LITEPULSE_URL/api/v1/projects/<PROJECT_ID>/query" \
  -H "Authorization: Bearer $LITEPULSE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "event_name": "payment_succeeded",
    "range": "30d",
    "tz": 480,
    "group_by": "props.plan",
    "metrics": ["count", "unique_users", "sum:props.amount", "avg:props.amount"]
  }'
```

Response shape (`200 OK`):

```json
{
  "project_id": 1,
  "range": "30d",
  "event_name": "payment_succeeded",
  "group_by": "props.plan",
  "metrics": ["count", "unique_users", "sum:props.amount", "avg:props.amount"],
  "rows": [
    {
      "group": "yearly",
      "values": { "count": 2, "unique_users": 2, "sum:props.amount": 398, "avg:props.amount": 199 }
    }
  ]
}
```

**Example B — CLI command usage grouped by command (last 7d):**

```sh
curl -fsSL -X POST "$LITEPULSE_URL/api/v1/projects/<PROJECT_ID>/query" \
  -H "Authorization: Bearer $LITEPULSE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "event_name": "cli_command",
    "range": "7d",
    "group_by": "props.command",
    "metrics": ["count", "unique_users"]
  }'
```

### Additional Project Endpoints (`/api/v1/projects/...`)

| Method & Path | Scope | Returns |
| :--- | :--- | :--- |
| `GET /api/v1/projects/:id/stats?range=7d` | `stats:read` | Summary KPIs, deltas, trend, breakdowns, UTM, errors |
| `GET /api/v1/projects/:id/funnels` | `projects:read` / `stats:read` | `{ funnels: [{ id, project_id, name, steps, created_at, updated_at }] }` |
| `GET /api/v1/projects/:id/funnels/:funnelId/report?range=30d` | `stats:read` | Ordered step conversion & drop-off rates (`0–100%`) |
| `GET /api/v1/projects/:id/retention?days=14` | `stats:read` | DAU/WAU/MAU, stickiness, D1/D7/D30 cohort matrix (`0–100%`) |
| `GET /api/v1/projects/:id/users/:userId/timeline?limit=50` | `stats:read` | Chronological events for a single `user_id` |

---

## 2. Standard Integration Matrix (Single Canonical Path)

| Target Project | Canonical Integration | Package Scope | `integration_mode` |
| :--- | :--- | :--- | :--- |
| Vite SPA / PWA (React, Vue, Svelte, Solid) | `@litepulse/vite` | `devDependencies` | `vite` |
| Astro (both **SSG** and **SSR**) | `@litepulse/vite/astro` | `devDependencies` | `vite` |
| Next.js / Nuxt / SvelteKit / generic SSR | `@litepulse/sdk/ssr` (`getScriptConfig` / `buildScriptTag`) | `dependencies` | `script` |
| React / Vue / Next.js Client (bundled, no `<script>`) | `@litepulse/sdk/browser` (`createBrowserTracker`) | `dependencies` | `sdk` |
| Plain HTML / VuePress / Rspress | `<script defer src="<ORIGIN>/t.js">` | None | `script` |
| Node CLI / Electron Main / Node Backend / Chrome MV3 SW | `@litepulse/sdk/node` (or `@litepulse/sdk`) | `dependencies` | `sdk` |
| Other Languages (Python / Go / Rust) | `POST <ORIGIN>/api/v1/ingest` | None | `http` |

---

### 2.1 Vite Projects (React / Vue / PWA) & Astro (SSG + SSR) → `@litepulse/vite`

Zero runtime dependencies. Automatically skips `dev` (`serve`) to prevent localhost noise, safe for `vite-plugin-pwa` precache hashing, and skips cleanly with a warning if env vars are unset.

```sh
pnpm add -D @litepulse/vite
```

**Vite SPA / PWA (`vite.config.ts`)** — auto-detects React / Vue / Svelte / Solid (relying on `/t.js` automatic history/hash tracking—**never** write manual router hooks):

```ts
import { defineConfig } from 'vite';
import { litepulse } from '@litepulse/vite';

export default defineConfig({
  plugins: [
    litepulse({
      // Reads LITEPULSE_URL / VITE_LITEPULSE_URL and LITEPULSE_KEY / VITE_LITEPULSE_KEY automatically
      // inject: 'module',   // zero <head> script tag; auto-imports virtual:litepulse/init with full tree shaking & zero React/Vue/Node coupling
      // bundleScript: true, // fetch /t.js at build time (3s timeout -> cache -> remote fallback) & emit into dist/
      // localScript: true,  // serve /t.js from your own origin (auto-derives data-api from LITEPULSE_URL)
      // hash: true,         // enable for hash-routed SPAs
      // trackErrors: true,  // optional uncaught error tracking
    }),
  ],
});
```

**Astro SSG & Astro SSR (`astro.config.mjs`)** — uses `astro:config:setup` + `injectScript('head-inline', ...)` so **all SSG and SSR pages** are injected automatically without modifying Layout files:

```js
import { defineConfig } from 'astro/config';
import { litepulseAstro } from '@litepulse/vite/astro';

export default defineConfig({
  integrations: [
    litepulseAstro({
      // Reads LITEPULSE_URL / VITE_LITEPULSE_URL / PUBLIC_LITEPULSE_URL and LITEPULSE_KEY / VITE_LITEPULSE_KEY / PUBLIC_LITEPULSE_KEY
      // trackErrors: true,
    }),
  ],
});
```

---

### 2.2 Next.js / SSR Frameworks & Non-Vite Web → `getScriptConfig` / `/t.js`

#### Next.js / Nuxt / SvelteKit (1-Line SSR Integration, Zero Router Code)

Install `@litepulse/sdk` (tree-shakable, `"sideEffects": false`) and render the standard `<script defer>` props once in your root layout using the pure `@litepulse/sdk/ssr` subpath—`/t.js` tracks App Router / Pages Router / SPA navigations automatically via `history.pushState` and `popstate`:

```tsx
// Next.js app/layout.tsx
import { getScriptConfig } from '@litepulse/sdk/ssr';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Reads LITEPULSE_URL / NEXT_PUBLIC_LITEPULSE_URL and LITEPULSE_KEY / NEXT_PUBLIC_LITEPULSE_KEY
  const lp = getScriptConfig();
  // For self-hosted /t.js without duplicating the server URL:
  // const lp = getScriptConfig({ localScript: true });
  return (
    <html>
      <head>{lp && <script {...lp} />}</head>
      <body>{children}</body>
    </html>
  );
}
```

For string-template SSR (Nuxt, SvelteKit, Hono, Express), import `buildScriptTag` from `@litepulse/sdk/ssr`, which returns `<script defer src="..." data-key="..."></script>` (or `""` if unconfigured).

> **Subpath isolation**: `@litepulse/sdk/ssr` ships only the script-tag helpers, `@litepulse/sdk/browser` ships only the browser tracker, and `@litepulse/sdk/node` ships only the Node/CLI/server client & HTTP primitives. The root `@litepulse/sdk` entry remains backward compatible.

#### Plain HTML / VuePress / Rspress

Add one `<script>` tag inside `<head>`:

```html
<script defer src="<ORIGIN>/t.js" data-key="<APP_KEY>"></script>
```

Built-in `/t.js` capabilities (zero cookies, `keepalive: true`, HTTP `410` circuit breaker):
- Auto-tracks `$pageview` (load + `history.pushState` / `popstate`), extracts `utm_source` / `utm_medium` / `utm_campaign`, and records page stay duration on `visibilitychange` / `pagehide` without inflating PV.
- Optional attributes: `data-hash="true"` (hash-routed SPAs), `data-track-errors="true"` (uncaught JS errors & unhandled rejections), `data-auto="false"` (manual pageviews), `data-api="<ORIGIN>/api/v1/ingest"` (proxied/self-hosted script).

#### Strict CSP / Same-Origin Hosting (Optional)

- **Vite virtual-module mode (zero `<head>` script tag)**: pass `inject: 'module'` to `litepulse()` (in `@litepulse/vite`). It auto-imports `virtual:litepulse/init` into the build bundle with zero React/Vue/Node/SSR coupling and no separate `@litepulse/sdk` install—unused features (`trackErrors`, `hash`) are omitted so Rollup tree-shakes them cleanly.
- **Vite build-time bundling**: pass `bundleScript: true` to `litepulse()` (in `@litepulse/vite`). It fetches `/t.js` during `vite build` (3s timeout), caches it under `node_modules/.cache/litepulse/t.js`, emits `litepulse.js` into `dist/` honoring `config.base`, and auto-falls back to cache or remote `<script>` on timeout/offline so builds never fail.
- **Pull `/t.js` locally into `public/t.js`** using the bundled CLI (supports `--format json`):
  ```sh
  # If @litepulse/sdk is installed in the repo:
  pnpm exec litepulse-sdk pull-script --url "$LITEPULSE_URL" --out public/t.js --format json
  # Or one-off without installing:
  npx --package=@litepulse/sdk litepulse-sdk pull-script --url "$LITEPULSE_URL" --out public/t.js --format json
  ```
  Then pass `localScript: true` to `getScriptConfig({ localScript: true })`, `litepulse({ localScript: true })`, or `litepulseAstro({ localScript: true })`—`data-api` is automatically derived from `LITEPULSE_URL` (no duplicate domain config). For plain HTML, use `<script defer src="/t.js" data-key="<APP_KEY>" data-api="<ORIGIN>/api/v1/ingest"></script>`.
- **Or bundle directly with zero `<script>` tag** via the pure `@litepulse/sdk/browser` subpath (pure `fetch` + `history.pushState`/`popstate`/`hashchange`; call `.destroy()` on unmount):
  ```ts
  import { createBrowserTracker } from '@litepulse/sdk/browser';
  const lp = createBrowserTracker({ url, appKey, hash: false, trackErrors: true });
  ```

#### Browser Event API & TypeScript Types (shared by `@litepulse/vite` & `/t.js`)

Fetch zero-dependency TypeScript types:

```sh
curl -fsSL "$LITEPULSE_URL/t.d.ts" -o src/litepulse.d.ts
```

Prefer declarative `data-track` attributes for clicks; always optional-chain `window.tracker?.`:

```html
<button data-track="upgrade_clicked" data-track-plan-tier="pro">Upgrade</button>
```

```ts
window.tracker?.identify(user.id, { plan: user.plan }); // pass null on logout
window.tracker?.track('export_csv', { rows: 120 });
window.tracker?.trackError(err, { module: 'checkout' });
window.tracker?.pageview('/app/onboarding/done'); // when data-auto="false"
```

---

### 2.3 Non-Web TS/JS (Node CLI / Electron Main / Node Backend / Chrome MV3 SW) → `@litepulse/sdk/node`

Zero runtime dependencies (standard `fetch` + `AbortSignal.timeout`). Guarantees:
- Never throws; trips circuit breaker on HTTP `410 Gone`.
- **Non-blocking CLI exit** (400ms default timeout for `cli`, timers `.unref()`'d).
- Auto-skips when `CI=true`, `DO_NOT_TRACK=1`, or `LITEPULSE_DISABLED=1`.
- Auto-populates `os`, `arch`, and `sdk_version`.

```sh
pnpm add @litepulse/sdk
```

**CLI / Electron Main / Chrome MV3 Service Worker (`createClient`):**

```ts
import { createClient } from '@litepulse/sdk/node';

const pulse = createClient({
  // Falls back to process.env.LITEPULSE_URL and process.env.LITEPULSE_KEY
  platform: 'cli', // 'cli' | 'desktop' | 'server' | 'web'
  appVersion: pkg.version,
  clientId, // anonymous persistent UUID (never PII)
});

pulse.track('cli_command', { command: 'build', success: true });
await pulse.close(); // bounded flush before CLI exit
```

**Trusted Backend Commercial Conversions (`reportPulse` — mandatory for payments):**

```ts
import { reportPulse } from '@litepulse/sdk/node';

// Call from verified payment webhook / backend fulfillment handler ONLY
await reportPulse({
  platform: 'server',
  event: 'payment_succeeded',
  userId: order.userId,
  props: { plan: order.plan, amount: order.amountCents / 100, currency: order.currency },
});
```

**Low-Level HTTP Primitives (`sendEvent` / `sendBatch`)** — direct non-throwing calls returning `{ ok, status, skipped, suspended }` (auto-chunks >100 events):

```ts
import { sendEvent, sendBatch } from '@litepulse/sdk/node';

await sendEvent({ platform: 'server' }, { event: 'job_finished', props: { ok: true } });
await sendBatch({ platform: 'cli', clientId }, [{ event: 'step_1' }, { event: 'step_2' }]);
```

---

### 2.4 Other Languages (Python / Go / Rust) → `POST <ORIGIN>/api/v1/ingest`

Send fire-and-forget async `POST` JSON requests (max `1 MB`; batch `events` ≤ `100` items). Always set `platform` explicitly (`"cli"` | `"desktop"` | `"server"`) to bypass web bot UA filtering:

```json
{
  "app_key": "<APP_KEY>",
  "event": "cli_command",
  "platform": "cli",
  "app_version": "1.2.0",
  "client_id": "550e8400-e29b-41d4-a716-446655440000",
  "os": "macOS",
  "arch": "arm64",
  "props": { "command": "deploy", "duration_ms": 420 }
}
```

Required safeguards: 3–5s timeout, non-blocking background thread/goroutine/task, swallow errors, skip when `CI=true` / `DO_NOT_TRACK=1` / `LITEPULSE_DISABLED=1`, and disable for the session on HTTP `410 Gone`.

Minimal Python stdlib template:

```python
import json, os, platform, threading, urllib.error, urllib.request

_URL = os.getenv("LITEPULSE_URL", "<ORIGIN>").rstrip("/") + "/api/v1/ingest"
_KEY = os.getenv("LITEPULSE_KEY", "")
_disabled = os.getenv("CI") == "true" or os.getenv("DO_NOT_TRACK") == "1" or os.getenv("LITEPULSE_DISABLED") == "1"

def track(event: str, props: dict | None = None, *, client_id: str, app_version: str, plat: str = "cli") -> None:
    if _disabled or not _KEY:
        return
    body = json.dumps({
        "app_key": _KEY, "event": event, "platform": plat, "app_version": app_version,
        "client_id": client_id, "os": platform.system(), "arch": platform.machine(), "props": props or {},
    }).encode()
    def _send() -> None:
        global _disabled
        req = urllib.request.Request(_URL, data=body, headers={"Content-Type": "application/json"}, method="POST")
        try:
            urllib.request.urlopen(req, timeout=4).close()
        except urllib.error.HTTPError as e:
            if e.code == 410: _disabled = True
        except Exception:
            pass
    threading.Thread(target=_send, daemon=True).start()
```

---

## 3. Status Codes & Limits

| Status | Meaning | Action |
| :--- | :--- | :--- |
| `202` | Accepted (`{ "accepted": N }`; `0` if dropped by `allowed_origins` or bot filter) | Working normally; check `allowed_origins` if `0`. |
| `400` | Missing `app_key`, invalid `type` / `query` prop key, or malformed JSON | Fix payload (`props.<key>` must match `^[a-zA-Z0-9_]+$`). |
| `401` / `403` | Invalid/revoked Agent Token or missing scope | Rotate token or grant `projects:read` / `projects:write` / `stats:read`. |
| `404` | Unknown `app_key` or project ID | Verify via `POST /api/v1/projects/ensure`. |
| `410` | Project suspended (Kill-Switch) | Trip session circuit breaker and stop sending. |
| `413` | Body exceeds `1 MB` | Batch ≤ 100 events per request. |
| `429` | Event-count rate limit exceeded (500 events/min/IP or per-project burst cap) | Batch events and avoid per-loop tracking. |
