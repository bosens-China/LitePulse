import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app.ts';
import { closeDatabase, initDatabase } from './db.ts';
import { clearRateLimitBuckets } from './middleware/rateLimit.ts';

let tempDir = '';

beforeEach(() => {
  clearRateLimitBuckets();
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'litepulse-test-'));
  process.env.LITEPULSE_DB_PATH = path.join(tempDir, 'litepulse.db');
  closeDatabase();
  initDatabase();
});

afterEach(() => {
  closeDatabase();
  delete process.env.LITEPULSE_DB_PATH;
  delete process.env.LITEPULSE_PLUGIN_ARCHIVE_PATH;
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('Hono API integration', () => {
  it('supports auth setup, ingest, 410 kill-switch, key reset, OpenAPI, and public share masking', async () => {
    const app = createApp();

    // 1. Health, OpenAPI, Swagger UI, and /t.js
    const healthRes = await app.request('/api/health');
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ ok: true });

    const openApiRes = await app.request('/api/openapi.json');
    expect(openApiRes.status).toBe(200);
    const spec = (await openApiRes.json()) as { openapi: string; paths: Record<string, unknown> };
    expect(spec.openapi).toBe('3.1.0');
    expect(spec.paths['/api/v1/ingest']).toBeDefined();
    expect(spec.paths['/t.d.ts']).toBeDefined();
    expect(spec.paths['/skill.md']).toBeDefined();
    expect(spec.paths['/agentweave-dist.tar.gz']).toBeDefined();
    const queryOp = spec.paths['/api/v1/projects/{id}/query'] as
      | { post?: { requestBody?: { content?: Record<string, unknown> } } }
      | undefined;
    expect(queryOp?.post?.requestBody?.content?.['application/json']).toBeDefined();

    const docsRes = await app.request('/api/docs');
    expect(docsRes.status).toBe(200);

    const trackerRes = await app.request('/t.js');
    expect(trackerRes.status).toBe(200);
    expect(trackerRes.headers.get('access-control-allow-origin')).toBe('*');
    expect(trackerRes.headers.get('content-type')).toMatch(/application\/javascript/);

    const typeDefsRes = await app.request('/t.d.ts');
    expect(typeDefsRes.status).toBe(200);
    expect(typeDefsRes.headers.get('access-control-allow-origin')).toBe('*');
    expect(typeDefsRes.headers.get('content-type')).toMatch(/text\/typescript/);
    const typeDefsText = await typeDefsRes.text();
    expect(typeDefsText).toContain('interface LitePulseTracker');
    expect(typeDefsText).toContain('litepulse?: LitePulseTracker');
    expect(typeDefsText).toContain('tracker?: LitePulseTracker');
    expect(typeDefsText).toContain('identify(');

    // Missing plugin archive returns 404 with build hint
    process.env.LITEPULSE_PLUGIN_ARCHIVE_PATH = path.join(tempDir, 'missing.tar.gz');
    const missingArchiveRes = await app.request('/agentweave-dist.tar.gz');
    expect(missingArchiveRes.status).toBe(404);

    // Existing plugin archive streams gzip with CORS and download headers
    const fixtureArchivePath = path.join(tempDir, 'agentweave-dist.tar.gz');
    fs.writeFileSync(
      fixtureArchivePath,
      zlib.gzipSync(Buffer.from('litepulse-plugin-archive-fixture'))
    );
    process.env.LITEPULSE_PLUGIN_ARCHIVE_PATH = fixtureArchivePath;

    const archiveRes = await app.request('/agentweave-dist.tar.gz');
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.headers.get('access-control-allow-origin')).toBe('*');
    expect(archiveRes.headers.get('content-type')).toMatch(/application\/gzip/);
    expect(archiveRes.headers.get('content-disposition')).toContain('agentweave-dist.tar.gz');
    const archiveBytes = new Uint8Array(await archiveRes.arrayBuffer());
    expect(archiveBytes.length).toBeGreaterThan(20);
    expect(archiveBytes[0]).toBe(0x1f);
    expect(archiveBytes[1]).toBe(0x8b);

    // 2. First user becomes admin and locks public registration
    expect(await (await app.request('/api/auth/status')).json()).toEqual({
      initialized: false,
      allowRegistration: true,
    });

    const setupRes = await app.request('/api/auth/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'password123' }),
    });
    expect(setupRes.status).toBe(201);
    const { token, user } = (await setupRes.json()) as { token: string; user: { role: string } };
    expect(user.role).toBe('admin');

    expect(await (await app.request('/api/auth/status')).json()).toEqual({
      initialized: true,
      allowRegistration: false,
    });

    // Token remains valid across DB close + re-init (persisted jwt_secret)
    closeDatabase();
    initDatabase();
    const meRes = await app.request('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(meRes.status).toBe(200);

    // Missing fields return Chinese Zod validation error
    const emptyLoginRes = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(emptyLoginRes.status).toBe(400);
    expect((await emptyLoginRes.json()) as { error: string }).toEqual({
      error: '请输入用户名和密码',
    });

    // 3. Create project (and check Zod validation error on empty name)
    const badProjRes = await app.request('/api/projects', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '   ', type: 'saas' }),
    });
    expect(badProjRes.status).toBe(400);

    const createProjRes = await app.request('/api/projects', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Demo SaaS', type: 'saas' }),
    });
    expect(createProjRes.status).toBe(201);
    const { project } = (await createProjRes.json()) as {
      project: { id: number; app_key: string };
    };

    // 4. Ingest events (trailing slash, hash route, Postel's Law extra field, text/plain)
    const ingestRes = await app.request('/api/v1/ingest/', {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain',
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/126.0',
      },
      body: JSON.stringify({
        app_key: project.app_key,
        event: 'ai_chat',
        user_id: 'secret_user_42',
        url: '/#/chat?from=hero',
        tokens_used: 512,
      }),
    });
    expect(ingestRes.status).toBe(202);
    expect(await ingestRes.json()).toEqual({ accepted: 1 });

    // Oversized body (> 1MB) without Content-Length is rejected with 413
    const hugeStream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(1024 * 1024 + 64));
        controller.close();
      },
    });
    const hugeRes = await app.request('/api/v1/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: hugeStream,
      duplex: 'half',
    } as RequestInit);
    expect(hugeRes.status).toBe(413);

    // 5. Suspend project -> 410 Gone
    const suspendRes = await app.request(`/api/projects/${project.id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'suspended' }),
    });
    expect(suspendRes.status).toBe(200);

    const killedRes = await app.request('/api/v1/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app_key: project.app_key, event: '$pageview' }),
    });
    expect(killedRes.status).toBe(410);

    // 6. Reset app_key -> historical stats stay intact
    const resetRes = await app.request(`/api/projects/${project.id}/reset-key`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(resetRes.status).toBe(200);
    const { project: resetProject } = (await resetRes.json()) as { project: { app_key: string } };
    expect(resetProject.app_key).not.toBe(project.app_key);

    const statsRes = await app.request(`/api/projects/${project.id}/stats?range=7d&tz=480`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(statsRes.status).toBe(200);
    const stats = (await statsRes.json()) as {
      summary: { uv: number; pv: number; customEvents: number; identifiedUsers: number };
      topPages: { name: string }[];
    };
    expect(stats.summary).toEqual({ uv: 1, pv: 1, customEvents: 1, identifiedUsers: 1 });
    expect(stats.topPages[0]?.name).toBe('/#/chat');

    // 7. Public share masks user_id in public event details
    const shareRes = await app.request(`/api/projects/${project.id}/share`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    });
    const { project: sharedProject } = (await shareRes.json()) as {
      project: { share_token: string };
    };
    expect(sharedProject.share_token).toBeTruthy();

    const pubEventsRes = await app.request(
      `/api/public/share/${sharedProject.share_token}/events/ai_chat`
    );
    expect(pubEventsRes.status).toBe(200);
    const pubEvents = (await pubEventsRes.json()) as {
      events: { user_id: string | null; props: Record<string, unknown> }[];
    };
    expect(pubEvents.events).toHaveLength(1);
    expect(pubEvents.events[0].user_id).toBeNull();
    expect(pubEvents.events[0].props.tokens_used).toBe(512);

    // 8. /skill.md hydrates origin & version without leaking any project app_key
    const pkgVersion = (
      JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')) as {
        version: string;
      }
    ).version;
    const skillRes = await app.request('/skill.md', {
      headers: {
        'x-forwarded-proto': 'https',
        host: 'pulse.example.com',
      },
    });
    expect(skillRes.status).toBe(200);
    expect(skillRes.headers.get('access-control-allow-origin')).toBe('*');
    expect(skillRes.headers.get('content-type')).toMatch(/text\/markdown/);
    expect(skillRes.headers.get('cache-control')).toBe('private, no-store');
    expect(skillRes.headers.get('vary')).toBe('Host, X-Forwarded-Host, X-Forwarded-Proto');
    const skillText = await skillRes.text();
    expect(skillText).toContain('https://pulse.example.com/t.js');
    expect(skillText).toContain('https://pulse.example.com/api/v1/ingest');
    expect(skillText).toContain(`v${pkgVersion}`);
    expect(skillText).not.toContain('<ORIGIN>');
    expect(skillText).toContain('<APP_KEY>');
    expect(skillText).not.toContain(project.app_key);
    expect(skillText).not.toContain(resetProject.app_key);

    // Malformed Host / X-Forwarded-Host falls back cleanly to request URL origin
    const badHostSkillRes = await app.request('http://localhost:3000/skill.md', {
      headers: {
        'x-forwarded-host': 'example.com:999999',
      },
    });
    expect(badHostSkillRes.status).toBe(200);
    const badHostSkillText = await badHostSkillRes.text();
    expect(badHostSkillText).toContain('http://localhost:3000/t.js');
    expect(badHostSkillText).not.toContain('example.com:999999');
  });

  it('rate limits brute-force login attempts with HTTP 429', async () => {
    const app = createApp();
    let lastStatus = 0;
    let retryAfter: string | null = null;

    for (let i = 0; i < 21; i++) {
      const res = await app.request('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.77' },
        body: JSON.stringify({ username: 'admin', password: 'wrong' }),
      });
      lastStatus = res.status;
      retryAfter = res.headers.get('retry-after');
    }

    expect(lastStatus).toBe(429);
    expect(Number(retryAfter)).toBeGreaterThanOrEqual(1);
  });
});
