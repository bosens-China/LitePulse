# @litepulse/sdk

Zero-dependency LitePulse telemetry SDK with tree-shakable subpath exports (`sideEffects: false`) for Node.js CLIs, Electron main processes, backend services, SSR frameworks (Next.js / Nuxt / SvelteKit), browsers, and Chrome Extension MV3 Service Workers.

- **Subpath exports for minimal bundles**:
  - `@litepulse/sdk/browser` — pure `createBrowserTracker` (no Node/CLI queue or SSR code)
  - `@litepulse/sdk/node` — pure `createClient`, `reportPulse`, `sendEvent`, `sendBatch` (no browser DOM/history code)
  - `@litepulse/sdk/ssr` — pure `getScriptConfig`, `buildScriptTag` (no tracker/transport runtime)
  - `@litepulse/sdk` — full root re-export (100% backward compatible)
- **Non-blocking & crash-proof**: never throws unhandled errors, short CLI timeout (`400ms` default), `.unref()` timers
- **Privacy & CI safe**: automatically skips reporting when `DO_NOT_TRACK=1`, `CI=true`, `LITEPULSE_DISABLED=1`, or `navigator.doNotTrack === '1'`
- **Bundler-safe & runtime aware**: zero `node:os` / `node:fs` imports in runtime library code, build-time injected `sdk_version` from `package.json`, auto-populated `os`/`arch` in Node.js

## Install

```bash
pnpm add @litepulse/sdk
```

## Quick Start

### 1. Browser direct import (`@litepulse/sdk/browser`)

```ts
import { createBrowserTracker } from '@litepulse/sdk/browser';

const tracker = createBrowserTracker({
  url: 'https://stats.example.com',
  appKey: 'lp_your_app_key',
});

tracker.track('cta_clicked', { location: 'hero' });
```

### 2. Node.js CLI / Server (`@litepulse/sdk/node`)

```ts
import { reportPulse, createClient } from '@litepulse/sdk/node';

// One-liner for CLIs & scripts (falls back to LITEPULSE_URL and LITEPULSE_KEY)
await reportPulse('cli.build', {
  platform: 'cli',
  appVersion: '1.2.0',
  props: { durationMs: 320 },
});

// Long-lived client for servers, Electron, or MV3 Service Workers
const pulse = createClient({ platform: 'server', appVersion: '2.0.0' });
pulse.identify('user_123', { plan: 'pro' });
pulse.track('billing.paid', { amount: 2900, currency: 'USD' });
await pulse.close();
```

### 3. Next.js / SSR 1-line script helper (`@litepulse/sdk/ssr`)

```tsx
// app/layout.tsx
import { getScriptConfig } from '@litepulse/sdk/ssr';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Set localScript: true to emit src="/t.js" with data-api derived from LITEPULSE_URL
  const lp = getScriptConfig({ enabled: process.env.NODE_ENV === 'production' });
  return (
    <html>
      <head>{lp && <script {...lp} />}</head>
      <body>{children}</body>
    </html>
  );
}
```

### 4. Self-host `/t.js` for strict CSP (`pull-script` CLI)

```bash
pnpm exec litepulse-sdk pull-script --url https://stats.example.com --out public/t.js --format json
# Or without installing
npx --package=@litepulse/sdk litepulse-sdk pull-script --url https://stats.example.com --out public/t.js --format json
```

## License

MIT
