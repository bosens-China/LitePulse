import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { initDatabase } from './server/db.ts';
import { adminRouter } from './server/routes/admin.ts';
import { authRouter } from './server/routes/auth.ts';
import { ingestRouter } from './server/routes/ingest.ts';
import { projectsRouter } from './server/routes/projects.ts';
import { publicRouter } from './server/routes/public.ts';
import { buildTrackerScript } from './server/trackerScript.ts';

async function startServer() {
  initDatabase();

  const app = express();
  app.set('trust proxy', 1);

  // Parse JSON (including text/plain sent by sendBeacon/fetch keepalive clients)
  app.use(express.json({ limit: '1mb', type: ['application/json', 'text/plain'] }));

  const trackerJs = buildTrackerScript();

  // Zero-dependency tracker script with permissive CORS
  app.options('/t.js', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.status(204).end();
  });

  app.get('/t.js', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(trackerJs);
  });

  // Public ingestion gateway
  app.use('/api/v1/ingest', ingestRouter);

  // Public read-only share routes
  app.use('/api/public', publicRouter);

  // Authenticated management APIs
  app.use('/api/auth', authRouter);
  app.use('/api/projects', projectsRouter);
  app.use('/api/admin', adminRouter);

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Return JSON 404 for unknown API paths
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  // Error handler for malformed JSON bodies and unexpected errors
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
      res.status(400).json({ error: 'Invalid JSON payload' });
      return;
    }
    console.error('[LitePulse] Server error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`[LitePulse] Server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('[LitePulse] Fatal startup error:', err);
  process.exit(1);
});
