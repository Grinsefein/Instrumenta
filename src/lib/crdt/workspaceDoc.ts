import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { IndexeddbPersistence } from 'y-indexeddb';
import type { AwarenessUser, DocRole, SyncBadgeState, SyncStatus, UserProfile } from '../types';

export interface AwarenessStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => AwarenessUser[];
  getClientId: () => number;
}

export interface WorkspaceSession {
  doc: Y.Doc;
  provider: WebsocketProvider;
  persistence: IndexeddbPersistence | null;
  awarenessStore: AwarenessStore;
  destroy: () => void;
  setOfflineMode: (offline: boolean) => void;
  retrySync: () => void;
  getPendingUpdates: () => number;
  updateSelection: (selection: AwarenessUser['selection']) => void;
}

function userIdentityKey(user: UserProfile): string {
  const email = (user.email || '').trim().toLowerCase();
  if (email) return `email:${email}`;
  if (user.id) return `id:${user.id}`;
  return `name:${(user.name || '').trim().toLowerCase()}`;
}

/**
 * Deduplicates multi-tab connections belonging to the same user (including self).
 * Prefers the entry that has an active cursor/selection so jumping targets a live tab.
 */
export function dedupeAwarenessUsers(
  rawUsers: AwarenessUser[],
  selfUser: UserProfile,
  selfClientId?: number,
): AwarenessUser[] {
  const selfKey = userIdentityKey(selfUser);
  const grouped = new Map<string, AwarenessUser>();
  const counts = new Map<string, number>();

  for (const entry of rawUsers) {
    const key = userIdentityKey(entry.user);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, entry);
      continue;
    }
    const existingHasSelection = Boolean(
      existing.selection?.cell || existing.selection?.slideId || existing.selection?.docPos !== undefined,
    );
    const candidateHasSelection = Boolean(
      entry.selection?.cell || entry.selection?.slideId || entry.selection?.docPos !== undefined,
    );
    const candidateIsSelfClient = selfClientId !== undefined && entry.clientId === selfClientId;
    if (
      (candidateHasSelection && !existingHasSelection) ||
      (candidateHasSelection === existingHasSelection && candidateIsSelfClient)
    ) {
      grouped.set(key, entry);
    }
  }

  return Array.from(grouped.entries()).map(([key, entry]) => ({
    ...entry,
    tabCount: counts.get(key) ?? 1,
    isSelf: key === selfKey,
  }));
}

export function createEmptyAwarenessStore(): AwarenessStore {
  const empty: AwarenessUser[] = [];
  return {
    subscribe: () => () => {},
    getSnapshot: () => empty,
    getClientId: () => -1,
  };
}

function pendingStorageKey(scopeKey: string, docId: string): string {
  return `workdesk_pending_updates_${scopeKey}_${docId}`;
}

