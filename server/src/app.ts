import express from 'express';
import type { Express, Request, Response, NextFunction } from 'express';
import {
  AuthService,
  UserRepository,
  apiNotFoundHandler,
  createAuthMiddleware,
  createAuthRouter,
  createHealthRouter,
  ensureAuthTables,
  errorHandler,
  openSqliteDatabase,
  type AuthMiddleware,
  type SqliteDatabase,
} from './shared/index.ts';
import { APP_ID, SERVICE_NAME, VERSION } from './constants.ts';
import { loadConfig, type AppConfig } from './config.ts';
import { WorkspaceStore } from './store.ts';
import { registerAndroidBundleRoutes } from './controllers/bundles.controller.ts';
import { registerDocsRoutes } from './controllers/docs.controller.ts';
import { registerFormsRoutes } from './controllers/forms.controller.ts';
import { registerPresentRoutes, type PresentBroadcastEvent } from './controllers/present.controller.ts';
import { registerExportRoutes } from './controllers/export.controller.ts';
import { registerScriptsRoutes } from './controllers/scripts.controller.ts';

export interface CreateAppOptions {
  config?: AppConfig;
  store?: WorkspaceStore;
  dbPath?: string;
  jwtSecret?: string;
  allowRegistration?: boolean;
  tokenTtlDays?: number;
  authRateLimitMax?: number;
  authRateLimitWindowMs?: number;
  finalize?: boolean;
}

export interface AppInstance {
  app: Express;
  db: SqliteDatabase;
  users: UserRepository;
  authService: AuthService;
  authMiddleware: AuthMiddleware;
  store: WorkspaceStore;
  config: AppConfig;
  setRoomCloser: (closer: (docId: string) => void) => void;
  setPresentBroadcaster: (broadcaster: (docId: string, event: PresentBroadcastEvent) => void) => void;
}

const DEFAULT_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' ws: wss: https:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
].join('; ');

function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Content-Security-Policy', DEFAULT_CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
}

function createAuthRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }
    const now = Date.now();
    if (buckets.size > 2000) {
      for (const [k, v] of buckets) {
        if (now >= v.resetAt) buckets.delete(k);
      }
    }
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const existing = buckets.get(key);
    if (!existing || now >= existing.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: 'Too many authentication attempts. Please try again shortly.' });
      return;
    }
    existing.count += 1;
    next();
  };
}

export function createApp(options: CreateAppOptions = {}): AppInstance {
  const config = options.config ?? loadConfig();
  const db = openSqliteDatabase(options.dbPath ?? config.dbPath);
  ensureAuthTables(db);
  const users = new UserRepository(db);
  const authService = new AuthService({
    users,
    secret: options.jwtSecret ?? config.jwtSecret,
    allowRegistration: options.allowRegistration ?? config.allowRegistration,
    tokenTtlDays: options.tokenTtlDays ?? config.tokenTtlDays,
  });
  const store =
    options.store ??
    new WorkspaceStore({ dataDir: config.dataDir, storePath: config.storePath });

  const app = express();
  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '4mb' }));

  app.use(
    createHealthRouter({
      app: APP_ID,
      service: SERVICE_NAME,
      version: VERSION,
      allowRegistration: authService.allowRegistration,
    }),
  );

  const rawRateMax = Number(process.env.AUTH_RATE_LIMIT_MAX ?? 30);
  const rateLimitMax =
    options.authRateLimitMax ?? (Number.isFinite(rawRateMax) && rawRateMax > 0 ? Math.floor(rawRateMax) : 30);
  const rateLimitWindowMs = options.authRateLimitWindowMs ?? 60_000;

  const authMiddleware = createAuthMiddleware({ service: authService });
  const claimInvitesOnAuthResponse: express.RequestHandler = (req, res, next) => {
    if (req.method === 'POST' && (req.path === '/register' || req.path === '/login')) {
      const originalJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        if (
          res.statusCode >= 200 &&
          res.statusCode < 300 &&
          body &&
          typeof body === 'object' &&
          'user' in body
        ) {
          const userObj = (body as { user?: { id?: string; email?: string | null; username?: string | null; name?: string } }).user;
          if (userObj) {
            const claimEmail = userObj.email || (userObj.username ? `${userObj.username}@users.lateinlabs.local` : '');
            if (claimEmail) {
              store.claimPendingInvitesForUser(claimEmail, userObj.name || userObj.username || claimEmail, userObj.id);
            }
          }
        }
        return originalJson(body);
      }) as typeof res.json;
    }
    next();
  };

  app.use(
    '/api/v1/auth',
    createAuthRateLimiter(rateLimitMax, rateLimitWindowMs),
    claimInvitesOnAuthResponse,
    createAuthRouter({ service: authService, requireAuth: authMiddleware.requireAuth }),
  );

  // Auth endpoints stay usable even with a stale bearer token; every other /api route gets optionalAuth.
  app.use('/api', authMiddleware.optionalAuth, (req, _res, next) => {
    if (req.user) {
      const claimEmail = req.user.email || (req.user.username ? `${req.user.username}@users.lateinlabs.local` : '');
      if (claimEmail) {
        store.claimPendingInvitesForUser(claimEmail, req.user.name || req.user.username || claimEmail, req.user.id);
      }
    }
    next();
  });

  registerAndroidBundleRoutes(app);

  let roomCloser: (docId: string) => void = () => {};
  let presentBroadcaster: (docId: string, event: PresentBroadcastEvent) => void = () => {};
  registerDocsRoutes(app, {
    store,
    users,
    closeRoom: (docId) => roomCloser(docId),
  });
  registerFormsRoutes(app, { store, users });
  registerPresentRoutes(app, {
    store,
    users,
    broadcastPresentEvent: (docId, event) => presentBroadcaster(docId, event),
  });
  registerExportRoutes(app, { store, users });
  registerScriptsRoutes(app, { store, users });

  if (options.finalize !== false) {
    app.use(apiNotFoundHandler);
    app.use(errorHandler);
  }

  return {
    app,
    db,
    users,
    authService,
    authMiddleware,
    store,
    config,
    setRoomCloser: (closer) => {
      roomCloser = closer;
    },
    setPresentBroadcaster: (broadcaster) => {
      presentBroadcaster = broadcaster;
    },
  };
}
