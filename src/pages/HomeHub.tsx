import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Menu,
  Search,
  LayoutGrid,
  List,
  MoreVertical,
  ChevronsUpDown,
  ChevronDown,
  ArrowDownAZ,
  FolderOpen,
  Users,
  Star,
  Copy,
  Trash2,
  RotateCcw,
  X,
  Check,
  Eye,
  EyeOff,
  Folder,
  FolderPlus,
  ChevronRight,
  Home,
  Pencil,
} from 'lucide-react';
import type { DocKind, DocMeta, FolderMeta, TemplateItem, UserProfile } from '../lib/types';
import { MoveToFolderModal, type MoveTarget } from '../components/MoveToFolderModal';
import { NotificationsBell } from '../components/NotificationsBell';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { WORKSPACE_TEMPLATES } from '../lib/templates';
import {
  DriveGlyph,
  KindGlyph,
  WorkdeskMark,
  formatOpenedDate,
} from '../components/AppIcons';
import { AndroidAppsModal } from '../components/expressive/AndroidAppsModal';
import { getInitials, getLocalUserProfile, saveLocalUserProfile, pickColor } from '../lib/userProfile';
import { importDocFile, importSheetFile } from '../lib/export/exporters';
import { useI18n } from '../lib/i18n';
import { AuthDialog } from '../components/AuthDialog';
import { useSnackbar } from '../components/expressive/SnackbarProvider';
import { apiFetch, authUserToProfile, logoutAccount, useAuth } from '../lib/auth';
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import { HomeNavDrawer, type HomeFilter } from '../components/home/HomeNavDrawer';
import { AccountSwitcherPopover } from '../components/home/AccountSwitcherPopover';
import { HomeTemplateCard } from '../components/home/HomeTemplateCard';
import {
  FullPageTemplateGallery,
  readRecentTemplateIds,
  recordRecentTemplateId,
} from '../components/home/FullPageTemplateGallery';
import { DocCardPreview } from '../components/home/DocCardPreview';
import { WorkspaceStorageModal } from '../components/home/WorkspaceStorageModal';
import {
  HomeHelpModal,
  HomeLegalModal,
  HomeSettingsModal,
} from '../components/home/HomeUtilityModals';

interface HomeHubProps {
  initialSection: 'all' | DocKind;
  onNavigate: (path: string) => void;
}

type OwnerFilter = 'anyone' | 'me' | 'not_me';
type SortOrder = 'opened' | 'modified' | 'title';

const HIDE_TEMPLATES_KEY = 'workdesk_hide_templates_v1';

function defaultViewModeFor(section: 'all' | DocKind): 'grid' | 'list' {
  return section === 'sheet' ? 'list' : 'grid';
}

function readHideTemplates(): boolean {
  try {
    return localStorage.getItem(HIDE_TEMPLATES_KEY) === '1';
  } catch {
    return false;
  }
}