function readStoredPending(key: string): number {
  try {
    const n = Number(localStorage.getItem(key) ?? '0');
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

function writeStoredPending(key: string, count: number): void {
  try {
    if (count <= 0) localStorage.removeItem(key);
    else localStorage.setItem(key, String(count));
  } catch {
    // ignore quota/storage errors
  }
}

export function resolveSyncBadgeState(input: {
  connected: boolean;
  offlineMode: boolean;
  saving: boolean;
  pendingUpdates: number;
}): SyncBadgeState {
  if (input.offlineMode) return 'offline';
  if (!input.connected) return 'reconnecting';
  if (input.saving || input.pendingUpdates > 0) return 'saving';
  return 'saved';
}

export function createWorkspaceSession(options: {
  docId: string;
  user: UserProfile;
  role: DocRole;
  /** Optional session JWT; sent as `?token=` on the WebSocket URL (browsers cannot set Authorization headers). */
  token?: string;
  onStatus: (status: SyncStatus) => void;
  onAuthError?: () => void;
}): WorkspaceSession {
  const { docId, user, role, token, onStatus, onAuthError } = options;
  const doc = new Y.Doc();

  const scopeKey = token && user.id ? user.id.replace(/[^a-zA-Z0-9_-]/g, '_') : 'demo';
  const pendingKey = pendingStorageKey(scopeKey, docId);

  let offlineMode = !navigator.onLine;
  let connected = false;
  let synced = false;
  let saving = false;
  let pendingUpdates = readStoredPending(pendingKey);
  let lastSavedAt: number | null = null;
  let lastError: string | null = null;
  let connectionErrors = 0;
  let authCheckInFlight = false;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let destroyed = false;

  const emitStatus = () => {
    if (destroyed) return;
    const reconnecting = !connected && !offlineMode;
    const snapshot: SyncStatus = {
      connected,
      synced,
      offlineMode,
      reconnecting,
      saving,
      pendingUpdates,
      syncState: resolveSyncBadgeState({ connected, offlineMode, saving, pendingUpdates }),
      lastSavedAt,
      error: lastError,
    };
    queueMicrotask(() => {
      if (!destroyed) onStatus(snapshot);
    });
  };

  // Offline persistence in IndexedDB scoped by authenticated account vs demo
  let persistence: IndexeddbPersistence | null = null;
  try {
    persistence = new IndexeddbPersistence(`workdesk_doc_${scopeKey}_${docId}`, doc);
    persistence.once('synced', () => {
      synced = true;
      if (lastSavedAt === null) lastSavedAt = Date.now();
      emitStatus();
    });
  } catch {
    persistence = null;
  }

  // Real-time Yjs WebSocket sync server on the same origin port
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.host}/ws/docs`;

  const provider = new WebsocketProvider(wsUrl, docId, doc, {
    connect: !offlineMode,
    params: {
      role,
      userEmail: user.email,
      userName: user.name,
      ...(token ? { token } : {}),
    },
  });

  provider.awareness.setLocalStateField('user', user);

  // External subscription store for Yjs Awareness so cursor/mouse updates
  // never trigger React Context / EditorShell / toolbar / menu re-renders.
  let awarenessSnapshot: AwarenessUser[] = [];
  const awarenessListeners = new Set<() => void>();
  let awarenessRaf: number | null = null;

  const computeAwarenessSnapshot = () => {
    const raw: AwarenessUser[] = [];
    provider.awareness.getStates().forEach((state, clientId) => {
      if (state.user) {
        raw.push({
          clientId,
          user: state.user as UserProfile,
          cursor: state.cursor,
          selection: state.selection as AwarenessUser['selection'],
          updatedAt: Date.now(),
        });
      }
    });
    awarenessSnapshot = raw;
  };

  const notifyAwarenessListeners = () => {
    if (destroyed) return;
    if (awarenessRaf !== null) return;
    awarenessRaf = window.requestAnimationFrame(() => {
      awarenessRaf = null;
      if (destroyed) return;
      computeAwarenessSnapshot();
      for (const listener of awarenessListeners) listener();
    });
  };

  const awarenessStore: AwarenessStore = {
    subscribe(listener) {
      awarenessListeners.add(listener);
      return () => {
        awarenessListeners.delete(listener);
      };
    },
    getSnapshot() {
      return awarenessSnapshot;
    },
    getClientId() {
      return provider.awareness.clientID;
    },
  };

  const handleStatus = (event: { status: string }) => {
    connected = event.status === 'connected';
    if (connected) {
      lastError = null;
      connectionErrors = 0;
      if (synced) {
        pendingUpdates = 0;
        writeStoredPending(pendingKey, 0);
        saving = false;
        lastSavedAt = Date.now();
      }
    }
    emitStatus();
  };

  const handleConnectionError = () => {
    connectionErrors += 1;
    lastError = 'Connection interrupted';
    emitStatus();
    if (token && !authCheckInFlight && connectionErrors >= 2) {
      authCheckInFlight = true;
      void fetch('/api/v1/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((res) => {
          if (res.status === 401) {
            onAuthError?.();
          }
        })
        .catch(() => {
          // Offline / network issue — keep retrying
        })
        .finally(() => {
          authCheckInFlight = false;
        });
    }
  };

  const handleSync = (isSynced: boolean) => {
    synced = isSynced;
    if (isSynced && connected) {
      pendingUpdates = 0;
      writeStoredPending(pendingKey, 0);
      saving = false;
      lastSavedAt = Date.now();
    }
    emitStatus();
  };

  const handleDocUpdate = (_update: Uint8Array, origin: unknown) => {
    // Ignore updates loaded from IndexedDB or received from remote WebSocket server
    const isRemoteOrHydration = origin === provider || origin === persistence;
    if (isRemoteOrHydration) {
      if (origin === provider) {
        lastSavedAt = Date.now();
      }
      return;
    }

    if (!connected || offlineMode) {
      pendingUpdates += 1;
      writeStoredPending(pendingKey, pendingUpdates);
      saving = false;
      lastSavedAt = Date.now();
      emitStatus();
      return;
    }

    saving = true;
    emitStatus();
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      if (connected && !offlineMode) {
        saving = false;
        pendingUpdates = 0;
        writeStoredPending(pendingKey, 0);
        lastSavedAt = Date.now();
      }
      emitStatus();
    }, 320);
  };

  const handleOnline = () => {
    offlineMode = false;
    provider.connect();
    emitStatus();
  };

  const handleOffline = () => {
    offlineMode = true;
    connected = false;
    provider.disconnect();
    emitStatus();
  };

  computeAwarenessSnapshot();
  provider.awareness.on('change', notifyAwarenessListeners);
  provider.on('status', handleStatus);
  provider.on('connection-error', handleConnectionError);
  provider.on('sync', handleSync);
  doc.on('update', handleDocUpdate);
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);

  emitStatus();

  return {
    doc,
    provider,
    persistence,
    awarenessStore,
    getPendingUpdates() {
      return pendingUpdates;
    },
    setOfflineMode(nextOffline: boolean) {
      offlineMode = nextOffline;
      if (offlineMode) {
        provider.disconnect();
        connected = false;
        saving = false;
      } else {
        provider.connect();
      }
      emitStatus();
    },
    retrySync() {
      if (offlineMode && navigator.onLine) {
        offlineMode = false;
      }
      lastError = null;
      provider.disconnect();
      provider.connect();
      emitStatus();
    },
    updateSelection(selection: AwarenessUser['selection']) {
      provider.awareness.setLocalStateField('selection', selection);
    },
    destroy() {
      destroyed = true;
      if (saveTimer) clearTimeout(saveTimer);
      if (awarenessRaf !== null) window.cancelAnimationFrame(awarenessRaf);
      awarenessListeners.clear();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      provider.awareness.off('change', notifyAwarenessListeners);
      provider.off('status', handleStatus);
      provider.off('connection-error', handleConnectionError);
      provider.off('sync', handleSync);
      doc.off('update', handleDocUpdate);
      provider.destroy();
      persistence?.destroy();
      doc.destroy();
    },
  };
}
