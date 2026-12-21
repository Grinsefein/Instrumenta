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

function collectDirFiles(rootDir: string, currentDir: string, out: Record<string, Uint8Array>) {
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const abs = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectDirFiles(rootDir, abs, out);
    } else if (entry.isFile()) {
      const rel = path.relative(rootDir, abs).split(path.sep).join('/');
      out[rel] = new Uint8Array(fs.readFileSync(abs));
    }
  }
}

export function registerAndroidBundleRoutes(app: Express): void {
  app.get('/api/android-bundles', (_req, res) => {
    const base = path.resolve(process.cwd(), 'android-apps');
    const apps = (Object.keys(ANDROID_BUNDLES) as AndroidBundleKey[]).map((key) => {
      const meta = ANDROID_BUNDLES[key];
      const dirPath = path.join(base, meta.dir);
      return { id: key, ...meta, available: fs.existsSync(dirPath) };
    });
    res.json({ apps });
  });

  app.get('/api/android-bundles/:app', (req, res) => {
    const raw = String(req.params.app ?? '').toLowerCase();
    if (!(raw in ANDROID_BUNDLES)) {
      res.status(404).json({ error: 'Unknown Android bundle' });
      return;
    }
    const key = raw as AndroidBundleKey;
    const meta = ANDROID_BUNDLES[key];
    const rootDir = path.resolve(process.cwd(), 'android-apps', meta.dir);
    if (!fs.existsSync(rootDir)) {
      res.status(404).json({ error: 'Bundle directory not found' });
      return;
    }
    const entries: Record<string, Uint8Array> = {};
    collectDirFiles(rootDir, rootDir, entries);
    const zipped = zipSync(entries, { level: 6 });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${meta.dir}-android-compose.zip"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(Buffer.from(zipped));
  });
}
