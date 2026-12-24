import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as Y from 'yjs';
import type {
  CommentAnchor,
  CommentReply,
  CommentThread,
  DocActivityEntry,
  DocKind,
  DocMeta,
  DocRole,
  DocSecurityRestrictions,
  DocSnapshot,
  EffectiveDocRole,
  FolderMeta,
  LinkAccessConfig,
  LinkAccessKind,
  NotificationItem,
  PendingInvite,
  PermissionEntry,
  SheetChart,
  SheetMeta,
  SlidePage,
} from '../../src/lib/types.ts';
import { isValidDocId } from '../../src/lib/security/sanitize.ts';
import {
  DOC_TEMPLATE_HTML,
  buildSeedFormDefinition,
  seedSheetWorkbook,
  seedSlidesDeck,
} from './seeds/templates.seed.ts';
import {
  DEMO_SEED_VERSION,
  seedDemoWorkspace,
  shouldSeedDemoWorkspace,
} from './seeds/demo-workspace.seed.ts';
import {
  buildSheetHeadersByColumn,
  buildSheetRowByColumn,
  ensureSheetColumnMap,
} from '../../src/lib/forms/engine.ts';
import type { FormDefinition, FormResponse, FormUploadRecord, PublishedFormSnapshot } from '../../src/lib/forms/types.ts';

export interface WorkspaceStoreOptions {
  dataDir?: string;
  storePath?: string;
  seedOnBoot?: boolean;
}

const COMPACT_UPDATE_THRESHOLD = 200;
const MAX_SNAPSHOTS_PER_DOC = 40;
export const STORE_SCHEMA_VERSION = 1;

interface StoredUpdate {
  id: number;
  docId: string;
  updateB64: string;
  actor: string;
  ts: number;
}

interface StoredSnapshot extends DocSnapshot {
  stateB64: string;
}

interface PersistedDatabase {
  schemaVersion: number;
  nextUpdateId: number;
  nextSnapshotId: number;
  doc_meta: Record<string, DocMeta>;
  doc_update: StoredUpdate[];
  doc_snapshot: StoredSnapshot[];
  comment_thread: Record<string, CommentThread>;
  form_definition: Record<string, FormDefinition>;
  form_response: Record<string, FormResponse[]>;
  form_versions: Record<string, PublishedFormSnapshot[]>;
  form_upload: Record<string, FormUploadRecord>;
  folders: Record<string, FolderMeta>;
  activity_log: Record<string, DocActivityEntry[]>;
  pending_invites: Record<string, PendingInvite>;
  notifications: NotificationItem[];
  seededVersion: number;
}

