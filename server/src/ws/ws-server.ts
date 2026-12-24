import type http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import type * as Y from 'yjs';
import type { DocRole, EffectiveDocRole } from '../../../src/lib/types.ts';
import { isRoleAtLeast, isValidDocId } from '../../../src/lib/security/sanitize.ts';
import { extractBearerToken, type AuthService, type UserRepository } from '../shared/index.ts';
import type { WorkspaceStore } from '../store.ts';
import {
  resolveDocRole,
  resolveSuppliedIdentity,
  syntheticUserEmail,
  type Identity,
} from '../middleware/identity.ts';
import {
  captureProtectionSnapshots,
  enforceProtectedRangesAfterUpdate,
} from './protectedRangesGuard.ts';

const MAX_UPDATE_BYTES = 2 * 1024 * 1024; // 2 MB update cap
const MAX_MSGS_PER_SEC = 60;

const MSG_SYNC = 0;
const MSG_AWARENESS = 1;

interface RoomConnection {
  clientIds: Set<number>;
  role: DocRole;
  userEmail: string;
  userName: string;
  identity: Identity;
}

interface Room {
  docId: string;
  doc: Y.Doc;
  awareness: awarenessProtocol.Awareness;
  conns: Map<WebSocket, RoomConnection>;
  onDocUpdate: (update: Uint8Array, origin: unknown) => void;
  onAwarenessUpdate: (
    changes: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ) => void;
  evictTimer?: NodeJS.Timeout;
}

const EMPTY_ROOM_TTL_MS = 5 * 60 * 1000;

export interface WsHubOptions {
  server: http.Server;
  store: WorkspaceStore;
  authService: AuthService;
  users: UserRepository;
}

export interface WsHub {
  closeRoom: (docId: string) => void;
  close: () => void;
}

function sendBinary(ws: WebSocket, message: Uint8Array) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(message, (err) => {
      if (err) {
        ws.close();
      }
    });
  }
}

