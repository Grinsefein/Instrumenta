import { useEffect, useMemo, useState } from 'react';
import {
  FolderOpen,
  Folder,
  FolderPlus,
  ChevronRight,
  ChevronDown,
  Star,
  Users,
  Trash2,
  Settings,
  HelpCircle,
  Smartphone,
} from 'lucide-react';
import type { DocKind, FolderMeta } from '../../lib/types';
import { KindGlyph, WorkdeskMark } from '../AppIcons';
import { useI18n } from '../../lib/i18n';

export type HomeFilter = 'all' | 'doc' | 'sheet' | 'slide' | 'form' | 'starred' | 'shared' | 'trash';

interface HomeNavDrawerProps {
  open: boolean;
  activeApp: 'all' | DocKind;
  activeFilter: HomeFilter;
  folders?: FolderMeta[];
  activeFolderId?: string | null;
  onClose: () => void;
  onNavigateApp: (app: 'all' | DocKind) => void;
  onSelectFilter: (filter: HomeFilter) => void;
  onSelectFolder?: (folderId: string | null) => void;
  onCreateFolder?: (parentId: string | null) => void;
  onOpenSettings: () => void;
  onOpenAndroidApps: () => void;
  onOpenHelp: () => void;
  onOpenDriveComingSoon?: () => void;
  onOpenLegal: (kind: 'privacy' | 'terms') => void;
}

