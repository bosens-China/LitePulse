import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../types.ts';

interface RateLimitOptions {
  /** Window length in milliseconds */
  windowMs: number;
  /** Maximum requests allowed per key within windowMs */
  maxRequests: number;
  /** Prefix separating independent buckets */
  bucket: string;
  /** Optional permissive CORS headers on 429 responses (for public ingest endpoint) */
  withPermissiveCors?: boolean;
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

// shortcut: in-memory per-process fixed-window store; move to Redis if scaled horizontally across multiple nodes.
const store = new Map<string, BucketEntry>();
const MAX_STORE_ENTRIES = 10_000;

export function getRequestClientIp(c: Context<AppEnv>): string {
  const trustProxy = process.env.TRUST_PROXY === 'true';
  if (trustProxy) {
    const realIp = c.req.header('x-real-ip')?.trim();
    if (realIp) {
      return realIp;
    }
    const xff = c.req.header('x-forwarded-for');
    if (xff) {
      const first = xff.split(',')[0]?.trim();
      if (first) {
        return first;
      }
    }
  }
  return c.env?.incoming?.socket?.remoteAddress || '0.0.0.0';
}

function pruneExpired(now: number): void {
  if (store.size < MAX_STORE_ENTRIES) {
    return;
  }
  for (const [key, entry] of store) {
    if (entry.resetAt <= now) {
      store.delete(key);
    }
  }
  // If still at capacity under flood, evict only the oldest 10% instead of wiping active buckets
  if (store.size >= MAX_STORE_ENTRIES) {
    const evictTarget = Math.ceil(MAX_STORE_ENTRIES * 0.1);
    let evicted = 0;
    for (const key of store.keys()) {
      store.delete(key);
      evicted += 1;
      if (evicted >= evictTarget) {
        break;
      }
    }
  }
}

export function clearRateLimitBuckets(): void {
  store.clear();
}

export function createRateLimiter(options: RateLimitOptions) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const now = Date.now();
    pruneExpired(now);

    const ip = getRequestClientIp(c);
    const key = `${options.bucket}:${ip}`;
    const existing = store.get(key);

    if (!existing || existing.resetAt <= now) {
      store.set(key, { count: 1, resetAt: now + options.windowMs });
      await next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      c.header('Retry-After', String(retryAfterSec));
      if (options.withPermissiveCors) {
        c.header('Access-Control-Allow-Origin', '*');
        c.header('Access-Control-Allow-Methods', 'POST, OPTIONS');
        c.header(
          'Access-Control-Allow-Headers',
          'Content-Type, Accept, Authorization, X-LitePulse-Simulate'
        );
      }
      return c.json({ error: '请求过于频繁，请稍后再试' }, 429);
    }

    existing.count += 1;
    await next();
  });
}
