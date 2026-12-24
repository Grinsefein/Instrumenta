import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import type { Editor as TiptapEditor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Highlight from '@tiptap/extension-highlight';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import { TextStyle, Color, FontFamily, FontSize } from '@tiptap/extension-text-style';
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
  Paintbrush,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CaseSensitive,
  WholeWord,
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
import { useVisualViewport } from '../hooks/useVisualViewport';
import {
  MobileAccessoryBar,
  MobileFormatSheet,
  type MobileFormatTab,
} from '../components/expressive/MobileFormatSheet';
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
import { buildCompareHtml, diffLines, escapeHtml, normalizeDocLines } from '../lib/docs/suggestionDiff';
import { DOMParser as PmDOMParser } from '@tiptap/pm/model';
import { TextSelection as PmTextSelection } from '@tiptap/pm/state';
import { BookmarkModal, CitationModal, DropdownPillModal, EquationModal, TranslateModal, type BookmarkEntry } from '../components/docs/DocsInsertModals';
import type { CslItem } from '../lib/docs/bibtex';
import { getSelectionStyleSummary, type SelectionStyleSummary } from '../lib/docs/selectionStyle';
import { findMatches, type FindMatch } from '../lib/docs/findReplace';
import { DEFAULT_SUBSTITUTIONS, type SmartTextPreferences, type SubstitutionPair } from '../lib/docs/smartQuotes';
import {
  BibliographySection,
  BookmarkAnchor,
  Citation,
  DropdownPill,
  Equation,
  FootnoteBody,
  FootnoteRef,
  FootnoteSection,
  InlineNodesExtension,
  SectionBreak,
  SmartChip,
  TableOfContents,
  insertFootnoteAtCaret,
} from '../components/docs/InlineNodesExtension';
import { BulletListStyled, OrderedListStyled, type BulletChar, type OrderedListType } from '../components/docs/ListStyleExtension';
import { invisiblesPluginKey } from '../components/docs/InlineNodesExtension';

const DocImage = Image.extend({
  addAttributes() {
    return {
      align: {
        default: 'center',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-align') ?? 'center',
        renderHTML: (attributes: Record<string, unknown>) => ({
          'data-align': String(attributes.align ?? 'center'),
          class: `wd-img-${String(attributes.align ?? 'center')}`,
        }),
      },
      width: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('width'),
        renderHTML: (attributes: Record<string, unknown>) =>
          attributes.width ? { width: String(attributes.width) } : {},
      },
      crop: {
        default: 'none',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-crop') ?? 'none',
        renderHTML: (attributes: Record<string, unknown>) => {
          const c = String(attributes.crop ?? 'none');
          return c !== 'none' ? { 'data-crop': c } : {};
        },
      },
    };
  },
});
import {
  DocsMenuDialogs,
  type DocsDialogKind,
  type DocsLayoutSettings,
} from '../components/docs/DocsMenuDialogs';
import { PageBreakExtension } from '../components/docs/PageBreakExtension';
import { PageLineSpacerExtension } from '../components/docs/PageLineSpacerExtension';
import { computeDocStats, WORDS_PER_MINUTE, type DocStats } from '../lib/docs/docStats';
import {
  addDocTabToDoc,
  deleteDocTabFromDoc,
  duplicateDocTabInDoc,
  ensureDocTabsMigrated,
  getDocTabContent,
  getDocTabsArray,
  readDocTabs,
  renameDocTabInDoc,
  setDocTabContent,
} from '../lib/docs/docTabs';
import { applyDomPagination, clearDomPagination, createDomPaginationCache, type DomPaginationCache } from '../lib/docs/applyDomPagination';
import { prepareRootForPrint } from '../lib/docs/printHelpers';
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
  getPrintPageCss,
  PAGE_FORMATS,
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
  showWordCountHud?: boolean;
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
  const [watermarkImageUrl, setWatermarkImageUrl] = useState('');
  const [watermarkOpacity, setWatermarkOpacity] = useState(0.18);
  const [differentFirstPage, setDifferentFirstPage] = useState(false);
  const [differentOddEven, setDifferentOddEven] = useState(false);
  const [firstHeaderText, setFirstHeaderText] = useState('');
  const [firstFooterText, setFirstFooterText] = useState('');
  const [evenHeaderText, setEvenHeaderText] = useState('');
  const [evenFooterText, setEvenFooterText] = useState('');
  const [smartQuotesPref, setSmartQuotesPref] = useState(true);
  const [substitutionsPref, setSubstitutionsPref] = useState<SubstitutionPair[]>(DEFAULT_SUBSTITUTIONS);
  const [translateEndpoint, setTranslateEndpoint] = useState('https://libretranslate.com/translate');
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
  const [citationOpen, setCitationOpen] = useState(false);
  const [bookmarkOpen, setBookmarkOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [translateOpen, setTranslateOpen] = useState(false);
  const [mentionPopup, setMentionPopup] = useState<{ query: string; from: number; x: number; y: number } | null>(null);
  const [mentionItems, setMentionItemsState] = useState<Array<{ kind: 'person' | 'file'; label: string; refId: string; email?: string }>>([]);
  const [mentionIndex, setMentionIndex] = useState(0);
  const mentionDismissedRef = useRef<string | null>(null);
  const mentionDocsCacheRef = useRef<ComparableDoc[] | null>(null);
  const [compareDocs, setCompareDocs] = useState<ComparableDoc[]>([]);
  const [compareDocsLoading, setCompareDocsLoading] = useState(false);
  const [docTabs, setDocTabs] = useState<DocTabMeta[]>([]);
  const [activeDocTabId, setActiveDocTabId] = useState<string | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const viewport = useVisualViewport();
  const [mobileEditing, setMobileEditing] = useState(false);
  const [mobileFormatOpen, setMobileFormatOpen] = useState(false);
  const [mobileFormatTab, setMobileFormatTab] = useState<MobileFormatTab>('text');
  const [shareOpen, setShareOpen] = useState(false);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findText, setFindText] = useState('');
  const [findMatchCase, setFindMatchCase] = useState(false);
  const [findRegex, setFindRegex] = useState(false);
  const [findDiacritics, setFindDiacritics] = useState(false);
  const [findWholeWord, setFindWholeWord] = useState(false);
  const [docTick, setDocTick] = useState(0);
  const [showWordHud, setShowWordHud] = useState(() => storedPrefs.showWordCountHud !== false);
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
  const dirtyFromPosRef = useRef<number | null>(null);
  const statsTimerRef = useRef(0);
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

  // Printed/PDF pages share the exact on-screen geometry & margins via a
  // matching @page rule (size & all 4 margins in mm).
  useEffect(() => {
    let styleEl = document.getElementById('wd-doc-page-size') as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'wd-doc-page-size';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = getPrintPageCss({
      pagedMode,
      pageSize,
      orientation,
      marginTopPx: pageMarginTopPx,
      marginRightPx: rulerState.rightIndentPx,
      marginBottomPx: pageMarginBottomPx,
      marginLeftPx: rulerState.leftIndentPx,
      pageColor,
    });
    return () => {
      styleEl?.remove();
    };
  }, [pagedMode, pageSize, orientation, pageFormat.widthPx, pageFormat.heightPx, pageMarginTopPx, pageMarginBottomPx, rulerState.leftIndentPx, rulerState.rightIndentPx, pageColor]);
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
      const pPos = metaMap.get('pageNumberPos');
      if (pPos === 'off' || pPos === 'bottom-right' || pPos === 'bottom-center' || pPos === 'top-right') {
        setPageNumberPos(pPos);
      }
      if (typeof metaMap.get('headerText') === 'string') setHeaderText(metaMap.get('headerText') as string);
      if (typeof metaMap.get('footerText') === 'string') setFooterText(metaMap.get('footerText') as string);
      if (typeof metaMap.get('watermarkText') === 'string') setWatermarkText(metaMap.get('watermarkText') as string);
      if (typeof metaMap.get('watermarkImageUrl') === 'string') setWatermarkImageUrl(metaMap.get('watermarkImageUrl') as string);
      if (typeof metaMap.get('watermarkOpacity') === 'number') setWatermarkOpacity(metaMap.get('watermarkOpacity') as number);
      if (typeof metaMap.has === 'function' && metaMap.has('differentFirstPage')) setDifferentFirstPage(metaMap.get('differentFirstPage') === true);
      if (metaMap.has('differentOddEven')) setDifferentOddEven(metaMap.get('differentOddEven') === true);
      if (typeof metaMap.get('firstHeaderText') === 'string') setFirstHeaderText(metaMap.get('firstHeaderText') as string);
      if (typeof metaMap.get('firstFooterText') === 'string') setFirstFooterText(metaMap.get('firstFooterText') as string);
      if (typeof metaMap.get('evenHeaderText') === 'string') setEvenHeaderText(metaMap.get('evenHeaderText') as string);
      if (typeof metaMap.get('evenFooterText') === 'string') setEvenFooterText(metaMap.get('evenFooterText') as string);
      if (metaMap.has('smartQuotes')) setSmartQuotesPref(metaMap.get('smartQuotes') === true);
      if (typeof metaMap.get('substitutions') === 'string') {
        try {
          const parsedSubs = JSON.parse(metaMap.get('substitutions') as string) as unknown;
          if (Array.isArray(parsedSubs)) {
            setSubstitutionsPref(parsedSubs.filter((x): x is SubstitutionPair => !!x && typeof x === 'object' && typeof (x as SubstitutionPair).from === 'string'));
          }
        } catch { /* keep defaults */ }
      }
      if (typeof metaMap.get('translateEndpoint') === 'string') setTranslateEndpoint(metaMap.get('translateEndpoint') as string);
      if (typeof metaMap.get('paraStyles') === 'string') {
        try {
          const parsedStyles = JSON.parse(metaMap.get('paraStyles') as string) as Record<string, { fontFamily?: string; fontSize?: string; color?: string; bold?: boolean }>;
          const normalized: Record<number, { fontFamily?: string; fontSize?: string; color?: string; bold?: boolean }> = {};
          for (const [k, v] of Object.entries(parsedStyles ?? {})) {
            const lvl = Number(k);
            if (lvl >= 1 && lvl <= 6 && v && typeof v === 'object') normalized[lvl] = v;
          }
          setParaStyles(normalized);
        } catch { /* keep empty */ }
      }
      if (typeof metaMap.get('docLanguage') === 'string') setDocLanguage(metaMap.get('docLanguage') as string);
    };
    readMeta();
    metaMap.observe(readMeta);
    const tabsArr = getDocTabsArray(session.doc);
    const syncTabsFromY = () => {
      const next = readDocTabs(session.doc);
      if (next.length === 0) return;
      setDocTabs(next);
      const savedActive = metaMap.get('activeDocTabId');
      const validSaved = typeof savedActive === 'string' && next.some((t) => t.id === savedActive) ? savedActive : null;
      setActiveDocTabId((prev) => (prev && next.some((t) => t.id === prev) ? prev : validSaved ?? next[0].id));
    };
    syncTabsFromY();
    tabsArr.observeDeep(syncTabsFromY);
    return () => {
      metaMap.unobserve(readMeta);
      tabsArr.unobserveDeep(syncTabsFromY);
    };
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
        showWordCountHud: showWordHud,
      };
      localStorage.setItem(DOCS_PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage errors
    }
  }, [columns, lineSpacing, showNonPrinting, showLineNumbers, spellcheckEnabled, zenMode, showStatusBar, showWordHud]);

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
      differentFirstPage,
      differentOddEven,
      firstHeaderText,
      firstFooterText,
      evenHeaderText,
      evenFooterText,
      watermarkImageUrl,
      watermarkOpacity,
      smartQuotes: smartQuotesPref,
      substitutions: substitutionsPref,
      translateEndpoint,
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
      differentFirstPage,
      differentOddEven,
      firstHeaderText,
      firstFooterText,
      evenHeaderText,
      evenFooterText,
      watermarkImageUrl,
      watermarkOpacity,
      smartQuotesPref,
      substitutionsPref,
      translateEndpoint,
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
      if (patch.watermarkImageUrl !== undefined) {
        setWatermarkImageUrl(patch.watermarkImageUrl);
        metaMap.set('watermarkImageUrl', patch.watermarkImageUrl);
      }
      if (patch.watermarkOpacity !== undefined) {
        setWatermarkOpacity(patch.watermarkOpacity);
        metaMap.set('watermarkOpacity', patch.watermarkOpacity);
      }
      if (patch.differentFirstPage !== undefined) {
        setDifferentFirstPage(patch.differentFirstPage);
        metaMap.set('differentFirstPage', patch.differentFirstPage);
      }
      if (patch.differentOddEven !== undefined) {
        setDifferentOddEven(patch.differentOddEven);
        metaMap.set('differentOddEven', patch.differentOddEven);
      }
      if (patch.firstHeaderText !== undefined) {
        setFirstHeaderText(patch.firstHeaderText);
        metaMap.set('firstHeaderText', patch.firstHeaderText);
      }
      if (patch.firstFooterText !== undefined) {
        setFirstFooterText(patch.firstFooterText);
        metaMap.set('firstFooterText', patch.firstFooterText);
      }
      if (patch.evenHeaderText !== undefined) {
        setEvenHeaderText(patch.evenHeaderText);
        metaMap.set('evenHeaderText', patch.evenHeaderText);
      }
      if (patch.evenFooterText !== undefined) {
        setEvenFooterText(patch.evenFooterText);
        metaMap.set('evenFooterText', patch.evenFooterText);
      }
      if (patch.smartQuotes !== undefined) {
        setSmartQuotesPref(patch.smartQuotes);
        metaMap.set('smartQuotes', patch.smartQuotes);
      }
      if (patch.substitutions !== undefined) {
        setSubstitutionsPref(patch.substitutions);
        metaMap.set('substitutions', JSON.stringify(patch.substitutions));
      }
      if (patch.translateEndpoint !== undefined) {
        setTranslateEndpoint(patch.translateEndpoint);
        metaMap.set('translateEndpoint', patch.translateEndpoint);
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

  function updateTableOverlay(ed: TiptapEditor) {
    try {
      const { from } = ed.state.selection;
      const $pos = ed.state.doc.resolve(Math.min(from, ed.state.doc.content.size - 1));
      let inTable = false;
      for (let d = $pos.depth; d >= 0; d--) {
        const name = $pos.node(d).type.name;
        if (name === 'tableCell' || name === 'tableHeader') { inTable = true; break; }
      }
      const paperEl = paperRef.current;
      if (!inTable || !canEditRef.current || !paperEl) {
        setTableOverlay(null);
        return;
      }
      const domNode = ed.view.domAtPos(Math.min(from, ed.state.doc.content.size - 1)).node as HTMLElement;
      const wrapper = (domNode.closest?.('.tableWrapper') ?? domNode.querySelector?.('.tableWrapper')) as HTMLElement | null;
      if (!wrapper) {
        setTableOverlay(null);
        return;
      }
      const wr = wrapper.getBoundingClientRect();
      const pr = paperEl.getBoundingClientRect();
      setTableOverlay({ left: wr.left - pr.left, top: wr.top - pr.top, width: wr.width, height: wr.height });
    } catch {
      setTableOverlay(null);
    }
  }

  function updateImageBar(ed: TiptapEditor) {
    try {
      const sel = ed.state.selection as unknown as { node?: { type: { name: string }; attrs: Record<string, unknown>; nodeSize: number } };
      let pos: number | null = null;
      let node: { attrs: Record<string, unknown>; nodeSize: number } | null = null;
      if (sel.node && sel.node.type.name === 'image') {
        pos = ed.state.selection.from;
        node = sel.node;
      } else {
        const $from = ed.state.selection.$from;
        const before = $from.nodeBefore;
        const after = $from.nodeAfter;
        if (before && before.type.name === 'image') {
          pos = $from.pos - before.nodeSize;
          node = before;
        } else if (after && after.type.name === 'image') {
          pos = $from.pos;
          node = after;
        }
      }
      if (pos === null || !node || !canEditRef.current) {
        setImageBar(null);
        return;
      }
      const coords = ed.view.coordsAtPos(pos);
      const align = typeof node.attrs.align === 'string' ? node.attrs.align : 'center';
      let widthPct = 100;
      const wAttr = node.attrs.width;
      if (typeof wAttr === 'string' && wAttr.endsWith('%')) {
        const n = Number(wAttr.slice(0, -1));
        if (Number.isFinite(n)) widthPct = n;
      } else if (typeof wAttr === 'number') {
        widthPct = 100;
      }
      const crop = typeof node.attrs.crop === 'string' ? node.attrs.crop : 'none';
      setImageBar({ pos, x: coords.left, y: coords.top, align, widthPct, crop });
    } catch {
      setImageBar(null);
    }
  }

  const equationEditRequestRef = useRef<(pos: number, latex: string) => void>(() => {});
  const headingJumpRef = useRef<(index: number) => void>(() => {});
  const bookmarkJumpRef = useRef<(pos: number) => void>(() => {});
  const smartPrefsRef = useRef<SmartTextPreferences>({ smartQuotes: true, substitutions: DEFAULT_SUBSTITUTIONS });
  const paintFormatRef = useRef<{ marks: { type: string; attrs: Record<string, unknown> }[]; textAlign?: string; sticky: boolean } | null>(null);
  const paintApplyingRef = useRef(false);
  const isPointerDownRef = useRef(false);
  const applyPaintFormatRef = useRef<(ed: TiptapEditor, from: number, to: number) => void>(() => {});
  const [paintActive, setPaintActive] = useState(false);
  const [mixedStyles, setMixedStyles] = useState<SelectionStyleSummary | null>(null);
  const [tableOverlay, setTableOverlay] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [imageBar, setImageBar] = useState<{ pos: number; x: number; y: number; align: string; widthPct: number; crop: string } | null>(null);
  const canEditRef = useRef(canEdit);
  canEditRef.current = canEdit;
  const [fontSizeDraft, setFontSizeDraft] = useState('');
  const [listMenuOpen, setListMenuOpen] = useState<'bullet' | 'ordered' | null>(null);
  const [listMenuPos, setListMenuPos] = useState<{ left: number; top: number } | null>(null);
  const [paraStyles, setParaStyles] = useState<Record<number, { fontFamily?: string; fontSize?: string; color?: string; bold?: boolean }>>({});
  const paraStyleVars = useMemo(() => {
    const vars: Record<string, string> = {};
    for (const [lvl, st] of Object.entries(paraStyles)) {
      if (st.fontSize) vars[`--wd-h${lvl}-size`] = st.fontSize;
      if (st.fontFamily) vars[`--wd-h${lvl}-family`] = st.fontFamily;
      if (st.color) vars[`--wd-h${lvl}-color`] = st.color;
      if (st.bold !== undefined) vars[`--wd-h${lvl}-weight`] = st.bold ? '700' : '400';
    }
    return vars;
  }, [paraStyles]);

  const [equationEdit, setEquationEdit] = useState<{ pos: number | null; latex: string } | null>(null);

  const headerForPage = (idx: number) =>
    differentFirstPage && idx === 0 ? firstHeaderText : differentOddEven && idx % 2 === 1 ? evenHeaderText || headerText : headerText;
  const footerForPage = (idx: number) =>
    differentFirstPage && idx === 0 ? firstFooterText : differentOddEven && idx % 2 === 1 ? evenFooterText || footerText : footerText;
  const safeWatermarkImageUrl = watermarkImageUrl.trim() ? sanitizeUrl(watermarkImageUrl.trim()) : '';

  const editor = useEditor(
    {
      editable: canEdit || role === 'commenter',
      extensions: [
        StarterKit.configure({
          undoRedo: false,
          link: false,
          underline: false,
          bulletList: false,
          orderedList: false,
        }),
        BulletListStyled,
        OrderedListStyled,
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
        DocImage.configure({ allowBase64: true }),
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
        FontSize,
        FootnoteRef,
        FootnoteBody,
        FootnoteSection,
        Equation,
        SmartChip,
        DropdownPill,
        BookmarkAnchor,
        SectionBreak,
        Citation,
        BibliographySection,
        TableOfContents,
        InlineNodesExtension.configure({
          onEditEquation: (pos, latex) => equationEditRequestRef.current(pos, latex),
          onJumpToHeadingIndex: (index) => headingJumpRef.current(index),
          onBookmarkClick: (pos) => bookmarkJumpRef.current(pos),
          getSmartPrefs: () => smartPrefsRef.current,
        }),
      ],
      onUpdate: ({ editor: ed, transaction }) => {
        if (transaction.docChanged) {
          let minPos = Number.POSITIVE_INFINITY;
          transaction.steps.forEach((step, idx) => {
            const mapped = step.getMap();
            mapped.forEach((_oldStart, _oldEnd, newStart) => {
              const after = idx < transaction.mapping.maps.length - 1
                ? transaction.mapping.slice(idx + 1).map(newStart)
                : newStart;
              if (after < minPos) minPos = after;
            });
          });
          if (Number.isFinite(minPos)) {
            dirtyFromPosRef.current = dirtyFromPosRef.current === null
              ? minPos
              : Math.min(dirtyFromPosRef.current, minPos);
          }
        }
        queueMicrotask(() => {
          setDocTick((v) => v + 1);
          schedulePaginationRef.current();
        });
        if (statsTimerRef.current) window.clearTimeout(statsTimerRef.current);
        statsTimerRef.current = window.setTimeout(() => {
          statsTimerRef.current = 0;
          if (ed.isDestroyed) return;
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
          setStats(nextStats);
          setHeadings(list);
        }, 120);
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
        // Mixed-selection summary for toolbar precision.
        setMixedStyles(getSelectionStyleSummary(ed.state));
        updateTableOverlay(ed);
        updateImageBar(ed);
        // @-mention smart-chip popup detection.
        try {
          const $from = ed.state.selection.$from;
          if ($from.parent.isTextblock && ed.state.selection.to === ed.state.selection.from) {
            const before = $from.parent.textBetween(0, $from.parentOffset);
            const match = before.match(/@([\p{L}\p{N}_.-]*)$/u);
            if (match) {
              const fromPos = ed.state.selection.from - match[0].length;
              const key = `${fromPos}:${match[1]}`;
              if (mentionDismissedRef.current !== key) {
                const coords = ed.view.coordsAtPos(ed.state.selection.from);
                setMentionPopup((prev) =>
                  prev && prev.query === match[1] && prev.from === fromPos
                    ? prev
                    : { query: match[1], from: fromPos, x: coords.left, y: coords.bottom },
                );
              }
            } else {
              setMentionPopup(null);
            }
          } else {
            setMentionPopup(null);
          }
        } catch {
          setMentionPopup(null);
        }
        // Paint Format: apply captured formatting to the next selection.
        // Defer single-shot application until pointer release so dragging across words formats the full range.
        const paint = paintFormatRef.current;
        if (paint && !paintApplyingRef.current && to > from && (!isPointerDownRef.current || paint.sticky)) {
          applyPaintFormatRef.current(ed, from, to);
        }
        // Floating suggestion review card follows the caret (and refreshes when
        // coalesced typing/backspacing grows the same suggestion id).
        const caretSuggestion = suggestionAtCaret(ed.state);
        const caretKey = caretSuggestion ? `${caretSuggestion.id}:${caretSuggestion.text}` : null;
        if (caretKey !== activeSuggestionIdRef.current) {
          activeSuggestionIdRef.current = caretKey;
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

  // Sync docChart edit option with Drive role (editor.setEditable is managed
  // by the unified mode+role+trashed effect so commenters keep Suggesting access).
  useEffect(() => {
    if (editor) {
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

      // Document Tabs auto-migration into root `tabs: Y.Array<Y.Map>`:
      // handles both legacy single-body docs (leaves live fragment untouched)
      // and previous meta.docTabs JSON + docTabContents format.
      const migratedTabs = ensureDocTabsMigrated(session.doc);
      setDocTabs(migratedTabs);
      const savedActive = metaMap.get('activeDocTabId');
      const validSaved =
        typeof savedActive === 'string' && migratedTabs.some((t) => t.id === savedActive) ? savedActive : null;
      const initialActive = validSaved ?? migratedTabs[0]?.id ?? null;
      if (initialActive && metaMap.get('activeDocTabId') !== initialActive) {
        metaMap.set('activeDocTabId', initialActive);
      }
      setActiveDocTabId((prev) => (prev && migratedTabs.some((t) => t.id === prev) ? prev : initialActive));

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

  // Inline-node callbacks (assigned each render; extension reads via refs).
  equationEditRequestRef.current = (pos, latex) => {
    setEquationEdit({ pos, latex });
  };
  headingJumpRef.current = (index) => {
    if (!editor) return;
    const positions: number[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'heading') positions.push(pos);
      return true;
    });
    const target = positions[index];
    if (target !== undefined) {
      editor.chain().focus().setTextSelection(target).scrollIntoView().run();
    }
  };
  bookmarkJumpRef.current = (pos) => {
    if (!editor) return;
    editor.chain().focus().setTextSelection(Math.min(pos + 1, editor.state.doc.content.size - 1)).scrollIntoView().run();
  };

  // ---- Document Tabs (root Yjs `tabs: Y.Array<Y.Map>`) ----
  function refreshOutlineAndStatsNow() {
    if (!editor) return;
    const text = editor.getText();
    const list: OutlineHeading[] = [];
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
  }

  function switchDocTab(nextId: string) {
    if (!editor || nextId === activeDocTabId) return;
    if (!docTabs.some((t) => t.id === nextId)) return;
    const html = getDocTabContent(session.doc, nextId);
    session.doc.transact(() => {
      if (activeDocTabId) setDocTabContent(session.doc, activeDocTabId, editor.getHTML());
      session.doc.getMap('meta').set('activeDocTabId', nextId);
    });
    replaceEditorContent(html);
    setActiveDocTabId(nextId);
    bumpSuggestions();
    refreshOutlineAndStatsNow();
    editor.commands.focus('start');
    lastPaginationSigRef.current = '';
    schedulePaginationRef.current();
  }

  function addDocTab(parentId: string | null) {
    const activeHtml = editor ? editor.getHTML() : undefined;
    const { tab, tabs } = addDocTabToDoc(session.doc, {
      parentId,
      activeTabId: activeDocTabId,
      activeTabHtml: activeHtml,
    });
    session.doc.getMap('meta').set('activeDocTabId', tab.id);
    setDocTabs(tabs);
    if (editor) {
      replaceEditorContent('<p></p>');
      setActiveDocTabId(tab.id);
      bumpSuggestions();
      refreshOutlineAndStatsNow();
      editor.commands.focus('start');
      lastPaginationSigRef.current = '';
      schedulePaginationRef.current();
    } else {
      setActiveDocTabId(tab.id);
    }
  }

  function renameDocTab(id: string, title: string) {
    setDocTabs(renameDocTabInDoc(session.doc, id, title));
  }

  function duplicateDocTab(id: string) {
    const { tabs } = duplicateDocTabInDoc(session.doc, id, {
      activeTabId: activeDocTabId,
      activeTabHtml: editor ? editor.getHTML() : undefined,
    });
    setDocTabs(tabs);
  }

  function deleteDocTab(id: string) {
    const res = deleteDocTabFromDoc(session.doc, id, activeDocTabId);
    if (!res.deleted || !res.nextActiveId) return;
    const wasActive = id === activeDocTabId;
    if (wasActive) session.doc.getMap('meta').set('activeDocTabId', res.nextActiveId);
    setDocTabs(res.tabs);
    setActiveDocTabId(res.nextActiveId);
    if (wasActive && editor) {
      replaceEditorContent(res.nextActiveHtml ?? '<p></p>');
      bumpSuggestions();
      refreshOutlineAndStatsNow();
      editor.commands.focus('start');
      lastPaginationSigRef.current = '';
      schedulePaginationRef.current();
    }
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

  useEffect(() => {
    const fs = mixedStyles?.fontSize;
    setFontSizeDraft(fs ? fs.replace(/px$/, '') : '');
  }, [mixedStyles?.fontSize]);

  useEffect(() => {
    smartPrefsRef.current = { smartQuotes: smartQuotesPref, substitutions: substitutionsPref };
  }, [smartQuotesPref, substitutionsPref]);

  useEffect(() => {
    if (editor) editor.view.dispatch(editor.state.tr.setMeta(invisiblesPluginKey, true));
  }, [editor, showNonPrinting]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && !e.metaKey && (e.key === 'f' || e.key === 'F')) {
        if (!editor || !canEditRef.current) return;
        e.preventDefault();
        insertFootnoteAtCaret(editor);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editor]);

  // Paint format helper + pointer-release flush + Escape cancel.
  applyPaintFormatRef.current = (ed: TiptapEditor, from: number, to: number) => {
    const paint = paintFormatRef.current;
    if (!paint || paintApplyingRef.current || to <= from) return;
    paintApplyingRef.current = true;
    try {
      const tr = ed.state.tr;
      for (const typeName of ['bold', 'italic', 'underline', 'strike', 'code', 'highlight', 'subscript', 'superscript', 'textStyle']) {
        const mt = ed.schema.marks[typeName];
        if (mt) tr.removeMark(from, to, mt);
      }
      for (const m of paint.marks) {
        if (m.type === 'suggestion') continue;
        const mt = ed.schema.marks[m.type];
        if (mt) tr.addMark(from, to, mt.create(m.attrs));
      }
      if (paint.textAlign) {
        const $from = ed.state.doc.resolve(from);
        if ($from.depth > 0) {
          const blockPos = $from.before($from.depth);
          const blockNode = ed.state.doc.nodeAt(blockPos);
          if (blockNode) tr.setNodeMarkup(blockPos, undefined, { ...blockNode.attrs, textAlign: paint.textAlign });
        }
      }
      ed.view.dispatch(tr);
    } finally {
      paintApplyingRef.current = false;
    }
    if (!paint.sticky) {
      paintFormatRef.current = null;
      queueMicrotask(() => setPaintActive(false));
    }
  };

  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const onDown = () => { isPointerDownRef.current = true; };
    const onUp = () => {
      if (!isPointerDownRef.current) return;
      isPointerDownRef.current = false;
      const paint = paintFormatRef.current;
      if (paint && !paintApplyingRef.current) {
        const { from, to } = editor.state.selection;
        if (to > from) applyPaintFormatRef.current(editor, from, to);
      }
    };
    dom.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    return () => {
      dom.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
    };
  }, [editor]);

  // Esc exits sticky paint-format mode.
  useEffect(() => {
    if (!paintActive) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        paintFormatRef.current = null;
        setPaintActive(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paintActive]);

  // Close split list-style dropdowns on Escape or outside click.
  useEffect(() => {
    if (!listMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setListMenuOpen(null);
    };
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-testid="bullet-style-menu"], [data-testid="ordered-style-menu"], [aria-label="Bullet style"], [aria-label="Numbering style"]')) {
        setListMenuOpen(null);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, [listMenuOpen]);

  // Keep editor.editable in sync with mode + role + trash state + mobile View-Lock.
  useEffect(() => {
    if (!editor) return;
    const baseEditable =
      docMode !== 'viewing' &&
      !meta.trashed &&
      (canEdit || (docMode === 'suggesting' && role === 'commenter'));
    const mobileUnlocked = !viewport.isMobile || mobileEditing;
    editor.setEditable(baseEditable && mobileUnlocked);
  }, [editor, docMode, canEdit, role, meta.trashed, viewport.isMobile, mobileEditing]);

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

  // ---- Inline inserts (footnotes, equations, citations, chips...) ----
  const collectBookmarks = useCallback((): BookmarkEntry[] => {
    if (!editor) return [];
    const out: BookmarkEntry[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'bookmarkAnchor') out.push({ name: String(node.attrs.name ?? 'Bookmark'), pos });
      return true;
    });
    return out;
  }, [editor]);

  const ensureBibliography = useCallback(() => {
    if (!editor) return;
    let exists = false;
    editor.state.doc.descendants((node) => {
      if (node.type.name === 'bibliographySection') exists = true;
      return !exists;
    });
    if (!exists) {
      editor.chain().focus('end').insertContent({ type: 'bibliographySection', attrs: { itemsJson: '[]' } }).run();
    }
  }, [editor]);

  const handleInsertCitation = useCallback((item: CslItem, rendered: string) => {
    if (!editor) return;
    editor.chain().focus().insertContent({ type: 'citation', attrs: { cslJson: JSON.stringify(item), rendered } }).run();
    ensureBibliography();
    setCitationOpen(false);
  }, [editor, ensureBibliography]);

  const handleTranslateDocument = useCallback(async (targetLang: string): Promise<{ id: string; title: string } | null> => {
    if (!editor) return null;
    const segments: { level: number; text: string }[] = [];
    editor.state.doc.forEach((child) => {
      const text = child.textContent.trim();
      if (!text) return;
      const level = child.type.name === 'heading' ? Number(child.attrs.level) || 1 : 0;
      segments.push({ level, text });
    });
    if (segments.length === 0) throw new Error('Document has no text to translate.');
    const translated: string[] = [];
    for (const seg of segments) {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 20000);
      try {
        const res = await fetch(translateEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ q: seg.text, source: 'auto', target: targetLang }),
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`Translation endpoint returned ${res.status}.`);
        const data = (await res.json()) as { translatedText?: string };
        if (!data.translatedText) throw new Error('Translation endpoint returned no text.');
        translated.push(seg.level > 0 ? `<h${Math.min(6, seg.level)}>${escapeHtml(data.translatedText)}</h${Math.min(6, seg.level)}>` : `<p>${escapeHtml(data.translatedText)}</p>`);
      } finally {
        window.clearTimeout(timer);
      }
    }
    const title = `${meta.title} (${targetLang})`;
    const createRes = await apiFetch('/api/docs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'doc', title, html: translated.join('\n'), ownerEmail: user.email }),
    });
    if (!createRes.ok) return null;
    const created = (await createRes.json()) as { doc?: { id: string; title: string } };
    return created.doc ?? null;
  }, [editor, translateEndpoint, meta.title, user.email]);

  // @-mention suggestions: people directory + workspace docs.
  useEffect(() => {
    if (!mentionPopup) return;
    const query = mentionPopup.query;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        const items: Array<{ kind: 'person' | 'file'; label: string; refId: string; email?: string }> = [];
        try {
          const res = await apiFetch(`/api/users/search?q=${encodeURIComponent(query)}&limit=8`);
          if (res.ok) {
            const data = (await res.json()) as { users?: Array<{ id: string; name: string; email: string }> };
            for (const u of data.users ?? []) items.push({ kind: 'person', label: u.name, refId: u.id, email: u.email });
          }
        } catch { /* people lookup optional */ }
        try {
          if (!mentionDocsCacheRef.current) {
            const qs = user.email ? `?userEmail=${encodeURIComponent(user.email)}` : '';
            const res = await apiFetch(`/api/docs${qs}`);
            if (res.ok) {
              const data = (await res.json()) as { docs?: Array<DocMeta> };
              mentionDocsCacheRef.current = (data.docs ?? []).filter((d) => !d.trashed).map((d) => ({ id: d.id, title: d.title }));
            }
          }
          const qLower = query.toLowerCase();
          for (const d of mentionDocsCacheRef.current ?? []) {
            if (items.length >= 10) break;
            if (!qLower || d.title.toLowerCase().includes(qLower)) items.push({ kind: 'file', label: d.title, refId: d.id });
          }
        } catch { /* docs lookup optional */ }
        if (!cancelled) {
          setMentionItemsState(items);
          setMentionIndex(0);
        }
      })();
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mentionPopup?.query, mentionPopup?.from, user.email]);

  const selectMentionItem = useCallback((item: { kind: 'person' | 'file'; label: string; refId: string; email?: string }) => {
    if (!editor || !mentionPopup) return;
    const chipNode = editor.schema.nodes.smartChip.create({ kind: item.kind, label: item.label, refId: item.refId, email: item.email ?? '' });
    const tr = editor.state.tr
      .replaceWith(mentionPopup.from, editor.state.selection.to, chipNode)
      .setMeta('workdeskSuggestionInternal', true);
    tr.setSelection(PmTextSelection.create(tr.doc, mentionPopup.from + chipNode.nodeSize));
    editor.view.dispatch(tr);
    editor.commands.focus();
    setMentionPopup(null);
  }, [editor, mentionPopup]);

  useEffect(() => {
    if (!mentionPopup) return;
    const onKey = (e: KeyboardEvent) => {
      if (mentionItems.length === 0) {
        if (e.key === 'Escape') {
          mentionDismissedRef.current = `${mentionPopup.from}:${mentionPopup.query}`;
          setMentionPopup(null);
        }
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionIndex((i) => (i + 1) % mentionItems.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionIndex((i) => (i - 1 + mentionItems.length) % mentionItems.length);
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const item = mentionItems[mentionIndex] ?? mentionItems[0];
        if (item) selectMentionItem(item);
      } else if (e.key === 'Escape') {
        mentionDismissedRef.current = `${mentionPopup.from}:${mentionPopup.query}`;
        setMentionPopup(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [mentionPopup, mentionItems, mentionIndex, selectMentionItem]);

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
      const createRes = await apiFetch(`/api/docs${qs}`, {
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

    const dirtyFromPos = dirtyFromPosRef.current;
    dirtyFromPosRef.current = null;
    const result = applyDomPagination(paper, editor, {
      pageHeightPx,
      pageWidthPx,
      pageSize,
      marginTopPx: pageMarginTopPx,
      marginBottomPx: pageMarginBottomPx,
      gapPx: PAGE_GAP_PX,
      cache: paginationCacheRef.current,
      dirtyFromPos,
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
      if (statsTimerRef.current) {
        window.clearTimeout(statsTimerRef.current);
        statsTimerRef.current = 0;
      }
    };
  }, [editor, pagedMode, pageSize, orientation, marginPreset, pageMarginTopPx, pageMarginBottomPx, pageColor, pagelessBackground, lineSpacing, columns, rulerState.leftIndentPx, rulerState.rightIndentPx, schedulePagination]);

  // Non-destructive synchronous print clone: promotes leading all-<th> rows to real <thead>
  // and strips screen-only spacers so @media print & PDF match without mutating ProseMirror.
  useEffect(() => {
    if (!editor) return;
    let cloneEl: HTMLDivElement | null = null;
    const onBeforePrint = () => {
      const pm = paperRef.current?.querySelector('.ProseMirror') as HTMLElement | null;
      if (!pm) return;
      cloneEl?.remove();
      cloneEl = document.createElement('div');
      const colClass = columns === 2 ? ' workdesk-doc-cols-2' : columns === 3 ? ' workdesk-doc-cols-3' : '';
      cloneEl.className = `workdesk-print-clone${colClass}`;
      cloneEl.style.lineHeight = lineSpacing;
      cloneEl.style.backgroundColor = pagedMode ? pageColor : pagelessBackground;
      const clonedPm = pm.cloneNode(true) as HTMLElement;
      clonedPm.removeAttribute('contenteditable');
      clonedPm.querySelectorAll('.ProseMirror-yjs-cursor, .collaboration-carets__caret').forEach((n) => n.remove());
      prepareRootForPrint(clonedPm);
      cloneEl.appendChild(clonedPm);
      document.body.appendChild(cloneEl);
      document.body.classList.add('wd-printing-clone');
    };
    const onAfterPrint = () => {
      document.body.classList.remove('wd-printing-clone');
      cloneEl?.remove();
      cloneEl = null;
    };
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
      onAfterPrint();
    };
  }, [editor, pagedMode, pageColor, pagelessBackground, lineSpacing, columns]);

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

  const findResult = useMemo(() => {
    if (!editor || !findText) return { matches: [] as FindMatch[], error: undefined as string | undefined };
    void docTick;
    const segments: { text: string; from: number }[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.isText && node.text) segments.push({ text: node.text, from: pos });
      return true;
    });
    return findMatches(segments, {
      query: findText,
      matchCase: findMatchCase,
      useRegex: findRegex,
      matchDiacritics: findDiacritics,
      wholeWord: findWholeWord,
    });
  }, [editor, findText, findMatchCase, findRegex, findDiacritics, findWholeWord, docTick]);

  const findCurrentIdx = useMemo(() => {
    if (!editor || findResult.matches.length === 0) return -1;
    const selFrom = editor.state.selection.from;
    const idx = findResult.matches.findIndex((m) => m.to > selFrom);
    return idx >= 0 ? idx : findResult.matches.length - 1;
  }, [editor, findResult.matches, docTick, findOpen]);

  const gotoFindMatch = (match: FindMatch) => {
    if (!editor) return;
    editor.chain().focus().setTextSelection({ from: match.from, to: match.to }).scrollIntoView().run();
  };

  const handleFindNext = () => {
    const matches = findResult.matches;
    if (!editor || matches.length === 0) return;
    const selFrom = editor.state.selection.from;
    const next = matches.find((m) => m.from > selFrom) ?? matches[0];
    gotoFindMatch(next);
  };

  const handleFindPrev = () => {
    const matches = findResult.matches;
    if (!editor || matches.length === 0) return;
    const selFrom = editor.state.selection.from;
    const prev = [...matches].reverse().find((m) => m.to <= selFrom) ?? matches[matches.length - 1];
    gotoFindMatch(prev);
  };

  const handleReplaceCurrent = () => {
    if (!editor || findResult.matches.length === 0 || !canEdit) return;
    const target = findResult.matches[findCurrentIdx >= 0 ? findCurrentIdx : 0];
    if (!target) return;
    const tr = editor.state.tr.insertText(replaceText, target.from, target.to);
    editor.view.dispatch(tr.scrollIntoView());
  };

  const handleReplaceAll = () => {
    if (!editor || findResult.matches.length === 0 || !canEdit) return;
    const tr = editor.state.tr;
    const desc = [...findResult.matches].sort((a, b) => b.from - a.from);
    for (const m of desc) tr.insertText(replaceText, m.from, m.to);
    editor.view.dispatch(tr);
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
        onOpenWordCount: () => setShowWordHud((v) => !v),
        onOpenComments: handleOpenComments,
        onOpenReviewSuggestions: () => setReviewSuggestionsOpen(true),
        onOpenCompareDocs: () => setCompareOpen(true),
        onInsertFootnote: () => { if (editor) insertFootnoteAtCaret(editor); },
        onInsertEquation: () => setEquationEdit({ pos: null, latex: 'x^2 + y^2 = z^2' }),
        onInsertCitation: () => setCitationOpen(true),
        onInsertBookmark: () => setBookmarkOpen(true),
        onInsertDropdown: () => setDropdownOpen(true),
        onInsertSmartChip: () => { editor?.chain().focus().insertContent('@').run(); },
        onInsertToc: (style) => {
          if (!editor) return;
          const items: { level: number; text: string }[] = [];
          editor.state.doc.descendants((node) => {
            if (node.type.name === 'heading') items.push({ level: Number(node.attrs.level) || 1, text: node.textContent.trim() || 'Untitled heading' });
            return true;
          });
          editor.chain().focus().insertContent({ type: 'tableOfContents', attrs: { style, itemsJson: JSON.stringify(items) } }).run();
        },
        onInsertBibliography: () => ensureBibliography(),
        onInsertSectionBreakNext: () => { editor?.chain().focus().setPageBreak().run(); },
        onInsertSectionBreakContinuous: (columns) => {
          editor?.chain().focus().insertContent({ type: 'sectionBreak', attrs: { kind: 'continuous', columns } }).run();
          handleUpdateSettings({ columns: columns as 1 | 2 | 3 });
        },
        onOpenTranslate: () => setTranslateOpen(true),
        exportComments: threads.map((thread, i) => ({
          id: i,
          author: thread.comments[0]?.authorName ?? 'Unknown',
          date: thread.comments[0]?.ts ? new Date(thread.comments[0].ts).toISOString() : undefined,
          text: thread.comments.map((c) => `${c.authorName}: ${c.body}`).join('\n'),
          anchorText: thread.anchorText || undefined,
        })),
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

  const capturePaintFormat = (sticky = false) => {
    if (!editor) return;
    const marks = (editor.state.storedMarks ?? editor.state.selection.$from.marks()).map((m) => ({
      type: m.type.name,
      attrs: { ...(m.attrs as Record<string, unknown>) },
    }));
    const $from = editor.state.selection.$from;
    let textAlign: string | undefined;
    if ($from.depth > 0) {
      const align = $from.parent.attrs?.textAlign;
      if (typeof align === 'string') textAlign = align;
    }
    paintFormatRef.current = { marks, textAlign, sticky };
    setPaintActive(true);
    showSnackbar({ message: sticky ? 'Paint format locked until Esc.' : 'Paint format: select text to apply (double-click locks until Esc).', tone: 'info' });
  };

  const currentHeadingLevel = editor
    ? ([1, 2, 3, 4, 5, 6] as const).find((lvl) => editor.isActive('heading', { level: lvl })) ?? null
    : null;

  const updateHeadingStyleToMatch = () => {
    if (!editor || !currentHeadingLevel) return;
    const summary = mixedStyles ?? getSelectionStyleSummary(editor.state);
    const next = { ...paraStyles };
    const prev = next[currentHeadingLevel] ?? {};
    next[currentHeadingLevel] = {
      ...prev,
      ...(summary.fontFamily ? { fontFamily: summary.fontFamily } : {}),
      ...(summary.fontSize ? { fontSize: summary.fontSize } : {}),
      ...(summary.colors[0] ? { color: summary.colors[0] } : {}),
      ...(summary.bold !== 'mixed' ? { bold: summary.bold } : {}),
    };
    setParaStyles(next);
    session.doc.getMap('meta').set('paraStyles', JSON.stringify(next));
    showSnackbar({ message: `Heading ${currentHeadingLevel} style updated to match selection.`, tone: 'success' });
  };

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
      <button
        type="button"
        data-testid="docs-paint-format"
        title="Paint format (double-click to lock until Esc)"
        aria-label="Paint format"
        disabled={!canEdit}
        onClick={() => capturePaintFormat(false)}
        onDoubleClick={() => capturePaintFormat(true)}
        className={`p-1.5 rounded-full transition-colors shrink-0 disabled:opacity-35 ${paintActive ? 'bg-[#D3E3FD] text-[#0B57D0]' : 'text-[#444746] hover:bg-[#DCE4F0] hover:text-[#1F1F1F]'}`}
      >
        <Paintbrush className="w-4 h-4" />
      </button>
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
                : editor.isActive('heading', { level: 4 })
                  ? 'h4'
                  : editor.isActive('heading', { level: 5 })
                    ? 'h5'
                    : editor.isActive('heading', { level: 6 })
                      ? 'h6'
                      : 'p'
        }
        onChange={(val) => {
          if (val === 'p') editor.chain().focus().setParagraph().run();
          else if (val.startsWith('h')) editor.chain().focus().toggleHeading({ level: Number(val.slice(1)) as 1 | 2 | 3 | 4 | 5 | 6 }).run();
        }}
        options={[
          { value: 'p', label: t('docsNormalText') },
          { value: 'h1', label: t('docsHeading1'), stylePreview: { fontWeight: 700, fontSize: '14px' } },
          { value: 'h2', label: t('docsHeading2'), stylePreview: { fontWeight: 600, fontSize: '13px' } },
          { value: 'h3', label: t('docsHeading3'), stylePreview: { fontWeight: 600, fontSize: '12px' } },
          { value: 'h4', label: 'Heading 4', stylePreview: { fontWeight: 600, fontSize: '11px' } },
          { value: 'h5', label: 'Heading 5', stylePreview: { fontWeight: 600, fontSize: '10px' } },
          { value: 'h6', label: 'Heading 6', stylePreview: { fontWeight: 600, fontSize: '10px' } },
        ]}
      />

      {currentHeadingLevel !== null && (
        <button
          type="button"
          onClick={updateHeadingStyleToMatch}
          disabled={!canEdit}
          data-testid="docs-update-heading-style"
          title={`Update Heading ${currentHeadingLevel} to match current selection formatting`}
          className="hidden md:inline-flex shrink-0 items-center text-[11.5px] font-medium text-[#0B57D0] hover:bg-[#D3E3FD]/60 rounded-full px-2 py-1 disabled:opacity-35 cursor-pointer"
        >
          Update 'Heading {currentHeadingLevel}' to match
        </button>
      )}

      <div className="hidden sm:block shrink-0">
        <ExpressiveSelect
          testId="docs-font-select"
          disabled={!canEdit}
          label="Font family"
          ariaLabel="Font family"
          accent="#0B57D0"
          accentTint="#D3E3FD"
          triggerClassName="bg-transparent hover:bg-[#DCE4F0] text-[#444746]"
          value={mixedStyles ? (mixedStyles.fontFamily ?? '') : fontFamily}
          onChange={(val) => {
            setFontFamily(val);
            editor.chain().focus().setFontFamily(val).run();
          }}
          options={[
            ...(mixedStyles && mixedStyles.fontFamily === null && mixedStyles.fontFamilies.length >= 1 ? [{ value: '', label: 'Mixed fonts' }] : []),
            { value: 'DM Sans', label: 'DM Sans', stylePreview: { fontFamily: 'DM Sans' } },
            { value: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans', stylePreview: { fontFamily: 'Plus Jakarta Sans' } },
            { value: 'Lora', label: 'Lora (Serif)', stylePreview: { fontFamily: 'Lora' } },
            { value: 'JetBrains Mono', label: 'JetBrains Mono', stylePreview: { fontFamily: 'JetBrains Mono' } },
          ]}
        />
      </div>

      <input
        type="number"
        min={6}
        max={96}
        data-testid="docs-font-size-input"
        aria-label="Font size"
        title="Font size"
        disabled={!canEdit}
        value={fontSizeDraft}
        placeholder={mixedStyles && mixedStyles.fontSize === null && mixedStyles.fontSizes.length >= 1 ? '—' : ''}
        onChange={(e) => setFontSizeDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            const n = Number(fontSizeDraft);
            if (Number.isFinite(n) && n >= 6 && n <= 96) editor.chain().focus().setFontSize(`${n}px`).run();
          }
        }}
        onBlur={() => {
          const n = Number(fontSizeDraft);
          if (Number.isFinite(n) && n >= 6 && n <= 96) editor.chain().focus().setFontSize(`${n}px`).run();
        }}
        className="w-14 shrink-0 h-8 px-2 rounded-lg border border-[#DADCE0] bg-white text-[12.5px] text-center tabular-nums outline-none focus:border-[#0B57D0] disabled:opacity-35"
      />
      <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" />
      {toolbarBtn(mixedStyles ? mixedStyles.bold === true : editor.isActive('bold'), 'Bold', () => editor.chain().focus().toggleBold().run(), <Bold className="w-4 h-4" />)}
      {toolbarBtn(mixedStyles ? mixedStyles.italic === true : editor.isActive('italic'), 'Italic', () => editor.chain().focus().toggleItalic().run(), <Italic className="w-4 h-4" />)}
      {toolbarBtn(mixedStyles ? mixedStyles.underline === true : editor.isActive('underline'), 'Underline', () => editor.chain().focus().toggleUnderline().run(), <UnderlineIcon className="w-4 h-4" />)}
      {toolbarBtn(mixedStyles ? mixedStyles.strike === true : editor.isActive('strike'), 'Strikethrough', () => editor.chain().focus().toggleStrike().run(), <Strikethrough className="w-4 h-4" />)}
      {toolbarBtn(mixedStyles ? mixedStyles.code === true : editor.isActive('code'), 'Inline code', () => editor.chain().focus().toggleCode().run(), <Code className="w-4 h-4" />)}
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
      <div className="relative flex items-center shrink-0">
        {toolbarBtn(editor.isActive('bulletList'), 'Bullet list', () => editor.chain().focus().toggleBulletList().run(), <List className="w-4 h-4" />)}
        <button
          type="button"
          aria-label="Bullet style"
          title="Bullet style"
          disabled={!canEdit}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            setListMenuPos({ left: Math.max(8, Math.min(rect.left - 16, window.innerWidth - 188)), top: rect.bottom + 4 });
            setListMenuOpen((v) => (v === 'bullet' ? null : 'bullet'));
          }}
          className="p-0.5 -ml-1 rounded-full text-[#444746] hover:bg-[#DCE4F0] disabled:opacity-35 cursor-pointer"
        >
          <ChevronDown className="w-3 h-3" />
        </button>
        {listMenuOpen === 'bullet' && listMenuPos && (
          <div
            style={{ left: listMenuPos.left, top: listMenuPos.top }}
            className="fixed z-50 bg-white border border-[#DADCE0] rounded-xl shadow-[0_4px_16px_rgba(60,64,67,0.18)] p-1 w-44"
            data-testid="bullet-style-menu"
          >
            {(['•', '◦', '▪'] as BulletChar[]).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => {
                  if (!editor.isActive('bulletList')) editor.chain().focus().toggleBulletList().run();
                  editor.chain().focus().setBulletChar(ch).run();
                  setListMenuOpen(null);
                }}
                className="flex w-full items-center gap-2 px-2.5 py-1.5 rounded-lg text-sm text-[#202124] hover:bg-[#F1F3F4] cursor-pointer"
              >
                <span className="w-5 text-center">{ch}</span>
                <span>{ch === '•' ? 'Round bullet' : ch === '◦' ? 'Hollow bullet' : 'Square bullet'}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="relative flex items-center shrink-0">
        {toolbarBtn(editor.isActive('orderedList'), 'Numbered list', () => editor.chain().focus().toggleOrderedList().run(), <ListOrdered className="w-4 h-4" />)}
        <button
          type="button"
          aria-label="Numbering style"
          title="Numbering style"
          disabled={!canEdit}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            setListMenuPos({ left: Math.max(8, Math.min(rect.left - 16, window.innerWidth - 220)), top: rect.bottom + 4 });
            setListMenuOpen((v) => (v === 'ordered' ? null : 'ordered'));
          }}
          className="p-0.5 -ml-1 rounded-full text-[#444746] hover:bg-[#DCE4F0] disabled:opacity-35 cursor-pointer"
        >
          <ChevronDown className="w-3 h-3" />
        </button>
        {listMenuOpen === 'ordered' && listMenuPos && (
          <div
            style={{ left: listMenuPos.left, top: listMenuPos.top }}
            className="fixed z-50 bg-white border border-[#DADCE0] rounded-xl shadow-[0_4px_16px_rgba(60,64,67,0.18)] p-1 w-52"
            data-testid="ordered-style-menu"
          >
            {([
              ['1', '1. 2. 3.'],
              ['a', 'a. b. c.'],
              ['i', 'i. ii. iii.'],
              ['A', 'A. B. C.'],
              ['I', 'I. II. III.'],
            ] as [OrderedListType, string][]).map(([type, label]) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  if (!editor.isActive('orderedList')) editor.chain().focus().toggleOrderedList().run();
                  editor.chain().focus().setOrderedListType(type).run();
                  setListMenuOpen(null);
                }}
                className="flex w-full items-center px-2.5 py-1.5 rounded-lg text-sm text-[#202124] hover:bg-[#F1F3F4] cursor-pointer"
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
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
        () => {
          const label = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
          editor
            .chain()
            .focus()
            .insertContent([
              { type: 'smartChip', attrs: { kind: 'date', label, refId: new Date().toISOString().slice(0, 10) } },
              { type: 'text', text: ' ' },
            ])
            .run();
        },
        <CalendarDays className="w-4 h-4" />
      )}
      {toolbarBtn(
        false,
        'Mention collaborator',
        () =>
          editor
            .chain()
            .focus()
            .insertContent([
              { type: 'smartChip', attrs: { kind: 'person', label: user.name, email: user.email } },
              { type: 'text', text: ' ' },
            ])
            .run(),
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
      onRestoreEditorFocus={() => {
        if (viewport.isMobile && !mobileEditing) return;
        editor?.commands.focus();
      }}
      mobileEditing={mobileEditing}
      onMobileEditingChange={(editing) => {
        setMobileEditing(editing);
        if (editing) {
          editor?.setEditable(
            docMode !== 'viewing' &&
              !meta.trashed &&
              (canEdit || (docMode === 'suggesting' && role === 'commenter')),
          );
          window.requestAnimationFrame(() => editor?.commands.focus());
        } else {
          setMobileFormatOpen(false);
          editor?.commands.blur();
        }
      }}
      hideDesktopToolbarOnMobile
      mobileAccessoryBar={
        editor ? (
          <MobileAccessoryBar
            accentColor="#0B57D0"
            onDone={() => {
              setMobileFormatOpen(false);
              setMobileEditing(false);
              editor.commands.blur();
            }}
            onUndo={() => editor.chain().focus().undo().run()}
            onRedo={() => editor.chain().focus().redo().run()}
            canUndo={editor.can().undo()}
            canRedo={editor.can().redo()}
            isBold={editor.isActive('bold')}
            isItalic={editor.isActive('italic')}
            isUnderline={editor.isActive('underline')}
            onBold={() => editor.chain().focus().toggleBold().run()}
            onItalic={() => editor.chain().focus().toggleItalic().run()}
            onUnderline={() => editor.chain().focus().toggleUnderline().run()}
            onColor={() => {
              setMobileFormatTab('text');
              setMobileFormatOpen(true);
            }}
            onAlign={() => {
              const next = editor.isActive({ textAlign: 'center' })
                ? 'right'
                : editor.isActive({ textAlign: 'right' })
                  ? 'left'
                  : 'center';
              editor.chain().focus().setTextAlign(next).run();
            }}
            onList={() => editor.chain().focus().toggleBulletList().run()}
            onInsert={() => {
              setMobileFormatTab('secondary');
              setMobileFormatOpen(true);
            }}
            onOpenFormatSheet={() => setMobileFormatOpen((v) => !v)}
            formatSheetOpen={mobileFormatOpen}
          />
        ) : undefined
      }
      mobileFormatSheet={
        editor ? (
          <MobileFormatSheet
            open={mobileFormatOpen}
            onClose={() => setMobileFormatOpen(false)}
            accentColor="#0B57D0"
            textTabLabel="Text"
            secondaryTabLabel="Paragraph"
            activeTab={mobileFormatTab}
            onTabChange={setMobileFormatTab}
            textContent={
              <div className="space-y-4">
                <div className="grid grid-cols-5 gap-2">
                  {[
                    { id: 'bold', label: 'Bold', active: editor.isActive('bold'), icon: <Bold className="w-5 h-5" />, run: () => editor.chain().focus().toggleBold().run() },
                    { id: 'italic', label: 'Italic', active: editor.isActive('italic'), icon: <Italic className="w-5 h-5" />, run: () => editor.chain().focus().toggleItalic().run() },
                    { id: 'underline', label: 'Underline', active: editor.isActive('underline'), icon: <UnderlineIcon className="w-5 h-5" />, run: () => editor.chain().focus().toggleUnderline().run() },
                    { id: 'strike', label: 'Strike', active: editor.isActive('strike'), icon: <Strikethrough className="w-5 h-5" />, run: () => editor.chain().focus().toggleStrike().run() },
                    { id: 'code', label: 'Code', active: editor.isActive('code'), icon: <Code className="w-5 h-5" />, run: () => editor.chain().focus().toggleCode().run() },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-label={item.label}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={item.run}
                      className={`h-11 rounded-xl flex items-center justify-center border transition-colors cursor-pointer ${
                        item.active
                          ? 'bg-[#D3E3FD] border-[#0B57D0]/30 text-[#0B57D0]'
                          : 'bg-slate-50 border-slate-200 text-[#1F1F1F]'
                      }`}
                    >
                      {item.icon}
                    </button>
                  ))}
                </div>
                <div>
                  <p className="text-xs font-medium text-[#5F6368] mb-2">Text color</p>
                  <div className="flex flex-wrap gap-2">
                    {['#1F1F1F', '#5F6368', '#0B57D0', '#137333', '#C5221F', '#C2591A', '#673AB7'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Color ${c}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => editor.chain().focus().setColor(c).run()}
                        style={{ backgroundColor: c }}
                        className="w-9 h-9 rounded-full border-2 border-white shadow-sm ring-1 ring-slate-200 cursor-pointer"
                      />
                    ))}
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => editor.chain().focus().unsetAllMarks().run()}
                      className="h-9 px-3 rounded-full border border-slate-200 text-xs font-medium text-[#444746] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RemoveFormatting className="w-3.5 h-3.5" />
                      Clear
                    </button>
                  </div>
                </div>
              </div>
            }
            secondaryContent={
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-medium text-[#5F6368] mb-2">Style</p>
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      { label: 'Normal', active: editor.isActive('paragraph'), run: () => editor.chain().focus().setParagraph().run() },
                      { label: 'H1', active: editor.isActive('heading', { level: 1 }), run: () => editor.chain().focus().toggleHeading({ level: 1 }).run() },
                      { label: 'H2', active: editor.isActive('heading', { level: 2 }), run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
                      { label: 'H3', active: editor.isActive('heading', { level: 3 }), run: () => editor.chain().focus().toggleHeading({ level: 3 }).run() },
                    ].map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={s.run}
                        className={`h-10 rounded-xl border text-sm font-medium cursor-pointer ${
                          s.active
                            ? 'bg-[#D3E3FD] border-[#0B57D0]/30 text-[#0B57D0]'
                            : 'bg-slate-50 border-slate-200 text-[#1F1F1F]'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-xs font-medium text-[#5F6368] mb-2">Alignment &amp; lists</p>
                  <div className="grid grid-cols-6 gap-2">
                    <button type="button" aria-label="Align left" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().setTextAlign('left').run()} className="h-10 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center cursor-pointer"><AlignLeft className="w-4 h-4" /></button>
                    <button type="button" aria-label="Align center" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().setTextAlign('center').run()} className="h-10 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center cursor-pointer"><AlignCenter className="w-4 h-4" /></button>
                    <button type="button" aria-label="Align right" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().setTextAlign('right').run()} className="h-10 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center cursor-pointer"><AlignRight className="w-4 h-4" /></button>
                    <button type="button" aria-label="Bullet list" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleBulletList().run()} className="h-10 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center cursor-pointer"><List className="w-4 h-4" /></button>
                    <button type="button" aria-label="Numbered list" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleOrderedList().run()} className="h-10 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center cursor-pointer"><ListOrdered className="w-4 h-4" /></button>
                    <button type="button" aria-label="Checklist" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleTaskList().run()} className="h-10 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center cursor-pointer"><CheckSquare className="w-4 h-4" /></button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={handleInsertLink} className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"><Link2 className="w-4 h-4" /> Link</button>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"><Table2 className="w-4 h-4" /> Table</button>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleBlockquote().run()} className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"><Quote className="w-4 h-4" /> Quote</button>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={handleOpenComments} className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"><MessageSquarePlus className="w-4 h-4" /> Comment</button>
                </div>
              </div>
            }
          />
        ) : undefined
      }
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
                {canEdit && (role as string) !== 'commenter' && (
                  <button type="button" onClick={() => applyDocMode('editing')} className="font-semibold underline cursor-pointer">
                    Done
                  </button>
                )}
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
            <div className="no-print sticky top-0 z-10 bg-white border-b border-[#E1E3E1] px-4 py-2 flex flex-wrap items-center gap-2 shadow-sm" data-testid="docs-find-bar">
              <input
                type="text"
                value={findText}
                onChange={(e) => setFindText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (e.shiftKey) handleFindPrev();
                    else handleFindNext();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setFindOpen(false);
                  }
                }}
                placeholder={t('findReplace')}
                aria-label="Find text"
                data-testid="docs-find-input"
                className="text-xs px-3 py-1.5 border border-[#C4C7C5] rounded-full w-44 outline-none focus:border-[#0B57D0]"
              />
              <span className="text-[11px] text-[#5F6368] tabular-nums min-w-14 text-center" data-testid="docs-find-counter">
                {findResult.error ? findResult.error : `${findResult.matches.length === 0 ? 0 : findCurrentIdx + 1} of ${findResult.matches.length}`}
              </span>
              <button type="button" onClick={handleFindPrev} disabled={findResult.matches.length === 0} aria-label="Previous match" title="Previous match" className="p-1.5 rounded-full text-[#444746] hover:bg-[#EDF2FA] disabled:opacity-35 cursor-pointer">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button type="button" onClick={handleFindNext} disabled={findResult.matches.length === 0} aria-label="Next match" title="Next match" className="p-1.5 rounded-full text-[#444746] hover:bg-[#EDF2FA] disabled:opacity-35 cursor-pointer">
                <ChevronRight className="w-4 h-4" />
              </button>
              <input
                type="text"
                value={replaceText}
                onChange={(e) => setReplaceText(e.target.value)}
                placeholder="→"
                aria-label="Replace with"
                className="text-xs px-3 py-1.5 border border-[#C4C7C5] rounded-full w-36 outline-none focus:border-[#0B57D0]"
              />
              <button
                type="button"
                onClick={handleReplaceCurrent}
                disabled={!canEdit || findResult.matches.length === 0}
                className="px-3 py-1.5 text-xs font-medium border border-[#DADCE0] text-[#0B57D0] rounded-full hover:bg-[#F0F4F9] disabled:opacity-40 cursor-pointer"
              >
                Replace
              </button>
              <button
                type="button"
                onClick={handleReplaceAll}
                disabled={!canEdit || findResult.matches.length === 0}
                className="px-3.5 py-1.5 text-xs font-medium bg-[#0B57D0] text-white rounded-full hover:bg-[#0842A0] disabled:opacity-40 cursor-pointer"
              >
                Replace all
              </button>
              <span className="flex items-center gap-1.5 text-[11px] text-[#444746]">
                <label className="flex items-center gap-1 cursor-pointer" title={`Match case`}>
                  <input type="checkbox" checked={findMatchCase} onChange={(e) => setFindMatchCase(e.target.checked)} className="accent-[#0B57D0]" />
                  <CaseSensitive className="w-3.5 h-3.5" /> Aa
                </label>
                <label className="flex items-center gap-1 cursor-pointer" title="Regular expression">
                  <input type="checkbox" checked={findRegex} onChange={(e) => setFindRegex(e.target.checked)} className="accent-[#0B57D0]" />
                  .*
                </label>
                <label className="flex items-center gap-1 cursor-pointer" title="Match diacritics (accents)">
                  <input type="checkbox" checked={findDiacritics} onChange={(e) => setFindDiacritics(e.target.checked)} className="accent-[#0B57D0]" />
                  Áa
                </label>
                <label className="flex items-center gap-1 cursor-pointer" title="Whole words only">
                  <input type="checkbox" checked={findWholeWord} onChange={(e) => setFindWholeWord(e.target.checked)} className="accent-[#0B57D0]" />
                  <WholeWord className="w-3.5 h-3.5" />
                </label>
              </span>
              <button
                type="button"
                onClick={() => setFindOpen(false)}
                aria-label="Close find bar"
                className="p-1.5 rounded-full text-[#5F6368] hover:bg-[#EDF2FA] ml-auto cursor-pointer"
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
                  ...paraStyleVars,
                  width: pagedMode ? `${pageWidthPx}px` : '100%',
                  maxWidth: `${pageWidthPx}px`,
                  minHeight: pagedMode ? `${totalPaperHeightPx}px` : '820px',
                  paddingTop: `${pageMarginTopPx}px`,
                  paddingBottom: `${pageMarginBottomPx}px`,
                  paddingLeft: `${rulerState.leftIndentPx}px`,
                  paddingRight: `${rulerState.rightIndentPx}px`,
                  '--wd-first-line-indent': `${rulerState.firstLineIndentPx}px`,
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
                    {(watermarkText.trim() || safeWatermarkImageUrl !== '#') && (
                      <div className="workdesk-watermark">
                        {safeWatermarkImageUrl !== '#' && watermarkImageUrl.trim() ? (
                          <img src={safeWatermarkImageUrl} alt="" aria-hidden="true" className="workdesk-watermark-img" style={{ opacity: watermarkOpacity }} />
                        ) : (
                          <span>{watermarkText.trim()}</span>
                        )}
                      </div>
                    )}
                    {headerForPage(idx).trim() && (
                      <span className="absolute top-5 left-8 right-8 text-[11px] font-medium text-[#80868B] truncate select-none">
                        {headerForPage(idx).trim()}
                      </span>
                    )}
                    {pageNumberPos === 'top-right' && (
                      <span className="absolute top-5 right-8 text-[11px] font-medium text-[#80868B] tabular-nums select-none">
                        Page {idx + 1} of {pageCount}
                      </span>
                    )}
                    {footerForPage(idx).trim() && (
                      <span className="absolute bottom-5 left-8 max-w-[60%] text-[11px] font-medium text-[#80868B] truncate select-none">
                        {footerForPage(idx).trim()}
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
                        {footerForPage(idx).trim() && (
                          <span className="absolute bottom-[19px] left-[31px] max-w-[60%] text-[11px] font-medium text-[#80868B] truncate select-none">
                            {footerForPage(idx).trim()}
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
                        {headerForPage(idx + 1).trim() && (
                          <span className="absolute top-[19px] left-[31px] max-w-[60%] text-[11px] font-medium text-[#80868B] truncate select-none">
                            {headerForPage(idx + 1).trim()}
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

              <div
                className="relative z-10"
                onDoubleClick={() => {
                  if (viewport.isMobile && canEdit && !mobileEditing) {
                    setMobileEditing(true);
                    window.requestAnimationFrame(() => editor?.commands.focus());
                  }
                }}
              >
                <EditorContent editor={editor} />
              </div>

              {tableOverlay && canEdit && editor && (
                <div
                  className="no-print absolute z-30 pointer-events-none"
                  style={{ left: tableOverlay.left, top: tableOverlay.top, width: tableOverlay.width, height: tableOverlay.height }}
                  data-testid="docs-table-overlay"
                >
                  <button
                    type="button"
                    title="Add column after"
                    aria-label="Add column after"
                    data-testid="docs-table-add-col"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => editor.chain().focus().addColumnAfter().run()}
                    className="pointer-events-auto absolute right-0 top-1/2 translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-[#0B57D0] text-white text-sm font-bold shadow cursor-pointer flex items-center justify-center"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    title="Add row below"
                    aria-label="Add row below"
                    data-testid="docs-table-add-row"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => editor.chain().focus().addRowAfter().run()}
                    className="pointer-events-auto absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 w-6 h-6 rounded-full bg-[#0B57D0] text-white text-sm font-bold shadow cursor-pointer flex items-center justify-center"
                  >
                    +
                  </button>
                </div>
              )}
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

      {showWordHud && (
        <button
          type="button"
          onClick={() => setWordCountOpen(true)}
          data-testid="docs-wordcount-hud"
          title="Word count (Ctrl+Shift+C toggles this HUD)"
          className="no-print fixed bottom-11 left-3 z-40 bg-white/95 backdrop-blur border border-[#DADCE0] shadow-[0_2px_10px_rgba(60,64,67,0.16)] rounded-full px-3.5 py-1.5 text-[11.5px] text-[#3C4043] tabular-nums hover:bg-white cursor-pointer"
        >
          {stats.words} words · {stats.chars} chars · {pagedMode ? `${currentPage}/${pageCount} pages` : 'Pageless'} · {stats.readingTimeLabel}
        </button>
      )}

      {imageBar && editor && (
        <div
          style={{ left: imageBar.x, top: Math.max(64, imageBar.y - 46), transform: 'translateX(-50%)' }}
          onMouseDown={(e) => e.preventDefault()}
          className="no-print fixed z-40 flex items-center gap-1 px-2 py-1.5 bg-white border border-[#E1E3E1] rounded-full shadow-[0_4px_14px_rgba(31,31,31,0.16)]"
          data-testid="docs-image-bar"
        >
          {toolbarBtn(imageBar.align === 'left', 'Wrap left', () => { editor.chain().focus().updateAttributes('image', { align: 'left' }).run(); setImageBar((v) => (v ? { ...v, align: 'left' } : v)); }, <AlignLeft className="w-3.5 h-3.5" />)}
          {toolbarBtn(imageBar.align === 'center', 'Center', () => { editor.chain().focus().updateAttributes('image', { align: 'center' }).run(); setImageBar((v) => (v ? { ...v, align: 'center' } : v)); }, <AlignCenter className="w-3.5 h-3.5" />)}
          {toolbarBtn(imageBar.align === 'right', 'Wrap right', () => { editor.chain().focus().updateAttributes('image', { align: 'right' }).run(); setImageBar((v) => (v ? { ...v, align: 'right' } : v)); }, <AlignRight className="w-3.5 h-3.5" />)}
          <button
            type="button"
            data-testid="docs-image-crop"
            aria-label="Cycle image crop"
            title="Cycle crop aspect ratio (None / 16:9 / 4:3 / 1:1)"
            onClick={() => {
              const order = ['none', '16:9', '4:3', '1:1'];
              const next = order[(order.indexOf(imageBar.crop) + 1) % order.length];
              editor.chain().focus().updateAttributes('image', { crop: next }).run();
              setImageBar((v) => (v ? { ...v, crop: next } : v));
            }}
            className="px-2 py-1 rounded-full text-[11px] font-medium text-[#444746] hover:bg-[#EDF2FA] cursor-pointer tabular-nums"
          >
            {imageBar.crop === 'none' ? 'Crop' : imageBar.crop}
          </button>
          <input
            type="range"
            min={15}
            max={100}
            value={imageBar.widthPct}
            aria-label="Image width percent"
            title="Resize image"
            onChange={(e) => {
              const v = Number(e.target.value);
              editor.chain().focus().updateAttributes('image', { width: `${v}%` }).run();
              setImageBar((prev) => (prev ? { ...prev, widthPct: v } : prev));
            }}
            className="w-20 accent-[#0B57D0]"
          />
          <button
            type="button"
            aria-label="Delete image"
            title="Delete image"
            onClick={() => {
              const node = editor.state.doc.nodeAt(imageBar.pos);
              if (node) editor.view.dispatch(editor.state.tr.delete(imageBar.pos, imageBar.pos + node.nodeSize));
              setImageBar(null);
            }}
            className="p-1.5 rounded-full text-[#B3261E] hover:bg-[#FCE8E6] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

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
            className={`p-1.5 rounded-full ${(mixedStyles ? mixedStyles.bold === true : editor.isActive('bold')) ? 'bg-[#D3E3FD] text-[#0B57D0]' : 'text-[#444746] hover:bg-[#EDF2FA]'}`}
            aria-label="Bold"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={`p-1.5 rounded-full ${(mixedStyles ? mixedStyles.italic === true : editor.isActive('italic')) ? 'bg-[#D3E3FD] text-[#0B57D0]' : 'text-[#444746] hover:bg-[#EDF2FA]'}`}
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

      {mentionPopup && mentionItems.length > 0 && (
        <div
          className="no-print fixed z-50 w-64 bg-white border border-[#DADCE0] rounded-xl shadow-[0_8px_24px_rgba(60,64,67,0.22)] p-1"
          style={{ left: Math.min(Math.max(8, mentionPopup.x), Math.max(8, window.innerWidth - 270)), top: mentionPopup.y + 6 }}
          data-testid="docs-mention-popup"
        >
          {mentionItems.map((item, idx) => (
            <button
              key={`${item.kind}-${item.refId}`}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => selectMentionItem(item)}
              onMouseEnter={() => setMentionIndex(idx)}
              className={`flex w-full items-center gap-2 px-2.5 py-1.5 rounded-lg text-left cursor-pointer ${idx === mentionIndex ? 'bg-[#E8F0FE]' : 'hover:bg-[#F1F3F4]'}`}
            >
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${item.kind === 'person' ? 'bg-[#E8F0FE] text-[#0B57D0]' : 'bg-[#FEF7E0] text-[#7A4D00]'}`}>
                {item.kind === 'person' ? 'Person' : 'File'}
              </span>
              <span className="min-w-0">
                <span className="block text-[12.5px] font-medium text-[#202124] truncate">@{item.label}</span>
                {item.email && <span className="block text-[10.5px] text-[#80868B] truncate">{item.email}</span>}
              </span>
            </button>
          ))}
        </div>
      )}

      <EquationModal
        open={equationEdit !== null}
        initialLatex={equationEdit?.latex ?? ''}
        onClose={() => setEquationEdit(null)}
        onSave={(latex) => {
          if (!editor || !latex) { setEquationEdit(null); return; }
          if (equationEdit?.pos !== null && equationEdit?.pos !== undefined) {
            const node = editor.state.doc.nodeAt(equationEdit.pos);
            if (node) editor.view.dispatch(editor.state.tr.setNodeMarkup(equationEdit.pos, undefined, { ...node.attrs, latex }));
          } else {
            editor.chain().focus().insertContent({ type: 'equation', attrs: { latex } }).run();
          }
          setEquationEdit(null);
        }}
      />

      <CitationModal open={citationOpen} onClose={() => setCitationOpen(false)} onInsert={handleInsertCitation} />

      <BookmarkModal
        open={bookmarkOpen}
        bookmarks={collectBookmarks()}
        onClose={() => setBookmarkOpen(false)}
        onInsert={(name) => {
          editor?.chain().focus().insertContent({ type: 'bookmarkAnchor', attrs: { name } }).run();
          setBookmarkOpen(false);
        }}
        onJump={(pos) => {
          setBookmarkOpen(false);
          editor?.chain().focus().setTextSelection(Math.min(pos + 1, editor.state.doc.content.size - 1)).scrollIntoView().run();
        }}
        onDelete={(pos) => {
          if (!editor) return;
          const node = editor.state.doc.nodeAt(pos);
          if (node) editor.view.dispatch(editor.state.tr.delete(pos, pos + node.nodeSize));
        }}
      />

      <DropdownPillModal
        open={dropdownOpen}
        onClose={() => setDropdownOpen(false)}
        onInsert={(options) => {
          editor?.chain().focus().insertContent({ type: 'dropdownPill', attrs: { options: options.join(','), value: options[0] ?? '' } }).run();
          setDropdownOpen(false);
        }}
      />

      <TranslateModal
        open={translateOpen}
        endpoint={translateEndpoint}
        onClose={() => setTranslateOpen(false)}
        onRun={handleTranslateDocument}
        onOpenResult={(id) => onNavigate(`/docs/${id}`)}
      />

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
    </EditorShell>
  );
}
