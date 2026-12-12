import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { createBaseApp, ensureBackendInitialized } from './server/app.ts';

const PORT =
  process.env.NODE_ENV !== 'production' ? 3000 : Number(process.env.PORT) || 3000;

async function startServer(): Promise<void> {
  const app = createBaseApp();
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(hmrDisabled ? { hmr: false, ws: false } : { ws: { server: httpServer } }),
      },
      appType: 'spa',
      plugins: hmrDisabled
        ? [
            {
              name: 'disable-vite-client-ws',
              transform(code, id) {
                if (id.includes('vite/dist/client/client.mjs')) {
                  return code.replace(
                    /const transport = normalizeModuleRunnerTransport\(\(\(\) => \{[\s\S]*?\}\)\(\)\);/,
                    'const transport = normalizeModuleRunnerTransport({ connect() {}, disconnect() {}, send() {} });'
                  );
                }
              },
            },
          ]
        : [],
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Copiloto de Obra & Imóvel server running at http://0.0.0.0:${PORT}`);
    void ensureBackendInitialized().catch((err) => {
      console.error('[Startup Init] Falha ao inicializar banco de dados:', err);
    });
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
