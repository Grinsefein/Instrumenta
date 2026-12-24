import { useState, useEffect, useMemo, useCallback, type ReactNode } from 'react';
import {
  ChevronLeft,
  Star,
  MessageSquare,
  History,
  Share2,
  CloudOff,
  Wifi,
  WifiOff,
  Lock,
  Folder,
  Search,
  Trash2,
  RotateCcw,
  Undo2,
  Redo2,
  MoreVertical,
  Pencil,
} from 'lucide-react';
import type { AwarenessUser, DocKind, DocMeta, DocRole, SyncStatus, UserProfile } from '../lib/types';
import type { AwarenessStore } from '../lib/crdt/workspaceDoc';
import { KindGlyph } from './AppIcons';
import { LanguageSwitcher, useI18n } from '../lib/i18n';
import { CompanionRail, type CompanionTool } from './CompanionRail';
import { OfflineCacheSheet } from './expressive/OfflineCacheSheet';
import { MoveToFolderModal } from './MoveToFolderModal';
import { DetailsActivityModal } from './DetailsActivityModal';
import { CommandPalette } from './CommandPalette';
import { MenuBar } from './MenuBar';
import { PresenceAvatars } from './PresenceAvatars';
import { SyncStatusPill } from './SyncStatusPill';
import { NotificationsBell } from './NotificationsBell';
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
import { useVisualViewport } from '../hooks/useVisualViewport';
import { MobileMenuSheet } from './expressive/MobileMenuSheet';
import { TabletToolbarOverflow } from './expressive/TabletToolbarOverflow';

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
  if (kind === 'form') {
    return {
      primary: '#673AB7',
      primaryHover: '#512DA8',
      tint: '#EDE7F6',
      pillBg: '#F3EFFA',
      text: '#4A148C',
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
  /** External awareness subscription store so cursor moves never re-render EditorShell. */
  awarenessStore?: AwarenessStore;
  onJumpToUser?: (user: AwarenessUser) => void;
  onRetrySync?: () => void;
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
  /** Controlled mobile edit-mode state (< 768px). When false, shows View-Lock Edit Pencil FAB. */
  mobileEditing?: boolean;
  onMobileEditingChange?: (editing: boolean) => void;
  /** Optional keyboard-docked accessory toolbar rendered on mobile while editing. */
  mobileAccessoryBar?: ReactNode;
  /** Optional half-height A_ format bottom sheet rendered on mobile. */
  mobileFormatSheet?: ReactNode;
  /** Hide the horizontal pill toolbar on mobile (< 768px) when mobile chrome replaces it. */
  hideDesktopToolbarOnMobile?: boolean;
  children: ReactNode;
}

export function EditorShell({
  meta,
  role,
  syncStatus,
  awarenessStore,
  onJumpToUser,
  onRetrySync,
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
  mobileEditing,
  onMobileEditingChange,
  mobileAccessoryBar,
  mobileFormatSheet,
  hideDesktopToolbarOnMobile,
  children,
}: EditorShellProps) {
  const { t, locale } = useI18n();
  const { showSnackbar } = useSnackbar();
  const viewport = useVisualViewport();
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [localMobileEditing, setLocalMobileEditing] = useState(false);

  const isMobileEditing = mobileEditing !== undefined ? mobileEditing : localMobileEditing;
  const setMobileEditing = useCallback(
    (next: boolean) => {
      if (onMobileEditingChange) onMobileEditingChange(next);
      else setLocalMobileEditing(next);
    },
    [onMobileEditingChange],
  );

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

  const fallbackUser: UserProfile = currentUser ?? {
    id: 'local',
    name: meta.ownerName,
    email: meta.ownerEmail,
    color: accent.primary,
  };

  return (
    <div className="flex flex-col h-[var(--vvh,100dvh)] w-full overflow-hidden print:h-auto print:overflow-visible bg-[#F8FAFD] text-[#1F1F1F]">
      {/* Material 3 Editor Header */}
      <header className="no-print bg-[#F8FAFD] px-2 md:px-3 pt-1.5 md:pt-2 pb-1 shrink-0 relative z-[45]">
        {/* Mobile Compact Single-Row Top App Bar (< 768px): [←] [Title] [Undo] [Redo] [Comments] [Share] [⋮] */}
        <div
          data-testid="mobile-top-bar"
          className="flex md:hidden items-center gap-0.5 min-h-[44px] w-full min-w-0"
        >
          <button
            type="button"
            onClick={onBack}
            aria-label={t('backHome')}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#444746] hover:bg-[#E1E7F0] active:bg-[#D3E3FD] transition-colors shrink-0 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div className="min-w-0 flex-1 pr-1">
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
                className="font-display text-[15px] font-medium text-[#1F1F1F] px-2 py-0.5 border-2 rounded-md bg-white outline-none w-full leading-tight"
              />
            ) : (
              <button
                type="button"
                data-testid="mobile-editor-title-btn"
                onClick={() => canEdit && setEditingTitle(true)}
                className="font-display text-[15px] font-medium text-[#1F1F1F] hover:bg-[#E8EDF5] px-1.5 py-1 rounded-md truncate w-full text-left leading-tight transition-colors cursor-pointer"
              >
                {meta.title}
              </button>
            )}
          </div>

          {coreActions?.onUndo && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={coreActions.onUndo}
              aria-label="Undo"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[#444746] hover:bg-[#E8EDF5] active:bg-[#D3E3FD] shrink-0 cursor-pointer"
            >
              <Undo2 className="w-[18px] h-[18px]" />
            </button>
          )}

          {coreActions?.onRedo && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={coreActions.onRedo}
              aria-label="Redo"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[#444746] hover:bg-[#E8EDF5] active:bg-[#D3E3FD] shrink-0 cursor-pointer"
            >
              <Redo2 className="w-[18px] h-[18px]" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenComments}
            aria-label={`${t('comments')} (${openCommentsCount})`}
            className="relative w-9 h-9 rounded-full flex items-center justify-center text-[#444746] hover:bg-[#E8EDF5] active:bg-[#D3E3FD] shrink-0 cursor-pointer"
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

          <button
            type="button"
            onClick={onOpenShare}
            aria-label={t('share')}
            style={{ backgroundColor: accent.primary }}
            className="w-9 h-9 rounded-full flex items-center justify-center text-white hover:opacity-95 active:opacity-90 shrink-0 cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            data-testid="mobile-more-menu-btn"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="More options"
            aria-expanded={mobileMenuOpen}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#444746] hover:bg-[#E8EDF5] active:bg-[#D3E3FD] shrink-0 cursor-pointer"
          >
            <MoreVertical className="w-[19px] h-[19px]" />
          </button>
        </div>

        {/* Desktop & Tablet Header (>= 768px) */}
        <div className="hidden md:grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 min-h-[44px] relative z-20">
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

                {/* 4-state Cloud Sync Indicator + interactive popover */}
                <SyncStatusPill
                  syncStatus={syncStatus}
                  accent={accent.primary}
                  onRetrySync={onRetrySync}
                  onOpenOfflineDrawer={() => setOfflineSheetOpen(true)}
                />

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

            <PresenceAvatars
              awarenessStore={awarenessStore}
              currentUser={fallbackUser}
              onJumpToUser={onJumpToUser}
            />

            <div className="hidden sm:flex">
              <NotificationsBell onNavigate={onNavigateDoc ?? (() => onBack())} />
            </div>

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
              className="hidden p-2 rounded-full text-[#444746] hover:bg-[#E8EDF5] cursor-pointer"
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
              className="hidden sm:inline-flex p-2 rounded-full text-[#444746] hover:bg-[#E8EDF5] hover:text-[#1F1F1F] transition-colors cursor-pointer"
            >
              <History className="w-[18px] h-[18px]" />
            </button>

            <button
              type="button"
              onClick={onOpenComments}
              aria-label={`${t('comments')} (${openCommentsCount})`}
              title={t('comments')}
              className="hidden sm:inline-flex relative p-2 rounded-full text-[#444746] hover:bg-[#E8EDF5] hover:text-[#1F1F1F] transition-colors cursor-pointer"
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

        {/* Rounded Material 3 Pill Formatting Toolbar with Tablet ⋯ More Overflow */}
        {toolbar && (
          <TabletToolbarOverflow
            accentBg={accent.pillBg}
            accentColor={accent.primary}
            isTablet={viewport.isTablet}
            isMobile={viewport.isMobile}
            hideOnMobile={Boolean(hideDesktopToolbarOnMobile || (mobileAccessoryBar && isMobileEditing))}
          >
            {toolbar}
          </TabletToolbarOverflow>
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
      <div className="flex-1 min-h-0 flex overflow-hidden print:overflow-visible relative">
        <main className="flex-1 min-w-0 min-h-0 flex overflow-hidden print:overflow-visible relative">{children}</main>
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

      {/* Mobile Drill-Down Menu Bottom Sheet (< 768px) */}
      <MobileMenuSheet
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        menus={resolvedMenus}
        accentColor={accent.primary}
        title={meta.title}
        onOpenCommandPalette={() => setPaletteOpen(true)}
        onRestoreEditorFocus={onRestoreEditorFocus}
      />

      {/* Mobile View-Lock / Edit Pencil FAB (bottom-right) */}
      {canEdit && !meta.trashed && !isMobileEditing && !mobileMenuOpen && !viewport.isKeyboardOpen && (
        <button
          type="button"
          data-testid="mobile-edit-fab"
          onClick={() => {
            setMobileEditing(true);
            window.requestAnimationFrame(() => onRestoreEditorFocus?.());
          }}
          aria-label="Edit"
          style={{
            backgroundColor: accent.primary,
            bottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))',
          }}
          className="no-print md:hidden fixed right-4 z-[62] w-14 h-14 rounded-2xl text-white shadow-[0_6px_20px_rgba(15,23,42,0.24)] flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
        >
          <Pencil className="w-6 h-6" />
        </button>
      )}

      {/* Optional Mobile Keyboard-Docked Accessory Bar & Format Sheet */}
      {isMobileEditing && mobileAccessoryBar}
      {isMobileEditing && mobileFormatSheet}
    </div>
  );
}
