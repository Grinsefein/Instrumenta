import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { WebSocketServer, WebSocket } from 'ws';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as Y from 'yjs';
import { zipSync } from 'fflate';
import { WorkspaceStore } from './server/store';
import { isRoleAtLeast, isValidDocId } from './src/lib/security/sanitize';
import type { DocKind, DocRole, PermissionEntry } from './src/lib/types';

const PORT = Number(process.env.PORT ?? 3000);
const MAX_UPDATE_BYTES = 2 * 1024 * 1024; // 2 MB update cap
const MAX_MSGS_PER_SEC = 60;

const MSG_SYNC = 0;
const MSG_AWARENESS = 1;

const app = express();
app.use(express.json({ limit: '4mb' }));

const store = new WorkspaceStore();

// Per-doc awareness + connected sockets room management
interface Room {
  docId: string;
  doc: Y.Doc;
  awareness: awarenessProtocol.Awareness;
  conns: Map<WebSocket, { clientIds: Set<number>; role: DocRole; userEmail: string; userName: string }>;
}

const rooms = new Map<string, Room>();

function sendBinary(ws: WebSocket, message: Uint8Array) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(message, (err) => {
      if (err) {
        ws.close();
      }
    });
  }
}

function getOrCreateRoom(docId: string): Room {
  const existing = rooms.get(docId);
  if (existing) return existing;

  const doc = store.getYDoc(docId);
  const awareness = new awarenessProtocol.Awareness(doc);
  awareness.setLocalState(null);

  const room: Room = {
    docId,
    doc,
    awareness,
    conns: new Map(),
  };

  doc.on('update', (update: Uint8Array, origin: unknown) => {
    // Broadcast update to all clients in room
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MSG_SYNC);
    syncProtocol.writeUpdate(encoder, update);
    const message = encoding.toUint8Array(encoder);
    for (const [conn] of room.conns) {
      if (conn !== origin) {
        sendBinary(conn, message);
      }
    }
    // Persist update in WAL store
    const originMeta = origin && typeof origin === 'object' && 'userName' in origin
      ? String((origin as { userName: string }).userName)
      : 'server';
    store.appendUpdate(docId, update, originMeta);
  });

  awareness.on('update', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
    const changed = added.concat(updated, removed);
    if (origin && origin instanceof WebSocket) {
      const info = room.conns.get(origin);
      if (info) {
        for (const id of added) info.clientIds.add(id);
        for (const id of removed) info.clientIds.delete(id);
      }
    }
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MSG_AWARENESS);
    encoding.writeVarUint8Array(encoder, awarenessProtocol.encodeAwarenessUpdate(awareness, changed));
    const message = encoding.toUint8Array(encoder);
    for (const [conn] of room.conns) {
      if (conn !== origin) {
        sendBinary(conn, message);
      }
    }
  });

  rooms.set(docId, room);
  return room;
}

// --- REST API ---
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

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

app.get('/api/docs', (req, res) => {
  const kind = typeof req.query.kind === 'string' ? req.query.kind : undefined;
  const search = typeof req.query.q === 'string' ? req.query.q.toLowerCase().trim() : '';
  const includeTrashed = req.query.trashed === '1';

  let docs = store.listDocs();
  if (!includeTrashed) docs = docs.filter((d) => !d.trashed);
  if (kind && ['doc', 'sheet', 'slide'].includes(kind)) {
    docs = docs.filter((d) => d.kind === kind);
  }
  if (search) {
    docs = docs.filter(
      (d) =>
        d.title.toLowerCase().includes(search) ||
        d.ownerName.toLowerCase().includes(search)
    );
  }
  res.json({ docs });
});