export function createWsHub(options: WsHubOptions): WsHub {
  const { server, store, authService, users } = options;
  const rooms = new Map<string, Room>();
  const wss = new WebSocketServer({ noServer: true });

  function getOrCreateRoom(docId: string): Room {
    const existing = rooms.get(docId);
    if (existing) {
      if (existing.evictTimer) {
        clearTimeout(existing.evictTimer);
        existing.evictTimer = undefined;
      }
      return existing;
    }

    const doc = store.getYDoc(docId);
    const awareness = new awarenessProtocol.Awareness(doc);
    awareness.setLocalState(null);

    const onDocUpdate = (update: Uint8Array, origin: unknown) => {
      const originWs =
        origin instanceof WebSocket
          ? origin
          : origin && typeof origin === 'object' && 'ws' in origin
            ? (origin as { ws: WebSocket }).ws
            : null;
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MSG_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      const message = encoding.toUint8Array(encoder);
      for (const [conn] of room.conns) {
        if (conn !== originWs) {
          sendBinary(conn, message);
        }
      }
      let originMeta = 'server';
      if (origin && typeof origin === 'object' && 'userName' in origin) {
        originMeta = String((origin as { userName: unknown }).userName);
      } else if (originWs) {
        originMeta = room.conns.get(originWs)?.userName ?? 'server';
      }
      store.appendUpdate(docId, update, originMeta);
    };

    const onAwarenessUpdate = (
      { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
      origin: unknown,
    ) => {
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
      encoding.writeVarUint8Array(
        encoder,
        awarenessProtocol.encodeAwarenessUpdate(awareness, changed),
      );
      const message = encoding.toUint8Array(encoder);
      for (const [conn] of room.conns) {
        if (conn !== origin) {
          sendBinary(conn, message);
        }
      }
    };

    const room: Room = { docId, doc, awareness, conns: new Map(), onDocUpdate, onAwarenessUpdate };
    doc.on('update', onDocUpdate);
    awareness.on('update', onAwarenessUpdate);

    rooms.set(docId, room);
    return room;
  }

  server.on('upgrade', (request, socket, head) => {
    let url: URL;
    let docId: string;
    try {
      url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
      if (!url.pathname.startsWith('/ws/docs/')) {
        if (url.pathname.startsWith('/ws/')) {
          socket.destroy();
        }
        return;
      }
      docId = decodeURIComponent(url.pathname.slice('/ws/docs/'.length)).split('/')[0];
    } catch {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      socket.destroy();
      return;
    }
    if (!isValidDocId(docId) || !store.getDocMeta(docId)) {
      socket.destroy();
      return;
    }
    const token = extractBearerToken(
      {
        headers: request.headers as Record<string, unknown>,
        query: { token: url.searchParams.get('token') ?? undefined },
      },
      true,
    );

    void (async () => {
      let identity: Identity;
      if (token) {
        try {
          const user = await authService.authenticateToken(token);
          const dto = {
            id: user.id,
            email: user.email,
            username: user.username,
            name: user.name,
            role: user.role,
          };
          identity = {
            kind: 'authenticated',
            email: syntheticUserEmail(dto),
            name: dto.name,
            isAuthenticated: true,
            user: dto,
          };
        } catch {
          socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
          socket.destroy();
          return;
        }
      } else {
        identity = resolveSuppliedIdentity(
          url.searchParams.get('userEmail'),
          url.searchParams.get('userName'),
          users,
        );
      }

      const serverRole = resolveDocRole(store, users, docId, identity);
      if (!isRoleAtLeast(serverRole, 'viewer')) {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, docId, url.searchParams, identity, serverRole);
      });
    })();
  });

  wss.on(
    'connection',
    ((
      ws: WebSocket,
      _req: http.IncomingMessage,
      docId: string,
      params: URLSearchParams,
      identity: Identity,
      serverRole: EffectiveDocRole,
    ) => {
      if (!isRoleAtLeast(serverRole, 'viewer')) {
        ws.close(1008, 'Forbidden');
        return;
      }
      const requestedRole = params.get('role') ?? '';
      // Allow client to self-downgrade role for previewing Viewer/Commenter mode, never elevate
      const role: DocRole =
        ['viewer', 'commenter', 'editor', 'owner'].includes(requestedRole) &&
        !isRoleAtLeast(requestedRole, serverRole)
          ? (requestedRole as DocRole)
          : (serverRole as DocRole);

      const room = getOrCreateRoom(docId);
      room.conns.set(ws, {
        clientIds: new Set(),
        role,
        userEmail: identity.email,
        userName: identity.name,
        identity,
      });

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
          awarenessProtocol.encodeAwarenessUpdate(room.awareness, Array.from(awarenessStates.keys())),
        );
        sendBinary(ws, encoding.toUint8Array(awEncoder));
      }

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

        const bytes =
          raw instanceof Buffer
            ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
            : raw instanceof ArrayBuffer
              ? new Uint8Array(raw)
              : Array.isArray(raw)
                ? new Uint8Array(Buffer.concat(raw))
                : new Uint8Array(raw);

        if (bytes.byteLength > MAX_UPDATE_BYTES) {
          return;
        }

        try {
          const decoder = decoding.createDecoder(bytes);
          const messageType = decoding.readVarUint(decoder);

          if (messageType === MSG_SYNC) {
            const peekDecoder = decoding.createDecoder(bytes);
            decoding.readVarUint(peekDecoder);
            const syncMsgType = decoding.readVarUint(peekDecoder);

            const isWrite =
              syncMsgType === syncProtocol.messageYjsSyncStep2 ||
              syncMsgType === syncProtocol.messageYjsUpdate;
            if (isWrite && !isRoleAtLeast(role, 'editor')) {
              return;
            }

            const protectionSnaps = isWrite && !isRoleAtLeast(role, 'owner')
              ? captureProtectionSnapshots(room.doc)
              : null;

            const replyEncoder = encoding.createEncoder();
            encoding.writeVarUint(replyEncoder, MSG_SYNC);
            syncProtocol.readSyncMessage(decoder, replyEncoder, room.doc, {
              ws,
              userName: identity.name,
            });

            if (protectionSnaps && protectionSnaps.size > 0) {
              const enforcement = enforceProtectedRangesAfterUpdate(room.doc, protectionSnaps, {
                email: identity.email,
                role,
              });
              if (enforcement.rejectedCount > 0 && enforcement.correctionUpdate) {
                const fixEncoder = encoding.createEncoder();
                encoding.writeVarUint(fixEncoder, MSG_SYNC);
                syncProtocol.writeUpdate(fixEncoder, enforcement.correctionUpdate);
                sendBinary(ws, encoding.toUint8Array(fixEncoder));
              }
            }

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
          // Ignore malformed binary frames gracefully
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
          if (room.evictTimer) clearTimeout(room.evictTimer);
          room.evictTimer = setTimeout(() => {
            if (room.conns.size === 0 && rooms.get(docId) === room) {
              room.doc.off('update', room.onDocUpdate);
              room.awareness.off('update', room.onAwarenessUpdate);
              room.awareness.destroy();
              rooms.delete(docId);
            }
          }, EMPTY_ROOM_TTL_MS);
          room.evictTimer.unref?.();
        }
      });
    }) as any,
  );

  return {
    closeRoom(docId: string) {
      const room = rooms.get(docId);
      if (room) {
        if (room.evictTimer) clearTimeout(room.evictTimer);
        room.doc.off('update', room.onDocUpdate);
        room.awareness.off('update', room.onAwarenessUpdate);
        for (const [ws] of room.conns) ws.terminate();
        room.awareness.destroy();
        rooms.delete(docId);
      }
    },
    close() {
      for (const room of rooms.values()) {
        if (room.evictTimer) clearTimeout(room.evictTimer);
        room.doc.off('update', room.onDocUpdate);
        room.awareness.off('update', room.onAwarenessUpdate);
        for (const [ws] of room.conns) ws.terminate();
        room.awareness.destroy();
      }
      rooms.clear();
      wss.close();
    },
  };
}
