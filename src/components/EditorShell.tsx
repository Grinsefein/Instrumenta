import { useState, useRef, useEffect, type ReactNode } from 'react';
import {
  ChevronLeft,
  Star,
  MessageSquare,
  History,
  Share2,
  Cloud,
  CloudOff,
  Wifi,
  WifiOff,
  Lock,
  Folder,
  Search,
  ChevronRight,
  Check,
  Loader2,
  Trash2,
  RotateCcw,
} from 'lucide-react';
import type { AwarenessUser, DocKind, DocMeta, DocRole, SyncStatus, UserProfile } from '../lib/types';
import { KindGlyph, formatRelativeTime } from './AppIcons';
import { getInitials } from '../lib/userProfile';
import { LanguageSwitcher, useI18n } from '../lib/i18n';
import { CompanionRail, type CompanionTool } from './CompanionRail';
import { OfflineCacheSheet } from './expressive/OfflineCacheSheet';
import { MoveToFolderModal } from './MoveToFolderModal';
import { DetailsActivityModal } from './DetailsActivityModal';
import { CommandPalette, type CommandEntry } from './CommandPalette';
import { apiFetch } from '../lib/auth';

export interface MenuItem {
  label: string;
  shortcut?: string;
  onClick?: () => void;
  disabled?: boolean;
  dividerBefore?: boolean;
  checked?: boolean;
  sublabel?: string;
  children?: MenuItem[];
}

export interface MenuDefinition {
  label: string;
  items: MenuItem[];
}

export function getAppAccent(kind: DocKind): {
  primary: string;
  primaryHover: string;
  tint: string;
  pillBg: string;
  text: string;
} {
  if (kind === 'sheet') {
    return {
      primary: '#137333',
      primaryHover: '#0F5C29',
      tint: '#CEEAD6',
      pillBg: '#EDF4EE',
      text: '#0D5524',
    };
  }
  if (kind === 'slide') {
    return {
      primary: '#C2591A',
      primaryHover: '#A14611',
      tint: '#FEEFC3',
      pillBg: '#F6F2EC',
      text: '#8F3E0D',
    };
  }
  return {
    primary: '#0B57D0',
    primaryHover: '#0842A0',
    tint: '#D3E3FD',
    pillBg: '#EDF2FA',
    text: '#0842A0',
  };
}

interface EditorShellProps {
  meta: DocMeta;
  role: DocRole;
  syncStatus: SyncStatus;
  awarenessUsers: AwarenessUser[];
  openCommentsCount: number;
  menus: MenuDefinition[];
  toolbar?: ReactNode;
  rightActions?: ReactNode;
  currentUser?: UserProfile;
  companionTool?: CompanionTool | null;
  onCompanionChange?: (tool: CompanionTool | null) => void;
  onBack: () => void;
  onRename: (title: string) => void;
  onToggleStar: () => void;
  onOpenComments: () => void;
  onOpenHistory: () => void;
  onOpenShare: () => void;
  onToggleOffline: () => void;
  onUpdateMeta?: (updated: DocMeta) => void;
  moveOpen?: boolean;
  onOpenMove?: () => void;
  onCloseMove?: () => void;
  detailsOpen?: boolean;
  onOpenDetails?: () => void;
  onCloseDetails?: () => void;
  onRestoreEditorFocus?: () => void;
  children: ReactNode;
}

