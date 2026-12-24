import type { Express, Request, Response } from 'express';
import type { DocKind, DocMeta, DocRole, EffectiveDocRole, FolderMeta, LinkAccessKind } from '../../../src/lib/types.ts';
import { isRoleAtLeast, isValidDocId } from '../../../src/lib/security/sanitize.ts';
import type { UserRepository } from '../shared/index.ts';
import type { WorkspaceStore } from '../store.ts';
import {
  canViewDocInList,
  isDownloadCopyPrintBlocked,
  isRegisteredEmail,
  resolveDocRole,
  resolveIdentity,
  syntheticUserEmail,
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

  function parseSearchQuery(rawSearch: string) {
    const tokens = rawSearch.split(/\s+/).filter(Boolean);
    const ownerFilters: string[] = [];
    const typeFilters: string[] = [];
    let requireStarred = false;
    let requireTrash = false;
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
      } else if (lower === 'in:trash' || lower === 'is:trashed') {
        requireTrash = true;
      } else {
        freeTerms.push(lower);
      }
    }
    return { ownerFilters, typeFilters, requireStarred, requireTrash, freeTerms };
  }

  function normalizeTypeMatch(kind: DocKind | 'folder', filterToken: string): boolean {
    const t = filterToken.toLowerCase();
    if (kind === 'folder') return t === 'folder' || t === 'folders';
    return kind === t || `${kind}s` === t;
  }

  function canAccessFolder(folder: FolderMeta, identity: Identity): boolean {
    if (isRegisteredEmail(folder.ownerEmail, users)) {
      return identity.kind === 'authenticated' && folder.ownerEmail.toLowerCase() === identity.email.toLowerCase();
    }
    if (!identity.email) return false;
    return folder.ownerEmail.toLowerCase() === identity.email.toLowerCase();
  }

  app.get('/api/docs', (req, res) => {
    const kind = typeof req.query.kind === 'string' ? req.query.kind : undefined;
    const rawSearch = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const includeTrashed = req.query.trashed === '1';
    const folderIdParam = typeof req.query.folderId === 'string' ? req.query.folderId.trim() : undefined;
    const limitParam = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    const offsetParam = req.query.offset !== undefined ? Number(req.query.offset) : 0;

    const identity = resolveIdentity(req, users);
    const parsed = rawSearch ? parseSearchQuery(rawSearch) : null;
    const showTrash = includeTrashed || Boolean(parsed?.requireTrash);

    let docs = store.listDocs(identity.email).filter((d) => canViewDocInList(store, users, d.id, identity));
    if (!showTrash) docs = docs.filter((d) => !d.trashed);
    else if (parsed?.requireTrash && !includeTrashed) docs = docs.filter((d) => d.trashed);

    if (kind && ['doc', 'sheet', 'slide', 'form'].includes(kind)) {
      docs = docs.filter((d) => d.kind === kind);
    }
    if (folderIdParam !== undefined && folderIdParam !== '*') {
      const targetFolder = folderIdParam === '' || folderIdParam === 'root' ? null : folderIdParam;
      docs = docs.filter((d) => (d.folderId ?? null) === targetFolder);
    }

    if (parsed) {
      docs = docs.filter((d) => {
        if (parsed.requireStarred && !d.starred) return false;
        if (parsed.typeFilters.length > 0 && !parsed.typeFilters.some((t) => normalizeTypeMatch(d.kind, t))) {
          return false;
        }
        if (parsed.ownerFilters.length > 0) {
          const ownerBlob = `${d.ownerName} ${d.ownerEmail}`.toLowerCase();
          const myEmail = identity.email.toLowerCase();
          const matchesOwner = parsed.ownerFilters.some((o) =>
            o === 'me' ? d.ownerEmail.toLowerCase() === myEmail : ownerBlob.includes(o),
          );
          if (!matchesOwner) return false;
        }
        if (parsed.freeTerms.length > 0) {
          const haystack = store.getSearchableText(d.id);
          if (!parsed.freeTerms.every((term) => haystack.includes(term))) return false;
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

  // --- Combined Virtual File System listing with cursor pagination & search ---
  app.get('/api/workspace/items', (req, res) => {
    const filter = typeof req.query.filter === 'string' ? req.query.filter.trim().toLowerCase() : 'all';
    const owner = typeof req.query.owner === 'string' ? req.query.owner.trim().toLowerCase() : 'anyone';
    const sort = typeof req.query.sort === 'string' ? req.query.sort.trim().toLowerCase() : 'modified';
    const folderIdParam = typeof req.query.folderId === 'string' ? req.query.folderId.trim() : 'root';
    const rawSearch = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const limitRaw = req.query.limit !== undefined ? Number(req.query.limit) : 40;
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 200) : 40;
    const cursorRaw = typeof req.query.cursor === 'string' ? req.query.cursor.trim() : '';

    let startIndex = 0;
    if (cursorRaw) {
      try {
        const decoded = Number(Buffer.from(cursorRaw, 'base64url').toString('utf8'));
        if (Number.isInteger(decoded) && decoded >= 0) startIndex = decoded;
      } catch {
        startIndex = 0;
      }
    }

    const identity = resolveIdentity(req, users);
    const myEmail = identity.email.toLowerCase();
    const parsed = parseSearchQuery(rawSearch);
    const isTrashView = filter === 'trash' || parsed.requireTrash;
    const isStarredView = filter === 'starred' || parsed.requireStarred;
    const isSharedView = filter === 'shared';
    const isKindTab = ['doc', 'sheet', 'slide', 'form'].includes(filter);
    const isWildcardFolder = folderIdParam === '*' || Boolean(rawSearch) || isTrashView || isStarredView || isSharedView || isKindTab;
    const targetFolderId =
      folderIdParam === '' || folderIdParam === 'root' || folderIdParam === '*' ? null : folderIdParam;

    // Folders
    let folders: FolderMeta[] = [];
    if (!isKindTab && !isStarredView && !isSharedView) {
      folders = store.listFolders().filter((f) => {
        if (!canAccessFolder(f, identity)) return false;
        const fTrashed = f.trashedAt != null;
        if (isTrashView) {
          if (!fTrashed) return false;
        } else {
          if (fTrashed) return false;
        }
        if (!isWildcardFolder && (f.parentId ?? null) !== targetFolderId) return false;
        if (owner === 'me' && f.ownerEmail.toLowerCase() !== myEmail) return false;
        if (owner === 'not_me' && f.ownerEmail.toLowerCase() === myEmail) return false;
        if (parsed.typeFilters.length > 0 && !parsed.typeFilters.some((t) => normalizeTypeMatch('folder', t))) {
          return false;
        }
        if (parsed.ownerFilters.length > 0) {
          const blob = `${f.ownerName} ${f.ownerEmail}`.toLowerCase();
          if (!parsed.ownerFilters.some((o) => (o === 'me' ? f.ownerEmail.toLowerCase() === myEmail : blob.includes(o)))) {
            return false;
          }
        }
        if (parsed.freeTerms.length > 0) {
          const hay = f.name.toLowerCase();
          if (!parsed.freeTerms.every((term) => hay.includes(term))) return false;
        }
        return true;
      });
    }

    // Documents
    let docs: DocMeta[] = store
      .listDocs(identity.email)
      .filter((d) => canViewDocInList(store, users, d.id, identity))
      .filter((d) => {
        if (isTrashView) {
          if (!d.trashed) return false;
        } else {
          if (d.trashed) return false;
        }
        if (isStarredView && !d.starred) return false;
        if (isSharedView) {
          const isOwner = myEmail && d.ownerEmail.toLowerCase() === myEmail;
          if (isOwner && d.sharedWith.length === 0) return false;
        }
        if (isKindTab && d.kind !== filter) return false;
        if (!isWildcardFolder && (d.folderId ?? null) !== targetFolderId) return false;
        if (owner === 'me' && (!myEmail || d.ownerEmail.toLowerCase() !== myEmail)) return false;
        if (owner === 'not_me' && myEmail && d.ownerEmail.toLowerCase() === myEmail) return false;
        if (parsed.typeFilters.length > 0 && !parsed.typeFilters.some((t) => normalizeTypeMatch(d.kind, t))) {
          return false;
        }
        if (parsed.ownerFilters.length > 0) {
          const blob = `${d.ownerName} ${d.ownerEmail}`.toLowerCase();
          if (!parsed.ownerFilters.some((o) => (o === 'me' ? d.ownerEmail.toLowerCase() === myEmail : blob.includes(o)))) {
            return false;
          }
        }
        if (parsed.freeTerms.length > 0) {
          const hay = store.getSearchableText(d.id);
          if (!parsed.freeTerms.every((term) => hay.includes(term))) return false;
        }
        return true;
      });

    const compareBySort = <T extends { updatedAt: number; createdAt: number }>(
      a: T,
      b: T,
      nameA: string,
      nameB: string,
    ) => {
      if (sort === 'title') return nameA.localeCompare(nameB);
      if (sort === 'created') return b.createdAt - a.createdAt;
      return b.updatedAt - a.updatedAt;
    };

    folders.sort((a, b) => compareBySort(a, b, a.name, b.name));
    docs.sort((a, b) => compareBySort(a, b, a.title, b.title));

    type Combined =
      | { kind: 'folder'; item: FolderMeta }
      | { kind: 'doc'; item: DocMeta };
    const combined: Combined[] = [
      ...folders.map((item) => ({ kind: 'folder' as const, item })),
      ...docs.map((item) => ({ kind: 'doc' as const, item })),
    ];
    const total = combined.length;
    const slice = combined.slice(startIndex, startIndex + limit);
    const nextIdx = startIndex + slice.length;
    const hasMore = nextIdx < total;
    const nextCursor = hasMore ? Buffer.from(String(nextIdx), 'utf8').toString('base64url') : null;

    const pagedFolders: FolderMeta[] = [];
    const pagedDocs: DocMeta[] = [];
    for (const entry of slice) {
      if (entry.kind === 'folder') pagedFolders.push(entry.item);
      else pagedDocs.push(entry.item);
    }

    const breadcrumbs =
      targetFolderId && !isTrashView && !isStarredView && !isSharedView
        ? store.getFolderBreadcrumbs(targetFolderId).filter((f) => canAccessFolder(f, identity))
        : [];

    res.json({
      folders: pagedFolders,
      docs: pagedDocs,
      breadcrumbs,
      total,
      nextCursor,
      hasMore,
    });
  });

  // --- Native Folders CRUD ---
  app.get('/api/folders', (req, res) => {
    const identity = resolveIdentity(req, users);
    const includeTrashed = req.query.trashed === '1';
    const folders = store
      .listFolders()
      .filter((f) => canAccessFolder(f, identity) && (includeTrashed || f.trashedAt == null));
    res.json({ folders });
  });

  app.post('/api/folders', (req, res) => {
    const { name, parentId, color } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Folder name is required' });
      return;
    }
    const identity = resolveIdentity(req, users);
    const cleanParent = typeof parentId === 'string' && parentId.trim() ? parentId.trim() : null;
    if (cleanParent) {
      const parent = store.getFolder(cleanParent);
      if (!parent || !canAccessFolder(parent, identity)) {
        res.status(404).json({ error: 'Parent folder not found' });
        return;
      }
      if (parent.trashedAt != null) {
        res.status(400).json({ error: 'Cannot create a subfolder inside a trashed folder' });
        return;
      }
    }
    const folder = store.createFolder({
      name: name.trim().slice(0, 100),
      parentId: cleanParent,
      ownerEmail: identity.email || 'anonymous@workdesk.local',
      ownerName: identity.name || 'Anonymous',
      color: typeof color === 'string' ? color.slice(0, 24) : undefined,
    });
    res.status(201).json({ folder });
  });

  app.post('/api/folders/:folderId/move', (req, res) => {
    const { folderId } = req.params;
    const existing = store.getFolder(folderId);
    if (!existing) {
      res.status(404).json({ error: 'Folder not found' });
      return;
    }
    const identity = resolveIdentity(req, users);
    if (!canAccessFolder(existing, identity)) {
      res.status(403).json({ error: 'Only the folder owner can move this folder' });
      return;
    }
    const { parentId } = req.body ?? {};
    const destId = parentId === null || parentId === '' || parentId === 'root' ? null : typeof parentId === 'string' ? parentId.trim() : null;
    if (destId) {
      const dest = store.getFolder(destId);
      if (!dest || !canAccessFolder(dest, identity)) {
        res.status(404).json({ error: 'Destination folder not found' });
        return;
      }
    }
    const result = store.moveFolder(folderId, destId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ folder: result.folder });
  });

  app.patch('/api/folders/:folderId', (req, res) => {
    const { folderId } = req.params;
    const existing = store.getFolder(folderId);
    if (!existing) {
      res.status(404).json({ error: 'Folder not found' });
      return;
    }
    const identity = resolveIdentity(req, users);
    if (!canAccessFolder(existing, identity)) {
      res.status(403).json({ error: 'Only the folder owner can modify this folder' });
      return;
    }
    const { name, parentId, color, trashed } = req.body ?? {};
    const result = store.updateFolder(folderId, {
      name: typeof name === 'string' ? name : undefined,
      parentId: parentId === null || typeof parentId === 'string' ? parentId : undefined,
      color: typeof color === 'string' ? color.slice(0, 24) : undefined,
      trashed: typeof trashed === 'boolean' ? trashed : undefined,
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
    if (!canAccessFolder(existing, identity)) {
      res.status(403).json({ error: 'Only the folder owner can delete this folder' });
      return;
    }
    const cascade = req.query.cascade === '1' || req.query.cascade === 'true';
    const { deletedDocIds } = store.deleteFolder(folderId, cascade);
    for (const docId of deletedDocIds) closeRoom(docId);
    res.json({ ok: true, deletedDocs: deletedDocIds.length });
  });

  app.post('/api/docs', (req, res) => {
    const { kind, title, templateId, folderId } = req.body ?? {};
    if (!['doc', 'sheet', 'slide', 'form'].includes(kind)) {
      res.status(400).json({ error: 'Invalid document kind' });
      return;
    }
    const identity = resolveIdentity(req, users);
    const safeTitle = typeof title === 'string' && title.trim() ? title.trim().slice(0, 140) : `Untitled ${kind}`;
    const { html } = req.body ?? {};
    const meta = store.createDoc({
      kind: kind as DocKind,
      title: safeTitle,
      ownerName: identity.name || 'Anonymous',
      ownerEmail: identity.email || 'anonymous@workdesk.local',
      templateId: typeof templateId === 'string' ? templateId : undefined,
      folderId: typeof folderId === 'string' && folderId.trim() ? folderId.trim() : null,
      html: kind === 'doc' && typeof html === 'string' ? html.slice(0, 2_000_000) : undefined,
    });
    res.status(201).json({ doc: store.projectDocForUser(meta, identity.email) });
  });

  app.get('/api/docs/:id', (req, res) => {
    const { id } = req.params;
    const access = requireRole(req, res, id, 'viewer');
    if (!access) return;
    const rawDoc = store.getDocMeta(id)!;
    const doc = store.projectDocForUser(rawDoc, access.identity.email);
    const sanitizedDoc = !isRoleAtLeast(access.role, 'editor')
      ? { ...doc, sharedWith: [] }
      : doc;
    res.json({ doc: sanitizedDoc, role: access.role });
  });

  app.post('/api/docs/:id/move', (req, res) => {
    const { id } = req.params;
    const access = requireRole(req, res, id, 'editor');
    if (!access) return;
    const prev = store.getDocMeta(id)!;
    if (prev.trashed) {
      res.status(409).json({ error: 'Cannot move a trashed document. Restore it first.' });
      return;
    }
    const { folderId } = req.body ?? {};
    const targetId =
      folderId === null || folderId === '' || folderId === 'root'
        ? null
        : typeof folderId === 'string'
          ? folderId.trim()
          : null;
    if (targetId) {
      const dest = store.getFolder(targetId);
      if (!dest || !canAccessFolder(dest, access.identity)) {
        res.status(404).json({ error: 'Destination folder not found' });
        return;
      }
    }
    const result = store.moveDoc(id, targetId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    const targetName = result.doc.folderId ? store.getFolder(result.doc.folderId)?.name ?? 'folder' : 'Workspace root';
    store.recordActivity(id, 'moved', access.identity.name, access.identity.email, `Moved to ${targetName}`, {
      actorId: access.identity.user?.id,
      details: { folderId: result.doc.folderId ?? null, folderName: targetName },
    });
    res.json({ doc: store.projectDocForUser(result.doc, access.identity.email) });
  });

  app.patch('/api/docs/:id', (req, res) => {
    const { id } = req.params;
    const access = requireRole(req, res, id, 'editor');
    if (!access) return;
    const { title, starred, trashed, folderId } = req.body ?? {};
    const prev = store.getDocMeta(id)!;
    const isRestoring = trashed === false;
    if (prev.trashed && !isRestoring && (typeof title === 'string' || folderId !== undefined)) {
      res.status(409).json({ error: 'This document is in Trash. Restore it before editing.' });
      return;
    }

    let updated: DocMeta | null = prev;
    if (typeof starred === 'boolean') {
      updated = store.setDocStarred(id, access.identity.email, starred);
    }
    if (typeof title === 'string' || typeof trashed === 'boolean' || folderId !== undefined) {
      updated = store.updateDocMeta(id, {
        title: typeof title === 'string' ? title.slice(0, 140) : undefined,
        trashed: typeof trashed === 'boolean' ? trashed : undefined,
        folderId: folderId === null ? null : typeof folderId === 'string' ? folderId.trim() || null : undefined,
      });
    }
    if (!updated) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    const { identity } = access;
    if (typeof title === 'string' && updated.title !== prev.title) {
      store.recordActivity(id, 'renamed', identity.name, identity.email, `Renamed to "${updated.title}"`, {
        actorId: identity.user?.id,
        details: { from: prev.title, to: updated.title },
      });
    }
    if (folderId !== undefined && (updated.folderId ?? null) !== (prev.folderId ?? null)) {
      const targetName = updated.folderId ? store.getFolder(updated.folderId)?.name ?? 'folder' : 'Workspace root';
      store.recordActivity(id, 'moved', identity.name, identity.email, `Moved to ${targetName}`, {
        actorId: identity.user?.id,
        details: { folderId: updated.folderId ?? null, folderName: targetName },
      });
    }
    if (typeof trashed === 'boolean' && updated.trashed !== prev.trashed) {
      store.recordActivity(id, trashed ? 'trashed' : 'restored', identity.name, identity.email, trashed ? 'Moved to Trash' : 'Restored from Trash', {
        actorId: identity.user?.id,
      });
    }
    res.json({ doc: store.projectDocForUser(updated, identity.email) });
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
    const rawTitle = typeof req.body?.title === 'string' ? req.body.title.slice(0, 200) : undefined;
    const copyComments = req.body?.copyComments === true;
    const copy = store.duplicateDoc(
      id,
      identity.name || 'Anonymous',
      identity.email || 'anonymous@workdesk.local',
      { title: rawTitle, copyComments },
    );
    if (!copy) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.status(201).json({ doc: store.projectDocForUser(copy, identity.email) });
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
    const textContent = meta.kind === 'doc' ? store.extractDocPlainText(id) : store.getSearchableText(id);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    if (format === 'txt') {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${sanitizeExportFilename(meta.title, 'txt')}"`);
      res.send(textContent);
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
        content: textContent,
      }),
    );
  });

  app.get('/api/docs/:id/permissions', (req, res) => {
    const { id } = req.params;
    const access = requireRole(req, res, id, 'viewer');
    if (!access) return;
    const raw = store.getDocMeta(id)!;
    const doc = store.projectDocForUser(raw, access.identity.email);
    const canSeePeople = isRoleAtLeast(access.role, 'editor');
    const pendingInvites = isRoleAtLeast(access.role, 'owner') ? store.listPendingInvites(id) : [];
    res.json({
      doc: canSeePeople ? doc : { ...doc, sharedWith: [] },
      sharedWith: canSeePeople ? doc.sharedWith : [],
      pendingInvites,
      linkAccess: store.buildLinkAccessConfig(raw),
      role: access.role,
    });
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
    } else if (linkAccess && typeof linkAccess === 'object') {
      const cfg = linkAccess as { scope?: unknown; role?: unknown; expiresAt?: unknown };
      if (cfg.scope === 'restricted' || cfg.scope === 'anyone_with_link') {
        patch.linkAccess = cfg.scope === 'anyone_with_link' ? 'anyone' : 'restricted';
      }
      if (cfg.role === 'editor' || cfg.role === 'commenter' || cfg.role === 'viewer') {
        patch.linkRole = cfg.role;
      }
      if (cfg.expiresAt === null) {
        patch.linkExpiresAt = null;
      } else if (typeof cfg.expiresAt === 'number' && Number.isFinite(cfg.expiresAt)) {
        patch.linkExpiresAt = cfg.expiresAt > 0 ? cfg.expiresAt : null;
      }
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
      patch.linkAccess !== undefined || patch.linkRole !== undefined
        ? 'link_updated'
        : patch.sharedWith !== undefined
          ? 'shared'
          : 'security_updated',
      identity.name,
      identity.email,
      patch.linkAccess !== undefined || patch.linkRole !== undefined
        ? `Link access set to ${updated.linkAccess} (${updated.linkRole ?? 'viewer'})`
        : patch.sharedWith !== undefined
          ? `Updated collaborator access (${updated.sharedWith.length} people)`
          : `Updated security restrictions (disable viewer download/print/copy: ${Boolean(updated.securityRestrictions?.disableViewerDownloadPrintCopy)})`,
      {
        actorId: identity.user?.id,
        details: {
          linkAccess: updated.linkAccessConfig,
          collaboratorCount: updated.sharedWith.length,
          disableViewerDownloadPrintCopy: Boolean(updated.securityRestrictions?.disableViewerDownloadPrintCopy),
        },
      },
    );
    closeRoom(id);
    res.json({
      doc: store.projectDocForUser(updated, identity.email),
      pendingInvites: store.listPendingInvites(id),
    });
  });

  app.post('/api/docs/:id/invites', (req, res) => {
    const { id } = req.params;
    const access = requireRole(req, res, id, 'owner');
    if (!access) return;
    const { email, role } = req.body ?? {};
    const normalized = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      res.status(400).json({ error: 'A valid email address is required' });
      return;
    }
    const safeRole: Exclude<DocRole, 'owner'> =
      role === 'editor' || role === 'commenter' || role === 'viewer' ? role : 'viewer';
    const meta = store.getDocMeta(id)!;
    if (meta.ownerEmail.toLowerCase() === normalized) {
      res.status(400).json({ error: 'That user already owns this file' });
      return;
    }

    const existingUser = users.getRecordByEmail(normalized);
    if (existingUser) {
      const displayName = existingUser.name || existingUser.username || normalized.split('@')[0];
      const userEmail = syntheticUserEmail(existingUser);
      const nextShared = meta.sharedWith.filter((p) => p.email.toLowerCase() !== normalized);
      nextShared.push({
        email: userEmail,
        name: displayName,
        role: safeRole,
        addedAt: Date.now(),
      });
      const updated = store.updateDocMeta(id, { sharedWith: nextShared })!;
      store.recordActivity(
        id,
        'shared',
        access.identity.name,
        access.identity.email,
        `Added ${displayName} (${userEmail}) as ${safeRole}`,
        { actorId: access.identity.user?.id, details: { email: userEmail, role: safeRole } },
      );
      closeRoom(id);
      res.status(200).json({
        status: 'added',
        doc: store.projectDocForUser(updated, access.identity.email),
        pendingInvites: store.listPendingInvites(id),
      });
      return;
    }

    const invite = store.createPendingInvite({
      docId: id,
      email: normalized,
      role: safeRole,
      invitedBy: access.identity.user?.id || access.identity.email,
      invitedByName: access.identity.name,
    });
    store.recordActivity(
      id,
      'invited',
      access.identity.name,
      access.identity.email,
      `Invited ${normalized} as ${safeRole}`,
      { actorId: access.identity.user?.id, details: { email: normalized, role: safeRole, inviteId: invite?.id } },
    );
    res.status(201).json({
      status: 'invited',
      invite,
      pendingInvites: store.listPendingInvites(id),
    });
  });

  app.delete('/api/docs/:id/invites/:inviteId', (req, res) => {
    const { id, inviteId } = req.params;
    const access = requireRole(req, res, id, 'owner');
    if (!access) return;
    const removed = store.revokePendingInvite(id, inviteId);
    if (!removed) {
      res.status(404).json({ error: 'Invite not found' });
      return;
    }
    store.recordActivity(
      id,
      'invite_revoked',
      access.identity.name,
      access.identity.email,
      `Revoked invite for ${removed.email}`,
      { actorId: access.identity.user?.id, details: { email: removed.email } },
    );
    res.json({ ok: true, pendingInvites: store.listPendingInvites(id) });
  });

  app.post('/api/docs/:id/transfer-ownership', (req, res) => {
    const { id } = req.params;
    const access = requireRole(req, res, id, 'owner');
    if (!access) return;
    const { targetEmail, targetName } = req.body ?? {};
    const normalized = typeof targetEmail === 'string' ? targetEmail.trim().toLowerCase() : '';
    if (!normalized || !normalized.includes('@')) {
      res.status(400).json({ error: 'Valid targetEmail is required' });
      return;
    }
    const result = store.transferOwnership(
      id,
      normalized,
      typeof targetName === 'string' ? targetName : '',
      access.identity.name,
      access.identity.email,
      access.identity.user?.id,
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    closeRoom(id);
    const nextRole = resolveDocRole(store, users, id, access.identity);
    res.json({
      doc: store.projectDocForUser(result.doc, access.identity.email),
      role: nextRole,
    });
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
    const { anchorText, anchorRef, anchor, mentions, authorName, authorEmail, authorColor, body } = req.body ?? {};
    if (typeof body !== 'string' || !body.trim()) {
      res.status(400).json({ error: 'Comment body is required' });
      return;
    }
    const validAnchor =
      anchor &&
      typeof anchor === 'object' &&
      (anchor.kind === 'doc' || anchor.kind === 'sheet' || anchor.kind === 'slide')
        ? anchor
        : undefined;
    const validMentions = Array.isArray(mentions)
      ? mentions.filter((m): m is string => typeof m === 'string' && m.includes('@')).slice(0, 20)
      : undefined;
    const actor = actorForComment(access.identity, authorName, authorEmail, authorColor);
    const thread = store.createCommentThread({
      docId: id,
      anchorText: typeof anchorText === 'string' ? anchorText : '',
      anchorRef: typeof anchorRef === 'string' ? anchorRef : undefined,
      anchor: validAnchor,
      mentions: validMentions,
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
    const { authorName, authorEmail, authorColor, body, mentions } = req.body ?? {};
    if (typeof body !== 'string' || !body.trim()) {
      res.status(400).json({ error: 'Reply body is required' });
      return;
    }
    const validMentions = Array.isArray(mentions)
      ? mentions.filter((m): m is string => typeof m === 'string' && m.includes('@')).slice(0, 20)
      : undefined;
    const actor = actorForComment(access.identity, authorName, authorEmail, authorColor);
    const thread = store.addCommentReply(id, threadId, {
      authorName: actor.authorName,
      authorEmail: actor.authorEmail,
      authorColor: actor.authorColor,
      body: body.slice(0, 2000),
      mentions: validMentions,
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

  // Workspace user directory search for @mentions autocomplete
  app.get('/api/users/search', (req, res) => {
    const q = String(req.query.q ?? '').trim().toLowerCase();
    const limit = Math.min(20, Math.max(1, Number(req.query.limit ?? 10) || 10));
    const palette = ['#0B57D0', '#137333', '#C2591A', '#7C3AED', '#0E7490', '#BE185D'];
    const colorFor = (seed: string) => {
      let h = 0;
      for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
      return palette[h % palette.length];
    };
    const merged = new Map<string, { id: string; name: string; email: string; color: string }>();

    try {
      const pattern = `%${q}%`;
      const rows = q
        ? users.db.all<{ id: string; name: string | null; email: string | null; username: string | null }>(
            'SELECT id, name, email, username FROM users WHERE LOWER(COALESCE(name, \'\')) LIKE ? OR LOWER(COALESCE(email, \'\')) LIKE ? OR LOWER(COALESCE(username, \'\')) LIKE ? LIMIT ?',
            [pattern, pattern, pattern, limit],
          )
        : users.db.all<{ id: string; name: string | null; email: string | null; username: string | null }>(
            'SELECT id, name, email, username FROM users LIMIT ?',
            [limit],
          );
      for (const row of rows) {
        const email = (row.email || (row.username ? `${row.username}@users.lateinlabs.local` : '')).toLowerCase();
        if (!email) continue;
        merged.set(email, {
          id: row.id,
          name: row.name || row.username || email,
          email,
          color: colorFor(email),
        });
      }
    } catch {
      // Fall back to known workspace collaborators if users table query fails
    }

    for (const person of store.collectKnownPeople()) {
      const key = person.email.toLowerCase();
      if (merged.has(key)) continue;
      if (q && !person.name.toLowerCase().includes(q) && !key.includes(q)) continue;
      merged.set(key, { ...person, color: colorFor(key) });
      if (merged.size >= limit) break;
    }

    res.json({ users: Array.from(merged.values()).slice(0, limit) });
  });

  // In-app notifications
  app.get('/api/notifications', (req, res) => {
    const identity = resolveIdentity(req, users);
    res.json(store.listNotifications(identity.email));
  });

  app.post('/api/notifications/:id/read', (req, res) => {
    const identity = resolveIdentity(req, users);
    const ok = store.markNotificationRead(identity.email, req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/notifications/read-all', (req, res) => {
    const identity = resolveIdentity(req, users);
    const count = store.markAllNotificationsRead(identity.email);
    res.json({ ok: true, count });
  });

  // Read-only presentation payload for Import Slides (checks viewer permission on source deck)
  app.get('/api/docs/:id/slides-content', (req, res) => {
    const { id } = req.params;
    const access = requireRole(req, res, id, 'viewer');
    if (!access) return;
    const meta = store.getDocMeta(id)!;
    if (meta.kind !== 'slide') {
      res.status(400).json({ error: 'Document is not a presentation' });
      return;
    }
    const ydoc = store.getYDoc(id);
    const slides = ydoc.getArray('slides').toArray();
    const metaMap = ydoc.getMap<unknown>('meta');
    const themeId = typeof metaMap.get('themeId') === 'string' ? (metaMap.get('themeId') as string) : 'editorial-light';
    const themeBundle = metaMap.get('themeBundle') ?? null;
    res.json({
      docId: meta.id,
      title: meta.title,
      updatedAt: meta.updatedAt,
      themeId,
      themeBundle,
      slides,
    });
  });

  // Read-only spreadsheet payload for Linked Charts/Tables in Slides (checks viewer permission on source sheet)
  app.get('/api/docs/:id/sheet-content', (req, res) => {
    const { id } = req.params;
    const access = requireRole(req, res, id, 'viewer');
    if (!access) return;
    const meta = store.getDocMeta(id)!;
    if (meta.kind !== 'sheet') {
      res.status(400).json({ error: 'Document is not a spreadsheet' });
      return;
    }
    const ydoc = store.getYDoc(id);
    const sheets = ydoc.getArray<{ id: string; name: string; rowCount: number; colCount: number }>('sheets').toArray();
    const charts = ydoc.getArray<{ id: string; title: string; type: string; sheetId: string; labelRange: string; valueRange: string; color: string }>('charts').toArray();
    const cellsRoot = ydoc.getMap<{ forEach: (cb: (val: { value?: unknown }, key: string) => void) => void }>('cells');
    const cellsBySheet: Record<string, Record<string, string>> = {};
    for (const sh of sheets) {
      const tab = cellsRoot.get(sh.id);
      const out: Record<string, string> = {};
      if (tab && typeof tab.forEach === 'function') {
        tab.forEach((cell, key) => {
          if (cell && cell.value !== undefined && cell.value !== null && String(cell.value) !== '') {
            out[key] = String(cell.value);
          }
        });
      }
      cellsBySheet[sh.name] = out;
    }
    res.json({
      docId: meta.id,
      title: meta.title,
      updatedAt: meta.updatedAt,
      sheets,
      charts,
      cellsBySheet,
    });
  });
}
