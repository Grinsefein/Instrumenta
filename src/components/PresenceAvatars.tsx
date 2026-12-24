import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Crosshair, Users } from 'lucide-react';
import type { AwarenessStore } from '../lib/crdt/workspaceDoc';
import { createEmptyAwarenessStore, dedupeAwarenessUsers } from '../lib/crdt/workspaceDoc';
import type { AwarenessUser, UserProfile } from '../lib/types';
import { getInitials } from '../lib/userProfile';

interface PresenceAvatarsProps {
  awarenessStore?: AwarenessStore;
  currentUser: UserProfile;
  onJumpToUser?: (user: AwarenessUser) => void;
}

function describeSelection(entry: AwarenessUser): string {
  if (entry.selection?.cell) {
    return entry.selection.sheetName
      ? `${entry.selection.sheetName} · ${entry.selection.cell}`
      : `Cell ${entry.selection.cell}`;
  }
  if (typeof entry.selection?.slideIndex === 'number') {
    return `Slide ${entry.selection.slideIndex + 1}`;
  }
  if (entry.selection?.slideId) {
    return 'Viewing slide';
  }
  if (entry.selection?.docLabel) {
    return entry.selection.docLabel;
  }
  if (typeof entry.selection?.docPos === 'number' || entry.selection?.docRelPos) {
    return 'Active cursor';
  }
  return entry.isSelf ? 'You' : 'Viewing';
}

function hasJumpTarget(entry: AwarenessUser): boolean {
  return Boolean(
    entry.selection?.cell ||
      entry.selection?.slideId ||
      typeof entry.selection?.slideIndex === 'number' ||
      typeof entry.selection?.docPos === 'number' ||
      entry.selection?.docRelPos,
  );
}

const FALLBACK_STORE = createEmptyAwarenessStore();