export function EditorShell({
  meta,
  role,
  syncStatus,
  awarenessUsers,
  openCommentsCount,
  menus,
  toolbar,
  rightActions,
  currentUser,
  companionTool,
  onCompanionChange,
  onBack,
  onRename,
  onToggleStar,
  onOpenComments,
  onOpenHistory,
  onOpenShare,
  onToggleOffline,
  onUpdateMeta,
  moveOpen,
  onOpenMove,
  onCloseMove,
  detailsOpen,
  onOpenDetails,
  onCloseDetails,
  onRestoreEditorFocus,
  children,
}: EditorShellProps) {
  const { t } = useI18n();
  const accent = getAppAccent(meta.kind);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(meta.title);
  const [openMenuIdx, setOpenMenuIdx] = useState<number | null>(null);
  const [openSubPath, setOpenSubPath] = useState<string | null>(null);
  const [localCompanion, setLocalCompanion] = useState<CompanionTool | null>(null);
  const [offlineSheetOpen, setOfflineSheetOpen] = useState(false);
  const [localMoveOpen, setLocalMoveOpen] = useState(false);
  const [localDetailsOpen, setLocalDetailsOpen] = useState(false);
  const [restoringDoc, setRestoringDoc] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [activeMenuItemIdx, setActiveMenuItemIdx] = useState<number>(-1);
  const [activeSubItemIdx, setActiveSubItemIdx] = useState<number>(-1);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const subHoverTimerRef = useRef<number | null>(null);

  const isMoveOpen = moveOpen !== undefined ? moveOpen : localMoveOpen;
  const openMoveDialog = () => {
    if (onOpenMove) onOpenMove();
    else setLocalMoveOpen(true);
  };
  const closeMoveDialog = () => {
    if (onCloseMove) onCloseMove();
    else setLocalMoveOpen(false);
  };
  const isDetailsOpen = detailsOpen !== undefined ? detailsOpen : localDetailsOpen;
  const openDetailsDialog = () => {
    if (onOpenDetails) onOpenDetails();
    else setLocalDetailsOpen(true);
  };
  const closeDetailsDialog = () => {
    if (onCloseDetails) onCloseDetails();
    else setLocalDetailsOpen(false);
  };

  const handleRestoreFromTrash = async () => {
    setRestoringDoc(true);
    try {
      const res = await apiFetch(`/api/docs/${meta.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: false }),
      });
      if (res.ok) {
        const data = (await res.json()) as { doc: DocMeta };
        onUpdateMeta?.(data.doc);
      }
    } finally {
      setRestoringDoc(false);
    }
  };

  const activeCompanion = companionTool !== undefined ? companionTool : localCompanion;
  const setCompanion = (next: CompanionTool | null) => {
    if (onCompanionChange) onCompanionChange(next);
    else setLocalCompanion(next);
  };

  const clearSubHoverTimer = () => {
    if (subHoverTimerRef.current !== null) {
      window.clearTimeout(subHoverTimerRef.current);
      subHoverTimerRef.current = null;
    }
  };

  const closeMenus = () => {
    clearSubHoverTimer();
    setOpenMenuIdx(null);
    setOpenSubPath(null);
    setActiveMenuItemIdx(-1);
    setActiveSubItemIdx(-1);
  };

  useEffect(() => {
    setTitleDraft(meta.title);
  }, [meta.title]);

  useEffect(() => {
    return () => clearSubHoverTimer();
  }, []);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeMenus();
      }
    };
    const onGlobalKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      // Universal Command Palette (Ctrl+K / Alt+/)
      if ((e.altKey && e.key === '/') || (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        e.stopPropagation();
        closeMenus();
        setPaletteOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape' && openMenuIdx !== null) {
        e.preventDefault();
        closeMenus();
      }
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onGlobalKey, true);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onGlobalKey, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openMenuIdx]);

  const handleMenuBarKeyDown = (e: React.KeyboardEvent, idx: number) => {
    const menu = menus[idx];
    if (!menu) return;
    const isOpen = openMenuIdx === idx;

    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpenMenuIdx(idx);
        setOpenSubPath(null);
        setActiveMenuItemIdx(0);
        setActiveSubItemIdx(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const nextIdx = (idx + 1) % menus.length;
        const btn = menuRef.current?.querySelectorAll<HTMLButtonElement>('[data-menubar-btn="true"]')[nextIdx];
        btn?.focus();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prevIdx = (idx - 1 + menus.length) % menus.length;
        const btn = menuRef.current?.querySelectorAll<HTMLButtonElement>('[data-menubar-btn="true"]')[prevIdx];
        btn?.focus();
      }
      return;
    }

    const items = menu.items;
    const openSubItem = openSubPath?.startsWith(`${idx}:`)
      ? items[Number(openSubPath.split(':')[1])]
      : undefined;
    const subChildren = openSubItem?.children ?? [];

    if (e.key === 'Escape') {
      e.preventDefault();
      if (openSubPath) {
        setOpenSubPath(null);
        setActiveSubItemIdx(-1);
      } else {
        closeMenus();
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (openSubPath && subChildren.length > 0) {
        setActiveSubItemIdx((prev) => (prev + 1) % subChildren.length);
      } else {
        setActiveMenuItemIdx((prev) => (prev + 1) % items.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (openSubPath && subChildren.length > 0) {
        setActiveSubItemIdx((prev) => (prev - 1 + subChildren.length) % subChildren.length);
      } else {
        setActiveMenuItemIdx((prev) => (prev - 1 + items.length) % items.length);
      }
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      const active = items[activeMenuItemIdx];
      if (!openSubPath && active?.children && active.children.length > 0) {
        setOpenSubPath(`${idx}:${activeMenuItemIdx}`);
        setActiveSubItemIdx(0);
      } else {
        const nextIdx = (idx + 1) % menus.length;
        setOpenMenuIdx(nextIdx);
        setOpenSubPath(null);
        setActiveMenuItemIdx(0);
        setActiveSubItemIdx(-1);
        const btn = menuRef.current?.querySelectorAll<HTMLButtonElement>('[data-menubar-btn="true"]')[nextIdx];
        btn?.focus();
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (openSubPath) {
        setOpenSubPath(null);
        setActiveSubItemIdx(-1);
      } else {
        const prevIdx = (idx - 1 + menus.length) % menus.length;
        setOpenMenuIdx(prevIdx);
        setOpenSubPath(null);
        setActiveMenuItemIdx(0);
        setActiveSubItemIdx(-1);
        const btn = menuRef.current?.querySelectorAll<HTMLButtonElement>('[data-menubar-btn="true"]')[prevIdx];
        btn?.focus();
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (openSubPath && activeSubItemIdx >= 0) {
        const sub = subChildren[activeSubItemIdx];
        if (sub && !sub.disabled) {
          e.preventDefault();
          closeMenus();
          sub.onClick?.();
        }
      } else if (activeMenuItemIdx >= 0) {
        const item = items[activeMenuItemIdx];
        if (item && !item.disabled) {
          e.preventDefault();
          if (item.children && item.children.length > 0) {
            setOpenSubPath(`${idx}:${activeMenuItemIdx}`);
            setActiveSubItemIdx(0);
          } else {
            closeMenus();
            item.onClick?.();
          }
        }
      }
    }
  };

  const sharedPaletteActions: CommandEntry[] = [
    { id: 'shared:share', group: 'Workspace', label: t('share'), run: onOpenShare },
    { id: 'shared:move', group: 'Workspace', label: t('moveFolder'), run: openMoveDialog },
    { id: 'shared:details', group: 'Workspace', label: t('detailsTitle'), run: openDetailsDialog },
    { id: 'shared:comments', group: 'Workspace', label: t('comments'), shortcut: 'Ctrl+Alt+M', run: onOpenComments },
    { id: 'shared:history', group: 'Workspace', label: t('versionHistory'), shortcut: 'Ctrl+Alt+Shift+H', run: onOpenHistory },
    { id: 'shared:offline', group: 'Workspace', label: 'Offline & sync status', run: () => setOfflineSheetOpen(true) },
    { id: 'shared:home', group: 'Workspace', label: t('backHome'), run: onBack },
  ];

  const commitTitle = () => {
    setEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== meta.title) {
      onRename(trimmed);
    } else {
      setTitleDraft(meta.title);
    }
  };

  const uniqueUsers = Array.from(
    new Map(awarenessUsers.map((u) => [u.user.id || u.user.email || u.user.name, u.user])).values()
  );

  const canEdit = (role === 'owner' || role === 'editor') && !meta.trashed;
  const fallbackUser: UserProfile = currentUser ?? {
    id: 'local',
    name: meta.ownerName,
    email: meta.ownerEmail,
    color: accent.primary,
  };

  return (
    <div className="flex flex-col h-screen w-full overflow-hidden bg-[#F8FAFD] text-[#1F1F1F]">
      {/* Material 3 Editor Header */}
      <header className="no-print bg-[#F8FAFD] px-3 pt-2 pb-1 shrink-0 relative z-[45]">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 min-h-[44px] relative z-20">
          {/* Left: Back + Glyph + Title/Status */}
          <div className="flex items-center gap-2 min-w-0 col-start-1 row-start-1">
            <button
              type="button"
              onClick={onBack}
              aria-label={t('backHome')}
              title={t('backHome')}
              className="p-1.5 rounded-full text-[#444746] hover:bg-[#E1E7F0] hover:text-[#1F1F1F] transition-colors shrink-0"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <KindGlyph kind={meta.kind} className="hidden sm:block w-7 h-7 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1">
                {editingTitle && canEdit ? (
                  <input
                    autoFocus
                    aria-label={t('renameFile')}
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    onBlur={commitTitle}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitTitle();
                      if (e.key === 'Escape') {
                        setTitleDraft(meta.title);
                        setEditingTitle(false);
                      }
                    }}
                    style={{ borderColor: accent.primary }}
                    className="font-display text-[17px] font-medium text-[#1F1F1F] px-2 py-0 border-2 rounded-md bg-white outline-none max-w-[340px] w-full leading-tight"
                  />
                ) : (
                  <button
                    type="button"
                    data-testid="editor-title-btn"
                    onClick={() => canEdit && setEditingTitle(true)}
                    title={canEdit ? t('renameFile') : t('readOnlyTitle')}
                    className="font-display text-[17px] font-medium text-[#1F1F1F] hover:bg-[#E8EDF5] px-2 py-0.5 rounded-md truncate max-w-[220px] sm:max-w-[360px] text-left leading-tight transition-colors"
                  >
                    {meta.title}
                  </button>
                )}

                <button
                  type="button"
                  onClick={onToggleStar}
                  aria-label={meta.starred ? t('unstarFile') : t('starFile')}
                  title={meta.starred ? t('unstarFile') : t('starFile')}
                  className="p-1.5 rounded-full hover:bg-[#E8EDF5] text-[#444746] hover:text-amber-600 transition-colors shrink-0"
                >
                  <Star className={`w-4 h-4 ${meta.starred ? 'fill-amber-400 text-amber-500' : ''}`} />
                </button>

                <button
                  type="button"
                  data-testid="editor-move-folder-btn"
                  onClick={openMoveDialog}
                  title={t('moveFolder')}
                  aria-label={t('moveFolder')}
                  className="hidden sm:inline-flex p-1.5 rounded-full hover:bg-[#E8EDF5] text-[#444746] transition-colors shrink-0"
                >
                  <Folder className="w-4 h-4" />
                </button>

                {/* 4-state Cloud Sync Indicator */}
                <button
                  type="button"
                  data-testid="open-offline-sheet"
                  data-sync-state={
                    syncStatus.offlineMode
                      ? 'offline'
                      : !syncStatus.connected
                        ? 'reconnecting'
                        : syncStatus.lastSavedAt
                          ? 'saved'
                          : 'saving'
                  }
                  onClick={() => setOfflineSheetOpen(true)}
                  title={
                    syncStatus.offlineMode
                      ? t('offlineBanner')
                      : !syncStatus.connected
                        ? 'Reconnecting… changes are queued locally.'
                        : syncStatus.lastSavedAt
                          ? `${t('saved')} ${formatRelativeTime(syncStatus.lastSavedAt)}`
                          : 'Saving…'
                  }
                  className="hidden sm:inline-flex items-center gap-1 text-xs text-[#444746] hover:text-[#1F1F1F] px-2 py-1 rounded-full hover:bg-[#E8EDF5] transition-colors whitespace-nowrap shrink-0"
                >
                  {syncStatus.offlineMode ? (
                    <>
                      <CloudOff className="w-3.5 h-3.5 text-amber-700" />
                      <span className="text-amber-800 font-medium">Saved offline</span>
                    </>
                  ) : !syncStatus.connected ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 text-[#5F6368] animate-spin" />
                      <span>Reconnecting…</span>
                    </>
                  ) : syncStatus.lastSavedAt ? (
                    <>
                      <Cloud className="w-3.5 h-3.5 text-[#137333]" />
                      <span>{`${t('saved')} ${formatRelativeTime(syncStatus.lastSavedAt)}`}</span>
                    </>
                  ) : (
                    <>
                      <Cloud className="w-3.5 h-3.5 text-[#5F6368]" />
                      <span>Saving…</span>
                    </>
                  )}
                </button>

                {!canEdit && (
                  <span className="hidden lg:inline-flex items-center gap-1 text-xs font-medium text-[#444746] ml-1 whitespace-nowrap shrink-0">
                    <Lock className="w-3 h-3" />
                    {role === 'commenter' ? t('commentOnly') : t('viewOnly')}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Compact Material 3 Menu Bar with Nested Submenus, 150ms hover-intent & keyboard nav */}
          <div
            ref={menuRef}
            role="menubar"
            className="hidden md:flex items-center gap-0.5 mt-0.5 h-[24px] col-span-2 lg:col-span-1 col-start-1 row-start-2 lg:pl-[76px]"
          >
            {menus.map((menu, idx) => (
                  <div key={`${menu.label}-${idx}`} className="relative">
                    <button
                      type="button"
                      role="menuitem"
                      aria-haspopup="menu"
                      aria-expanded={openMenuIdx === idx}
                      data-menubar-btn="true"
                      data-testid={`menubar-${menu.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                      onClick={() => {
                        clearSubHoverTimer();
                        const next = openMenuIdx === idx ? null : idx;
                        setOpenMenuIdx(next);
                        setOpenSubPath(null);
                        setActiveMenuItemIdx(next !== null ? 0 : -1);
                        setActiveSubItemIdx(-1);
                      }}
                      onKeyDown={(e) => handleMenuBarKeyDown(e, idx)}
                      onMouseEnter={() => {
                        if (openMenuIdx !== null && openMenuIdx !== idx) {
                          clearSubHoverTimer();
                          setOpenMenuIdx(idx);
                          setOpenSubPath(null);
                          setActiveMenuItemIdx(-1);
                          setActiveSubItemIdx(-1);
                        }
                      }}
                      className={`px-1 lg:px-2 py-0.5 text-[11px] lg:text-[13px] rounded-md transition-colors whitespace-nowrap leading-5 ${
                        openMenuIdx === idx
                          ? 'bg-[#E1E7F0] text-[#1F1F1F] font-medium'
                          : 'text-[#444746] hover:bg-[#E8EDF5] hover:text-[#1F1F1F]'
                      }`}
                    >
                      {menu.label}
                    </button>
                    {openMenuIdx === idx && (
                      <div
                        role="menu"
                        className="absolute left-0 top-full mt-1 min-w-[252px] bg-white border border-[#E1E3E1] rounded-xl shadow-[0_8px_24px_rgba(31,31,31,0.14)] py-1.5 z-50 overflow-visible"
                      >
                        {menu.items.map((item, i) => {
                          const hasChildren = Boolean(item.children && item.children.length > 0);
                          const pathKey = `${idx}:${i}`;
                          const isSubOpen = hasChildren && openSubPath === pathKey;
                          const isActiveRow = activeMenuItemIdx === i && !openSubPath;
                          return (
                            <div
                              key={i}
                              className="relative"
                              onMouseEnter={() => {
                                setActiveMenuItemIdx(i);
                                clearSubHoverTimer();
                                subHoverTimerRef.current = window.setTimeout(() => {
                                  setOpenSubPath(hasChildren ? pathKey : null);
                                  setActiveSubItemIdx(-1);
                                }, 150);
                              }}
                            >
                              {item.dividerBefore && <div className="my-1 border-t border-[#E8EAED]" />}
                              <button
                                type="button"
                                role="menuitem"
                                aria-haspopup={hasChildren ? 'menu' : undefined}
                                aria-expanded={hasChildren ? isSubOpen : undefined}
                                disabled={item.disabled}
                                onClick={() => {
                                  clearSubHoverTimer();
                                  if (hasChildren) {
                                    setOpenSubPath(isSubOpen ? null : pathKey);
                                    setActiveSubItemIdx(0);
                                    return;
                                  }
                                  closeMenus();
                                  item.onClick?.();
                                }}
                                className={`w-full flex items-center justify-between gap-3 px-3 py-1.5 text-left text-[13px] text-[#1F1F1F] disabled:opacity-40 disabled:cursor-not-allowed ${
                                  isSubOpen || isActiveRow ? 'bg-[#EDF2FA]' : 'hover:bg-[#EDF2FA]'
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <span className="w-3.5 h-3.5 shrink-0 flex items-center justify-center text-[#0B57D0]">
                                    {item.checked ? <Check className="w-3.5 h-3.5" /> : null}
                                  </span>
                                  <span className="truncate">{item.label}</span>
                                </span>
                                <span className="flex items-center gap-1.5 shrink-0">
                                  {item.shortcut && (
                                    <span className="text-[11px] text-[#5F6368] font-mono">
                                      {item.shortcut}
                                    </span>
                                  )}
                                  {hasChildren && <ChevronRight className="w-3.5 h-3.5 text-[#5F6368]" />}
                                </span>
                              </button>

                              {isSubOpen && item.children && (
                                <div
                                  role="menu"
                                  className="absolute left-full top-[-6px] ml-0.5 min-w-[236px] max-h-[380px] overflow-y-auto thin-scrollbar bg-white border border-[#E1E3E1] rounded-xl shadow-[0_8px_24px_rgba(31,31,31,0.14)] py-1.5 z-[60]"
                                >
                                  {item.children.map((sub, j) => (
                                    <div key={j}>
                                      {sub.dividerBefore && <div className="my-1 border-t border-[#E8EAED]" />}
                                      <button
                                        type="button"
                                        role="menuitem"
                                        disabled={sub.disabled}
                                        onMouseEnter={() => setActiveSubItemIdx(j)}
                                        onClick={() => {
                                          closeMenus();
                                          sub.onClick?.();
                                        }}
                                        className={`w-full flex items-center justify-between gap-3 px-3 py-1.5 text-left text-[13px] text-[#1F1F1F] disabled:opacity-40 disabled:cursor-not-allowed ${
                                          activeSubItemIdx === j ? 'bg-[#EDF2FA]' : 'hover:bg-[#EDF2FA]'
                                        }`}
                                      >
                                        <span className="flex items-center gap-2 min-w-0">
                                          <span className="w-3.5 h-3.5 shrink-0 flex items-center justify-center text-[#0B57D0]">
                                            {sub.checked ? <Check className="w-3.5 h-3.5" /> : null}
                                          </span>
                                          <span className="truncate">
                                            {sub.label}
                                            {sub.sublabel ? (
                                              <span className="ml-1.5 text-[11px] text-[#5F6368]">{sub.sublabel}</span>
                                            ) : null}
                                          </span>
                                        </span>
                                        {sub.shortcut && (
                                          <span className="text-[11px] text-[#5F6368] font-mono shrink-0">
                                            {sub.shortcut}
                                          </span>
                                        )}
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
          </div>

          {/* Right: Language + Collaborator Avatars + History + Comments + Custom + Share */}
          <div className="flex items-center gap-1.5 shrink-0 col-start-2 row-start-1 lg:row-span-2 self-center">
            <div className="hidden sm:flex">
              <LanguageSwitcher compact />
            </div>

            {uniqueUsers.length > 0 && (
              <div
                className="hidden xl:flex items-center -space-x-2 mr-1"
                aria-label={`${uniqueUsers.length} active collaborator${uniqueUsers.length > 1 ? 's' : ''}`}
              >
                {uniqueUsers.slice(0, 4).map((u, idx) => (
                  <div
                    key={u.id || u.email || u.name || idx}
                    title={`${u.name} (${u.email})`}
                    style={{ backgroundColor: u.color }}
                    className="w-7 h-7 rounded-full border-2 border-[#F8FAFD] flex items-center justify-center text-[11px] font-semibold text-white shrink-0"
                  >
                    {getInitials(u.name)}
                  </div>
                ))}
                {uniqueUsers.length > 4 && (
                  <div className="w-7 h-7 rounded-full border-2 border-[#F8FAFD] bg-[#E1E7F0] flex items-center justify-center text-[11px] font-semibold text-[#1F1F1F]">
                    +{uniqueUsers.length - 4}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setOfflineSheetOpen(true)}
              aria-label={
                syncStatus.offlineMode
                  ? t('reconnectNow')
                  : syncStatus.connected
                    ? t('synced')
                    : t('syncing')
              }
              className="sm:hidden p-2 rounded-full text-[#444746] hover:bg-[#E8EDF5]"
            >
              {syncStatus.offlineMode ? (
                <WifiOff className="w-4 h-4 text-amber-700" />
              ) : syncStatus.connected ? (
                <Wifi className="w-4 h-4 text-[#137333]" />
              ) : (
                <WifiOff className="w-4 h-4 text-[#5F6368] animate-pulse" />
              )}
            </button>

            <button
              type="button"
              data-testid="open-command-palette"
              onClick={() => {
                closeMenus();
                setPaletteOpen(true);
              }}
              aria-label="Search menus (Ctrl+K)"
              title="Search menus (Ctrl+K / Alt+/)"
              className="hidden sm:inline-flex p-2 rounded-full text-[#444746] hover:bg-[#E8EDF5] hover:text-[#1F1F1F] transition-colors"
            >
              <Search className="w-[18px] h-[18px]" />
            </button>

            <button
              type="button"
              onClick={onOpenHistory}
              aria-label={t('versionHistory')}
              title={t('versionHistory')}
              className="p-2 rounded-full text-[#444746] hover:bg-[#E8EDF5] hover:text-[#1F1F1F] transition-colors"
            >
              <History className="w-[18px] h-[18px]" />
            </button>

            <button
              type="button"
              onClick={onOpenComments}
              aria-label={`${t('comments')} (${openCommentsCount})`}
              title={t('comments')}
              className="relative p-2 rounded-full text-[#444746] hover:bg-[#E8EDF5] hover:text-[#1F1F1F] transition-colors"
            >
              <MessageSquare className="w-[18px] h-[18px]" />
              {openCommentsCount > 0 && (
                <span
                  style={{ backgroundColor: accent.primary }}
                  className="absolute top-1 right-1 min-w-[14px] h-[14px] px-0.5 rounded-full text-white text-[9px] font-semibold flex items-center justify-center tabular-nums"
                >
                  {openCommentsCount}
                </span>
              )}
            </button>

            {rightActions}

            <button
              type="button"
              onClick={onOpenShare}
              aria-label={t('share')}
              title={t('share')}
              style={{ backgroundColor: accent.primary }}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2 rounded-full hover:opacity-95 active:opacity-90 text-white text-[13px] font-medium transition-opacity whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('share')}</span>
            </button>
          </div>
        </div>

        {/* Rounded Material 3 Pill Formatting Toolbar */}
        {toolbar && (
          <div
            style={{ backgroundColor: accent.pillBg }}
            className="relative z-10 mt-1.5 mb-1 min-h-[38px] px-3 py-1 rounded-full flex items-center gap-1 overflow-x-auto thin-scrollbar"
          >
            {toolbar}
          </div>
        )}
      </header>

      {/* Offline banner when disconnected */}
      {syncStatus.offlineMode && (
        <div className="no-print bg-[#FEF7E0] border-y border-[#F9E2A8] px-4 py-1.5 flex items-center justify-between text-xs text-[#6B4E00] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <CloudOff className="w-3.5 h-3.5 text-[#B06000] shrink-0" />
            <span className="truncate">{t('offlineBanner')}</span>
          </div>
          <button
            type="button"
            onClick={onToggleOffline}
            className="font-semibold text-[#6B4E00] underline underline-offset-2 whitespace-nowrap ml-3 shrink-0"
          >
            {t('reconnectNow')}
          </button>
        </div>
      )}

      {/* Main editor surface + shared right Companion Rail */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        <main className="flex-1 min-w-0 min-h-0 flex overflow-hidden relative">{children}</main>
        <CompanionRail
          activeTool={activeCompanion}
          onSelectTool={setCompanion}
          collaborators={meta.sharedWith}
          owner={{ name: meta.ownerName, email: meta.ownerEmail }}
          currentUser={fallbackUser}
          onOpenShare={onOpenShare}
          accentColor={accent.primary}
        />
      </div>

      <OfflineCacheSheet
        open={offlineSheetOpen}
        onClose={() => setOfflineSheetOpen(false)}
        meta={meta}
        syncStatus={syncStatus}
        accent={accent.primary}
        accentTint={accent.tint}
        onToggleOffline={onToggleOffline}
      />

      <MoveToFolderModal
        open={isMoveOpen}
        target={{ itemType: 'doc', item: meta }}
        onClose={closeMoveDialog}
        onMoved={(result) => {
          if (result.itemType === 'doc') onUpdateMeta?.(result.doc);
        }}
      />

      <DetailsActivityModal
        open={isDetailsOpen}
        meta={meta}
        onClose={closeDetailsDialog}
      />

      {meta.trashed && (
        <div
          data-testid="editor-trashed-banner"
          className="no-print fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-3 px-4 py-2.5 rounded-full bg-[#FCE8E6] border border-[#F6AEA9] shadow-lg text-xs text-[#A50E0E]"
        >
          <Trash2 className="w-4 h-4 shrink-0" />
          <span className="font-medium">{t('trashedBannerText')}</span>
          <button
            type="button"
            disabled={restoringDoc}
            onClick={() => void handleRestoreFromTrash()}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white border border-[#F6AEA9] font-medium hover:bg-[#FDF2F2] disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {t('restoreFileBtn')}
          </button>
        </div>
      )}

      <CommandPalette
        open={paletteOpen}
        menus={menus}
        sharedActions={sharedPaletteActions}
        onClose={() => setPaletteOpen(false)}
        onRestoreFocus={onRestoreEditorFocus}
      />
    </div>
  );
}
