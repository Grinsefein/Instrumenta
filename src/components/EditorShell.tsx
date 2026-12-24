import { useState, useEffect, useMemo, useCallback, type ReactNode } from 'react';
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
import { CommandPalette } from './CommandPalette';
import { MenuBar } from './MenuBar';
import {
  EditorSharedDialogs,
  copyTextSafely,
  getCanonicalDocUrl,
} from './shared/EditorSharedDialogs';
import {
  ActionRegistry,
  formatShortcut,
  isExportBlocked,
  registerSharedActions,
  type ActionContext,
  type ActionDefinition,
  type SharedDialogKind,
} from '../lib/actions/actionRegistry';
import { apiFetch } from '../lib/auth';
import { useSnackbar } from './expressive/SnackbarProvider';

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

export interface EditorCoreActions {
  onNewFile?: () => void;
  onOpenImport?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onCut?: () => void;
  onCopy?: () => void;
  onPaste?: () => void;
  onPastePlain?: () => void;
  onFindReplace?: () => void;
  hasSelection?: boolean;
}

interface EditorShellProps {
  meta: DocMeta;
  role: DocRole;
  syncStatus: SyncStatus;
  awarenessUsers: AwarenessUser[];
  openCommentsCount: number;
  /** App-specific actions merged into EditorShell's single ActionRegistry. */
  actions?: ActionDefinition[];
  /** Optional submenu labels/ordering for app-specific menu paths. */
  submenus?: Record<string, { label: string; order: number; dividerBefore?: boolean }>;
  /** Editor hooks wired into the shared File/Edit actions registered once in EditorShell. */
  coreActions?: EditorCoreActions;
  toolbar?: ReactNode;
  rightActions?: ReactNode;
  currentUser?: UserProfile;
  companionTool?: CompanionTool | null;
  onCompanionChange?: (tool: CompanionTool | null) => void;
  onBack: () => void;
  onNavigateDoc?: (path: string) => void;
  onRename: (title: string) => void;
  onToggleStar: () => void;
  onOpenComments: () => void;
  onOpenHistory: () => void;
  onOpenShare: () => void;
  onSaveNamedVersion?: (name: string) => Promise<void>;
  onTrashConfirmed?: () => Promise<void>;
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
  actions = [],
  submenus,
  coreActions,
  toolbar,
  rightActions,
  currentUser,
  companionTool,
  onCompanionChange,
  onBack,
  onNavigateDoc,
  onRename,
  onToggleStar,
  onOpenComments,
  onOpenHistory,
  onOpenShare,
  onSaveNamedVersion,
  onTrashConfirmed,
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
  const { t, locale } = useI18n();
  const { showSnackbar } = useSnackbar();
  const accent = getAppAccent(meta.kind);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(meta.title);
  const [localCompanion, setLocalCompanion] = useState<CompanionTool | null>(null);
  const [offlineSheetOpen, setOfflineSheetOpen] = useState(false);
  const [localMoveOpen, setLocalMoveOpen] = useState(false);
  const [localDetailsOpen, setLocalDetailsOpen] = useState(false);
  const [sharedDialog, setSharedDialog] = useState<SharedDialogKind>(null);
  const [restoringDoc, setRestoringDoc] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const isMoveOpen = moveOpen !== undefined ? moveOpen : localMoveOpen;
  const openMoveDialog = useCallback(() => {
    if (onOpenMove) onOpenMove();
    else setLocalMoveOpen(true);
  }, [onOpenMove]);
  const closeMoveDialog = useCallback(() => {
    if (onCloseMove) onCloseMove();
    else setLocalMoveOpen(false);
  }, [onCloseMove]);
  const isDetailsOpen = detailsOpen !== undefined ? detailsOpen : localDetailsOpen;
  const openDetailsDialog = useCallback(() => {
    if (onOpenDetails) onOpenDetails();
    else setLocalDetailsOpen(true);
  }, [onOpenDetails]);
  const closeDetailsDialog = useCallback(() => {
    if (onCloseDetails) onCloseDetails();
    else setLocalDetailsOpen(false);
  }, [onCloseDetails]);

