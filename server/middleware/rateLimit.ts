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

/**
 * Event-count-aware fixed-window rate limiter budget check & consumption.
 * Consumes `cost` units if within `maxCost`; otherwise rejects without incrementing past cap.
 */
export function consumeRateLimitBudget(params: {
  bucket: string;
  key: string;
  cost: number;
  windowMs: number;
  maxCost: number;
  nowMs?: number;
}): { allowed: boolean; retryAfterSec: number; remaining: number } {
  const now = params.nowMs ?? Date.now();
  pruneExpired(now);

  const safeCost = Math.max(1, Math.trunc(params.cost));
  const fullKey = `${params.bucket}:${params.key}`;
  const existing = store.get(fullKey);

  if (!existing || existing.resetAt <= now) {
    if (safeCost > params.maxCost) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil(params.windowMs / 1000)),
        remaining: 0,
      };
    }
    store.set(fullKey, { count: safeCost, resetAt: now + params.windowMs });
    return {
      allowed: true,
      retryAfterSec: 0,
      remaining: Math.max(0, params.maxCost - safeCost),
    };
  }

  if (existing.count + safeCost > params.maxCost) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return {
      allowed: false,
      retryAfterSec,
      remaining: Math.max(0, params.maxCost - existing.count),
    };
  }

  existing.count += safeCost;
  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.max(0, params.maxCost - existing.count),
  };
}

export function createRateLimiter(options: RateLimitOptions) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const ip = getRequestClientIp(c);
    const result = consumeRateLimitBudget({
      bucket: options.bucket,
      key: ip,
      cost: 1,
      windowMs: options.windowMs,
      maxCost: options.maxRequests,
    });

    if (!result.allowed) {
      c.header('Retry-After', String(result.retryAfterSec));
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

    await next();
  });
}
