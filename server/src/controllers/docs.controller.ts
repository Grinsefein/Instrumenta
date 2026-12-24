import type { Express, Request, Response } from 'express';
import type { DocKind, DocRole, PermissionEntry } from '../../../src/lib/types.ts';
import { isRoleAtLeast, isValidDocId } from '../../../src/lib/security/sanitize.ts';
import type { UserRepository } from '../shared/index.ts';
import type { WorkspaceStore } from '../store.ts';
import {
  canViewDocInList,
  isRegisteredEmail,
  resolveDocRole,
  resolveIdentity,
  type Identity,
} from '../middleware/identity.ts';

export interface DocsControllerDeps {
  store: WorkspaceStore;
  users: UserRepository;
  closeRoom: (docId: string) => void;
}

function actorForComment(identity: Identity, bodyName: unknown, bodyEmail: unknown, bodyColor: unknown) {
  if (identity.kind === 'anonymous') {
    return {
      authorName: typeof bodyName === 'string' && bodyName.trim() ? bodyName.slice(0, 80) : 'Anonymous',
      authorEmail: '',
      authorColor: typeof bodyColor === 'string' ? bodyColor.slice(0, 24) : '#1A73E8',
    };
  }
  return {
    authorName: identity.name || (typeof bodyName === 'string' ? bodyName.slice(0, 80) : 'Anonymous'),
    authorEmail: identity.email || (typeof bodyEmail === 'string' ? bodyEmail.slice(0, 120) : ''),
    authorColor: typeof bodyColor === 'string' ? bodyColor.slice(0, 24) : '#1A73E8',
  };
}