const DEFAULT_DB: PersistedDatabase = {
  schemaVersion: STORE_SCHEMA_VERSION,
  nextUpdateId: 1,
  nextSnapshotId: 1,
  doc_meta: {},
  doc_update: [],
  doc_snapshot: [],
  comment_thread: {},
  form_definition: {},
  form_response: {},
  form_versions: {},
  form_upload: {},
  folders: {},
  activity_log: {},
  pending_invites: {},
  notifications: [],
  seededVersion: 0,
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getBackupStorePath(storePath: string): string {
  const dir = path.dirname(storePath);
  const ext = path.extname(storePath) || '.json';
  const base = path.basename(storePath, ext);
  return path.join(dir, `${base}.bak${ext}`);
}

function getUniqueCorruptStorePath(storePath: string): string {
  const dir = path.dirname(storePath);
  const ext = path.extname(storePath) || '.json';
  const base = path.basename(storePath, ext);
  const ts = Date.now();
  let candidate = path.join(dir, `${base}.corrupt.${ts}${ext}`);
  let suffix = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${base}.corrupt.${ts}-${suffix}${ext}`);
    suffix += 1;
  }
  return candidate;
}

function validateAndNormalizeDatabase(raw: unknown): PersistedDatabase {
  if (!isPlainObject(raw)) {
    throw new Error('Root value must be a JSON object.');
  }
  if (!isPlainObject(raw.doc_meta)) {
    throw new Error('Missing or invalid "doc_meta" object.');
  }
  if (raw.doc_update !== undefined && !Array.isArray(raw.doc_update)) {
    throw new Error('Invalid "doc_update": expected an array.');
  }
  if (raw.doc_snapshot !== undefined && !Array.isArray(raw.doc_snapshot)) {
    throw new Error('Invalid "doc_snapshot": expected an array.');
  }
  for (const key of ['comment_thread', 'form_definition', 'form_response', 'form_versions', 'form_upload', 'folders', 'activity_log', 'pending_invites'] as const) {
    if (raw[key] !== undefined && !isPlainObject(raw[key])) {
      throw new Error(`Invalid "${key}": expected an object.`);
    }
  }
  if (raw.nextUpdateId !== undefined && (typeof raw.nextUpdateId !== 'number' || !Number.isFinite(raw.nextUpdateId) || raw.nextUpdateId < 1)) {
    throw new Error('Invalid "nextUpdateId": expected a positive finite number.');
  }
  if (raw.nextSnapshotId !== undefined && (typeof raw.nextSnapshotId !== 'number' || !Number.isFinite(raw.nextSnapshotId) || raw.nextSnapshotId < 1)) {
    throw new Error('Invalid "nextSnapshotId": expected a positive finite number.');
  }
  if (raw.schemaVersion !== undefined && (typeof raw.schemaVersion !== 'number' || !Number.isInteger(raw.schemaVersion) || raw.schemaVersion < 1)) {
    throw new Error('Invalid "schemaVersion": expected a positive integer.');
  }
  if (raw.seededVersion !== undefined && (typeof raw.seededVersion !== 'number' || !Number.isInteger(raw.seededVersion) || raw.seededVersion < 0)) {
    throw new Error('Invalid "seededVersion": expected a non-negative integer.');
  }

  const parsed = raw as Partial<PersistedDatabase>;
  const docMeta = parsed.doc_meta ?? {};
  const seededVersion =
    typeof parsed.seededVersion === 'number'
      ? parsed.seededVersion
      : Object.keys(docMeta).length > 0
        ? DEMO_SEED_VERSION
        : 0;

  return {
    ...DEFAULT_DB,
    ...parsed,
    schemaVersion: typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : STORE_SCHEMA_VERSION,
    doc_meta: docMeta,
    doc_update: Array.isArray(parsed.doc_update) ? parsed.doc_update : [],
    doc_snapshot: Array.isArray(parsed.doc_snapshot) ? parsed.doc_snapshot : [],
    comment_thread: parsed.comment_thread ?? {},
    form_definition: parsed.form_definition ?? {},
    form_response: parsed.form_response ?? {},
    form_versions: parsed.form_versions ?? {},
    form_upload: parsed.form_upload ?? {},
    folders: parsed.folders ?? {},
    activity_log: parsed.activity_log ?? {},
    pending_invites: parsed.pending_invites ?? {},
    notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
    seededVersion,
  };
}

function ensureDir(dirPath: string) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function encodeBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

function decodeBase64(b64: string): Uint8Array {
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

export class WorkspaceStore {
  private db: PersistedDatabase;
  private liveDocs = new Map<string, Y.Doc>();
  private idleTimers = new Map<string, NodeJS.Timeout>();
  private persistTimer: NodeJS.Timeout | null = null;
  private readonly dataDir: string;
  private readonly storePath: string;

  constructor(options: WorkspaceStoreOptions = {}) {
    this.dataDir = path.resolve(options.dataDir ?? process.env.DATA_DIR ?? path.join(process.cwd(), 'data'));
    this.storePath = options.storePath
      ? path.resolve(options.storePath)
      : process.env.WORKSPACE_STORE_PATH
        ? path.resolve(process.env.WORKSPACE_STORE_PATH)
        : path.join(this.dataDir, 'workspace-store.json');
    ensureDir(path.dirname(this.storePath));
    this.db = this.loadFromDisk();
    if (this.db.seededVersion < DEMO_SEED_VERSION) {
      const seedOnBoot = options.seedOnBoot ?? shouldSeedDemoWorkspace();
      if (seedOnBoot) {
        this.seedInitialWorkspace();
      }
      this.db.seededVersion = DEMO_SEED_VERSION;
      this.flushToDisk();
    }
  }

  getStorePath(): string {
    return this.storePath;
  }

  private loadFromDisk(): PersistedDatabase {
    if (!fs.existsSync(this.storePath)) {
      return structuredClone(DEFAULT_DB);
    }

    let raw: string;
    let parsed: unknown;
    try {
      raw = fs.readFileSync(this.storePath, 'utf8');
      parsed = JSON.parse(raw);
      return validateAndNormalizeDatabase(parsed);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const corruptPath = getUniqueCorruptStorePath(this.storePath);
      fs.copyFileSync(this.storePath, corruptPath);

      if (process.env.ALLOW_CORRUPT_STORE_RESET === '1') {
        console.warn(
          `Corrupt workspace store at "${this.storePath}" (${reason}). ` +
          `Quarantined copy saved to "${corruptPath}". ` +
          'Resetting to a fresh store because ALLOW_CORRUPT_STORE_RESET=1.'
        );
        return structuredClone(DEFAULT_DB);
      }

      throw new Error(
        `Fatal: workspace store "${this.storePath}" failed JSON parse or schema validation (${reason}). ` +
        `A copy has been saved to "${corruptPath}" and the original file was left untouched. ` +
        'Inspect/restore from backup (workspace-store.bak.json) or set ALLOW_CORRUPT_STORE_RESET=1 to explicitly reset.'
      );
    }
  }

  private schedulePersist() {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.flushToDisk();
    }, 150);
  }

  flushToDisk() {
    try {
      ensureDir(path.dirname(this.storePath));
      if (fs.existsSync(this.storePath)) {
        const bakPath = getBackupStorePath(this.storePath);
        const bakTmp = `${bakPath}.tmp`;
        fs.copyFileSync(this.storePath, bakTmp);
        fs.renameSync(bakTmp, bakPath);
      }
      const tmp = `${this.storePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.db));
      fs.renameSync(tmp, this.storePath);
    } catch (err) {
      console.error('Failed to persist workspace store:', err);
    }
  }

  private seedInitialWorkspace() {
    seedDemoWorkspace({
      createDoc: (input) => this.createDoc(input),
      createCommentThread: (input) => this.createCommentThread(input),
      getFormDefinition: (docId) => this.getFormDefinition(docId),
      addFormResponse: (docId, response) => this.addFormResponse(docId, response),
      flushToDisk: () => this.flushToDisk(),
    });
  }

  buildLinkAccessConfig(meta: Pick<DocMeta, 'linkAccess' | 'linkRole' | 'linkExpiresAt'>): LinkAccessConfig {
    return {
      scope: meta.linkAccess === 'anyone' ? 'anyone_with_link' : 'restricted',
      role: (meta.linkRole ?? 'viewer') as Exclude<DocRole, 'owner'>,
      expiresAt: meta.linkExpiresAt ?? null,
    };
  }

  isDocStarredBy(meta: DocMeta, email: string): boolean {
    const normalized = email.trim().toLowerCase();
    if (Array.isArray(meta.starredBy)) {
      if (!normalized) return false;
      return meta.starredBy.some((e) => e.toLowerCase() === normalized);
    }
    return Boolean(meta.starred);
  }

  projectDocForUser(meta: DocMeta, email: string): DocMeta {
    const base: DocMeta =
      meta.kind === 'form'
        ? {
            ...meta,
            responseCount: (this.db.form_response[meta.id] ?? []).length,
            linkedSheetId: this.db.form_definition[meta.id]?.linkedSheetId ?? null,
          }
        : { ...meta };
    return {
      ...base,
      starred: this.isDocStarredBy(meta, email),
      trashedAt: meta.trashedAt ?? (meta.trashed ? meta.updatedAt : null),
      linkAccessConfig: this.buildLinkAccessConfig(meta),
    };
  }

  listDocs(userEmail?: string): DocMeta[] {
    return Object.values(this.db.doc_meta)
      .map((meta) => {
        if (userEmail !== undefined) return this.projectDocForUser(meta, userEmail);
        if (meta.kind === 'form') {
          const def = this.db.form_definition[meta.id];
          const responses = this.db.form_response[meta.id] ?? [];
          return {
            ...meta,
            responseCount: responses.length,
            linkedSheetId: def?.linkedSheetId ?? null,
            linkAccessConfig: this.buildLinkAccessConfig(meta),
          };
        }
        return {
          ...meta,
          linkAccessConfig: this.buildLinkAccessConfig(meta),
        };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  getDocMeta(id: string): DocMeta | null {
    if (!isValidDocId(id)) return null;
    return this.db.doc_meta[id] ?? null;
  }

  getExplicitRoleForUser(docId: string, email: string): DocRole | null {
    const meta = this.getDocMeta(docId);
    if (!meta || !email) return null;
    if (email.toLowerCase() === meta.ownerEmail.toLowerCase()) return 'owner';
    const match = meta.sharedWith.find((p) => p.email.toLowerCase() === email.toLowerCase());
    return match ? match.role : null;
  }

  getRoleForUser(docId: string, email: string): EffectiveDocRole {
    const meta = this.getDocMeta(docId);
    if (!meta) return 'none';
    const explicit = this.getExplicitRoleForUser(docId, email);
    if (explicit) return explicit;
    if (meta.linkAccess === 'anyone') {
      const expired =
        typeof meta.linkExpiresAt === 'number' && meta.linkExpiresAt > 0 && Date.now() > meta.linkExpiresAt;
      if (!expired) {
        const rawLinkRole: string = meta.linkRole ?? 'viewer';
        return rawLinkRole === 'owner' ? 'viewer' : (rawLinkRole as Exclude<DocRole, 'owner'>);
      }
    }
    if (meta.isPublicDemo === true && process.env.WORKDESK_DEMO_SEED_PUBLIC?.trim().toLowerCase() === 'true') {
      return 'editor';
    }
    return 'none';
  }

  createDoc(input: {
    id?: string;
    kind: DocKind;
    title: string;
    ownerName: string;
    ownerEmail: string;
    templateId?: string;
    starred?: boolean;
    isPublicDemo?: boolean;
    folderId?: string | null;
    sharedWith?: PermissionEntry[];
    linkAccess?: LinkAccessKind;
    linkRole?: Exclude<DocRole, 'owner'>;
    linkExpiresAt?: number | null;
    disableDownloadCopyPrint?: boolean;
    securityRestrictions?: DocSecurityRestrictions;
    html?: string;
  }): DocMeta {
    const id = input.id && isValidDocId(input.id) ? input.id : `${input.kind}-${crypto.randomBytes(5).toString('hex')}`;
    const now = Date.now();
    const disableRestrictions = Boolean(
      input.securityRestrictions?.disableViewerDownloadPrintCopy ?? input.disableDownloadCopyPrint,
    );
    const ownerEmail = input.ownerEmail || 'anonymous@workdesk.local';
    const initialStarredBy = input.starred ? [ownerEmail.toLowerCase()] : [];
    const meta: DocMeta = {
      id,
      kind: input.kind,
      title: input.title.trim() || `Untitled ${input.kind}`,
      ownerEmail,
      ownerName: input.ownerName || 'Anonymous',
      folderId: input.folderId && this.db.folders[input.folderId] ? input.folderId : null,
      starred: Boolean(input.starred),
      starredBy: initialStarredBy,
      trashed: false,
      trashedAt: null,
      plainTextPreview: '',
      sharedWith: input.sharedWith ?? [],
      linkAccess: input.linkAccess ?? 'restricted',
      linkRole: input.linkRole ?? 'viewer',
      linkExpiresAt: input.linkExpiresAt ?? null,
      linkAccessConfig: {
        scope: (input.linkAccess ?? 'restricted') === 'anyone' ? 'anyone_with_link' : 'restricted',
        role: input.linkRole ?? 'viewer',
        expiresAt: input.linkExpiresAt ?? null,
      },
      disableDownloadCopyPrint: disableRestrictions,
      securityRestrictions: { disableViewerDownloadPrintCopy: disableRestrictions },
      createdAt: now,
      updatedAt: now,
      latestSnapshotId: null,
      updateCount: 0,
      schemaVersion: 1,
      templateId: input.templateId,
      ...(input.isPublicDemo ? { isPublicDemo: true } : {}),
    };

    const ydoc = new Y.Doc();
    if (input.kind === 'doc') {
      const seedHtml =
        typeof input.html === 'string' && input.html.trim()
          ? input.html.slice(0, 2_000_000)
          : (DOC_TEMPLATE_HTML[input.templateId ?? 'doc-blank'] ?? '<p></p>');
      ydoc.getMap('meta').set('seedHtml', seedHtml);
      ydoc.getMap('meta').set('hydrated', false);
    } else if (input.kind === 'sheet') {
      seedSheetWorkbook(ydoc, input.templateId ?? 'sheet-blank');
    } else if (input.kind === 'slide') {
      seedSlidesDeck(ydoc, input.templateId ?? 'slide-blank');
    } else if (input.kind === 'form') {
      const formDef = buildSeedFormDefinition(id, input.templateId ?? 'form-blank');
      this.db.form_definition[id] = formDef;
      this.db.form_response[id] = [];
      meta.responseCount = 0;
      meta.linkedSheetId = null;
    }

    this.db.doc_meta[id] = meta;
    this.liveDocs.set(id, ydoc);
    this.saveSnapshot(id, 'Initial version', meta.ownerName);
    this.recordActivity(id, 'created', meta.ownerName, meta.ownerEmail, `Created ${meta.kind} "${meta.title}"`);
    this.schedulePersist();
    return meta;
  }

  setDocStarred(id: string, userEmail: string, starred: boolean): DocMeta | null {
    const meta = this.getDocMeta(id);
    if (!meta) return null;
    const normalized = userEmail.trim().toLowerCase();
    const list = new Set((meta.starredBy ?? (meta.starred ? [meta.ownerEmail.toLowerCase()] : [])).map((e) => e.toLowerCase()));
    if (normalized) {
      if (starred) list.add(normalized);
      else list.delete(normalized);
      meta.starredBy = Array.from(list);
      meta.starred = meta.starredBy.length > 0;
    } else {
      meta.starred = starred;
    }
    meta.updatedAt = Date.now();
    this.schedulePersist();
    return this.projectDocForUser(meta, userEmail);
  }

  updateDocMeta(
    id: string,
    patch: Partial<
      Pick<
        DocMeta,
        | 'title'
        | 'starred'
        | 'starredBy'
        | 'trashed'
        | 'trashedAt'
        | 'sharedWith'
        | 'folderId'
        | 'linkAccess'
        | 'linkRole'
        | 'linkExpiresAt'
        | 'disableDownloadCopyPrint'
        | 'securityRestrictions'
      >
    >,
  ): DocMeta | null {
    const meta = this.getDocMeta(id);
    if (!meta) return null;
    if (patch.title !== undefined) meta.title = patch.title.trim() || meta.title;
    if (patch.starredBy !== undefined) {
      meta.starredBy = Array.from(new Set(patch.starredBy.map((e) => e.trim().toLowerCase()).filter(Boolean)));
      meta.starred = meta.starredBy.length > 0;
    } else if (patch.starred !== undefined) {
      meta.starred = Boolean(patch.starred);
    }
    if (patch.trashed !== undefined) {
      meta.trashed = Boolean(patch.trashed);
      meta.trashedAt = meta.trashed ? (patch.trashedAt ?? meta.trashedAt ?? Date.now()) : null;
    } else if (patch.trashedAt !== undefined) {
      meta.trashedAt = patch.trashedAt;
      meta.trashed = patch.trashedAt !== null;
    }
    if (patch.sharedWith !== undefined) meta.sharedWith = patch.sharedWith;
    if (patch.folderId !== undefined) {
      meta.folderId = patch.folderId && this.db.folders[patch.folderId] ? patch.folderId : null;
    }
    if (patch.linkAccess !== undefined) meta.linkAccess = patch.linkAccess;
    if (patch.linkRole !== undefined) meta.linkRole = patch.linkRole;
    if (patch.linkExpiresAt !== undefined) meta.linkExpiresAt = patch.linkExpiresAt;
    meta.linkAccessConfig = this.buildLinkAccessConfig(meta);
    if (patch.securityRestrictions !== undefined || patch.disableDownloadCopyPrint !== undefined) {
      const restricted = Boolean(
        patch.securityRestrictions?.disableViewerDownloadPrintCopy ??
          patch.disableDownloadCopyPrint ??
          meta.securityRestrictions?.disableViewerDownloadPrintCopy ??
          meta.disableDownloadCopyPrint,
      );
      meta.disableDownloadCopyPrint = restricted;
      meta.securityRestrictions = { disableViewerDownloadPrintCopy: restricted };
    }
    meta.updatedAt = Date.now();
    this.schedulePersist();
    return meta;
  }

  // --- Folders (native workspace hierarchy with atomic cycle prevention & trash) ---
  listFolders(): FolderMeta[] {
    return Object.values(this.db.folders)
      .map((f) => ({ ...f, trashedAt: f.trashedAt ?? null }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  getFolder(id: string): FolderMeta | null {
    const f = this.db.folders[id];
    return f ? { ...f, trashedAt: f.trashedAt ?? null } : null;
  }

  getFolderBreadcrumbs(folderId: string | null | undefined): FolderMeta[] {
    const trail: FolderMeta[] = [];
    let curr: string | null = folderId ?? null;
    const seen = new Set<string>();
    while (curr && this.db.folders[curr] && !seen.has(curr)) {
      seen.add(curr);
      const item = this.db.folders[curr];
      trail.unshift({ ...item, trashedAt: item.trashedAt ?? null });
      curr = item.parentId ?? null;
    }
    return trail;
  }

  getFolderDescendantIds(rootId: string): string[] {
    const result: string[] = [];
    const queue = [rootId];
    const visited = new Set<string>([rootId]);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const f of Object.values(this.db.folders)) {
        if (f.parentId === curr && !visited.has(f.id)) {
          visited.add(f.id);
          result.push(f.id);
          queue.push(f.id);
        }
      }
    }
    return result;
  }

  createFolder(input: {
    name: string;
    parentId?: string | null;
    ownerEmail: string;
    ownerName: string;
    color?: string;
  }): FolderMeta {
    const id = `fld-${crypto.randomBytes(5).toString('hex')}`;
    const now = Date.now();
    const parentId =
      input.parentId && this.db.folders[input.parentId] && this.db.folders[input.parentId].trashedAt == null
        ? input.parentId
        : null;
    const folder: FolderMeta = {
      id,
      name: input.name.trim().slice(0, 100) || 'Untitled folder',
      parentId,
      ownerEmail: input.ownerEmail || 'anonymous@workdesk.local',
      ownerName: input.ownerName || 'Anonymous',
      color: input.color,
      trashedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.db.folders[id] = folder;
    this.schedulePersist();
    return folder;
  }

  isFolderDescendant(candidateId: string, ancestorId: string): boolean {
    let curr: string | null = candidateId;
    const visited = new Set<string>();
    while (curr && !visited.has(curr)) {
      if (curr === ancestorId) return true;
      visited.add(curr);
      curr = this.db.folders[curr]?.parentId ?? null;
    }
    return false;
  }

  moveFolder(
    id: string,
    targetParentId: string | null,
  ): { ok: true; folder: FolderMeta } | { ok: false; error: string; status: number } {
    const folder = this.db.folders[id];
    if (!folder) return { ok: false, error: 'Folder not found', status: 404 };
    if (targetParentId === null || targetParentId === '' || targetParentId === 'root') {
      folder.parentId = null;
    } else {
      const dest = this.db.folders[targetParentId];
      if (!dest) return { ok: false, error: 'Destination folder not found', status: 404 };
      if (dest.trashedAt != null) {
        return { ok: false, error: 'Cannot move a folder into a trashed folder', status: 400 };
      }
      if (this.isFolderDescendant(targetParentId, id)) {
        return { ok: false, error: 'Cannot move a folder into itself or a subfolder', status: 400 };
      }
      folder.parentId = targetParentId;
    }
    folder.updatedAt = Date.now();
    this.schedulePersist();
    return { ok: true, folder: { ...folder, trashedAt: folder.trashedAt ?? null } };
  }

  moveDoc(
    docId: string,
    targetFolderId: string | null,
  ): { ok: true; doc: DocMeta } | { ok: false; error: string; status: number } {
    const meta = this.getDocMeta(docId);
    if (!meta) return { ok: false, error: 'Document not found', status: 404 };
    if (targetFolderId === null || targetFolderId === '' || targetFolderId === 'root') {
      meta.folderId = null;
    } else {
      const dest = this.db.folders[targetFolderId];
      if (!dest) return { ok: false, error: 'Destination folder not found', status: 404 };
      if (dest.trashedAt != null) {
        return { ok: false, error: 'Cannot move a file into a trashed folder', status: 400 };
      }
      meta.folderId = targetFolderId;
    }
    meta.updatedAt = Date.now();
    this.schedulePersist();
    return { ok: true, doc: meta };
  }

  updateFolder(
    id: string,
    patch: { name?: string; parentId?: string | null; color?: string; trashed?: boolean },
  ): { ok: true; folder: FolderMeta } | { ok: false; error: string; status: number } {
    const folder = this.db.folders[id];
    if (!folder) return { ok: false, error: 'Folder not found', status: 404 };
    if (patch.parentId !== undefined) {
      const moveRes = this.moveFolder(id, patch.parentId);
      if (!moveRes.ok) return moveRes;
    }
    if (patch.name !== undefined) {
      const trimmed = patch.name.trim().slice(0, 100);
      if (trimmed) folder.name = trimmed;
    }
    if (patch.color !== undefined) {
      folder.color = patch.color;
    }
    if (patch.trashed !== undefined) {
      folder.trashedAt = patch.trashed ? (folder.trashedAt ?? Date.now()) : null;
      if (!patch.trashed && folder.parentId) {
        const parent = this.db.folders[folder.parentId];
        if (!parent || parent.trashedAt != null) {
          folder.parentId = null;
        }
      }
    }
    folder.updatedAt = Date.now();
    this.schedulePersist();
    return { ok: true, folder: { ...folder, trashedAt: folder.trashedAt ?? null } };
  }

  deleteFolder(id: string, cascade = false): { deleted: boolean; deletedDocIds: string[] } {
    const folder = this.db.folders[id];
    if (!folder) return { deleted: false, deletedDocIds: [] };
    const deletedDocIds: string[] = [];

    if (cascade) {
      const descendantIds = [id, ...this.getFolderDescendantIds(id)];
      const idSet = new Set(descendantIds);
      for (const doc of Object.values(this.db.doc_meta)) {
        if (doc.folderId && idSet.has(doc.folderId)) {
          deletedDocIds.push(doc.id);
        }
      }
      for (const docId of deletedDocIds) {
        this.deleteDocPermanent(docId);
      }
      for (const fid of descendantIds) {
        delete this.db.folders[fid];
      }
    } else {
      const parentId = folder.parentId ?? null;
      for (const child of Object.values(this.db.folders)) {
        if (child.parentId === id) child.parentId = parentId;
      }
      for (const doc of Object.values(this.db.doc_meta)) {
        if (doc.folderId === id) doc.folderId = parentId;
      }
      delete this.db.folders[id];
    }

    this.schedulePersist();
    return { deleted: true, deletedDocIds };
  }

  // --- Pending Invites ---
  listPendingInvites(docId: string): PendingInvite[] {
    return Object.values(this.db.pending_invites)
      .filter((inv) => inv.docId === docId)
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  createPendingInvite(input: {
    docId: string;
    email: string;
    role: Exclude<DocRole, 'owner'>;
    invitedBy: string;
    invitedByName?: string;
  }): PendingInvite | null {
    if (!this.getDocMeta(input.docId)) return null;
    const normalized = input.email.trim().toLowerCase();
    const existing = Object.values(this.db.pending_invites).find(
      (inv) => inv.docId === input.docId && inv.email.toLowerCase() === normalized,
    );
    if (existing) {
      existing.role = input.role;
      existing.invitedBy = input.invitedBy;
      existing.invitedByName = input.invitedByName;
      existing.createdAt = Date.now();
      this.schedulePersist();
      return existing;
    }
    const id = `inv_${crypto.randomBytes(6).toString('hex')}`;
    const invite: PendingInvite = {
      id,
      docId: input.docId,
      email: normalized,
      role: input.role,
      invitedBy: input.invitedBy,
      invitedByName: input.invitedByName,
      createdAt: Date.now(),
    };
    this.db.pending_invites[id] = invite;
    this.schedulePersist();
    return invite;
  }

  revokePendingInvite(docId: string, inviteId: string): PendingInvite | null {
    const invite = this.db.pending_invites[inviteId];
    if (!invite || invite.docId !== docId) return null;
    delete this.db.pending_invites[inviteId];
    this.schedulePersist();
    return invite;
  }

  claimPendingInvitesForUser(email: string, name: string, actorId?: string): number {
    const normalized = email.trim().toLowerCase();
    if (!normalized) return 0;
    const matches = Object.values(this.db.pending_invites).filter(
      (inv) => inv.email.toLowerCase() === normalized,
    );
    let claimed = 0;
    for (const inv of matches) {
      const meta = this.getDocMeta(inv.docId);
      if (meta) {
        const alreadyShared = meta.sharedWith.some((p) => p.email.toLowerCase() === normalized);
        if (!alreadyShared && meta.ownerEmail.toLowerCase() !== normalized) {
          meta.sharedWith.push({
            email: normalized,
            name: name.trim() || normalized.split('@')[0],
            role: inv.role,
            addedAt: Date.now(),
          });
          meta.updatedAt = Date.now();
          this.recordActivity(
            meta.id,
            'invite_claimed',
            name || normalized,
            normalized,
            `${name || normalized} accepted invite as ${inv.role}`,
            { actorId, details: { email: normalized, role: inv.role } },
          );
          claimed += 1;
        }
      }
      delete this.db.pending_invites[inv.id];
    }
    if (matches.length > 0) this.schedulePersist();
    return claimed;
  }

  transferOwnership(
    docId: string,
    targetEmail: string,
    targetName: string,
    actorName: string,
    actorEmail: string,
    actorId?: string,
  ): { ok: true; doc: DocMeta } | { ok: false; error: string; status: number } {
    const meta = this.getDocMeta(docId);
    if (!meta) return { ok: false, error: 'Document not found', status: 404 };
    const normalizedTarget = targetEmail.trim().toLowerCase();
    if (!normalizedTarget || !normalizedTarget.includes('@')) {
      return { ok: false, error: 'Valid target email is required', status: 400 };
    }
    const prevOwnerEmail = meta.ownerEmail;
    const prevOwnerName = meta.ownerName;
    if (prevOwnerEmail.toLowerCase() === normalizedTarget) {
      return { ok: false, error: 'Target user is already the owner', status: 400 };
    }
    const collab = meta.sharedWith.find((p) => p.email.toLowerCase() === normalizedTarget);
    const nextOwnerName = targetName.trim() || collab?.name || normalizedTarget.split('@')[0];

    // Remove target from sharedWith and add previous owner as editor
    const nextShared = meta.sharedWith.filter(
      (p) => p.email.toLowerCase() !== normalizedTarget && p.email.toLowerCase() !== prevOwnerEmail.toLowerCase(),
    );
    nextShared.push({
      email: prevOwnerEmail,
      name: prevOwnerName,
      role: 'editor',
      addedAt: Date.now(),
    });
    meta.ownerEmail = normalizedTarget;
    meta.ownerName = nextOwnerName;
    meta.sharedWith = nextShared;
    meta.updatedAt = Date.now();

    // Remove any pending invite for the new owner
    for (const [invId, inv] of Object.entries(this.db.pending_invites)) {
      if (inv.docId === docId && inv.email.toLowerCase() === normalizedTarget) {
        delete this.db.pending_invites[invId];
      }
    }

    this.recordActivity(
      docId,
      'ownership_transferred',
      actorName,
      actorEmail,
      `Transferred ownership to ${nextOwnerName} (${normalizedTarget})`,
      {
        actorId,
        details: {
          fromEmail: prevOwnerEmail,
          toEmail: normalizedTarget,
          toName: nextOwnerName,
        },
      },
    );
    this.schedulePersist();
    return { ok: true, doc: meta };
  }

  // --- Activity / audit trail ---
  recordActivity(
    docId: string,
    action: DocActivityEntry['action'],
    actorName: string,
    actorEmail: string,
    detail: string,
    extra?: { actorId?: string; details?: Record<string, unknown> },
  ): DocActivityEntry {
    const entry: DocActivityEntry = {
      id: `act-${crypto.randomBytes(5).toString('hex')}`,
      docId,
      action,
      ...(extra?.actorId ? { actorId: extra.actorId } : {}),
      actorName: actorName || 'Anonymous',
      actorEmail: actorEmail || '',
      detail: detail.slice(0, 240),
      ...(extra?.details ? { details: extra.details } : {}),
      ts: Date.now(),
    };
    const list = this.db.activity_log[docId] ?? [];
    list.unshift(entry);
    if (list.length > 100) list.length = 100;
    this.db.activity_log[docId] = list;
    this.schedulePersist();
    return entry;
  }

  listActivity(docId: string): DocActivityEntry[] {
    return (this.db.activity_log[docId] ?? []).slice(0, 50);
  }

  // Plain-text extraction indexed during snapshot compaction for fast server-side search
  extractPlainTextPreview(docId: string, ydoc?: Y.Doc): string {
    const meta = this.getDocMeta(docId);
    if (!meta) return '';
    const chunks: string[] = [];
    try {
      const targetDoc = ydoc ?? this.liveDocs.get(docId);
      if (targetDoc) {
        if (meta.kind === 'doc') {
          let raw = targetDoc.getXmlFragment('default').toString().replace(/<[^>]+>/g, ' ');
          if (!raw.trim()) {
            raw = String(targetDoc.getMap('meta').get('seedHtml') ?? '').replace(/<[^>]+>/g, ' ');
          }
          chunks.push(raw.replace(/\s+/g, ' ').trim());
        } else if (meta.kind === 'slide') {
          const slidesArr = targetDoc.getArray<SlidePage>('slides');
          slidesArr.forEach((s) => {
            if (s.notes) chunks.push(s.notes);
            for (const el of s.elements ?? []) {
              if (el.text) chunks.push(el.text);
            }
          });
        } else if (meta.kind === 'sheet') {
          const cellsRoot = targetDoc.getMap<Y.Map<{ value?: unknown }>>('cells');
          let count = 0;
          cellsRoot.forEach((tab) => {
            tab.forEach((cell) => {
              if (count < 250 && cell?.value) {
                chunks.push(String(cell.value));
                count += 1;
              }
            });
          });
        }
      }
      if (meta.kind === 'form') {
        const def = this.db.form_definition[docId];
        if (def) {
          if (def.description) chunks.push(def.description);
          for (const q of def.questions ?? []) {
            if (q.title) chunks.push(q.title);
            if (q.description) chunks.push(q.description);
          }
        }
      }
    } catch {
      // Ignore extraction errors for individual docs
    }
    return chunks.join(' ').replace(/\s+/g, ' ').trim().slice(0, 4000);
  }

  // Exact-case, newline-preserving plain-text extractor for document diffs & .txt export.
  extractDocPlainText(docId: string): string {
    const meta = this.getDocMeta(docId);
    if (!meta) return '';
    const live = this.liveDocs.get(docId);
    let raw = '';
    if (live) {
      const frag = live.getXmlFragment('default');
      if (frag.length > 0) {
        raw = frag.toString();
      } else {
        raw = String(live.getMap('meta').get('seedHtml') ?? '');
      }
    }
    if (!raw.trim()) return meta.plainTextPreview ?? '';
    return raw
      .replace(/<\s*br\s*\/?\s*>/gi, '\n')
      .replace(/<\/\s*(?:p|div|h[1-6]|li|tr|blockquote|pre)\s*>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/&amp;/gi, '&')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  getSearchableText(docId: string): string {
    const meta = this.getDocMeta(docId);
    if (!meta) return '';
    const chunks: string[] = [meta.title, meta.ownerName, meta.ownerEmail];
    if (meta.plainTextPreview) {
      chunks.push(meta.plainTextPreview);
    }
    const live = this.liveDocs.get(docId);
    if (live || !meta.plainTextPreview) {
      const fresh = this.extractPlainTextPreview(docId, live);
      if (fresh) chunks.push(fresh);
    }
    return chunks.join(' ').toLowerCase();
  }

  deleteDocPermanent(id: string): boolean {
    if (!this.db.doc_meta[id]) return false;
    delete this.db.doc_meta[id];
    delete this.db.form_definition[id];
    delete this.db.form_response[id];
    delete this.db.form_versions[id];
    for (const rec of Object.values(this.db.form_upload ?? {})) {
      if (rec.formId === id) this.deleteFormUpload(rec.id);
    }
    delete this.db.activity_log[id];
    for (const [invId, inv] of Object.entries(this.db.pending_invites)) {
      if (inv.docId === id) delete this.db.pending_invites[invId];
    }
    this.db.doc_update = this.db.doc_update.filter((u) => u.docId !== id);
    this.db.doc_snapshot = this.db.doc_snapshot.filter((s) => s.docId !== id);
    for (const [tid, thread] of Object.entries(this.db.comment_thread)) {
      if (thread.docId === id) delete this.db.comment_thread[tid];
    }
    const existing = this.liveDocs.get(id);
    if (existing) {
      existing.destroy();
      this.liveDocs.delete(id);
    }
    const timer = this.idleTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.idleTimers.delete(id);
    }
    this.schedulePersist();
    return true;
  }

  duplicateDoc(
    id: string,
    actorName: string,
    actorEmail: string,
    options?: { title?: string; copyComments?: boolean },
  ): DocMeta | null {
    const sourceMeta = this.getDocMeta(id);
    if (!sourceMeta) return null;
    const sourceDoc = this.getYDoc(id);
    const newId = `${sourceMeta.kind}-${crypto.randomBytes(5).toString('hex')}`;
    const now = Date.now();
    const customTitle = options?.title?.trim();
    const copyMeta: DocMeta = {
      ...sourceMeta,
      id: newId,
      title: customTitle || `Copy of ${sourceMeta.title}`,
      ownerName: actorName,
      ownerEmail: actorEmail,
      starred: false,
      starredBy: [],
      trashed: false,
      trashedAt: null,
      sharedWith: [],
      linkAccess: 'restricted',
      linkRole: 'viewer',
      linkExpiresAt: null,
      linkAccessConfig: { scope: 'restricted', role: 'viewer' },
      createdAt: now,
      updatedAt: now,
      latestSnapshotId: null,
      updateCount: 0,
    };
    const copyDoc = new Y.Doc();
    Y.applyUpdate(copyDoc, Y.encodeStateAsUpdate(sourceDoc));
    if (sourceMeta.kind === 'form') {
      const srcDef = this.getFormDefinition(id);
      if (srcDef) {
        this.db.form_definition[newId] = {
          ...structuredClone(srcDef),
          docId: newId,
          linkedSheetId: null,
          questionSheetColumns: undefined,
          updatedAt: now,
        };
        this.db.form_response[newId] = [];
        copyMeta.responseCount = 0;
        copyMeta.linkedSheetId = null;
      }
    }
    this.db.doc_meta[newId] = copyMeta;
    this.liveDocs.set(newId, copyDoc);
    if (options?.copyComments) {
      const srcComments = Object.values(this.db.comment_thread).filter((c) => c.docId === id);
      for (const thread of srcComments) {
        const newThreadId = `cmt-${crypto.randomBytes(6).toString('hex')}`;
        this.db.comment_thread[newThreadId] = {
          ...structuredClone(thread),
          id: newThreadId,
          docId: newId,
          comments: (thread.comments ?? []).map((r) => ({
            ...structuredClone(r),
            id: `c_${crypto.randomBytes(5).toString('hex')}`,
            threadId: newThreadId,
          })),
        };
      }
    }
    this.saveSnapshot(newId, 'Duplicated version', actorName);
    this.schedulePersist();
    return copyMeta;
  }

  getYDoc(docId: string): Y.Doc {
    const existing = this.liveDocs.get(docId);
    if (existing) return existing;

    const ydoc = new Y.Doc();
    // Reconstruct from latest snapshot + subsequent updates
    const snapshots = this.db.doc_snapshot
      .filter((s) => s.docId === docId)
      .sort((a, b) => b.id - a.id);
    const latest = snapshots[0];
    let minUpdateId = 0;

    if (latest) {
      Y.applyUpdate(ydoc, decodeBase64(latest.stateB64));
      minUpdateId = latest.upToUpdateId;
    }

    const laterUpdates = this.db.doc_update
      .filter((u) => u.docId === docId && u.id > minUpdateId)
      .sort((a, b) => a.id - b.id);

    for (const upd of laterUpdates) {
      Y.applyUpdate(ydoc, decodeBase64(upd.updateB64));
    }

    this.liveDocs.set(docId, ydoc);
    return ydoc;
  }

  appendUpdate(docId: string, update: Uint8Array, actor: string) {
    const meta = this.getDocMeta(docId);
    if (!meta) return;

    const updateId = this.db.nextUpdateId++;
    this.db.doc_update.push({
      id: updateId,
      docId,
      updateB64: encodeBase64(update),
      actor,
      ts: Date.now(),
    });
    meta.updateCount += 1;
    meta.updatedAt = Date.now();

    // Compact after 200 updates
    if (meta.updateCount >= COMPACT_UPDATE_THRESHOLD) {
      this.saveSnapshot(docId, null, actor);
      meta.updateCount = 0;
    } else {
      // Or compact after 5 idle minutes
      const prev = this.idleTimers.get(docId);
      if (prev) clearTimeout(prev);
        this.idleTimers.set(
          docId,
          setTimeout(() => {
            this.idleTimers.delete(docId);
            this.saveSnapshot(docId, null, 'Auto-save');
            const m = this.getDocMeta(docId);
            if (m) m.updateCount = 0;
          }, 5 * 60 * 1000).unref(),
        );
    }

    this.schedulePersist();
  }

  saveSnapshot(docId: string, name: string | null, createdBy: string): DocSnapshot | null {
    const meta = this.getDocMeta(docId);
    if (!meta) return null;
    const ydoc = this.getYDoc(docId);
    const state = Y.encodeStateAsUpdate(ydoc);
    const upToUpdateId = this.db.nextUpdateId - 1;
    const snapId = this.db.nextSnapshotId++;

    const snap: StoredSnapshot = {
      id: snapId,
      docId,
      stateB64: encodeBase64(state),
      upToUpdateId,
      ts: Date.now(),
      name,
      createdBy,
      sizeBytes: state.byteLength,
    };

    this.db.doc_snapshot.push(snap);
    meta.latestSnapshotId = snapId;
    meta.updatedAt = Date.now();
    // Refresh indexed plain-text preview on every snapshot compaction
    meta.plainTextPreview = this.extractPlainTextPreview(docId, ydoc);

    // Keep all named versions; trim oldest unnamed snapshots past limit
    const unnamed = this.db.doc_snapshot
      .filter((s) => s.docId === docId && !s.name)
      .sort((a, b) => a.id - b.id);
    if (unnamed.length > MAX_SNAPSHOTS_PER_DOC) {
      const toDrop = new Set(unnamed.slice(0, unnamed.length - MAX_SNAPSHOTS_PER_DOC).map((s) => s.id));
      this.db.doc_snapshot = this.db.doc_snapshot.filter((s) => !toDrop.has(s.id));
    }

    // Prune compacted raw updates older than latest snapshot
    this.db.doc_update = this.db.doc_update.filter((u) => !(u.docId === docId && u.id <= upToUpdateId));

    this.schedulePersist();
    const { stateB64: _omit, ...publicSnap } = snap;
    return publicSnap;
  }

  listSnapshots(docId: string): DocSnapshot[] {
    return this.db.doc_snapshot
      .filter((s) => s.docId === docId)
      .sort((a, b) => b.ts - a.ts)
      .map(({ stateB64: _omit, ...rest }) => rest);
  }

  restoreSnapshot(docId: string, snapshotId: number, actor: string): { ok: boolean; stateB64?: string } {
    const snap = this.db.doc_snapshot.find((s) => s.docId === docId && s.id === snapshotId);
    if (!snap) return { ok: false };
    const state = decodeBase64(snap.stateB64);

    // Return a fresh Y.Doc merged state as a new version so connected clients reconcile cleanly
    const live = this.getYDoc(docId);
    const restoredDoc = new Y.Doc();
    Y.applyUpdate(restoredDoc, state);

    // Replace live content collections with snapshot content cleanly inside one transaction
    const meta = this.getDocMeta(docId);
    live.transact(() => {
      if (meta?.kind === 'sheet') {
        const dstSheets = live.getArray<SheetMeta>('sheets');
        dstSheets.delete(0, dstSheets.length);
        dstSheets.push(restoredDoc.getArray<SheetMeta>('sheets').toArray());
        const dstCharts = live.getArray<SheetChart>('charts');
        dstCharts.delete(0, dstCharts.length);
        dstCharts.push(restoredDoc.getArray<SheetChart>('charts').toArray());
        const dstCells = live.getMap<Y.Map<unknown>>('cells');
        const srcCells = restoredDoc.getMap<Y.Map<unknown>>('cells');
        for (const k of Array.from(dstCells.keys())) dstCells.delete(k);
        srcCells.forEach((srcMap, sid) => {
          const clone = new Y.Map<unknown>();
          srcMap.forEach((val, key) => clone.set(key, val));
          dstCells.set(sid, clone);
        });
      } else if (meta?.kind === 'slide') {
        const dstSlides = live.getArray<SlidePage>('slides');
        dstSlides.delete(0, dstSlides.length);
        dstSlides.push(restoredDoc.getArray<SlidePage>('slides').toArray());
        const dstMeta = live.getMap('meta');
        const srcMeta = restoredDoc.getMap('meta');
        for (const k of Array.from(dstMeta.keys())) {
          if (!srcMeta.has(k)) dstMeta.delete(k);
        }
        srcMeta.forEach((v, k) => dstMeta.set(k, v));
      } else {
        // Clone restored XML nodes & meta cleanly because Y.applyUpdate onto the live doc is a CRDT no-op for old versions
        const cloneXmlNode = (node: unknown): Y.XmlElement | Y.XmlText | null => {
          if (node instanceof Y.XmlText) {
            const copy = new Y.XmlText();
            const delta = node.toDelta();
            if (Array.isArray(delta) && delta.length > 0) copy.applyDelta(delta);
            return copy;
          }
          if (node instanceof Y.XmlElement) {
            const copy = new Y.XmlElement(node.nodeName);
            const attrs = node.getAttributes();
            for (const [k, v] of Object.entries(attrs)) {
              if (v !== undefined) copy.setAttribute(k, v as never);
            }
            const children: (Y.XmlElement | Y.XmlText)[] = [];
            node.toArray().forEach((child) => {
              const cloned = cloneXmlNode(child);
              if (cloned) children.push(cloned);
            });
            if (children.length > 0) copy.insert(0, children);
            return copy;
          }
          return null;
        };

        const dstFrag = live.getXmlFragment('default');
        const srcFrag = restoredDoc.getXmlFragment('default');
        if (dstFrag.length > 0) dstFrag.delete(0, dstFrag.length);
        const clonedNodes: (Y.XmlElement | Y.XmlText)[] = [];
        srcFrag.toArray().forEach((child) => {
          const cloned = cloneXmlNode(child);
          if (cloned) clonedNodes.push(cloned);
        });
        if (clonedNodes.length > 0) dstFrag.insert(0, clonedNodes);

        const dstMeta = live.getMap('meta');
        const srcMeta = restoredDoc.getMap('meta');
        for (const k of Array.from(dstMeta.keys())) {
          if (!srcMeta.has(k)) dstMeta.delete(k);
        }
        srcMeta.forEach((v, k) => dstMeta.set(k, v));
      }
    }, 'restore-snapshot');

    restoredDoc.destroy();
    this.saveSnapshot(docId, `Restored from ${snap.name || `v${snapshotId}`}`, actor);
    return { ok: true, stateB64: snap.stateB64 };
  }

  getSnapshotContent(docId: string, snapshotId: number): { kind: DocKind; preview: string } | null {
    const meta = this.getDocMeta(docId);
    const snap = this.db.doc_snapshot.find((s) => s.docId === docId && s.id === snapshotId);
    if (!meta || !snap) return null;
    const temp = new Y.Doc();
    Y.applyUpdate(temp, decodeBase64(snap.stateB64));
    let preview = '';
    if (meta.kind === 'doc') {
      const frag = temp.getXmlFragment('default');
      preview = frag.toString().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 320);
      if (!preview) {
        const seed = String(temp.getMap('meta').get('seedHtml') ?? '');
        preview = seed.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 320);
      }
    } else if (meta.kind === 'sheet') {
      const sheets = temp.getArray<SheetMeta>('sheets').toArray();
      const firstId = sheets[0]?.id ?? 's1';
      const cells = temp.getMap<Y.Map<unknown>>('cells').get(firstId);
      const count = cells ? cells.size : 0;
      preview = `${sheets.length} sheet(s) · ${count} populated cell(s) in ${sheets[0]?.name ?? 'Sheet1'}`;
    } else if (meta.kind === 'slide') {
      const slides = temp.getArray<SlidePage>('slides').toArray();
      preview = `${slides.length} slide(s) · Theme: ${String(temp.getMap('meta').get('themeId') ?? 'editorial-light')}`;
    }
    temp.destroy();
    return { kind: meta.kind, preview };
  }

  // --- Comments ---
  listComments(docId: string): CommentThread[] {
    return Object.values(this.db.comment_thread)
      .filter((t) => t.docId === docId)
      .sort((a, b) => b.ts - a.ts);
  }

  createCommentThread(input: {
    docId: string;
    anchorText: string;
    anchorRef?: string;
    anchor?: CommentAnchor;
    mentions?: string[];
    authorName: string;
    authorEmail: string;
    authorColor: string;
    body: string;
  }): CommentThread | null {
    const doc = this.getDocMeta(input.docId);
    if (!doc) return null;
    const threadId = `th_${crypto.randomBytes(5).toString('hex')}`;
    const now = Date.now();
    const mentions = Array.isArray(input.mentions)
      ? Array.from(new Set(input.mentions.map((e) => e.trim().toLowerCase()).filter(Boolean)))
      : [];
    const reply: CommentReply = {
      id: `c_${crypto.randomBytes(5).toString('hex')}`,
      threadId,
      authorName: input.authorName,
      authorEmail: input.authorEmail,
      authorColor: input.authorColor,
      body: input.body.trim(),
      mentions: mentions.length > 0 ? mentions : undefined,
      ts: now,
    };
    const thread: CommentThread = {
      id: threadId,
      docId: input.docId,
      anchorText: input.anchorText.slice(0, 240),
      anchorRef: input.anchorRef,
      anchor: input.anchor,
      status: 'open',
      createdBy: input.authorName,
      createdByEmail: input.authorEmail,
      createdByColor: input.authorColor,
      ts: now,
      comments: [reply],
    };
    this.db.comment_thread[threadId] = thread;
    const actorLower = input.authorEmail.trim().toLowerCase();
    for (const email of mentions) {
      if (email === actorLower) continue;
      this.createNotification({
        userEmail: email,
        type: 'mention',
        docId: doc.id,
        docTitle: doc.title,
        docKind: doc.kind,
        threadId,
        actorName: input.authorName,
        actorEmail: input.authorEmail,
        actorColor: input.authorColor,
        message: `Mentioned you: “${reply.body.slice(0, 120)}”`,
      });
    }
    this.schedulePersist();
    return thread;
  }

  addCommentReply(
    docId: string,
    threadId: string,
    input: {
      authorName: string;
      authorEmail: string;
      authorColor: string;
      body: string;
      mentions?: string[];
    },
  ): CommentThread | null {
    const thread = this.db.comment_thread[threadId];
    const doc = this.getDocMeta(docId);
    if (!thread || thread.docId !== docId || !doc) return null;
    const mentions = Array.isArray(input.mentions)
      ? Array.from(new Set(input.mentions.map((e) => e.trim().toLowerCase()).filter(Boolean)))
      : [];
    const trimmedBody = input.body.trim();
    thread.comments.push({
      id: `c_${crypto.randomBytes(5).toString('hex')}`,
      threadId,
      authorName: input.authorName,
      authorEmail: input.authorEmail,
      authorColor: input.authorColor,
      body: trimmedBody,
      mentions: mentions.length > 0 ? mentions : undefined,
      ts: Date.now(),
    });
    const actorLower = input.authorEmail.trim().toLowerCase();
    const notified = new Set<string>();
    for (const email of mentions) {
      if (email === actorLower) continue;
      notified.add(email);
      this.createNotification({
        userEmail: email,
        type: 'mention',
        docId: doc.id,
        docTitle: doc.title,
        docKind: doc.kind,
        threadId,
        actorName: input.authorName,
        actorEmail: input.authorEmail,
        actorColor: input.authorColor,
        message: `Mentioned you in a reply: “${trimmedBody.slice(0, 120)}”`,
      });
    }
    const creatorLower = (thread.createdByEmail || '').trim().toLowerCase();
    if (creatorLower && creatorLower !== actorLower && !notified.has(creatorLower)) {
      this.createNotification({
        userEmail: creatorLower,
        type: 'reply',
        docId: doc.id,
        docTitle: doc.title,
        docKind: doc.kind,
        threadId,
        actorName: input.authorName,
        actorEmail: input.authorEmail,
        actorColor: input.authorColor,
        message: `Replied to your comment: “${trimmedBody.slice(0, 120)}”`,
      });
    }
    this.schedulePersist();
    return thread;
  }

  // --- Notifications & workspace directory ---
  createNotification(input: {
    userEmail: string;
    type: 'mention' | 'reply' | 'share' | 'grade_released';
    docId: string;
    docTitle: string;
    docKind: DocKind;
    threadId?: string;
    actorName: string;
    actorEmail: string;
    actorColor: string;
    message: string;
  }): NotificationItem {
    const item: NotificationItem = {
      id: `ntf_${crypto.randomBytes(6).toString('hex')}`,
      userEmail: input.userEmail.trim().toLowerCase(),
      type: input.type,
      docId: input.docId,
      docTitle: input.docTitle,
      docKind: input.docKind,
      threadId: input.threadId,
      actorName: input.actorName,
      actorEmail: input.actorEmail,
      actorColor: input.actorColor,
      message: input.message,
      read: false,
      createdAt: Date.now(),
    };
    this.db.notifications.unshift(item);
    if (this.db.notifications.length > 1000) {
      this.db.notifications = this.db.notifications.slice(0, 1000);
    }
    this.schedulePersist();
    return item;
  }

  listNotifications(userEmail: string, limit = 40): { notifications: NotificationItem[]; unreadCount: number } {
    const target = userEmail.trim().toLowerCase();
    const all = this.db.notifications.filter((n) => n.userEmail === target);
    return {
      notifications: all.slice(0, limit),
      unreadCount: all.filter((n) => !n.read).length,
    };
  }

  markNotificationRead(userEmail: string, notificationId: string): boolean {
    const target = userEmail.trim().toLowerCase();
    const item = this.db.notifications.find((n) => n.id === notificationId && n.userEmail === target);
    if (!item) return false;
    item.read = true;
    this.schedulePersist();
    return true;
  }

  markAllNotificationsRead(userEmail: string): number {
    const target = userEmail.trim().toLowerCase();
    let changed = 0;
    for (const item of this.db.notifications) {
      if (item.userEmail === target && !item.read) {
        item.read = true;
        changed += 1;
      }
    }
    if (changed > 0) this.schedulePersist();
    return changed;
  }

  collectKnownPeople(): Array<{ id: string; name: string; email: string }> {
    const map = new Map<string, { id: string; name: string; email: string }>();
    for (const doc of Object.values(this.db.doc_meta)) {
      if (doc.ownerEmail) {
        const key = doc.ownerEmail.toLowerCase();
        if (!map.has(key)) map.set(key, { id: key, name: doc.ownerName || doc.ownerEmail, email: key });
      }
      for (const perm of doc.sharedWith ?? []) {
        if (!perm.email) continue;
        const key = perm.email.toLowerCase();
        if (!map.has(key)) map.set(key, { id: key, name: perm.name || perm.email, email: key });
      }
    }
    return Array.from(map.values());
  }

  updateCommentStatus(docId: string, threadId: string, status: 'open' | 'resolved'): CommentThread | null {
    const thread = this.db.comment_thread[threadId];
    if (!thread || thread.docId !== docId) return null;
    thread.status = status;
    this.schedulePersist();
    return thread;
  }

  // --- Forms ---
  getFormDefinition(docId: string): FormDefinition | null {
    const meta = this.getDocMeta(docId);
    if (!meta || meta.kind !== 'form') return null;
    if (!this.db.form_definition[docId]) {
      this.db.form_definition[docId] = buildSeedFormDefinition(docId, meta.templateId ?? 'form-blank');
      this.db.form_response[docId] = this.db.form_response[docId] ?? [];
      this.schedulePersist();
    }
    return this.db.form_definition[docId];
  }

  saveFormDefinition(docId: string, def: FormDefinition, title?: string): FormDefinition | null {
    const meta = this.getDocMeta(docId);
    if (!meta || meta.kind !== 'form') return null;
    const prev = this.db.form_definition[docId];
    const next: FormDefinition = {
      ...def,
      docId,
      schemaVersion: (prev?.schemaVersion ?? 0) + 1,
      linkedSheetId: prev?.linkedSheetId ?? def.linkedSheetId ?? null,
      // Server-owned stable column assignments always win over client copies.
      questionSheetColumns: {
        ...(def.questionSheetColumns ?? {}),
        ...(prev?.questionSheetColumns ?? {}),
      },
      updatedAt: Date.now(),
    };
    this.db.form_definition[docId] = next;
    if (typeof title === 'string' && title.trim()) {
      meta.title = title.trim().slice(0, 140);
    }
    meta.updatedAt = next.updatedAt;
    meta.linkedSheetId = next.linkedSheetId ?? null;
    meta.responseCount = (this.db.form_response[docId] ?? []).length;
    this.schedulePersist();
    return next;
  }

  private generateUniqueFormSlug(): string {
    const existingSlugs = new Set<string>();
    for (const def of Object.values(this.db.form_definition)) {
      if (def.publish?.shortSlug) existingSlugs.add(def.publish.shortSlug.toLowerCase());
    }
    for (const list of Object.values(this.db.form_versions)) {
      for (const snap of list) {
        if (snap.shortSlug) existingSlugs.add(snap.shortSlug.toLowerCase());
      }
    }
    for (let i = 0; i < 16; i += 1) {
      const candidate = crypto.randomBytes(5).toString('base64url').replace(/[^a-zA-Z0-9]/g, '').slice(0, 7).toLowerCase();
      if (candidate.length >= 6 && !existingSlugs.has(candidate)) {
        return candidate;
      }
    }
    return `f${Date.now().toString(36).slice(-7)}`;
  }

  getLatestPublishedForm(docId: string): PublishedFormSnapshot | null {
    const list = this.db.form_versions[docId];
    if (!list || list.length === 0) return null;
    return list[list.length - 1];
  }

  listPublishedFormVersions(docId: string): PublishedFormSnapshot[] {
    return (this.db.form_versions[docId] ?? []).slice().sort((a, b) => b.version - a.version);
  }

  publishForm(
    docId: string,
    publishedBy: string,
    options?: {
      acceptingResponses?: boolean;
      closedMessage?: string;
      closeAt?: number | null;
      maxResponses?: number | null;
      responderAccess?: 'anyone' | 'restricted';
      allowedResponders?: string[];
    },
  ): { form: FormDefinition; snapshot: PublishedFormSnapshot } | null {
    const meta = this.getDocMeta(docId);
    const def = this.getFormDefinition(docId);
    if (!meta || !def) return null;

    const versions = this.db.form_versions[docId] ?? [];
    const nextVersion = versions.length > 0 ? versions[versions.length - 1].version + 1 : 1;
    const now = Date.now();
    const shortSlug = def.publish?.shortSlug?.trim() || this.generateUniqueFormSlug();

    const nextSettings = {
      ...def.settings,
      acceptingResponses: options?.acceptingResponses ?? def.settings.acceptingResponses,
      closedMessage:
        options?.closedMessage !== undefined
          ? options.closedMessage.slice(0, 500)
          : def.settings.closedMessage,
      closeAt: options?.closeAt !== undefined ? options.closeAt : def.settings.closeAt,
      maxResponses: options?.maxResponses !== undefined ? options.maxResponses : def.settings.maxResponses,
    };

    const nextPublish = {
      published: true,
      publishedVersion: nextVersion,
      publishedAt: now,
      shortSlug,
      closedMessage: nextSettings.closedMessage ?? '',
      closeAt: nextSettings.closeAt ?? null,
      maxResponses: nextSettings.maxResponses ?? null,
      responderAccess: options?.responderAccess ?? def.publish?.responderAccess ?? 'anyone',
      allowedResponders: options?.allowedResponders ?? def.publish?.allowedResponders ?? [],
    };

    const updatedDef: FormDefinition = {
      ...def,
      settings: nextSettings,
      publish: nextPublish,
      updatedAt: now,
    };
    this.db.form_definition[docId] = updatedDef;

    const snapshot: PublishedFormSnapshot = {
      version: nextVersion,
      formId: docId,
      title: meta.title,
      shortSlug,
      publishedAt: now,
      publishedBy,
      definition: structuredClone(updatedDef),
    };
    this.db.form_versions[docId] = [...versions.slice(-24), snapshot];
    meta.updatedAt = now;
    this.schedulePersist();
    return { form: updatedDef, snapshot };
  }

  unpublishForm(docId: string): FormDefinition | null {
    const def = this.getFormDefinition(docId);
    if (!def) return null;
    const now = Date.now();
    const updated: FormDefinition = {
      ...def,
      settings: {
        ...def.settings,
        acceptingResponses: false,
      },
      publish: {
        published: false,
        publishedVersion: def.publish?.publishedVersion ?? 0,
        publishedAt: def.publish?.publishedAt ?? null,
        shortSlug: def.publish?.shortSlug ?? this.generateUniqueFormSlug(),
        closedMessage: def.publish?.closedMessage ?? def.settings.closedMessage ?? '',
        closeAt: def.publish?.closeAt ?? null,
        maxResponses: def.publish?.maxResponses ?? null,
        responderAccess: def.publish?.responderAccess ?? 'anyone',
        allowedResponders: def.publish?.allowedResponders ?? [],
      },
      updatedAt: now,
    };
    this.db.form_definition[docId] = updated;
    const meta = this.getDocMeta(docId);
    if (meta) meta.updatedAt = now;
    this.schedulePersist();
    return updated;
  }

  resolveFormByShortSlug(slug: string): { docId: string; snapshot: PublishedFormSnapshot | null } | null {
    const normalized = slug.trim().toLowerCase();
    if (!normalized) return null;
    for (const [docId, def] of Object.entries(this.db.form_definition)) {
      if (def.publish?.shortSlug?.toLowerCase() === normalized) {
        const meta = this.getDocMeta(docId);
        if (!meta || meta.trashed) return null;
        return { docId, snapshot: this.getLatestPublishedForm(docId) };
      }
    }
    for (const [docId, list] of Object.entries(this.db.form_versions)) {
      const latest = list[list.length - 1];
      if (latest && latest.shortSlug.toLowerCase() === normalized) {
        const meta = this.getDocMeta(docId);
        if (!meta || meta.trashed) return null;
        return { docId, snapshot: latest };
      }
    }
    return null;
  }

  listFormResponses(docId: string): FormResponse[] {
    return (this.db.form_response[docId] ?? []).slice().sort((a, b) => b.submittedAt - a.submittedAt);
  }

  getFormResponse(docId: string, responseId: string): FormResponse | null {
    const list = this.db.form_response[docId] ?? [];
    return list.find((r) => r.id === responseId) ?? null;
  }

  addFormResponse(docId: string, response: FormResponse): FormResponse | null {
    const meta = this.getDocMeta(docId);
    if (!meta || meta.kind !== 'form') return null;
    if (!this.db.form_response[docId]) this.db.form_response[docId] = [];
    this.db.form_response[docId].push(response);
    meta.responseCount = this.db.form_response[docId].length;
    meta.updatedAt = Date.now();
    this.schedulePersist();

    const def = this.db.form_definition[docId];
    if (def?.linkedSheetId) {
      this.appendResponseToLinkedSheet(def, response);
    }
    return response;
  }

  /**
   * Atomic response intake — the in-process equivalent of
   * `UNIQUE(form_id, user_id)` plus `UPDATE ... WHERE response_count < max`.
   * The whole check-and-insert runs synchronously (no awaits), so concurrent
   * submissions cannot interleave between the limit check and the insert.
   * When `allowEditExisting` is set, a duplicate respondent updates their
   * existing row in place instead of creating a second response.
   */
  tryAddFormResponse(
    docId: string,
    response: FormResponse,
    opts: { limitOneResponse: boolean; maxResponses: number | null; allowEditExisting: boolean },
  ): { ok: true; response: FormResponse; edited: boolean } | { ok: false; reason: 'duplicate' | 'max_responses' | 'not_found' } {
    const meta = this.getDocMeta(docId);
    if (!meta || meta.kind !== 'form') return { ok: false, reason: 'not_found' };
    if (!this.db.form_response[docId]) this.db.form_response[docId] = [];
    const list = this.db.form_response[docId];
    const hash = response.respondentTokenHash ?? '';
    const existing = opts.limitOneResponse && hash
      ? list.find((r) => r.respondentTokenHash === hash)
      : undefined;
    if (existing) {
      if (!opts.allowEditExisting) return { ok: false, reason: 'duplicate' };
      existing.answers = response.answers;
      existing.grading = response.grading;
      existing.uploads = response.uploads;
      existing.schemaSnapshot = response.schemaSnapshot;
      existing.editedAt = Date.now();
      this.attachPendingUploads(docId, existing);
      this.schedulePersist();
      const def = this.db.form_definition[docId];
      if (def?.linkedSheetId) this.rebuildLinkedSheet(def);
      return { ok: true, response: existing, edited: true };
    }
    const normalizedEmail = response.respondentEmail?.trim().toLowerCase() ?? '';
    if (opts.limitOneResponse && normalizedEmail) {
      const emailTaken = list.some((r) => (r.respondentEmail?.trim().toLowerCase() ?? '') === normalizedEmail);
      if (emailTaken) return { ok: false, reason: 'duplicate' };
    }
    if (typeof opts.maxResponses === 'number' && opts.maxResponses > 0 && list.length >= opts.maxResponses) {
      return { ok: false, reason: 'max_responses' };
    }
    list.push(response);
    this.attachPendingUploads(docId, response);
    meta.responseCount = list.length;
    meta.updatedAt = Date.now();
    this.schedulePersist();
    const def = this.db.form_definition[docId];
    if (def?.linkedSheetId) {
      this.appendResponseToLinkedSheet(def, response);
    }
    return { ok: true, response, edited: false };
  }

  // --- Private form uploads ---
  getFormUploadsDir(): string {
    const dir = path.join(this.dataDir, 'form-uploads');
    ensureDir(dir);
    return dir;
  }

  getFormUploadPath(record: FormUploadRecord): string {
    const baseDir = path.resolve(this.getFormUploadsDir());
    const resolved = path.resolve(baseDir, record.storedPath);
    if (!resolved.startsWith(baseDir + path.sep)) {
      throw new Error('Invalid upload path.');
    }
    return resolved;
  }

  addFormUpload(record: FormUploadRecord): FormUploadRecord {
    if (!this.db.form_upload) this.db.form_upload = {};
    this.db.form_upload[record.id] = record;
    this.schedulePersist();
    return record;
  }

  getFormUpload(fileId: string): FormUploadRecord | null {
    return this.db.form_upload?.[fileId] ?? null;
  }

  listFormUploads(formId: string): FormUploadRecord[] {
    return Object.values(this.db.form_upload ?? {}).filter((r) => r.formId === formId);
  }

  /** Pending (not yet bound to a response) uploads by this respondent. */
  listPendingUploads(formId: string, respondentTokenHash: string): FormUploadRecord[] {
    return this.listFormUploads(formId).filter(
      (r) => r.status === 'pending' && r.respondentTokenHash === respondentTokenHash,
    );
  }

  attachPendingUploads(docId: string, response: FormResponse): void {
    const wanted = new Set(Object.values(response.uploads ?? {}).flat());
    for (const rec of Object.values(this.db.form_upload ?? {})) {
      if (rec.formId === docId && wanted.has(rec.id)) {
        rec.status = 'attached';
        rec.responseId = response.id;
      }
    }
    this.schedulePersist();
  }

  deleteFormUpload(fileId: string): boolean {
    const rec = this.db.form_upload?.[fileId];
    if (!rec) return false;
    delete this.db.form_upload[fileId];
    try {
      const baseDir = path.resolve(this.getFormUploadsDir());
      const resolved = path.resolve(baseDir, rec.storedPath);
      if (resolved.startsWith(baseDir + path.sep)) {
        fs.rmSync(resolved, { force: true });
      }
    } catch {
      // best-effort blob cleanup
    }
    this.schedulePersist();
    return true;
  }

  deleteUploadsForResponse(responseId: string): void {
    for (const rec of Object.values(this.db.form_upload ?? {})) {
      if (rec.responseId === responseId) this.deleteFormUpload(rec.id);
    }
  }

  updateFormResponse(docId: string, response: FormResponse): FormResponse | null {
    const list = this.db.form_response[docId];
    if (!list) return null;
    const idx = list.findIndex((r) => r.id === response.id);
    if (idx < 0) return null;
    list[idx] = response;
    this.schedulePersist();
    const def = this.db.form_definition[docId];
    if (def?.linkedSheetId) {
      this.rebuildLinkedSheet(def);
    }
    return response;
  }

  deleteFormResponse(docId: string, responseId: string): boolean {
    const list = this.db.form_response[docId];
    if (!list) return false;
    const idx = list.findIndex((r) => r.id === responseId);
    if (idx < 0) return false;
    list.splice(idx, 1);
    this.deleteUploadsForResponse(responseId);
    const meta = this.getDocMeta(docId);
    if (meta) {
      meta.responseCount = list.length;
      meta.updatedAt = Date.now();
    }
    this.schedulePersist();
    const def = this.db.form_definition[docId];
    if (def?.linkedSheetId) {
      this.rebuildLinkedSheet(def);
    }
    return true;
  }

  releaseFormGrades(docId: string): number {
    return this.releaseFormGradesWithResponses(docId).length;
  }

  releaseFormGradesWithResponses(docId: string): FormResponse[] {
    const list = this.db.form_response[docId] ?? [];
    const released: FormResponse[] = [];
    for (const r of list) {
      if (r.grading && !r.grading.released) {
        r.grading.released = true;
        released.push(r);
      }
    }
    if (released.length > 0) this.schedulePersist();
    return released;
  }

  releaseSingleFormGrade(docId: string, responseId: string): FormResponse | null {
    const list = this.db.form_response[docId] ?? [];
    const target = list.find((r) => r.id === responseId);
    if (!target?.grading) return null;
    if (!target.grading.released) {
      target.grading.released = true;
      this.schedulePersist();
    }
    return target;
  }

  findRespondentResponse(docId: string, respondentTokenHash: string): FormResponse | null {
    if (!respondentTokenHash) return null;
    return (this.db.form_response[docId] ?? []).find((r) => r.respondentTokenHash === respondentTokenHash) ?? null;
  }

  hasRespondentSubmitted(docId: string, identifierHash: string): boolean {
    if (!identifierHash) return false;
    const list = this.db.form_response[docId] ?? [];
    return list.some((r) => r.respondentTokenHash === identifierHash);
  }

  linkFormToSheet(
    formId: string,
    ownerName: string,
    ownerEmail: string,
  ): { sheetId: string; created: boolean } | null {
    const meta = this.getDocMeta(formId);
    const def = this.getFormDefinition(formId);
    if (!meta || !def) return null;

    if (def.linkedSheetId && this.getDocMeta(def.linkedSheetId)) {
      this.rebuildLinkedSheet(def);
      return { sheetId: def.linkedSheetId, created: false };
    }

    const sheetMeta = this.createDoc({
      kind: 'sheet',
      title: `${meta.title} (Responses)`,
      ownerName,
      ownerEmail,
      templateId: 'sheet-blank',
    });

    def.linkedSheetId = sheetMeta.id;
    meta.linkedSheetId = sheetMeta.id;
    def.questionSheetColumns = ensureSheetColumnMap(def);
    this.rebuildLinkedSheet(def);
    this.schedulePersist();
    return { sheetId: sheetMeta.id, created: true };
  }

  private ensureResponsesSheetTab(sheetDoc: Y.Doc): string {
    const sheetsArr = sheetDoc.getArray<SheetMeta>('sheets');
    const existing = sheetsArr.toArray().find((s) => s.id === 'form_responses' || s.name === 'Form Responses');
    if (existing) return existing.id;

    // Reuse default blank s1 by renaming it if empty, otherwise push a new tab
    const first = sheetsArr.get(0);
    const cellsMap = sheetDoc.getMap<Y.Map<unknown>>('cells');
    if (first && sheetsArr.length === 1 && (!cellsMap.get(first.id) || cellsMap.get(first.id)!.size === 0)) {
      const renamed: SheetMeta = {
        ...first,
        name: 'Form Responses',
        color: '#673AB7',
        frozenRows: 1,
      };
      sheetsArr.delete(0, 1);
      sheetsArr.insert(0, [renamed]);
      return renamed.id;
    }

    const tab: SheetMeta = {
      id: 'form_responses',
      name: 'Form Responses',
      color: '#673AB7',
      rowCount: 1000,
      colCount: 26,
      frozenRows: 1,
      frozenCols: 0,
      colWidths: { 0: 170 },
      rowHeights: {},
    };
    sheetsArr.push([tab]);
    return tab.id;
  }

  /**
   * Return the persisted stable column map, appending columns for questions
   * that have never been linked. The map lives on the live definition so it
   * survives question reordering/renaming and republishing.
   */
  private ensurePersistedSheetColumns(def: FormDefinition): Record<string, number> {
    const stored = this.db.form_definition[def.docId] ?? def;
    const merged = ensureSheetColumnMap({ ...stored, questions: def.questions });
    const before = JSON.stringify(stored.questionSheetColumns ?? {});
    const liveDef = this.db.form_definition[def.docId];
    if (liveDef && JSON.stringify(merged) !== before) {
      liveDef.questionSheetColumns = merged;
      this.schedulePersist();
    }
    return merged;
  }

  private archivedSheetTitles(def: FormDefinition): Record<string, string> {
    const titles: Record<string, string> = {};
    for (const resp of this.db.form_response[def.docId] ?? []) {
      for (const item of resp.schemaSnapshot ?? []) {
        if (!titles[item.id]) titles[item.id] = item.title;
      }
    }
    return titles;
  }

  private appendResponseToLinkedSheet(def: FormDefinition, response: FormResponse): void {
    const sheetId = def.linkedSheetId;
    if (!sheetId || !this.getDocMeta(sheetId)) return;
    const sheetDoc = this.getYDoc(sheetId);
    const columnMap = this.ensurePersistedSheetColumns(def);
    const headers = buildSheetHeadersByColumn(def, columnMap, this.archivedSheetTitles(def));
    const rowValues = buildSheetRowByColumn(def, response, columnMap);

    sheetDoc.transact(() => {
      const tabId = this.ensureResponsesSheetTab(sheetDoc);
      const cellsRoot = sheetDoc.getMap<Y.Map<unknown>>('cells');
      let tabCells = cellsRoot.get(tabId);
      if (!tabCells) {
        tabCells = new Y.Map<unknown>();
        cellsRoot.set(tabId, tabCells);
      }

      // Refresh headers on row 0 at their stable columns (rename-safe).
      headers.forEach((h, c) => {
        if (!h) return;
        const safeHeader = /^[=+\-@\t\r]/.test(h) ? `'${h}` : h;
        tabCells!.set(`0:${c}`, { value: safeHeader, style: { bold: true, bg: '#F0EBF8', color: '#4A2591' } });
      });

      // Find next empty row index
      let maxRow = 0;
      tabCells.forEach((_, key) => {
        const rowNum = Number(key.split(':')[0]);
        if (Number.isFinite(rowNum) && rowNum > maxRow) maxRow = rowNum;
      });
      const targetRow = maxRow + 1;
      rowValues.forEach((val, c) => {
        if (!val) return;
        const safeVal = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
        tabCells!.set(`${targetRow}:${c}`, { value: safeVal });
      });
    }, 'forms-sync');

    this.saveSnapshot(sheetId, null, 'Forms sync');
  }

  private rebuildLinkedSheet(def: FormDefinition): void {
    const sheetId = def.linkedSheetId;
    if (!sheetId || !this.getDocMeta(sheetId)) return;
    const sheetDoc = this.getYDoc(sheetId);
    const columnMap = this.ensurePersistedSheetColumns(def);
    const headers = buildSheetHeadersByColumn(def, columnMap, this.archivedSheetTitles(def));
    const responses = (this.db.form_response[def.docId] ?? []).slice().sort((a, b) => a.submittedAt - b.submittedAt);

    sheetDoc.transact(() => {
      const tabId = this.ensureResponsesSheetTab(sheetDoc);
      const cellsRoot = sheetDoc.getMap<Y.Map<unknown>>('cells');
      const tabCells = new Y.Map<unknown>();
      headers.forEach((h, c) => {
        if (!h) return;
        const safeHeader = /^[=+\-@\t\r]/.test(h) ? `'${h}` : h;
        tabCells.set(`0:${c}`, { value: safeHeader, style: { bold: true, bg: '#F0EBF8', color: '#4A2591' } });
      });
      responses.forEach((resp, rIdx) => {
        const rowVals = buildSheetRowByColumn(def, resp, columnMap);
        rowVals.forEach((val, c) => {
          if (!val) return;
          const safeVal = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
          tabCells.set(`${rIdx + 1}:${c}`, { value: safeVal });
        });
      });
      cellsRoot.set(tabId, tabCells);
    }, 'forms-sync');

    this.saveSnapshot(sheetId, null, 'Forms sync');
  }
}
