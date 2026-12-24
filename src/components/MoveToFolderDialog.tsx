import { useEffect, useMemo, useRef, useState } from 'react';
import { Folder, FolderPlus, Home, X, Check, ChevronRight } from 'lucide-react';
import type { DocMeta, FolderMeta } from '../lib/types';
import { apiFetch } from '../lib/auth';

interface MoveToFolderDialogProps {
  open: boolean;
  doc: DocMeta;
  onClose: () => void;
  onMoved: (updated: DocMeta) => void;
}

export function MoveToFolderDialog({ open, doc, onClose, onMoved }: MoveToFolderDialogProps) {
  const [folders, setFolders] = useState<FolderMeta[]>([]);
  const [loading, setLoading] = useState(false);
  const [currentParentId, setCurrentParentId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    prevFocusRef.current = document.activeElement as HTMLElement | null;
    setCurrentParentId(doc.folderId ?? null);
    setError(null);
    setCreating(false);
    setNewName('');
    setLoading(true);
    void apiFetch('/api/folders')
      .then(async (res) => {
        if (!res.ok) throw new Error('Could not load folders');
        const data = (await res.json()) as { folders: FolderMeta[] };
        setFolders(data.folders ?? []);
      })
      .catch(() => setError('Could not load folders right now.'))
      .finally(() => setLoading(false));

    return () => {
      prevFocusRef.current?.focus?.();
    };
  }, [open, doc.folderId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const breadcrumbs = useMemo(() => {
    const trail: FolderMeta[] = [];
    const byId = new Map(folders.map((f) => [f.id, f]));
    let curr = currentParentId;
    const seen = new Set<string>();
    while (curr && byId.has(curr) && !seen.has(curr)) {
      seen.add(curr);
      const item = byId.get(curr)!;
      trail.unshift(item);
      curr = item.parentId;
    }
    return trail;
  }, [folders, currentParentId]);

  const childFolders = useMemo(
    () => folders.filter((f) => (f.parentId ?? null) === currentParentId),
    [folders, currentParentId],
  );

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch('/api/folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed, parentId: currentParentId }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? 'Could not create folder.');
        return;
      }
      const data = (await res.json()) as { folder: FolderMeta };
      setFolders((prev) => [...prev, data.folder].sort((a, b) => a.name.localeCompare(b.name)));
      setCurrentParentId(data.folder.id);
      setNewName('');
      setCreating(false);
    } catch {
      setError('Could not reach the server.');
    } finally {
      setSaving(false);
    }
  };

  const handleMove = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/docs/${doc.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderId: currentParentId }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? 'Could not move file.');
        return;
      }
      const data = (await res.json()) as { doc: DocMeta };
      onMoved(data.doc);
      onClose();
    } catch {
      setError('Could not reach the server.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const isCurrentLocation = (doc.folderId ?? null) === currentParentId;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="move-dialog-title"
      data-testid="move-to-folder-dialog"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className="w-full max-w-md bg-[#FCFDFE] rounded-[24px] border border-[#E1E6EE] shadow-[0_16px_48px_rgba(15,23,42,0.18)] overflow-hidden animate-m3-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
          <h2 id="move-dialog-title" className="font-display text-base font-semibold text-slate-900 truncate">
            Move “{doc.title}”
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close move dialog"
            className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Breadcrumb trail */}
        <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center gap-1 text-xs text-slate-600 overflow-x-auto thin-scrollbar">
          <button
            type="button"
            onClick={() => setCurrentParentId(null)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md whitespace-nowrap transition-colors ${
              currentParentId === null ? 'bg-blue-50 text-blue-700 font-medium' : 'hover:bg-slate-200/70'
            }`}
          >
            <Home className="w-3.5 h-3.5" />
            Workspace
          </button>
          {breadcrumbs.map((crumb) => (
            <span key={crumb.id} className="inline-flex items-center gap-1 shrink-0">
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              <button
                type="button"
                onClick={() => setCurrentParentId(crumb.id)}
                className={`px-2 py-1 rounded-md whitespace-nowrap transition-colors ${
                  currentParentId === crumb.id ? 'bg-blue-50 text-blue-700 font-medium' : 'hover:bg-slate-200/70'
                }`}
              >
                {crumb.name}
              </button>
            </span>
          ))}
        </div>

        {/* Folder list */}
        <div className="px-3 py-3 min-h-[180px] max-h-[260px] overflow-y-auto thin-scrollbar">
          {loading ? (
            <div className="py-10 text-center text-xs text-slate-400">Loading folders…</div>
          ) : childFolders.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No subfolders here. Move directly to this location or create a new folder.
            </div>
          ) : (
            <div className="space-y-1">
              {childFolders.map((folder) => {
                const isDocsFolder = (doc.folderId ?? null) === folder.id;
                return (
                  <button
                    key={folder.id}
                    type="button"
                    data-testid={`move-folder-item-${folder.id}`}
                    onClick={() => setCurrentParentId(folder.id)}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left text-sm text-slate-800 hover:bg-[#EDF2FA] transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Folder className="w-4 h-4 text-[#5F6368] fill-[#5F6368]/15 shrink-0" />
                      <span className="truncate font-medium">{folder.name}</span>
                    </span>
                    <span className="flex items-center gap-1 text-xs text-slate-400 shrink-0">
                      {isDocsFolder && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                      <ChevronRight className="w-4 h-4" />
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {creating && (
            <form onSubmit={handleCreateFolder} className="mt-2 px-2 flex items-center gap-2">
              <input
                autoFocus
                type="text"
                data-testid="move-new-folder-input"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Folder name"
                aria-label="New folder name"
                className="flex-1 text-sm px-3 py-1.5 border border-blue-400 rounded-lg outline-none focus:ring-2 focus:ring-blue-100"
              />
              <button
                type="submit"
                disabled={saving || !newName.trim()}
                className="px-3 py-1.5 rounded-lg bg-[#0B57D0] text-white text-xs font-medium hover:bg-[#0842A0] disabled:opacity-40"
              >
                Create
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreating(false);
                  setNewName('');
                }}
                className="px-2 py-1.5 rounded-lg text-xs text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
            </form>
          )}

          {error && <p className="mt-2 px-3 text-xs text-red-600">{error}</p>}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
          <button
            type="button"
            data-testid="move-new-folder-btn"
            onClick={() => setCreating(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors"
          >
            <FolderPlus className="w-4 h-4" />
            New folder
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="move-here-btn"
              disabled={saving || isCurrentLocation}
              onClick={() => void handleMove()}
              className="px-4 py-1.5 text-xs font-medium text-white bg-[#0B57D0] rounded-full hover:bg-[#0842A0] disabled:opacity-40"
            >
              {isCurrentLocation ? 'Current folder' : 'Move here'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
