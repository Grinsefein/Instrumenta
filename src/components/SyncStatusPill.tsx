import { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudOff,
  HardDrive,
  Loader2,
  RefreshCw,
  Settings2,
} from 'lucide-react';
import type { SyncStatus } from '../lib/types';
import { formatRelativeTime } from './AppIcons';
import { apiFetch } from '../lib/auth';

interface SyncStatusPillProps {
  syncStatus: SyncStatus;
  accent?: string;
  onRetrySync?: () => void;
  onOpenOfflineDrawer: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function SyncStatusPill({
  syncStatus,
  accent = '#0B57D0',
  onRetrySync,
  onOpenOfflineDrawer,
}: SyncStatusPillProps) {
  const [open, setOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [storageUsage, setStorageUsage] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    if (navigator.storage?.estimate) {
      void navigator.storage
        .estimate()
        .then((est) => setStorageUsage(est.usage ?? 0))
        .catch(() => {});
    }
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const pending = Math.max(0, syncStatus.pendingUpdates ?? 0);
  const state = syncStatus.syncState ?? (
    syncStatus.offlineMode
      ? 'offline'
      : !syncStatus.connected
        ? 'reconnecting'
        : syncStatus.saving || pending > 0
          ? 'saving'
          : 'saved'
  );

  // Exact 4 required labels
  const label =
    state === 'saving'
      ? 'Saving…'
      : state === 'saved'
        ? 'Saved'
        : state === 'offline'
          ? `Saved offline (${pending} pending)`
          : 'Reconnecting…';

  const handleManualRetry = async () => {
    setRetrying(true);
    try {
      const res = await apiFetch('/api/v1/health');
      if (res.ok) {
        onRetrySync?.();
      }
    } catch {
      onRetrySync?.();
    } finally {
      window.setTimeout(() => setRetrying(false), 350);
    }
  };

  return (
    <div ref={rootRef} className="relative inline-flex shrink-0">
      <button
        type="button"
        data-testid="open-offline-sheet"
        data-sync-state={state}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title={label}
        className={`hidden sm:inline-flex items-center gap-1.5 text-xs px-2 py-1 rounded-full hover:bg-[#E8EDF5] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          state === 'offline' ? 'text-amber-800 font-medium' : 'text-[#444746] hover:text-[#1F1F1F]'
        }`}
      >
        {state === 'offline' ? (
          <CloudOff className="w-3.5 h-3.5 text-amber-700 shrink-0" />
        ) : state === 'reconnecting' || state === 'saving' ? (
          <Loader2 className="w-3.5 h-3.5 text-[#5F6368] animate-spin shrink-0" />
        ) : (
          <Cloud className="w-3.5 h-3.5 text-[#137333] shrink-0" />
        )}
        <span className="tabular-nums">{label}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Sync status"
          data-testid="sync-status-popover"
          className="absolute left-0 top-full mt-2 w-72 bg-white border border-[#E1E6EE] rounded-2xl shadow-[0_10px_32px_rgba(15,23,42,0.14)] p-4 z-[95] space-y-3 animate-m3-pop"
        >
          <div className="flex items-start gap-2.5">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                state === 'offline'
                  ? 'bg-amber-100 text-amber-800'
                  : state === 'reconnecting'
                    ? 'bg-slate-100 text-slate-700'
                    : state === 'saving'
                      ? 'bg-blue-50 text-blue-700'
                      : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {state === 'offline' ? (
                <CloudOff className="w-4 h-4" />
              ) : state === 'reconnecting' || state === 'saving' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Cloud className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#1F1F1F]">{label}</div>
              <p className="text-[11px] text-[#5F6368] mt-0.5 leading-snug">
                {state === 'offline'
                  ? 'Changes are persisted safely in IndexedDB and will sync when back online.'
                  : state === 'reconnecting'
                    ? 'Attempting to restore live WebSocket connection…'
                    : state === 'saving'
                      ? 'Uploading local CRDT deltas to the server.'
                      : syncStatus.lastSavedAt
                        ? `Last synced ${formatRelativeTime(syncStatus.lastSavedAt)}`
                        : 'All changes synced with server.'}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-[#F4F7FB] px-3 py-2 space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between text-[#444746]">
              <span>Pending IndexedDB deltas</span>
              <span
                data-testid="sync-pending-count"
                className="font-mono font-semibold tabular-nums text-[#1F1F1F]"
              >
                {pending}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#444746]">
              <span className="inline-flex items-center gap-1">
                <HardDrive className="w-3 h-3" />
                Browser storage used
              </span>
              <span className="font-mono tabular-nums text-[#1F1F1F]">
                {storageUsage !== null ? formatBytes(storageUsage) : '—'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="sync-retry-btn"
              disabled={retrying}
              onClick={() => void handleManualRetry()}
              style={{ backgroundColor: accent }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-full text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
              <span>{retrying ? 'Retrying…' : 'Retry sync'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenOfflineDrawer();
              }}
              className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-full border border-[#D4DBE4] text-xs font-medium text-[#444746] hover:bg-[#F0F4F9] cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Manage</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
