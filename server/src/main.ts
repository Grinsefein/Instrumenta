import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { apiNotFoundHandler, errorHandler } from './shared/index.ts';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createWsHub } from './ws/ws-server.ts';

async function start() {
  const config = loadConfig();
  const instance = createApp({ config, finalize: false });
  const { app, store, db } = instance;

  const server = http.createServer(app);
  const hub = createWsHub({
    server,
    store,
    authService: instance.authService,
    users: instance.users,
  });
  instance.setRoomCloser((docId) => hub.closeRoom(docId));
  instance.setPresentBroadcaster((docId, event) => hub.broadcastPresentEvent(docId, event));

  // Mount Vite in dev or static dist/ in production
  const isProd =
    process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve('dist/index.html'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server },
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json');
          } else if (path.basename(filePath) === 'sw.js') {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use(apiNotFoundHandler);
  app.use(errorHandler);

  server.listen(config.port, config.host, () => {
    console.log(`Workdesk server running at http://localhost:${config.port}`);
  });

  const shutdown = () => {
    store.flushToDisk();
    hub.close();
    server.close(() => {
      try {
        db.close();
      } catch {
        // ignore close errors
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

const isMainEntry =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMainEntry) {
  void start();
}

export { createApp, loadConfig };