  const activeCompanion = companionTool !== undefined ? companionTool : localCompanion;
  const setCompanion = (next: CompanionTool | null) => {
    if (onCompanionChange) onCompanionChange(next);
    else setLocalCompanion(next);
  };

  useEffect(() => {
    setTitleDraft(meta.title);
  }, [meta.title]);

  const canEdit = (role === 'owner' || role === 'editor') && !meta.trashed;
  const blockExport = isExportBlocked(meta, role);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const copyShareLink = useCallback(() => {
    const url = getCanonicalDocUrl(meta.kind, meta.id);
    void copyTextSafely(url).then((ok) => {
      showSnackbar({
        message: ok ? 'Share link copied to clipboard' : url,
        tone: ok ? 'success' : 'info',
      });
    });
  }, [meta.kind, meta.id, showSnackbar]);

  const handleRestoreFromTrash = async () => {
    setRestoringDoc(true);
    try {
      const res = await apiFetch(`/api/docs/${encodeURIComponent(meta.id)}`, {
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

  // Universal Ctrl+K / Cmd+K / Alt+/ command palette + Ctrl+/ shortcuts dialog
  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if ((e.altKey && e.key === '/') || (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        e.stopPropagation();
        setPaletteOpen((v) => !v);
        return;
      }
      if (mod && !e.shiftKey && !e.altKey && e.key === '/') {
        e.preventDefault();
        e.stopPropagation();
        setSharedDialog('shortcuts');
      }
    };
    window.addEventListener('keydown', onGlobalKey, true);
    return () => window.removeEventListener('keydown', onGlobalKey, true);
  }, []);

  // Build single unified ActionRegistry merging shared + editor-specific actions
  const registry = useMemo(() => {
    const reg = new ActionRegistry();
    registerSharedActions(reg);
    if (submenus) {
      for (const [key, metaDef] of Object.entries(submenus)) {
        reg.defineSubmenu(key, metaDef);
      }
    }
    if (actions.length > 0) {
      reg.registerMany(actions);
    }
    return reg;
  }, [actions, submenus]);

  const actionContext = useMemo<ActionContext>(
    () => ({
      kind: meta.kind,
      meta,
      role,
      canEdit,
      blockExport,
      syncStatus,
      locale,
      t,
      openShare: onOpenShare,
      openMove: openMoveDialog,
      openDetails: openDetailsDialog,
      openComments: onOpenComments,
      openHistory: onOpenHistory,
      openCommandPalette: () => setPaletteOpen(true),
      openSharedDialog: (dlg) => setSharedDialog(dlg),
      toggleOffline: onToggleOffline,
      toggleFullscreen,
      copyShareLink,
      printDocument: () => window.print(),
      onNewFile: coreActions?.onNewFile,
      onOpenImport: coreActions?.onOpenImport,
      onRename: canEdit ? () => setEditingTitle(true) : undefined,
      onUndo: coreActions?.onUndo,
      onRedo: coreActions?.onRedo,
      onCut: coreActions?.onCut,
      onCopy: coreActions?.onCopy,
      onPaste: coreActions?.onPaste,
      onPastePlain: coreActions?.onPastePlain,
      onFindReplace: coreActions?.onFindReplace,
      hasSelection: coreActions?.hasSelection,
    }),
    [
      meta,
      role,
      canEdit,
      blockExport,
      syncStatus,
      locale,
      t,
      onOpenShare,
      openMoveDialog,
      openDetailsDialog,
      onOpenComments,
      onOpenHistory,
      onToggleOffline,
      toggleFullscreen,
      copyShareLink,
      coreActions,
    ],
  );

  const resolvedMenus = useMemo(() => registry.resolveMenus(actionContext), [registry, actionContext]);
  const resolvedCommands = useMemo(() => registry.resolveCommands(actionContext), [registry, actionContext]);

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
    new Map(awarenessUsers.map((u) => [u.user.id || u.user.email || u.user.name, u.user])).values(),
  );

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
              className="p-1.5 rounded-full text-[#444746] hover:bg-[#E1E7F0] hover:text-[#1F1F1F] transition-colors shrink-0 cursor-pointer"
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
                        window.requestAnimationFrame(() => onRestoreEditorFocus?.());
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
                    className="font-display text-[17px] font-medium text-[#1F1F1F] hover:bg-[#E8EDF5] px-2 py-0.5 rounded-md truncate max-w-[220px] sm:max-w-[360px] text-left leading-tight transition-colors cursor-pointer"
                  >
                    {meta.title}
                  </button>
                )}

                <button
                  type="button"
                  onClick={onToggleStar}
                  aria-label={meta.starred ? t('unstarFile') : t('starFile')}
                  title={meta.starred ? t('unstarFile') : t('starFile')}
                  className="p-1.5 rounded-full hover:bg-[#E8EDF5] text-[#444746] hover:text-amber-600 transition-colors shrink-0 cursor-pointer"
                >
                  <Star className={`w-4 h-4 ${meta.starred ? 'fill-amber-400 text-amber-500' : ''}`} />
                </button>

                <button
                  type="button"
                  data-testid="editor-move-folder-btn"
                  disabled={meta.trashed || role !== 'owner'}
                  onClick={openMoveDialog}
                  title={t('moveFolder')}
                  aria-label={t('moveFolder')}
                  className="hidden sm:inline-flex p-1.5 rounded-full hover:bg-[#E8EDF5] text-[#444746] transition-colors shrink-0 disabled:opacity-40 cursor-pointer"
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
                  className="hidden sm:inline-flex items-center gap-1 text-xs text-[#444746] hover:text-[#1F1F1F] px-2 py-1 rounded-full hover:bg-[#E8EDF5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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

          {/* Unified ActionRegistry MenuBar */}
          <MenuBar
            menus={resolvedMenus}
            accentColor={accent.primary}
            onRestoreEditorFocus={onRestoreEditorFocus}
          />

          {/* Right: Language + Collaborator Avatars + Search + History + Comments + Custom + Share */}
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
              className="sm:hidden p-2 rounded-full text-[#444746] hover:bg-[#E8EDF5] cursor-pointer"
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
              onClick={() => setPaletteOpen(true)}
              aria-label={`${t('actionSearchMenus')} (${formatShortcut('Mod+K')})`}
              title={`${t('actionSearchMenus')} (${formatShortcut('Mod+K')} / ${formatShortcut('Alt+/')})`}
              className="hidden sm:inline-flex p-2 rounded-full text-[#444746] hover:bg-[#E8EDF5] hover:text-[#1F1F1F] transition-colors cursor-pointer"
            >
              <Search className="w-[18px] h-[18px]" />
            </button>

            <button
              type="button"
              onClick={onOpenHistory}
              aria-label={t('versionHistory')}
              title={t('versionHistory')}
              className="p-2 rounded-full text-[#444746] hover:bg-[#E8EDF5] hover:text-[#1F1F1F] transition-colors cursor-pointer"
            >
              <History className="w-[18px] h-[18px]" />
            </button>

            <button
              type="button"
              onClick={onOpenComments}
              aria-label={`${t('comments')} (${openCommentsCount})`}
              title={t('comments')}
              className="relative p-2 rounded-full text-[#444746] hover:bg-[#E8EDF5] hover:text-[#1F1F1F] transition-colors cursor-pointer"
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
              className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2 rounded-full hover:opacity-95 active:opacity-90 text-white text-[13px] font-medium transition-opacity whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 cursor-pointer"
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
            className="font-semibold text-[#6B4E00] underline underline-offset-2 whitespace-nowrap ml-3 shrink-0 cursor-pointer"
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

      <EditorSharedDialogs
        active={sharedDialog}
        meta={meta}
        role={role}
        accent={accent.primary}
        onClose={() => setSharedDialog(null)}
        onRestoreFocus={onRestoreEditorFocus}
        onNavigateDoc={onNavigateDoc}
        onUpdateMeta={onUpdateMeta}
        onSaveNamedVersion={onSaveNamedVersion}
        onTrashConfirmed={onTrashConfirmed}
        onNotify={(msg) => showSnackbar({ message: msg, tone: 'info' })}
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
        commands={resolvedCommands}
        onClose={() => setPaletteOpen(false)}
        onRestoreFocus={onRestoreEditorFocus}
      />
    </div>
  );
}
