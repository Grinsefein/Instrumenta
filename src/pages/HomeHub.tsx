import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  Plus,
  LayoutGrid,
  List,
  Star,
  Trash2,
  RotateCcw,
  Copy,
  Upload,
  FileText,
  Table2,
  Presentation,
  Users,
  FolderOpen,
  LayoutTemplate,
  Smartphone,
  X,
  LogIn,
  LogOut,
} from 'lucide-react';
import type { DocKind, DocMeta, TemplateCategory, TemplateItem, UserProfile } from '../lib/types';
import { WORKSPACE_TEMPLATES } from '../lib/templates';
import { KindGlyph, WorkdeskMark, formatRelativeTime, kindLabel } from '../components/AppIcons';
import { TemplateGalleryModal, TemplatePreview } from '../components/TemplateGalleryModal';
import { AndroidAppsModal } from '../components/expressive/AndroidAppsModal';
import { getInitials, getLocalUserProfile, saveLocalUserProfile, pickColor } from '../lib/userProfile';
import { importDocFile, importSheetFile } from '../lib/export/exporters';
import { LanguageSwitcher, useI18n } from '../lib/i18n';
import { AuthDialog } from '../components/AuthDialog';
import { useSnackbar } from '../components/expressive/SnackbarProvider';
import { apiFetch, authUserToProfile, logoutAccount, useAuth } from '../lib/auth';

interface HomeHubProps {
  initialSection: 'all' | DocKind;
  onNavigate: (path: string) => void;
}

type SidebarFilter = 'all' | 'doc' | 'sheet' | 'slide' | 'starred' | 'shared' | 'trash';

