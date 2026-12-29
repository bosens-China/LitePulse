# @litepulse/vite

Zero-dependency Vite plugin and Astro integration that injects the LitePulse analytics tracker script (`/t.js`) at build time.

- **Dev-safe by default**: disabled in `vite` dev (`serve`) and `astro dev` to prevent localhost noise
- **`.env` auto-loading**: reads non-prefixed `LITEPULSE_URL` / `LITEPULSE_KEY` as well as `VITE_LITEPULSE_*` / `PUBLIC_LITEPULSE_*` from `.env` files during build
- **Smart framework detection**: detects React, Vue, Svelte, Solid, and Astro automatically (and warns on SvelteKit / Nuxt / VitePress to prefer `@litepulse/sdk/ssr`)
- **Astro SSG + SSR support**: use `@litepulse/vite/astro` to inject across all static and server-rendered pages without touching Layout files
- **Build-time bundling (`bundleScript: true`)**: fetches `/t.js` during `vite build` (3s timeout → local cache fallback → remote fallback) and emits it into `dist/` honoring `config.base`
- **Virtual module auto-import (`inject: 'module'`)**: zero `<head>` `<script>` tag and zero manual `import` in `main.ts` — bundles only enabled features into your JS graph with full Rollup tree shaking and zero React/Vue/Node coupling
- **Self-hosted local script (`localScript: true`)**: emits `src: '/t.js'` and auto-derives `data-api` from `LITEPULSE_URL` / `url` without duplicating the server domain
- **PWA-ready**: injects cleanly without breaking `vite-plugin-pwa` precache manifest hashing (uses `order: 'pre'` for remote/module injection and `order: 'post'` for root-relative bundled/local scripts to avoid Vite non-module warnings)

## Install

```bash
pnpm add -D @litepulse/vite
```

## Vite Usage (React / Vue / Svelte / Solid / SPA / PWA)

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import litepulse from '@litepulse/vite';

export default defineConfig({
  plugins: [
    litepulse({
      // Reads LITEPULSE_URL / LITEPULSE_KEY from process.env or .env automatically
      // Optional: fetch /t.js into dist/ with 3s timeout + cache fallback
      bundleScript: true,
    }),
  ],
});
```

## Astro Usage (SSG & SSR)

```ts
// astro.config.mjs
import { defineConfig } from 'astro/config';
import litepulseAstro from '@litepulse/vite/astro';

export default defineConfig({
  integrations: [
    litepulseAstro({
      // Optional: falls back to LITEPULSE_URL / VITE_LITEPULSE_URL / PUBLIC_LITEPULSE_URL
      // Set localScript: true after running `litepulse-sdk pull-script` for strict CSP
      url: 'https://stats.example.com',
      appKey: 'lp_your_app_key',
    }),
  ],
});
```

## Options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `url` | `string` | `LITEPULSE_URL` / `VITE_LITEPULSE_URL` / `PUBLIC_LITEPULSE_URL` | LitePulse server origin |
| `appKey` | `string` | `LITEPULSE_KEY` / `VITE_LITEPULSE_KEY` / `PUBLIC_LITEPULSE_KEY` | Project `app_key` |
| `enabled` | `boolean` | `true` in `build`, `false` in `serve`/`dev` | Override injection toggle |
| `inject` | `'script' \| 'module'` | `'script'` | `'script'` injects `<head>` `<script>` tag; `'module'` auto-imports `virtual:litepulse/init` with full tree shaking |
| `hash` | `boolean` | `false` | Emit `data-hash="true"` for hash routing |
| `auto` | `boolean` | `true` | Set `false` to emit `data-auto="false"` |
| `trackErrors` | `boolean` | `false` | Emit `data-track-errors="true"` for uncaught error tracking |
| `scriptPath` | `string` | `'/t.js'` | Custom tracker script path |
| `localScript` | `boolean` | `false` | Emit local `scriptPath` as `src` and auto-derive `data-api` from `url` / `apiUrl` |
| `apiUrl` | `string` | — | Explicit ingest origin or endpoint (`data-api`) |
| `bundleScript` | `boolean` | `false` | Fetch `/t.js` at build time (3s timeout → cache → remote fallback) and emit into `dist/` |
| `bundleScriptTimeoutMs` | `number` | `3000` | Fetch timeout in ms for `bundleScript` |
| `bundleScriptFileName` | `string` | `'litepulse.js'` | Emitted asset filename for `bundleScript` |
| `cacheDir` | `string` | `node_modules/.cache/litepulse` | Local cache directory for `bundleScript` fallback |

## License

MIT
