export type LitePulsePlatform = 'cli' | 'desktop' | 'server' | 'web';

export interface SendRequestOptions {
  /** LitePulse server origin (e.g. "https://stats.example.com"). Falls back to `process.env.LITEPULSE_URL`. */
  url?: string;
  /** Project app key (e.g. "lp_xxx"). Falls back to `process.env.LITEPULSE_KEY`. */
  appKey?: string;
  /** Event platform identifier. Defaults to `'cli'`. */
  platform?: LitePulsePlatform;
  /** Host application version (e.g. "1.4.2"). */
  appVersion?: string;
  /** Optional explicit OS override (auto-detected if omitted). */
  os?: string;
  /** Optional explicit CPU architecture override (auto-detected in Node if omitted). */
  arch?: string;
  /** Default authenticated user ID attached to events. */
  userId?: string;
  /** Stable anonymous client ID attached to events. */
  clientId?: string;
  /** Request timeout in milliseconds. Defaults to `400` for `'cli'` and `3000` for other platforms. */
  timeoutMs?: number;
  /** Skip reporting when `DO_NOT_TRACK=1`, `CI=true`, `LITEPULSE_DISABLED=1`, or `navigator.doNotTrack === '1'`. Defaults to `true`. */
  respectDoNotTrack?: boolean;
  /** Extra HTTP headers to include on ingest requests (e.g. trusted backend headers). */
  headers?: Record<string, string>;
  /** Explicit kill switch. Defaults to `true`. */
  enabled?: boolean;
  /** Optional custom `fetch` implementation (defaults to `globalThis.fetch`). */
  fetch?: typeof globalThis.fetch;
}

export interface LitePulseClientOptions extends SendRequestOptions {
  /** Maximum queued events before auto-flushing. Defaults to `20` (capped at `100`). */
  batchSize?: number;
  /** Periodic flush delay in milliseconds when events are queued. Defaults to `5000`. Set `0` to disable timer flushing. */
  flushIntervalMs?: number;
}

export interface TrackOptions {
  userId?: string;
  clientId?: string;
  appVersion?: string;
  url?: string;
  referer?: string;
  timestamp?: number;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  durationMs?: number;
  sessionId?: string;
}

export interface IngestEventInput extends TrackOptions {
  event: string;
  props?: Record<string, unknown>;
}

export interface SendResult {
  ok: boolean;
  status?: number;
  skipped?: boolean;
  suspended?: boolean;
  sentCount?: number;
  failedCount?: number;
}

export interface ReportPulseOptions extends LitePulseClientOptions, Omit<TrackOptions, 'url'> {
  event: string;
  props?: Record<string, unknown>;
  /** Event URL path (distinct from server origin `url`). */
  urlPath?: string;
}

export interface LitePulseClient {
  track(event: string, props?: Record<string, unknown>, extra?: TrackOptions): void;
  identify(userId: string | null, traits?: Record<string, unknown>): void;
  flush(): Promise<void>;
  close(): Promise<void>;
}

export interface ScriptConfigOptions {
  /** LitePulse server origin. Falls back to LITEPULSE_URL / NEXT_PUBLIC_LITEPULSE_URL / NUXT_PUBLIC_LITEPULSE_URL / PUBLIC_LITEPULSE_URL / VITE_LITEPULSE_URL. */
  url?: string;
  /** Project app key. Falls back to LITEPULSE_KEY / NEXT_PUBLIC_LITEPULSE_KEY / NUXT_PUBLIC_LITEPULSE_KEY / PUBLIC_LITEPULSE_KEY / VITE_LITEPULSE_KEY. */
  appKey?: string;
  /** Enable or disable script tag generation. Defaults to `true`. */
  enabled?: boolean;
  /** Enable hash-based route tracking (`data-hash="true"`). */
  hash?: boolean;
  /** Set `false` to disable auto pageview tracking (`data-auto="false"`). */
  auto?: boolean;
  /** Enable uncaught error tracking (`data-track-errors="true"`). */
  trackErrors?: boolean;
  /** Custom tracker script path or full URL (defaults to `"/t.js"`). */
  scriptPath?: string;
  /** Self-host `/t.js` locally: emits `src: scriptPath` (default `'/t.js'`) and auto-derives `data-api` from `apiUrl` or `url` / `LITEPULSE_URL`. */
  localScript?: boolean;
  /** Custom ingest API origin or endpoint URL (`data-api`), auto-appends `/api/v1/ingest` if bare origin. */
  apiUrl?: string;
}

export interface ScriptConfig {
  src: string;
  defer: true;
  'data-key': string;
  'data-api'?: string;
  'data-hash'?: 'true';
  'data-auto'?: 'false';
  'data-track-errors'?: 'true';
}

export interface BrowserTrackerOptions {
  /** LitePulse server origin (e.g. "https://stats.example.com"). */
  url: string;
  /** Project app key (e.g. "lp_xxx"). */
  appKey: string;
  /** Enable automatic pageview tracking on load & history navigation. Defaults to `true`. */
  auto?: boolean;
  /** Track hash routes (`window.location.hash`). Defaults to `false`. */
  hash?: boolean;
  /** Capture uncaught `error` and `unhandledrejection` events. Defaults to `false`. */
  trackErrors?: boolean;
  /** Skip tracking when `navigator.doNotTrack === '1'`. Defaults to `true`. */
  respectDoNotTrack?: boolean;
  /** Explicit kill switch. Defaults to `true`. */
  enabled?: boolean;
  /** Optional custom `fetch` implementation. */
  fetch?: typeof globalThis.fetch;
}

export interface BrowserTracker {
  track(event: string, props?: Record<string, unknown>): void;
  pageview(customPath?: string): void;
  identify(userId: string | null, traits?: Record<string, unknown>): void;
  trackError(error: unknown, props?: Record<string, unknown>): void;
  destroy(): void;
}

export interface RuntimeMetadata {
  os?: string;
  arch?: string;
  sdkVersion: string;
}
