import express from 'express';
import type { Express } from 'express';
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

export interface CreateAppOptions {
  config?: AppConfig;
  store?: WorkspaceStore;
  dbPath?: string;
  jwtSecret?: string;
  allowRegistration?: boolean;
  tokenTtlDays?: number;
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
  app.use(express.json({ limit: '4mb' }));

  app.use(
    createHealthRouter({
      app: APP_ID,
      service: SERVICE_NAME,
      version: VERSION,
      allowRegistration: authService.allowRegistration,
    }),
  );

  const authMiddleware = createAuthMiddleware({ service: authService });
  app.use(
    '/api/v1/auth',
    createAuthRouter({ service: authService, requireAuth: authMiddleware.requireAuth }),
  );

  // Auth endpoints stay usable even with a stale bearer token; every other /api route gets optionalAuth.
  app.use('/api', authMiddleware.optionalAuth);

  registerAndroidBundleRoutes(app);

  let roomCloser: (docId: string) => void = () => {};
  registerDocsRoutes(app, {
    store,
    users,
    closeRoom: (docId) => roomCloser(docId),
  });
  registerFormsRoutes(app, { store, users });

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
  };
}
