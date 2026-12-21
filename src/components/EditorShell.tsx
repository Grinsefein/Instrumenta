import { useState, useRef, useEffect, useMemo, type ReactNode } from 'react';
import {
  ChevronLeft,
  Search,
  X,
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
} from 'lucide-react';
import type { AwarenessUser, DocKind, DocMeta, DocRole, SyncStatus, UserProfile } from '../lib/types';
import { KindGlyph, formatRelativeTime } from './AppIcons';
import { getInitials } from '../lib/userProfile';
import { LanguageSwitcher, useI18n } from '../lib/i18n';
import { CompanionRail, type CompanionTool } from './CompanionRail';
import { OfflineCacheSheet } from './expressive/OfflineCacheSheet';

export interface MenuDefinition {
  label: string;
  items: {
    label: string;
    shortcut?: string;
    onClick: () => void;
    disabled?: boolean;
    dividerBefore?: boolean;
  }[];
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
  children,
}: EditorShellProps) {
  const { t } = useI18n();
  const accent = getAppAccent(meta.kind);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(meta.title);
  const [openMenuIdx, setOpenMenuIdx] = useState<number | null>(null);
  const [localCompanion, setLocalCompanion] = useState<CompanionTool | null>(null);
  const [offlineSheetOpen, setOfflineSheetOpen] = useState(false);
  const [toolFinderOpen, setToolFinderOpen] = useState(false);
  const [toolFinderQuery, setToolFinderQuery] = useState('');
  const [toolFinderIndex, setToolFinderIndex] = useState(0);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const toolFinderInputRef = useRef<HTMLInputElement | null>(null);

  const activeCompanion = companionTool !== undefined ? companionTool : localCompanion;
  const setCompanion = (next: CompanionTool | null) => {
    if (onCompanionChange) onCompanionChange(next);
    else setLocalCompanion(next);
  };

  useEffect(() => {
    setTitleDraft(meta.title);
  }, [meta.title]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenuIdx(null);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuIdx(null);
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, []);

  const toolFinderItems = useMemo(
    () =>
      menus.flatMap((menu) =>
        menu.items
          .filter((item) => !item.disabled)
          .map((item) => ({ ...item, menuLabel: menu.label }))
      ),
    [menus]
  );
  const filteredToolFinderItems = useMemo(() => {
    const query = toolFinderQuery.trim().toLocaleLowerCase();
    if (!query) return toolFinderItems;
    return toolFinderItems.filter(
      (item) =>
        item.label.toLocaleLowerCase().includes(query) ||
        item.menuLabel.toLocaleLowerCase().includes(query)
    );
  }, [toolFinderItems, toolFinderQuery]);

  useEffect(() => {
    if (!toolFinderOpen) return;
    setToolFinderIndex(0);
    requestAnimationFrame(() => toolFinderInputRef.current?.focus());
  }, [toolFinderOpen]);

  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if ((e.altKey && key === '/') || (e.altKey && e.shiftKey && key === 'z')) {
        e.preventDefault();
        setOpenMenuIdx(null);
        setToolFinderOpen(true);
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);

  const runToolFinderItem = (index: number) => {
    const item = filteredToolFinderItems[index];
    if (!item) return;
    setToolFinderOpen(false);
    setToolFinderQuery('');
    item.onClick();
  };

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

  const canEdit = role === 'owner' || role === 'editor';
  const fallbackUser: UserProfile = currentUser ?? {
    id: 'local',
    name: meta.ownerName,
    email: meta.ownerEmail,
    color: accent.primary,
  };

  return (
    <div className="flex flex-col h-screen w-full overflow-hidden bg-[#F8FAFD] text-[#1F1F1F]">
      {/* Material 3 Editor Header */}
      <header className="no-print bg-[#F8FAFD] px-3 pt-2 pb-1 shrink-0 z-30">
        <div className="flex items-center justify-between gap-2 min-h-[44px]">
          {/* Left: Back + Glyph + Title/Status + Menus */}
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={onBack}
              aria-label={t('backHome')}
              title={t('backHome')}
              className="p-1.5 rounded-full text-[#444746] hover:bg-[#E1E7F0] hover:text-[#1F1F1F] transition-colors shrink-0"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <KindGlyph kind={meta.kind} className="w-7 h-7 shrink-0" />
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
                  onClick={onBack}
                  title={t('moveFolder')}
                  aria-label={t('moveFolder')}
                  className="hidden sm:inline-flex p-1.5 rounded-full hover:bg-[#E8EDF5] text-[#444746] transition-colors shrink-0"
                >
                  <Folder className="w-4 h-4" />
                </button>

                {/* Real Cloud Sync State */}
                <button
                  type="button"
                  data-testid="open-offline-sheet"
                  onClick={() => setOfflineSheetOpen(true)}
                  title={
                    syncStatus.offlineMode
                      ? t('offlineBanner')
                      : syncStatus.connected
                        ? t('synced')
                        : t('syncing')
                  }
                  className="hidden sm:inline-flex items-center gap-1 text-xs text-[#444746] hover:text-[#1F1F1F] px-2 py-1 rounded-full hover:bg-[#E8EDF5] transition-colors whitespace-nowrap shrink-0"
                >
                  {syncStatus.offlineMode ? (
                    <>
                      <CloudOff className="w-3.5 h-3.5 text-amber-700" />
                      <span className="text-amber-800 font-medium">{t('offline')}</span>
                    </>
                  ) : syncStatus.connected ? (
                    <>
                      <Cloud className="w-3.5 h-3.5 text-[#137333]" />
                      <span>
                        {syncStatus.lastSavedAt
                          ? `${t('saved')} ${formatRelativeTime(syncStatus.lastSavedAt)}`
                          : t('synced')}
                      </span>
                    </>
                  ) : (
                    <>
                      <Cloud className="w-3.5 h-3.5 text-[#5F6368]" />
                      <span>{t('syncing')}</span>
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

              {/* Compact Material 3 Menu Bar */}
              <div ref={menuRef} className="hidden md:flex items-center gap-0.5 mt-0.5 h-[24px]">
                {[...menus, {
                  label: t('menuHelp'),
                  items: [{
                    label: t('toolFinder'),
                    shortcut: 'Alt + / · Alt + Shift + Z',
                    onClick: () => setToolFinderOpen(true),
                  }],
                }].map((menu, idx) => (
                  <div key={`${menu.label}-${idx}`} className="relative">
                    <button
                      type="button"
                      onClick={() => setOpenMenuIdx(openMenuIdx === idx ? null : idx)}
                      onMouseEnter={() => {
                        if (openMenuIdx !== null) setOpenMenuIdx(idx);
                      }}
                      className={`px-2 py-0.5 text-[13px] rounded-md transition-colors whitespace-nowrap leading-5 ${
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
                        className="absolute left-0 top-full mt-1 min-w-[236px] bg-white border border-[#E1E3E1] rounded-xl shadow-[0_8px_24px_rgba(31,31,31,0.14)] py-1.5 z-50"
                      >
                        {menu.items.map((item, i) => (
                          <div key={i}>
                            {item.dividerBefore && <div className="my-1 border-t border-[#E8EAED]" />}
                            <button
                              type="button"
                              role="menuitem"
                              disabled={item.disabled}
                              onClick={() => {
                                setOpenMenuIdx(null);
                                item.onClick();
                              }}
                              className="w-full flex items-center justify-between gap-4 px-3.5 py-1.5 text-left text-[13px] text-[#1F1F1F] hover:bg-[#EDF2FA] disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <span className="truncate">{item.label}</span>
                              {item.shortcut && (
                                <span className="text-[11px] text-[#5F6368] font-mono shrink-0">
                                  {item.shortcut}
                                </span>
                              )}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Language + Collaborator Avatars + History + Comments + Custom + Share */}
          <div className="flex items-center gap-1.5 shrink-0">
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
              aria-label={syncStatus.offlineMode ? t('reconnectNow') : t('offline')}
              className="sm:hidden p-2 rounded-full text-[#444746] hover:bg-[#E8EDF5]"
            >
              {syncStatus.offlineMode ? (
                <WifiOff className="w-4 h-4 text-amber-700" />
              ) : (
                <Wifi className="w-4 h-4 text-[#137333]" />
              )}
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
              style={{ backgroundColor: accent.primary }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full hover:opacity-95 active:opacity-90 text-white text-[13px] font-medium transition-opacity whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{t('share')}</span>
            </button>
          </div>
        </div>

        {/* Rounded Material 3 Pill Formatting Toolbar */}
        {toolbar && (
          <div
            style={{ backgroundColor: accent.pillBg }}
            className="mt-1.5 mb-1 min-h-[38px] px-3 py-1 rounded-full flex items-center gap-1 overflow-x-auto thin-scrollbar"
          >
            {toolbar}
          </div>
        )}
        {toolFinderOpen && (
          <div
            className="fixed inset-0 z-[80] flex items-start justify-center bg-black/20 px-4 pt-[12vh]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) {
                setToolFinderOpen(false);
                setToolFinderQuery('');
              }
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-label={t('toolFinder')}
              className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#DADCE0] bg-white shadow-[0_12px_40px_rgba(31,31,31,0.22)]"
            >
              <div className="flex items-center gap-3 border-b border-[#E8EAED] px-4">
                <Search className="h-5 w-5 shrink-0 text-[#5F6368]" />
                <input
                  ref={toolFinderInputRef}
                  role="combobox"
                  aria-expanded="true"
                  aria-controls="tool-finder-results"
                  aria-autocomplete="list"
                  value={toolFinderQuery}
                  onChange={(e) => {
                    setToolFinderQuery(e.target.value);
                    setToolFinderIndex(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setToolFinderOpen(false);
                      setToolFinderQuery('');
                    } else if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      if (filteredToolFinderItems.length > 0) {
                        setToolFinderIndex((index) =>
                          Math.min(index + 1, filteredToolFinderItems.length - 1)
                        );
                      }
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setToolFinderIndex((index) => Math.max(index - 1, 0));
                    } else if (e.key === 'Enter') {
                      e.preventDefault();
                      runToolFinderItem(toolFinderIndex);
                    }
                  }}
                  placeholder={t('toolFinderPlaceholder')}
                  className="h-14 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-[#80868B]"
                />
                <button
                  type="button"
                  aria-label={t('closePanel')}
                  onClick={() => {
                    setToolFinderOpen(false);
                    setToolFinderQuery('');
                  }}
                  className="rounded-full p-2 text-[#5F6368] hover:bg-[#F1F3F4]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div id="tool-finder-results" role="listbox" className="max-h-[min(60vh,480px)] overflow-y-auto p-2">
                {filteredToolFinderItems.length === 0 ? (
                  <p className="px-3 py-8 text-center text-sm text-[#5F6368]">{t('toolFinderEmpty')}</p>
                ) : (
                  filteredToolFinderItems.map((item, index) => (
                    <button
                      type="button"
                      role="option"
                      aria-selected={index === toolFinderIndex}
                      key={`${item.menuLabel}-${item.label}-${index}`}
                      onMouseEnter={() => setToolFinderIndex(index)}
                      onClick={() => runToolFinderItem(index)}
                      className={`flex w-full items-center justify-between gap-4 rounded-lg px-3 py-2.5 text-left text-sm ${
                        index === toolFinderIndex ? 'bg-[#E8F0FE] text-[#174EA6]' : 'text-[#202124] hover:bg-[#F1F3F4]'
                      }`}
                    >
                      <span className="min-w-0 truncate">{item.label}</span>
                      <span className="shrink-0 text-xs text-[#5F6368]">{item.menuLabel}</span>
                    </button>
                  ))
                )}
              </div>
              <p className="border-t border-[#E8EAED] px-4 py-2 text-[11px] text-[#5F6368]">
                {t('toolFinderHint')} · Alt + / · Alt + Shift + Z
              </p>
            </section>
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
    </div>
  );
}