export function HomeNavDrawer({
  open,
  activeApp,
  activeFilter,
  folders = [],
  activeFolderId = null,
  onClose,
  onNavigateApp,
  onSelectFilter,
  onSelectFolder,
  onCreateFolder,
  onOpenSettings,
  onOpenAndroidApps,
  onOpenHelp,
  onOpenDriveComingSoon,
  onOpenLegal,
}: HomeNavDrawerProps) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const activeFolders = useMemo(() => folders.filter((f) => f.trashedAt == null), [folders]);

  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, FolderMeta[]>();
    for (const f of activeFolders) {
      const key = f.parentId && activeFolders.some((x) => x.id === f.parentId) ? f.parentId : null;
      const list = map.get(key) ?? [];
      list.push(f);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }
    return map;
  }, [activeFolders]);

  const toggleExpand = (folderId: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const renderFolderTree = (parentId: string | null, depth: number): React.ReactNode => {
    const nodes = childrenByParent.get(parentId) ?? [];
    if (nodes.length === 0) return null;
    return nodes.map((folder) => {
      const children = childrenByParent.get(folder.id) ?? [];
      const hasChildren = children.length > 0;
      const isExpanded = expanded.has(folder.id);
      const isActive = activeFilter === 'all' && activeFolderId === folder.id;
      return (
        <div key={folder.id}>
          <div
            style={{ paddingLeft: `${8 + depth * 14}px` }}
            className={`group flex items-center gap-1 pr-2 min-h-[34px] rounded-full text-[13px] transition-colors ${
              isActive
                ? 'bg-[#E8F0FE] text-[#1967D2] font-medium'
                : 'text-[#202124] hover:bg-[#F1F3F4]'
            }`}
          >
            <button
              type="button"
              onClick={() => hasChildren && toggleExpand(folder.id)}
              aria-label={isExpanded ? 'Collapse folder' : 'Expand folder'}
              className={`w-5 h-5 flex items-center justify-center rounded-full shrink-0 ${
                hasChildren ? 'text-[#5F6368] hover:bg-black/5 cursor-pointer' : 'opacity-0 pointer-events-none'
              }`}
            >
              {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              data-testid={`drawer-folder-${folder.id}`}
              onClick={() => {
                onSelectFolder?.(folder.id);
                onClose();
              }}
              className="flex-1 flex items-center gap-2 min-w-0 py-1 text-left cursor-pointer"
            >
              <Folder className="w-4 h-4 shrink-0 text-[#5F6368] fill-[#5F6368]/15" />
              <span className="truncate">{folder.name}</span>
            </button>
            {onCreateFolder && (
              <button
                type="button"
                title={t('moveNewFolderBtn')}
                aria-label={t('moveNewFolderBtn')}
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                  onCreateFolder(folder.id);
                }}
                className="opacity-0 group-hover:opacity-100 p-1 rounded-full hover:bg-black/10 text-[#5F6368] cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {hasChildren && isExpanded && renderFolderTree(folder.id, depth + 1)}
        </div>
      );
    });
  };

  const headerTitle =
    activeApp === 'doc'
      ? t('navDocs')
      : activeApp === 'sheet'
        ? t('navSheets')
        : activeApp === 'slide'
          ? t('navSlides')
          : activeApp === 'form'
            ? t('navForms')
            : t('navAll');

  const appActiveClass = (app: 'all' | DocKind) => {
    if (activeFilter !== app || (app === 'all' && activeFolderId !== null)) {
      return 'text-[#202124] hover:bg-[#F1F3F4]';
    }
    if (app === 'doc') return 'bg-[#E8F0FE] text-[#1967D2] font-medium';
    if (app === 'sheet') return 'bg-[#E6F4EA] text-[#137333] font-medium';
    if (app === 'slide') return 'bg-[#FEF7E0] text-[#B06000] font-medium';
    if (app === 'form') return 'bg-[#F0EBF8] text-[#673AB7] font-medium';
    return 'bg-[#E8F0FE] text-[#1967D2] font-medium';
  };

  return (
    <div
      className={`fixed inset-0 z-[90] transition-opacity duration-200 ${
        open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
      }`}
      aria-hidden={!open}
    >
      <div
        onClick={onClose}
        className="absolute inset-0 bg-black/25 transition-opacity duration-200"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Navigation menu"
        data-testid="home-nav-drawer"
        className={`relative w-[280px] max-w-[85vw] h-full bg-white shadow-[0_0_24px_rgba(0,0,0,0.18)] flex flex-col transition-transform duration-200 ease-[cubic-bezier(0.2,0.9,0.25,1)] ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-[#E0E0E0] shrink-0">
          {activeApp === 'all' ? (
            <WorkdeskMark className="w-7 h-7 shrink-0" />
          ) : (
            <KindGlyph kind={activeApp} className="w-7 h-7 shrink-0" />
          )}
          <span className="font-display text-[22px] font-normal tracking-tight text-[#444746] truncate">
            {headerTitle}
          </span>
        </div>

        <nav aria-label="Workspace navigation" className="flex-1 overflow-y-auto thin-scrollbar py-2">
          {/* App switchers */}
          <div className="px-2 space-y-0.5 pb-2">
            <button
              type="button"
              data-testid="drawer-link-all"
              onClick={() => {
                onSelectFolder?.(null);
                onNavigateApp('all');
                onClose();
              }}
              className={`w-full min-h-[40px] flex items-center gap-4 px-3 rounded-full text-[14px] transition-colors cursor-pointer ${appActiveClass('all')}`}
            >
              <FolderOpen className="w-5 h-5 shrink-0 text-[#5F6368]" />
              <span className="truncate">{t('navAll')}</span>
            </button>

            <button
              type="button"
              data-testid="drawer-link-doc"
              onClick={() => {
                onNavigateApp('doc');
                onClose();
              }}
              className={`w-full min-h-[40px] flex items-center gap-4 px-3 rounded-full text-[14px] transition-colors cursor-pointer ${appActiveClass('doc')}`}
            >
              <KindGlyph kind="doc" className="w-5 h-5 shrink-0" />
              <span className="truncate">{t('navDocs')}</span>
            </button>

            <button
              type="button"
              data-testid="drawer-link-sheet"
              onClick={() => {
                onNavigateApp('sheet');
                onClose();
              }}
              className={`w-full min-h-[40px] flex items-center gap-4 px-3 rounded-full text-[14px] transition-colors cursor-pointer ${appActiveClass('sheet')}`}
            >
              <KindGlyph kind="sheet" className="w-5 h-5 shrink-0" />
              <span className="truncate">{t('navSheets')}</span>
            </button>

            <button
              type="button"
              data-testid="drawer-link-slide"
              onClick={() => {
                onNavigateApp('slide');
                onClose();
              }}
              className={`w-full min-h-[40px] flex items-center gap-4 px-3 rounded-full text-[14px] transition-colors cursor-pointer ${appActiveClass('slide')}`}
            >
              <KindGlyph kind="slide" className="w-5 h-5 shrink-0" />
              <span className="truncate">{t('navSlides')}</span>
            </button>

            <button
              type="button"
              data-testid="drawer-link-form"
              onClick={() => {
                onNavigateApp('form');
                onClose();
              }}
              className={`w-full min-h-[40px] flex items-center gap-4 px-3 rounded-full text-[14px] transition-colors cursor-pointer ${appActiveClass('form')}`}
            >
              <KindGlyph kind="form" className="w-5 h-5 shrink-0" />
              <span className="truncate">{t('navForms')}</span>
            </button>
          </div>

          <div className="my-1 border-t border-[#E0E0E0]" />

          {/* Secondary filters */}
          <div className="px-2 space-y-0.5 py-2">
            {(
              [
                { key: 'starred' as const, label: t('navStarred'), icon: Star },
                { key: 'shared' as const, label: t('navShared'), icon: Users },
                { key: 'trash' as const, label: t('navTrash'), icon: Trash2 },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = activeFilter === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  data-testid={`drawer-filter-${item.key}`}
                  onClick={() => {
                    onSelectFilter(item.key);
                    onClose();
                  }}
                  className={`w-full min-h-[40px] flex items-center gap-4 px-3 rounded-full text-[14px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#E8F0FE] text-[#1967D2] font-medium'
                      : 'text-[#202124] hover:bg-[#F1F3F4]'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0 text-[#5F6368]" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="my-1 border-t border-[#E0E0E0]" />

          {/* Real Workspace Folder Tree */}
          <div className="px-2 py-2" data-testid="drawer-workspace-folders">
            <div className="px-3 pb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5F6368]">
                {t('foldersHeading')}
              </span>
              {onCreateFolder && (
                <button
                  type="button"
                  data-testid="drawer-new-folder-btn"
                  onClick={() => {
                    onClose();
                    onCreateFolder(null);
                  }}
                  aria-label={t('moveNewFolderBtn')}
                  title={t('moveNewFolderBtn')}
                  className="p-1 rounded-full hover:bg-[#F1F3F4] text-[#5F6368] cursor-pointer"
                >
                  <FolderPlus className="w-4 h-4" />
                </button>
              )}
            </div>
            {activeFolders.length === 0 ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (onCreateFolder) onCreateFolder(null);
                  else onOpenDriveComingSoon?.();
                }}
                className="w-full px-3 py-2 rounded-full text-left text-[13px] text-[#5F6368] hover:bg-[#F1F3F4] flex items-center gap-2.5 cursor-pointer"
              >
                <FolderPlus className="w-4 h-4 shrink-0" />
                <span className="truncate">{t('moveNewFolderBtn')}</span>
              </button>
            ) : (
              <div className="space-y-0.5">{renderFolderTree(null, 0)}</div>
            )}
          </div>

          <div className="my-1 border-t border-[#E0E0E0]" />

          {/* Utilities */}
          <div className="px-2 space-y-0.5 py-2">
            <button
              type="button"
              data-testid="drawer-settings"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="w-full min-h-[40px] flex items-center gap-4 px-3 rounded-full text-[14px] text-[#202124] hover:bg-[#F1F3F4] transition-colors cursor-pointer"
            >
              <Settings className="w-5 h-5 shrink-0 text-[#5F6368]" />
              <span className="truncate">{t('settings')}</span>
            </button>

            <button
              type="button"
              data-testid="open-android-apps"
              onClick={() => {
                onClose();
                onOpenAndroidApps();
              }}
              className="w-full min-h-[40px] flex items-center gap-4 px-3 rounded-full text-[14px] text-[#202124] hover:bg-[#F1F3F4] transition-colors cursor-pointer"
            >
              <Smartphone className="w-5 h-5 shrink-0 text-[#5F6368]" />
              <span className="truncate">{t('androidApps')}</span>
            </button>

            <button
              type="button"
              data-testid="drawer-help"
              onClick={() => {
                onClose();
                onOpenHelp();
              }}
              className="w-full min-h-[40px] flex items-center gap-4 px-3 rounded-full text-[14px] text-[#202124] hover:bg-[#F1F3F4] transition-colors cursor-pointer"
            >
              <HelpCircle className="w-5 h-5 shrink-0 text-[#5F6368]" />
              <span className="truncate">{t('helpFeedback')}</span>
            </button>
          </div>
        </nav>

        <div className="px-5 py-3.5 text-[12px] text-[#5F6368] flex items-center gap-1.5 shrink-0 border-t border-[#F1F3F4]">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenLegal('privacy');
            }}
            className="hover:text-[#202124] hover:underline cursor-pointer"
          >
            {t('privacy')}
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenLegal('terms');
            }}
            className="hover:text-[#202124] hover:underline cursor-pointer"
          >
            {t('terms')}
          </button>
        </div>
      </aside>
    </div>
  );
}