export function registerDocsRoutes(app: Express, deps: DocsControllerDeps): void {
  const { store, users, closeRoom } = deps;

  function resolveRole(req: Request, res: Response, docId: string): DocRole | null {
    if (!isValidDocId(docId)) {
      res.status(400).json({ error: 'Invalid document id' });
      return null;
    }
    const identity = resolveIdentity(req, users);
    return resolveDocRole(store, users, docId, identity);
  }

  function requireRole(req: Request, res: Response, docId: string, minimum: DocRole): DocRole | null {
    const role = resolveRole(req, res, docId);
    if (!role) return null;
    if (!isRoleAtLeast(role, minimum)) {
      res.status(403).json({ error: 'Insufficient permissions for this document' });
      return null;
    }
    return role;
  }

  app.get('/api/docs', (req, res) => {
    const kind = typeof req.query.kind === 'string' ? req.query.kind : undefined;
    const search = typeof req.query.q === 'string' ? req.query.q.toLowerCase().trim() : '';
    const includeTrashed = req.query.trashed === '1';

    const identity = resolveIdentity(req, users);
    let docs = store.listDocs().filter((d) => canViewDocInList(store, users, d.id, identity));
    if (!includeTrashed) docs = docs.filter((d) => !d.trashed);
    if (kind && ['doc', 'sheet', 'slide', 'form'].includes(kind)) {
      docs = docs.filter((d) => d.kind === kind);
    }
    if (search) {
      docs = docs.filter(
        (d) => d.title.toLowerCase().includes(search) || d.ownerName.toLowerCase().includes(search),
      );
    }
    res.json({ docs });
  });

  app.post('/api/docs', (req, res) => {
    const { kind, title, templateId } = req.body ?? {};
    if (!['doc', 'sheet', 'slide', 'form'].includes(kind)) {
      res.status(400).json({ error: 'Invalid document kind' });
      return;
    }
    const identity = resolveIdentity(req, users);
    const safeTitle = typeof title === 'string' && title.trim() ? title.trim().slice(0, 140) : `Untitled ${kind}`;
    const meta = store.createDoc({
      kind: kind as DocKind,
      title: safeTitle,
      ownerName: identity.name || 'Anonymous',
      ownerEmail: identity.email || 'anonymous@workdesk.local',
      templateId: typeof templateId === 'string' ? templateId : undefined,
    });
    res.status(201).json({ doc: meta });
  });

  app.get('/api/docs/:id', (req, res) => {
    const { id } = req.params;
    if (!isValidDocId(id)) {
      res.status(400).json({ error: 'Invalid document id' });
      return;
    }
    const doc = store.getDocMeta(id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    const identity = resolveIdentity(req, users);
    const role = resolveDocRole(store, users, id, identity);
    const sanitizedDoc =
      isRegisteredEmail(doc.ownerEmail, users) && !isRoleAtLeast(role, 'editor')
        ? { ...doc, sharedWith: [] }
        : doc;
    res.json({ doc: sanitizedDoc, role });
  });

  app.patch('/api/docs/:id', (req, res) => {
    const { id } = req.params;
    if (!requireRole(req, res, id, 'editor')) return;
    const { title, starred, trashed } = req.body ?? {};
    const updated = store.updateDocMeta(id, {
      title: typeof title === 'string' ? title.slice(0, 140) : undefined,
      starred: typeof starred === 'boolean' ? starred : undefined,
      trashed: typeof trashed === 'boolean' ? trashed : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.json({ doc: updated });
  });

  app.delete('/api/docs/:id', (req, res) => {
    const { id } = req.params;
    const meta = isValidDocId(id) ? store.getDocMeta(id) : null;
    const requiredRole: DocRole =
      meta && isRegisteredEmail(meta.ownerEmail, users) ? 'owner' : 'editor';
    if (!requireRole(req, res, id, requiredRole)) return;
    const ok = store.deleteDocPermanent(id);
    if (!ok) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    closeRoom(id);
    res.json({ ok: true });
  });

  app.post('/api/docs/:id/duplicate', (req, res) => {
    const { id } = req.params;
    if (!requireRole(req, res, id, 'editor')) return;
    const identity = resolveIdentity(req, users);
    const copy = store.duplicateDoc(
      id,
      identity.name || 'Anonymous',
      identity.email || 'anonymous@workdesk.local',
    );
    if (!copy) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.status(201).json({ doc: copy });
  });

  app.put('/api/docs/:id/permissions', (req, res) => {
    const { id } = req.params;
    const meta = isValidDocId(id) ? store.getDocMeta(id) : null;
    const requiredRole: DocRole =
      meta && isRegisteredEmail(meta.ownerEmail, users) ? 'owner' : 'editor';
    if (!requireRole(req, res, id, requiredRole)) return;
    const { sharedWith } = req.body ?? {};
    if (!Array.isArray(sharedWith)) {
      res.status(400).json({ error: 'sharedWith must be an array' });
      return;
    }
    const sanitized: PermissionEntry[] = sharedWith
      .filter((p) => p && typeof p.email === 'string' && ['editor', 'commenter', 'viewer'].includes(p.role))
      .map((p) => ({
        email: p.email.trim().slice(0, 120),
        name: typeof p.name === 'string' ? p.name.trim().slice(0, 80) : p.email.split('@')[0],
        role: p.role as DocRole,
        addedAt: typeof p.addedAt === 'number' ? p.addedAt : Date.now(),
      }));
    const updated = store.updateDocMeta(id, { sharedWith: sanitized });
    if (!updated) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    closeRoom(id);
    res.json({ doc: updated });
  });

  // Versions / Snapshots
  app.get('/api/docs/:id/versions', (req, res) => {
    const { id } = req.params;
    if (!isValidDocId(id)) {
      res.status(400).json({ error: 'Invalid document id' });
      return;
    }
    const meta = store.getDocMeta(id);
    if (meta && isRegisteredEmail(meta.ownerEmail, users)) {
      const identity = resolveIdentity(req, users);
      if (!canViewDocInList(store, users, id, identity)) {
        res.status(403).json({ error: 'Insufficient permissions for this document' });
        return;
      }
    }
    res.json({ versions: store.listSnapshots(id) });
  });

  app.post('/api/docs/:id/versions', (req, res) => {
    const { id } = req.params;
    if (!requireRole(req, res, id, 'editor')) return;
    const { name } = req.body ?? {};
    const identity = resolveIdentity(req, users);
    const snap = store.saveSnapshot(
      id,
      typeof name === 'string' && name.trim() ? name.trim().slice(0, 100) : null,
      identity.name || 'Anonymous',
    );
    if (!snap) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.status(201).json({ version: snap });
  });

  app.get('/api/docs/:id/versions/:snapshotId/preview', (req, res) => {
    const { id, snapshotId } = req.params;
    if (!isValidDocId(id)) {
      res.status(400).json({ error: 'Invalid document id' });
      return;
    }
    const meta = store.getDocMeta(id);
    if (meta && isRegisteredEmail(meta.ownerEmail, users)) {
      const identity = resolveIdentity(req, users);
      if (!canViewDocInList(store, users, id, identity)) {
        res.status(403).json({ error: 'Insufficient permissions for this document' });
        return;
      }
    }
    const preview = store.getSnapshotContent(id, Number(snapshotId));
    if (!preview) {
      res.status(404).json({ error: 'Snapshot not found' });
      return;
    }
    res.json(preview);
  });

  app.post('/api/docs/:id/versions/:snapshotId/restore', (req, res) => {
    const { id, snapshotId } = req.params;
    if (!requireRole(req, res, id, 'editor')) return;
    const identity = resolveIdentity(req, users);
    const result = store.restoreSnapshot(id, Number(snapshotId), identity.name || 'Anonymous');
    if (!result.ok) {
      res.status(404).json({ error: 'Snapshot not found' });
      return;
    }
    res.json({ ok: true });
  });

  // Comments
  app.get('/api/docs/:id/comments', (req, res) => {
    const { id } = req.params;
    if (!isValidDocId(id)) {
      res.status(400).json({ error: 'Invalid document id' });
      return;
    }
    const meta = store.getDocMeta(id);
    if (meta && isRegisteredEmail(meta.ownerEmail, users)) {
      const identity = resolveIdentity(req, users);
      if (!canViewDocInList(store, users, id, identity)) {
        res.status(403).json({ error: 'Insufficient permissions for this document' });
        return;
      }
    }
    res.json({ threads: store.listComments(id) });
  });

  app.post('/api/docs/:id/comments', (req, res) => {
    const { id } = req.params;
    if (!requireRole(req, res, id, 'commenter')) return;
    const { anchorText, anchorRef, authorName, authorEmail, authorColor, body } = req.body ?? {};
    if (typeof body !== 'string' || !body.trim()) {
      res.status(400).json({ error: 'Comment body is required' });
      return;
    }
    const identity = resolveIdentity(req, users);
    const actor = actorForComment(identity, authorName, authorEmail, authorColor);
    const thread = store.createCommentThread({
      docId: id,
      anchorText: typeof anchorText === 'string' ? anchorText : '',
      anchorRef: typeof anchorRef === 'string' ? anchorRef : undefined,
      authorName: actor.authorName,
      authorEmail: actor.authorEmail,
      authorColor: actor.authorColor,
      body: body.slice(0, 2000),
    });
    if (!thread) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.status(201).json({ thread });
  });

  app.post('/api/docs/:id/comments/:threadId/replies', (req, res) => {
    const { id, threadId } = req.params;
    if (!requireRole(req, res, id, 'commenter')) return;
    const { authorName, authorEmail, authorColor, body } = req.body ?? {};
    if (typeof body !== 'string' || !body.trim()) {
      res.status(400).json({ error: 'Reply body is required' });
      return;
    }
    const identity = resolveIdentity(req, users);
    const actor = actorForComment(identity, authorName, authorEmail, authorColor);
    const thread = store.addCommentReply(id, threadId, {
      authorName: actor.authorName,
      authorEmail: actor.authorEmail,
      authorColor: actor.authorColor,
      body: body.slice(0, 2000),
    });
    if (!thread) {
      res.status(404).json({ error: 'Thread not found' });
      return;
    }
    res.status(201).json({ thread });
  });

  app.patch('/api/docs/:id/comments/:threadId', (req, res) => {
    const { id, threadId } = req.params;
    if (!requireRole(req, res, id, 'commenter')) return;
    const { status } = req.body ?? {};
    if (status !== 'open' && status !== 'resolved') {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }
    const thread = store.updateCommentStatus(id, threadId, status);
    if (!thread) {
      res.status(404).json({ error: 'Thread not found' });
      return;
    }
    res.json({ thread });
  });
}
