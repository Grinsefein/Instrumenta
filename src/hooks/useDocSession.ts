import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { createWorkspaceSession, type WorkspaceSession } from '../lib/crdt/workspaceDoc';
import { getLocalUserProfile } from '../lib/userProfile';
import { apiFetch, authUserToProfile, clearSession, useAuth } from '../lib/auth';
import { useSnackbar } from '../components/expressive/SnackbarProvider';
import type {
  CommentAnchor,
  CommentThread,
  DocMeta,
  DocRole,
  DocSnapshot,
  PermissionEntry,
  SyncStatus,
  UserProfile,
} from '../lib/types';

export function useDocSession(docId: string) {
  const auth = useAuth();
  const { showSnackbar } = useSnackbar();
  const localUserRef = useRef<UserProfile>(getLocalUserProfile());
  const user = useMemo<UserProfile>(
    () => (auth.user ? authUserToProfile(auth.user) : localUserRef.current),
    [auth.user]
  );
  const token = auth.token ?? undefined;

  const [meta, setMeta] = useState<DocMeta | null>(null);
  const [role, setRole] = useState<DocRole>('viewer');
  const [roleConfirmed, setRoleConfirmed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [session, setSession] = useState<WorkspaceSession | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    connected: false,
    synced: false,
    offlineMode: false,
    reconnecting: true,
    saving: false,
    pendingUpdates: 0,
    syncState: 'reconnecting',
    lastSavedAt: null,
    error: null,
  });

  const [threads, setThreads] = useState<CommentThread[]>([]);
  const [versions, setVersions] = useState<DocSnapshot[]>([]);

  const loadComments = useCallback(async () => {
    try {
      const qs = user.email ? `?userEmail=${encodeURIComponent(user.email)}` : '';
      const res = await apiFetch(`/api/docs/${docId}/comments${qs}`);
      if (res.ok) {
        const data = (await res.json()) as { threads: CommentThread[] };
        setThreads(data.threads);
      }
    } catch {
      // Offline fallback: keep cached threads
    }
  }, [docId, user.email]);

  const loadVersions = useCallback(async () => {
    try {
      const qs = user.email ? `?userEmail=${encodeURIComponent(user.email)}` : '';
      const res = await apiFetch(`/api/docs/${docId}/versions${qs}`);
      if (res.ok) {
        const data = (await res.json()) as { versions: DocSnapshot[] };
        setVersions(data.versions);
      }
    } catch {
      // Offline fallback: keep cached versions
    }
  }, [docId, user.email]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setRoleConfirmed(false);
    setRole('viewer');
    setMeta(null);
    setError(null);

    const init = async () => {
      try {
        const res = await apiFetch(`/api/docs/${docId}?userEmail=${encodeURIComponent(user.email)}`);
        if (!res.ok) {
          throw new Error(
            res.status === 404
              ? 'Document not found'
              : res.status === 403
                ? 'You do not have permission to access this document'
                : 'Could not load document',
          );
        }
        const data = (await res.json()) as { doc: DocMeta; role: DocRole | 'none' };
        if (!active) return;
        if (data.role === 'none') {
          throw new Error('You do not have permission to access this document');
        }
        setMeta(data.doc);
        setRole(data.role);
        setRoleConfirmed(true);
        await Promise.all([loadComments(), loadVersions()]);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to open document');
      } finally {
        if (active) setLoading(false);
      }
    };
    init();

    return () => {
      active = false;
    };
  }, [docId, user.email, token, loadComments, loadVersions]);

  useEffect(() => {
    if (!meta || !roleConfirmed) return;
    const ws = createWorkspaceSession({
      docId,
      user,
      role,
      token,
      onStatus: setSyncStatus,
      onAuthError: clearSession,
    });
    setSession(ws);
    return () => {
      ws.destroy();
      setSession(null);
    };
    // Re-open WS session when docId, role, confirmation state, identity or auth token changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId, role, roleConfirmed, Boolean(meta), token, user.id, user.email, user.name]);

  const renameDoc = useCallback(
    async (title: string) => {
      const previousTitle = meta?.title;
      setMeta((prev) => (prev ? { ...prev, title } : prev));
      try {
        const res = await apiFetch(`/api/docs/${docId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, userEmail: user.email }),
        });
        if (res.ok) {
          const data = (await res.json()) as { doc: DocMeta };
          setMeta(data.doc);
        } else {
          if (previousTitle !== undefined) {
            setMeta((prev) => (prev ? { ...prev, title: previousTitle } : prev));
          }
          showSnackbar({ message: 'Could not rename document.', tone: 'error' });
        }
      } catch {
        // Keep optimistic title while offline
      }
    },
    [docId, meta?.title, user.email, showSnackbar]
  );

  const toggleStar = useCallback(async () => {
    if (!meta) return;
    const previous = meta.starred;
    const next = !previous;
    setMeta({ ...meta, starred: next });
    try {
      const res = await apiFetch(`/api/docs/${docId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ starred: next, userEmail: user.email }),
      });
      if (!res.ok) {
        setMeta((prev) => (prev ? { ...prev, starred: previous } : prev));
        showSnackbar({ message: 'Could not update star status.', tone: 'error' });
      }
    } catch {
      // Keep optimistic toggle while offline
    }
  }, [docId, meta, user.email, showSnackbar]);

  const saveShareSettings = useCallback(
    async (patch: {
      sharedWith?: PermissionEntry[];
      linkAccess?: 'restricted' | 'anyone';
      linkRole?: Exclude<DocRole, 'owner'>;
      linkExpiresAt?: number | null;
      disableDownloadCopyPrint?: boolean;
      securityRestrictions?: { disableViewerDownloadPrintCopy: boolean };
    }) => {
      try {
        const res = await apiFetch(`/api/docs/${docId}/permissions`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...patch, userEmail: user.email }),
        });
        if (res.ok) {
          const data = (await res.json()) as { doc: DocMeta };
          setMeta(data.doc);
        } else {
          showSnackbar({
            message:
              res.status === 403
                ? 'Insufficient permissions to change sharing settings.'
                : 'Could not update permissions.',
            tone: 'error',
          });
        }
      } catch {
        showSnackbar({ message: 'Could not reach the workspace server.', tone: 'error' });
      }
    },
    [docId, user.email, showSnackbar]
  );

  const savePermissions = useCallback(
    async (sharedWith: PermissionEntry[]) => saveShareSettings({ sharedWith }),
    [saveShareSettings]
  );

  const updateMetaLocal = useCallback((updated: DocMeta) => {
    setMeta(updated);
  }, []);

  const createComment = useCallback(
    async (
      body: string,
      anchorText: string,
      anchorRef?: string,
      anchor?: CommentAnchor,
      mentions?: string[],
    ) => {
      try {
        const res = await apiFetch(`/api/docs/${docId}/comments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            body,
            anchorText,
            anchorRef,
            anchor,
            mentions,
            authorName: user.name,
            authorEmail: user.email,
            authorColor: user.color,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { thread: CommentThread };
          setThreads((prev) => [data.thread, ...prev]);
        } else {
          showSnackbar({ message: 'Could not post comment.', tone: 'error' });
        }
      } catch {
        showSnackbar({ message: 'Could not reach the workspace server.', tone: 'error' });
      }
    },
    [docId, user, showSnackbar]
  );

  const replyComment = useCallback(
    async (threadId: string, body: string, mentions?: string[]) => {
      try {
        const res = await apiFetch(`/api/docs/${docId}/comments/${threadId}/replies`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            body,
            mentions,
            authorName: user.name,
            authorEmail: user.email,
            authorColor: user.color,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { thread: CommentThread };
          setThreads((prev) => prev.map((t) => (t.id === threadId ? data.thread : t)));
        } else {
          showSnackbar({ message: 'Could not post reply.', tone: 'error' });
        }
      } catch {
        showSnackbar({ message: 'Could not reach the workspace server.', tone: 'error' });
      }
    },
    [docId, user, showSnackbar]
  );

  const toggleCommentStatus = useCallback(
    async (threadId: string, status: 'open' | 'resolved') => {
      try {
        const res = await apiFetch(`/api/docs/${docId}/comments/${threadId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status, userEmail: user.email }),
        });
        if (res.ok) {
          const data = (await res.json()) as { thread: CommentThread };
          setThreads((prev) => prev.map((t) => (t.id === threadId ? data.thread : t)));
        } else {
          showSnackbar({ message: 'Could not update comment status.', tone: 'error' });
        }
      } catch {
        showSnackbar({ message: 'Could not reach the workspace server.', tone: 'error' });
      }
    },
    [docId, user.email, showSnackbar]
  );

  const saveNamedVersion = useCallback(
    async (name: string) => {
      try {
        const res = await apiFetch(`/api/docs/${docId}/versions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, actorName: user.name, userEmail: user.email }),
        });
        if (res.ok) {
          await loadVersions();
        } else {
          showSnackbar({ message: 'Could not save version.', tone: 'error' });
        }
      } catch {
        showSnackbar({ message: 'Could not reach the workspace server.', tone: 'error' });
      }
    },
    [docId, user.name, user.email, loadVersions, showSnackbar]
  );

  const previewVersion = useCallback(
    async (snapshotId: number): Promise<string> => {
      const qs = user.email ? `?userEmail=${encodeURIComponent(user.email)}` : '';
      const res = await apiFetch(`/api/docs/${docId}/versions/${snapshotId}/preview${qs}`);
      if (!res.ok) return 'Preview unavailable.';
      const data = (await res.json()) as { preview: string };
      return data.preview;
    },
    [docId, user.email]
  );

  const restoreVersion = useCallback(
    async (snapshotId: number) => {
      try {
        const res = await apiFetch(`/api/docs/${docId}/versions/${snapshotId}/restore`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ actorName: user.name, userEmail: user.email }),
        });
        if (res.ok) {
          await loadVersions();
        } else {
          showSnackbar({ message: 'Could not restore version.', tone: 'error' });
        }
      } catch {
        showSnackbar({ message: 'Could not reach the workspace server.', tone: 'error' });
      }
    },
    [docId, user.name, user.email, loadVersions, showSnackbar]
  );

  const toggleOffline = useCallback(() => {
    if (!session) return;
    session.setOfflineMode(!syncStatus.offlineMode);
  }, [session, syncStatus.offlineMode]);

  const retrySync = useCallback(() => {
    session?.retrySync();
  }, [session]);

  return {
    user,
    meta,
    role,
    roleConfirmed,
    setRole,
    loading,
    error,
    session,
    syncStatus,
    threads,
    versions,
    renameDoc,
    toggleStar,
    savePermissions,
    saveShareSettings,
    updateMetaLocal,
    createComment,
    replyComment,
    toggleCommentStatus,
    saveNamedVersion,
    previewVersion,
    restoreVersion,
    loadVersions,
    toggleOffline,
    retrySync,
  };
}