export function HomeHub({ initialSection, onNavigate }: HomeHubProps) {
  const { t } = useI18n();
  const { showSnackbar } = useSnackbar();
  const auth = useAuth();

  const [docs, setDocs] = useState<DocMeta[]>([]);
  const [folderItems, setFolderItems] = useState<FolderMeta[]>([]);
  const [allFolders, setAllFolders] = useState<FolderMeta[]>([]);
  const [breadcrumbs, setBreadcrumbs] = useState<FolderMeta[]>([]);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [totalItems, setTotalItems] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMoreItems, setHasMoreItems] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filter, setFilter] = useState<HomeFilter>(initialSection);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [ownerFilter, setOwnerFilter] = useState<OwnerFilter>('anyone');
  const [sortOrder, setSortOrder] = useState<SortOrder>('opened');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(() => defaultViewModeFor(initialSection));
  const [hideTemplates, setHideTemplates] = useState<boolean>(() => readHideTemplates());

  // Overlays & modals
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [ownerMenuOpen, setOwnerMenuOpen] = useState(false);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [storageOpen, setStorageOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [legalKind, setLegalKind] = useState<'privacy' | 'terms' | null>(null);
  const [androidModalOpen, setAndroidModalOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [moveTarget, setMoveTarget] = useState<MoveTarget | null>(null);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [createFolderParentId, setCreateFolderParentId] = useState<string | null>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [renameFolderTarget, setRenameFolderTarget] = useState<FolderMeta | null>(null);
  const [renameFolderName, setRenameFolderName] = useState('');
  const [renamingFolder, setRenamingFolder] = useState(false);
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<FolderMeta | null>(null);
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState<DocMeta | null>(null);

  const [creatingTemplateId, setCreatingTemplateId] = useState<string | null>(null);
  const [rowMenu, setRowMenu] = useState<{ doc: DocMeta; x: number; y: number } | null>(null);
  const [folderMenu, setFolderMenu] = useState<{ folder: FolderMeta; x: number; y: number } | null>(null);

  const [localUser, setLocalUser] = useState<UserProfile>(() => getLocalUserProfile());
  const user = useMemo(
    () => (auth.user ? authUserToProfile(auth.user) : localUser),
    [auth.user, localUser]
  );
  const [draftName, setDraftName] = useState(user.name);
  const [draftEmail, setDraftEmail] = useState(user.email);
  const [importBusy, setImportBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const launcherRef = useRef<HTMLDivElement | null>(null);
  const ownerMenuRef = useRef<HTMLDivElement | null>(null);
  const sortMenuRef = useRef<HTMLDivElement | null>(null);
  const templateMenuRef = useRef<HTMLDivElement | null>(null);
  const PAGE_SIZE = 40;

  useEffect(() => {
    setFilter(initialSection);
    setViewMode(defaultViewModeFor(initialSection));
    if (initialSection !== 'all') setActiveFolderId(null);
  }, [initialSection]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (launcherRef.current && !launcherRef.current.contains(target)) setLauncherOpen(false);
      if (ownerMenuRef.current && !ownerMenuRef.current.contains(target)) setOwnerMenuOpen(false);
      if (sortMenuRef.current && !sortMenuRef.current.contains(target)) setSortMenuOpen(false);
      if (templateMenuRef.current && !templateMenuRef.current.contains(target)) setTemplateMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const fetchFolders = async () => {
    try {
      const qs = new URLSearchParams();
      if (!auth.token && user.email) qs.set('userEmail', user.email);
      const res = await apiFetch(`/api/folders${qs.toString() ? `?${qs.toString()}` : ''}`);
      if (res.ok) {
        const data = (await res.json()) as { folders: FolderMeta[] };
        setAllFolders(data.folders ?? []);
      }
    } catch {
      // ignore offline folder fetch failure gracefully
    }
  };

  const fetchWorkspaceItems = async (cursor: string | null = null, append = false) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('filter', filter);
      params.set('owner', ownerFilter);
      params.set('sort', sortOrder === 'title' ? 'title' : 'modified');
      params.set('limit', String(PAGE_SIZE));
      if (debouncedSearch) {
        params.set('q', debouncedSearch);
        params.set('folderId', '*');
      } else if (filter === 'all') {
        params.set('folderId', activeFolderId ?? 'root');
      } else {
        params.set('folderId', '*');
      }
      if (cursor) params.set('cursor', cursor);
      if (!auth.token && user.email) params.set('userEmail', user.email);

      const res = await apiFetch(`/api/workspace/items?${params.toString()}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? 'Could not load workspace files');
      }
      const data = (await res.json()) as {
        folders: FolderMeta[];
        docs: DocMeta[];
        breadcrumbs?: FolderMeta[];
        total?: number;
        nextCursor?: string | null;
        hasMore?: boolean;
      };
      setFolderItems((prev) => (append ? [...prev, ...(data.folders ?? [])] : data.folders ?? []));
      setDocs((prev) => (append ? [...prev, ...(data.docs ?? [])] : data.docs ?? []));
      if (!append) setBreadcrumbs(data.breadcrumbs ?? []);
      setTotalItems(data.total ?? ((data.folders?.length ?? 0) + (data.docs?.length ?? 0)));
      setNextCursor(data.nextCursor ?? null);
      setHasMoreItems(Boolean(data.hasMore && data.nextCursor));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach workspace server');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    void fetchFolders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.token, user.email]);

  useEffect(() => {
    void fetchWorkspaceItems(null, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.token, user.email, debouncedSearch, activeFolderId, filter, ownerFilter, sortOrder]);

  const toggleHideTemplates = () => {
    setHideTemplates((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(HIDE_TEMPLATES_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
    setTemplateMenuOpen(false);
  };

  const activeApp: 'all' | DocKind =
    filter === 'doc' || filter === 'sheet' || filter === 'slide' || filter === 'form' ? filter : initialSection;

  const groupedSheetDocs = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const thirtyDaysAgo = startOfToday - 30 * 86400000;

    const today: DocMeta[] = [];
    const prev30: DocMeta[] = [];
    const earlier: DocMeta[] = [];

    for (const d of docs) {
      if (d.updatedAt >= startOfToday) today.push(d);
      else if (d.updatedAt >= thirtyDaysAgo) prev30.push(d);
      else earlier.push(d);
    }

    const groups: { key: string; label: string; items: DocMeta[] }[] = [];
    if (today.length > 0) groups.push({ key: 'today', label: t('groupToday'), items: today });
    if (prev30.length > 0) groups.push({ key: 'prev30', label: t('groupPrev30'), items: prev30 });
    if (earlier.length > 0) groups.push({ key: 'earlier', label: t('groupEarlier'), items: earlier });
    return groups;
  }, [docs, t]);

  const stripAspect: 'portrait' | 'sheet' | 'slide' =
    filter === 'sheet' || filter === 'form' ? 'sheet' : filter === 'slide' ? 'slide' : 'portrait';

  const stripTemplates = useMemo(() => {
    const recentIds = readRecentTemplateIds();
    if (filter === 'doc' || filter === 'sheet' || filter === 'slide' || filter === 'form') {
      const pool = WORKSPACE_TEMPLATES.filter((tpl) => tpl.kind === filter);
      const blank = pool.find((tpl) => tpl.category === 'blank');
      const matched = recentIds
        .map((id) => pool.find((tpl) => tpl.id === id))
        .filter((tpl): tpl is TemplateItem => Boolean(tpl && tpl.category !== 'blank'));
      const rest = pool.filter(
        (tpl) => tpl.category !== 'blank' && !matched.some((m) => m.id === tpl.id)
      );
      return [blank, ...matched, ...rest].filter((x): x is TemplateItem => Boolean(x)).slice(0, 6);
    }
    return [
      WORKSPACE_TEMPLATES.find((tpl) => tpl.id === 'doc-blank')!,
      WORKSPACE_TEMPLATES.find((tpl) => tpl.id === 'sheet-blank')!,
      WORKSPACE_TEMPLATES.find((tpl) => tpl.id === 'slide-blank')!,
      WORKSPACE_TEMPLATES.find((tpl) => tpl.id === 'form-blank')!,
      WORKSPACE_TEMPLATES.find((tpl) => tpl.id === 'doc-resume')!,
      WORKSPACE_TEMPLATES.find((tpl) => tpl.id === 'form-quiz')!,
    ].filter(Boolean);
  }, [filter]);

  const createFromTemplate = async (template: TemplateItem) => {
    setCreatingTemplateId(template.id);
    try {
      const fallbackTitle = template.name.startsWith('Blank')
        ? `Untitled ${template.kind === 'doc' ? 'document' : template.kind === 'sheet' ? 'spreadsheet' : template.kind === 'form' ? 'form' : 'presentation'}`
        : template.name;
      const res = await apiFetch('/api/docs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: template.kind,
          title: fallbackTitle,
          ownerName: user.name,
          ownerEmail: user.email,
          templateId: template.id,
          folderId: activeFolderId,
        }),
      });
      if (res.ok) {
        recordRecentTemplateId(template.id);
        const data = (await res.json()) as { doc: DocMeta };
        setGalleryOpen(false);
        onNavigate(`/${data.doc.kind}s/${data.doc.id}`);
      } else {
        showSnackbar({ message: 'Could not create file from template.', tone: 'error' });
      }
    } catch {
      showSnackbar({ message: 'Could not reach the workspace server.', tone: 'error' });
    } finally {
      setCreatingTemplateId(null);
    }
  };

  const toggleStar = async (doc: DocMeta) => {
    const next = !doc.starred;
    setDocs((prev) =>
      filter === 'starred' && !next
        ? prev.filter((d) => d.id !== doc.id)
        : prev.map((d) => (d.id === doc.id ? { ...d, starred: next } : d)),
    );
    try {
      const res = await apiFetch(`/api/docs/${doc.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          starred: next,
          userEmail: user.email,
          userName: user.name,
        }),
      });
      if (!res.ok) {
        void fetchWorkspaceItems(null, false);
        showSnackbar({ message: 'Could not update star status.', tone: 'error' });
      }
    } catch {
      void fetchWorkspaceItems(null, false);
      showSnackbar({ message: 'Could not reach the workspace server.', tone: 'error' });
    }
  };

  const duplicateDoc = async (doc: DocMeta) => {
    try {
      const res = await apiFetch(`/api/docs/${doc.id}/duplicate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actorName: user.name,
          actorEmail: user.email,
          userEmail: user.email,
          userName: user.name,
        }),
      });
      if (res.ok) {
        await fetchWorkspaceItems(null, false);
        showSnackbar({ message: `Duplicated “${doc.title}”.`, tone: 'success' });
      } else {
        showSnackbar({ message: 'Could not duplicate that file.', tone: 'error' });
      }
    } catch {
      showSnackbar({ message: 'Could not reach the workspace server.', tone: 'error' });
    }
  };

  const moveToTrash = async (doc: DocMeta) => {
    const next = !doc.trashed;
    try {
      const res = await apiFetch(`/api/docs/${doc.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trashed: next,
          userEmail: user.email,
          userName: user.name,
        }),
      });
      if (!res.ok) {
        showSnackbar({ message: 'Could not update file status.', tone: 'error' });
        return;
      }
      await fetchWorkspaceItems(null, false);
      showSnackbar({
        message: next ? `Moved “${doc.title}” to Trash.` : `Restored “${doc.title}”.`,
        tone: 'info',
      });
    } catch {
      showSnackbar({ message: 'Could not reach the workspace server.', tone: 'error' });
    }
  };

  const handleConfirmDeleteDoc = async () => {
    if (!confirmDeleteDoc) return;
    const doc = confirmDeleteDoc;
    setConfirmDeleteDoc(null);
    const snapshot = docs;
    setDocs((prev) => prev.filter((d) => d.id !== doc.id));
    try {
      const qs = !auth.token && user.email ? `?userEmail=${encodeURIComponent(user.email)}` : '';
      const res = await apiFetch(`/api/docs/${doc.id}${qs}`, { method: 'DELETE' });
      if (!res.ok) {
        setDocs(snapshot);
        showSnackbar({ message: 'Only the owner can delete this file permanently.', tone: 'error' });
        return;
      }
      setTotalItems((n) => Math.max(0, n - 1));
      showSnackbar({ message: `Deleted “${doc.title}” permanently.`, tone: 'info' });
    } catch {
      setDocs(snapshot);
      showSnackbar({ message: 'Could not reach the workspace server.', tone: 'error' });
    }
  };

  const openDoc = (doc: DocMeta) => {
    if (doc.trashed) {
      showSnackbar({
        message: 'This file is in Trash. Restore it from the menu to open or edit.',
        tone: 'info',
      });
      return;
    }
    onNavigate(`/${doc.kind}s/${doc.id}`);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportBusy(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      const baseTitle = file.name.replace(/\.[^.]+$/, '') || 'Imported file';

      if (ext === 'csv' || ext === 'xlsx') {
        const parsed = await importSheetFile(file);
        const res = await apiFetch('/api/docs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'sheet',
            title: baseTitle,
            ownerName: user.name,
            ownerEmail: user.email,
            templateId: 'sheet-blank',
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { doc: DocMeta };
          sessionStorage.setItem(`workdesk_import_sheet_${data.doc.id}`, JSON.stringify(parsed));
          onNavigate(`/sheets/${data.doc.id}`);
        }
      } else {
        const sanitizedHtml = await importDocFile(file);
        const res = await apiFetch('/api/docs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'doc',
            title: baseTitle,
            ownerName: user.name,
            ownerEmail: user.email,
            templateId: 'doc-blank',
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { doc: DocMeta };
          sessionStorage.setItem(`workdesk_import_doc_${data.doc.id}`, sanitizedHtml);
          onNavigate(`/docs/${data.doc.id}`);
        }
      }
    } catch {
      showSnackbar({ message: 'Could not import that file.', tone: 'error' });
    } finally {
      setImportBusy(false);
    }
  };

  const saveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftName.trim() || !draftEmail.trim()) return;
    const next: UserProfile = {
      ...user,
      name: draftName.trim(),
      email: draftEmail.trim().toLowerCase(),
      color: pickColor(draftEmail.trim().toLowerCase()),
    };
    setLocalUser(next);
    saveLocalUserProfile(next);
    setEditProfileOpen(false);
    showSnackbar({ message: 'Profile updated.', tone: 'success' });
  };

  const handleSignOut = async () => {
    const previousName = user.name;
    await logoutAccount();
    setAccountOpen(false);
    showSnackbar({ message: `Signed out of ${previousName}'s account.`, tone: 'info' });
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    setCreatingFolder(true);
    try {
      const res = await apiFetch('/api/folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmed,
          parentId: createFolderParentId,
          userEmail: user.email,
          userName: user.name,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { folder: FolderMeta };
        setNewFolderName('');
        setNewFolderOpen(false);
        await fetchFolders();
        await fetchWorkspaceItems(null, false);
        showSnackbar({ message: `Created folder “${data.folder.name}”.`, tone: 'success' });
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        showSnackbar({ message: data.error ?? 'Could not create folder.', tone: 'error' });
      }
    } catch {
      showSnackbar({ message: 'Could not reach the workspace server.', tone: 'error' });
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleRenameFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameFolderTarget) return;
    const trimmed = renameFolderName.trim();
    if (!trimmed) return;
    setRenamingFolder(true);
    try {
      const res = await apiFetch(`/api/folders/${renameFolderTarget.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmed,
          userEmail: user.email,
          userName: user.name,
        }),
      });
      if (res.ok) {
        setRenameFolderTarget(null);
        await fetchFolders();
        await fetchWorkspaceItems(null, false);
        showSnackbar({ message: `Renamed folder to “${trimmed}”.`, tone: 'success' });
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        showSnackbar({ message: data.error ?? 'Could not rename folder.', tone: 'error' });
      }
    } catch {
      showSnackbar({ message: 'Could not reach the workspace server.', tone: 'error' });
    } finally {
      setRenamingFolder(false);
    }
  };

  const toggleFolderTrash = async (folder: FolderMeta, trashed: boolean) => {
    try {
      const res = await apiFetch(`/api/folders/${folder.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trashed,
          userEmail: user.email,
          userName: user.name,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        showSnackbar({ message: data.error ?? 'Could not update folder.', tone: 'error' });
        return;
      }
      if (trashed && activeFolderId === folder.id) {
        setActiveFolderId(folder.parentId ?? null);
      }
      await fetchFolders();
      await fetchWorkspaceItems(null, false);
      showSnackbar({
        message: trashed ? `Moved folder “${folder.name}” to Trash.` : `Restored folder “${folder.name}”.`,
        tone: 'info',
      });
    } catch {
      showSnackbar({ message: 'Could not reach the workspace server.', tone: 'error' });
    }
  };

  const handleConfirmDeleteFolder = async () => {
    if (!deleteFolderTarget) return;
    const target = deleteFolderTarget;
    setDeleteFolderTarget(null);
    try {
      const params = new URLSearchParams();
      if (target.trashedAt != null) params.set('cascade', '1');
      if (!auth.token && user.email) params.set('userEmail', user.email);
      const res = await apiFetch(
        `/api/folders/${target.id}${params.toString() ? `?${params.toString()}` : ''}`,
        { method: 'DELETE' },
      );
      if (res.ok) {
        await fetchFolders();
        await fetchWorkspaceItems(null, false);
        if (activeFolderId === target.id) setActiveFolderId(target.parentId ?? null);
        showSnackbar({
          message:
            target.trashedAt != null
              ? `Deleted folder “${target.name}” permanently.`
              : `Deleted folder “${target.name}”.`,
          tone: 'info',
        });
      } else {
        showSnackbar({ message: 'Could not delete folder.', tone: 'error' });
      }
    } catch {
      showSnackbar({ message: 'Could not reach the workspace server.', tone: 'error' });
    }
  };

  const handleOpenWorkspaceFolders = () => {
    setFilter('all');
    setActiveFolderId(null);
    onNavigate('/');
  };

  const handleNavigateApp = (app: 'all' | DocKind) => {
    if (app === 'all') onNavigate('/');
    else onNavigate(`/${app}s`);
  };

  const openOverflowMenu = (doc: DocMeta, e: React.MouseEvent) => {
    e.stopPropagation();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setFolderMenu(null);
    setRowMenu({ doc, x: Math.max(8, rect.left - 180), y: rect.bottom + 4 });
  };

  const openFolderOverflowMenu = (folder: FolderMeta, e: React.MouseEvent) => {
    e.stopPropagation();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setRowMenu(null);
    setFolderMenu({ folder, x: Math.max(8, rect.left - 160), y: rect.bottom + 4 });
  };

  const overflowMenuItems = useMemo<ContextMenuItem[]>(() => {
    if (!rowMenu) return [];
    const doc = rowMenu.doc;
    if (doc.trashed) {
      return [
        { label: t('restore'), icon: <RotateCcw className="w-4 h-4" />, onClick: () => moveToTrash(doc) },
        {
          label: t('deleteForever'),
          icon: <Trash2 className="w-4 h-4" />,
          danger: true,
          dividerBefore: true,
          onClick: () => setConfirmDeleteDoc(doc),
        },
      ];
    }
    return [
      {
        label: doc.starred ? t('unstarFile') : t('starFile'),
        icon: <Star className={`w-4 h-4 ${doc.starred ? 'fill-amber-400 text-amber-500' : ''}`} />,
        onClick: () => toggleStar(doc),
      },
      {
        label: 'Move to folder',
        icon: <Folder className="w-4 h-4" />,
        onClick: () => setMoveTarget({ itemType: 'doc', item: doc }),
      },
      { label: t('duplicate'), icon: <Copy className="w-4 h-4" />, onClick: () => duplicateDoc(doc) },
      {
        label: t('moveToTrash'),
        icon: <Trash2 className="w-4 h-4" />,
        danger: true,
        dividerBefore: true,
        onClick: () => moveToTrash(doc),
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowMenu, t]);

  const folderMenuItems = useMemo<ContextMenuItem[]>(() => {
    if (!folderMenu) return [];
    const folder = folderMenu.folder;
    if (folder.trashedAt != null) {
      return [
        {
          label: t('restore'),
          icon: <RotateCcw className="w-4 h-4" />,
          onClick: () => void toggleFolderTrash(folder, false),
        },
        {
          label: t('deleteForever'),
          icon: <Trash2 className="w-4 h-4" />,
          danger: true,
          dividerBefore: true,
          onClick: () => setDeleteFolderTarget(folder),
        },
      ];
    }
    return [
      {
        label: 'Open folder',
        icon: <FolderOpen className="w-4 h-4" />,
        onClick: () => {
          setFilter('all');
          setSearch('');
          setActiveFolderId(folder.id);
        },
      },
      {
        label: 'New subfolder',
        icon: <FolderPlus className="w-4 h-4" />,
        onClick: () => {
          setCreateFolderParentId(folder.id);
          setNewFolderName('');
          setNewFolderOpen(true);
        },
      },
      {
        label: 'Rename',
        icon: <Pencil className="w-4 h-4" />,
        onClick: () => {
          setRenameFolderTarget(folder);
          setRenameFolderName(folder.name);
        },
      },
      {
        label: 'Move to folder',
        icon: <Folder className="w-4 h-4" />,
        onClick: () => setMoveTarget({ itemType: 'folder', item: folder }),
      },
      {
        label: t('moveToTrash'),
        icon: <Trash2 className="w-4 h-4" />,
        danger: true,
        dividerBefore: true,
        onClick: () => void toggleFolderTrash(folder, true),
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folderMenu, t]);

  const headerAppTitle =
    activeApp === 'doc'
      ? t('navDocs')
      : activeApp === 'sheet'
        ? t('navSheets')
        : activeApp === 'slide'
          ? t('navSlides')
          : activeApp === 'form'
            ? t('navForms')
            : t('navAll');

  const startNewLabel =
    filter === 'doc'
      ? t('startNewDoc')
      : filter === 'sheet'
        ? t('startNewSheet')
        : filter === 'slide'
          ? t('startNewSlide')
          : filter === 'form'
            ? t('startNewForm')
            : t('startNewFile');

  const sectionTitle =
    filter === 'doc'
      ? t('recentDocs')
      : filter === 'sheet'
        ? t('recentSheets')
        : filter === 'slide'
          ? t('recentSlides')
          : filter === 'form'
            ? t('recentForms')
            : filter === 'starred'
              ? t('navStarred')
              : filter === 'shared'
                ? t('navShared')
                : filter === 'trash'
                  ? t('navTrash')
                  : t('recentFiles');

  const ownerLabel =
    ownerFilter === 'me'
      ? t('ownedByMe')
      : ownerFilter === 'not_me'
        ? t('notOwnedByMe')
        : t('anyoneOwns');

  const showTemplateBand =
    !hideTemplates && filter !== 'trash' && filter !== 'starred' && filter !== 'shared';

  const stripGridClass =
    stripAspect === 'portrait'
      ? 'flex sm:grid overflow-x-auto sm:overflow-visible thin-scrollbar pb-1 sm:pb-0 -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-3.5 sm:gap-5 [&>button]:w-[138px] sm:[&>button]:w-auto'
      : 'flex sm:grid overflow-x-auto sm:overflow-visible thin-scrollbar pb-1 sm:pb-0 -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5 sm:gap-5 [&>button]:w-[172px] sm:[&>button]:w-auto';

  const cardGridClass =
    filter === 'slide' || filter === 'sheet' || filter === 'form'
      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5'
      : 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 sm:gap-5';

  const renderToolbarControls = () => (
    <div className="flex items-center gap-1 sm:gap-2 shrink-0">
      {/* Owner filter dropdown */}
      <div className="relative" ref={ownerMenuRef}>
        <button
          type="button"
          data-testid="owner-filter-trigger"
          onClick={() => setOwnerMenuOpen((v) => !v)}
          className="h-9 px-2.5 sm:px-3 rounded-[4px] hover:bg-[#F1F3F4] inline-flex items-center gap-1 text-[13.5px] font-medium text-[#3C4043] whitespace-nowrap cursor-pointer"
        >
          <span className="hidden sm:inline">{ownerLabel}</span>
          <span className="sm:hidden">Owner</span>
          <ChevronDown className="w-4 h-4 text-[#5F6368]" />
        </button>
        {ownerMenuOpen && (
          <div
            role="menu"
            className="absolute right-0 top-full mt-1 w-48 bg-white rounded-lg shadow-[0_4px_16px_rgba(32,33,36,0.16)] border border-[#E0E0E0] py-1.5 z-40"
          >
            {(
              [
                { key: 'anyone' as const, label: t('anyoneOwns') },
                { key: 'me' as const, label: t('ownedByMe') },
                { key: 'not_me' as const, label: t('notOwnedByMe') },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOwnerFilter(opt.key);
                  setOwnerMenuOpen(false);
                }}
                className="w-full px-3.5 py-2 text-left text-[13.5px] text-[#202124] hover:bg-[#F1F3F4] flex items-center justify-between gap-2 cursor-pointer"
              >
                <span>{opt.label}</span>
                {ownerFilter === opt.key && <Check className="w-4 h-4 text-[#1A73E8]" />}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* View toggle (single icon matching reference screenshots) */}
      <button
        type="button"
        data-testid="view-mode-toggle"
        onClick={() => setViewMode((m) => (m === 'grid' ? 'list' : 'grid'))}
        aria-label={viewMode === 'grid' ? t('listView') : t('gridView')}
        title={viewMode === 'grid' ? t('listView') : t('gridView')}
        className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] transition-colors cursor-pointer"
      >
        {viewMode === 'grid' ? <List className="w-5 h-5" /> : <LayoutGrid className="w-5 h-5" />}
      </button>

      {/* Sort dropdown (A-Z) */}
      <div className="relative" ref={sortMenuRef}>
        <button
          type="button"
          data-testid="sort-menu-trigger"
          onClick={() => setSortMenuOpen((v) => !v)}
          aria-label="Sort options"
          title="Sort options"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] transition-colors cursor-pointer"
        >
          <ArrowDownAZ className="w-5 h-5" />
        </button>
        {sortMenuOpen && (
          <div
            role="menu"
            className="absolute right-0 top-full mt-1 w-48 bg-white rounded-lg shadow-[0_4px_16px_rgba(32,33,36,0.16)] border border-[#E0E0E0] py-1.5 z-40"
          >
            {(
              [
                { key: 'opened' as const, label: t('sortLastOpened') },
                { key: 'modified' as const, label: t('sortLastModified') },
                { key: 'title' as const, label: t('sortTitleAZ') },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                role="menuitem"
                onClick={() => {
                  setSortOrder(opt.key);
                  setSortMenuOpen(false);
                }}
                className="w-full px-3.5 py-2 text-left text-[13.5px] text-[#202124] hover:bg-[#F1F3F4] flex items-center justify-between gap-2 cursor-pointer"
              >
                <span>{opt.label}</span>
                {sortOrder === opt.key && <Check className="w-4 h-4 text-[#1A73E8]" />}
              </button>
            ))}
          </div>
        )}
      </div>

      {filter === 'all' && (
        <button
          type="button"
          data-testid="new-folder-btn"
          onClick={() => {
            setCreateFolderParentId(activeFolderId);
            setNewFolderName('');
            setNewFolderOpen(true);
          }}
          aria-label="New folder"
          title="New folder"
          className="h-9 px-2.5 rounded-full flex items-center gap-1.5 text-[13px] font-medium text-[#3C4043] hover:bg-[#F1F3F4] transition-colors cursor-pointer"
        >
          <FolderPlus className="w-4 h-4 text-[#5F6368]" />
          <span className="hidden sm:inline">New folder</span>
        </button>
      )}

      {/* Folder / Import file button */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".docx,.md,.markdown,.html,.htm,.txt,.csv,.xlsx"
        onChange={handleImportFile}
        className="hidden"
      />
      <button
        type="button"
        data-testid="import-file-button"
        disabled={importBusy}
        onClick={() => fileInputRef.current?.click()}
        aria-label={importBusy ? t('importing') : t('importBtn')}
        title={importBusy ? t('importing') : 'Open file picker (import .docx, .md, .html, .csv, .xlsx)'}
        className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] disabled:opacity-50 transition-colors cursor-pointer"
      >
        <FolderOpen className="w-5 h-5" />
      </button>
    </div>
  );

  const renderListRow = (doc: DocMeta) => {
    const isMine = doc.ownerEmail.toLowerCase() === user.email.toLowerCase();
    return (
      <div
        key={doc.id}
        role="button"
        tabIndex={0}
        onClick={() => openDoc(doc)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openDoc(doc);
          }
        }}
        className={`h-[52px] px-3 sm:px-4 rounded-full grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1.8fr)_180px_180px_44px] items-center gap-3 transition-colors cursor-pointer ${
          doc.trashed ? 'opacity-70 hover:bg-[#F1F3F4]' : 'hover:bg-[#F1F3F4]'
        }`}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <KindGlyph kind={doc.kind} className="w-5 h-5 shrink-0" />
          <span className="text-[14px] font-medium text-[#202124] truncate">
            {doc.title}
          </span>
          {doc.sharedWith.length > 0 && (
            <Users className="w-4 h-4 text-[#5F6368] shrink-0" aria-label="Shared" />
          )}
        </div>

        <div className="hidden md:block text-[13px] text-[#5F6368] truncate">
          {isMine ? t('ownerMe') : doc.ownerName || '—'}
        </div>

        <div className="hidden md:block text-[13px] text-[#5F6368] tabular-nums truncate">
          {formatOpenedDate(doc.updatedAt)}
        </div>

        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={(e) => openOverflowMenu(doc, e)}
            aria-label={`More actions for ${doc.title}`}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#DADCE0]/60 transition-colors cursor-pointer"
          >
            <MoreVertical className="w-4.5 h-4.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#202124]">
      {/* Reference-faithful white top bar (NO Upgrade pill!) */}
      <header className="sticky top-0 z-30 h-16 bg-white px-2 sm:px-4 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
        {/* Left: Hamburger + App glyph + App title */}
        <div className="flex items-center gap-1 sm:gap-2 min-w-0 shrink-0">
          <button
            type="button"
            data-testid="home-menu-button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Main menu"
            className="w-11 h-11 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] transition-colors shrink-0 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => handleNavigateApp(activeApp)}
            className="flex items-center gap-2.5 pr-2 py-1 rounded-lg hover:bg-[#F8F9FA] transition-colors shrink-0 cursor-pointer"
          >
            {activeApp === 'all' ? (
              <WorkdeskMark className="w-8 h-8 shrink-0" />
            ) : (
              <KindGlyph kind={activeApp} className="w-8 h-8 shrink-0" />
            )}
            <span className="font-display text-[22px] font-normal tracking-tight text-[#444746] leading-none whitespace-nowrap">
              {headerAppTitle}
            </span>
          </button>
        </div>

        {/* Center: Rounded search pill (#F0F4F9) on desktop; icon button + expandable bar on mobile */}
        <div className="hidden sm:flex flex-1 max-w-[720px] px-4">
          <div className="relative flex items-center w-full bg-[#F0F4F9] focus-within:bg-white focus-within:shadow-[0_1px_1px_0_rgba(65,69,73,.3),0_1px_3px_1px_rgba(65,69,73,.15)] rounded-full h-12 transition-all">
            <Search className="w-5 h-5 text-[#444746] absolute left-4 pointer-events-none" />
            <input
              type="search"
              data-testid="home-search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search (owner:, type:docs|sheets|slides|forms|folder, is:starred, in:trash)"
              title="Supports operators: owner:name, type:docs|sheets|slides|forms|folder, is:starred, in:trash"
              aria-label={t('searchShort')}
              className="w-full h-full bg-transparent pl-12 pr-9 text-[15px] text-[#202124] placeholder:text-[#444746] outline-none rounded-full"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#E0E0E0]/60 absolute right-1.5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Right: Mobile Search Toggle + 3x3 App Launcher + Profile Avatar */}
        <div className="flex items-center gap-0.5 sm:gap-2 shrink-0 pr-1">
          <button
            type="button"
            data-testid="mobile-search-toggle"
            onClick={() => setMobileSearchOpen((v) => !v)}
            aria-label={t('searchShort')}
            className="sm:hidden w-10 h-10 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] transition-colors cursor-pointer"
          >
            <Search className="w-5 h-5" />
          </button>
          <PWAInstallButton />
          <NotificationsBell onNavigate={onNavigate} />
          <div className="relative" ref={launcherRef}>
            <button
              type="button"
              data-testid="app-launcher-button"
              onClick={() => {
                setAccountOpen(false);
                setLauncherOpen((v) => !v);
              }}
              aria-label="Apps"
              title="Workspace apps"
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] transition-colors cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current" aria-hidden="true">
                <circle cx="5" cy="5" r="2" />
                <circle cx="12" cy="5" r="2" />
                <circle cx="19" cy="5" r="2" />
                <circle cx="5" cy="12" r="2" />
                <circle cx="12" cy="12" r="2" />
                <circle cx="19" cy="12" r="2" />
                <circle cx="5" cy="19" r="2" />
                <circle cx="12" cy="19" r="2" />
                <circle cx="19" cy="19" r="2" />
              </svg>
            </button>

            {launcherOpen && (
              <div
                role="menu"
                data-testid="app-launcher-popover"
                className="absolute right-0 top-full mt-2 w-[264px] bg-[#E9EEF6] rounded-[24px] p-3 shadow-[0_6px_24px_rgba(31,31,31,0.18)] z-50 animate-m3-pop"
              >
                <div className="bg-white rounded-[20px] p-3 grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setLauncherOpen(false);
                      handleNavigateApp('all');
                    }}
                    className="flex flex-col items-center gap-1.5 py-2.5 px-1 rounded-xl hover:bg-[#F0F4F9] cursor-pointer"
                  >
                    <WorkdeskMark className="w-8 h-8" />
                    <span className="text-[12px] text-[#202124] truncate max-w-full">{t('navAll')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLauncherOpen(false);
                      handleNavigateApp('doc');
                    }}
                    className="flex flex-col items-center gap-1.5 py-2.5 px-1 rounded-xl hover:bg-[#F0F4F9] cursor-pointer"
                  >
                    <KindGlyph kind="doc" className="w-8 h-8" />
                    <span className="text-[12px] text-[#202124]">{t('navDocs')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLauncherOpen(false);
                      handleNavigateApp('sheet');
                    }}
                    className="flex flex-col items-center gap-1.5 py-2.5 px-1 rounded-xl hover:bg-[#F0F4F9] cursor-pointer"
                  >
                    <KindGlyph kind="sheet" className="w-8 h-8" />
                    <span className="text-[12px] text-[#202124]">{t('navSheets')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLauncherOpen(false);
                      handleNavigateApp('slide');
                    }}
                    className="flex flex-col items-center gap-1.5 py-2.5 px-1 rounded-xl hover:bg-[#F0F4F9] cursor-pointer"
                  >
                    <KindGlyph kind="slide" className="w-8 h-8" />
                    <span className="text-[12px] text-[#202124]">{t('navSlides')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="launcher-forms-button"
                    onClick={() => {
                      setLauncherOpen(false);
                      handleNavigateApp('form');
                    }}
                    className="flex flex-col items-center gap-1.5 py-2.5 px-1 rounded-xl hover:bg-[#F0EBF8] cursor-pointer"
                  >
                    <KindGlyph kind="form" className="w-8 h-8" />
                    <span className="text-[12px] text-[#202124]">{t('navForms')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="launcher-folders-button"
                    onClick={() => {
                      setLauncherOpen(false);
                      handleOpenWorkspaceFolders();
                    }}
                    className="flex flex-col items-center gap-1.5 py-2.5 px-1 rounded-xl hover:bg-[#F0F4F9] cursor-pointer"
                  >
                    <DriveGlyph className="w-8 h-8" />
                    <span className="text-[12px] text-[#202124]">Folders</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            data-account-trigger="true"
            data-testid="account-avatar-button"
            onClick={() => {
              setLauncherOpen(false);
              setAccountOpen((v) => !v);
            }}
            aria-label={`Account: ${user.name}`}
            title={`${user.name} (${user.email})`}
            style={{ backgroundColor: user.color }}
            className="w-9 h-9 rounded-full text-white text-[13px] font-medium flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity cursor-pointer"
          >
            {getInitials(user.name)}
          </button>
        </div>
      </header>

      {/* Expandable mobile search bar */}
      {mobileSearchOpen && (
        <div className="sm:hidden px-3 pb-3 bg-white border-b border-[#E8EAED]">
          <div className="relative flex items-center w-full bg-[#F0F4F9] focus-within:bg-white focus-within:shadow-[0_1px_4px_rgba(32,33,36,0.16)] rounded-full h-11">
            <Search className="w-4.5 h-4.5 text-[#444746] absolute left-4 pointer-events-none" />
            <input
              type="search"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchFiles')}
              aria-label={t('searchShort')}
              className="w-full h-full bg-transparent pl-11 pr-10 text-[15px] text-[#202124] placeholder:text-[#5F6368] outline-none rounded-full"
            />
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setMobileSearchOpen(false);
              }}
              aria-label="Close search"
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#E0E0E0]/60 absolute right-1.5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Full-width #F1F3F4 Template Gallery Band */}
      {showTemplateBand && (
        <section
          aria-label={startNewLabel}
          className="w-full bg-[#F1F3F4] border-b border-[#E0E0E0]/50"
        >
          <div className="max-w-[1150px] mx-auto px-4 sm:px-6 pt-4 pb-6">
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <h2 className="text-[15px] sm:text-[16px] font-normal text-[#202124] truncate">
                <span className="hidden sm:inline">{startNewLabel}</span>
                <span className="sm:hidden">Start new</span>
              </h2>

              <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                <button
                  type="button"
                  data-testid="open-template-gallery"
                  onClick={() => setGalleryOpen(true)}
                  className="h-9 px-3 rounded-[4px] hover:bg-[#E2E5E9] inline-flex items-center gap-2 text-[14px] font-medium text-[#202124] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>{t('templateGallery')}</span>
                  <ChevronsUpDown className="w-4 h-4 text-[#5F6368]" />
                </button>

                <span className="h-5 w-px bg-[#DADCE0] mx-1 hidden sm:block" aria-hidden="true" />

                <div className="relative" ref={templateMenuRef}>
                  <button
                    type="button"
                    onClick={() => setTemplateMenuOpen((v) => !v)}
                    aria-label="Template options"
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#E2E5E9] transition-colors cursor-pointer"
                  >
                    <MoreVertical className="w-4.5 h-4.5" />
                  </button>
                  {templateMenuOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 top-full mt-1 w-48 bg-white rounded-lg shadow-[0_4px_16px_rgba(32,33,36,0.16)] border border-[#E0E0E0] py-1.5 z-40"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={toggleHideTemplates}
                        className="w-full px-3.5 py-2 text-left text-[13.5px] text-[#202124] hover:bg-[#F1F3F4] flex items-center gap-2.5 cursor-pointer"
                      >
                        <EyeOff className="w-4 h-4 text-[#5F6368]" />
                        <span>{t('hideTemplates')}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className={stripGridClass}>
              {stripTemplates.map((tpl) => (
                <HomeTemplateCard
                  key={tpl.id}
                  template={tpl}
                  aspect={stripAspect}
                  disabled={Boolean(creatingTemplateId)}
                  onClick={() => createFromTemplate(tpl)}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Main white recent files section */}
      <main className="flex-1 bg-white">
        <div className="max-w-[1150px] mx-auto px-4 sm:px-6 py-5 sm:py-6">
          {/* Show templates restore affordance if hidden */}
          {hideTemplates && filter !== 'trash' && filter !== 'starred' && filter !== 'shared' && (
            <div className="mb-3 flex justify-end">
              <button
                type="button"
                onClick={toggleHideTemplates}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12.5px] font-medium text-[#1A73E8] hover:bg-[#E8F0FE] transition-colors cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{t('showTemplates')}</span>
              </button>
            </div>
          )}

          {/* Header toolbar row */}
          {viewMode === 'list' && filter === 'sheet' && groupedSheetDocs.length > 0 ? (
            <div className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1.8fr)_180px_180px_auto] items-center gap-3 pb-3 px-2 sm:px-4">
              <h1 className="text-[15px] font-medium text-[#202124]">
                {groupedSheetDocs[0].label}
              </h1>
              <div className="hidden md:flex items-center">
                {/* Owner dropdown aligned over Owner column */}
                <div className="relative" ref={ownerMenuRef}>
                  <button
                    type="button"
                    data-testid="owner-filter-trigger"
                    onClick={() => setOwnerMenuOpen((v) => !v)}
                    className="h-9 px-2.5 rounded-[4px] hover:bg-[#F1F3F4] inline-flex items-center gap-1 text-[13.5px] font-medium text-[#3C4043] whitespace-nowrap cursor-pointer"
                  >
                    <span>{ownerLabel}</span>
                    <ChevronDown className="w-4 h-4 text-[#5F6368]" />
                  </button>
                  {ownerMenuOpen && (
                    <div
                      role="menu"
                      className="absolute left-0 top-full mt-1 w-48 bg-white rounded-lg shadow-[0_4px_16px_rgba(32,33,36,0.16)] border border-[#E0E0E0] py-1.5 z-40"
                    >
                      {(
                        [
                          { key: 'anyone' as const, label: t('anyoneOwns') },
                          { key: 'me' as const, label: t('ownedByMe') },
                          { key: 'not_me' as const, label: t('notOwnedByMe') },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOwnerFilter(opt.key);
                            setOwnerMenuOpen(false);
                          }}
                          className="w-full px-3.5 py-2 text-left text-[13.5px] text-[#202124] hover:bg-[#F1F3F4] flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span>{opt.label}</span>
                          {ownerFilter === opt.key && <Check className="w-4 h-4 text-[#1A73E8]" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="hidden md:block text-[13.5px] font-medium text-[#3C4043] truncate">
                {t('lastOpenedByMe')}
              </div>
              <div className="flex items-center gap-1 justify-end">
                <button
                  type="button"
                  data-testid="view-mode-toggle"
                  onClick={() => setViewMode('grid')}
                  aria-label={t('gridView')}
                  title={t('gridView')}
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] transition-colors cursor-pointer"
                >
                  <LayoutGrid className="w-5 h-5" />
                </button>
                <div className="relative" ref={sortMenuRef}>
                  <button
                    type="button"
                    data-testid="sort-menu-trigger"
                    onClick={() => setSortMenuOpen((v) => !v)}
                    aria-label="Sort options"
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] transition-colors cursor-pointer"
                  >
                    <ArrowDownAZ className="w-5 h-5" />
                  </button>
                  {sortMenuOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 top-full mt-1 w-48 bg-white rounded-lg shadow-[0_4px_16px_rgba(32,33,36,0.16)] border border-[#E0E0E0] py-1.5 z-40"
                    >
                      {(
                        [
                          { key: 'opened' as const, label: t('sortLastOpened') },
                          { key: 'modified' as const, label: t('sortLastModified') },
                          { key: 'title' as const, label: t('sortTitleAZ') },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setSortOrder(opt.key);
                            setSortMenuOpen(false);
                          }}
                          className="w-full px-3.5 py-2 text-left text-[13.5px] text-[#202124] hover:bg-[#F1F3F4] flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span>{opt.label}</span>
                          {sortOrder === opt.key && <Check className="w-4 h-4 text-[#1A73E8]" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".docx,.md,.markdown,.html,.htm,.txt,.csv,.xlsx"
                  onChange={handleImportFile}
                  className="hidden"
                />
                <button
                  type="button"
                  data-testid="import-file-button"
                  disabled={importBusy}
                  onClick={() => fileInputRef.current?.click()}
                  aria-label={t('importBtn')}
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] transition-colors cursor-pointer"
                >
                  <FolderOpen className="w-5 h-5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 mb-4">
              <h1 className="text-[15px] sm:text-[16px] font-medium text-[#202124] truncate">
                <span className="hidden sm:inline">{sectionTitle}</span>
                <span className="sm:hidden">
                  {filter === 'starred' || filter === 'shared' || filter === 'trash'
                    ? sectionTitle
                    : 'Recent'}
                </span>
              </h1>
              {renderToolbarControls()}
            </div>
          )}

          {/* Folder breadcrumbs */}
          {filter === 'all' && !debouncedSearch && (activeFolderId !== null || folderItems.length > 0) && (
            <nav
              aria-label="Folder breadcrumbs"
              data-testid="folder-breadcrumbs"
              className="mb-3 flex items-center gap-1 text-[13px] text-[#444746] overflow-x-auto thin-scrollbar"
            >
              <button
                type="button"
                onClick={() => setActiveFolderId(null)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md whitespace-nowrap cursor-pointer ${
                  activeFolderId === null ? 'font-medium text-[#1F1F1F] bg-[#F1F3F4]' : 'hover:bg-[#F1F3F4]'
                }`}
              >
                <Home className="w-3.5 h-3.5" />
                Workspace
              </button>
              {breadcrumbs.map((crumb) => (
                <span key={crumb.id} className="inline-flex items-center gap-1 shrink-0">
                  <ChevronRight className="w-3.5 h-3.5 text-[#5F6368]" />
                  <button
                    type="button"
                    onClick={() => setActiveFolderId(crumb.id)}
                    className={`px-2 py-1 rounded-md whitespace-nowrap cursor-pointer ${
                      activeFolderId === crumb.id ? 'font-medium text-[#1F1F1F] bg-[#F1F3F4]' : 'hover:bg-[#F1F3F4]'
                    }`}
                  >
                    {crumb.name}
                  </button>
                </span>
              ))}
            </nav>
          )}

          {/* Folder grid */}
          {folderItems.length > 0 && (
            <div className="mb-5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
              {folderItems.map((folder) => {
                const isTrashed = folder.trashedAt != null;
                return (
                  <div
                    key={folder.id}
                    data-testid={`folder-card-${folder.id}`}
                    className={`group flex items-center justify-between gap-1.5 pl-3.5 pr-1.5 py-2 rounded-xl border transition-colors ${
                      isTrashed
                        ? 'border-[#E0E0E0] bg-[#F8F9FA]/70 opacity-75'
                        : 'border-[#DFE1E5] bg-[#F8F9FA] hover:bg-[#EDF2FA] hover:border-[#C2D7FA]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (isTrashed) {
                          showSnackbar({
                            message: 'This folder is in Trash. Restore it from the menu to open.',
                            tone: 'info',
                          });
                          return;
                        }
                        setFilter('all');
                        setSearch('');
                        setActiveFolderId(folder.id);
                      }}
                      className="flex items-center gap-2.5 min-w-0 flex-1 py-0.5 text-left cursor-pointer"
                    >
                      <Folder className="w-5 h-5 text-[#5F6368] fill-[#5F6368]/15 shrink-0" />
                      <span className="text-[13.5px] font-medium text-[#202124] truncate">{folder.name}</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`folder-menu-btn-${folder.id}`}
                      onClick={(e) => openFolderOverflowMenu(folder, e)}
                      aria-label={`More actions for folder ${folder.name}`}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-white shrink-0 cursor-pointer"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Content States */}
          {loading ? (
            <div className={cardGridClass}>
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="aspect-[3/4] rounded-[4px] bg-[#F8F9FA] border border-[#E0E0E0] animate-pulse"
                />
              ))}
            </div>
          ) : error ? (
            <div className="border border-[#E0E0E0] rounded-[4px] py-12 px-6 text-center space-y-3">
              <p className="text-[15px] text-[#C5221F] font-medium">{error}</p>
              <button
                type="button"
                onClick={() => void fetchWorkspaceItems(null, false)}
                className="px-5 py-2 text-[13.5px] font-medium bg-[#1A73E8] text-white rounded-full hover:bg-[#1765CC] cursor-pointer"
              >
                Try again
              </button>
            </div>
          ) : docs.length === 0 && folderItems.length === 0 ? (
            <div
              data-testid="home-empty-state"
              className="border border-[#E0E0E0] rounded-[4px] bg-white py-12 px-6 text-center space-y-1.5"
            >
              <p className="text-[16px] font-normal text-[#202124]">
                {search.trim()
                  ? t('noFilesMatch')
                  : activeFolderId
                    ? 'This folder is empty.'
                    : filter === 'slide'
                      ? t('noPresentationsYet')
                      : filter === 'form'
                        ? t('noFormsYet')
                        : t('noFilesYet')}
              </p>
              <p className="text-[14px] text-[#5F6368]">
                {filter === 'trash'
                  ? t('emptyTrashHint')
                  : activeFolderId
                    ? 'Move existing files here or create a new file from a template.'
                    : filter === 'slide'
                      ? t('noPresentationsHint')
                      : filter === 'form'
                        ? t('noFormsHint')
                        : t('emptyCreateHint')}
              </p>
            </div>
          ) : docs.length === 0 ? null : viewMode === 'grid' ? (
            <div className={cardGridClass}>
              {docs.map((doc) => {
                const previewAspect =
                  filter === 'slide'
                    ? 'aspect-[16/9]'
                    : filter === 'sheet' || filter === 'form'
                      ? 'aspect-[16/10]'
                      : 'aspect-[3/4]';
                return (
                  <div
                    key={doc.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => openDoc(doc)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openDoc(doc);
                      }
                    }}
                    className={`group rounded-[4px] border border-[#DFE1E5] bg-white overflow-hidden transition-colors flex flex-col cursor-pointer ${
                      doc.trashed
                        ? 'opacity-75 hover:border-[#9AA0A6]'
                        : doc.kind === 'sheet'
                          ? 'hover:border-[#0F9D58]'
                          : doc.kind === 'slide'
                            ? 'hover:border-[#E37400]'
                            : doc.kind === 'form'
                              ? 'hover:border-[#673AB7]'
                              : 'hover:border-[#1A73E8]'
                    }`}
                  >
                    <div className={`w-full ${previewAspect} overflow-hidden bg-[#F8F9FA]`}>
                      <DocCardPreview doc={doc} />
                    </div>

                    <div className="border-t border-[#DFE1E5] px-3.5 py-2.5 bg-white flex flex-col gap-1">
                      <div className="text-[13.5px] font-medium text-[#202124] truncate">
                        {doc.title}
                      </div>
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <KindGlyph kind={doc.kind} className="w-4 h-4 shrink-0" />
                          {doc.sharedWith.length > 0 && (
                            <Users className="w-3.5 h-3.5 text-[#5F6368] shrink-0" aria-label="Shared" />
                          )}
                          <span className="text-[12px] text-[#5F6368] tabular-nums truncate">
                            {t('openedPrefix')} {formatOpenedDate(doc.updatedAt)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => openOverflowMenu(doc, e)}
                          aria-label={`More actions for ${doc.title}`}
                          className="w-7 h-7 -mr-1.5 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] shrink-0 cursor-pointer"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : filter === 'sheet' ? (
            <div className="space-y-4">
              {groupedSheetDocs.map((group, groupIdx) => (
                <div key={group.key}>
                  {groupIdx > 0 && (
                    <h2 className="text-[14px] font-medium text-[#202124] px-3 sm:px-4 pt-2 pb-2">
                      {group.label}
                    </h2>
                  )}
                  <div className="space-y-0.5">{group.items.map(renderListRow)}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-0.5">{docs.map(renderListRow)}</div>
          )}

          {hasMoreItems && (
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                data-testid="load-more-docs"
                disabled={loadingMore}
                onClick={() => void fetchWorkspaceItems(nextCursor, true)}
                className="px-5 py-2 rounded-full border border-[#DADCE0] bg-white text-[13.5px] font-medium text-[#1A73E8] hover:bg-[#F8F9FA] disabled:opacity-50 cursor-pointer"
              >
                {loadingMore ? 'Loading…' : `Load more (${folderItems.length + docs.length} of ${totalItems})`}
              </button>
            </div>
          )}
        </div>
      </main>

      {/* Slide-out left navigation drawer */}
      <HomeNavDrawer
        open={drawerOpen}
        activeApp={activeApp}
        activeFilter={filter}
        folders={allFolders}
        activeFolderId={activeFolderId}
        onClose={() => setDrawerOpen(false)}
        onNavigateApp={handleNavigateApp}
        onSelectFilter={(next) => {
          setFilter(next);
          if (next !== 'all') setActiveFolderId(null);
        }}
        onSelectFolder={(fid) => {
          setFilter('all');
          setSearch('');
          setActiveFolderId(fid);
        }}
        onCreateFolder={(parentId) => {
          setCreateFolderParentId(parentId);
          setNewFolderName('');
          setNewFolderOpen(true);
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAndroidApps={() => setAndroidModalOpen(true)}
        onOpenHelp={() => setHelpOpen(true)}
        onOpenLegal={(kind) => setLegalKind(kind)}
      />

      {/* Account switcher popover with real local storage quota (no paid rows) */}
      <AccountSwitcherPopover
        open={accountOpen}
        user={user}
        isAuthenticated={Boolean(auth.user)}
        onClose={() => setAccountOpen(false)}
        onOpenAuth={() => setAuthOpen(true)}
        onEditLocalProfile={() => {
          setDraftName(user.name);
          setDraftEmail(user.email);
          setEditProfileOpen(true);
        }}
        onSignOut={handleSignOut}
        onOpenStorageManager={() => setStorageOpen(true)}
        onOpenLegal={(kind) => setLegalKind(kind)}
      />

      {/* Full-page Template Gallery */}
      {galleryOpen && (
        <FullPageTemplateGallery
          activeApp={activeApp}
          busyId={creatingTemplateId}
          onBack={() => setGalleryOpen(false)}
          onSelect={createFromTemplate}
        />
      )}

      {/* Overflow action menu (docs) */}
      <ContextMenu
        open={Boolean(rowMenu)}
        x={rowMenu?.x ?? 0}
        y={rowMenu?.y ?? 0}
        items={overflowMenuItems}
        onClose={() => setRowMenu(null)}
      />

      {/* Overflow action menu (folders) */}
      <ContextMenu
        open={Boolean(folderMenu)}
        x={folderMenu?.x ?? 0}
        y={folderMenu?.y ?? 0}
        items={folderMenuItems}
        onClose={() => setFolderMenu(null)}
      />

      {/* Local Profile Editor Modal */}
      {editProfileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-profile-title"
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4 animate-m3-scrim"
          onClick={() => setEditProfileOpen(false)}
        >
          <form
            onSubmit={saveProfile}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-[24px] border border-[#E0E0E0] shadow-[0_16px_48px_rgba(15,23,42,0.2)] overflow-hidden animate-m3-pop"
          >
            <div className="px-6 pt-5 pb-3 border-b border-[#E8EAED] flex items-center justify-between">
              <h2 id="edit-profile-title" className="font-display text-lg font-medium text-[#202124]">
                {t('profileTitle')}
              </h2>
              <button
                type="button"
                onClick={() => setEditProfileOpen(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label htmlFor="profile-name" className="block text-xs font-medium text-[#3C4043] mb-1">
                  {t('displayName')}
                </label>
                <input
                  id="profile-name"
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="w-full text-sm px-3.5 py-2 border border-[#DADCE0] rounded-lg focus:border-[#1A73E8] outline-none"
                />
              </div>
              <div>
                <label htmlFor="profile-email" className="block text-xs font-medium text-[#3C4043] mb-1">
                  {t('email')}
                </label>
                <input
                  id="profile-email"
                  type="email"
                  value={draftEmail}
                  onChange={(e) => setDraftEmail(e.target.value)}
                  className="w-full text-sm px-3.5 py-2 border border-[#DADCE0] rounded-lg focus:border-[#1A73E8] outline-none"
                />
              </div>
            </div>
            <div className="px-6 py-4 bg-[#F8F9FA] border-t border-[#E8EAED] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditProfileOpen(false)}
                className="px-4 py-2 text-sm text-[#3C4043] hover:bg-[#E8EAED] rounded-full cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-sm font-medium bg-[#1A73E8] text-white rounded-full hover:bg-[#1765CC] cursor-pointer"
              >
                {t('save')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Supporting modals */}
      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} />
      <WorkspaceStorageModal open={storageOpen} onClose={() => setStorageOpen(false)} />
      <HomeSettingsModal
        open={settingsOpen}
        hideTemplates={hideTemplates}
        onToggleHideTemplates={toggleHideTemplates}
        onOpenStorageManager={() => setStorageOpen(true)}
        onClose={() => setSettingsOpen(false)}
      />
      <HomeHelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
      <HomeLegalModal kind={legalKind} onClose={() => setLegalKind(null)} />
      <AndroidAppsModal open={androidModalOpen} onClose={() => setAndroidModalOpen(false)} />

      {moveTarget && (
        <MoveToFolderModal
          open={Boolean(moveTarget)}
          target={moveTarget}
          onClose={() => setMoveTarget(null)}
          onMoved={(result) => {
            void fetchFolders();
            void fetchWorkspaceItems(null, false);
            const label = result.itemType === 'doc' ? result.doc.title : result.folder.name;
            showSnackbar({ message: `Moved “${label}”.`, tone: 'success' });
          }}
        />
      )}

      {newFolderOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-folder-title"
          data-testid="create-folder-dialog"
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
          onClick={() => setNewFolderOpen(false)}
        >
          <form
            onSubmit={(e) => void handleCreateFolder(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-[24px] border border-[#E0E0E0] shadow-[0_16px_48px_rgba(15,23,42,0.2)] overflow-hidden"
          >
            <div className="px-6 pt-5 pb-3 border-b border-[#E8EAED]">
              <h2 id="new-folder-title" className="font-display text-lg font-medium text-[#202124]">
                New folder
              </h2>
            </div>
            <div className="p-6">
              <label htmlFor="home-new-folder-input" className="block text-xs font-medium text-[#3C4043] mb-1.5">
                Folder name
              </label>
              <input
                id="home-new-folder-input"
                autoFocus
                type="text"
                data-testid="new-folder-name-input"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Untitled folder"
                className="w-full text-sm px-3.5 py-2 border border-[#DADCE0] rounded-lg focus:border-[#1A73E8] outline-none"
              />
            </div>
            <div className="px-6 py-4 bg-[#F8F9FA] border-t border-[#E8EAED] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewFolderOpen(false)}
                className="px-4 py-2 text-sm text-[#3C4043] hover:bg-[#E8EAED] rounded-full cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                data-testid="confirm-create-folder-btn"
                disabled={creatingFolder || !newFolderName.trim()}
                className="px-5 py-2 text-sm font-medium bg-[#1A73E8] text-white rounded-full hover:bg-[#1765CC] disabled:opacity-40 cursor-pointer"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {renameFolderTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-folder-title"
          data-testid="rename-folder-dialog"
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
          onClick={() => setRenameFolderTarget(null)}
        >
          <form
            onSubmit={(e) => void handleRenameFolder(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-[24px] border border-[#E0E0E0] shadow-[0_16px_48px_rgba(15,23,42,0.2)] overflow-hidden"
          >
            <div className="px-6 pt-5 pb-3 border-b border-[#E8EAED]">
              <h2 id="rename-folder-title" className="font-display text-lg font-medium text-[#202124]">
                Rename folder
              </h2>
            </div>
            <div className="p-6">
              <label htmlFor="home-rename-folder-input" className="block text-xs font-medium text-[#3C4043] mb-1.5">
                Folder name
              </label>
              <input
                id="home-rename-folder-input"
                autoFocus
                type="text"
                data-testid="rename-folder-name-input"
                value={renameFolderName}
                onChange={(e) => setRenameFolderName(e.target.value)}
                className="w-full text-sm px-3.5 py-2 border border-[#DADCE0] rounded-lg focus:border-[#1A73E8] outline-none"
              />
            </div>
            <div className="px-6 py-4 bg-[#F8F9FA] border-t border-[#E8EAED] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameFolderTarget(null)}
                className="px-4 py-2 text-sm text-[#3C4043] hover:bg-[#E8EAED] rounded-full cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                data-testid="confirm-rename-folder-btn"
                disabled={renamingFolder || !renameFolderName.trim()}
                className="px-5 py-2 text-sm font-medium bg-[#1A73E8] text-white rounded-full hover:bg-[#1765CC] disabled:opacity-40 cursor-pointer"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteFolderTarget && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="delete-folder-dialog"
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
          onClick={() => setDeleteFolderTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-[24px] border border-[#E0E0E0] shadow-[0_16px_48px_rgba(15,23,42,0.2)] p-6 space-y-4"
          >
            <h2 className="font-display text-base font-medium text-[#202124]">
              {deleteFolderTarget.trashedAt != null
                ? `Delete folder “${deleteFolderTarget.name}” forever?`
                : `Delete folder “${deleteFolderTarget.name}”?`}
            </h2>
            <p className="text-sm text-[#5F6368]">
              {deleteFolderTarget.trashedAt != null
                ? 'This folder and all files and subfolders inside it will be permanently deleted. This cannot be undone.'
                : 'Files and subfolders inside will be moved up one level so nothing is lost.'}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteFolderTarget(null)}
                className="px-4 py-2 text-sm text-[#3C4043] hover:bg-[#E8EAED] rounded-full cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                data-testid="confirm-delete-folder-btn"
                onClick={() => void handleConfirmDeleteFolder()}
                className="px-5 py-2 text-sm font-medium bg-[#C5221F] text-white rounded-full hover:bg-[#A50E0E] cursor-pointer"
              >
                {deleteFolderTarget.trashedAt != null ? t('deleteForever') : 'Delete folder'}
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteDoc && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="delete-doc-confirm-dialog"
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
          onClick={() => setConfirmDeleteDoc(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-[24px] border border-[#E0E0E0] shadow-[0_16px_48px_rgba(15,23,42,0.2)] p-6 space-y-4"
          >
            <h2 className="font-display text-base font-medium text-[#202124]">
              Delete “{confirmDeleteDoc.title}” forever?
            </h2>
            <p className="text-sm text-[#5F6368]">
              This file will be permanently removed and cannot be restored.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteDoc(null)}
                className="px-4 py-2 text-sm text-[#3C4043] hover:bg-[#E8EAED] rounded-full cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                data-testid="confirm-delete-doc-btn"
                onClick={() => void handleConfirmDeleteDoc()}
                className="px-5 py-2 text-sm font-medium bg-[#C5221F] text-white rounded-full hover:bg-[#A50E0E] cursor-pointer"
              >
                {t('deleteForever')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
