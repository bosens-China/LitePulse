import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { getRequestListener, serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { createApp } from './server/app.ts';
import { closeDatabase, initDatabase } from './server/db.ts';
import { logger } from './server/utils/logger.ts';

async function startServer() {
  initDatabase();

  const app = createApp();
  const isProd = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');
  const distDir = path.resolve(process.cwd(), 'dist');
  const port = Number(process.env.PORT) || 3000;

  if (isProd) {
    if (fs.existsSync(distDir)) {
      const staticRoot = path.relative(process.cwd(), distDir) || './dist';
      const indexHtmlPath = path.join(distDir, 'index.html');
      const indexHtml = fs.existsSync(indexHtmlPath) ? fs.readFileSync(indexHtmlPath, 'utf8') : '';

      app.use('*', serveStatic({ root: staticRoot }));
      app.get('*', (c) => {
        if (/\.[a-zA-Z0-9]{1,8}$/.test(c.req.path)) {
          return c.text('Not found', 404);
        }
        if (!indexHtml) {
          return c.text('Frontend build not found', 404);
        }
        return c.html(indexHtml);
      });
    }

    const server = serve(
      {
        fetch: app.fetch,
        port,
        hostname: '0.0.0.0',
      },
      (info) => {
        logger.info('Hono server listening', {
          url: `http://0.0.0.0:${info.port}`,
          mode: 'production',
        });
      }
    );

    const shutdown = () => {
      server.close(() => {
        closeDatabase();
        process.exit(0);
      });
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    return;
  }

  // Development mode: single-port HTTP server combining Hono APIs and Vite SPA middleware
  const { createServer: createViteServer } = await import('vite');
  const honoListener = getRequestListener(app.fetch);

  let vite: Awaited<ReturnType<typeof createViteServer>> | null = null;
  const httpServer = http.createServer((req, res) => {
    const pathname = (req.url || '/').split('?')[0];
    if (
      pathname === '/t.js' ||
      pathname === '/t.d.ts' ||
      pathname === '/skill.md' ||
      pathname === '/agentweave-dist.tar.gz' ||
      pathname === '/api' ||
      pathname.startsWith('/api/')
    ) {
      honoListener(req, res);
      return;
    }
    if (vite) {
      vite.middlewares(req, res, () => {
        res.statusCode = 404;
        res.end('Not found');
      });
      return;
    }
    res.statusCode = 503;
    res.end('Vite dev server is starting...');
  });

  vite = await createViteServer({
    server: {
      middlewareMode: true,
      hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
    },
    appType: 'spa',
  });

  httpServer.listen(port, '0.0.0.0', () => {
    logger.info('Hono + Vite dev server listening', {
      url: `http://0.0.0.0:${port}`,
      mode: 'development',
    });
  });

  const shutdown = () => {
    vite?.close().catch(() => {});
    httpServer.close(() => {
      closeDatabase();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  logger.error('Fatal startup error', { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
