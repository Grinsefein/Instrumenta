import { useState } from 'react';
import { X, RotateCcw, BookmarkPlus, Eye } from 'lucide-react';
import type { DocRole, DocSnapshot } from '../lib/types';

interface VersionHistoryPanelProps {
  versions: DocSnapshot[];
  role: DocRole;
  onClose: () => void;
  onSaveNamed: (name: string) => Promise<void>;
  onRestore: (snapshotId: number) => Promise<void>;
  onPreview: (snapshotId: number) => Promise<string>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function VersionHistoryPanel({
  versions,
  role,
  onClose,
  onSaveNamed,
  onRestore,
  onPreview,
}: VersionHistoryPanelProps) {
  const [versionName, setVersionName] = useState('');
  const [previewId, setPreviewId] = useState<number | null>(null);
  const [previewText, setPreviewText] = useState('');
  const [busy, setBusy] = useState(false);

  const canEdit = role === 'owner' || role === 'editor';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!versionName.trim() || busy) return;
    setBusy(true);
    try {
      await onSaveNamed(versionName.trim());
      setVersionName('');
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async (id: number) => {
    setPreviewId(id);
    const text = await onPreview(id);
    setPreviewText(text);
  };

  return (
    <aside
      aria-label="Version history"
      className="no-print w-full sm:w-[330px] shrink-0 bg-white border-l border-slate-200 flex flex-col h-full z-20"
    >
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
        <h2 className="font-display text-sm font-semibold text-slate-900">Version history</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close version history"
          className="p-1 rounded hover:bg-slate-100 text-slate-500"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {canEdit && (
        <form onSubmit={handleSave} className="p-3 border-b border-slate-200 bg-slate-50/70 space-y-2">
          <label htmlFor="version-name-input" className="block text-xs font-medium text-slate-600">
            Name current version
          </label>
          <div className="flex gap-1.5">
            <input
              id="version-name-input"
              type="text"
              value={versionName}
              onChange={(e) => setVersionName(e.target.value)}
              placeholder="e.g. Ready for review"
              className="flex-1 text-xs px-2.5 py-1.5 border border-slate-200 rounded-md bg-white focus:border-blue-500 outline-none"
            />
            <button
              type="submit"
              disabled={!versionName.trim() || busy}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              Save
            </button>
          </div>
        </form>
      )}

      {previewId !== null && (
        <div className="p-3 bg-blue-50/70 border-b border-blue-100 text-xs space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-blue-900">Snapshot preview</span>
            <button
              type="button"
              onClick={() => setPreviewId(null)}
              className="text-blue-700 hover:underline"
            >
              Hide
            </button>
          </div>
          <p className="text-slate-700 leading-relaxed max-h-24 overflow-y-auto">{previewText || 'Empty document state'}</p>
        </div>
      )}

      <div className="flex-1 overflow-y-auto thin-scrollbar divide-y divide-slate-100">
        {versions.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No saved snapshots yet.
          </div>
        ) : (
          versions.map((v, idx) => (
            <div key={v.id} className="p-3.5 hover:bg-slate-50 transition-colors">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-slate-900 truncate">
                    {v.name || `Auto-save snapshot ${idx === 0 ? '(Latest)' : ''}`}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {new Date(v.ts).toLocaleString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                    {' · '}
                    {v.createdBy}
                    {' · '}
                    {formatBytes(v.sizeBytes)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3 mt-2">
                <button
                  type="button"
                  onClick={() => handlePreview(v.id)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Preview
                </button>
                {canEdit && idx > 0 && (
                  <button
                    type="button"
                    onClick={() => onRestore(v.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restore this version
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
