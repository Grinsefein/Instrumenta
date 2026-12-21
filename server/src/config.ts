import path from 'node:path';
import { loadEnvFiles, parseBaseEnv } from './shared/index.ts';
import { DEFAULT_PORT } from './constants.ts';

export interface AppConfig {
  port: number;
  host: string;
  dataDir: string;
  dbPath: string;
  storePath: string;
  jwtSecret: string;
  tokenTtlDays: number;
  allowRegistration: boolean;
  publicUrl: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const root = process.cwd();
  loadEnvFiles([path.join(root, 'server', '.env'), path.join(root, '.env')]);
  const base = parseBaseEnv(env);
  const dataDir = path.resolve(env.DATA_DIR ? env.DATA_DIR : path.join(root, 'data'));
  const dbPath = env.DB_PATH ? path.resolve(env.DB_PATH) : path.join(dataDir, 'db', 'workdesk.sqlite');
  const storePath = env.WORKSPACE_STORE_PATH
    ? path.resolve(env.WORKSPACE_STORE_PATH)
    : path.join(dataDir, 'workspace-store.json');
  return {
    port: base.port ?? DEFAULT_PORT,
    host: base.host,
    dataDir,
    dbPath,
    storePath,
    jwtSecret: base.jwtSecret,
    tokenTtlDays: base.tokenTtlDays,
    allowRegistration: base.allowRegistration,
    publicUrl: base.publicUrl,
  };
}