export function PresenceAvatars({
  awarenessStore,
  currentUser,
  onJumpToUser,
}: PresenceAvatarsProps) {
  const store = awarenessStore ?? FALLBACK_STORE;
  const rawUsers = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const selfClientId = store.getClientId();

  const [overflowOpen, setOverflowOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const uniqueUsers = useMemo(
    () => dedupeAwarenessUsers(rawUsers, currentUser, selfClientId),
    [rawUsers, currentUser, selfClientId],
  );

  // Order collaborators before self (or keep self visible when alone)
  const ordered = useMemo(() => {
    const others = uniqueUsers.filter((u) => !u.isSelf);
    const self = uniqueUsers.filter((u) => u.isSelf);
    return [...others, ...self];
  }, [uniqueUsers]);

  useEffect(() => {
    if (!overflowOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOverflowOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOverflowOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [overflowOpen]);

  if (ordered.length === 0) return null;

  const visible = ordered.slice(0, 4);
  const overflowCount = Math.max(0, ordered.length - 4);
  const showPopover = overflowOpen;

  const handleAvatarClick = (entry: AwarenessUser) => {
    if (!entry.isSelf && onJumpToUser && hasJumpTarget(entry)) {
      onJumpToUser(entry);
      setOverflowOpen(false);
      return;
    }
    if (overflowCount > 0 || !entry.isSelf) {
      setOverflowOpen((v) => !v);
    }
  };

  return (
    <div ref={containerRef} className="relative hidden md:flex items-center mr-1">
      <div
        className="flex items-center -space-x-2"
        data-testid="presence-avatars"
        aria-label={`${ordered.length} active collaborator${ordered.length === 1 ? '' : 's'}`}
      >
        {visible.map((entry, idx) => {
          const jumpable = !entry.isSelf && Boolean(onJumpToUser) && hasJumpTarget(entry);
          const tabHint =
            entry.tabCount && entry.tabCount > 1 ? ` · ${entry.tabCount} tabs` : '';
          const loc = describeSelection(entry);
          const title = `${entry.user.name}${entry.isSelf ? ' (you)' : ''}${tabHint} — ${loc}${jumpable ? ' (click to jump)' : ''}`;
          return (
            <button
              key={entry.user.email || entry.user.id || entry.clientId || idx}
              type="button"
              data-testid={`presence-avatar-${idx}`}
              onClick={() => handleAvatarClick(entry)}
              title={title}
              aria-label={title}
              style={{ backgroundColor: entry.user.color || '#1A73E8' }}
              className={`relative w-7 h-7 rounded-full border-2 border-[#F8FAFD] flex items-center justify-center text-[11px] font-semibold text-white shrink-0 transition-transform ${
                jumpable
                  ? 'cursor-pointer hover:scale-110 hover:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-blue-500'
                  : 'cursor-pointer hover:z-10'
              }`}
            >
              {getInitials(entry.user.name)}
              {entry.tabCount && entry.tabCount > 1 && (
                <span className="absolute -bottom-0.5 -right-0.5 min-w-[13px] h-[13px] px-0.5 rounded-full bg-white text-[#1F1F1F] border border-[#D4DBE4] text-[8px] font-bold flex items-center justify-center leading-none tabular-nums">
                  {entry.tabCount}
                </span>
              )}
            </button>
          );
        })}

        {overflowCount > 0 && (
          <button
            type="button"
            data-testid="presence-overflow-btn"
            onClick={() => setOverflowOpen((v) => !v)}
            aria-label={`Show all ${ordered.length} active collaborators`}
            aria-expanded={showPopover}
            className="w-7 h-7 rounded-full border-2 border-[#F8FAFD] bg-[#E1E7F0] hover:bg-[#D3DCE9] flex items-center justify-center text-[11px] font-semibold text-[#1F1F1F] shrink-0 cursor-pointer tabular-nums"
          >
            +{overflowCount}
          </button>
        )}
      </div>

      {showPopover && (
        <div
          role="dialog"
          aria-label="Active collaborators"
          data-testid="presence-popover"
          className="absolute right-0 top-full mt-2 w-72 bg-white border border-[#E1E6EE] rounded-2xl shadow-[0_10px_32px_rgba(15,23,42,0.14)] overflow-hidden z-[90] animate-m3-pop"
        >
          <div className="px-3.5 py-2.5 border-b border-[#EDF1F7] flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1F1F1F]">
              <Users className="w-3.5 h-3.5 text-[#5F6368]" />
              Active now ({ordered.length})
            </span>
          </div>
          <div className="max-h-64 overflow-y-auto thin-scrollbar py-1">
            {ordered.map((entry, idx) => {
              const jumpable = !entry.isSelf && Boolean(onJumpToUser) && hasJumpTarget(entry);
              return (
                <div
                  key={entry.user.email || entry.user.id || entry.clientId || idx}
                  className="px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#F5F8FC] transition-colors"
                >
                  <div
                    style={{ backgroundColor: entry.user.color || '#1A73E8' }}
                    className="w-7 h-7 rounded-full text-white text-[11px] font-semibold flex items-center justify-center shrink-0"
                  >
                    {getInitials(entry.user.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium text-[#1F1F1F] truncate">
                        {entry.user.name}
                        {entry.isSelf ? ' (you)' : ''}
                      </span>
                      {entry.tabCount && entry.tabCount > 1 && (
                        <span className="text-[10px] text-[#5F6368] bg-[#EDF2FA] px-1.5 py-0.5 rounded-full tabular-nums shrink-0">
                          {entry.tabCount} tabs
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#5F6368] truncate">
                      {describeSelection(entry)}
                    </p>
                  </div>
                  {jumpable && (
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToUser?.(entry);
                        setOverflowOpen(false);
                      }}
                      title="Jump to cursor"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium text-[#0B57D0] bg-[#EDF2FA] hover:bg-[#D3E3FD] shrink-0 cursor-pointer"
                    >
                      <Crosshair className="w-3 h-3" />
                      Jump
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
