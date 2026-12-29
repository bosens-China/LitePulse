import {
  buildIngestUrl,
  getSdkVersion,
  MAX_BATCH_SIZE,
  readEnv,
  shouldSkipForDoNotTrack,
  unrefTimer,
} from './runtime.js';
import { postSerializedChunk, sendBatch, sendEvent, serializeEventInput } from './transport.js';
import type { SerializedEvent } from './transport.js';
import type {
  LitePulseClient,
  LitePulseClientOptions,
  LitePulsePlatform,
  ReportPulseOptions,
  TrackOptions,
} from './types.js';

export type {
  IngestEventInput,
  LitePulseClient,
  LitePulseClientOptions,
  LitePulsePlatform,
  ReportPulseOptions,
  RuntimeMetadata,
  SendRequestOptions,
  SendResult,
  TrackOptions,
} from './types.js';

export { getSdkVersion, sendBatch, sendEvent };

const DEFAULT_BATCH_SIZE = 20;
const DEFAULT_FLUSH_INTERVAL_MS = 5000;

function normalizeBatchSize(raw: number | undefined): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_BATCH_SIZE;
  }
  return Math.max(1, Math.min(MAX_BATCH_SIZE, Math.floor(raw)));
}

function normalizeFlushIntervalMs(raw: number | undefined): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return Math.floor(raw);
  }
  return DEFAULT_FLUSH_INTERVAL_MS;
}

export function createClient(options: LitePulseClientOptions = {}): LitePulseClient {
  const platform: LitePulsePlatform = options.platform ?? 'cli';
  const respectDoNotTrack = options.respectDoNotTrack ?? true;
  const explicitlyDisabled = options.enabled === false;
  const ingestUrl = buildIngestUrl(options.url ?? readEnv('LITEPULSE_URL'));
  const appKey = (options.appKey ?? readEnv('LITEPULSE_KEY') ?? '').trim();
  const defaultClientId = options.clientId?.trim() || undefined;
  const batchSize = normalizeBatchSize(options.batchSize);
  const flushIntervalMs = normalizeFlushIntervalMs(options.flushIntervalMs);

  let currentUserId: string | undefined = options.userId?.trim() || undefined;
  let circuitOpen = false;
  let closed = false;
  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  const queue: SerializedEvent[] = [];
  const inFlight = new Set<Promise<void>>();

  const isDisabled = (): boolean => {
    if (explicitlyDisabled || circuitOpen || !ingestUrl || !appKey) {
      return true;
    }
    if (respectDoNotTrack && shouldSkipForDoNotTrack()) {
      return true;
    }
    return false;
  };

  const clearFlushTimer = (): void => {
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
  };

  const scheduleFlush = (): void => {
    if (flushIntervalMs <= 0 || flushTimer !== null || closed || circuitOpen) {
      return;
    }
    flushTimer = setTimeout(() => {
      flushTimer = null;
      void flush();
    }, flushIntervalMs);
    unrefTimer(flushTimer);
  };

  const flush = async (): Promise<void> => {
    try {
      clearFlushTimer();

      if (isDisabled()) {
        queue.length = 0;
        if (inFlight.size > 0) {
          await Promise.allSettled(Array.from(inFlight));
        }
        return;
      }

      if (queue.length > 0) {
        const drained = queue.splice(0, queue.length);
        const task = (async () => {
          for (let i = 0; i < drained.length; i += MAX_BATCH_SIZE) {
            if (circuitOpen) {
              break;
            }
            const res = await postSerializedChunk(
              {
                ...options,
                platform,
                url: ingestUrl ?? options.url,
                appKey,
                respectDoNotTrack,
              },
              drained.slice(i, i + MAX_BATCH_SIZE)
            );
            if (res.suspended) {
              circuitOpen = true;
              queue.length = 0;
              clearFlushTimer();
              break;
            }
          }
        })();

        inFlight.add(task);
        try {
          await task;
        } finally {
          inFlight.delete(task);
        }
      }

      if (inFlight.size > 0) {
        await Promise.allSettled(Array.from(inFlight));
      }
    } catch {
      // Never throw
    }
  };

  const track = (event: string, props?: Record<string, unknown>, extra?: TrackOptions): void => {
    try {
      if (closed || isDisabled()) {
        return;
      }

      const item = serializeEventInput(
        {
          ...(extra ?? {}),
          event,
          props,
        },
        {
          userId: currentUserId,
          clientId: defaultClientId,
        }
      );
      if (!item) {
        return;
      }

      queue.push(item);

      if (queue.length >= batchSize) {
        void flush();
      } else {
        scheduleFlush();
      }
    } catch {
      // Never throw
    }
  };

  const identify = (userId: string | null, traits?: Record<string, unknown>): void => {
    try {
      if (closed) {
        return;
      }
      const cleanId = userId == null ? '' : String(userId).trim();
      currentUserId = cleanId || undefined;
      if (
        cleanId &&
        traits &&
        typeof traits === 'object' &&
        !Array.isArray(traits) &&
        Object.keys(traits).length > 0
      ) {
        track('$identify', traits);
      }
    } catch {
      // Never throw
    }
  };

  const close = async (): Promise<void> => {
    try {
      closed = true;
      clearFlushTimer();
      await flush();
    } catch {
      // Never throw
    }
  };

  return {
    track,
    identify,
    flush,
    close,
  };
}

export async function reportPulse(options: ReportPulseOptions): Promise<void>;
export async function reportPulse(
  event: string,
  options?: Omit<ReportPulseOptions, 'event'>
): Promise<void>;
export async function reportPulse(
  eventOrOptions: string | ReportPulseOptions,
  maybeOptions?: Omit<ReportPulseOptions, 'event'>
): Promise<void> {
  try {
    const resolved: ReportPulseOptions =
      typeof eventOrOptions === 'string'
        ? { ...(maybeOptions ?? {}), event: eventOrOptions }
        : eventOrOptions;

    const {
      event,
      props,
      urlPath,
      referer,
      timestamp,
      utmSource,
      utmMedium,
      utmCampaign,
      durationMs,
      sessionId,
      ...clientOptions
    } = resolved;
    const client = createClient({
      ...clientOptions,
      batchSize: 1,
      flushIntervalMs: 0,
    });

    client.track(event, props, {
      userId: clientOptions.userId,
      clientId: clientOptions.clientId,
      appVersion: clientOptions.appVersion,
      url: urlPath,
      referer,
      timestamp,
      utmSource,
      utmMedium,
      utmCampaign,
      durationMs,
      sessionId,
    });

    await client.close();
  } catch {
    // Never throw
  }
}
