import fs from 'node:fs';
import type { Express, Request } from 'express';
import { isRoleAtLeast, isValidDocId } from '../../../src/lib/security/sanitize.ts';
import type { UserRepository } from '../shared/index.ts';
import type { WorkspaceStore } from '../store.ts';
import {
  isDownloadCopyPrintBlocked,
  resolveDocRole,
  resolveIdentity,
  type Identity,
} from '../middleware/identity.ts';
import { extractPrintData } from '../services/docContentExtractor.ts';
import {
  EXPORT_FORMATS,
  ExportJobQueue,
  detectExportCapabilities,
  isPathConfinedToExportRoot,
  type ExportFormat,
} from '../services/exportQueue.ts';

export interface ExportControllerDeps {
  store: WorkspaceStore;
  users: UserRepository;
  queue?: ExportJobQueue;
}

function ownerKeyFor(identity: Identity): string {
  if (identity.kind === 'authenticated' && identity.user) return `user:${identity.user.id}`;
  if (identity.kind === 'demo' && identity.email) return `demo:${identity.email.toLowerCase()}`;
  return 'anon';
}

function resolveRequestOrigin(req: Request): string {
  const port = req.socket.localPort || Number(process.env.PORT || 3000);
  return `http://127.0.0.1:${port}`;
}

export function registerExportRoutes(app: Express, deps: ExportControllerDeps): ExportJobQueue {
  const { store, users } = deps;
  const queue = deps.queue ?? new ExportJobQueue();

  app.get('/api/exports/capabilities', async (_req, res) => {
    const caps = await detectExportCapabilities();
    res.json(caps);
  });

  // Dedicated read-only payload for /print/:id
  app.get('/api/docs/:id/print-data', (req, res) => {
    const { id } = req.params;
    if (!isValidDocId(id)) {
      res.status(400).json({ error: 'Invalid document id' });
      return;
    }
    const meta = store.getDocMeta(id);
    if (!meta) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    const identity = resolveIdentity(req, users);
    const role = resolveDocRole(store, users, id, identity);
    if (!isRoleAtLeast(role, 'viewer')) {
      res.status(403).json({ error: 'Insufficient permissions for this document' });
      return;
    }
    if (isDownloadCopyPrintBlocked(meta, role)) {
      res.status(403).json({ error: 'Printing and exporting are disabled by the owner for viewers.' });
      return;
    }
    const payload = extractPrintData(store, id);
    if (!payload) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.json(payload);
  });

  // Enqueue async export job
  app.post('/api/docs/:id/export', (req, res) => {
    const { id } = req.params;
    if (!isValidDocId(id)) {
      res.status(400).json({ error: 'Invalid document id' });
      return;
    }
    const meta = store.getDocMeta(id);
    if (!meta) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    const identity = resolveIdentity(req, users);
    const role = resolveDocRole(store, users, id, identity);
    if (!isRoleAtLeast(role, 'viewer')) {
      res.status(403).json({ error: 'Insufficient permissions for this document' });
      return;
    }
    if (isDownloadCopyPrintBlocked(meta, role)) {
      res.status(403).json({ error: 'Downloading and exporting are disabled by the owner for viewers.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const rawFormat = String(body.format ?? req.query.format ?? '').trim().toLowerCase();
    if (!EXPORT_FORMATS.includes(rawFormat as ExportFormat)) {
      res.status(400).json({
        error: `Unsupported export format "${rawFormat}". Allowed: ${EXPORT_FORMATS.join(', ')}`,
      });
      return;
    }

    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
    const job = queue.enqueue({
      store,
      docId: id,
      format: rawFormat as ExportFormat,
      ownerKey: ownerKeyFor(identity),
      originUrl: resolveRequestOrigin(req),
      authHeader,
    });

    res.status(202).json(queue.toPublic(job));
  });

  // Poll job status
  app.get('/api/exports/:jobId', (req, res) => {
    const job = queue.getJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Export job not found' });
      return;
    }
    const identity = resolveIdentity(req, users);
    if (job.ownerKey !== ownerKeyFor(identity)) {
      res.status(403).json({ error: 'Access denied to this export job' });
      return;
    }
    res.json(queue.toPublic(job));
  });

  // SSE stream of job status updates
  app.get('/api/exports/:jobId/stream', (req, res) => {
    const job = queue.getJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Export job not found' });
      return;
    }
    const identity = resolveIdentity(req, users);
    if (job.ownerKey !== ownerKeyFor(identity)) {
      res.status(403).json({ error: 'Access denied to this export job' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (pub: ReturnType<ExportJobQueue['toPublic']>) => {
      res.write(`data: ${JSON.stringify(pub)}\n\n`);
      if (pub.status === 'completed' || pub.status === 'failed') {
        unsubscribe();
        res.end();
      }
    };

    const unsubscribe = queue.subscribe(job.id, writeEvent);
    req.on('close', () => unsubscribe());
    writeEvent(queue.toPublic(job));
  });

  // Download completed artifact
  app.get('/api/exports/:jobId/download', (req, res) => {
    const job = queue.getJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Export job not found' });
      return;
    }
    const identity = resolveIdentity(req, users);
    if (job.ownerKey !== ownerKeyFor(identity)) {
      res.status(403).json({ error: 'Access denied to this export job' });
      return;
    }
    if (job.status !== 'completed' || !job.artifactPath) {
      res.status(409).json({ error: job.error || `Export job is ${job.status}` });
      return;
    }
    if (!isPathConfinedToExportRoot(job.artifactPath) || !fs.existsSync(job.artifactPath)) {
      res.status(404).json({ error: 'Export artifact no longer available' });
      return;
    }

    res.setHeader('Content-Type', job.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${job.filename.replace(/"/g, '')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    fs.createReadStream(job.artifactPath).pipe(res);
  });

  return queue;
}
