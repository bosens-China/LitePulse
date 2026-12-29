import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  AgentToken,
  CreateAgentTokenResponse,
  EnsureProjectResponse,
  FunnelReportResponse,
  Project,
  ProjectFunnel,
  ProjectQueryResponse,
  ProjectRetentionResponse,
  ProjectStatsResponse,
  ProjectsOverviewResponse,
  SystemSettingsResponse,
  UserTimelineResponse,
  VerifyProjectIngestResponse,
} from '../shared/types.ts';
import { createApp } from './app.ts';
import { cleanupExpiredEvents, closeDatabase, getDb, initDatabase } from './db.ts';
import { clearRateLimitBuckets } from './middleware/rateLimit.ts';

let tempDir = '';

beforeEach(() => {
  clearRateLimitBuckets();
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'litepulse-v2-test-'));
  process.env.LITEPULSE_DB_PATH = path.join(tempDir, 'litepulse.db');
  delete process.env.LITEPULSE_INGEST_IP_EVENTS_PER_MIN;
  delete process.env.LITEPULSE_INGEST_PROJECT_EVENTS_PER_MIN;
  delete process.env.TRUST_PROXY;
  closeDatabase();
  initDatabase();
});

afterEach(() => {
  closeDatabase();
  delete process.env.LITEPULSE_DB_PATH;
  delete process.env.LITEPULSE_INGEST_IP_EVENTS_PER_MIN;
  delete process.env.LITEPULSE_INGEST_PROJECT_EVENTS_PER_MIN;
  delete process.env.TRUST_PROXY;
  fs.rmSync(tempDir, { recursive: true, force: true });
});

async function setupAdmin(app: ReturnType<typeof createApp>): Promise<string> {
  const res = await app.request('/api/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'password123' }),
  });
  expect(res.status).toBe(201);
  const data = (await res.json()) as { token: string };
  return data.token;
}