app.post('/api/docs', (req, res) => {
  const { kind, title, ownerName, ownerEmail, templateId } = req.body ?? {};
  if (!['doc', 'sheet', 'slide'].includes(kind)) {
    res.status(400).json({ error: 'Invalid document kind' });
    return;
  }
  const safeTitle = typeof title === 'string' && title.trim() ? title.trim().slice(0, 140) : `Untitled ${kind}`;
  const meta = store.createDoc({
    kind: kind as DocKind,
    title: safeTitle,
    ownerName: typeof ownerName === 'string' ? ownerName.slice(0, 80) : 'Paul Rheinert',
    ownerEmail: typeof ownerEmail === 'string' ? ownerEmail.slice(0, 120) : 'paul@workdesk.app',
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
  const email = typeof req.query.userEmail === 'string' ? req.query.userEmail : '';
  const role = store.getRoleForUser(id, email);
  res.json({ doc, role });
});

app.patch('/api/docs/:id', (req, res) => {
  const { id } = req.params;
  if (!isValidDocId(id)) {
    res.status(400).json({ error: 'Invalid document id' });
    return;
  }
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
  if (!isValidDocId(id)) {
    res.status(400).json({ error: 'Invalid document id' });
    return;
  }
  const ok = store.deleteDocPermanent(id);
  if (!ok) {
    res.status(404).json({ error: 'Document not found' });
    return;
  }
  const room = rooms.get(id);
  if (room) {
    for (const [ws] of room.conns) ws.close();
    rooms.delete(id);
  }
  res.json({ ok: true });
});

app.post('/api/docs/:id/duplicate', (req, res) => {
  const { id } = req.params;
  if (!isValidDocId(id)) {
    res.status(400).json({ error: 'Invalid document id' });
    return;
  }
  const { actorName, actorEmail } = req.body ?? {};
  const copy = store.duplicateDoc(
    id,
    typeof actorName === 'string' ? actorName : 'Paul Rheinert',
    typeof actorEmail === 'string' ? actorEmail : 'paul@workdesk.app'
  );
  if (!copy) {
    res.status(404).json({ error: 'Document not found' });
    return;
  }
  res.status(201).json({ doc: copy });
});

app.put('/api/docs/:id/permissions', (req, res) => {
  const { id } = req.params;
  if (!isValidDocId(id)) {
    res.status(400).json({ error: 'Invalid document id' });
    return;
  }
  const { sharedWith } = req.body ?? {};
  if (!Array.isArray(sharedWith)) {
    res.status(400).json({ error: 'sharedWith must be an array' });
    return;
  }
  const sanitized: PermissionEntry[] = sharedWith
    .filter((p) => p && typeof p.email === 'string' && ['owner', 'editor', 'commenter', 'viewer'].includes(p.role))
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
  res.json({ doc: updated });
});

// Versions / Snapshots
app.get('/api/docs/:id/versions', (req, res) => {
  const { id } = req.params;
  if (!isValidDocId(id)) {
    res.status(400).json({ error: 'Invalid document id' });
    return;
  }
  const versions = store.listSnapshots(id);
  res.json({ versions });
});

app.post('/api/docs/:id/versions', (req, res) => {
  const { id } = req.params;
  if (!isValidDocId(id)) {
    res.status(400).json({ error: 'Invalid document id' });
    return;
  }
  const { name, createdBy } = req.body ?? {};
  const snap = store.saveSnapshot(
    id,
    typeof name === 'string' && name.trim() ? name.trim().slice(0, 100) : null,
    typeof createdBy === 'string' ? createdBy.slice(0, 80) : 'Paul Rheinert'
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
  const preview = store.getSnapshotContent(id, Number(snapshotId));
  if (!preview) {
    res.status(404).json({ error: 'Snapshot not found' });
    return;
  }
  res.json(preview);
});

app.post('/api/docs/:id/versions/:snapshotId/restore', (req, res) => {
  const { id, snapshotId } = req.params;
  if (!isValidDocId(id)) {
    res.status(400).json({ error: 'Invalid document id' });
    return;
  }
  const { actorName } = req.body ?? {};
  const result = store.restoreSnapshot(id, Number(snapshotId), typeof actorName === 'string' ? actorName : 'Paul Rheinert');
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
  res.json({ threads: store.listComments(id) });
});

app.post('/api/docs/:id/comments', (req, res) => {
  const { id } = req.params;
  if (!isValidDocId(id)) {
    res.status(400).json({ error: 'Invalid document id' });
    return;
  }
  const { anchorText, anchorRef, authorName, authorEmail, authorColor, body } = req.body ?? {};
  if (typeof body !== 'string' || !body.trim()) {
    res.status(400).json({ error: 'Comment body is required' });
    return;
  }
  const thread = store.createCommentThread({
    docId: id,
    anchorText: typeof anchorText === 'string' ? anchorText : '',
    anchorRef: typeof anchorRef === 'string' ? anchorRef : undefined,
    authorName: typeof authorName === 'string' ? authorName.slice(0, 80) : 'Anonymous',
    authorEmail: typeof authorEmail === 'string' ? authorEmail.slice(0, 120) : '',
    authorColor: typeof authorColor === 'string' ? authorColor.slice(0, 24) : '#1A73E8',
    body: body.slice(0, 2000),
  });
  if (!thread) {
    res.status(404).json({ error: 'Document not found' });
    return;
  }
  res.status(201).json({ thread });
});

app.post('/api/docs/:id/comments/:threadId/replies', (req, res) => {
  const { threadId } = req.params;
  const { authorName, authorEmail, authorColor, body } = req.body ?? {};
  if (typeof body !== 'string' || !body.trim()) {
    res.status(400).json({ error: 'Reply body is required' });
    return;
  }
  const thread = store.addCommentReply(threadId, {
    authorName: typeof authorName === 'string' ? authorName.slice(0, 80) : 'Anonymous',
    authorEmail: typeof authorEmail === 'string' ? authorEmail.slice(0, 120) : '',
    authorColor: typeof authorColor === 'string' ? authorColor.slice(0, 24) : '#1A73E8',
    body: body.slice(0, 2000),
  });
  if (!thread) {
    res.status(404).json({ error: 'Thread not found' });
    return;
  }
  res.status(201).json({ thread });
});

app.patch('/api/docs/:id/comments/:threadId', (req, res) => {
  const { threadId } = req.params;
  const { status } = req.body ?? {};
  if (status !== 'open' && status !== 'resolved') {
    res.status(400).json({ error: 'Invalid status' });
    return;
  }
  const thread = store.updateCommentStatus(threadId, status);
  if (!thread) {
    res.status(404).json({ error: 'Thread not found' });
    return;
  }
  res.json({ thread });
});

// --- HTTP + WebSocket Server ---
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
  if (!url.pathname.startsWith('/ws/docs/')) {
    if (url.pathname.startsWith('/ws/')) {
      socket.destroy();
    }
    return;
  }
  const docId = decodeURIComponent(url.pathname.slice('/ws/docs/'.length)).split('/')[0];
  if (!isValidDocId(docId) || !store.getDocMeta(docId)) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit('connection', ws, request, docId, url.searchParams);
  });
});

