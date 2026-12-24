import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { IndexeddbPersistence } from 'y-indexeddb';
import type { AwarenessUser, DocRole, SyncStatus, UserProfile } from '../types';

export interface WorkspaceSession {
  doc: Y.Doc;
  provider: WebsocketProvider;
  persistence: IndexeddbPersistence | null;
  destroy: () => void;
  setOfflineMode: (offline: boolean) => void;
  updateSelection: (selection: AwarenessUser['selection']) => void;
}

export function createWorkspaceSession(options: {
  docId: string;
  user: UserProfile;
  role: DocRole;
  /** Optional session JWT; sent as `?token=` on the WebSocket URL (browsers cannot set Authorization headers). */
  token?: string;
  onStatus: (status: SyncStatus) => void;
  onAwareness: (users: AwarenessUser[]) => void;
  onAuthError?: () => void;
}): WorkspaceSession {
  const { docId, user, role, token, onStatus, onAwareness, onAuthError } = options;
  const doc = new Y.Doc();

  let offlineMode = !navigator.onLine;
  let connected = false;
  let synced = false;
  let lastSavedAt: number | null = null;
  let lastError: string | null = null;
  let connectionErrors = 0;
  let authCheckInFlight = false;

  const emitStatus = () => {
    const snapshot: SyncStatus = {
      connected,
      synced,
      offlineMode,
      reconnecting: !connected && !offlineMode,
      lastSavedAt,
      error: lastError,
    };
    queueMicrotask(() => onStatus(snapshot));
  };

  // Offline persistence in IndexedDB scoped by authenticated account vs demo
  const scopeKey = token && user.id ? user.id.replace(/[^a-zA-Z0-9_-]/g, '_') : 'demo';
  let persistence: IndexeddbPersistence | null = null;
  try {
    persistence = new IndexeddbPersistence(`workdesk_doc_${scopeKey}_${docId}`, doc);
    persistence.once('synced', () => {
      synced = true;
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

  const handleAwarenessChange = () => {
    const users: AwarenessUser[] = [];
    provider.awareness.getStates().forEach((state, clientId) => {
      if (state.user) {
        users.push({
          clientId,
          user: state.user as UserProfile,
          cursor: state.cursor,
          selection: state.selection as AwarenessUser['selection'],
        });
      }
    });
    queueMicrotask(() => onAwareness(users));
  };

  const handleStatus = (event: { status: string }) => {
    connected = event.status === 'connected';
    if (connected) {
      lastError = null;
      connectionErrors = 0;
      lastSavedAt = Date.now();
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
    if (isSynced) lastSavedAt = Date.now();
    emitStatus();
  };

  const handleDocUpdate = () => {
    lastSavedAt = Date.now();
    emitStatus();
  };

  const handleOnline = () => {
    if (!offlineMode) return;
    offlineMode = false;
    provider.connect();
    emitStatus();
  };

  const handleOffline = () => {
    offlineMode = true;
    provider.disconnect();
    emitStatus();
  };

  provider.awareness.on('change', handleAwarenessChange);
  provider.on('status', handleStatus);
  provider.on('connection-error', handleConnectionError);
  provider.on('sync', handleSync);
  doc.on('update', handleDocUpdate);
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);

  emitStatus();
  handleAwarenessChange();

  return {
    doc,
    provider,
    persistence,
    setOfflineMode(nextOffline: boolean) {
      offlineMode = nextOffline;
      if (offlineMode) {
        provider.disconnect();
        connected = false;
      } else {
        provider.connect();
      }
      emitStatus();
    },
    updateSelection(selection: AwarenessUser['selection']) {
      provider.awareness.setLocalStateField('selection', selection);
    },
    destroy() {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      provider.awareness.off('change', handleAwarenessChange);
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