describe('V2 backend migrations, Agent API, guardrails, and analytics', () => {
  it('migrates an existing V1 SQLite database cleanly and idempotently without losing V1 data', () => {
    closeDatabase();
    const v1DbPath = path.join(tempDir, 'legacy-v1.db');
    const rawDb = new Database(v1DbPath);
    rawDb.exec(`
      CREATE TABLE system_settings (key TEXT PRIMARY KEY, value TEXT);
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT DEFAULT 'admin',
        created_at INTEGER NOT NULL
      );
      CREATE TABLE projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        type TEXT DEFAULT 'web',
        app_key TEXT UNIQUE NOT NULL,
        status TEXT DEFAULT 'active',
        share_token TEXT UNIQUE,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL,
        event_name TEXT NOT NULL,
        client_id TEXT NOT NULL,
        user_id TEXT,
        platform TEXT DEFAULT 'web',
        app_version TEXT,
        os TEXT,
        browser TEXT,
        country TEXT DEFAULT 'Unknown',
        url TEXT,
        referer TEXT,
        props TEXT,
        created_at INTEGER NOT NULL
      );
      INSERT INTO users (username, password_hash, role, created_at) VALUES ('legacy', 'hash', 'admin', 1700000000000);
      INSERT INTO projects (user_id, name, type, app_key, status, created_at) VALUES (1, 'Legacy Blog', 'web', 'lp_legacy1234567890', 'active', 1700000000000);
      INSERT INTO events (project_id, event_name, client_id, url, props, created_at) VALUES (1, '$pageview', 'cid_1', '/old', '{}', 1700000005000);
    `);
    rawDb.close();

    process.env.LITEPULSE_DB_PATH = v1DbPath;
    const migrated = initDatabase();

    // Verify new columns & tables exist
    const projectCols = (
      migrated.prepare(`PRAGMA table_info(projects)`).all() as Array<{ name: string }>
    ).map((c) => c.name);
    expect(projectCols).toEqual(
      expect.arrayContaining([
        'repo',
        'homepage',
        'allowed_origins',
        'integration_mode',
        'sdk_version',
        'last_event_at',
      ])
    );

    const eventCols = (
      migrated.prepare(`PRAGMA table_info(events)`).all() as Array<{ name: string }>
    ).map((c) => c.name);
    expect(eventCols).toEqual(
      expect.arrayContaining([
        'utm_source',
        'utm_medium',
        'utm_campaign',
        'arch',
        'device_type',
        'duration_ms',
        'session_id',
      ])
    );

    // Existing V1 records remain intact
    const count = migrated.prepare(`SELECT COUNT(*) AS c FROM events`).get() as { c: number };
    expect(count.c).toBe(1);

    // Running initDatabase a second time after reopen is 100% idempotent
    closeDatabase();
    const reopened = initDatabase();
    const tables = (
      reopened.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all() as Array<{
        name: string;
      }>
    ).map((t) => t.name);
    expect(tables).toEqual(expect.arrayContaining(['agent_tokens', 'project_funnels']));
  });

  it('supports Agent API Tokens: SHA-256 hashed storage, scopes, last_used_at, admin isolation, and revocation', async () => {
    const app = createApp();
    const adminJwt = await setupAdmin(app);

    // Create a read-only Agent Token
    const createReadRes = await app.request('/api/admin/tokens', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'CI Reader', scopes: ['projects:read', 'stats:read'] }),
    });
    expect(createReadRes.status).toBe(201);
    const readCreated = (await createReadRes.json()) as CreateAgentTokenResponse;
    expect(readCreated.secret.startsWith('lp_pat_')).toBe(true);
    expect(readCreated.token.prefix).toBe(readCreated.secret.slice(0, 15));
    expect(readCreated.token.scopes).toEqual(['projects:read', 'stats:read']);

    // Ensure plaintext secret is NEVER stored in SQLite
    const dbRow = getDb()
      .prepare(`SELECT token_hash FROM agent_tokens WHERE id = ?`)
      .get(readCreated.token.id) as { token_hash: string };
    expect(dbRow.token_hash).not.toBe(readCreated.secret);
    expect(dbRow.token_hash).toHaveLength(64); // SHA-256 hex

    // Read-only token can read projects & overview
    const listRes = await app.request('/api/v1/projects/overview', {
      headers: { Authorization: `Bearer ${readCreated.secret}` },
    });
    expect(listRes.status).toBe(200);

    // Read-only token is blocked (403) on write endpoints and admin endpoints
    const ensureDenied = await app.request('/api/v1/projects/ensure', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${readCreated.secret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ repo: 'acme/app', type: 'saas' }),
    });
    expect(ensureDenied.status).toBe(403);

    const adminDenied = await app.request('/api/admin/tokens', {
      headers: { Authorization: `Bearer ${readCreated.secret}` },
    });
    expect(adminDenied.status).toBe(403);

    // Listing tokens shows updated last_used_at
    const tokensListRes = await app.request('/api/admin/tokens', {
      headers: { Authorization: `Bearer ${adminJwt}` },
    });
    const { tokens } = (await tokensListRes.json()) as { tokens: AgentToken[] };
    expect(tokens).toHaveLength(1);
    expect(tokens[0].last_used_at).toBeTypeOf('number');
    expect(tokens[0].revoked_at).toBeNull();

    // Revoke token -> immediate 401
    const revokeRes = await app.request(`/api/admin/tokens/${readCreated.token.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminJwt}` },
    });
    expect(revokeRes.status).toBe(200);

    const afterRevokeRes = await app.request('/api/projects', {
      headers: { Authorization: `Bearer ${readCreated.secret}` },
    });
    expect(afterRevokeRes.status).toBe(401);
  });

  it('supports idempotent POST /api/v1/projects/ensure, verify, and overview health statuses', async () => {
    const app = createApp();
    const adminJwt = await setupAdmin(app);

    const tokenRes = await app.request('/api/admin/tokens', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Multi-Repo Bot' }),
    });
    const { secret: agentToken } = (await tokenRes.json()) as CreateAgentTokenResponse;

    // 1. First ensure creates project (201, created: true)
    const firstEnsure = await app.request('/api/v1/projects/ensure', {
      method: 'POST',
      headers: { Authorization: `Bearer ${agentToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        repo: 'yliu/JijianShuo',
        name: '极简说',
        type: 'saas',
        homepage: 'https://jijianshuo.app',
        allowed_origins: ['https://jijianshuo.app'],
        integration_mode: 'vite',
      }),
    });
    expect(firstEnsure.status).toBe(201);
    const firstData = (await firstEnsure.json()) as EnsureProjectResponse;
    expect(firstData.created).toBe(true);
    expect(firstData.project.repo).toBe('yliu/JijianShuo');
    expect(firstData.project.allowed_origins).toEqual(['https://jijianshuo.app']);
    expect(firstData.project.integration_mode).toBe('vite');

    // 2. Second ensure with same repo (case-insensitive) reuses existing project (200, created: false)
    const secondEnsure = await app.request('/api/v1/projects/ensure', {
      method: 'POST',
      headers: { Authorization: `Bearer ${agentToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        repo: 'YLIU/jijianshuo',
        sdk_version: '0.2.0',
      }),
    });
    expect(secondEnsure.status).toBe(200);
    const secondData = (await secondEnsure.json()) as EnsureProjectResponse;
    expect(secondData.created).toBe(false);
    expect(secondData.project.id).toBe(firstData.project.id);
    expect(secondData.project.app_key).toBe(firstData.project.app_key);
    expect(secondData.project.sdk_version).toBe('0.2.0');

    // 3. Verify before ingest -> verified: false
    const verifyBefore = (await (
      await app.request(`/api/v1/projects/${firstData.project.id}/verify?window_minutes=15`, {
        headers: { Authorization: `Bearer ${agentToken}` },
      })
    ).json()) as VerifyProjectIngestResponse;
    expect(verifyBefore.verified).toBe(false);
    expect(verifyBefore.event_count).toBe(0);

    // 4. Create additional projects for stale / never / suspended health coverage
    const staleProjRes = await app.request('/api/projects', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Stale CLI', type: 'desktop' }),
    });
    const { project: staleProj } = (await staleProjRes.json()) as { project: Project };

    const neverProjRes = await app.request('/api/projects', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Never Connected', type: 'web' }),
    });
    const { project: neverProj } = (await neverProjRes.json()) as { project: Project };

    const suspendedProjRes = await app.request('/api/projects', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Suspended App', type: 'saas' }),
    });
    const { project: suspendedProj } = (await suspendedProjRes.json()) as { project: Project };
    await app.request(`/api/projects/${suspendedProj.id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'suspended' }),
    });

    // Ingest events for active project (today + yesterday) and stale project (10 days ago)
    const now = Date.now();
    const yesterday = now - 86_400_000;
    const tenDaysAgo = now - 10 * 86_400_000;

    await app.request('/api/v1/ingest', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://jijianshuo.app',
      },
      body: JSON.stringify({
        app_key: firstData.project.app_key,
        events: [
          { event: '$pageview', client_id: 'c1', url: '/', timestamp: yesterday },
          { event: '$pageview', client_id: 'c1', url: '/', timestamp: now - 10_000 },
          { event: '$pageview', client_id: 'c2', url: '/pricing', timestamp: now - 5_000 },
          {
            event: '$pageleave',
            client_id: 'c1',
            url: '/',
            duration_ms: 12000,
            timestamp: now - 2_000,
          },
        ],
      }),
    });

    await app.request('/api/v1/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app_key: staleProj.app_key,
        event: 'cli_run',
        platform: 'cli',
        timestamp: tenDaysAgo,
      }),
    });

    // 5. Verify after ingest -> verified: true
    const verifyAfter = (await (
      await app.request(`/api/v1/projects/${firstData.project.id}/verify?window_minutes=15`, {
        headers: { Authorization: `Bearer ${agentToken}` },
      })
    ).json()) as VerifyProjectIngestResponse;
    expect(verifyAfter.verified).toBe(true);
    expect(verifyAfter.event_count).toBe(3); // 3 recent events (yesterday excluded from 15m window)
    expect(verifyAfter.last_event_at).toBeTypeOf('number');

    // 6. Overview endpoint returns health, today/yesterday delta, online_5m, and 7d sparkline
    const overviewRes = await app.request('/api/projects/overview', {
      headers: { Authorization: `Bearer ${adminJwt}` },
    });
    expect(overviewRes.status).toBe(200);
    const overview = (await overviewRes.json()) as ProjectsOverviewResponse;
    const byId = new Map(overview.items.map((item) => [item.project.id, item]));

    const activeItem = byId.get(firstData.project.id)!;
    expect(activeItem.health).toBe('active');
    expect(activeItem.today_uv).toBe(2);
    expect(activeItem.today_pv).toBe(2); // $pageleave must NOT inflate PV!
    expect(activeItem.yesterday_uv).toBe(1);
    expect(activeItem.yesterday_pv).toBe(1);
    expect(activeItem.uv_delta_pct).toBe(100);
    expect(activeItem.pv_delta_pct).toBe(100);
    expect(activeItem.online_5m).toBe(2);
    expect(activeItem.sparkline_7d).toHaveLength(7);

    expect(byId.get(staleProj.id)?.health).toBe('stale');
    expect(byId.get(neverProj.id)?.health).toBe('never');
    expect(byId.get(suspendedProj.id)?.health).toBe('suspended');
  });

  it('enforces allowed_origins on web events while allowing non-web platforms, and applies event-count + per-project rate limits', async () => {
    const app = createApp();
    const adminJwt = await setupAdmin(app);

    const createRes = await app.request('/api/projects', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Strict Web',
        type: 'web',
        allowed_origins: ['https://prod.example.com', '*.docs.example.com'],
      }),
    });
    const { project } = (await createRes.json()) as { project: Project };

    // Localhost origin silently dropped for web platform
    const blockedRes = await app.request('/api/v1/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ app_key: project.app_key, event: '$pageview', platform: 'web' }),
    });
    expect(blockedRes.status).toBe(202);
    expect(await blockedRes.json()).toEqual({ accepted: 0 });

    // Matching exact origin accepted
    const allowedExact = await app.request('/api/v1/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://prod.example.com' },
      body: JSON.stringify({ app_key: project.app_key, event: '$pageview', platform: 'web' }),
    });
    expect(allowedExact.status).toBe(202);
    expect(await allowedExact.json()).toEqual({ accepted: 1 });

    // Matching wildcard subdomain via Referer accepted
    const allowedWildcard = await app.request('/api/v1/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Referer: 'https://v2.docs.example.com/guide' },
      body: JSON.stringify({ app_key: project.app_key, event: '$pageview', platform: 'web' }),
    });
    expect(allowedWildcard.status).toBe(202);
    expect(await allowedWildcard.json()).toEqual({ accepted: 1 });

    // Non-web platform (server/cli) bypasses allowed_origins
    const serverEvent = await app.request('/api/v1/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app_key: project.app_key,
        event: 'payment_succeeded',
        platform: 'server',
      }),
    });
    expect(serverEvent.status).toBe(202);
    expect(await serverEvent.json()).toEqual({ accepted: 1 });

    // Event-count-aware per-IP rate limiting
    clearRateLimitBuckets();
    process.env.LITEPULSE_INGEST_IP_EVENTS_PER_MIN = '5';
    process.env.LITEPULSE_INGEST_PROJECT_EVENTS_PER_MIN = '100';
    process.env.TRUST_PROXY = 'true';

    const batch3 = await app.request('/api/v1/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
      body: JSON.stringify({
        app_key: project.app_key,
        platform: 'cli',
        events: [{ event: 'a' }, { event: 'b' }, { event: 'c' }],
      }),
    });
    expect(batch3.status).toBe(202);

    // Another batch of 3 exceeds 5 events/min for this IP -> 429
    const batchOverIp = await app.request('/api/v1/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
      body: JSON.stringify({
        app_key: project.app_key,
        platform: 'cli',
        events: [{ event: 'd' }, { event: 'e' }, { event: 'f' }],
      }),
    });
    expect(batchOverIp.status).toBe(429);
    expect(batchOverIp.headers.get('access-control-allow-origin')).toBe('*');

    // Per-project minute burst cap across multiple IPs
    clearRateLimitBuckets();
    process.env.LITEPULSE_INGEST_IP_EVENTS_PER_MIN = '100';
    process.env.LITEPULSE_INGEST_PROJECT_EVENTS_PER_MIN = '4';

    const ip1 = await app.request('/api/v1/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.1' },
      body: JSON.stringify({
        app_key: project.app_key,
        platform: 'cli',
        events: [{ event: 'x1' }, { event: 'x2' }, { event: 'x3' }],
      }),
    });
    expect(ip1.status).toBe(202);

    const ip2OverProject = await app.request('/api/v1/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.2' },
      body: JSON.stringify({
        app_key: project.app_key,
        platform: 'cli',
        events: [{ event: 'x4' }, { event: 'x5' }],
      }),
    });
    expect(ip2OverProject.status).toBe(429);
  });

  it('supports generic read-only POST /api/v1/projects/:id/query and rejects SQL/JSON-path injection', async () => {
    const app = createApp();
    const adminJwt = await setupAdmin(app);

    const { project } = (await (
      await app.request('/api/projects', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'SaaS App', type: 'saas' }),
      })
    ).json()) as { project: Project };

    await app.request('/api/v1/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app_key: project.app_key,
        platform: 'server',
        events: [
          {
            event: 'payment_succeeded',
            user_id: 'u1',
            props: { plan: 'pro', amount: 99 },
          },
          {
            event: 'payment_succeeded',
            user_id: 'u2',
            props: { plan: 'pro', amount: 199 },
          },
          {
            event: 'payment_succeeded',
            user_id: 'u3',
            props: { plan: 'starter', amount: 29 },
          },
        ],
      }),
    });

    // Valid grouped query with sum/avg on props.amount
    const queryRes = await app.request(`/api/v1/projects/${project.id}/query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_name: 'payment_succeeded',
        range: '7d',
        group_by: 'props.plan',
        metrics: ['count', 'unique_users', 'sum:props.amount', 'avg:props.amount'],
      }),
    });
    expect(queryRes.status).toBe(200);
    const queryData = (await queryRes.json()) as ProjectQueryResponse;
    expect(queryData.rows).toHaveLength(2);
    expect(queryData.rows[0]).toEqual({
      group: 'pro',
      values: {
        count: 2,
        unique_users: 2,
        'sum:props.amount': 298,
        'avg:props.amount': 149,
      },
    });
    expect(queryData.rows[1]).toEqual({
      group: 'starter',
      values: {
        count: 1,
        unique_users: 1,
        'sum:props.amount': 29,
        'avg:props.amount': 29,
      },
    });

    // Injection / invalid group_by & metrics MUST be rejected with 400
    const maliciousPayloads = [
      { group_by: "props.plan') OR 1=1 --" },
      { group_by: 'props.nested.key' },
      { group_by: 'props.bad-key' },
      { group_by: 'password_hash' },
      { group_by: 'constructor' },
      { group_by: 'toString' },
      { metrics: ["sum:props.amount'); DROP TABLE events;--"] },
      { metrics: ['max:props.amount'] },
    ];
    for (const payload of maliciousPayloads) {
      const badRes = await app.request(`/api/v1/projects/${project.id}/query`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      expect(badRes.status).toBe(400);
    }
  });

  it('computes extended V2 stats, funnels, retention, user timeline, and retention cleanup', async () => {
    const app = createApp();
    const adminJwt = await setupAdmin(app);

    const { project } = (await (
      await app.request('/api/projects', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Growth App', type: 'saas' }),
      })
    ).json()) as { project: Project };

    const now = Date.now();
    const dayMs = 86_400_000;

    // Seed rich events across today, day-1, day-7, and 200 days ago (for retention cleanup)
    await app.request('/api/v1/ingest', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1',
        'cf-ipcountry': 'US',
      },
      body: JSON.stringify({
        app_key: project.app_key,
        events: [
          // User A: full funnel today, came from ChatGPT with UTM
          {
            event: '$pageview',
            client_id: 'c_a',
            user_id: 'user_a',
            session_id: 'sess_a',
            url: '/?utm_source=twitter&utm_campaign=launch',
            referer: 'https://chatgpt.com/',
            arch: 'arm64',
            sdk_version: '0.2.1',
            timestamp: now - 60_000,
          },
          {
            event: 'signup',
            client_id: 'c_a',
            user_id: 'user_a',
            session_id: 'sess_a',
            url: '/signup',
            timestamp: now - 50_000,
          },
          {
            event: 'payment_succeeded',
            client_id: 'c_a',
            user_id: 'user_a',
            session_id: 'sess_a',
            url: '/checkout',
            timestamp: now - 40_000,
          },
          {
            event: '$pageleave',
            client_id: 'c_a',
            user_id: 'user_a',
            session_id: 'sess_a',
            url: '/checkout',
            duration_ms: 20_000,
            timestamp: now - 30_000,
          },
          // User B: bounces after 1 pageview from Google, plus 404 error in another session
          {
            event: '$pageview',
            client_id: 'c_b',
            user_id: 'user_b',
            session_id: 'sess_b',
            url: '/missing-page',
            referer: 'https://www.google.com/search?q=litepulse',
            timestamp: now - 20_000,
          },
          {
            event: '$404',
            client_id: 'c_c',
            session_id: 'sess_c',
            url: '/broken-link',
            timestamp: now - 15_000,
          },
          // User D: out-of-order funnel (signup BEFORE $pageview) -> must NOT count past step 1!
          {
            event: 'signup',
            client_id: 'c_d',
            user_id: 'user_d',
            session_id: 'sess_d',
            timestamp: now - 25_000,
          },
          {
            event: '$pageview',
            client_id: 'c_d',
            user_id: 'user_d',
            session_id: 'sess_d',
            timestamp: now - 10_000,
          },
          // Retention cohort: user_ret started 7 days ago, returned 6 days ago (day 1) AND today (day 7)
          {
            event: '$pageview',
            client_id: 'c_ret',
            user_id: 'user_ret',
            session_id: 'sess_ret_0',
            timestamp: now - 7 * dayMs,
          },
          {
            event: '$pageview',
            client_id: 'c_ret',
            user_id: 'user_ret',
            session_id: 'sess_ret_1',
            timestamp: now - 6 * dayMs,
          },
          {
            event: '$pageview',
            client_id: 'c_ret',
            user_id: 'user_ret',
            session_id: 'sess_ret_7',
            timestamp: now - 5_000,
          },
          // Old event 200 days ago for retention cleanup test
          {
            event: 'ancient_event',
            client_id: 'c_old',
            timestamp: now - 200 * dayMs,
          },
        ],
      }),
    });

    // 1. Extended V2 stats
    const statsRes = await app.request(`/api/projects/${project.id}/stats?range=today&tz=0`, {
      headers: { Authorization: `Bearer ${adminJwt}` },
    });
    expect(statsRes.status).toBe(200);
    const stats = (await statsRes.json()) as ProjectStatsResponse;
    expect(stats.range).toBe('today');
    expect(stats.online_now).toBeGreaterThanOrEqual(4);
    expect(stats.avg_duration_ms).toBe(20_000);
    expect(stats.bounce_rate).toBeGreaterThan(0);
    expect(stats.utm_sources[0]?.name).toBe('twitter');
    expect(stats.utm_campaigns[0]?.name).toBe('launch');
    expect(stats.architectures[0]?.name).toBe('arm64');
    expect(stats.countries[0]?.name).toBe('US');
    expect(stats.device_types[0]?.name).toBe('mobile');
    expect(stats.error_pages.some((e) => e.name === '/broken-link')).toBe(true);
    expect(stats.referer_categories.map((r) => r.name)).toEqual(
      expect.arrayContaining(['ai', 'search', 'direct'])
    );
    expect(stats.previous_summary).toBeDefined();

    // Also test 90d & yesterday ranges
    const stats90d = (await (
      await app.request(`/api/projects/${project.id}/stats?range=90d`, {
        headers: { Authorization: `Bearer ${adminJwt}` },
      })
    ).json()) as ProjectStatsResponse;
    expect(stats90d.trend).toHaveLength(90);

    // 2. Funnels CRUD & ordered conversion calculation
    const badFunnelRes = await app.request(`/api/projects/${project.id}/funnels`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Too Short', steps: ['$pageview', 'signup'] }),
    });
    expect(badFunnelRes.status).toBe(400);

    const createFunnelRes = await app.request(`/api/projects/${project.id}/funnels`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Checkout Funnel',
        steps: ['$pageview', 'signup', 'payment_succeeded'],
      }),
    });
    expect(createFunnelRes.status).toBe(201);
    const { funnel } = (await createFunnelRes.json()) as { funnel: ProjectFunnel };

    const funnelReportRes = await app.request(
      `/api/projects/${project.id}/funnels/${funnel.id}/report?range=today`,
      { headers: { Authorization: `Bearer ${adminJwt}` } }
    );
    expect(funnelReportRes.status).toBe(200);
    const funnelReport = (await funnelReportRes.json()) as FunnelReportResponse;
    // Actors with $pageview today: user_a, user_b, user_d, user_ret = 4
    expect(funnelReport.steps[0].count).toBe(4);
    // Only user_a had signup AFTER $pageview (user_d was out of order!)
    expect(funnelReport.steps[1].count).toBe(1);
    expect(funnelReport.steps[1].drop_off_count).toBe(3);
    expect(funnelReport.steps[2].count).toBe(1);
    expect(funnelReport.overall_conversion_rate).toBe(25);

    // Update & Delete funnel
    const updateFunnelRes = await app.request(`/api/projects/${project.id}/funnels/${funnel.id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Renamed Funnel' }),
    });
    expect(updateFunnelRes.status).toBe(200);

    const deleteFunnelRes = await app.request(`/api/projects/${project.id}/funnels/${funnel.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminJwt}` },
    });
    expect(deleteFunnelRes.status).toBe(200);

    // 3. Retention (DAU/WAU/MAU, stickiness, Day 1 & Day 7 cohorts)
    const retentionRes = await app.request(`/api/projects/${project.id}/retention?days=7&tz=0`, {
      headers: { Authorization: `Bearer ${adminJwt}` },
    });
    expect(retentionRes.status).toBe(200);
    const retention = (await retentionRes.json()) as ProjectRetentionResponse;
    expect(retention.days).toBe(7);
    expect(retention.dau).toBeGreaterThanOrEqual(4);
    expect(retention.mau).toBeGreaterThanOrEqual(retention.dau);
    expect(retention.stickiness).toBeGreaterThan(0);
    // Oldest cohort (7 days ago) has user_ret who returned on day 1 and day 7 -> 100%
    const oldestCohort = retention.cohorts[0];
    expect(oldestCohort.cohort_size).toBe(1);
    expect(oldestCohort.day1).toBe(100);
    expect(oldestCohort.day7).toBe(100);

    // 4. User timeline (chronological order)
    const timelineRes = await app.request(
      `/api/projects/${project.id}/users/user_a/timeline?limit=50`,
      { headers: { Authorization: `Bearer ${adminJwt}` } }
    );
    expect(timelineRes.status).toBe(200);
    const timeline = (await timelineRes.json()) as UserTimelineResponse;
    expect(timeline.user_id).toBe('user_a');
    expect(timeline.total).toBe(4);
    expect(timeline.events.map((e) => e.event_name)).toEqual([
      '$pageview',
      'signup',
      'payment_succeeded',
      '$pageleave',
    ]);

    // 5. Data retention settings & cleanup
    const settingsGet = (await (
      await app.request('/api/admin/settings', {
        headers: { Authorization: `Bearer ${adminJwt}` },
      })
    ).json()) as SystemSettingsResponse;
    expect(settingsGet.retention_days).toBe(180);

    // Cleanup with 180d deletes the 200-day-old event while keeping recent events
    const cleanupRes = await app.request('/api/admin/retention/cleanup', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminJwt}` },
    });
    expect(cleanupRes.status).toBe(200);
    const cleanupData = (await cleanupRes.json()) as { deleted: number; retention_days: number };
    expect(cleanupData.deleted).toBe(1);
    expect(cleanupData.retention_days).toBe(180);

    // Setting retention_days = 0 disables cleanup
    const disableRes = await app.request('/api/admin/settings', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ retention_days: 0 }),
    });
    expect(disableRes.status).toBe(200);
    expect((await disableRes.json()) as SystemSettingsResponse).toMatchObject({
      retention_days: 0,
    });
    expect(cleanupExpiredEvents(now + 1000 * dayMs).deleted).toBe(0);
  });

  it('backfills repo on matching nameless-repo project in ensure and strictly validates project type', async () => {
    const app = createApp();
    const adminJwt = await setupAdmin(app);

    // 1. Pre-existing project created manually without a repo
    const manualRes = await app.request('/api/projects', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'MyManualApp', type: 'saas' }),
    });
    expect(manualRes.status).toBe(201);
    const { project: manualProject } = (await manualRes.json()) as { project: Project };
    expect(manualProject.repo).toBeNull();

    // 2. Calling ensure with same name + repo backfills repo instead of duplicating
    const backfillRes = await app.request('/api/v1/projects/ensure', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'mymanualapp',
        repo: 'acme/my-manual-app',
        homepage: 'https://manual.example.com',
      }),
    });
    expect(backfillRes.status).toBe(200);
    const backfillData = (await backfillRes.json()) as EnsureProjectResponse;
    expect(backfillData.created).toBe(false);
    expect(backfillData.project.id).toBe(manualProject.id);
    expect(backfillData.project.app_key).toBe(manualProject.app_key);
    expect(backfillData.project.repo).toBe('acme/my-manual-app');
    expect(backfillData.project.homepage).toBe('https://manual.example.com');

    // 3. Another ensure with the same name but a DIFFERENT repo creates a distinct project (does not hijack)
    const distinctRes = await app.request('/api/v1/projects/ensure', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'MyManualApp',
        repo: 'other-org/my-manual-app',
      }),
    });
    expect(distinctRes.status).toBe(201);
    const distinctData = (await distinctRes.json()) as EnsureProjectResponse;
    expect(distinctData.created).toBe(true);
    expect(distinctData.project.id).not.toBe(manualProject.id);
    expect(distinctData.project.type).toBe('web'); // omitted type defaults to 'web'

    // 4. Invalid type values (e.g. 'cli', 'electron') return HTTP 400 listing valid values
    for (const invalidType of ['cli', 'electron']) {
      const badTypeRes = await app.request('/api/v1/projects/ensure', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminJwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repo: `acme/invalid-${invalidType}`,
          type: invalidType,
        }),
      });
      expect(badTypeRes.status).toBe(400);
      const errBody = (await badTypeRes.json()) as { error: string };
      expect(errBody.error).toContain('web');
      expect(errBody.error).toContain('saas');
      expect(errBody.error).toContain('desktop');
    }
  });
});
