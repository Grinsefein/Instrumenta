import type { Express } from 'express';
import type { UserRepository } from '../shared/index.ts';
import type { WorkspaceStore } from '../store.ts';
import { resolveIdentity } from '../middleware/identity.ts';
import {
  SANDBOX_DEFAULT_TIMEOUT_MS,
  SANDBOX_MAX_TIMEOUT_MS,
  SANDBOX_MEMORY_LIMIT_BYTES,
  runSandboxedScript,
} from '../services/scriptSandbox.ts';

export interface ScriptsControllerDeps {
  store: WorkspaceStore;
  users: UserRepository;
}

export function registerScriptsRoutes(app: Express, deps: ScriptsControllerDeps): void {
  const { store, users } = deps;

  app.get('/api/scripts/sandbox-info', (_req, res) => {
    res.json({
      engine: 'quickjs-wasm',
      defaultTimeoutMs: SANDBOX_DEFAULT_TIMEOUT_MS,
      maxTimeoutMs: SANDBOX_MAX_TIMEOUT_MS,
      memoryLimitMb: Math.round(SANDBOX_MEMORY_LIMIT_BYTES / (1024 * 1024)),
      ssrfProtection: true,
    });
  });

  app.post('/api/scripts/run', async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const code = typeof body.code === 'string' ? body.code : '';
    const docId = typeof body.docId === 'string' && body.docId.trim() ? body.docId.trim() : undefined;
    const timeoutMs = typeof body.timeoutMs === 'number' ? body.timeoutMs : undefined;

    const identity = resolveIdentity(req, users);
    const result = await runSandboxedScript({
      code,
      docId,
      timeoutMs,
      store,
      users,
      identity,
    });

    res.status(result.ok ? 200 : 400).json(result);
  });
}
