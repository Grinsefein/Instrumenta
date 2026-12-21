import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Cloud,
  CloudOff,
  HardDrive,
  RefreshCw,
  Trash2,
  Wifi,
  WifiOff,
  X,
  CheckCircle2,
  Pin,
} from 'lucide-react';
import type { DocMeta, SyncStatus } from '../../lib/types';
import { useSnackbar } from './SnackbarProvider';
import { apiFetch } from '../../lib/auth';

const OFFLINE_PINS_KEY = 'workdesk_offline_pins_v1';

export function readOfflinePins(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(OFFLINE_PINS_KEY) ?? '[]');
    if (Array.isArray(parsed)) return parsed.filter((x) => typeof x === 'string');
  } catch {
    // ignore
  }
  return [];
}

export function toggleOfflinePin(docId: string): boolean {
  const prev = readOfflinePins();
  const exists = prev.includes(docId);
  const next = exists ? prev.filter((id) => id !== docId) : [...prev, docId];
  try {
    localStorage.setItem(OFFLINE_PINS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return !exists;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface OfflineCacheSheetProps {
  open: boolean;
  onClose: () => void;
  meta: DocMeta;
  syncStatus: SyncStatus;
  accent?: string;
  accentTint?: string;
  onToggleOffline: () => void;
}

export function OfflineCacheSheet({
  open,
  onClose,
  meta,
  syncStatus,
  accent = '#0B57D0',
  accentTint = '#D3E3FD',
  onToggleOffline,
}: OfflineCacheSheetProps) {
  const { showSnackbar } = useSnackbar();
  const [usageBytes, setUsageBytes] = useState<number | null>(null);
  const [quotaBytes, setQuotaBytes] = useState<number | null>(null);
  const [cachedDbCount, setCachedDbCount] = useState<number>(0);
  const [pinned, setPinned] = useState<boolean>(() => readOfflinePins().includes(meta.id));
  const [syncing, setSyncing] = useState(false);

  const loadStorageInfo = async () => {
    try {
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        setUsageBytes(est.usage ?? 0);
        setQuotaBytes(est.quota ?? 0);
      }
      if ('databases' in indexedDB && typeof indexedDB.databases === 'function') {
        const dbs = await indexedDB.databases();
        const workdeskDbs = dbs.filter((d) => (d.name ?? '').startsWith('workdesk_doc_'));
        setCachedDbCount(workdeskDbs.length);
      }
    } catch {
      // ignore unsupported storage inspection APIs
    }
  };

  useEffect(() => {
    if (!open) return;
    setPinned(readOfflinePins().includes(meta.id));
    loadStorageInfo();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, meta.id]);

  if (!open) return null;

  const isOffline = syncStatus.offlineMode;
  const pct =
    usageBytes !== null && quotaBytes && quotaBytes > 0
      ? Math.min(100, Math.max(2, (usageBytes / quotaBytes) * 100))
      : 4;

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const res = await apiFetch('/api/v1/health');
      if (!res.ok) throw new Error('offline');
      if (isOffline) onToggleOffline();
      await loadStorageInfo();
      showSnackbar({ message: 'Connected and synced with workspace server.', tone: 'success' });
    } catch {
      showSnackbar({ message: 'Server unreachable — changes remain saved locally.', tone: 'info' });
    } finally {
      setSyncing(false);
    }
  };

  const handlePinToggle = () => {
    const nowPinned = toggleOfflinePin(meta.id);
    setPinned(nowPinned);
    showSnackbar({
      message: nowPinned ? 'Pinned for offline access.' : 'Removed offline pin.',
      tone: 'success',
    });
  };

  const handleClearUnused = async () => {
    const pins = new Set(readOfflinePins());
    pins.add(meta.id);
    let removed = 0;
    try {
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
      await loadStorageInfo();
      showSnackbar({
        message: removed > 0 ? `Cleared ${removed} unpinned local cache(s).` : 'No unused caches to remove.',
        tone: 'success',
      });
    } catch {
      showSnackbar({ message: 'Could not clear browser cache.', tone: 'error' });
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Offline cache and sync status"
      onClick={onClose}
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-slate-900/40 backdrop-blur-[2px] sm:p-4 animate-m3-scrim"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-[#FCFDFE] rounded-t-[28px] sm:rounded-[28px] shadow-[0_16px_48px_rgba(15,23,42,0.18)] border border-[#E1E6EE] overflow-hidden animate-m3-sheet-up sm:animate-m3-pop pb-[env(safe-area-inset-bottom)]"
      >
        <div className="sm:hidden pt-3 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-[#C4C7C5]" />
        </div>
        <div className="px-6 pt-4 sm:pt-5 pb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              style={{ backgroundColor: isOffline ? '#FEF3C7' : accentTint, color: isOffline ? '#92400E' : accent }}
              className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
            >
              {isOffline ? <CloudOff className="w-5 h-5" /> : <Cloud className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-[#1F1F1F]">Offline & Sync</h2>
              <p className="text-xs text-[#5F6368] truncate">{meta.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close offline sheet"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#EDF2FA]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pb-6 space-y-4">
          {/* Status summary card */}
          <div className="p-4 rounded-2xl bg-[#F0F4F9] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#1F1F1F]">
                {isOffline ? (
                  <WifiOff className="w-3.5 h-3.5 text-[#B45309]" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#137333]" />
                )}
                {isOffline
                  ? 'Offline · Saved locally'
                  : syncStatus.reconnecting
                    ? 'Reconnecting…'
                    : syncStatus.connected && syncStatus.synced
                      ? 'Online · Synced'
                      : 'Syncing changes…'}
              </span>
              <span className="text-[#5F6368] tabular-nums font-mono">
                {cachedDbCount} {cachedDbCount === 1 ? 'file' : 'files'}
              </span>
            </div>

            {/* Expressive storage bar */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] text-[#5F6368]">
                <span className="inline-flex items-center gap-1">
                  <HardDrive className="w-3 h-3" />
                  Local IndexedDB storage
                </span>
                <span className="font-mono tabular-nums">
                  {usageBytes !== null ? formatBytes(usageBytes) : 'Estimating…'}
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-[#DCE3ED] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${pct}%`, backgroundColor: accent }}
                />
              </div>
            </div>
          </div>

          {/* Interactive toggles */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={handlePinToggle}
              className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-white border border-[#E1E6EE] hover:bg-[#F8FAFD] flex items-center justify-between text-left transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Pin className="w-4 h-4 shrink-0" style={{ color: pinned ? accent : '#5F6368' }} />
                <div>
                  <div className="text-xs font-semibold text-[#1F1F1F]">Available offline</div>
                  <div className="text-[11px] text-[#5F6368]">Keep this document pinned during cache cleanup</div>
                </div>
              </div>
              <span
                style={pinned ? { backgroundColor: accent } : undefined}
                className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                  pinned ? 'justify-end' : 'justify-start bg-[#C4C7C5]'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleOffline();
                showSnackbar({
                  message: isOffline ? 'Reconnecting to live sync…' : 'Offline mode enabled — edits stay local.',
                  tone: 'info',
                });
              }}
              className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-white border border-[#E1E6EE] hover:bg-[#F8FAFD] flex items-center justify-between text-left transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                {isOffline ? (
                  <WifiOff className="w-4 h-4 text-[#B45309] shrink-0" />
                ) : (
                  <Wifi className="w-4 h-4 text-[#137333] shrink-0" />
                )}
                <div>
                  <div className="text-xs font-semibold text-[#1F1F1F]">Simulate offline work</div>
                  <div className="text-[11px] text-[#5F6368]">Pause WebSocket sync and test local CRDT merging</div>
                </div>
              </div>
              <span
                style={isOffline ? { backgroundColor: '#C2591A' } : undefined}
                className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                  isOffline ? 'justify-end' : 'justify-start bg-[#C4C7C5]'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
              </span>
            </button>
          </div>

          {/* Primary actions */}
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleClearUnused}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full border border-[#D4DBE4] text-xs font-medium text-[#444746] hover:bg-[#F0F4F9] transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear unused</span>
            </button>
            <button
              type="button"
              disabled={syncing}
              onClick={handleSyncNow}
              style={{ backgroundColor: accent }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 transition-opacity"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing…' : 'Sync now'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