wss.on('connection', (ws: WebSocket, _req: http.IncomingMessage, docId: string, params: URLSearchParams) => {
  const userEmail = params.get('userEmail') ?? '';
  const userName = params.get('userName') ?? 'Collaborator';
  const requestedRole = params.get('role') ?? '';
  const serverRole = store.getRoleForUser(docId, userEmail);
  // Allow client to self-downgrade role for previewing Viewer/Commenter mode, never elevate
  const role: DocRole =
    ['viewer', 'commenter', 'editor', 'owner'].includes(requestedRole) &&
    !isRoleAtLeast(requestedRole, serverRole)
      ? (requestedRole as DocRole)
      : serverRole;

  const room = getOrCreateRoom(docId);
  room.conns.set(ws, { clientIds: new Set(), role, userEmail, userName });

  // Send sync step 1
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, MSG_SYNC);
  syncProtocol.writeSyncStep1(encoder, room.doc);
  sendBinary(ws, encoding.toUint8Array(encoder));

  // Send existing awareness states
  const awarenessStates = room.awareness.getStates();
  if (awarenessStates.size > 0) {
    const awEncoder = encoding.createEncoder();
    encoding.writeVarUint(awEncoder, MSG_AWARENESS);
    encoding.writeVarUint8Array(
      awEncoder,
      awarenessProtocol.encodeAwarenessUpdate(room.awareness, Array.from(awarenessStates.keys()))
    );
    sendBinary(ws, encoding.toUint8Array(awEncoder));
  }

  // Simple per-connection rate limiter
  let windowStart = Date.now();
  let windowCount = 0;

  ws.on('message', (raw: Buffer | ArrayBuffer | Buffer[]) => {
    const now = Date.now();
    if (now - windowStart > 1000) {
      windowStart = now;
      windowCount = 0;
    }
    windowCount++;
    if (windowCount > MAX_MSGS_PER_SEC) return;

    const bytes = raw instanceof Buffer
      ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
      : raw instanceof ArrayBuffer
        ? new Uint8Array(raw)
        : Array.isArray(raw)
          ? new Uint8Array(Buffer.concat(raw))
          : new Uint8Array(raw);

    if (bytes.byteLength > MAX_UPDATE_BYTES) {
      return; // Reject oversized updates (>2 MB)
    }

    try {
      const decoder = decoding.createDecoder(bytes);
      const messageType = decoding.readVarUint(decoder);

      if (messageType === MSG_SYNC) {
        const peekDecoder = decoding.createDecoder(bytes);
        decoding.readVarUint(peekDecoder);
        const syncMsgType = decoding.readVarUint(peekDecoder);

        // Enforce role check on every content write message
        const isWrite = syncMsgType === syncProtocol.messageYjsSyncStep2 || syncMsgType === syncProtocol.messageYjsUpdate;
        if (isWrite && !isRoleAtLeast(role, 'editor')) {
          return;
        }

        const replyEncoder = encoding.createEncoder();
        encoding.writeVarUint(replyEncoder, MSG_SYNC);
        syncProtocol.readSyncMessage(decoder, replyEncoder, room.doc, { ws, userName });
        if (encoding.length(replyEncoder) > 1) {
          sendBinary(ws, encoding.toUint8Array(replyEncoder));
        }
      } else if (messageType === MSG_AWARENESS) {
        const update = decoding.readVarUint8Array(decoder);
        if (update.byteLength <= 16384) {
          awarenessProtocol.applyAwarenessUpdate(room.awareness, update, ws);
        }
      }
    } catch {
      // Ignore malformed binary frame gracefully without crashing server
    }
  });

  ws.on('close', () => {
    const info = room.conns.get(ws);
    if (info) {
      room.conns.delete(ws);
      awarenessProtocol.removeAwarenessStates(room.awareness, Array.from(info.clientIds), null);
    }
    if (room.conns.size === 0) {
      store.flushToDisk();
    }
  });
});

// Mount Vite in dev or static dist/ in production
async function start() {
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve('dist/index.html'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server },
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Workdesk server running at http://localhost:${PORT}`);
  });
}

process.on('SIGTERM', () => {
  store.flushToDisk();
  process.exit(0);
});
process.on('SIGINT', () => {
  store.flushToDisk();
  process.exit(0);
});

start();
