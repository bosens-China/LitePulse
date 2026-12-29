import {
  buildIngestUrl,
  createTimeoutSignal,
  getRuntimeMetadata,
  MAX_BATCH_SIZE,
  normalizeTimeoutMs,
  readEnv,
  safeJsonStringify,
  shouldSkipForDoNotTrack,
} from './runtime.js';
import type {
  IngestEventInput,
  LitePulsePlatform,
  SendRequestOptions,
  SendResult,
} from './types.js';

export interface SerializedEvent {
  event: string;
  user_id?: string;
  client_id?: string;
  app_version?: string;
  url?: string;
  referer?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  duration_ms?: number;
  session_id?: string;
  props?: Record<string, unknown>;
  timestamp: number;
}

export function serializeEventInput(
  input: IngestEventInput,
  defaults: { userId?: string; clientId?: string } = {}
): SerializedEvent | null {
  const cleanEvent = typeof input?.event === 'string' ? input.event.trim() : '';
  if (!cleanEvent) {
    return null;
  }

  const item: SerializedEvent = {
    event: cleanEvent,
    timestamp:
      typeof input.timestamp === 'number' && Number.isFinite(input.timestamp)
        ? Math.floor(input.timestamp)
        : Date.now(),
  };

  const uid = input.userId?.trim() || defaults.userId?.trim();
  if (uid) item.user_id = uid;

  const cid = input.clientId?.trim() || defaults.clientId?.trim();
  if (cid) item.client_id = cid;

  const ver = input.appVersion?.trim();
  if (ver) item.app_version = ver;

  const eventUrl = input.url?.trim();
  if (eventUrl) item.url = eventUrl;

  const eventReferer = input.referer?.trim();
  if (eventReferer) item.referer = eventReferer;

  const utmSource = input.utmSource?.trim();
  if (utmSource) item.utm_source = utmSource;

  const utmMedium = input.utmMedium?.trim();
  if (utmMedium) item.utm_medium = utmMedium;

  const utmCampaign = input.utmCampaign?.trim();
  if (utmCampaign) item.utm_campaign = utmCampaign;

  if (
    typeof input.durationMs === 'number' &&
    Number.isFinite(input.durationMs) &&
    input.durationMs >= 0
  ) {
    item.duration_ms = Math.floor(input.durationMs);
  }

  const sessionId = input.sessionId?.trim();
  if (sessionId) item.session_id = sessionId;

  if (input.props && typeof input.props === 'object' && !Array.isArray(input.props)) {
    item.props = { ...input.props };
  }

  return item;
}

export async function postSerializedChunk(
  options: SendRequestOptions,
  chunk: SerializedEvent[]
): Promise<SendResult> {
  try {
    if (options.enabled === false) {
      return { ok: false, skipped: true };
    }
    const respectDoNotTrack = options.respectDoNotTrack ?? true;
    if (respectDoNotTrack && shouldSkipForDoNotTrack()) {
      return { ok: false, skipped: true };
    }

    const ingestUrl = buildIngestUrl(options.url ?? readEnv('LITEPULSE_URL'));
    const appKey = (options.appKey ?? readEnv('LITEPULSE_KEY') ?? '').trim();
    if (!ingestUrl || !appKey || chunk.length === 0) {
      return { ok: false, skipped: true };
    }

    const fetchFn =
      options.fetch ?? (typeof globalThis.fetch === 'function' ? globalThis.fetch : null);
    if (!fetchFn) {
      return { ok: false, skipped: true };
    }

    const platform: LitePulsePlatform = options.platform ?? 'cli';
    const timeoutMs = normalizeTimeoutMs(options.timeoutMs, platform);
    const runtimeMeta = getRuntimeMetadata();

    const payload: Record<string, unknown> = {
      app_key: appKey,
      platform,
      sdk_version: runtimeMeta.sdkVersion,
      events: chunk,
    };

    const appVersion = options.appVersion?.trim();
    if (appVersion) payload.app_version = appVersion;

    const os = options.os?.trim() || runtimeMeta.os;
    if (os) payload.os = os;

    const arch = options.arch?.trim() || runtimeMeta.arch;
    if (arch) payload.arch = arch;

    const body = safeJsonStringify(payload);
    if (!body) {
      return { ok: false, skipped: true };
    }

    const { signal, cleanup } = createTimeoutSignal(timeoutMs);
    try {
      const headers: Record<string, string> = {
        ...(options.headers ?? {}),
        'Content-Type': 'application/json',
      };
      const res = await fetchFn(ingestUrl, {
        method: 'POST',
        headers,
        body,
        signal,
      });

      if (res && res.status === 410) {
        return { ok: false, status: 410, suspended: true, sentCount: 0, failedCount: chunk.length };
      }

      const ok = Boolean(res && res.ok);
      return {
        ok,
        status: res?.status,
        sentCount: ok ? chunk.length : 0,
        failedCount: ok ? 0 : chunk.length,
      };
    } catch {
      return { ok: false, sentCount: 0, failedCount: chunk.length };
    } finally {
      cleanup();
    }
  } catch {
    return { ok: false, sentCount: 0, failedCount: chunk.length };
  }
}

/**
 * Low-level HTTP primitive: sends a batch of events directly to LitePulse `POST /api/v1/ingest`.
 * Automatically chunks batches larger than 100 events, aggregates failures accurately, and never throws.
 */
export async function sendBatch(
  options: SendRequestOptions,
  events: IngestEventInput[]
): Promise<SendResult> {
  try {
    if (!Array.isArray(events) || events.length === 0) {
      return { ok: false, skipped: true };
    }

    const defaults = { userId: options.userId, clientId: options.clientId };
    const serialized: SerializedEvent[] = [];
    for (const evt of events) {
      const item = serializeEventInput(evt, defaults);
      if (item) {
        serialized.push(item);
      }
    }

    if (serialized.length === 0) {
      return { ok: false, skipped: true };
    }

    let totalSent = 0;
    let totalFailed = 0;
    let lastStatus: number | undefined;
    let anyFailed = false;

    for (let i = 0; i < serialized.length; i += MAX_BATCH_SIZE) {
      const chunk = serialized.slice(i, i + MAX_BATCH_SIZE);
      const result = await postSerializedChunk(options, chunk);
      if (result.skipped) {
        return result;
      }
      if (result.suspended) {
        const remaining = serialized.length - i;
        return {
          ok: false,
          status: 410,
          suspended: true,
          sentCount: totalSent,
          failedCount: totalFailed + remaining,
        };
      }
      lastStatus = result.status ?? lastStatus;
      totalSent += result.sentCount ?? (result.ok ? chunk.length : 0);
      totalFailed += result.failedCount ?? (result.ok ? 0 : chunk.length);
      if (!result.ok) {
        anyFailed = true;
      }
    }

    return {
      ok: !anyFailed,
      status: lastStatus,
      sentCount: totalSent,
      failedCount: totalFailed,
    };
  } catch {
    return { ok: false };
  }
}

/**
 * Low-level HTTP primitive: sends a single event directly to LitePulse `POST /api/v1/ingest`.
 * Never throws.
 */
export async function sendEvent(
  options: SendRequestOptions,
  event: IngestEventInput
): Promise<SendResult> {
  return sendBatch(options, [event]);
}
