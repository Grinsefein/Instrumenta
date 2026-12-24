import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import type { NotificationItem } from '../lib/types';
import { apiFetch } from '../lib/auth';
import { formatRelativeTime } from './AppIcons';
import { getInitials } from '../lib/userProfile';

interface NotificationsBellProps {
  onNavigate?: (path: string) => void;
  className?: string;
}

function docPath(item: NotificationItem): string {
  const plural =
    item.docKind === 'sheet'
      ? 'sheets'
      : item.docKind === 'slide'
        ? 'slides'
        : item.docKind === 'form'
          ? 'forms'
          : 'docs';
  return `/${plural}/${encodeURIComponent(item.docId)}`;
}

export function NotificationsBell({ onNavigate, className = '' }: NotificationsBellProps) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await apiFetch('/api/notifications');
      if (!res.ok) return;
      const data = (await res.json()) as {
        notifications: NotificationItem[];
        unreadCount: number;
      };
      setItems(data.notifications ?? []);
      setUnreadCount(data.unreadCount ?? 0);
    } catch {
      // Offline — keep last loaded notifications silently
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
    const onFocus = () => {
      void loadNotifications();
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('workdesk:notifications-refresh', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('workdesk:notifications-refresh', onFocus);
    };
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return;
    void loadNotifications();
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
  }, [open, loadNotifications]);

  const markRead = async (item: NotificationItem) => {
    if (!item.read) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
      try {
        await apiFetch(`/api/notifications/${encodeURIComponent(item.id)}/read`, {
          method: 'POST',
        });
      } catch {
        // ignore offline
      }
    }
    setOpen(false);
    onNavigate?.(docPath(item));
  };

  const markAllRead = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
    } catch {
      // ignore offline
    }
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        data-testid="notifications-bell"
        onClick={() => setOpen((v) => !v)}
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
        title="Notifications"
        aria-expanded={open}
        className="relative p-2 rounded-full text-[#444746] hover:bg-[#E8EDF5] hover:text-[#1F1F1F] transition-colors cursor-pointer"
      >
        <Bell className="w-[18px] h-[18px]" />
        {unreadCount > 0 && (
          <span
            data-testid="notifications-unread-badge"
            className="absolute top-1 right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-[#D93025] text-white text-[9px] font-bold flex items-center justify-center tabular-nums leading-none"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          data-testid="notifications-popover"
          className="absolute right-0 top-full mt-2 w-80 bg-white border border-[#E1E6EE] rounded-2xl shadow-[0_12px_36px_rgba(15,23,42,0.16)] overflow-hidden z-[95] animate-m3-pop"
        >
          <div className="px-4 py-3 border-b border-[#EDF1F7] flex items-center justify-between">
            <span className="text-xs font-semibold text-[#1F1F1F]">Notifications</span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0B57D0] hover:underline cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto thin-scrollbar divide-y divide-[#F1F4F9]">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[#5F6368]">
                You’re all caught up. @mentions and comment replies appear here.
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void markRead(item)}
                  className={`w-full px-4 py-3 flex items-start gap-2.5 text-left hover:bg-[#F5F8FC] transition-colors cursor-pointer ${
                    item.read ? 'bg-white' : 'bg-[#EEF4FD]/60'
                  }`}
                >
                  <div
                    style={{ backgroundColor: item.actorColor || '#0B57D0' }}
                    className="w-7 h-7 rounded-full text-white text-[10px] font-semibold flex items-center justify-center shrink-0 mt-0.5"
                  >
                    {getInitials(item.actorName)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#1F1F1F] truncate">
                        {item.actorName}
                      </span>
                      <span className="text-[10px] text-[#5F6368] shrink-0">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                    </div>
                    <p className="text-[12px] text-[#3C4043] leading-snug mt-0.5 line-clamp-2">
                      {item.message}
                    </p>
                    <p className="text-[11px] text-[#0B57D0] truncate mt-1">
                      {item.docTitle}
                    </p>
                  </div>
                  {!item.read && (
                    <span className="w-2 h-2 rounded-full bg-[#0B57D0] shrink-0 mt-2" />
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
