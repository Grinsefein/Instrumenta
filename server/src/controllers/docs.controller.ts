import type { Express, Request, Response } from 'express';
import type { DocKind, DocRole, EffectiveDocRole, LinkAccessKind } from '../../../src/lib/types.ts';
import { isRoleAtLeast, isValidDocId } from '../../../src/lib/security/sanitize.ts';
import type { UserRepository } from '../shared/index.ts';
import type { WorkspaceStore } from '../store.ts';
import {
  canViewDocInList,
  isDownloadCopyPrintBlocked,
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

function sanitizeExportFilename(title: string, ext: string): string {
  const safe = title.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'document';
  return `${safe}.${ext}`;
}

export function registerDocsRoutes(app: Express, deps: DocsControllerDeps): void {
  const { store, users, closeRoom } = deps;

  function resolveDocAccess(
    req: Request,
    res: Response,
    docId: string,
  ): { identity: Identity; role: EffectiveDocRole } | null {
    if (!isValidDocId(docId)) {
      res.status(400).json({ error: 'Invalid document id' });
      return null;
    }
    const meta = store.getDocMeta(docId);
    if (!meta) {
      res.status(404).json({ error: 'Document not found' });
      return null;
    }
    const identity = resolveIdentity(req, users);
    const role = resolveDocRole(store, users, docId, identity);
    return { identity, role };
  }

  function requireRole(
    req: Request,
    res: Response,
    docId: string,
    minimum: DocRole,
  ): { identity: Identity; role: EffectiveDocRole } | null {
    const access = resolveDocAccess(req, res, docId);
    if (!access) return null;
    if (!isRoleAtLeast(access.role, minimum)) {
      res.status(403).json({ error: 'Insufficient permissions for this document' });
      return null;
    }
    return access;
  }

  app.get('/api/docs', (req, res) => {
    const kind = typeof req.query.kind === 'string' ? req.query.kind : undefined;
    const rawSearch = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const includeTrashed = req.query.trashed === '1';
    const folderIdParam = typeof req.query.folderId === 'string' ? req.query.folderId.trim() : undefined;
    const limitParam = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    const offsetParam = req.query.offset !== undefined ? Number(req.query.offset) : 0;

    const identity = resolveIdentity(req, users);
    let docs = store.listDocs().filter((d) => canViewDocInList(store, users, d.id, identity));
    if (!includeTrashed) docs = docs.filter((d) => !d.trashed);
    if (kind && ['doc', 'sheet', 'slide', 'form'].includes(kind)) {
      docs = docs.filter((d) => d.kind === kind);
    }
    if (folderIdParam !== undefined && folderIdParam !== '*') {
      const targetFolder = folderIdParam === '' || folderIdParam === 'root' ? null : folderIdParam;
      docs = docs.filter((d) => (d.folderId ?? null) === targetFolder);
    }

    // Parse Google Drive-style search operators: owner:, type:, is:starred
    if (rawSearch) {
      const tokens = rawSearch.split(/\s+/).filter(Boolean);
      const ownerFilters: string[] = [];
      const typeFilters: string[] = [];
      let requireStarred = false;
      const freeTerms: string[] = [];

      for (const tok of tokens) {
        const lower = tok.toLowerCase();
        if (lower.startsWith('owner:')) {
          const val = lower.slice(6).trim();
          if (val) ownerFilters.push(val);
        } else if (lower.startsWith('type:')) {
          const val = lower.slice(5).trim();
          if (val) typeFilters.push(val);
        } else if (lower === 'is:starred') {
          requireStarred = true;
        } else {
          freeTerms.push(lower);
        }
      }

      docs = docs.filter((d) => {
        if (requireStarred && !d.starred) return false;
        if (typeFilters.length > 0 && !typeFilters.some((t) => d.kind === t || `${d.kind}s` === t)) {
          return false;
        }
        if (ownerFilters.length > 0) {
          const ownerBlob = `${d.ownerName} ${d.ownerEmail}`.toLowerCase();
          const myEmail = identity.email.toLowerCase();
          const matchesOwner = ownerFilters.some((o) =>
            o === 'me' ? d.ownerEmail.toLowerCase() === myEmail : ownerBlob.includes(o),
          );
          if (!matchesOwner) return false;
        }
        if (freeTerms.length > 0) {
          const haystack = store.getSearchableText(d.id);
          if (!freeTerms.every((term) => haystack.includes(term))) return false;
        }
        return true;
      });
    }

    const total = docs.length;
    const safeOffset = Number.isFinite(offsetParam) && offsetParam > 0 ? Math.floor(offsetParam) : 0;
    const safeLimit =
      limitParam !== undefined && Number.isFinite(limitParam) && limitParam > 0
        ? Math.min(Math.floor(limitParam), 200)
        : undefined;
    const paged =
      safeLimit !== undefined ? docs.slice(safeOffset, safeOffset + safeLimit) : docs.slice(safeOffset);

    res.json({
      docs: paged,
      total,
      offset: safeOffset,
      hasMore: safeOffset + paged.length < total,
    });
  });

  // --- Native Folders CRUD ---
  app.get('/api/folders', (req, res) => {
    const identity = resolveIdentity(req, users);
    const folders = store.listFolders().filter((f) => {
      if (isRegisteredEmail(f.ownerEmail, users)) {
        return identity.kind === 'authenticated' && f.ownerEmail.toLowerCase() === identity.email.toLowerCase();
      }
      if (!identity.email) return false;
      return f.ownerEmail.toLowerCase() === identity.email.toLowerCase();
    });
    res.json({ folders });
  });

  app.post('/api/folders', (req, res) => {
    const { name, parentId, color } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Folder name is required' });
      return;
    }
    const identity = resolveIdentity(req, users);
    const folder = store.createFolder({
      name: name.trim().slice(0, 100),
      parentId: typeof parentId === 'string' && parentId.trim() ? parentId.trim() : null,
      ownerEmail: identity.email || 'anonymous@workdesk.local',
      ownerName: identity.name || 'Anonymous',
      color: typeof color === 'string' ? color.slice(0, 24) : undefined,
    });
    res.status(201).json({ folder });
  });

  app.patch('/api/folders/:folderId', (req, res) => {
    const { folderId } = req.params;
    const existing = store.getFolder(folderId);
    if (!existing) {
      res.status(404).json({ error: 'Folder not found' });
      return;
    }
    const identity = resolveIdentity(req, users);
    if (isRegisteredEmail(existing.ownerEmail, users)) {
      if (identity.kind !== 'authenticated' || identity.email.toLowerCase() !== existing.ownerEmail.toLowerCase()) {
        res.status(403).json({ error: 'Only the folder owner can modify this folder' });
        return;
      }
    } else if (!identity.email || identity.email.toLowerCase() !== existing.ownerEmail.toLowerCase()) {
      res.status(403).json({ error: 'Only the folder owner can modify this folder' });
      return;
    }
    const { name, parentId, color } = req.body ?? {};
    const result = store.updateFolder(folderId, {
      name: typeof name === 'string' ? name : undefined,
      parentId: parentId === null || typeof parentId === 'string' ? parentId : undefined,
      color: typeof color === 'string' ? color.slice(0, 24) : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ folder: result.folder });
  });

  app.delete('/api/folders/:folderId', (req, res) => {
    const { folderId } = req.params;
    const existing = store.getFolder(folderId);
    if (!existing) {
      res.status(404).json({ error: 'Folder not found' });
      return;
    }
    const identity = resolveIdentity(req, users);
    if (isRegisteredEmail(existing.ownerEmail, users)) {
      if (identity.kind !== 'authenticated' || identity.email.toLowerCase() !== existing.ownerEmail.toLowerCase()) {
        res.status(403).json({ error: 'Only the folder owner can delete this folder' });
        return;
      }
    } else if (!identity.email || identity.email.toLowerCase() !== existing.ownerEmail.toLowerCase()) {
      res.status(403).json({ error: 'Only the folder owner can delete this folder' });
      return;
    }
    store.deleteFolder(folderId);
    res.json({ ok: true });
  });

  app.post('/api/docs', (req, res) => {
    const { kind, title, templateId, folderId } = req.body ?? {};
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
      folderId: typeof folderId === 'string' && folderId.trim() ? folderId.trim() : null,
    });
    res.status(201).json({ doc: meta });
  });

  app.get('/api/docs/:id', (req, res) => {
    const { id } = req.params;
    const access = requireRole(req, res, id, 'viewer');
    if (!access) return;
    const doc = store.getDocMeta(id)!;
    const sanitizedDoc = !isRoleAtLeast(access.role, 'editor')
      ? { ...doc, sharedWith: [] }
      : doc;
    res.json({ doc: sanitizedDoc, role: access.role });
  });

  app.patch('/api/docs/:id', (req, res) => {
    const { id } = req.params;
    const access = requireRole(req, res, id, 'editor');
    if (!access) return;
    const { title, starred, trashed, folderId } = req.body ?? {};
    const prev = store.getDocMeta(id);
    const updated = store.updateDocMeta(id, {
      title: typeof title === 'string' ? title.slice(0, 140) : undefined,
      starred: typeof starred === 'boolean' ? starred : undefined,
      trashed: typeof trashed === 'boolean' ? trashed : undefined,
      folderId: folderId === null ? null : typeof folderId === 'string' ? folderId.trim() || null : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    const { identity } = access;
    if (typeof title === 'string' && prev && updated.title !== prev.title) {
      store.recordActivity(id, 'renamed', identity.name, identity.email, `Renamed to "${updated.title}"`);
    }
    if (folderId !== undefined && prev && (updated.folderId ?? null) !== (prev.folderId ?? null)) {
      const targetName = updated.folderId ? store.getFolder(updated.folderId)?.name ?? 'folder' : 'Workspace root';
      store.recordActivity(id, 'moved', identity.name, identity.email, `Moved to ${targetName}`);
    }
    if (typeof trashed === 'boolean' && prev && updated.trashed !== prev.trashed) {
      store.recordActivity(id, trashed ? 'trashed' : 'restored', identity.name, identity.email, trashed ? 'Moved to Trash' : 'Restored from Trash');
    }
    res.json({ doc: updated });
  });

  app.delete('/api/docs/:id', (req, res) => {
    const { id } = req.params;
    if (!requireRole(req, res, id, 'owner')) return;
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
    const access = requireRole(req, res, id, 'viewer');
    if (!access) return;
    const meta = store.getDocMeta(id)!;
    if (isDownloadCopyPrintBlocked(meta, access.role)) {
      res.status(403).json({
        error: 'Copying is disabled for viewers and commenters on this document.',
      });
      return;
    }
    const { identity } = access;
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

  app.get('/api/docs/:id/export', (req, res) => {
    const { id } = req.params;
    const access = requireRole(req, res, id, 'viewer');
    if (!access) return;
    const meta = store.getDocMeta(id)!;
    if (isDownloadCopyPrintBlocked(meta, access.role)) {
      res.status(403).json({
        error: 'Download, print, and copy are disabled for viewers and commenters on this document.',
      });
      return;
    }
    const format = typeof req.query.format === 'string' ? req.query.format.toLowerCase() : 'json';
    const textPreview = store.getSearchableText(id);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    if (format === 'txt') {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${sanitizeExportFilename(meta.title, 'txt')}"`);
      res.send(textPreview);
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeExportFilename(meta.title, 'json')}"`);
    res.send(
      JSON.stringify({
        id: meta.id,
        kind: meta.kind,
        title: meta.title,
        updatedAt: meta.updatedAt,
        content: textPreview,
      }),
    );
  });

  app.put('/api/docs/:id/permissions', (req, res) => {
    const { id } = req.params;
    const access = requireRole(req, res, id, 'editor');
    if (!access) return;
    const {
      sharedWith,
      linkAccess,
      linkRole,
      linkExpiresAt,
      disableDownloadCopyPrint,
      securityRestrictions,
    } = req.body ?? {};

    const touchesAcl =
      sharedWith !== undefined ||
      linkAccess !== undefined ||
      linkRole !== undefined ||
      linkExpiresAt !== undefined;
    if (touchesAcl && !isRoleAtLeast(access.role, 'owner')) {
      res.status(403).json({ error: 'Only the owner can change collaborators or link access' });
      return;
    }

    const patch: Parameters<WorkspaceStore['updateDocMeta']>[1] = {};
    if (sharedWith !== undefined) {
      if (!Array.isArray(sharedWith)) {
        res.status(400).json({ error: 'sharedWith must be an array' });
        return;
      }
      patch.sharedWith = sharedWith
        .filter((p) => p && typeof p.email === 'string' && ['editor', 'commenter', 'viewer'].includes(p.role))
        .map((p) => ({
          email: p.email.trim().slice(0, 120),
          name: typeof p.name === 'string' ? p.name.trim().slice(0, 80) : p.email.split('@')[0],
          role: p.role as DocRole,
          addedAt: typeof p.addedAt === 'number' ? p.addedAt : Date.now(),
        }));
    }
    if (linkAccess === 'restricted' || linkAccess === 'anyone') {
      patch.linkAccess = linkAccess as LinkAccessKind;
    }
    if (linkRole === 'editor' || linkRole === 'commenter' || linkRole === 'viewer') {
      patch.linkRole = linkRole;
    }
    if (linkExpiresAt === null) {
      patch.linkExpiresAt = null;
    } else if (typeof linkExpiresAt === 'number' && Number.isFinite(linkExpiresAt)) {
      patch.linkExpiresAt = linkExpiresAt > 0 ? linkExpiresAt : null;
    }

    const incomingRestriction =
      securityRestrictions &&
      typeof securityRestrictions === 'object' &&
      typeof (securityRestrictions as { disableViewerDownloadPrintCopy?: unknown }).disableViewerDownloadPrintCopy === 'boolean'
        ? (securityRestrictions as { disableViewerDownloadPrintCopy: boolean }).disableViewerDownloadPrintCopy
        : typeof disableDownloadCopyPrint === 'boolean'
          ? disableDownloadCopyPrint
          : undefined;
    if (incomingRestriction !== undefined) {
      patch.disableDownloadCopyPrint = incomingRestriction;
      patch.securityRestrictions = { disableViewerDownloadPrintCopy: incomingRestriction };
    }

    const updated = store.updateDocMeta(id, patch);
    if (!updated) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    const { identity } = access;
    store.recordActivity(
      id,
      patch.linkAccess !== undefined || patch.linkRole !== undefined ? 'link_updated' : 'shared',
      identity.name,
      identity.email,
      patch.linkAccess !== undefined
        ? `Link access set to ${updated.linkAccess} (${updated.linkRole ?? 'viewer'})`
        : patch.sharedWith !== undefined
          ? `Updated collaborator access (${updated.sharedWith.length} people)`
          : `Updated security restrictions (disable viewer download/print/copy: ${Boolean(updated.securityRestrictions?.disableViewerDownloadPrintCopy)})`,
    );
    closeRoom(id);
    res.json({ doc: updated });
  });

  app.get('/api/docs/:id/activity', (req, res) => {
    const { id } = req.params;
    if (!requireRole(req, res, id, 'viewer')) return;
    res.json({ activity: store.listActivity(id) });
  });

  // Versions / Snapshots
  app.get('/api/docs/:id/versions', (req, res) => {
    const { id } = req.params;
    if (!requireRole(req, res, id, 'viewer')) return;
    res.json({ versions: store.listSnapshots(id) });
  });

  app.post('/api/docs/:id/versions', (req, res) => {
    const { id } = req.params;
    const access = requireRole(req, res, id, 'editor');
    if (!access) return;
    const { name } = req.body ?? {};
    const snap = store.saveSnapshot(
      id,
      typeof name === 'string' && name.trim() ? name.trim().slice(0, 100) : null,
      access.identity.name || 'Anonymous',
    );
    if (!snap) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.status(201).json({ version: snap });
  });

  app.get('/api/docs/:id/versions/:snapshotId/preview', (req, res) => {
    const { id, snapshotId } = req.params;
    if (!requireRole(req, res, id, 'viewer')) return;
    const preview = store.getSnapshotContent(id, Number(snapshotId));
    if (!preview) {
      res.status(404).json({ error: 'Snapshot not found' });
      return;
    }
    res.json(preview);
  });

  app.post('/api/docs/:id/versions/:snapshotId/restore', (req, res) => {
    const { id, snapshotId } = req.params;
    const access = requireRole(req, res, id, 'editor');
    if (!access) return;
    const result = store.restoreSnapshot(id, Number(snapshotId), access.identity.name || 'Anonymous');
    if (!result.ok) {
      res.status(404).json({ error: 'Snapshot not found' });
      return;
    }
    res.json({ ok: true });
  });

  // Comments
  app.get('/api/docs/:id/comments', (req, res) => {
    const { id } = req.params;
    if (!requireRole(req, res, id, 'viewer')) return;
    res.json({ threads: store.listComments(id) });
  });

  app.post('/api/docs/:id/comments', (req, res) => {
    const { id } = req.params;
    const access = requireRole(req, res, id, 'commenter');
    if (!access) return;
    const { anchorText, anchorRef, authorName, authorEmail, authorColor, body } = req.body ?? {};
    if (typeof body !== 'string' || !body.trim()) {
      res.status(400).json({ error: 'Comment body is required' });
      return;
    }
    const actor = actorForComment(access.identity, authorName, authorEmail, authorColor);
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
    const access = requireRole(req, res, id, 'commenter');
    if (!access) return;
    const { authorName, authorEmail, authorColor, body } = req.body ?? {};
    if (typeof body !== 'string' || !body.trim()) {
      res.status(400).json({ error: 'Reply body is required' });
      return;
    }
    const actor = actorForComment(access.identity, authorName, authorEmail, authorColor);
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
