import express, { Express, Request, Response, NextFunction } from 'express';
import { initDatabase, isPostgresActive } from './config/database.ts';
import { logStorageInitialization } from './config/storage.ts';
import { apiRouter } from './routes/api.ts';

let cachedApiApp: Express | null = null;
let initPromise: Promise<void> | null = null;
let backendInitialized = false;
let lastInitError: string | null = null;

export function ensureBackendInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      await initDatabase();
      logStorageInitialization();
      backendInitialized = true;
      lastInitError = null;
    })().catch((err) => {
      backendInitialized = false;
      lastInitError = err instanceof Error ? err.message : String(err);
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export function isAllowedOrigin(origin?: string): boolean {
  if (!origin) return false;
  const normalized = origin.replace(/\/+$/, '');
  const appUrl = process.env.APP_URL?.replace(/\/+$/, '') || '';
  if (appUrl && normalized === appUrl) return true;

  const isProduction = process.env.NODE_ENV === 'production';

  if (
    normalized === 'https://localhost' ||
    normalized === 'http://localhost' ||
    normalized === 'capacitor://localhost' ||
    /^http:\/\/localhost:\d+$/.test(normalized)
  ) {
    return !isProduction;
  }

  if (!isProduction) {
    if (
      /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(normalized) ||
      /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i.test(normalized)
    ) {
      return true;
    }
  }

  return false;
}

export function createBaseApp(): Express {
  const app = express();

  app.use((req, _res, next) => {
    // Vercel Serverless Functions may pre-parse JSON/form bodies before Express runs
    if (req.body !== undefined && typeof req.body === 'object' && !(req as unknown as { _body?: boolean })._body) {
      (req as unknown as { _body?: boolean })._body = true;
    }
    next();
  });

  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true, limit: '4mb' }));

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && isAllowedOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      await ensureBackendInitialized();
      res.json({
        ok: true,
        initialized: backendInitialized,
        database: isPostgresActive() ? 'postgresql' : 'sqlite-local',
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(503).json({
        ok: false,
        initialized: false,
        database: isPostgresActive() ? 'postgresql' : 'sqlite-local',
        error: msg || lastInitError,
        timestamp: new Date().toISOString(),
      });
    }
  });

  // Garante que schema e seed do banco estejam inicializados antes de atender /api/*
  app.use('/api', (_req: Request, _res: Response, next: NextFunction) => {
    ensureBackendInitialized()
      .then(() => next())
      .catch(next);
  });

  app.use('/api', apiRouter);

  // Never allow unmatched /api/* requests to fall through to Vite / SPA HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint da API não encontrado.' });
  });

  // Error handler for Multer / DB / route errors
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      err.message.includes('Tipo de arquivo') || err.message.includes('File too large') ? 400 : 500;
    res.status(status).json({ error: err.message || 'Erro interno do servidor.' });
  });

  return app;
}

export function getApiApp(): Express {
  if (!cachedApiApp) {
    cachedApiApp = createBaseApp();
  }
  return cachedApiApp;
}
