import crypto from 'node:crypto';
import { ALL_AGENT_TOKEN_SCOPES } from '../../shared/schemas.ts';
import type { AgentToken, AgentTokenScope, CreateAgentTokenResponse } from '../../shared/types.ts';
import { getDb } from './client.ts';

interface DbAgentTokenRow {
  id: number;
  user_id: number;
  name: string;
  prefix: string;
  token_hash: string;
  scopes: string;
  created_at: number;
  last_used_at: number | null;
  revoked_at: number | null;
}

const VALID_SCOPES = new Set<string>(ALL_AGENT_TOKEN_SCOPES);

function parseScopes(raw: string | null | undefined): AgentTokenScope[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item): item is AgentTokenScope => typeof item === 'string' && VALID_SCOPES.has(item)
      );
    }
  } catch {
    // Ignore malformed JSON
  }
  return [];
}

function mapTokenRow(row: DbAgentTokenRow): AgentToken {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scopes: parseScopes(row.scopes),
    created_at: row.created_at,
    last_used_at: row.last_used_at ?? null,
    revoked_at: row.revoked_at ?? null,
  };
}

export function hashAgentTokenSecret(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

export function createAgentToken(params: {
  userId: number;
  name: string;
  scopes: AgentTokenScope[];
}): CreateAgentTokenResponse {
  const secret = `lp_pat_${crypto.randomBytes(24).toString('hex')}`;
  const prefix = secret.slice(0, 15);
  const tokenHash = hashAgentTokenSecret(secret);
  const createdAt = Date.now();
  const normalizedScopes = Array.from(new Set(params.scopes));

  const result = getDb()
    .prepare(
      `INSERT INTO agent_tokens (user_id, name, prefix, token_hash, scopes, created_at, last_used_at, revoked_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)`
    )
    .run(
      params.userId,
      params.name,
      prefix,
      tokenHash,
      JSON.stringify(normalizedScopes),
      createdAt
    );

  return {
    token: {
      id: Number(result.lastInsertRowid),
      name: params.name,
      prefix,
      scopes: normalizedScopes,
      created_at: createdAt,
      last_used_at: null,
      revoked_at: null,
    },
    secret,
  };
}

export function listAgentTokens(): AgentToken[] {
  const rows = getDb()
    .prepare(
      `SELECT id, user_id, name, prefix, token_hash, scopes, created_at, last_used_at, revoked_at
       FROM agent_tokens
       ORDER BY created_at DESC`
    )
    .all() as DbAgentTokenRow[];
  return rows.map(mapTokenRow);
}

export function findAgentTokenBySecret(secret: string): (AgentToken & { user_id: number }) | null {
  const tokenHash = hashAgentTokenSecret(secret);
  const row = getDb()
    .prepare(
      `SELECT id, user_id, name, prefix, token_hash, scopes, created_at, last_used_at, revoked_at
       FROM agent_tokens
       WHERE token_hash = ?`
    )
    .get(tokenHash) as DbAgentTokenRow | undefined;
  if (!row) {
    return null;
  }
  return {
    ...mapTokenRow(row),
    user_id: row.user_id,
  };
}

export function touchAgentTokenUsage(id: number, nowMs = Date.now()): void {
  getDb().prepare(`UPDATE agent_tokens SET last_used_at = ? WHERE id = ?`).run(nowMs, id);
}

export function revokeAgentToken(id: number, nowMs = Date.now()): AgentToken | null {
  const db = getDb();
  const existing = db
    .prepare(
      `SELECT id, user_id, name, prefix, token_hash, scopes, created_at, last_used_at, revoked_at
       FROM agent_tokens
       WHERE id = ?`
    )
    .get(id) as DbAgentTokenRow | undefined;
  if (!existing) {
    return null;
  }
  const revokedAt = existing.revoked_at ?? nowMs;
  if (existing.revoked_at === null) {
    db.prepare(`UPDATE agent_tokens SET revoked_at = ? WHERE id = ?`).run(revokedAt, id);
  }
  return mapTokenRow({ ...existing, revoked_at: revokedAt });
}
