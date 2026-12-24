import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Highlight from '@tiptap/extension-highlight';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import { TextStyle, Color, FontFamily } from '@tiptap/extension-text-style';
import { Table, TableRow, TableHeader, TableCell } from '@tiptap/extension-table';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Superscript from '@tiptap/extension-superscript';
import Subscript from '@tiptap/extension-subscript';
import Placeholder from '@tiptap/extension-placeholder';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import {
  Undo2,
  Redo2,
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Code,
  AlignLeft,
  AlignCenter,
  AlignRight,
  List,
  ListOrdered,
  CheckSquare,
  Quote,
  Table2,
  Image as ImageIcon,
  Link2,
  Minus,
  Highlighter,
  Search,
  ListTree,
  FilePenLine,
  X,
  CalendarDays,
  AtSign,
  Subscript as SubIcon,
  Superscript as SupIcon,
  Ruler,
  Scissors,
  Copy,
  MessageSquarePlus,
  RemoveFormatting,
  BarChart3,
  Clock,
} from 'lucide-react';
import { useDocSession } from '../hooks/useDocSession';
import { EditorShell, type EditorCoreActions } from '../components/EditorShell';
import { CommentsPanel } from '../components/CommentsPanel';
import { VersionHistoryPanel } from '../components/VersionHistoryPanel';
import { ShareDialog } from '../components/ShareDialog';
import { DocsRuler, type DocsRulerState } from '../components/DocsRuler';
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import type { CompanionTool } from '../components/CompanionRail';
import { useI18n } from '../lib/i18n';
import { apiFetch } from '../lib/auth';
import { ExpressiveSelect } from '../components/expressive/ExpressiveSelect';
import { ExpressiveColorPicker } from '../components/expressive/ExpressiveColorPicker';
import { LinkInputDialog } from '../components/expressive/ExpressiveDialog';
import { useSnackbar } from '../components/expressive/SnackbarProvider';
import { MobileFloatingToolbar } from '../components/expressive/MobileFloatingToolbar';
import {
  DEFAULT_DOC_CHART_ATTRS,
  DocChartExtension,
  type DocChartAttrs,
} from '../components/docs/DocChartExtension';
import { DocChartModal } from '../components/docs/DocChartModal';
import { DocOutlineSidebar, type OutlineHeading } from '../components/docs/DocOutlineSidebar';
import { DocTabsSidebar, type DocTabMeta } from '../components/docs/DocTabsSidebar';
import {
  SuggestionExtension,
  SuggestionMark,
  acceptSuggestion,
  collectSuggestions,
  rejectSuggestion,
  resolveAllSuggestions,
  suggestionAtCaret,
  type CollectedSuggestion,
  type DocEditMode,
} from '../components/docs/SuggestionExtension';
import { SuggestionReviewModal } from '../components/docs/SuggestionReviewModal';
import { CompareDocsModal, type ComparableDoc } from '../components/docs/CompareDocsModal';
import { buildCompareHtml, diffLines, normalizeDocLines } from '../lib/docs/suggestionDiff';
import { DOMParser as PmDOMParser } from '@tiptap/pm/model';
import {
  DocsMenuDialogs,
  type DocsDialogKind,
  type DocsLayoutSettings,
} from '../components/docs/DocsMenuDialogs';
import { PageBreakExtension } from '../components/docs/PageBreakExtension';
import { PageLineSpacerExtension } from '../components/docs/PageLineSpacerExtension';
import { computeDocStats, WORDS_PER_MINUTE, type DocStats } from '../lib/docs/docStats';
import { applyDomPagination, clearDomPagination, createDomPaginationCache, type DomPaginationCache } from '../lib/docs/applyDomPagination';
import '../lib/docs/print.css';
import { buildDocsActions, DOCS_SUBMENUS } from '../lib/docs/docsActions';
import {
  MARGIN_PRESETS,
  PAGELESS_WIDTHS,
  type DocColumns,
  type DocCustomMargins,
  type DocLineSpacing,
  type DocMarginPreset,
  type DocOrientation,
  type DocPageNumberPos,
  type DocPagelessWidth,
} from '../lib/docs/docMenuHelpers';
import {
  getOrientedPageFormat,
  getPageNumberForOffset,
  PAGE_FORMATS,
  pageFormatToMm,
  PAGE_GAP_PX,
  type PageSizeKey,
} from '../lib/docs/pagination';
import { importDocFile } from '../lib/export/exporters';
import { sanitizeUrl } from '../lib/security/sanitize';
import type { WorkspaceSession } from '../lib/crdt/workspaceDoc';
import {
  decodePmCursorRelPos,
  decodePmRelativeAnchor,
  encodePmCursorRelPos,
  encodePmRelativeAnchor,
} from '../lib/crdt/commentAnchors';
import type { AwarenessUser, CommentAnchor, CommentThread, DocMeta, DocRole, SyncStatus, UserProfile } from '../lib/types';

const DOCS_PREFS_STORAGE_KEY = 'workdesk_docs_prefs_v1';
const DOCS_PAGE_DEFAULTS_KEY = 'workdesk_docs_page_defaults_v1';

interface StoredPageDefaults {
  pageSize?: PageSizeKey;
  orientation?: DocOrientation;
  marginPreset?: DocMarginPreset;
  customMargins?: DocCustomMargins | null;
  pageColor?: string;
  pagelessWidth?: DocPagelessWidth;
  pagelessBackground?: string;
}

function readStoredPageDefaults(): StoredPageDefaults {
  try {
    const raw = localStorage.getItem(DOCS_PAGE_DEFAULTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as StoredPageDefaults;
    const out: StoredPageDefaults = {};
    if (parsed.pageSize && parsed.pageSize in PAGE_FORMATS) out.pageSize = parsed.pageSize;
    if (parsed.orientation === 'portrait' || parsed.orientation === 'landscape') out.orientation = parsed.orientation;
    if (parsed.marginPreset === 'normal' || parsed.marginPreset === 'narrow' || parsed.marginPreset === 'wide') {
      out.marginPreset = parsed.marginPreset;
    }
    if (parsed.customMargins && typeof parsed.customMargins === 'object') out.customMargins = parsed.customMargins;
    if (typeof parsed.pageColor === 'string') out.pageColor = parsed.pageColor;
    if (parsed.pagelessWidth === 'narrow' || parsed.pagelessWidth === 'medium' || parsed.pagelessWidth === 'wide') {
      out.pagelessWidth = parsed.pagelessWidth;
    }
    if (typeof parsed.pagelessBackground === 'string') out.pagelessBackground = parsed.pagelessBackground;
    return out;
  } catch {
    return {};
  }
}

function asCustomMargins(value: unknown): DocCustomMargins | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const num = (key: string, fallback: number) => {
    const n = Number(v[key]);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  return {
    topPx: num('topPx', 64),
    bottomPx: num('bottomPx', 64),
    leftPx: num('leftPx', 64),
    rightPx: num('rightPx', 64),
  };
}

interface StoredDocsPrefs {
  columns?: DocColumns;
  lineSpacing?: DocLineSpacing;
  showNonPrinting?: boolean;
  showLineNumbers?: boolean;
  spellcheckEnabled?: boolean;
  zenMode?: boolean;
  showStatusBar?: boolean;
}

function readStoredDocsPrefs(): StoredDocsPrefs {
  try {
    const raw = localStorage.getItem(DOCS_PREFS_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as StoredDocsPrefs;
  } catch {
    return {};
  }
}

interface DocsEditorProps {
  docId: string;
  onNavigate: (path: string) => void;
}

export default function DocsEditor({ docId, onNavigate }: DocsEditorProps) {
  const state = useDocSession(docId);

  if (state.loading) {
    return (
      <div className="h-screen bg-[#F6F8FA] flex flex-col">
        <div className="h-24 bg-white border-b border-slate-200 animate-pulse" />
        <div className="flex-1 flex justify-center p-8">
          <div className="w-full max-w-[816px] h-[640px] bg-white rounded-lg border border-slate-200 animate-pulse" />
        </div>
      </div>
    );
  }

  if (state.error || !state.meta || !state.session) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#F6F8FA] p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md text-center space-y-3">
          <h1 className="font-display text-lg font-semibold text-slate-900">Unable to open document</h1>
          <p className="text-sm text-slate-500">{state.error ?? 'The document may have been moved or deleted.'}</p>
          <button
            type="button"
            onClick={() => onNavigate('/docs')}
            className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg"
          >
            Back to Docs
          </button>
        </div>
      </div>
    );
  }

  return (
    <DocsEditorInner
      docId={docId}
      meta={state.meta}
      role={state.role}
      setRole={state.setRole}
      user={state.user}
      session={state.session}
      syncStatus={state.syncStatus}
      threads={state.threads}
      versions={state.versions}
      onNavigate={onNavigate}
      onRename={state.renameDoc}
      onToggleStar={state.toggleStar}
      onSavePermissions={state.savePermissions}
      onSaveShareSettings={state.saveShareSettings}
      onUpdateMeta={state.updateMetaLocal}
      onCreateComment={state.createComment}
      onReplyComment={state.replyComment}
      onToggleCommentStatus={state.toggleCommentStatus}
      onSaveNamedVersion={state.saveNamedVersion}
      onPreviewVersion={state.previewVersion}
      onRestoreVersion={state.restoreVersion}
      onToggleOffline={state.toggleOffline}
      onRetrySync={state.retrySync}
    />
  );
}

interface InnerProps {
  docId: string;
  meta: DocMeta;
  role: DocRole;
  setRole: (r: DocRole) => void;
  user: UserProfile;
  session: WorkspaceSession;
  syncStatus: SyncStatus;
  threads: ReturnType<typeof useDocSession>['threads'];
  versions: ReturnType<typeof useDocSession>['versions'];
  onNavigate: (path: string) => void;
  onRename: (t: string) => Promise<void>;
  onToggleStar: () => Promise<void>;
  onSavePermissions: ReturnType<typeof useDocSession>['savePermissions'];
  onSaveShareSettings: ReturnType<typeof useDocSession>['saveShareSettings'];
  onUpdateMeta: ReturnType<typeof useDocSession>['updateMetaLocal'];
  onCreateComment: ReturnType<typeof useDocSession>['createComment'];
  onReplyComment: ReturnType<typeof useDocSession>['replyComment'];
  onToggleCommentStatus: ReturnType<typeof useDocSession>['toggleCommentStatus'];
  onSaveNamedVersion: ReturnType<typeof useDocSession>['saveNamedVersion'];
  onPreviewVersion: ReturnType<typeof useDocSession>['previewVersion'];
  onRestoreVersion: ReturnType<typeof useDocSession>['restoreVersion'];
  onToggleOffline: () => void;
  onRetrySync: () => void;
}

