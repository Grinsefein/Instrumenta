import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { createWorkspaceSession, type WorkspaceSession } from '../lib/crdt/workspaceDoc';
import { getLocalUserProfile } from '../lib/userProfile';
import { apiFetch, authUserToProfile, useAuth } from '../lib/auth';
import type {
  AwarenessUser,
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
  const localUserRef = useRef<UserProfile>(getLocalUserProfile());
  const user = useMemo<UserProfile>(
    () => (auth.user ? authUserToProfile(auth.user) : localUserRef.current),
    [auth.user]
  );
  const token = auth.token ?? undefined;

  const [meta, setMeta] = useState<DocMeta | null>(null);
  const [role, setRole] = useState<DocRole>('editor');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [session, setSession] = useState<WorkspaceSession | null>(null);
  const [awarenessUsers, setAwarenessUsers] = useState<AwarenessUser[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    connected: false,
    synced: false,
    offlineMode: false,
    reconnecting: true,
    lastSavedAt: null,
    error: null,
  });

  const [threads, setThreads] = useState<CommentThread[]>([]);
  const [versions, setVersions] = useState<DocSnapshot[]>([]);

  const loadComments = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/docs/${docId}/comments`);
      if (res.ok) {
        const data = (await res.json()) as { threads: CommentThread[] };
        setThreads(data.threads);
      }
    } catch {
      // Offline fallback: keep cached threads
    }
  }, [docId]);

  const loadVersions = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/docs/${docId}/versions`);
      if (res.ok) {
        const data = (await res.json()) as { versions: DocSnapshot[] };
        setVersions(data.versions);
      }
    } catch {
      // Offline fallback: keep cached versions
    }
  }, [docId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const init = async () => {
      try {
        const res = await apiFetch(`/api/docs/${docId}?userEmail=${encodeURIComponent(user.email)}`);
        if (!res.ok) {
          throw new Error(res.status === 404 ? 'Document not found' : 'Could not load document');
        }
        const data = (await res.json()) as { doc: DocMeta; role: DocRole };
        if (!active) return;
        setMeta(data.doc);
        setRole(data.role);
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
    if (!meta) return;
    const ws = createWorkspaceSession({
      docId,
      user,
      role,
      token,
      onStatus: setSyncStatus,
      onAwareness: setAwarenessUsers,
    });
    setSession(ws);
    return () => {
      ws.destroy();
      setSession(null);
    };
    // Re-open WS session when docId, role, identity or auth token changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId, role, Boolean(meta), token, user.id, user.email, user.name]);

  const renameDoc = useCallback(
    async (title: string) => {
      setMeta((prev) => (prev ? { ...prev, title } : prev));
      try {
        const res = await apiFetch(`/api/docs/${docId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title }),
        });
        if (res.ok) {
          const data = (await res.json()) as { doc: DocMeta };
          setMeta(data.doc);
        }
      } catch {
        // Keep optimistic title while offline
      }
    },
    [docId]
  );

  const toggleStar = useCallback(async () => {
    if (!meta) return;
    const next = !meta.starred;
    setMeta({ ...meta, starred: next });
    try {
      await apiFetch(`/api/docs/${docId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ starred: next }),
      });
    } catch {
      // Keep optimistic toggle while offline
    }
  }, [docId, meta]);

  const savePermissions = useCallback(
    async (sharedWith: PermissionEntry[]) => {
      const res = await apiFetch(`/api/docs/${docId}/permissions`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sharedWith }),
      });
      if (res.ok) {
        const data = (await res.json()) as { doc: DocMeta };
        setMeta(data.doc);
      }
    },
    [docId]
  );

  const createComment = useCallback(
    async (body: string, anchorText: string, anchorRef?: string) => {
      const res = await apiFetch(`/api/docs/${docId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body,
          anchorText,
          anchorRef,
          authorName: user.name,
          authorEmail: user.email,
          authorColor: user.color,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { thread: CommentThread };
        setThreads((prev) => [data.thread, ...prev]);
      }
    },
    [docId, user]
  );

  const replyComment = useCallback(
    async (threadId: string, body: string) => {
      const res = await apiFetch(`/api/docs/${docId}/comments/${threadId}/replies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body,
          authorName: user.name,
          authorEmail: user.email,
          authorColor: user.color,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { thread: CommentThread };
        setThreads((prev) => prev.map((t) => (t.id === threadId ? data.thread : t)));
      }
    },
    [docId, user]
  );

  const toggleCommentStatus = useCallback(
    async (threadId: string, status: 'open' | 'resolved') => {
      const res = await apiFetch(`/api/docs/${docId}/comments/${threadId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        const data = (await res.json()) as { thread: CommentThread };
        setThreads((prev) => prev.map((t) => (t.id === threadId ? data.thread : t)));
      }
    },
    [docId]
  );

  const saveNamedVersion = useCallback(
    async (name: string) => {
      const res = await apiFetch(`/api/docs/${docId}/versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, createdBy: user.name }),
      });
      if (res.ok) {
        await loadVersions();
      }
    },
    [docId, user.name, loadVersions]
  );

  const previewVersion = useCallback(
    async (snapshotId: number): Promise<string> => {
      const res = await apiFetch(`/api/docs/${docId}/versions/${snapshotId}/preview`);
      if (!res.ok) return 'Preview unavailable.';
      const data = (await res.json()) as { preview: string };
      return data.preview;
    },
    [docId]
  );

  const restoreVersion = useCallback(
    async (snapshotId: number) => {
      const res = await apiFetch(`/api/docs/${docId}/versions/${snapshotId}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actorName: user.name }),
      });
      if (res.ok) {
        await loadVersions();
      }
    },
    [docId, user.name, loadVersions]
  );

  const toggleOffline = useCallback(() => {
    if (!session) return;
    session.setOfflineMode(!syncStatus.offlineMode);
  }, [session, syncStatus.offlineMode]);

  return {
    user,
    meta,
    role,
    setRole,
    loading,
    error,
    session,
    awarenessUsers,
    syncStatus,
    threads,
    versions,
    renameDoc,
    toggleStar,
    savePermissions,
    createComment,
    replyComment,
    toggleCommentStatus,
    saveNamedVersion,
    previewVersion,
    restoreVersion,
    loadVersions,
    toggleOffline,
  };
}
