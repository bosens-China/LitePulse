import { swaggerUI } from '@hono/swagger-ui';
import { type Context, Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { openApiSpec } from './openapi.ts';
import { adminRouter } from './routes/admin.ts';
import { authRouter } from './routes/auth.ts';
import { ingestRouter } from './routes/ingest.ts';
import { projectsRouter } from './routes/projects.ts';
import { publicRouter } from './routes/public.ts';
import { getTrackerTypeDefs, readPluginArchive, renderSkillMarkdown } from './skillAssets.ts';
import { buildTrackerScript } from './trackerScript.ts';
import type { AppEnv } from './types.ts';
import { logger } from './utils/logger.ts';

function resolveRequestOrigin(c: Context<AppEnv>): string {
  const rawHost =
    c.req.header('x-forwarded-host')?.split(',')[0]?.trim() ||
    c.req.header('host')?.split(',')[0]?.trim() ||
    '';
  const rawProto = c.req.header('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase() || '';

  if (rawHost && !/[\s/@\\?#]/.test(rawHost)) {
    let fallbackProto = 'http';
    try {
      fallbackProto = new URL(c.req.url).protocol.replace(/:$/, '') || 'http';
    } catch {
      fallbackProto = 'http';
    }
    const proto = rawProto === 'https' || rawProto === 'http' ? rawProto : fallbackProto;
    try {
      const parsed = new URL(`${proto}://${rawHost}`);
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        !parsed.username &&
        !parsed.password &&
        parsed.pathname === '/' &&
        !parsed.search &&
        !parsed.hash
      ) {
        return parsed.origin;
      }
    } catch {
      // Fall back to request URL origin on malformed Host / X-Forwarded-Host
    }
  }

  try {
    return new URL(c.req.url).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>({ strict: false });
  const trackerJs = buildTrackerScript();
  const trackerDts = getTrackerTypeDefs();

  // Zero-dependency tracker script with permissive CORS
  app.options('/t.js', (c) => {
    c.header('Access-Control-Allow-Origin', '*');
    c.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
    return c.body(null, 204);
  });

  app.get('/t.js', (c) => {
    c.header('Access-Control-Allow-Origin', '*');
    c.header('Content-Type', 'application/javascript; charset=utf-8');
    c.header('Cache-Control', 'public, max-age=300');
    return c.body(trackerJs, 200);
  });

  // TypeScript declarations for window.litepulse / window.tracker
  app.options('/t.d.ts', (c) => {
    c.header('Access-Control-Allow-Origin', '*');
    c.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
    return c.body(null, 204);
  });

  app.get('/t.d.ts', (c) => {
    c.header('Access-Control-Allow-Origin', '*');
    c.header('Content-Type', 'text/typescript; charset=utf-8');
    c.header('Cache-Control', 'public, max-age=300');
    return c.body(trackerDts, 200);
  });

  // Dynamic AI Agent integration skill guide (auto-injects origin & version, never app_key)
  app.options('/skill.md', (c) => {
    c.header('Access-Control-Allow-Origin', '*');
    c.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
    return c.body(null, 204);
  });

  app.get('/skill.md', (c) => {
    c.header('Access-Control-Allow-Origin', '*');
    c.header('Content-Type', 'text/markdown; charset=utf-8');
    c.header('Cache-Control', 'private, no-store');
    c.header('Vary', 'Host, X-Forwarded-Host, X-Forwarded-Proto');
    const origin = resolveRequestOrigin(c);
    return c.body(renderSkillMarkdown(origin), 200);
  });

  // Prebuilt AgentWeave cross-platform plugin archive
  app.options('/agentweave-dist.tar.gz', (c) => {
    c.header('Access-Control-Allow-Origin', '*');
    c.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
    return c.body(null, 204);
  });

  app.get('/agentweave-dist.tar.gz', (c) => {
    c.header('Access-Control-Allow-Origin', '*');
    const archive = readPluginArchive();
    if (!archive) {
      return c.json(
        { error: 'AgentWeave plugin archive not built yet. Run `pnpm run build:plugin` first.' },
        404
      );
    }
    c.header('Content-Type', 'application/gzip');
    c.header('Content-Disposition', 'attachment; filename="agentweave-dist.tar.gz"');
    c.header('Cache-Control', 'public, max-age=300');
    return c.body(new Uint8Array(archive), 200);
  });

  // Public ingestion gateway
  app.route('/api/v1/ingest', ingestRouter);

  // Public read-only share routes
  app.route('/api/public', publicRouter);

  // Authenticated management APIs (v1 alias mounted alongside /api/projects for Agent callers)
  app.route('/api/auth', authRouter);
  app.route('/api/projects', projectsRouter);
  app.route('/api/v1/projects', projectsRouter);
  app.route('/api/admin', adminRouter);

  // Health & OpenAPI documentation
  app.get('/api/health', (c) => c.json({ ok: true }));
  app.get('/api/openapi.json', (c) => c.json(openApiSpec));
  app.get('/api/docs', swaggerUI({ url: '/api/openapi.json' }));

  // Return JSON 404 for unknown API paths
  app.all('/api', (c) => c.json({ error: 'API route not found' }, 404));
  app.all('/api/*', (c) => c.json({ error: 'API route not found' }, 404));

  // Unified error handler
  app.onError((err, c) => {
    if (err instanceof HTTPException) {
      return c.json({ error: err.message || 'Request error' }, err.status);
    }
    logger.error('Unhandled server error', {
      method: c.req.method,
      path: c.req.path,
      error: err instanceof Error ? err.message : String(err),
    });
    return c.json({ error: 'Internal server error' }, 500);
  });

  return app;
}