export function HomeHub({ initialSection, onNavigate }: HomeHubProps) {
  const { t } = useI18n();
  const { showSnackbar } = useSnackbar();
  const auth = useAuth();
  const [docs, setDocs] = useState<DocMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filter, setFilter] = useState<SidebarFilter>(initialSection);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [androidModalOpen, setAndroidModalOpen] = useState(false);
  const [galleryCategory, setGalleryCategory] = useState<TemplateCategory>('all');
  const [galleryKind, setGalleryKind] = useState<'all' | DocKind>('all');
  const [creatingTemplateId, setCreatingTemplateId] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [localUser, setLocalUser] = useState<UserProfile>(() => getLocalUserProfile());
  const user = useMemo(
    () => (auth.user ? authUserToProfile(auth.user) : localUser),
    [auth.user, localUser]
  );
  const [draftName, setDraftName] = useState(user.name);
  const [draftEmail, setDraftEmail] = useState(user.email);
  const [importBusy, setImportBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFilter(initialSection);
  }, [initialSection]);

  const fetchDocs = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/docs?trashed=1');
      if (!res.ok) throw new Error('Could not load workspace files');
      const data = (await res.json()) as { docs: DocMeta[] };
      setDocs(data.docs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach workspace server');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDocs();
    // Re-fetch when the session changes (sign in / sign out / stale token reset)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.token]);

  const visibleDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return docs.filter((d) => {
      if (filter === 'trash') {
        if (!d.trashed) return false;
      } else {
        if (d.trashed) return false;
        if (filter === 'doc' && d.kind !== 'doc') return false;
        if (filter === 'sheet' && d.kind !== 'sheet') return false;
        if (filter === 'slide' && d.kind !== 'slide') return false;
        if (filter === 'starred' && !d.starred) return false;
        if (filter === 'shared' && d.ownerEmail.toLowerCase() === user.email.toLowerCase()) return false;
      }
      if (q) {
        return d.title.toLowerCase().includes(q) || d.ownerName.toLowerCase().includes(q);
      }
      return true;
    });
  }, [docs, filter, search, user.email]);

  const templates = useMemo(() => {
    if (filter === 'doc' || filter === 'sheet' || filter === 'slide') {
      return WORKSPACE_TEMPLATES.filter((t) => t.kind === filter).slice(0, 6);
    }
    return [
      WORKSPACE_TEMPLATES.find((t) => t.id === 'doc-blank')!,
      WORKSPACE_TEMPLATES.find((t) => t.id === 'sheet-blank')!,
      WORKSPACE_TEMPLATES.find((t) => t.id === 'slide-blank')!,
      WORKSPACE_TEMPLATES.find((t) => t.id === 'doc-resume')!,
      WORKSPACE_TEMPLATES.find((t) => t.id === 'sheet-budget')!,
      WORKSPACE_TEMPLATES.find((t) => t.id === 'slide-series-a')!,
    ].filter(Boolean);
  }, [filter]);

  const openTemplateGallery = (cat?: TemplateCategory, kindOverride?: 'all' | DocKind) => {
    setCreateMenuOpen(false);
    const resolvedKind: 'all' | DocKind =
      kindOverride ??
      (filter === 'doc' || filter === 'sheet' || filter === 'slide' ? filter : 'all');
    const resolvedCat: TemplateCategory = cat ?? 'all';
    setGalleryKind(resolvedKind);
    setGalleryCategory(resolvedCat);
    setGalleryOpen(true);
  };

  const createFromTemplate = async (template: TemplateItem, customTitle?: string) => {
    setCreateMenuOpen(false);
    setCreatingTemplateId(template.id);
    try {
      const fallbackTitle = template.name.startsWith('Blank')
        ? `Untitled ${template.kind === 'doc' ? 'document' : template.kind === 'sheet' ? 'spreadsheet' : 'presentation'}`
        : template.name;
      const title = customTitle?.trim() || fallbackTitle;
      const res = await apiFetch('/api/docs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: template.kind,
          title,
          ownerName: user.name,
          ownerEmail: user.email,
          templateId: template.id,
        }),
      });
      if (res.ok) {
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

  const toggleStar = async (doc: DocMeta, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !doc.starred;
    setDocs((prev) => prev.map((d) => (d.id === doc.id ? { ...d, starred: next } : d)));
    await apiFetch(`/api/docs/${doc.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ starred: next }),
    });
  };

  const duplicateDoc = async (doc: DocMeta, e: React.MouseEvent) => {
    e.stopPropagation();
    const res = await apiFetch(`/api/docs/${doc.id}/duplicate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actorName: user.name, actorEmail: user.email }),
    });
    if (res.ok) {
      await fetchDocs();
    }
  };

  const moveToTrash = async (doc: DocMeta, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !doc.trashed;
    setDocs((prev) => prev.map((d) => (d.id === doc.id ? { ...d, trashed: next } : d)));
    await apiFetch(`/api/docs/${doc.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: next }),
    });
  };

  const deleteForever = async (doc: DocMeta, e: React.MouseEvent) => {
    e.stopPropagation();
    setDocs((prev) => prev.filter((d) => d.id !== doc.id));
    await apiFetch(`/api/docs/${doc.id}`, { method: 'DELETE' });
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
    setProfileOpen(false);
  };

  const handleSignOut = async () => {
    const previousName = user.name;
    await logoutAccount();
    setProfileOpen(false);
    showSnackbar({ message: `Signed out of ${previousName}'s account.`, tone: 'info' });
  };

  const navItems: { key: SidebarFilter; label: string; icon: typeof FolderOpen; route?: string }[] = [
    { key: 'all', label: t('navAll'), icon: FolderOpen, route: '/' },
    { key: 'doc', label: t('navDocs'), icon: FileText, route: '/docs' },
    { key: 'sheet', label: t('navSheets'), icon: Table2, route: '/sheets' },
    { key: 'slide', label: t('navSlides'), icon: Presentation, route: '/slides' },
    { key: 'starred', label: t('navStarred'), icon: Star },
    { key: 'shared', label: t('navShared'), icon: Users },
    { key: 'trash', label: t('navTrash'), icon: Trash2 },
  ];

  const sectionTitle =
    filter === 'doc'
      ? t('navDocs')
      : filter === 'sheet'
        ? t('navSheets')
        : filter === 'slide'
          ? t('navSlides')
          : filter === 'starred'
            ? t('navStarred')
            : filter === 'shared'
              ? t('navShared')
              : filter === 'trash'
                ? t('navTrash')
                : t('recentFiles');

  return (
    <div className="min-h-screen h-screen flex flex-col bg-[#F8FAFD] text-[#1F1F1F] overflow-hidden">
      {/* Top workspace header */}
      <header className="h-16 bg-[#F8FAFD] px-4 flex items-center justify-between gap-4 shrink-0 z-20">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="flex items-center gap-2.5 shrink-0 whitespace-nowrap"
        >
          <WorkdeskMark className="w-7 h-7" />
          <span className="font-display text-[18px] font-semibold tracking-tight text-[#1F1F1F]">{t('appName')}</span>
        </button>

        {/* Material 3 Search pill */}
        <div className="flex-1 max-w-2xl">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[#444746] absolute left-4 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchFiles')}
              aria-label={t('searchFiles')}
              className="w-full h-11 pl-11 pr-4 text-sm bg-[#E9EEF6] border border-transparent focus:border-[#0B57D0] focus:bg-white focus:shadow-[0_1px_6px_rgba(31,31,31,0.12)] rounded-full outline-none transition-all"
            />
          </div>
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:flex">
            <LanguageSwitcher />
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
            onClick={() => fileInputRef.current?.click()}
            disabled={importBusy}
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-[#1F1F1F] border border-[#D7DBE0] bg-white rounded-full hover:bg-[#EDF2FA] transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{importBusy ? t('importing') : t('importBtn')}</span>
          </button>

          {!auth.user && (
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium text-[#0B57D0] border border-[#C2D7F5] bg-[#EDF2FA] rounded-full hover:bg-[#DCE7F9] transition-colors whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign in</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setDraftName(user.name);
              setDraftEmail(user.email);
              setProfileOpen(true);
            }}
            aria-label={`${t('profileTitle')}: ${user.name}`}
            title={`${user.name} (${user.email})`}
            style={{ backgroundColor: user.color }}
            className="w-9 h-9 rounded-full text-white text-xs font-semibold flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity"
          >
            {getInitials(user.name)}
          </button>
        </div>
      </header>

      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Material 3 Navigation Rail / Sidebar */}
        <aside className="hidden md:flex flex-col w-[236px] shrink-0 bg-[#F8FAFD] px-3 pb-4 pt-1 gap-4">
          <div className="relative">
            <button
              type="button"
              onClick={() => setCreateMenuOpen((v) => !v)}
              className="inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-2xl bg-white hover:bg-[#EDF2FA] text-[#1F1F1F] text-sm font-medium shadow-[0_1px_4px_rgba(31,31,31,0.14)] border border-[#E1E3E1]/60 transition-colors"
            >
              <Plus className="w-5 h-5 text-[#0B57D0]" />
              <span>{t('newFile')}</span>
            </button>
            {createMenuOpen && (
              <div
                role="menu"
                className="absolute left-0 right-0 top-full mt-2 bg-white border border-[#E1E3E1] rounded-2xl shadow-[0_8px_24px_rgba(31,31,31,0.14)] py-1.5 z-30"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => createFromTemplate(WORKSPACE_TEMPLATES.find((tpl) => tpl.id === 'doc-blank')!)}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-[#1F1F1F] hover:bg-[#EDF2FA]"
                >
                  <KindGlyph kind="doc" className="w-5 h-5" />
                  <span>{t('document')}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => createFromTemplate(WORKSPACE_TEMPLATES.find((tpl) => tpl.id === 'sheet-blank')!)}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-[#1F1F1F] hover:bg-[#EDF4EE]"
                >
                  <KindGlyph kind="sheet" className="w-5 h-5" />
                  <span>{t('spreadsheet')}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => createFromTemplate(WORKSPACE_TEMPLATES.find((tpl) => tpl.id === 'slide-blank')!)}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-[#1F1F1F] hover:bg-[#F6F2EC]"
                >
                  <KindGlyph kind="slide" className="w-5 h-5" />
                  <span>{t('presentation')}</span>
                </button>
                <div className="my-1 border-t border-[#E8EAED]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => openTemplateGallery('all', 'all')}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-[#1F1F1F] hover:bg-[#EDF2FA]"
                >
                  <LayoutTemplate className="w-4 h-4 text-[#444746] ml-0.5 mr-0.5 shrink-0" />
                  <span className="truncate">{t('templateGalleryMenu')}</span>
                </button>
              </div>
            )}
          </div>

          <nav aria-label="Workspace folders" className="flex-1 space-y-0.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = filter === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    if (item.route) onNavigate(item.route);
                    else setFilter(item.key);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2 rounded-full text-[13px] font-medium transition-colors ${
                    active
                      ? 'bg-[#C2E7FF] text-[#001D35]'
                      : 'text-[#444746] hover:bg-[#E9EEF6] hover:text-[#1F1F1F]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="space-y-2.5 pt-3 border-t border-[#E1E3E1]">
            <button
              type="button"
              data-testid="open-android-apps"
              onClick={() => setAndroidModalOpen(true)}
              className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-[#EDF2FA] hover:bg-[#DCE7F9] text-[#0B57D0] text-xs font-semibold transition-colors text-left cursor-pointer"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <div className="truncate">Android Apps</div>
                <div className="text-[10px] font-normal text-[#3C567E] truncate">Scripta · Rationes · Demonstratio</div>
              </div>
            </button>
            <div className="px-3 text-xs text-[#5F6368]">
              <div className="tabular-nums font-medium">{docs.filter((d) => !d.trashed).length} {t('activeFiles')}</div>
              <div className="mt-0.5">{t('offlineReady')}</div>
            </div>
          </div>
        </aside>

        {/* Main workspace content */}
        <main className="flex-1 overflow-y-auto thin-scrollbar bg-white md:rounded-tl-2xl md:border-t md:border-l md:border-[#E1E3E1]">
          {/* Mobile filter strip */}
          <div className="md:hidden flex items-center gap-1.5 px-4 pt-3 pb-1 overflow-x-auto thin-scrollbar">
            <LanguageSwitcher compact />
            {(['all', 'doc', 'sheet', 'slide', 'starred'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-full whitespace-nowrap shrink-0 ${
                  filter === key ? 'bg-[#C2E7FF] text-[#001D35]' : 'bg-white text-[#444746] border border-[#D7DBE0]'
                }`}
              >
                {key === 'all' ? t('navAll') : key === 'doc' ? t('navDocs') : key === 'sheet' ? t('navSheets') : key === 'slide' ? t('navSlides') : t('navStarred')}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setAndroidModalOpen(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap shrink-0 bg-[#EDF2FA] text-[#0B57D0]"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Android</span>
            </button>
          </div>

          <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 space-y-8">
            {/* Template Gallery */}
            {filter !== 'trash' && filter !== 'starred' && filter !== 'shared' && (
              <section aria-label="Start a new file">
                <div className="flex items-center justify-between mb-3 gap-3">
                  <h2 className="font-display text-sm font-semibold text-[#444746]">{t('startNewFile')}</h2>
                  <button
                    type="button"
                    data-testid="open-template-gallery"
                    onClick={() => openTemplateGallery()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[#1F1F1F] bg-white border border-[#D7DBE0] hover:bg-[#EDF2FA] rounded-full transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <LayoutTemplate className="w-3.5 h-3.5" />
                    <span>{t('templateGallery')}</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {templates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      disabled={Boolean(creatingTemplateId)}
                      onClick={() => createFromTemplate(tpl)}
                      className="group text-left bg-white border border-slate-200 rounded-lg p-2 hover:border-slate-400 disabled:opacity-60 transition-colors flex flex-col gap-2"
                    >
                      <div className="w-full overflow-hidden rounded-md">
                        <TemplatePreview template={tpl} size="card" />
                      </div>
                      <div className="min-w-0 px-0.5 pb-0.5">
                        <div className="text-[12.5px] font-medium text-slate-900 truncate">{tpl.name}</div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">{tpl.subtitle}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* File list / grid */}
            <section aria-label={sectionTitle}>
              <div className="flex items-center justify-between mb-3 gap-4">
                <h1 className="font-display text-lg font-semibold text-slate-900">{sectionTitle}</h1>
                <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-lg shrink-0">
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    aria-label="Grid view"
                    className={`p-1.5 rounded-md transition-colors ${viewMode === 'grid' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
                  >
                    <LayoutGrid className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    aria-label="List view"
                    className={`p-1.5 rounded-md transition-colors ${viewMode === 'list' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
                  >
                    <List className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-32 rounded-lg bg-white border border-slate-200 animate-pulse p-4" />
                  ))}
                </div>
              ) : error ? (
                <div className="bg-white border border-red-200 rounded-lg p-6 text-center">
                  <p className="text-sm text-red-700 font-medium">{error}</p>
                  <button
                    type="button"
                    onClick={fetchDocs}
                    className="mt-3 px-4 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md"
                  >
                    Try again
                  </button>
                </div>
              ) : visibleDocs.length === 0 ? (
                <div className="bg-white border border-[#E1E3E1] rounded-2xl p-10 text-center space-y-3">
                  <p className="text-sm font-medium text-[#1F1F1F]">
                    {search.trim() ? t('noFilesMatch') : t('noFilesYet')}
                  </p>
                  <p className="text-xs text-[#5F6368]">
                    {filter === 'trash'
                      ? t('emptyTrashHint')
                      : t('emptyCreateHint')}
                  </p>
                  {filter !== 'trash' && (
                    <button
                      type="button"
                      onClick={() => openTemplateGallery('all')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B57D0] hover:bg-[#0842A0] rounded-full transition-colors cursor-pointer"
                    >
                      <LayoutTemplate className="w-3.5 h-3.5" />
                      <span>{t('templateGallery')}</span>
                    </button>
                  )}
                </div>
              ) : viewMode === 'grid' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {visibleDocs.map((doc) => (
                    <div
                      key={doc.id}
                      onClick={() => !doc.trashed && onNavigate(`/${doc.kind}s/${doc.id}`)}
                      role={doc.trashed ? undefined : 'button'}
                      tabIndex={doc.trashed ? undefined : 0}
                      onKeyDown={(e) => {
                        if (!doc.trashed && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          onNavigate(`/${doc.kind}s/${doc.id}`);
                        }
                      }}
                      className={`group bg-white border border-slate-200 rounded-lg p-4 transition-colors flex flex-col justify-between gap-4 ${
                        doc.trashed ? 'opacity-80' : 'hover:border-slate-400 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <KindGlyph kind={doc.kind} className="w-7 h-7 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <h3 className="font-display text-[15px] font-semibold text-slate-900 truncate">
                              {doc.title}
                            </h3>
                            <p className="text-xs text-slate-500 mt-1 tabular-nums truncate">
                              {kindLabel(doc.kind)} · {doc.ownerName} · {formatRelativeTime(doc.updatedAt)}
                            </p>
                          </div>
                        </div>

                        {!doc.trashed && (
                          <button
                            type="button"
                            onClick={(e) => toggleStar(doc, e)}
                            aria-label={doc.starred ? `Unstar ${doc.title}` : `Star ${doc.title}`}
                            className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-amber-500 shrink-0"
                          >
                            <Star className={`w-4 h-4 ${doc.starred ? 'fill-amber-400 text-amber-500' : ''}`} />
                          </button>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 text-xs text-slate-500">
                        <span className="truncate">
                          {doc.sharedWith.length > 0 ? `${t('sharedWith')} ${doc.sharedWith.length}` : t('privateWorkspace')}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {doc.trashed ? (
                            <>
                              <button
                                type="button"
                                onClick={(e) => moveToTrash(doc, e)}
                                aria-label={`Restore ${doc.title}`}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded text-slate-700 hover:bg-slate-100"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                {t('restore')}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => deleteForever(doc, e)}
                                aria-label={`Delete ${doc.title} permanently`}
                                className="px-2 py-1 rounded text-red-600 hover:bg-red-50"
                              >
                                {t('deleteForever')}
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={(e) => duplicateDoc(doc, e)}
                                aria-label={`Duplicate ${doc.title}`}
                                title="Duplicate"
                                className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-slate-900"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => moveToTrash(doc, e)}
                                aria-label={`Move ${doc.title} to trash`}
                                title="Move to trash"
                                className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-red-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/60">
                        <th className="py-2.5 px-4">Name</th>
                        <th className="py-2.5 px-3 hidden sm:table-cell">Type</th>
                        <th className="py-2.5 px-3 hidden md:table-cell">Owner</th>
                        <th className="py-2.5 px-3">Last edited</th>
                        <th className="py-2.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {visibleDocs.map((doc) => (
                        <tr
                          key={doc.id}
                          onClick={() => !doc.trashed && onNavigate(`/${doc.kind}s/${doc.id}`)}
                          className={`hover:bg-slate-50 transition-colors ${doc.trashed ? 'opacity-75' : 'cursor-pointer'}`}
                        >
                          <td className="py-2.5 px-4">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <KindGlyph kind={doc.kind} className="w-5 h-5 shrink-0" />
                              <span className="font-medium text-slate-900 truncate">{doc.title}</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-xs text-slate-600 hidden sm:table-cell">{kindLabel(doc.kind)}</td>
                          <td className="py-2.5 px-3 text-xs text-slate-600 hidden md:table-cell">{doc.ownerName}</td>
                          <td className="py-2.5 px-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                            {formatRelativeTime(doc.updatedAt)}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {!doc.trashed ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={(e) => toggleStar(doc, e)}
                                    aria-label={doc.starred ? `Unstar ${doc.title}` : `Star ${doc.title}`}
                                    className="p-1 rounded hover:bg-slate-200/60"
                                  >
                                    <Star className={`w-3.5 h-3.5 ${doc.starred ? 'fill-amber-400 text-amber-500' : 'text-slate-400'}`} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => moveToTrash(doc, e)}
                                    aria-label={`Move ${doc.title} to trash`}
                                    className="p-1 rounded hover:bg-slate-200/60 text-slate-400 hover:text-red-600"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={(e) => moveToTrash(doc, e)}
                                    className="text-xs font-medium text-slate-700 px-2 py-1 rounded hover:bg-slate-100"
                                  >
                                    Restore
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => deleteForever(doc, e)}
                                    className="text-xs font-medium text-red-600 px-2 py-1 rounded hover:bg-red-50"
                                  >
                                    Delete
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </main>
      </div>

      {/* Account / collaborator identity modal */}
      {profileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          onClick={() => setProfileOpen(false)}
        >
          {auth.user ? (
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h2 id="profile-modal-title" className="font-display text-base font-semibold text-slate-900">
                  Account
                </h2>
                <button
                  type="button"
                  onClick={() => setProfileOpen(false)}
                  aria-label="Close account dialog"
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4">
                <div className="flex items-center gap-3">
                  <div
                    style={{ backgroundColor: user.color }}
                    className="w-11 h-11 rounded-full text-white text-sm font-semibold flex items-center justify-center shrink-0"
                  >
                    {getInitials(user.name)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">{user.name}</div>
                    <div className="text-xs text-slate-500 truncate">{user.email}</div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {auth.user.role} · connected to workspace server
                    </div>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-slate-500">
                  Documents, comments and live cursors are linked to this account. Signing out returns to the
                  local demo identity.
                </p>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
                >
                  <LogOut className="w-4 h-4" />
                  Sign out
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={saveProfile}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h2 id="profile-modal-title" className="font-display text-base font-semibold text-slate-900">
                  Collaborator profile
                </h2>
                <button type="button" onClick={() => setProfileOpen(false)} aria-label="Close profile dialog" className="p-1 text-slate-400 hover:text-slate-700">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4">
                <p className="text-xs text-slate-500">
                  You are using a local demo identity. Your name and email identify your live cursor and comments across open sessions.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    setAuthOpen(true);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-[#0B57D0] bg-[#EDF2FA] border border-[#C2D7F5] rounded-lg hover:bg-[#DCE7F9]"
                >
                  <LogIn className="w-4 h-4" />
                  Sign in or create an account
                </button>
                <div>
                  <label htmlFor="profile-name" className="block text-xs font-medium text-slate-700 mb-1">Display name</label>
                  <input
                    id="profile-name"
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    className="w-full text-sm px-3 py-2 border border-slate-200 rounded-lg focus:border-blue-500 outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="profile-email" className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                  <input
                    id="profile-email"
                    type="email"
                    value={draftEmail}
                    onChange={(e) => setDraftEmail(e.target.value)}
                    className="w-full text-sm px-3 py-2 border border-slate-200 rounded-lg focus:border-blue-500 outline-none"
                  />
                </div>
              </div>
              <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
                <button type="button" onClick={() => setProfileOpen(false)} className="px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-200/60 rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-1.5 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800">
                  Save profile
                </button>
              </div>
            </form>
          )}
        </div>
      )}
      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} />
      <TemplateGalleryModal
        isOpen={galleryOpen}
        initialCategory={galleryCategory}
        initialKind={galleryKind}
        busyId={creatingTemplateId}
        onClose={() => setGalleryOpen(false)}
        onSelect={createFromTemplate}
      />
      <AndroidAppsModal open={androidModalOpen} onClose={() => setAndroidModalOpen(false)} />
    </div>
  );
}
