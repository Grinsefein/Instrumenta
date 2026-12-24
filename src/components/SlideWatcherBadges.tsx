import { useSyncExternalStore } from 'react';
import type { AwarenessStore } from '../lib/crdt/workspaceDoc';
import { createEmptyAwarenessStore } from '../lib/crdt/workspaceDoc';
import { getInitials } from '../lib/userProfile';

const FALLBACK_STORE = createEmptyAwarenessStore();

interface SlideWatcherBadgesProps {
  slideId: string;
  awarenessStore?: AwarenessStore;
  currentUserId: string;
}

export function SlideWatcherBadges({
  slideId,
  awarenessStore,
  currentUserId,
}: SlideWatcherBadgesProps) {
  const store = awarenessStore ?? FALLBACK_STORE;
  const users = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const watchers = users.filter((u) => u.user.id !== currentUserId && u.selection?.slideId === slideId);
  if (watchers.length === 0) return null;

  return (
    <div className="absolute top-1 right-1 flex -space-x-1 pointer-events-none">
      {watchers.slice(0, 3).map((w) => (
        <span
          key={w.clientId}
          title={w.user.name}
          style={{ backgroundColor: w.user.color }}
          className="w-4 h-4 rounded-full border border-white text-[8px] font-bold text-white flex items-center justify-center shadow-sm"
        >
          {getInitials(w.user.name)}
        </span>
      ))}
    </div>
  );
}
