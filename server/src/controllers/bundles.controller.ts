import fs from 'node:fs';
import path from 'node:path';
import type { Express } from 'express';
import { zipSync } from 'fflate';

const ANDROID_BUNDLES = {
  scripta: { dir: 'scripta', name: 'Scripta', kind: 'doc', packageId: 'app.workdesk.scripta' },
  rationes: { dir: 'rationes', name: 'Rationes', kind: 'sheet', packageId: 'app.workdesk.rationes' },
  demonstratio: { dir: 'demonstratio', name: 'Demonstratio', kind: 'slide', packageId: 'app.workdesk.demonstratio' },
} as const;

type AndroidBundleKey = keyof typeof ANDROID_BUNDLES;

const EXCLUDED_DIRS = new Set(['build', '.gradle', 'node_modules', '.git']);

const zipCache = new Map<AndroidBundleKey, { mtimeMs: number; buffer: Buffer }>();

export function isAndroidBundlesEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.ENABLE_ANDROID_BUNDLES === '1';
}

export function clearAndroidBundleCache(): void {
  zipCache.clear();
}

function collectDirFiles(
  rootDir: string,
  currentDir: string,
  out: Record<string, Uint8Array>,
): number {
  let maxMtime = fs.statSync(currentDir).mtimeMs;
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      const abs = path.join(currentDir, entry.name);
      const subMtime = collectDirFiles(rootDir, abs, out);
      if (subMtime > maxMtime) maxMtime = subMtime;
    } else if (entry.isFile()) {
      const abs = path.join(currentDir, entry.name);
      const stat = fs.statSync(abs);
      if (stat.mtimeMs > maxMtime) maxMtime = stat.mtimeMs;
      const rel = path.relative(rootDir, abs).split(path.sep).join('/');
      out[rel] = new Uint8Array(fs.readFileSync(abs));
    }
  }
  return maxMtime;
}

function computeLatestMtime(currentDir: string): number {
  let maxMtime = fs.statSync(currentDir).mtimeMs;
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      const subMtime = computeLatestMtime(path.join(currentDir, entry.name));
      if (subMtime > maxMtime) maxMtime = subMtime;
    } else if (entry.isFile()) {
      const stat = fs.statSync(path.join(currentDir, entry.name));
      if (stat.mtimeMs > maxMtime) maxMtime = stat.mtimeMs;
    }
  }
  return maxMtime;
}

export function registerAndroidBundleRoutes(app: Express): void {
  app.get('/api/android-bundles', (_req, res) => {
    if (!isAndroidBundlesEnabled()) {
      res.status(404).json({ error: 'Android bundles are disabled' });
      return;
    }
    const base = path.resolve(process.cwd(), 'android-apps');
    const apps = (Object.keys(ANDROID_BUNDLES) as AndroidBundleKey[]).map((key) => {
      const meta = ANDROID_BUNDLES[key];
      const dirPath = path.resolve(base, meta.dir);
      const safe = dirPath.startsWith(base + path.sep);
      return { id: key, ...meta, available: safe && fs.existsSync(dirPath) };
    });
    res.json({ apps });
  });

  app.get('/api/android-bundles/:app', (req, res) => {
    if (!isAndroidBundlesEnabled()) {
      res.status(404).json({ error: 'Android bundles are disabled' });
      return;
    }
    const raw = String(req.params.app ?? '').toLowerCase();
    if (!(raw in ANDROID_BUNDLES)) {
      res.status(404).json({ error: 'Unknown Android bundle' });
      return;
    }
    const key = raw as AndroidBundleKey;
    const meta = ANDROID_BUNDLES[key];
    const base = path.resolve(process.cwd(), 'android-apps');
    const rootDir = path.resolve(base, meta.dir);
    if (!rootDir.startsWith(base + path.sep) || !fs.existsSync(rootDir)) {
      res.status(404).json({ error: 'Bundle directory not found' });
      return;
    }

    const latestMtime = computeLatestMtime(rootDir);
    let cached = zipCache.get(key);
    if (!cached || cached.mtimeMs !== latestMtime) {
      const entries: Record<string, Uint8Array> = {};
      collectDirFiles(rootDir, rootDir, entries);
      const zipped = zipSync(entries, { level: 6 });
      cached = { mtimeMs: latestMtime, buffer: Buffer.from(zipped) };
      zipCache.set(key, cached);
    }

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${meta.dir}-android-compose.zip"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(cached.buffer);
  });
}