function DocsEditorInner({
  docId,
  meta,
  role,
  setRole,
  user,
  session,
  syncStatus,
  threads,
  versions,
  onNavigate,
  onRename,
  onToggleStar,
  onSavePermissions,
  onSaveShareSettings,
  onUpdateMeta,
  onCreateComment,
  onReplyComment,
  onToggleCommentStatus,
  onSaveNamedVersion,
  onPreviewVersion,
  onRestoreVersion,
  onToggleOffline,
  onRetrySync,
}: InnerProps) {
  const { t, locale } = useI18n();
  const { showSnackbar } = useSnackbar();
  const [rightPanel, setRightPanel] = useState<'none' | 'comments' | 'history'>('none');
  const [companionTool, setCompanionTool] = useState<CompanionTool | null>(null);
  const [storedPrefs] = useState<StoredDocsPrefs>(() => readStoredDocsPrefs());
  const [showOutline, setShowOutline] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1024
  );
  const [showRuler, setShowRuler] = useState(true);
  const [pageDefaults] = useState<StoredPageDefaults>(() => readStoredPageDefaults());
  const [pagedMode, setPagedMode] = useState(true);
  const [pageSize, setPageSize] = useState<PageSizeKey>(() => pageDefaults.pageSize ?? 'letter');
  const [orientation, setOrientation] = useState<DocOrientation>(() => pageDefaults.orientation ?? 'portrait');
  const [marginPreset, setMarginPreset] = useState<DocMarginPreset>(() => pageDefaults.marginPreset ?? 'normal');
  const [customMargins, setCustomMargins] = useState<DocCustomMargins | null>(() => pageDefaults.customMargins ?? null);
  const [pageColor, setPageColor] = useState(() => pageDefaults.pageColor ?? '#ffffff');
  const [pagelessWidth, setPagelessWidth] = useState<DocPagelessWidth>(() => pageDefaults.pagelessWidth ?? 'medium');
  const [pagelessBackground, setPagelessBackground] = useState(() => pageDefaults.pagelessBackground ?? '#ffffff');
  const paginationCacheRef = useRef<DomPaginationCache>(createDomPaginationCache());
  const [pageNumberPos, setPageNumberPos] = useState<DocPageNumberPos>('bottom-right');
  const [headerText, setHeaderText] = useState('');
  const [footerText, setFooterText] = useState('');
  const [watermarkText, setWatermarkText] = useState('');
  const [docLanguage, setDocLanguage] = useState('en');
  const [columns, setColumns] = useState<DocColumns>(storedPrefs.columns ?? 1);
  const [lineSpacing, setLineSpacing] = useState<DocLineSpacing>(storedPrefs.lineSpacing ?? '1.5');
  const [showNonPrinting, setShowNonPrinting] = useState(Boolean(storedPrefs.showNonPrinting));
  const [showLineNumbers, setShowLineNumbers] = useState(Boolean(storedPrefs.showLineNumbers));
  const [spellcheckEnabled, setSpellcheckEnabled] = useState(storedPrefs.spellcheckEnabled !== false);
  const [zenMode, setZenMode] = useState(Boolean(storedPrefs.zenMode));
  const [showStatusBar, setShowStatusBar] = useState(storedPrefs.showStatusBar !== false);
  const [activeDialog, setActiveDialog] = useState<DocsDialogKind>(null);
  const [pageCount, setPageCount] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [docMode, setDocMode] = useState<DocEditMode>(() =>
    role === 'viewer' ? 'viewing' : role === 'commenter' ? 'suggesting' : 'editing',
  );
  const docModeRef = useRef<DocEditMode>(docMode);
  docModeRef.current = docMode;
  const suggestionMode = docMode === 'suggesting';
  const [viewingPreview, setViewingPreview] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState<CollectedSuggestion | null>(null);
  const activeSuggestionIdRef = useRef<string | null>(null);
  const [reviewSuggestionsOpen, setReviewSuggestionsOpen] = useState(false);
  const [suggestionsTick, setSuggestionsTick] = useState(0);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareDocs, setCompareDocs] = useState<ComparableDoc[]>([]);
  const [compareDocsLoading, setCompareDocsLoading] = useState(false);
  const [docTabs, setDocTabs] = useState<DocTabMeta[]>([]);
  const [activeDocTabId, setActiveDocTabId] = useState<string | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [wordCountOpen, setWordCountOpen] = useState(false);
  const [draftAnchor, setDraftAnchor] = useState('');
  const [draftAnchorObject, setDraftAnchorObject] = useState<CommentAnchor | undefined>(undefined);
  const lastBroadcastPosRef = useRef<{ pos: number; ts: number }>({ pos: -1, ts: 0 });
  const [textColor, setTextColor] = useState('#1E293B');
  const [highlightColor, setHighlightColor] = useState('#FEF08A');
  const [fontFamily, setFontFamily] = useState('DM Sans');
  const [headings, setHeadings] = useState<OutlineHeading[]>([]);
  const [activeHeadingPos, setActiveHeadingPos] = useState<number | null>(null);
  const canvasScrollRef = useRef<HTMLDivElement | null>(null);
  const paperRef = useRef<HTMLDivElement | null>(null);
  const pageCountRef = useRef(1);
  pageCountRef.current = pageCount;
  const paginationRafRef = useRef(0);
  const lastPaginationSigRef = useRef('');
  const headingsRef = useRef<OutlineHeading[]>([]);
  headingsRef.current = headings;
  const [stats, setStats] = useState<DocStats>(() => computeDocStats('', 0, 0));
  const [selectionStats, setSelectionStats] = useState<{ words: number; chars: number }>({ words: 0, chars: 0 });
  const [chartModal, setChartModal] = useState<{
    open: boolean;
    mode: 'insert' | 'edit';
    initial: DocChartAttrs;
    onSave: (attrs: DocChartAttrs) => void;
  }>({
    open: false,
    mode: 'insert',
    initial: DEFAULT_DOC_CHART_ATTRS,
    onSave: () => {},
  });
  const onEditChartRef = useRef<(attrs: DocChartAttrs, update: (next: DocChartAttrs) => void) => void>(() => {});
  const [rulerState, setRulerState] = useState<DocsRulerState>({
    leftIndentPx: 64,
    rightIndentPx: 64,
    firstLineIndentPx: 0,
    tabStopsPx: [],
  });
  const [rulerGuideX, setRulerGuideX] = useState<number | null>(null);
  const [selectionBubble, setSelectionBubble] = useState<{ x: number; y: number } | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ open: boolean; x: number; y: number }>({ open: false, x: 0, y: 0 });
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const seededRef = useRef(false);

  const canEdit = (role === 'owner' || role === 'editor') && !meta.trashed;
  const pageFormat = getOrientedPageFormat(pageSize, orientation);
  const marginDef = MARGIN_PRESETS[marginPreset];
  const pageMarginTopPx = customMargins?.topPx ?? marginDef.topPx;
  const pageMarginBottomPx = customMargins?.bottomPx ?? marginDef.bottomPx;
  const pageWidthPx = pagedMode ? pageFormat.widthPx : PAGELESS_WIDTHS[pagelessWidth];
  const pageHeightPx = pageFormat.heightPx;

  // Printed/PDF pages share the exact on-screen geometry via a matching
  // @page rule (size in mm derived from the selected paper format).
  useEffect(() => {
    const { widthMm, heightMm } = pageFormatToMm(pageFormat);
    let styleEl = document.getElementById('wd-doc-page-size') as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'wd-doc-page-size';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }`;
    return () => {
      styleEl?.remove();
    };
  }, [pageFormat.widthPx, pageFormat.heightPx]);
  const totalPaperHeightPx = pageCount * pageHeightPx + Math.max(0, pageCount - 1) * PAGE_GAP_PX;

  onEditChartRef.current = (attrs, update) => {
    setChartModal({
      open: true,
      mode: 'edit',
      initial: attrs,
      onSave: (next) => {
        update(next);
        showSnackbar({ message: 'Chart updated.', tone: 'success' });
      },
    });
  };

  // Sync ruler margins, tab stops & page setup metadata via Yjs meta map
  useEffect(() => {
    const metaMap = session.doc.getMap<unknown>('meta');
    const readMeta = () => {
      const left = typeof metaMap.get('leftIndentPx') === 'number' ? (metaMap.get('leftIndentPx') as number) : 64;
      const right = typeof metaMap.get('rightIndentPx') === 'number' ? (metaMap.get('rightIndentPx') as number) : 64;
      const first = typeof metaMap.get('firstLineIndentPx') === 'number' ? (metaMap.get('firstLineIndentPx') as number) : 0;
      const tabs = Array.isArray(metaMap.get('tabStopsPx')) ? (metaMap.get('tabStopsPx') as number[]) : [];
      setRulerState({ leftIndentPx: left, rightIndentPx: right, firstLineIndentPx: first, tabStopsPx: tabs });

      const size = metaMap.get('pageSize');
      if (typeof size === 'string' && size in PAGE_FORMATS) setPageSize(size as PageSizeKey);
      const orient = metaMap.get('orientation');
      if (orient === 'portrait' || orient === 'landscape') setOrientation(orient);
      const margin = metaMap.get('marginPreset');
      if (margin === 'normal' || margin === 'narrow' || margin === 'wide') setMarginPreset(margin);
      const custom = asCustomMargins(metaMap.get('customMargins'));
      if (metaMap.has('customMargins')) setCustomMargins(custom);
      if (typeof metaMap.get('pageColor') === 'string') setPageColor(metaMap.get('pageColor') as string);
      const plWidth = metaMap.get('pagelessWidth');
      if (plWidth === 'narrow' || plWidth === 'medium' || plWidth === 'wide') setPagelessWidth(plWidth);
      if (typeof metaMap.get('pagelessBackground') === 'string') setPagelessBackground(metaMap.get('pagelessBackground') as string);
      const rawTabs = metaMap.get('docTabs');
      if (typeof rawTabs === 'string') {
        try {
          const parsed = JSON.parse(rawTabs) as unknown;
          if (Array.isArray(parsed)) {
            const valid = parsed.filter(
              (t): t is DocTabMeta =>
                !!t && typeof t === 'object' &&
                typeof (t as DocTabMeta).id === 'string' &&
                typeof (t as DocTabMeta).title === 'string',
            ).map((t) => ({ id: t.id, title: t.title, parentId: typeof t.parentId === 'string' ? t.parentId : null }));
            setDocTabs(valid);
          }
        } catch {
          // ignore malformed tab metadata
        }
      }
      if (typeof metaMap.get('activeDocTabId') === 'string') setActiveDocTabId(metaMap.get('activeDocTabId') as string);
      const pPos = metaMap.get('pageNumberPos');
      if (pPos === 'off' || pPos === 'bottom-right' || pPos === 'bottom-center' || pPos === 'top-right') {
        setPageNumberPos(pPos);
      }
      if (typeof metaMap.get('headerText') === 'string') setHeaderText(metaMap.get('headerText') as string);
      if (typeof metaMap.get('footerText') === 'string') setFooterText(metaMap.get('footerText') as string);
      if (typeof metaMap.get('watermarkText') === 'string') setWatermarkText(metaMap.get('watermarkText') as string);
      if (typeof metaMap.get('docLanguage') === 'string') setDocLanguage(metaMap.get('docLanguage') as string);
    };
    readMeta();
    metaMap.observe(readMeta);
    return () => metaMap.unobserve(readMeta);
  }, [session.doc]);

  // Persist user-level UI preferences locally
  useEffect(() => {
    try {
      const prefs: StoredDocsPrefs = {
        columns,
        lineSpacing,
        showNonPrinting,
        showLineNumbers,
        spellcheckEnabled,
        zenMode,
        showStatusBar,
      };
      localStorage.setItem(DOCS_PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage errors
    }
  }, [columns, lineSpacing, showNonPrinting, showLineNumbers, spellcheckEnabled, zenMode, showStatusBar]);

  const settings = useMemo<DocsLayoutSettings>(
    () => ({
      pagedMode,
      pageSize,
      orientation,
      marginPreset,
      customMargins,
      marginTopPx: pageMarginTopPx,
      marginBottomPx: pageMarginBottomPx,
      marginLeftPx: rulerState.leftIndentPx,
      marginRightPx: rulerState.rightIndentPx,
      pageColor,
      pagelessWidth,
      pagelessBackground,
      pageNumberPos,
      headerText,
      footerText,
      watermarkText,
      columns,
      lineSpacing,
      showNonPrinting,
      showLineNumbers,
      spellcheckEnabled,
      docLanguage,
      showRuler,
      showOutline,
      zenMode,
      showStatusBar,
    }),
    [
      pagedMode,
      pageSize,
      orientation,
      marginPreset,
      customMargins,
      pageMarginTopPx,
      pageMarginBottomPx,
      rulerState.leftIndentPx,
      rulerState.rightIndentPx,
      pageColor,
      pagelessWidth,
      pagelessBackground,
      pageNumberPos,
      headerText,
      footerText,
      watermarkText,
      columns,
      lineSpacing,
      showNonPrinting,
      showLineNumbers,
      spellcheckEnabled,
      docLanguage,
      showRuler,
      showOutline,
      zenMode,
      showStatusBar,
    ]
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<DocsLayoutSettings>) => {
      const metaMap = session.doc.getMap<unknown>('meta');
      if (patch.pagedMode !== undefined) setPagedMode(patch.pagedMode);
      if (patch.pageSize !== undefined) {
        setPageSize(patch.pageSize);
        metaMap.set('pageSize', patch.pageSize);
      }
      if (patch.orientation !== undefined) {
        setOrientation(patch.orientation);
        metaMap.set('orientation', patch.orientation);
      }
      if (patch.marginPreset !== undefined) {
        setMarginPreset(patch.marginPreset);
        metaMap.set('marginPreset', patch.marginPreset);
        const side = MARGIN_PRESETS[patch.marginPreset].sidePx;
        setRulerState((prev) => ({ ...prev, leftIndentPx: side, rightIndentPx: side }));
        metaMap.set('leftIndentPx', side);
        metaMap.set('rightIndentPx', side);
        if (patch.customMargins === undefined) {
          setCustomMargins(null);
          metaMap.set('customMargins', null);
        }
      }
      if (patch.customMargins !== undefined) {
        setCustomMargins(patch.customMargins);
        metaMap.set('customMargins', patch.customMargins ? { ...patch.customMargins } : null);
        if (patch.customMargins) {
          setRulerState((prev) => ({
            ...prev,
            leftIndentPx: patch.customMargins!.leftPx,
            rightIndentPx: patch.customMargins!.rightPx,
          }));
          metaMap.set('leftIndentPx', patch.customMargins.leftPx);
          metaMap.set('rightIndentPx', patch.customMargins.rightPx);
        }
      }
      if (patch.pageColor !== undefined) {
        setPageColor(patch.pageColor);
        metaMap.set('pageColor', patch.pageColor);
      }
      if (patch.pagelessWidth !== undefined) {
        setPagelessWidth(patch.pagelessWidth);
        metaMap.set('pagelessWidth', patch.pagelessWidth);
      }
      if (patch.pagelessBackground !== undefined) {
        setPagelessBackground(patch.pagelessBackground);
        metaMap.set('pagelessBackground', patch.pagelessBackground);
      }
      if (patch.pageNumberPos !== undefined) {
        setPageNumberPos(patch.pageNumberPos);
        metaMap.set('pageNumberPos', patch.pageNumberPos);
      }
      if (patch.headerText !== undefined) {
        setHeaderText(patch.headerText);
        metaMap.set('headerText', patch.headerText);
      }
      if (patch.footerText !== undefined) {
        setFooterText(patch.footerText);
        metaMap.set('footerText', patch.footerText);
      }
      if (patch.watermarkText !== undefined) {
        setWatermarkText(patch.watermarkText);
        metaMap.set('watermarkText', patch.watermarkText);
      }
      if (patch.docLanguage !== undefined) {
        setDocLanguage(patch.docLanguage);
        metaMap.set('docLanguage', patch.docLanguage);
      }
      if (patch.columns !== undefined) setColumns(patch.columns);
      if (patch.lineSpacing !== undefined) setLineSpacing(patch.lineSpacing);
      if (patch.showNonPrinting !== undefined) setShowNonPrinting(patch.showNonPrinting);
      if (patch.showLineNumbers !== undefined) setShowLineNumbers(patch.showLineNumbers);
      if (patch.spellcheckEnabled !== undefined) setSpellcheckEnabled(patch.spellcheckEnabled);
      if (patch.showRuler !== undefined) setShowRuler(patch.showRuler);
      if (patch.showOutline !== undefined) {
        if (typeof window !== 'undefined' && window.innerWidth < 1024 && patch.showOutline) {
          setShowOutline(false);
        } else {
          setShowOutline(patch.showOutline);
        }
      }
      if (patch.zenMode !== undefined) setZenMode(patch.zenMode);
      if (patch.showStatusBar !== undefined) setShowStatusBar(patch.showStatusBar);
      lastPaginationSigRef.current = '';
    },
    [session.doc]
  );

  // Close outline sheet automatically when viewport shrinks below desktop breakpoint
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 1023px)');
    const handleChange = () => {
      if (mq.matches) setShowOutline(false);
    };
    handleChange();
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  const handleSavePageDefaults = useCallback(() => {
    const defaults: StoredPageDefaults = {
      pageSize,
      orientation,
      marginPreset,
      customMargins,
      pageColor,
      pagelessWidth,
      pagelessBackground,
    };
    try {
      localStorage.setItem(DOCS_PAGE_DEFAULTS_KEY, JSON.stringify(defaults));
    } catch {
      // storage may be unavailable; defaults simply won't persist
    }
    showSnackbar({ message: 'Page setup saved as default for new documents.', tone: 'success' });
  }, [pageSize, orientation, marginPreset, customMargins, pageColor, pagelessWidth, pagelessBackground, showSnackbar]);

  const commitRuler = (next: DocsRulerState) => {
    setRulerState(next);
    const metaMap = session.doc.getMap<unknown>('meta');
    session.doc.transact(() => {
      metaMap.set('leftIndentPx', next.leftIndentPx);
      metaMap.set('rightIndentPx', next.rightIndentPx);
      metaMap.set('firstLineIndentPx', next.firstLineIndentPx);
      metaMap.set('tabStopsPx', next.tabStopsPx);
    });
  };

  const editor = useEditor(
    {
      editable: canEdit || role === 'commenter',
      extensions: [
        StarterKit.configure({
          undoRedo: false,
          link: false,
          underline: false,
        }),
        Underline,
        TextStyle,
        Color,
        FontFamily,
        Highlight.configure({ multicolor: true }),
        Superscript,
        Subscript,
        TextAlign.configure({ types: ['heading', 'paragraph'] }),
        Link.configure({
          openOnClick: true,
          HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
        }),
        Image.configure({ allowBase64: true }),
        Table.configure({ resizable: true }),
        TableRow,
        TableHeader,
        TableCell,
        TaskList,
        TaskItem.configure({ nested: true }),
        PageBreakExtension,
        PageLineSpacerExtension,
        DocChartExtension.configure({
          canEdit,
          onEditChart: (attrs, update) => onEditChartRef.current(attrs, update),
        }),
        Placeholder.configure({ placeholder: 'Start writing, or type /chart to insert an interactive chart...' }),
        Collaboration.configure({ document: session.doc }),
        CollaborationCaret.configure({
          provider: session.provider,
          user: { id: user.id, email: user.email, name: user.name, color: user.color },
        }),
        SuggestionMark,
        SuggestionExtension.configure({
          getMode: () => docModeRef.current,
          getAuthor: () => ({ id: user.id || user.email, name: user.name }),
        }),
      ],
      onUpdate: ({ editor: ed }) => {
        const text = ed.getText();
        const list: { level: number; text: string; pos: number }[] = [];
        let chartCount = 0;
        ed.state.doc.descendants((node, pos) => {
          if (node.type.name === 'heading') {
            list.push({ level: node.attrs.level as number, text: node.textContent || 'Untitled section', pos });
          } else if (node.type.name === 'docChart') {
            chartCount += 1;
          }
        });
        const nextStats = computeDocStats(text, list.length, chartCount);
        queueMicrotask(() => {
          setStats(nextStats);
          setHeadings(list);
          schedulePaginationRef.current();
        });
      },
      onSelectionUpdate: ({ editor: ed }) => {
        const { from, to } = ed.state.selection;
        // Track active heading for the outline sidebar
        const currentHeadings = headingsRef.current;
        if (currentHeadings.length > 0) {
          let active: number | null = currentHeadings[0].pos;
          for (const h of currentHeadings) {
            if (h.pos <= from) active = h.pos;
            else break;
          }
          setActiveHeadingPos(active);
        } else {
          setActiveHeadingPos(null);
        }
        if (to > from) {
          const selectedText = ed.state.doc.textBetween(from, to, ' ');
          const trimmed = selectedText.trim();
          setSelectionStats({
            words: trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0,
            chars: selectedText.length,
          });
        } else {
          setSelectionStats({ words: 0, chars: 0 });
        }
        // Floating suggestion review card follows the caret.
        const caretSuggestion = suggestionAtCaret(ed.state);
        const caretId = caretSuggestion?.id ?? null;
        if (caretId !== activeSuggestionIdRef.current) {
          activeSuggestionIdRef.current = caretId;
          setActiveSuggestion(caretSuggestion);
        }
        if (to > from && ed.isFocused) {
          try {
            const start = ed.view.coordsAtPos(from);
            const end = ed.view.coordsAtPos(to);
            const midX = Math.max(120, Math.min(window.innerWidth - 160, (start.left + end.left) / 2));
            const topY = Math.max(88, Math.min(start.top, end.top) - 46);
            setSelectionBubble({ x: midX, y: topY });
          } catch {
            setSelectionBubble(null);
          }
        } else {
          setSelectionBubble(null);
        }
        // Broadcast relative cursor location via awareness without re-rendering EditorShell
        const now = Date.now();
        if (from !== lastBroadcastPosRef.current.pos && now - lastBroadcastPosRef.current.ts > 80) {
          lastBroadcastPosRef.current = { pos: from, ts: now };
          const relPos = encodePmCursorRelPos(ed.state, from);
          let docLabel = '';
          const activeH = currentHeadings.find((h) => h.pos === (currentHeadings.reduce<number | null>((acc, h) => (h.pos <= from ? h.pos : acc), currentHeadings[0]?.pos ?? null)));
          if (activeH?.text) {
            docLabel = activeH.text.slice(0, 28);
          }
          session.updateSelection({
            docPos: from,
            docRelPos: relPos ?? undefined,
            docLabel: docLabel || undefined,
          });
        }
      },
      onBlur: () => {
        setTimeout(() => setSelectionBubble(null), 160);
      },
    },
    [session.doc, session.provider]
  );

  // Sync editable state with Drive role and docChart edit option
  useEffect(() => {
    if (editor) {
      editor.setEditable(canEdit);
      const chartExt = editor.extensionManager.extensions.find((ext) => ext.name === 'docChart');
      if (chartExt) {
        (chartExt.options as { canEdit: boolean }).canEdit = canEdit;
      }
    }
  }, [editor, canEdit]);

  useEffect(() => {
    if (!wordCountOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWordCountOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [wordCountOpen]);

  // Replace the whole editor body with parsed HTML, bypassing suggestion
  // conversion (used for seed hydration and document-tab switches).
  function replaceEditorContent(html: string) {
    if (!editor) return;
    const container = document.createElement('div');
    container.innerHTML = html || '<p></p>';
    const slice = PmDOMParser.fromSchema(editor.schema).parseSlice(container);
    const tr = editor.state.tr
      .replace(0, editor.state.doc.content.size, slice)
      .setMeta('workdeskSuggestionInternal', true);
    editor.view.dispatch(tr);
  }

  // Seed initial template HTML or imported HTML once synced
  useEffect(() => {
    if (!editor || seededRef.current) return;

    const tryHydrate = () => {
      if (seededRef.current) return;
      const imported = sessionStorage.getItem(`workdesk_import_doc_${docId}`);
      if (imported) {
        sessionStorage.removeItem(`workdesk_import_doc_${docId}`);
        seededRef.current = true;
        replaceEditorContent(imported);
        session.doc.getMap('meta').set('hydrated', true);
        return;
      }

      const metaMap = session.doc.getMap('meta');
      const alreadyHydrated = metaMap.get('hydrated') === true;
      const frag = session.doc.getXmlFragment('default');
      const seedHtml = typeof metaMap.get('seedHtml') === 'string' ? (metaMap.get('seedHtml') as string) : '';

      if (!alreadyHydrated && frag.length === 0 && seedHtml) {
        seededRef.current = true;
        metaMap.set('hydrated', true);
        replaceEditorContent(seedHtml);
      } else if (frag.length > 0 || alreadyHydrated) {
        seededRef.current = true;
      }

      // Document Tabs auto-migration: legacy single-body docs get one tab
      // whose content is the existing live fragment (no content move).
      if (!metaMap.has('docTabs')) {
        const mainTab: DocTabMeta = { id: 'tab_main', title: 'Main', parentId: null };
        session.doc.transact(() => {
          metaMap.set('docTabs', JSON.stringify([mainTab]));
          metaMap.set('activeDocTabId', mainTab.id);
        });
        setDocTabs([mainTab]);
        setActiveDocTabId(mainTab.id);
      }

      // Compute initial stats & outline
      const text = editor.getText();
      const list: { level: number; text: string; pos: number }[] = [];
      let chartCount = 0;
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'heading') {
          list.push({ level: node.attrs.level as number, text: node.textContent || 'Untitled section', pos });
        } else if (node.type.name === 'docChart') {
          chartCount += 1;
        }
      });
      setStats(computeDocStats(text, list.length, chartCount));
      setHeadings(list);
      setActiveHeadingPos(list[0]?.pos ?? null);
    };

    const onSync = () => setTimeout(tryHydrate, 60);
    session.provider.on('sync', onSync);
    const timer = setTimeout(tryHydrate, 250);
    return () => {
      session.provider.off('sync', onSync);
      clearTimeout(timer);
    };
  }, [editor, session, docId]);

  // ---- Document Tabs (Yjs meta: docTabs JSON + docTabContents map) ----
  function persistDocTabs(nextTabs: DocTabMeta[], nextActiveId: string | null) {
    const metaMap = session.doc.getMap('meta');
    session.doc.transact(() => {
      metaMap.set('docTabs', JSON.stringify(nextTabs));
      metaMap.set('activeDocTabId', nextActiveId);
    });
    setDocTabs(nextTabs);
    setActiveDocTabId(nextActiveId);
  }

  function switchDocTab(nextId: string) {
    if (!editor || nextId === activeDocTabId) return;
    if (!docTabs.some((t) => t.id === nextId)) return;
    const contents = session.doc.getMap<string>('docTabContents');
    session.doc.transact(() => {
      if (activeDocTabId) contents.set(activeDocTabId, editor.getHTML());
    });
    const html = contents.get(nextId) ?? '<p></p>';
    replaceEditorContent(html);
    persistDocTabs(docTabs, nextId);
    editor.commands.focus('start');
    lastPaginationSigRef.current = '';
    schedulePaginationRef.current();
  }

  function addDocTab(parentId: string | null) {
    const base = parentId
      ? docTabs.find((t) => t.id === parentId)?.title ?? 'Tab'
      : 'Tab';
    const tab: DocTabMeta = {
      id: `tab_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      title: parentId ? `${base} subtab` : `Tab ${docTabs.length + 1}`,
      parentId,
    };
    const nextTabs = [...docTabs, tab];
    persistDocTabs(nextTabs, activeDocTabId);
    // Switch into the fresh (empty) tab.
    session.doc.getMap<string>('docTabContents').set(tab.id, '<p></p>');
    // activeDocTabId state updates async via persist; switch explicitly:
    if (editor && activeDocTabId) {
      session.doc.getMap<string>('docTabContents').set(activeDocTabId, editor.getHTML());
      replaceEditorContent('<p></p>');
      persistDocTabs(nextTabs, tab.id);
      editor.commands.focus('start');
    }
  }

  function renameDocTab(id: string, title: string) {
    persistDocTabs(docTabs.map((t) => (t.id === id ? { ...t, title } : t)), activeDocTabId);
  }

  function duplicateDocTab(id: string) {
    const source = docTabs.find((t) => t.id === id);
    if (!source) return;
    const copy: DocTabMeta = {
      id: `tab_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      title: `${source.title} copy`,
      parentId: source.parentId,
    };
    const contents = session.doc.getMap<string>('docTabContents');
    const html = id === activeDocTabId && editor ? editor.getHTML() : (contents.get(id) ?? '<p></p>');
    contents.set(copy.id, html);
    persistDocTabs([...docTabs, copy], activeDocTabId);
  }

  function deleteDocTab(id: string) {
    if (docTabs.length <= 1) return;
    const remaining = docTabs.filter((t) => t.id !== id);
    const contents = session.doc.getMap<string>('docTabContents');
    const wasActive = id === activeDocTabId;
    const nextActive = (wasActive ? remaining[0]?.id : activeDocTabId) ?? remaining[0]?.id ?? null;
    if (!nextActive) return;
    if (wasActive && editor) {
      // Load the replacement tab's saved content before dropping the old one.
      const html = contents.get(nextActive) ?? '<p></p>';
      replaceEditorContent(html);
    }
    session.doc.transact(() => {
      contents.delete(id);
    });
    persistDocTabs(remaining, nextActive);
    if (wasActive) editor?.commands.focus('start');
  }

  // ---- Editing modes (Editing | Suggesting | Viewing) ----
  function applyDocMode(next: DocEditMode) {
    if (role === 'viewer' && next !== 'viewing') {
      handleNotify('Viewers are locked to viewing mode.');
      return;
    }
    if (role === 'commenter' && next === 'editing') {
      handleNotify('Commenters can suggest edits but cannot switch to editing mode.');
      return;
    }
    if (next === 'editing' && !canEdit) {
      handleNotify('You need editor access to edit this document directly.');
      return;
    }
    if (next === 'suggesting' && role === 'viewer') {
      handleNotify('Viewers cannot suggest edits.');
      return;
    }
    setDocMode(next);
    docModeRef.current = next;
    setViewingPreview(next === 'viewing');
    editor?.setEditable(next !== 'viewing' && !meta.trashed && (canEdit || (next === 'suggesting' && role === 'commenter')));
    handleNotify(
      next === 'viewing' ? 'Switched to viewing mode' : next === 'suggesting' ? 'Switched to suggesting mode' : 'Switched to editing mode',
    );
  }

  // Role locks: viewer always viewing; commenter never editing.
  useEffect(() => {
    if (role === 'viewer' && docModeRef.current !== 'viewing') {
      setDocMode('viewing');
      docModeRef.current = 'viewing';
      setViewingPreview(true);
      editor?.setEditable(false);
    } else if (role === 'commenter' && docModeRef.current === 'editing') {
      setDocMode('suggesting');
      docModeRef.current = 'suggesting';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, editor]);

  // Keep editor.editable in sync with mode + role + trash state.
  useEffect(() => {
    if (!editor) return;
    editor.setEditable(docMode !== 'viewing' && !meta.trashed && (canEdit || (docMode === 'suggesting' && role === 'commenter')));
  }, [editor, docMode, canEdit, role, meta.trashed]);

  const bumpSuggestions = useCallback(() => {
    setSuggestionsTick((v) => v + 1);
    activeSuggestionIdRef.current = null;
    setActiveSuggestion(null);
  }, []);

  const reviewSuggestions = useMemo(() => {
    if (!editor || !reviewSuggestionsOpen) return [] as CollectedSuggestion[];
    void suggestionsTick;
    return collectSuggestions(editor.state.doc);
  }, [editor, reviewSuggestionsOpen, suggestionsTick]);

  // ---- Compare Documents ----
  useEffect(() => {
    if (!compareOpen) return;
    let cancelled = false;
    setCompareDocsLoading(true);
    const qs = user.email ? `?userEmail=${encodeURIComponent(user.email)}` : '';
    apiFetch(`/api/docs${qs}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('list failed');
        const data = (await res.json()) as { docs?: Array<DocMeta> };
        if (cancelled) return;
        setCompareDocs(
          (data.docs ?? [])
            .filter((d) => d.kind === 'doc' && d.id !== docId && !d.trashed)
            .map((d) => ({ id: d.id, title: d.title, updatedAt: d.updatedAt })),
        );
      })
      .catch(() => {
        if (!cancelled) setCompareDocs([]);
      })
      .finally(() => {
        if (!cancelled) setCompareDocsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [compareOpen, docId, user.email]);

  const handleCompareDocs = useCallback(
    async (targetId: string): Promise<{ id: string; title: string } | null> => {
      if (!editor) return null;
      const target = compareDocs.find((d) => d.id === targetId);
      const qs = user.email ? `?userEmail=${encodeURIComponent(user.email)}` : '';
      const exportRes = await apiFetch(`/api/docs/${encodeURIComponent(targetId)}/export?format=txt${qs ? `&${qs.slice(1)}` : ''}`);
      if (!exportRes.ok) return null;
      const targetText = await exportRes.text();
      const ops = diffLines(normalizeDocLines(editor.getText()), normalizeDocLines(targetText));
      const html = buildCompareHtml({
        currentTitle: meta.title,
        targetTitle: target?.title ?? 'Target document',
        ops,
      });
      const title = `Comparison: ${meta.title} vs ${target?.title ?? 'Target'}`;
      const createRes = await apiFetch('/api/docs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'doc', title, html, ownerEmail: user.email }),
      });
      if (!createRes.ok) return null;
      const created = (await createRes.json()) as { doc?: { id: string; title: string } };
      if (!created.doc) return null;
      handleNotify(`Comparison document created: ${created.doc.title}`);
      return { id: created.doc.id, title: created.doc.title };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, compareDocs, user.email, meta.title],
  );

  const applyPagination = useCallback(() => {
    const paper = paperRef.current;
    if (!paper) return;
    const pm = paper.querySelector('.ProseMirror') as HTMLElement | null;
    if (!pm) return;

    if (!pagedMode) {
      clearDomPagination(pm, editor);
      lastPaginationSigRef.current = 'pageless';
      setPageCount(1);
      setCurrentPage(1);
      return;
    }

    const result = applyDomPagination(paper, editor, {
      pageHeightPx,
      pageWidthPx,
      pageSize,
      marginTopPx: pageMarginTopPx,
      marginBottomPx: pageMarginBottomPx,
      gapPx: PAGE_GAP_PX,
      cache: paginationCacheRef.current,
    });
    if (!result) return;

    if (result.signature !== lastPaginationSigRef.current) {
      lastPaginationSigRef.current = result.signature;
      setPageCount(result.pageCount);
      setCurrentPage((prev) => Math.min(result.pageCount, Math.max(1, prev)));
    }
  }, [editor, pagedMode, pageSize, pageHeightPx, pageWidthPx, pageMarginTopPx, pageMarginBottomPx]);

  const schedulePagination = useCallback(() => {
    if (paginationRafRef.current) return;
    paginationRafRef.current = requestAnimationFrame(() => {
      paginationRafRef.current = 0;
      applyPagination();
    });
  }, [applyPagination]);

  const schedulePaginationRef = useRef<() => void>(() => {});
  schedulePaginationRef.current = schedulePagination;

  // Keep fixed-page layout synchronized with content changes, image loads, fonts, and window resize
  useEffect(() => {
    if (!editor) return;
    lastPaginationSigRef.current = '';
    schedulePagination();
    const timer = setTimeout(schedulePagination, 180);

    const pm = paperRef.current?.querySelector('.ProseMirror') as HTMLElement | null;
    if (!pm) {
      return () => clearTimeout(timer);
    }

    let lastObservedWidth = Math.round(pm.getBoundingClientRect().width);
    const ro = new ResizeObserver(() => {
      const nextWidth = Math.round(pm.getBoundingClientRect().width);
      if (Math.abs(nextWidth - lastObservedWidth) >= 1) {
        lastObservedWidth = nextWidth;
        lastPaginationSigRef.current = '';
        schedulePagination();
      }
    });
    ro.observe(pm);

    const onImageLoad = (event: Event) => {
      if (event.target instanceof HTMLImageElement) {
        lastPaginationSigRef.current = '';
        schedulePagination();
      }
    };
    pm.addEventListener('load', onImageLoad, true);

    let active = true;
    document.fonts?.ready.then(() => {
      if (active) {
        lastPaginationSigRef.current = '';
        schedulePagination();
      }
    });

    return () => {
      active = false;
      clearTimeout(timer);
      ro.disconnect();
      pm.removeEventListener('load', onImageLoad, true);
      if (paginationRafRef.current) {
        cancelAnimationFrame(paginationRafRef.current);
        paginationRafRef.current = 0;
      }
    };
  }, [editor, pagedMode, pageSize, orientation, marginPreset, lineSpacing, columns, rulerState.leftIndentPx, rulerState.rightIndentPx, schedulePagination]);

  // Update active outline heading and current page number while scrolling the canvas
  useEffect(() => {
    const scroller = canvasScrollRef.current;
    if (!scroller || !editor) return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const scrollerRect = scroller.getBoundingClientRect();
        if (pagedMode && paperRef.current) {
          const paperRect = paperRef.current.getBoundingClientRect();
          const viewportFocusY = scrollerRect.top + Math.min(260, scrollerRect.height * 0.35) - paperRect.top;
          setCurrentPage(getPageNumberForOffset(viewportFocusY, pageHeightPx, pageCountRef.current, PAGE_GAP_PX));
        }
        const list = headingsRef.current;
        if (list.length === 0) return;
        const threshold = scrollerRect.top + 140;
        let current = list[0].pos;
        for (const h of list) {
          try {
            const dom = editor.view.nodeDOM(h.pos);
            if (dom instanceof HTMLElement && dom.getBoundingClientRect().top <= threshold) {
              current = h.pos;
            }
          } catch {
            // node may have changed during collaborative update
          }
        }
        setActiveHeadingPos(current);
      });
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [editor, pagedMode, pageHeightPx]);

  const handleJumpToHeading = (pos: number) => {
    if (!editor) return;
    setActiveHeadingPos(pos);
    try {
      const dom = editor.view.nodeDOM(pos);
      if (dom instanceof HTMLElement) {
        dom.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      editor.chain().focus(Math.min(pos + 1, editor.state.doc.content.size)).run();
    } catch {
      editor.chain().focus(Math.min(pos + 1, editor.state.doc.content.size)).scrollIntoView().run();
    }
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setShowOutline(false);
    }
  };

  const handleOpenComments = () => {
    setCompanionTool(null);
    if (editor) {
      const { from, to } = editor.state.selection;
      if (to > from) {
        setDraftAnchor(editor.state.doc.textBetween(from, to, ' ').slice(0, 160));
        setDraftAnchorObject(encodePmRelativeAnchor(editor.state, from, to) ?? undefined);
      } else {
        setDraftAnchor('');
        setDraftAnchorObject(encodePmRelativeAnchor(editor.state, from, from) ?? undefined);
      }
    }
    setRightPanel((p) => (p === 'comments' ? 'none' : 'comments'));
  };

  const handleJumpToUser = useCallback(
    (target: AwarenessUser) => {
      if (!editor) return;
      const sel = target.selection;
      let pos: number | null = null;
      if (sel?.docRelPos) {
        pos = decodePmCursorRelPos(editor.state, session.doc, sel.docRelPos);
      }
      if (pos === null && typeof sel?.docPos === 'number') {
        pos = Math.max(0, Math.min(sel.docPos, editor.state.doc.content.size));
      }
      if (pos === null) return;
      editor.chain().setTextSelection(pos).scrollIntoView().run();
      try {
        const coords = editor.view.coordsAtPos(pos);
        const scroller = canvasScrollRef.current;
        if (scroller) {
          const rect = scroller.getBoundingClientRect();
          scroller.scrollTo({
            top: Math.max(0, scroller.scrollTop + coords.top - rect.top - scroller.clientHeight / 3),
            behavior: 'smooth',
          });
        }
      } catch {
        // Fallback already handled by scrollIntoView
      }
    },
    [editor, session.doc]
  );

  const handleJumpToAnchor = useCallback(
    (thread: CommentThread) => {
      if (!editor || !thread.anchor || thread.anchor.kind !== 'doc') return;
      const resolved = decodePmRelativeAnchor(editor.state, session.doc, thread.anchor);
      if (!resolved) return;
      editor.chain().focus().setTextSelection({ from: resolved.from, to: resolved.to }).scrollIntoView().run();
    },
    [editor, session.doc]
  );

  const handleReplaceAll = () => {
    if (!editor || !findText) return;
    const html = editor.getHTML();
    const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const updated = html.replace(new RegExp(escaped, 'gi'), replaceText);
    editor.commands.setContent(updated);
  };

  const handleInsertLink = () => {
    if (!editor) return;
    setLinkDialogOpen(true);
  };

  const handleOpenInsertChart = () => {
    if (!editor || !canEdit) return;
    setChartModal({
      open: true,
      mode: 'insert',
      initial: DEFAULT_DOC_CHART_ATTRS,
      onSave: (attrs) => {
        editor.chain().focus().insertDocChart(attrs).run();
        showSnackbar({ message: 'Chart inserted into document.', tone: 'success' });
      },
    });
  };

  const applyLinkUrl = (url: string) => {
    if (!editor) return;
    const safe = sanitizeUrl(url);
    if (safe === '#') {
      showSnackbar({ message: 'Please enter a valid https:// or http:// URL.', tone: 'error' });
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: safe }).run();
    showSnackbar({ message: 'Link added.', tone: 'success' });
  };

  const handleInsertImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editor) return;
    if (file.size > 1.5 * 1024 * 1024) {
      showSnackbar({ message: 'Please choose an image smaller than 1.5 MB.', tone: 'error' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? sanitizeUrl(reader.result) : '#';
      if (src !== '#') {
        editor.chain().focus().setImage({ src, alt: file.name }).run();
      }
    };
    reader.readAsDataURL(file);
  };

  const handleImportDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editor) return;
    const sanitized = await importDocFile(file);
    editor.commands.setContent(sanitized);
  };

  const handleCreateNewDoc = useCallback(async () => {
    try {
      const res = await apiFetch('/api/docs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'doc',
          title: 'Untitled document',
          ownerName: user.name,
          ownerEmail: user.email,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { doc: DocMeta };
        onNavigate(`/docs/${data.doc.id}`);
      } else {
        showSnackbar({ message: 'Could not create a new document.', tone: 'error' });
      }
    } catch {
      showSnackbar({ message: 'Could not reach the workspace server.', tone: 'error' });
    }
  }, [user.name, user.email, onNavigate, showSnackbar]);

  const handleConfirmDelete = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/docs/${encodeURIComponent(meta.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      });
      if (res.ok) {
        showSnackbar({ message: `Moved “${meta.title}” to Trash.`, tone: 'info' });
        onNavigate('/docs');
      } else {
        showSnackbar({ message: 'Could not move document to Trash.', tone: 'error' });
      }
    } catch {
      showSnackbar({ message: 'Could not reach the workspace server.', tone: 'error' });
    }
  }, [meta.id, meta.title, onNavigate, showSnackbar]);

  const handlePastePlain = useCallback(async () => {
    if (!editor || !canEdit) return;
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        editor.chain().focus().insertContent(text).run();
      }
    } catch {
      showSnackbar({ message: 'Clipboard access blocked by browser. Use Ctrl+Shift+V directly.', tone: 'info' });
    }
  }, [editor, canEdit, showSnackbar]);

  const handleNotify = useCallback(
    (message: string) => {
      showSnackbar({ message, tone: 'info' });
    },
    [showSnackbar]
  );

  // Global Docs top-bar keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.shiftKey && (e.key === 'P' || e.key === 'p')) {
        e.preventDefault();
        handleUpdateSettings({ showNonPrinting: !showNonPrinting });
      } else if (mod && e.shiftKey && (e.key === 'C' || e.key === 'c')) {
        e.preventDefault();
        setWordCountOpen(true);
      } else if (mod && !e.shiftKey && !e.altKey && (e.key === 'h' || e.key === 'H')) {
        e.preventDefault();
        setFindOpen(true);
      } else if (mod && !e.shiftKey && e.key === '\\') {
        e.preventDefault();
        if (canEdit) editor?.chain().focus().unsetAllMarks().clearNodes().run();
      } else if (mod && e.altKey && (e.key === 'm' || e.key === 'M')) {
        e.preventDefault();
        handleOpenComments();
      } else if (mod && e.altKey && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        setShowOutline((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, canEdit, showNonPrinting, handleUpdateSettings]);

  const coreActions = useMemo<EditorCoreActions>(
    () => ({
      onNewFile: () => {
        void handleCreateNewDoc();
      },
      onOpenImport: () => fileInputRef.current?.click(),
      onUndo: () => editor?.chain().focus().undo().run(),
      onRedo: () => editor?.chain().focus().redo().run(),
      onCut: () => document.execCommand('cut'),
      onCopy: () => document.execCommand('copy'),
      onPaste: () => {
        void (async () => {
          if (!editor || !canEdit) return;
          try {
            const text = await navigator.clipboard.readText();
            if (text) editor.chain().focus().insertContent(text).run();
          } catch {
            handleNotify('Clipboard access blocked by browser. Use Ctrl+V directly.');
          }
        })();
      },
      onPastePlain: () => {
        void handlePastePlain();
      },
      onFindReplace: () => setFindOpen(true),
    }),
    [editor, canEdit, handleCreateNewDoc, handlePastePlain, handleNotify]
  );

  const actions = useMemo(
    () =>
      buildDocsActions({
        editor,
        meta,
        settings,
        suggestionMode,
        canEdit,
        userName: user.name,
        locale,
        t,
        onNavigate,
        onUpdateSettings: handleUpdateSettings,
        onToggleSuggestionMode: () => applyDocMode(suggestionMode ? 'editing' : 'suggesting'),
        onOpenDialog: setActiveDialog,
        onOpenImageUpload: () => imageInputRef.current?.click(),
        onOpenLink: handleInsertLink,
        onOpenChart: handleOpenInsertChart,
        onOpenWordCount: () => setWordCountOpen(true),
        onOpenComments: handleOpenComments,
        onOpenReviewSuggestions: () => setReviewSuggestionsOpen(true),
        onOpenCompareDocs: () => setCompareOpen(true),
        viewingPreview,
        onSetMode: (mode) => applyDocMode(mode),
        onNotify: handleNotify,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      editor,
      meta,
      settings,
      suggestionMode,
      viewingPreview,
      canEdit,
      user.name,
      locale,
      t,
      onNavigate,
      handleUpdateSettings,
      handleNotify,
    ]
  );

  const contextMenuItems = useMemo<ContextMenuItem[]>(
    () => [
      {
        label: t('cut'),
        shortcut: 'Ctrl+X',
        icon: <Scissors className="w-3.5 h-3.5" />,
        disabled: !canEdit,
        onClick: () => document.execCommand('cut'),
      },
      {
        label: t('copy'),
        shortcut: 'Ctrl+C',
        icon: <Copy className="w-3.5 h-3.5" />,
        onClick: () => document.execCommand('copy'),
      },
      {
        label: t('addComment'),
        shortcut: 'Ctrl+Alt+M',
        icon: <MessageSquarePlus className="w-3.5 h-3.5" />,
        dividerBefore: true,
        onClick: handleOpenComments,
      },
      {
        label: t('insertLink'),
        icon: <Link2 className="w-3.5 h-3.5" />,
        disabled: !canEdit,
        onClick: handleInsertLink,
      },
      {
        label: `${t('insertTable')} (3×3)`,
        icon: <Table2 className="w-3.5 h-3.5" />,
        disabled: !canEdit,
        onClick: () => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
      },
      {
        label: 'Insert chart',
        icon: <BarChart3 className="w-3.5 h-3.5" />,
        disabled: !canEdit,
        onClick: handleOpenInsertChart,
      },
      {
        label: t('clearFormatting'),
        icon: <RemoveFormatting className="w-3.5 h-3.5" />,
        dividerBefore: true,
        disabled: !canEdit,
        onClick: () => editor?.chain().focus().unsetAllMarks().clearNodes().run(),
      },
      {
        label: t('docsWordCount'),
        onClick: () => setWordCountOpen(true),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, canEdit, t]
  );

  const toolbarBtn = (
    active: boolean,
    label: string,
    onClick: () => void,
    icon: React.ReactNode,
    disabled = !canEdit,
    testId?: string
  ) => (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`p-1.5 rounded-full transition-colors shrink-0 disabled:opacity-35 ${
        active ? 'bg-[#D3E3FD] text-[#0B57D0]' : 'text-[#444746] hover:bg-[#DCE4F0] hover:text-[#1F1F1F]'
      }`}
    >
      {icon}
    </button>
  );

  const toolbar = editor && (
    <div className="flex items-center gap-0.5 py-0.5">
      {toolbarBtn(false, t('undo'), () => editor.chain().focus().undo().run(), <Undo2 className="w-4 h-4" />)}
      {toolbarBtn(false, t('redo'), () => editor.chain().focus().redo().run(), <Redo2 className="w-4 h-4" />)}
      <div className="w-px h-5 bg-[#C4C7C5] mx-1.5 shrink-0" />

      {/* Expressive block style selector */}
      <ExpressiveSelect
        testId="docs-style-select"
        disabled={!canEdit}
        label="Text style"
        ariaLabel="Text style"
        accent="#0B57D0"
        accentTint="#D3E3FD"
        triggerClassName="bg-transparent hover:bg-[#DCE4F0] text-[#1F1F1F]"
        value={
          editor.isActive('heading', { level: 1 })
            ? 'h1'
            : editor.isActive('heading', { level: 2 })
              ? 'h2'
              : editor.isActive('heading', { level: 3 })
                ? 'h3'
                : 'p'
        }
        onChange={(val) => {
          if (val === 'p') editor.chain().focus().setParagraph().run();
          else if (val === 'h1') editor.chain().focus().toggleHeading({ level: 1 }).run();
          else if (val === 'h2') editor.chain().focus().toggleHeading({ level: 2 }).run();
          else if (val === 'h3') editor.chain().focus().toggleHeading({ level: 3 }).run();
        }}
        options={[
          { value: 'p', label: t('docsNormalText') },
          { value: 'h1', label: t('docsHeading1'), stylePreview: { fontWeight: 700, fontSize: '14px' } },
          { value: 'h2', label: t('docsHeading2'), stylePreview: { fontWeight: 600, fontSize: '13px' } },
          { value: 'h3', label: t('docsHeading3'), stylePreview: { fontWeight: 600, fontSize: '12px' } },
        ]}
      />

      <div className="hidden sm:block shrink-0">
        <ExpressiveSelect
          testId="docs-font-select"
          disabled={!canEdit}
          label="Font family"
          ariaLabel="Font family"
          accent="#0B57D0"
          accentTint="#D3E3FD"
          triggerClassName="bg-transparent hover:bg-[#DCE4F0] text-[#444746]"
          value={fontFamily}
          onChange={(val) => {
            setFontFamily(val);
            editor.chain().focus().setFontFamily(val).run();
          }}
          options={[
            { value: 'DM Sans', label: 'DM Sans', stylePreview: { fontFamily: 'DM Sans' } },
            { value: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans', stylePreview: { fontFamily: 'Plus Jakarta Sans' } },
            { value: 'Lora', label: 'Lora (Serif)', stylePreview: { fontFamily: 'Lora' } },
            { value: 'JetBrains Mono', label: 'JetBrains Mono', stylePreview: { fontFamily: 'JetBrains Mono' } },
          ]}
        />
      </div>

      <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" />
      {toolbarBtn(editor.isActive('bold'), 'Bold', () => editor.chain().focus().toggleBold().run(), <Bold className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('italic'), 'Italic', () => editor.chain().focus().toggleItalic().run(), <Italic className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('underline'), 'Underline', () => editor.chain().focus().toggleUnderline().run(), <UnderlineIcon className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('strike'), 'Strikethrough', () => editor.chain().focus().toggleStrike().run(), <Strikethrough className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('code'), 'Inline code', () => editor.chain().focus().toggleCode().run(), <Code className="w-4 h-4" />)}
      <ExpressiveColorPicker
        testId="docs-highlight-color"
        ariaLabel="Highlight color"
        label="Highlight color"
        disabled={!canEdit}
        value={highlightColor}
        defaultHex="#FEF08A"
        accent="#0B57D0"
        contrastAgainst="#1E293B"
        previewText="Aa"
        previewMode="background"
        isEmpty={!editor.isActive('highlight')}
        triggerIcon={<Highlighter className="w-3.5 h-3.5 text-[#1F1F1F]" />}
        onChange={(hex) => {
          setHighlightColor(hex);
          editor.chain().focus().setHighlight({ color: hex }).run();
        }}
        onClear={() => editor.chain().focus().unsetHighlight().run()}
        clearLabel="No highlight"
      />
      {toolbarBtn(editor.isActive('subscript'), 'Subscript', () => editor.chain().focus().toggleSubscript().run(), <SubIcon className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('superscript'), 'Superscript', () => editor.chain().focus().toggleSuperscript().run(), <SupIcon className="w-4 h-4" />)}

      <ExpressiveColorPicker
        testId="docs-text-color"
        ariaLabel="Text color"
        label="Text color"
        disabled={!canEdit}
        value={textColor}
        defaultHex="#1E293B"
        accent="#0B57D0"
        contrastAgainst={editor.isActive('highlight') ? highlightColor : '#FFFFFF'}
        previewText="Aa"
        onChange={(hex) => {
          setTextColor(hex);
          editor.chain().focus().setColor(hex).run();
        }}
      />

      <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" />
      {toolbarBtn(editor.isActive({ textAlign: 'left' }), 'Align left', () => editor.chain().focus().setTextAlign('left').run(), <AlignLeft className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive({ textAlign: 'center' }), 'Align center', () => editor.chain().focus().setTextAlign('center').run(), <AlignCenter className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive({ textAlign: 'right' }), 'Align right', () => editor.chain().focus().setTextAlign('right').run(), <AlignRight className="w-4 h-4" />)}

      <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" />
      {toolbarBtn(editor.isActive('bulletList'), 'Bullet list', () => editor.chain().focus().toggleBulletList().run(), <List className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('orderedList'), 'Numbered list', () => editor.chain().focus().toggleOrderedList().run(), <ListOrdered className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('taskList'), 'Checklist', () => editor.chain().focus().toggleTaskList().run(), <CheckSquare className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('blockquote'), 'Quote', () => editor.chain().focus().toggleBlockquote().run(), <Quote className="w-4 h-4" />)}

      <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" />
      {toolbarBtn(false, 'Insert link', handleInsertLink, <Link2 className="w-4 h-4" />)}
      {toolbarBtn(false, 'Insert table', () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), <Table2 className="w-4 h-4" />)}
      {toolbarBtn(false, 'Insert chart (/chart)', handleOpenInsertChart, <BarChart3 className="w-4 h-4" />, !canEdit, 'docs-insert-chart')}
      {toolbarBtn(false, 'Insert image', () => imageInputRef.current?.click(), <ImageIcon className="w-4 h-4" />)}
      {toolbarBtn(false, 'Insert divider', () => editor.chain().focus().setHorizontalRule().run(), <Minus className="w-4 h-4" />)}
      {toolbarBtn(
        false,
        'Insert date chip',
        () =>
          editor
            .chain()
            .focus()
            .insertContent(` ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} `)
            .run(),
        <CalendarDays className="w-4 h-4" />
      )}
      {toolbarBtn(
        false,
        'Mention collaborator',
        () => editor.chain().focus().insertContent(` @${user.name} `).run(),
        <AtSign className="w-4 h-4" />
      )}

      <div className="w-px h-5 bg-[#C4C7C5] mx-1.5 shrink-0" />
      {toolbarBtn(showOutline, t('docsOutline'), () => setShowOutline((v) => !v), <ListTree className="w-4 h-4" />, false, 'docs-outline-toggle')}
      {toolbarBtn(showRuler, t('docsRulerToggle'), () => setShowRuler((v) => !v), <Ruler className="w-4 h-4" />, false)}
      {toolbarBtn(findOpen, t('findReplace'), () => setFindOpen((v) => !v), <Search className="w-4 h-4" />, false)}
      <label className="flex items-center gap-1.5 shrink-0" title={t('docsSuggest')}>
        <FilePenLine className="w-4 h-4 text-[#5F6368]" />
        <select
          value={docMode}
          data-testid="docs-mode-switcher"
          aria-label="Editing mode"
          onChange={(e) => applyDocMode(e.target.value as DocEditMode)}
          className="h-8 rounded-full border border-[#DADCE0] bg-white px-2.5 text-[12.5px] font-medium text-[#202124] outline-none focus:border-[#0B57D0] cursor-pointer"
        >
          <option value="editing" disabled={!canEdit || (role as string) === 'commenter' || (role as string) === 'viewer'}>
            Editing
          </option>
          <option value="suggesting" disabled={(role as string) === 'viewer'}>
            Suggesting
          </option>
          <option value="viewing">Viewing</option>
        </select>
      </label>
    </div>
  );

  const openCommentsCount = threads.filter((t) => t.status === 'open').length;

  return (
    <EditorShell
      meta={meta}
      role={role}
      syncStatus={syncStatus}
      awarenessStore={session.awarenessStore}
      onJumpToUser={handleJumpToUser}
      onRetrySync={onRetrySync}
      openCommentsCount={openCommentsCount}
      actions={actions}
      submenus={DOCS_SUBMENUS}
      coreActions={coreActions}
      toolbar={toolbar}
      currentUser={user}
      companionTool={companionTool}
      onCompanionChange={(tool) => {
        if (tool) setRightPanel('none');
        setCompanionTool(tool);
      }}
      onBack={() => onNavigate('/docs')}
      onNavigateDoc={onNavigate}
      onRename={onRename}
      onToggleStar={onToggleStar}
      onOpenComments={handleOpenComments}
      onOpenHistory={() => {
        setCompanionTool(null);
        setRightPanel((p) => (p === 'history' ? 'none' : 'history'));
      }}
      onOpenShare={() => setShareOpen(true)}
      onSaveNamedVersion={onSaveNamedVersion}
      onTrashConfirmed={handleConfirmDelete}
      onToggleOffline={onToggleOffline}
      onUpdateMeta={onUpdateMeta}
      moveOpen={moveOpen}
      onOpenMove={() => setMoveOpen(true)}
      onCloseMove={() => setMoveOpen(false)}
      onRestoreEditorFocus={() => editor?.commands.focus()}
    >
      <input ref={fileInputRef} type="file" accept=".docx,.md,.markdown,.html,.htm,.txt" onChange={handleImportDoc} className="hidden" />
      <input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handleInsertImageFile} className="hidden" />

      {/* Auto-updating Document Outline Sidebar (desktop docked + mobile bottom sheet) */}
      <DocOutlineSidebar
        open={showOutline}
        title={t('docsOutline')}
        emptyText={t('docsNoHeadings')}
        headings={headings}
        activePos={activeHeadingPos}
        onJump={handleJumpToHeading}
        onClose={() => setShowOutline(false)}
        headerSlot={
          <DocTabsSidebar
            tabs={docTabs}
            activeId={activeDocTabId}
            canManage={canEdit}
            onSwitch={switchDocTab}
            onAdd={addDocTab}
            onRename={renameDocTab}
            onDuplicate={duplicateDocTab}
            onDelete={deleteDocTab}
          />
        }
      />

      {/* Document Canvas Well with Horizontal Ruler */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#F1F3F4] relative overflow-hidden">
        {showRuler && (
          <div className="hidden md:block">
            <DocsRuler
              pageWidthPx={pageWidthPx}
              state={rulerState}
              editable={canEdit}
              onChange={commitRuler}
              onGuideChange={setRulerGuideX}
            />
          </div>
        )}

        <div ref={canvasScrollRef} className="flex-1 min-h-0 overflow-y-auto thin-scrollbar relative">
          {suggestionMode && (
            <div className="no-print sticky top-0 z-10 bg-[#E6F4EA] border-b border-[#CEEAD6] px-4 py-1.5 flex items-center justify-between gap-3 text-xs text-[#0D5524]">
              <span>{t('docsSuggest')} — typing, deleting, and formatting now create suggestions for review.</span>
              <span className="flex items-center gap-3 shrink-0">
                <button type="button" onClick={() => setReviewSuggestionsOpen(true)} className="font-semibold underline cursor-pointer">
                  Review suggestions
                </button>
                <button type="button" onClick={() => applyDocMode('editing')} className="font-semibold underline cursor-pointer">
                  Done
                </button>
              </span>
            </div>
          )}

          {activeSuggestion && editor && (
            <div
              className="no-print sticky top-10 z-10 mx-auto w-fit max-w-[92%] bg-white border border-[#DADCE0] shadow-[0_2px_10px_rgba(60,64,67,0.18)] rounded-xl px-3.5 py-2.5 flex items-center gap-3 text-xs"
              data-testid="suggestion-floating-card"
            >
              <span className="min-w-0">
                <span className="font-semibold text-[#202124] capitalize">{activeSuggestion.type} suggestion</span>
                <span className="text-[#5F6368]"> by {activeSuggestion.authorName}: </span>
                <span className="text-[#3C4043]">“{activeSuggestion.text.slice(0, 60)}{activeSuggestion.text.length > 60 ? '…' : ''}”</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  acceptSuggestion(editor.view, activeSuggestion.id);
                  bumpSuggestions();
                }}
                data-testid="suggestion-accept-btn"
                className="h-7 px-3 rounded-full bg-[#137333] text-white font-semibold shrink-0 cursor-pointer"
              >
                Accept
              </button>
              <button
                type="button"
                onClick={() => {
                  rejectSuggestion(editor.view, activeSuggestion.id);
                  bumpSuggestions();
                }}
                data-testid="suggestion-reject-btn"
                className="h-7 px-3 rounded-full border border-[#DADCE0] text-[#B3261E] font-semibold shrink-0 cursor-pointer"
              >
                Reject
              </button>
              <button
                type="button"
                onClick={() => {
                  activeSuggestionIdRef.current = null;
                  setActiveSuggestion(null);
                }}
                aria-label="Dismiss suggestion card"
                className="text-[#5F6368] hover:text-[#202124] font-semibold shrink-0 cursor-pointer"
              >
                ×
              </button>
            </div>
          )}

          {findOpen && (
            <div className="no-print sticky top-0 z-10 bg-white border-b border-[#E1E3E1] px-4 py-2 flex flex-wrap items-center gap-2 shadow-sm">
              <input
                type="text"
                value={findText}
                onChange={(e) => setFindText(e.target.value)}
                placeholder={t('findReplace')}
                aria-label="Find text"
                className="text-xs px-3 py-1.5 border border-[#C4C7C5] rounded-full w-44 outline-none focus:border-[#0B57D0]"
              />
              <input
                type="text"
                value={replaceText}
                onChange={(e) => setReplaceText(e.target.value)}
                placeholder="→"
                aria-label="Replace with"
                className="text-xs px-3 py-1.5 border border-[#C4C7C5] rounded-full w-44 outline-none focus:border-[#0B57D0]"
              />
              <button
                type="button"
                onClick={handleReplaceAll}
                disabled={!canEdit || !findText}
                className="px-3.5 py-1.5 text-xs font-medium bg-[#0B57D0] text-white rounded-full hover:bg-[#0842A0] disabled:opacity-40"
              >
                OK
              </button>
              <button
                type="button"
                onClick={() => setFindOpen(false)}
                aria-label="Close find bar"
                className="p-1.5 rounded-full text-[#5F6368] hover:bg-[#EDF2FA] ml-auto"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div
            className="mx-auto py-6 sm:py-8 px-3 sm:px-6 flex justify-center"
            onContextMenu={(e) => {
              e.preventDefault();
              setCtxMenu({ open: true, x: e.clientX, y: e.clientY });
            }}
          >
            <div
              ref={paperRef}
              lang={docLanguage}
              spellCheck={spellcheckEnabled}
              data-testid="docs-paper"
              data-page-count={pagedMode ? pageCount : 1}
              data-page-size={pagedMode ? pageSize : 'pageless'}
              data-orientation={orientation}
              style={
                {
                  width: pagedMode ? `${pageWidthPx}px` : '100%',
                  maxWidth: `${pageWidthPx}px`,
                  minHeight: pagedMode ? `${totalPaperHeightPx}px` : '820px',
                  paddingTop: `${pageMarginTopPx}px`,
                  paddingBottom: `${pageMarginBottomPx}px`,
                  paddingLeft: `${rulerState.leftIndentPx}px`,
                  paddingRight: `${rulerState.rightIndentPx}px`,
                  textIndent: `${rulerState.firstLineIndentPx}px`,
                  '--wd-line-height': lineSpacing,
                  backgroundColor: pagedMode ? pageColor : pagelessBackground,
                } as React.CSSProperties
              }
              className={`relative print-only-page workdesk-doc ${
                pagedMode
                  ? 'workdesk-doc-paged'
                  : 'workdesk-doc-pageless bg-white border border-[#DADCE0] shadow-[0_1px_3px_rgba(60,64,67,0.12)] rounded-xl'
              } ${showNonPrinting ? 'workdesk-show-invisibles' : ''} ${
                showLineNumbers ? 'workdesk-line-numbers' : ''
              } ${columns === 2 ? 'workdesk-doc-cols-2' : columns === 3 ? 'workdesk-doc-cols-3' : ''}`}
            >
              {/* Discrete stacked printed page sheets in Paged mode */}
              {pagedMode &&
                Array.from({ length: pageCount }, (_, idx) => (
                  <div
                    key={`sheet-${idx}`}
                    aria-hidden="true"
                    data-testid={`docs-page-sheet-${idx + 1}`}
                    style={{
                      top: `${idx * (pageHeightPx + PAGE_GAP_PX)}px`,
                      height: `${pageHeightPx}px`,
                      backgroundColor: pageColor,
                    }}
                    className="no-print pointer-events-none absolute inset-x-0 z-0 border border-[#DADCE0] shadow-[0_1px_3px_rgba(60,64,67,0.12),0_2px_6px_rgba(60,64,67,0.06)] rounded-[2px]"
                  >
                    {watermarkText.trim() && (
                      <div className="workdesk-watermark">
                        <span>{watermarkText.trim()}</span>
                      </div>
                    )}
                    {headerText.trim() && (
                      <span className="absolute top-5 left-8 right-8 text-[11px] font-medium text-[#80868B] truncate select-none">
                        {headerText.trim()}
                      </span>
                    )}
                    {pageNumberPos === 'top-right' && (
                      <span className="absolute top-5 right-8 text-[11px] font-medium text-[#80868B] tabular-nums select-none">
                        Page {idx + 1} of {pageCount}
                      </span>
                    )}
                    {footerText.trim() && (
                      <span className="absolute bottom-5 left-8 max-w-[60%] text-[11px] font-medium text-[#80868B] truncate select-none">
                        {footerText.trim()}
                      </span>
                    )}
                    {pageNumberPos === 'bottom-right' && (
                      <span className="absolute bottom-5 right-8 text-[11px] font-medium text-[#80868B] tabular-nums select-none">
                        Page {idx + 1} of {pageCount}
                      </span>
                    )}
                    {pageNumberPos === 'bottom-center' && (
                      <span className="absolute bottom-5 left-1/2 -translate-x-1/2 text-[11px] font-medium text-[#80868B] tabular-nums select-none">
                        Page {idx + 1} of {pageCount}
                      </span>
                    )}
                  </div>
                ))}

              {/* Clean white page margin bands + cool-gray desk gutters framed with crisp sheet edges (4px clearance outside usable text zone) */}
              {pagedMode &&
                Array.from({ length: Math.max(0, pageCount - 1) }, (_, idx) => {
                  const bottomSheetEdge = idx * (pageHeightPx + PAGE_GAP_PX) + pageHeightPx;
                  const nextSheetTop = bottomSheetEdge + PAGE_GAP_PX;
                  return (
                    <div key={`gutter-${idx}`} aria-hidden="true" className="no-print pointer-events-none">
                      {/* Bottom white margin mask above Page N edge */}
                      <div
                        style={{
                          top: `${bottomSheetEdge - pageMarginBottomPx + 4}px`,
                          height: `${Math.max(0, pageMarginBottomPx - 5)}px`,
                          backgroundColor: pageColor,
                        }}
                        className="absolute inset-x-[1px] z-[12]"
                      >
                        {footerText.trim() && (
                          <span className="absolute bottom-[19px] left-[31px] max-w-[60%] text-[11px] font-medium text-[#80868B] truncate select-none">
                            {footerText.trim()}
                          </span>
                        )}
                        {pageNumberPos === 'bottom-right' && (
                          <span className="absolute bottom-[19px] right-[31px] text-[11px] font-medium text-[#80868B] tabular-nums select-none">
                            Page {idx + 1} of {pageCount}
                          </span>
                        )}
                        {pageNumberPos === 'bottom-center' && (
                          <span className="absolute bottom-[19px] left-1/2 -translate-x-1/2 text-[11px] font-medium text-[#80868B] tabular-nums select-none">
                            Page {idx + 1} of {pageCount}
                          </span>
                        )}
                      </div>

                      {/* Cool-gray desk gutter framing both Page N bottom shadow and Page N+1 top hairline */}
                      <div
                        data-testid={`docs-page-gutter-${idx + 1}`}
                        style={{
                          top: `${bottomSheetEdge}px`,
                          height: `${PAGE_GAP_PX}px`,
                        }}
                        className="absolute -inset-x-[1px] z-[15] bg-[#F1F3F4] border-t border-b border-[#DADCE0] shadow-[inset_0_2px_4px_-2px_rgba(60,64,67,0.12)]"
                      />

                      {/* Top white margin mask below Page N+1 edge */}
                      <div
                        style={{
                          top: `${nextSheetTop + 1}px`,
                          height: `${Math.max(0, pageMarginTopPx - 5)}px`,
                          backgroundColor: pageColor,
                        }}
                        className="absolute inset-x-[1px] z-[12]"
                      >
                        {headerText.trim() && (
                          <span className="absolute top-[19px] left-[31px] max-w-[60%] text-[11px] font-medium text-[#80868B] truncate select-none">
                            {headerText.trim()}
                          </span>
                        )}
                        {pageNumberPos === 'top-right' && (
                          <span className="absolute top-[19px] right-[31px] text-[11px] font-medium text-[#80868B] tabular-nums select-none">
                            Page {idx + 2} of {pageCount}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}

              {/* Live vertical guide line while dragging ruler handle */}
              {rulerGuideX !== null && (
                <div
                  style={{ left: rulerGuideX }}
                  className="no-print absolute top-0 bottom-0 w-px border-l border-dashed border-[#0B57D0] pointer-events-none z-20"
                />
              )}

              <div className="relative z-10">
                <EditorContent editor={editor} />
              </div>
            </div>
          </div>
        </div>

        {/* Real-time Status Bar (top-docked on mobile to stay clear of MobileFloatingToolbar, bottom-docked on tablet/desktop) */}
        {showStatusBar && (
        <footer
          data-testid="docs-status-bar"
          className="no-print order-first md:order-last shrink-0 h-8 md:h-9 px-3 sm:px-5 bg-[#F8FAFD] border-b md:border-b-0 md:border-t border-[#E1E3E1] flex items-center justify-between gap-3 text-[12px] text-[#444746] tabular-nums"
        >
          <button
            type="button"
            onClick={() => setWordCountOpen(true)}
            data-testid="docs-status-stats-btn"
            title="Open document statistics"
            className="flex items-center gap-2.5 sm:gap-3.5 px-2 py-1 -ml-2 rounded-lg hover:bg-[#E8EEF6] transition-colors whitespace-nowrap min-w-0 overflow-hidden"
          >
            {pagedMode && (
              <>
                <span data-testid="docs-status-page-count" className="font-medium text-[#1F1F1F]">
                  Page {currentPage} of {pageCount}
                </span>
                <span className="text-[#C4C7C5]" aria-hidden="true">·</span>
              </>
            )}
            <span className="font-medium text-[#1F1F1F]">
              {selectionStats.words > 0
                ? `${selectionStats.words.toLocaleString()} of ${stats.words.toLocaleString()} words`
                : `${stats.words.toLocaleString()} ${stats.words === 1 ? 'word' : 'words'}`}
            </span>
            <span className="text-[#C4C7C5]" aria-hidden="true">·</span>
            <span className="inline">
              {selectionStats.chars > 0
                ? `${selectionStats.chars.toLocaleString()} of ${stats.chars.toLocaleString()} chars`
                : `${stats.chars.toLocaleString()} chars`}
            </span>
            <span className="hidden sm:inline text-[#C4C7C5]" aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-[#444746]">
              <Clock className="w-3.5 h-3.5 text-[#5F6368] shrink-0" />
              <span>{stats.readingTimeLabel}</span>
            </span>
            {stats.charts > 0 && (
              <>
                <span className="text-[#C4C7C5]" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-[#0B57D0] font-medium">
                  <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                  <span>{stats.charts} {stats.charts === 1 ? 'chart' : 'charts'}</span>
                </span>
              </>
            )}
          </button>

          <div className="hidden sm:flex items-center gap-3 text-[11px] text-[#5F6368] whitespace-nowrap shrink-0">
            {stats.headings > 0 && (
              <span>{stats.headings} {stats.headings === 1 ? 'heading' : 'headings'}</span>
            )}
            {canEdit && (
              <span className="hidden lg:inline">
                Type <span className="font-mono text-[#1F1F1F]">/chart</span> to insert a chart
              </span>
            )}
          </div>
        </footer>
        )}
      </div>

      {/* Floating Selection Quick-Action Bubble Bar */}
      {selectionBubble && editor && (
        <div
          style={{ left: selectionBubble.x, top: selectionBubble.y, transform: 'translateX(-50%)' }}
          onMouseDown={(e) => e.preventDefault()}
          className="no-print fixed z-40 flex items-center gap-0.5 px-1.5 py-1 bg-white border border-[#E1E3E1] rounded-full shadow-[0_4px_14px_rgba(31,31,31,0.16)] animate-[fadeIn_90ms_ease-out]"
        >
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={`p-1.5 rounded-full ${editor.isActive('bold') ? 'bg-[#D3E3FD] text-[#0B57D0]' : 'text-[#444746] hover:bg-[#EDF2FA]'}`}
            aria-label="Bold"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={`p-1.5 rounded-full ${editor.isActive('italic') ? 'bg-[#D3E3FD] text-[#0B57D0]' : 'text-[#444746] hover:bg-[#EDF2FA]'}`}
            aria-label="Italic"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleHighlight({ color: highlightColor }).run()}
            className={`p-1.5 rounded-full ${editor.isActive('highlight') ? 'text-[#1F1F1F]' : 'text-[#444746] hover:bg-[#EDF2FA]'}`}
            style={editor.isActive('highlight') ? { backgroundColor: highlightColor } : undefined}
            aria-label={t('docsHighlight')}
          >
            <Highlighter className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleInsertLink}
            className="p-1.5 rounded-full text-[#444746] hover:bg-[#EDF2FA]"
            aria-label={t('insertLink')}
          >
            <Link2 className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-4 bg-[#E1E3E1] mx-0.5" />
          <button
            type="button"
            onClick={() => {
              setSelectionBubble(null);
              handleOpenComments();
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium text-[#0B57D0] hover:bg-[#D3E3FD]/60"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>{t('docsCommentBubble')}</span>
          </button>
        </div>
      )}

      <ContextMenu
        open={ctxMenu.open}
        x={ctxMenu.x}
        y={ctxMenu.y}
        items={contextMenuItems}
        onClose={() => setCtxMenu((prev) => ({ ...prev, open: false }))}
      />

      {/* Right Side Panels */}
      {rightPanel === 'comments' && (
        <CommentsPanel
          threads={threads}
          role={role}
          user={user}
          draftAnchor={draftAnchor}
          draftAnchorObject={draftAnchorObject}
          onClose={() => setRightPanel('none')}
          onCreate={onCreateComment}
          onReply={onReplyComment}
          onToggleStatus={onToggleCommentStatus}
          onJumpToAnchor={handleJumpToAnchor}
        />
      )}
      {rightPanel === 'history' && (
        <VersionHistoryPanel
          versions={versions}
          role={role}
          onClose={() => setRightPanel('none')}
          onSaveNamed={onSaveNamedVersion}
          onRestore={onRestoreVersion}
          onPreview={onPreviewVersion}
        />
      )}

      {shareOpen && (
        <ShareDialog
          meta={meta}
          currentRole={role}
          onClose={() => setShareOpen(false)}
          onSavePermissions={onSavePermissions}
          onSaveShareSettings={onSaveShareSettings}
          onUpdateMeta={onUpdateMeta}
          onSwitchPreviewRole={setRole}
        />
      )}

      {wordCountOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="docs-stats-title"
          data-testid="docs-stats-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1F1F]/40 backdrop-blur-[2px] p-4 animate-m3-scrim"
          onClick={() => setWordCountOpen(false)}
        >
          <div
            className="bg-white rounded-[28px] border border-[#E1E3E1] shadow-[0_12px_40px_rgba(15,23,42,0.22)] w-full max-w-sm p-6 space-y-4 animate-m3-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="docs-stats-title" className="font-display text-lg font-semibold text-[#1F1F1F]">
                Document statistics
              </h2>
              <button
                type="button"
                onClick={() => setWordCountOpen(false)}
                aria-label="Close statistics"
                className="p-1.5 rounded-full text-[#444746] hover:bg-[#EDF2FA]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <dl className="divide-y divide-[#EDF0F4] text-sm">
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#5F6368]">Pages</dt>
                <dd className="font-mono tabular-nums font-semibold text-[#1F1F1F]">
                  {pagedMode ? `${pageCount.toLocaleString()} (${pageFormat.label})` : 'Pageless'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#5F6368]">Words</dt>
                <dd className="font-mono tabular-nums font-semibold text-[#1F1F1F]">{stats.words.toLocaleString()}</dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#5F6368]">Characters</dt>
                <dd className="font-mono tabular-nums font-semibold text-[#1F1F1F]">{stats.chars.toLocaleString()}</dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#5F6368]">Characters (no spaces)</dt>
                <dd className="font-mono tabular-nums font-semibold text-[#1F1F1F]">{stats.charsNoSpaces.toLocaleString()}</dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#5F6368]">Paragraphs</dt>
                <dd className="font-mono tabular-nums font-semibold text-[#1F1F1F]">{stats.paragraphs.toLocaleString()}</dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#5F6368]">Headings</dt>
                <dd className="font-mono tabular-nums font-semibold text-[#1F1F1F]">{stats.headings.toLocaleString()}</dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#5F6368]">Charts</dt>
                <dd className="font-mono tabular-nums font-semibold text-[#1F1F1F]">{stats.charts.toLocaleString()}</dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#5F6368]">Reading time (~{WORDS_PER_MINUTE} WPM)</dt>
                <dd className="font-medium tabular-nums text-[#0B57D0]">{stats.readingTimeLabel}</dd>
              </div>
            </dl>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setWordCountOpen(false)}
                className="min-h-[40px] px-5 text-sm font-medium bg-[#0B57D0] text-white rounded-full hover:bg-[#0842A0] transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      <DocChartModal
        open={chartModal.open}
        mode={chartModal.mode}
        initial={chartModal.initial}
        onClose={() => setChartModal((prev) => ({ ...prev, open: false }))}
        onSave={chartModal.onSave}
      />

      <LinkInputDialog
        open={linkDialogOpen}
        onClose={() => setLinkDialogOpen(false)}
        onSubmit={applyLinkUrl}
        accent="#0B57D0"
      />

      <DocsMenuDialogs
        active={activeDialog}
        onClose={() => setActiveDialog(null)}
        onRestoreFocus={() => editor?.commands.focus()}
        editor={editor}
        meta={meta}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        onSavePageDefaults={handleSavePageDefaults}
        canEdit={canEdit}
      />

      <SuggestionReviewModal
        open={reviewSuggestionsOpen}
        suggestions={reviewSuggestions}
        onClose={() => setReviewSuggestionsOpen(false)}
        onAccept={(id) => {
          if (editor) acceptSuggestion(editor.view, id);
          bumpSuggestions();
        }}
        onReject={(id) => {
          if (editor) rejectSuggestion(editor.view, id);
          bumpSuggestions();
        }}
        onAcceptAll={() => {
          if (editor) resolveAllSuggestions(editor.view, 'accept');
          bumpSuggestions();
        }}
        onRejectAll={() => {
          if (editor) resolveAllSuggestions(editor.view, 'reject');
          bumpSuggestions();
        }}
        onJump={(pos) => {
          if (!editor) return;
          setReviewSuggestionsOpen(false);
          editor.commands.setTextSelection(pos);
          editor.commands.focus();
          try {
            const dom = editor.view.domAtPos(pos).node as HTMLElement | null;
            dom?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          } catch {
            // ignore scroll failures
          }
        }}
      />

      <CompareDocsModal
        open={compareOpen}
        currentTitle={meta.title}
        docs={compareDocs}
        loadingDocs={compareDocsLoading}
        onClose={() => setCompareOpen(false)}
        onCompare={handleCompareDocs}
        onOpenResult={(id) => onNavigate(`/docs/${id}`)}
      />

      {editor && (
        <MobileFloatingToolbar
          accent="#0B57D0"
          accentTint="#D3E3FD"
          actions={[
            { id: 'bold', label: 'Bold', icon: <Bold className="w-4 h-4" />, active: editor.isActive('bold'), disabled: !canEdit, onClick: () => editor.chain().focus().toggleBold().run() },
            { id: 'italic', label: 'Italic', icon: <Italic className="w-4 h-4" />, active: editor.isActive('italic'), disabled: !canEdit, onClick: () => editor.chain().focus().toggleItalic().run() },
            { id: 'underline', label: 'Underline', icon: <UnderlineIcon className="w-4 h-4" />, active: editor.isActive('underline'), disabled: !canEdit, onClick: () => editor.chain().focus().toggleUnderline().run() },
            { id: 'list', label: 'Bullet list', icon: <List className="w-4 h-4" />, active: editor.isActive('bulletList'), disabled: !canEdit, onClick: () => editor.chain().focus().toggleBulletList().run() },
            { id: 'link', label: 'Insert link', icon: <Link2 className="w-4 h-4" />, disabled: !canEdit, onClick: handleInsertLink },
          ]}
          primaryAction={{
            id: 'comment',
            label: t('addComment'),
            icon: <MessageSquarePlus className="w-5 h-5" />,
            onClick: handleOpenComments,
          }}
        />
      )}
    </EditorShell>
  );
}
