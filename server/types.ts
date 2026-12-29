import type { HttpBindings } from '@hono/node-server';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { AgentTokenScope, AuthUser } from '../shared/types.ts';

export type AppEnv = {
  Bindings: Partial<HttpBindings>;
  Variables: {
    authUser: AuthUser;
    authMethod?: 'jwt' | 'agent_token';
    authScopes?: AgentTokenScope[];
  };
};

const MAX_JSON_BYTES = 1024 * 1024; // 1MB

async function readTextWithLimit(request: Request, maxBytes: number): Promise<string> {
  if (!request.body) {
    return '';
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel();
          throw new HTTPException(413, { message: 'Payload too large' });
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks, totalBytes).toString('utf8');
}

/**
 * Safely parses a JSON request body (supporting both application/json and text/plain
 * payloads sent by keepalive/sendBeacon clients) with a streaming 1MB size guard.
 */
export async function readJsonBody(c: Context<AppEnv>): Promise<Record<string, unknown>> {
  const contentLength = Number(c.req.header('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_JSON_BYTES) {
    throw new HTTPException(413, { message: 'Payload too large' });
  }

  let rawText: string;
  try {
    rawText = await readTextWithLimit(c.req.raw, MAX_JSON_BYTES);
  } catch (err) {
    if (err instanceof HTTPException) {
      throw err;
    }
    throw new HTTPException(400, { message: 'Invalid request body' });
  }

  if (!rawText.trim()) {
    return {};
  }

  try {
    const parsed: unknown = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new HTTPException(400, { message: 'Invalid JSON payload' });
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof HTTPException) {
      throw err;
    }
    throw new HTTPException(400, { message: 'Invalid JSON payload' });
  }
}

export function parseTzOffsetMinutes(raw: string | undefined): number {
  if (!raw) return 0;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return 0;
  const rounded = Math.trunc(parsed);
  if (rounded < -720 || rounded > 840) return 0;
  return rounded;
}
