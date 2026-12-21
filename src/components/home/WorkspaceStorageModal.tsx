import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { HardDrive, RefreshCw, Trash2, X, CheckCircle2 } from 'lucide-react';
import { useSnackbar } from '../expressive/SnackbarProvider';
import { readOfflinePins } from '../expressive/OfflineCacheSheet';

interface WorkspaceStorageModalProps {
  open: boolean;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function WorkspaceStorageModal({ open, onClose }: WorkspaceStorageModalProps) {
  const { showSnackbar } = useSnackbar();
  const [usageBytes, setUsageBytes] = useState<number | null>(null);
  const [quotaBytes, setQuotaBytes] = useState<number | null>(null);
  const [cachedDbCount, setCachedDbCount] = useState<number>(0);
  const [pinnedCount, setPinnedCount] = useState<number>(0);
  const [busy, setBusy] = useState(false);

  const loadStats = async () => {
    setPinnedCount(readOfflinePins().length);
    try {
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        setUsageBytes(est.usage ?? 0);
        setQuotaBytes(est.quota ?? 0);
      }
      if ('databases' in indexedDB && typeof indexedDB.databases === 'function') {
        const dbs = await indexedDB.databases();
        setCachedDbCount(dbs.filter((d) => (d.name ?? '').startsWith('workdesk_doc_')).length);
      }
    } catch {
      // ignore unsupported APIs
    }
  };

  useEffect(() => {
    if (!open) return;
    loadStats();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const hasQuota = usageBytes !== null && quotaBytes !== null && quotaBytes > 0;
  const pct = hasQuota ? Math.max(usageBytes > 0 ? 2 : 0, Math.min(100, (usageBytes / quotaBytes) * 100)) : 0;

  const handleClearUnused = async () => {
    setBusy(true);
    try {
      const pins = new Set(readOfflinePins());
      let removed = 0;
      if ('databases' in indexedDB && typeof indexedDB.databases === 'function') {
        const dbs = await indexedDB.databases();
        for (const db of dbs) {
          const name = db.name ?? '';
          if (!name.startsWith('workdesk_doc_')) continue;
          const docId = name.replace(/^workdesk_doc_/, '');
          if (!pins.has(docId)) {
            indexedDB.deleteDatabase(name);
            removed += 1;
          }
        }
      }
      await loadStats();
      showSnackbar({
        message: removed > 0 ? `Cleared ${removed} unpinned local cache(s).` : 'No unused caches to clear.',
        tone: 'success',
      });
    } catch {
      showSnackbar({ message: 'Could not clear browser cache.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Local offline storage"
      onClick={onClose}
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-slate-900/40 backdrop-blur-[2px] sm:p-4 animate-m3-scrim"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-[#FCFDFE] rounded-t-[28px] sm:rounded-[28px] shadow-[0_16px_48px_rgba(15,23,42,0.18)] border border-[#E1E6EE] overflow-hidden animate-m3-sheet-up sm:animate-m3-pop"
      >
        <div className="sm:hidden pt-3 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-[#C4C7C5]" />
        </div>
        <div className="px-6 pt-4 sm:pt-5 pb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#E8F0FE] text-[#0B57D0] flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-[#1F1F1F]">Local storage &amp; cache</h2>
              <p className="text-xs text-[#5F6368]">Browser IndexedDB offline quota</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close storage dialog"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#EDF2FA] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pb-6 space-y-4">
          <div className="p-4 rounded-2xl bg-[#F0F4F9] space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#1F1F1F]">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#137333]" />
                Offline-first persistence active
              </span>
              <span className="font-mono tabular-nums text-[#5F6368]">
                {cachedDbCount} cached
              </span>
            </div>

            <div className="w-full h-2.5 rounded-full bg-[#DCE3ED] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#0B57D0] transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[11.5px] text-[#5F6368] tabular-nums">
              <span>
                {usageBytes !== null ? `${formatBytes(usageBytes)} used` : 'Estimating…'}
                {hasQuota ? ` of ${formatBytes(quotaBytes)}` : ''}
              </span>
              <span>{pinnedCount} pinned</span>
            </div>
          </div>

          <p className="text-xs text-[#5F6368] leading-relaxed">
            Your Docs, Sheets, and Slides stay cached locally for instant offline access. Clearing unused caches removes unpinned local snapshots without deleting files on the server.
          </p>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={handleClearUnused}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full border border-[#D4DBE4] text-xs font-medium text-[#1F1F1F] hover:bg-[#F0F4F9] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear unused cache</span>
            </button>
            <button
              type="button"
              onClick={loadStats}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full bg-[#0B57D0] text-xs font-semibold text-white hover:bg-[#0842A0] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
