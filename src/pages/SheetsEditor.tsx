import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import * as Y from 'yjs';
import {
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  DollarSign,
  Percent,
  BarChart3,
  Plus,
  Trash2,
  ArrowUpDown,
  Upload,
  Download,
  X,
  Undo2,
  Redo2,
  ChevronDown,
  Snowflake,
  ListFilter,
  Menu,
  Eye,
  EyeOff,
  Copy,
  Scissors,
  ClipboardPaste,
  MessageSquarePlus,
  Eraser,
  ArrowUp,
  ArrowDown,
  Palette,
  Edit3,
  Lock,
  Grid,
  Combine,
  WrapText,
  RotateCw,
  CheckSquare,
  StickyNote,
} from 'lucide-react';
import { useDocSession } from '../hooks/useDocSession';
import { EditorShell, type EditorCoreActions } from '../components/EditorShell';
import { CommentsPanel } from '../components/CommentsPanel';
import { VersionHistoryPanel } from '../components/VersionHistoryPanel';
import { ShareDialog } from '../components/ShareDialog';
import { SheetCanvasGrid } from '../components/sheets/SheetCanvasGrid';
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import type { CompanionTool } from '../components/CompanionRail';
import { useI18n } from '../lib/i18n';
import { useSnackbar } from '../components/expressive/SnackbarProvider';
import { apiFetch } from '../lib/auth';
import { ExpressiveColorPicker } from '../components/expressive/ExpressiveColorPicker';
import { ExpressiveSelect } from '../components/expressive/ExpressiveSelect';
import {
  MobileAccessoryBar,
  MobileFormatSheet,
  type MobileFormatTab,
} from '../components/expressive/MobileFormatSheet';
import {
  SheetsMenuDialogs,
  type SheetsDialogKind,
  type SheetsNamedRange,
  type SheetsViewSettings,
} from '../components/sheets/SheetsMenuDialogs';
import {
  ColumnStatsSidebar,
  PivotTableSidebar,
  ReactiveChartsSidebar,
  SlicersSidebar,
} from '../components/sheets/SheetsSidebars';
import { AppsScriptModal, type AutomationTab } from '../components/sheets/AppsScriptModal';
import type { RecordedMacroAction, SavedMacro } from '../lib/sheets/macroRecorder';
import { buildSheetsActions, SHEETS_SUBMENUS, type PasteSpecialMode } from '../lib/sheets/sheetsActions';
import {
  addressFromRowCol,
  cellKey,
  formatCellValue,
  parseCellAddress,
  parseRange,
  type FormulaEngineOptions,
} from '../lib/sheets/formulaEngine';
import { useFormulaWorker } from '../lib/sheets/useFormulaWorker';
import { canonicalizeFormula, localizeFormula } from '../lib/sheets/numberFormat';
import { computeHiddenRows } from '../lib/sheets/dataTools';
import {
  applyFunctionCompletion,
  getActiveFunctionCall,
  getFormulaAutocomplete,
} from '../lib/sheets/formulaAssist';
import { FormulaAutocompletePopup, FormulaHelperTooltip } from '../components/sheets/FormulaAssistPopup';
import { extractFormulaReferences, generateAutoFillValues } from '../lib/sheets/formulaRefs';
import {
  buildMergeLookup,
  createStatsAccumulator,
  expandSelectionForMerges,
  finalizeStatsAccumulator,
  findAdjacentFillEndRow,
  formatRefRange,
  insertOrReplacePointedRef,
  isCellInProtectedRange,
  isFormulaPointingPosition,
  normalizeMergeRange,
  parseProtectedRanges,
  pushStatValue,
  toggleCheckboxValue,
  type PointedRefSpan,
  type SelectionNumericStats,
  type StatusBarMetric,
} from '../lib/sheets/gridLayout';
import {
  createSheetInCRDT,
  deleteColInCRDT,
  deleteRowInCRDT,
  deterministicColId,
  deterministicRowId,
  ensureAxisArray,
  ensureYMap,
  getSheetCRDTHandles,
  insertColInCRDT,
  insertRowInCRDT,
  migrateWorkbookToStableIds,
  parseStableCellKey,
  projectWorkbook,
  reorderRowsInCRDT,
  stableCellKey,
  type ProjectedWorkbook,
} from '../lib/sheets/crdtModel';
import { compileFormulaToTokens } from '../lib/sheets/formulaTokens';
import {
  mergeStyleLayer,
  resolveAlternatingBandBounds,
  resolveCellStyle,
  stripStyleKeys,
} from '../lib/sheets/layeredStyles';
import { parseTsv, serializeTsv } from '../lib/sheets/csv';
import { exportSheetCsv, extractChartSeries, importSheetFile } from '../lib/export/exporters';
import { uid } from '../lib/slides/themes';
import type {
  AlternatingColorBand,
  AwarenessUser,
  CellData,
  CellRotation,
  CellStyle,
  CellWrapMode,
  ChartType,
  CommentAnchor,
  CommentThread,
  ConditionalRule,
  DocMeta,
  DocRole,
  FilterView,
  NamedFunction,
  ProtectedRange,
  SheetChart,
  SheetMergeIdRange,
  SheetMeta,
  SheetSlicer,
  SyncStatus,
  UserProfile,
} from '../lib/types';
import type { WorkspaceSession } from '../lib/crdt/workspaceDoc';

const SHEETS_PREFS_KEY = 'workdesk_sheets_prefs_v1';
const COMMON_TYPOS: Record<string, string> = {
  teh: 'the',
  recieve: 'receive',
  occured: 'occurred',
  seperate: 'separate',
  definately: 'definitely',
  accomodate: 'accommodate',
  untill: 'until',
  wich: 'which',
  becuase: 'because',
  totoal: 'total',
  revanue: 'revenue',
  buget: 'budget',
};

const TAB_COLOR_SWATCHES = ['#137333', '#0B57D0', '#D93025', '#E37400', '#7B1FA2', '#00897B'];
const STATUS_METRICS: { key: StatusBarMetric; label: string }[] = [
  { key: 'sum', label: 'Sum' },
  { key: 'avg', label: 'Avg' },
  { key: 'min', label: 'Min' },
  { key: 'max', label: 'Max' },
  { key: 'count', label: 'Count' },
];

interface SheetsEditorProps {
  docId: string;
  onNavigate: (path: string) => void;
}

export default function SheetsEditor({ docId, onNavigate }: SheetsEditorProps) {
  const state = useDocSession(docId);

  if (state.loading) {
    return (
      <div className="h-screen bg-white flex flex-col">
        <div className="h-24 border-b border-slate-200 animate-pulse" />
        <div className="flex-1 bg-slate-50 animate-pulse" />
      </div>
    );
  }

  if (state.error || !state.meta || !state.session) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#F6F8FA] p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md text-center space-y-3">
          <h1 className="font-display text-lg font-semibold text-slate-900">Unable to open spreadsheet</h1>
          <p className="text-sm text-slate-500">{state.error ?? 'The spreadsheet may have been removed.'}</p>
          <button
            type="button"
            onClick={() => onNavigate('/sheets')}
            className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg"
          >
            Back to Sheets
          </button>
        </div>
      </div>
    );
  }

  return (
    <SheetsEditorInner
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

function SheetsEditorInner({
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
  const { t } = useI18n();
  const { showSnackbar } = useSnackbar();
  const canEdit = (role === 'owner' || role === 'editor') && !meta.trashed;
  const [moveOpen, setMoveOpen] = useState(false);
  const [mobileEditing, setMobileEditing] = useState(false);
  const [mobileFormatOpen, setMobileFormatOpen] = useState(false);
  const [mobileFormatTab, setMobileFormatTab] = useState<MobileFormatTab>('text');
  const ydoc = session.doc;
  const undoManagerRef = useRef<Y.UndoManager | null>(null);

  const [sheets, setSheets] = useState<SheetMeta[]>([]);
  const [activeSheetId, setActiveSheetId] = useState<string>('s1');
  const [workbookProj, setWorkbookProj] = useState<ProjectedWorkbook | null>(null);
  const workbookProjRef = useRef<ProjectedWorkbook | null>(null);
  const [charts, setCharts] = useState<SheetChart[]>([]);

  const [selected, setSelected] = useState<{ row: number; col: number }>({ row: 0, col: 0 });
  const [rangeEnd, setRangeEnd] = useState<{ row: number; col: number }>({ row: 0, col: 0 });
  const [editing, setEditing] = useState(false);
  const [editingSource, setEditingSource] = useState<'bar' | 'cell'>('cell');
  const [draftValue, setDraftValue] = useState('');
  const [formulaCaret, setFormulaCaret] = useState(0);
  const [acActiveIndex, setAcActiveIndex] = useState(0);
  const [acDismissed, setAcDismissed] = useState(false);
  const [helperCollapsed, setHelperCollapsed] = useState(false);
  const [helperDismissed, setHelperDismissed] = useState(false);
  const editingSourceRef = useRef<'bar' | 'cell'>('cell');
  const pointedRefSpanRef = useRef<PointedRefSpan | null>(null);
  const pointingNavActiveRef = useRef(false);

  const [nameBoxEditing, setNameBoxEditing] = useState(false);
  const [nameBoxDraft, setNameBoxDraft] = useState('A1');
  const [allSheetsOpen, setAllSheetsOpen] = useState(false);
  const [renamingSheetId, setRenamingSheetId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [cellCtxMenu, setCellCtxMenu] = useState<{ open: boolean; x: number; y: number }>({ open: false, x: 0, y: 0 });
  const [tabCtxMenu, setTabCtxMenu] = useState<{ open: boolean; x: number; y: number; sheet: SheetMeta | null }>({
    open: false,
    x: 0,
    y: 0,
    sheet: null,
  });

  const [rightPanel, setRightPanel] = useState<'none' | 'comments' | 'history' | 'charts' | 'pivot' | 'stats' | 'slicers'>('none');
  const [companionTool, setCompanionTool] = useState<CompanionTool | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [chartModalOpen, setChartModalOpen] = useState(false);
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [newChartTitle, setNewChartTitle] = useState('New chart');
  const [newChartType, setNewChartType] = useState<ChartType>('bar');
  const [newChartLabels, setNewChartLabels] = useState('A2:A7');
  const [newChartValues, setNewChartValues] = useState('C2:C7');
  const [activeDialog, setActiveDialog] = useState<SheetsDialogKind>(null);
  const [automationOpen, setAutomationOpen] = useState(false);
  const [automationTab, setAutomationTab] = useState<AutomationTab>('script');
  const [isRecordingMacro, setIsRecordingMacro] = useState(false);
  const [recordedActions, setRecordedActions] = useState<RecordedMacroAction[]>([]);
  const [savedMacros, setSavedMacros] = useState<SavedMacro[]>([]);
  const [copiedStyle, setCopiedStyle] = useState<CellStyle | null>(null);
  const copiedRangeRef = useRef<{
    r1: number;
    c1: number;
    r2: number;
    c2: number;
    cells: { dr: number; dc: number; raw: string; evalStr: string; style?: CellStyle; note?: string }[];
    colWidths: number[];
    conditionalRules: ConditionalRule[];
  } | null>(null);
  const [namedRanges, setNamedRanges] = useState<SheetsNamedRange[]>([]);
  const [namedFunctions, setNamedFunctions] = useState<NamedFunction[]>([]);
  const filterViewsStorageKey = `workdesk_filter_views_${docId}_${user.email}`;
  const [filterViews, setFilterViews] = useState<FilterView[]>(() => {
    try {
      const raw = localStorage.getItem(filterViewsStorageKey);
      return raw ? (JSON.parse(raw) as FilterView[]) : [];
    } catch {
      return [];
    }
  });
  const [activeFilterViewId, setActiveFilterViewId] = useState<string | null>(null);
  const [wrapMenuOpen, setWrapMenuOpen] = useState(false);
  const [rotateMenuOpen, setRotateMenuOpen] = useState(false);
  const [statusMetric, setStatusMetric] = useState<StatusBarMetric>('sum');
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [asyncStats, setAsyncStats] = useState<SelectionNumericStats | null>(null);
  const [viewSettings, setViewSettings] = useState<SheetsViewSettings>(() => {
    const defaults: SheetsViewSettings = {
      showFormulaBar: true,
      showGridlines: true,
      showFormulas: false,
      zoom: 100,
      formulaAutocomplete: true,
      showStatusBar: true,
      locale: 'United States (en-US)',
      timezone: 'UTC',
      recalcMode: 'change',
      iterativeCalc: false,
      maxIterations: 50,
      convergenceThreshold: 0.001,
    };
    try {
      const raw = localStorage.getItem(SHEETS_PREFS_KEY);
      return raw ? { ...defaults, ...(JSON.parse(raw) as Partial<SheetsViewSettings>) } : defaults;
    } catch {
      return defaults;
    }
  });
  const gridContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollToCellRef = useRef<((row: number, col: number) => void) | null>(null);
  const formulaBarRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const allSheetsRef = useRef<HTMLDivElement | null>(null);
  const statusMenuRef = useRef<HTMLDivElement | null>(null);
  const wrapMenuRef = useRef<HTMLDivElement | null>(null);
  const rotateMenuRef = useRef<HTMLDivElement | null>(null);

  const toggleRightPanel = (next: 'comments' | 'history' | 'charts' | 'pivot' | 'stats' | 'slicers') => {
    setRightPanel((prev) => {
      const target = prev === next ? 'none' : next;
      if (target !== 'none') setCompanionTool(null);
      return target;
    });
  };

  const handleCompanionChange = (tool: CompanionTool | null) => {
    setCompanionTool(tool);
    if (tool !== null) setRightPanel('none');
  };

  const syncFromYDoc = useCallback(() => {
    // Auto-migrate legacy "row:col" sheets idempotently on first load (runs outside Undo history)
    migrateWorkbookToStableIds(ydoc);
    const proj = projectWorkbook(ydoc);
    const chartsArr = ydoc.getArray<SheetChart>('charts').toArray();
    const nrArr = ydoc.getArray<SheetsNamedRange>('namedRanges').toArray();
    const nfArr = ydoc.getArray<NamedFunction>('namedFunctions').toArray();
    const wbSettings = ydoc.getMap<unknown>('workbookSettings');

    workbookProjRef.current = proj;
    setWorkbookProj(proj);
    setSheets(proj.sheets);
    setCharts(chartsArr);
    setNamedRanges(nrArr);
    setNamedFunctions(nfArr);
    if (wbSettings.size > 0) {
      setViewSettings((prev) => ({
        ...prev,
        ...(typeof wbSettings.get('locale') === 'string' ? { locale: wbSettings.get('locale') as string } : {}),
        ...(typeof wbSettings.get('timezone') === 'string' ? { timezone: wbSettings.get('timezone') as string } : {}),
        ...(wbSettings.get('recalcMode') === 'change' || wbSettings.get('recalcMode') === 'minute' || wbSettings.get('recalcMode') === 'hour'
          ? { recalcMode: wbSettings.get('recalcMode') as 'change' | 'minute' | 'hour' }
          : {}),
        ...(typeof wbSettings.get('iterativeCalc') === 'boolean' ? { iterativeCalc: wbSettings.get('iterativeCalc') as boolean } : {}),
        ...(typeof wbSettings.get('maxIterations') === 'number' ? { maxIterations: wbSettings.get('maxIterations') as number } : {}),
        ...(typeof wbSettings.get('convergenceThreshold') === 'number' ? { convergenceThreshold: wbSettings.get('convergenceThreshold') as number } : {}),
      }));
    }
    if (proj.sheets.length > 0 && !proj.sheets.some((s) => s.id === activeSheetId)) {
      setActiveSheetId(proj.sheets[0].id);
    }
  }, [ydoc, activeSheetId]);

  useEffect(() => {
    const h = getSheetCRDTHandles(ydoc);
    const chartsArr = ydoc.getArray<SheetChart>('charts');
    const nrArr = ydoc.getArray<SheetsNamedRange>('namedRanges');
    const nfArr = ydoc.getArray<NamedFunction>('namedFunctions');
    const wbSettings = ydoc.getMap<unknown>('workbookSettings');

    undoManagerRef.current = new Y.UndoManager([
      h.cellsRoot,
      h.sheetsArr,
      chartsArr,
      nrArr,
      nfArr,
      h.rowOrderRoot,
      h.colOrderRoot,
      h.colStylesRoot,
      h.rowStylesRoot,
      h.colWidthsRoot,
      h.rowHeightsRoot,
      h.sheetStylesRoot,
    ]);

    const onChange = () => syncFromYDoc();
    h.sheetsArr.observeDeep(onChange);
    chartsArr.observeDeep(onChange);
    nrArr.observeDeep(onChange);
    nfArr.observeDeep(onChange);
    wbSettings.observe(onChange);
    h.cellsRoot.observeDeep(onChange);
    h.rowOrderRoot.observeDeep(onChange);
    h.colOrderRoot.observeDeep(onChange);
    h.colStylesRoot.observeDeep(onChange);
    h.rowStylesRoot.observeDeep(onChange);
    h.colWidthsRoot.observeDeep(onChange);
    h.rowHeightsRoot.observeDeep(onChange);
    h.sheetStylesRoot.observeDeep(onChange);
    syncFromYDoc();

    // Check for queued Home Hub import
    const imported = sessionStorage.getItem(`workdesk_import_sheet_${docId}`);
    if (imported) {
      sessionStorage.removeItem(`workdesk_import_sheet_${docId}`);
      try {
        const parsed = JSON.parse(imported) as { name: string; rows: string[][] }[];
        applyImportedSheets(parsed);
      } catch {
        // Ignore invalid queued import
      }
    }

    return () => {
      h.sheetsArr.unobserveDeep(onChange);
      chartsArr.unobserveDeep(onChange);
      nrArr.unobserveDeep(onChange);
      nfArr.unobserveDeep(onChange);
      wbSettings.unobserve(onChange);
      h.cellsRoot.unobserveDeep(onChange);
      h.rowOrderRoot.unobserveDeep(onChange);
      h.colOrderRoot.unobserveDeep(onChange);
      h.colStylesRoot.unobserveDeep(onChange);
      h.rowStylesRoot.unobserveDeep(onChange);
      h.colWidthsRoot.unobserveDeep(onChange);
      h.rowHeightsRoot.unobserveDeep(onChange);
      h.sheetStylesRoot.unobserveDeep(onChange);
      undoManagerRef.current?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ydoc, docId]);

  useEffect(() => {
    try {
      localStorage.setItem(filterViewsStorageKey, JSON.stringify(filterViews));
    } catch {
      // ignore storage errors
    }
  }, [filterViews, filterViewsStorageKey]);

  const activeSheet = useMemo(
    () => sheets.find((s) => s.id === activeSheetId) ?? sheets[0] ?? {
      id: 's1',
      name: 'Sheet1',
      rowCount: 1000,
      colCount: 26,
      frozenRows: 0,
      frozenCols: 0,
      colWidths: {},
      rowHeights: {},
    },
    [sheets, activeSheetId]
  );

  // Update presence awareness for active cell
  useEffect(() => {
    session.updateSelection({
      sheetId: activeSheet.id,
      sheetName: activeSheet.name,
      cell: addressFromRowCol(selected.row, selected.col),
    });
  }, [session, activeSheet.id, activeSheet.name, selected.row, selected.col]);

  const activeProjected = workbookProj?.byId[activeSheet.id];
  const rawBySheetName = useMemo(
    () => workbookProj?.rawBySheetName ?? {},
    [workbookProj]
  );

  const workerOptions = useMemo<FormulaEngineOptions>(
    () => ({
      locale: viewSettings.locale,
      timezone: viewSettings.timezone,
      iterativeCalc: viewSettings.iterativeCalc,
      maxIterations: viewSettings.maxIterations,
      convergenceThreshold: viewSettings.convergenceThreshold,
      namedRanges: namedRanges.map((nr) => {
        const sh = sheets.find((s) => s.id === nr.sheetId);
        return { name: nr.name, range: nr.range, sheetName: sh?.name ?? activeSheet.name };
      }),
      namedFunctions,
    }),
    [
      viewSettings.locale,
      viewSettings.timezone,
      viewSettings.iterativeCalc,
      viewSettings.maxIterations,
      viewSettings.convergenceThreshold,
      namedRanges,
      namedFunctions,
      sheets,
      activeSheet.name,
    ],
  );

  const workerEval = useFormulaWorker(
    rawBySheetName,
    activeSheet.name,
    workerOptions,
    viewSettings.recalcMode,
  );
  const formulaEngine = workerEval.engineFallback;
  const activeSpillRanges = useMemo(
    () => workerEval.result.spillRanges.filter((sr) => sr.sheetName === activeSheet.name),
    [workerEval.result.spillRanges, activeSheet.name],
  );
  const getActiveEvalValue = useCallback(
    (r: number, c: number) => workerEval.getValue(activeSheet.name, r, c),
    [workerEval, activeSheet.name],
  );
  const activeFilterView = useMemo(
    () => filterViews.find((fv) => fv.id === activeFilterViewId && fv.sheetId === activeSheet.id) ?? null,
    [filterViews, activeFilterViewId, activeSheet.id],
  );
  const hiddenRows = useMemo(() => {
    const slicers = activeSheet.slicers ?? [];
    if (!activeFilterView && !slicers.some((s) => s.selectedValues.length > 0)) return undefined;
    let maxRow = 0;
    for (const k of Object.keys(activeProjected?.cellsByPos ?? {})) {
      const r = Number(k.split(':')[0]);
      if (r > maxRow) maxRow = r;
    }
    if (maxRow <= 0) return undefined;
    return computeHiddenRows(
      maxRow + 1,
      (r, c) => formatCellValue(getActiveEvalValue(r, c), 'general'),
      activeFilterView,
      slicers,
      activeSheet.frozenRows > 0 ? activeSheet.frozenRows : 1,
    );
  }, [activeSheet.slicers, activeSheet.frozenRows, activeFilterView, activeProjected?.cellsByPos, getActiveEvalValue]);

  const activeSheetCells = activeProjected?.cellsByPos ?? {};
  const activeCellKey = cellKey(selected.row, selected.col);
  const activeCellData = activeSheetCells[activeCellKey];

  const activeResolvedBands = useMemo(() => {
    const bands = activeProjected?.alternatingBands ?? [];
    if (bands.length === 0) return [];
    return bands
      .map((b) => resolveAlternatingBandBounds(b, activeProjected?.axis.rowIndexById, activeProjected?.axis.colIndexById))
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [activeProjected]);

  const activeCellStyle = useMemo(
    () =>
      resolveCellStyle({
        row: selected.row,
        col: selected.col,
        rowId: activeProjected?.axis.rowIds[selected.row],
        colId: activeProjected?.axis.colIds[selected.col],
        defaultStyle: activeProjected?.defaultStyle,
        resolvedBands: activeResolvedBands,
        colStyles: activeProjected?.colStyles,
        rowStyles: activeProjected?.rowStyles,
        cellStyle: activeCellData?.style,
      }),
    [selected.row, selected.col, activeProjected, activeResolvedBands, activeCellData?.style]
  );

  const mergeLookup = useMemo(() => buildMergeLookup(activeSheet.mergedCells), [activeSheet.mergedCells]);
  const protectedRanges = useMemo(() => parseProtectedRanges(activeSheet.protectedRanges), [activeSheet.protectedRanges]);

  // Helper to resolve stable cell key for (row, col) on a sheet, extending axes if needed
  const resolveStableKey = (sheetId: string, row: number, col: number): { rId: string; cId: string; key: string } => {
    const h = getSheetCRDTHandles(ydoc);
    const rArr = ensureAxisArray(h.rowOrderRoot, sheetId, row + 1, deterministicRowId);
    const cArr = ensureAxisArray(h.colOrderRoot, sheetId, col + 1, deterministicColId);
    const rId = rArr.get(row);
    const cId = cArr.get(col);
    return { rId, cId, key: stableCellKey(rId, cId) };
  };

  const compileForStorage = (value: string, sheetId = activeSheet.id): string => {
    if (!value || !value.startsWith('=')) return value;
    const canonical = canonicalizeFormula(value, viewSettings.locale);
    const proj = workbookProjRef.current;
    if (!proj) return canonical;
    return compileFormulaToTokens(canonical, proj.workbookAxis, sheetId);
  };

  const isPointingMode = useMemo(() => {
    if (!editing || !draftValue.startsWith('=')) return false;
    return isFormulaPointingPosition(draftValue, formulaCaret) || pointingNavActiveRef.current;
  }, [editing, draftValue, formulaCaret]);

  const updateSheetMeta = (sheetId: string, patch: Partial<SheetMeta>) => {
    if (!canEdit) return;
    const arr = ydoc.getArray<SheetMeta>('sheets');
    const idx = arr.toArray().findIndex((s) => s.id === sheetId);
    if (idx === -1) return;
    ydoc.transact(() => {
      const current = arr.get(idx);
      arr.delete(idx, 1);
      arr.insert(idx, [{ ...current, ...patch }]);
    });
  };

  const setCellValue = (row: number, col: number, value: string, sheetId = activeSheet.id) => {
    if (!canEdit) return;
    if (sheetId === activeSheet.id && isCellInProtectedRange(row, col, protectedRanges)) {
      showSnackbar({ message: 'Cell is inside a protected range.', tone: 'info' });
      return;
    }
    const h = getSheetCRDTHandles(ydoc);
    ydoc.transact(() => {
      const sheetMap = ensureYMap<unknown>(h.cellsRoot, sheetId);
      const { key } = resolveStableKey(sheetId, row, col);
      const storedValue = compileForStorage(value, sheetId);
      const existing = sheetMap.get(key) as CellData | undefined;
      if (storedValue === '' && !existing?.style && !existing?.note) {
        sheetMap.delete(key);
      } else {
        sheetMap.set(key, {
          value: storedValue,
          ...(existing?.style ? { style: existing.style } : {}),
          ...(existing?.note ? { note: existing.note } : {}),
        });
      }
    });
    if (isRecordingMacro && sheetId === activeSheet.id) {
      setRecordedActions((prev) => [
        ...prev.slice(-99),
        { kind: 'setCell', addr: addressFromRowCol(row, col), value, ts: Date.now() },
      ]);
    }
  };

  const setCellNote = (row: number, col: number, note: string) => {
    if (!canEdit) return;
    const h = getSheetCRDTHandles(ydoc);
    ydoc.transact(() => {
      const sheetMap = ensureYMap<unknown>(h.cellsRoot, activeSheet.id);
      const { key } = resolveStableKey(activeSheet.id, row, col);
      const existing = (sheetMap.get(key) as CellData | undefined) ?? { value: '' };
      const trimmed = note.trim();
      if (!trimmed && !existing.value && !existing.style) {
        sheetMap.delete(key);
      } else {
        const next: CellData = { value: existing.value ?? '' };
        if (existing.style) next.style = existing.style;
        if (trimmed) next.note = trimmed;
        sheetMap.set(key, next);
      }
    });
  };

  const applyStyleToSelection = (stylePatch: Partial<CellStyle>) => {
    if (!canEdit) return;
    const r1 = Math.min(selected.row, rangeEnd.row);
    const r2 = Math.max(selected.row, rangeEnd.row);
    const c1 = Math.min(selected.col, rangeEnd.col);
    const c2 = Math.max(selected.col, rangeEnd.col);
    const isFullCol = r1 === 0 && r2 >= activeSheet.rowCount - 1;
    const isFullRow = !isFullCol && c1 === 0 && c2 >= activeSheet.colCount - 1;
    const patchKeys = Object.keys(stylePatch) as (keyof CellStyle)[];
    const h = getSheetCRDTHandles(ydoc);

    ydoc.transact(() => {
      const sheetMap = ensureYMap<unknown>(h.cellsRoot, activeSheet.id);
      const rArr = ensureAxisArray(h.rowOrderRoot, activeSheet.id, Math.max(activeSheet.rowCount, r2 + 1), deterministicRowId);
      const cArr = ensureAxisArray(h.colOrderRoot, activeSheet.id, Math.max(activeSheet.colCount, c2 + 1), deterministicColId);

      // O(1) Full-column sparse layer styling (creates ZERO cell entries!)
      if (isFullCol) {
        const csMap = ensureYMap<CellStyle>(h.colStylesRoot, activeSheet.id);
        const targetColIds = new Set<string>();
        for (let c = c1; c <= c2; c++) {
          const cId = cArr.get(c);
          if (!cId) continue;
          targetColIds.add(cId);
          const cur = csMap.get(cId) ?? {};
          const merged = mergeStyleLayer(cur, stylePatch as CellStyle);
          for (const pk of patchKeys) {
            if (stylePatch[pk] === undefined) delete merged[pk];
          }
          if (Object.keys(merged).length === 0) csMap.delete(cId);
          else csMap.set(cId, merged);
        }
        // Remove overridden keys only from ALREADY-existing sparse cells in those columns
        const updates: [string, CellData][] = [];
        const deletes: string[] = [];
        sheetMap.forEach((rawVal, key) => {
          const parsed = parseStableCellKey(key);
          if (!parsed || !targetColIds.has(parsed.colId)) return;
          const existing = rawVal as CellData | undefined;
          if (!existing?.style) return;
          const stripped = stripStyleKeys(existing.style, patchKeys);
          if (!stripped && !existing.value && !existing.note) {
            deletes.push(key);
          } else {
            const next: CellData = { value: existing.value ?? '' };
            if (stripped) next.style = stripped;
            if (existing.note) next.note = existing.note;
            updates.push([key, next]);
          }
        });
        for (const k of deletes) sheetMap.delete(k);
        for (const [k, v] of updates) sheetMap.set(k, v);
      } else if (isFullRow) {
        // O(1) Full-row sparse layer styling (creates ZERO cell entries!)
        const rsMap = ensureYMap<CellStyle>(h.rowStylesRoot, activeSheet.id);
        const targetRowIds = new Set<string>();
        for (let r = r1; r <= r2; r++) {
          const rId = rArr.get(r);
          if (!rId) continue;
          targetRowIds.add(rId);
          const cur = rsMap.get(rId) ?? {};
          const merged = mergeStyleLayer(cur, stylePatch as CellStyle);
          for (const pk of patchKeys) {
            if (stylePatch[pk] === undefined) delete merged[pk];
          }
          if (Object.keys(merged).length === 0) rsMap.delete(rId);
          else rsMap.set(rId, merged);
        }
        const updates: [string, CellData][] = [];
        const deletes: string[] = [];
        sheetMap.forEach((rawVal, key) => {
          const parsed = parseStableCellKey(key);
          if (!parsed || !targetRowIds.has(parsed.rowId)) return;
          const existing = rawVal as CellData | undefined;
          if (!existing?.style) return;
          const stripped = stripStyleKeys(existing.style, patchKeys);
          if (!stripped && !existing.value && !existing.note) {
            deletes.push(key);
          } else {
            const next: CellData = { value: existing.value ?? '' };
            if (stripped) next.style = stripped;
            if (existing.note) next.note = existing.note;
            updates.push([key, next]);
          }
        });
        for (const k of deletes) sheetMap.delete(k);
        for (const [k, v] of updates) sheetMap.set(k, v);
      } else {
        // Sparse per-cell style override (Layer 5)
        for (let r = r1; r <= r2; r++) {
          const rId = rArr.get(r);
          for (let c = c1; c <= c2; c++) {
            const cId = cArr.get(c);
            const key = stableCellKey(rId, cId);
            const existing = (sheetMap.get(key) as CellData | undefined) ?? { value: '' };
            const merged = mergeStyleLayer(existing.style ?? {}, stylePatch as CellStyle);
            for (const pk of patchKeys) {
              if (stylePatch[pk] === undefined) delete merged[pk];
            }
            const next: CellData = { value: existing.value ?? '' };
            if (Object.keys(merged).length > 0) next.style = merged;
            if (existing.note) next.note = existing.note;
            if (!next.value && !next.style && !next.note) sheetMap.delete(key);
            else sheetMap.set(key, next);
          }
        }
      }
    });
    if (!editing) {
      requestAnimationFrame(() => gridContainerRef.current?.focus());
    }
  };

  const applyImportedSheets = (imported: { name: string; rows: string[][] }[]) => {
    if (imported.length === 0) return;
    const h = getSheetCRDTHandles(ydoc);
    ydoc.transact(() => {
      h.sheetsArr.delete(0, h.sheetsArr.length);
      for (const map of [h.cellsRoot, h.rowOrderRoot, h.colOrderRoot, h.colStylesRoot, h.rowStylesRoot, h.colWidthsRoot, h.rowHeightsRoot, h.sheetStylesRoot]) {
        for (const k of Array.from(map.keys())) map.delete(k);
      }

      imported.forEach((imp, idx) => {
        const sid = `s${idx + 1}_${uid('sh')}`;
        const maxCols = Math.max(26, ...imp.rows.map((r) => r.length));
        const rowCount = Math.max(1000, imp.rows.length + 100);
        createSheetInCRDT(ydoc, {
          id: sid,
          name: imp.name.slice(0, 31) || `Sheet${idx + 1}`,
          rowCount,
          colCount: maxCols,
          frozenRows: 1,
          frozenCols: 0,
          colWidths: {},
          rowHeights: {},
        });
        const sm = ensureYMap<unknown>(h.cellsRoot, sid);
        const rArr = h.rowOrderRoot.get(sid)!;
        const cArr = h.colOrderRoot.get(sid)!;
        imp.rows.forEach((row, r) => {
          const rId = rArr.get(r);
          row.forEach((val, c) => {
            if (val !== undefined && val !== '') {
              const cId = cArr.get(c);
              sm.set(stableCellKey(rId, cId), {
                value: val,
                ...(r === 0 ? { style: { bold: true, bg: '#EEF2F6' } } : {}),
              });
            }
          });
        });
      });
    });
    // Compile any formulas present in imported sheets
    const proj = projectWorkbook(ydoc);
    ydoc.transact(() => {
      for (const s of proj.sheets) {
        const sm = h.cellsRoot.get(s.id);
        if (!(sm instanceof Y.Map)) continue;
        const updates: [string, CellData][] = [];
        sm.forEach((rawVal, key) => {
          const cell = rawVal as CellData | undefined;
          if (cell && typeof cell.value === 'string' && cell.value.startsWith('=')) {
            const compiled = compileFormulaToTokens(cell.value, proj.workbookAxis, s.id);
            if (compiled !== cell.value) updates.push([key, { ...cell, value: compiled }]);
          }
        });
        for (const [k, v] of updates) sm.set(k, v);
      }
    });
    syncFromYDoc();
  };

  const acState = useMemo(() => {
    if (!editing || !canEdit) return null;
    return getFormulaAutocomplete(draftValue, formulaCaret);
  }, [editing, canEdit, draftValue, formulaCaret]);

  const activeCall = useMemo(() => {
    if (!editing || !canEdit) return null;
    return getActiveFunctionCall(draftValue, formulaCaret);
  }, [editing, canEdit, draftValue, formulaCaret]);

  const acVisible = !!(acState && acState.matches.length > 0 && !acDismissed);
  const helperVisible = !!(activeCall && !acVisible && !helperDismissed);

  useEffect(() => {
    setAcActiveIndex(0);
  }, [acState?.token]);

  useEffect(() => {
    if (!activeCall) {
      setHelperDismissed(false);
    }
  }, [activeCall?.name]);

  const startEditing = (initialText?: string) => {
    if (!canEdit) return;
    const prot = isCellInProtectedRange(selected.row, selected.col, protectedRanges);
    if (prot) {
      showSnackbar({ message: prot.description ? `Protected: ${prot.description}` : 'Cell is in a protected range.', tone: 'info' });
      return;
    }
    const baseRaw = initialText !== undefined ? initialText : (activeCellData?.value ?? '');
    const raw = baseRaw.startsWith('=') ? localizeFormula(baseRaw, viewSettings.locale) : baseRaw;
    editingSourceRef.current = 'cell';
    setEditingSource('cell');
    pointedRefSpanRef.current = null;
    pointingNavActiveRef.current = false;
    setDraftValue(raw);
    setFormulaCaret(raw.length);
    setAcDismissed(false);
    setHelperDismissed(false);
    setAcActiveIndex(0);
    setEditing(true);
  };

  const commitEdit = (moveDir?: 'down' | 'right' | 'left' | 'up') => {
    pointedRefSpanRef.current = null;
    pointingNavActiveRef.current = false;
    if (editing) {
      setCellValue(selected.row, selected.col, draftValue);
      setEditing(false);
      setAcDismissed(false);
      setHelperDismissed(false);
    }
    if (moveDir === 'down') {
      const next = { row: Math.min(activeSheet.rowCount - 1, selected.row + 1), col: selected.col };
      setSelected(next);
      setRangeEnd(next);
    } else if (moveDir === 'up') {
      const next = { row: Math.max(0, selected.row - 1), col: selected.col };
      setSelected(next);
      setRangeEnd(next);
    } else if (moveDir === 'right') {
      const next = { row: selected.row, col: Math.min(activeSheet.colCount - 1, selected.col + 1) };
      setSelected(next);
      setRangeEnd(next);
    } else if (moveDir === 'left') {
      const next = { row: selected.row, col: Math.max(0, selected.col - 1) };
      setSelected(next);
      setRangeEnd(next);
    }
    if (moveDir) {
      requestAnimationFrame(() => gridContainerRef.current?.focus());
    }
  };

  const syncCaret = (el: HTMLInputElement | null) => {
    if (!el) return;
    const pos = el.selectionStart ?? el.value.length;
    setFormulaCaret(pos);
  };

  const applyPointedRange = (anchorRow: number, anchorCol: number, endRow: number, endCol: number) => {
    const refText = formatRefRange(anchorRow, anchorCol, endRow, endCol);
    const { nextFormula, nextCaret, span } = insertOrReplacePointedRef(
      draftValue,
      formulaCaret,
      refText,
      pointedRefSpanRef.current
    );
    pointedRefSpanRef.current = { ...span, anchorRow, anchorCol };
    pointingNavActiveRef.current = true;
    setDraftValue(nextFormula);
    setFormulaCaret(nextCaret);
    setAcDismissed(true);
    if (editingSourceRef.current === 'bar') {
      requestAnimationFrame(() => {
        const el = formulaBarRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(nextCaret, nextCaret);
        }
      });
    }
  };

  const applyAutocompleteFn = (fnName: string) => {
    const target = acState ?? { start: draftValue.length, end: draftValue.length };
    const { nextFormula, nextCaret } = applyFunctionCompletion(
      draftValue,
      target.start,
      target.end,
      fnName
    );
    pointedRefSpanRef.current = null;
    pointingNavActiveRef.current = false;
    setDraftValue(nextFormula);
    setFormulaCaret(nextCaret);
    setAcActiveIndex(0);
    setAcDismissed(false);
    setHelperDismissed(false);
    if (editingSourceRef.current === 'bar') {
      requestAnimationFrame(() => {
        const el = formulaBarRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(nextCaret, nextCaret);
        }
      });
    }
  };

  const handleFormulaArrowPointing = (e: React.KeyboardEvent): boolean => {
    if (!editing || !draftValue.startsWith('=')) return false;
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return false;
    const canPoint = isFormulaPointingPosition(draftValue, formulaCaret) || pointingNavActiveRef.current;
    if (!canPoint) return false;

    e.preventDefault();
    const curSpan = pointedRefSpanRef.current;
    const baseR = curSpan ? curSpan.anchorRow : selected.row;
    const baseC = curSpan ? curSpan.anchorCol : selected.col;
    // Track current tip of pointed ref
    let tipR = baseR;
    let tipC = baseC;
    if (curSpan) {
      const token = draftValue.slice(curSpan.start, curSpan.end);
      if (token.includes(':')) {
        const rng = parseRange(token);
        if (rng) {
          tipR = rng.r1 === baseR ? rng.r2 : rng.r1;
          tipC = rng.c1 === baseC ? rng.c2 : rng.c1;
        }
      }
    }
    const dr = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    const dc = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    const nextR = Math.max(0, Math.min(activeSheet.rowCount - 1, tipR + dr));
    const nextC = Math.max(0, Math.min(activeSheet.colCount - 1, tipC + dc));
    if (e.shiftKey && curSpan) {
      applyPointedRange(baseR, baseC, nextR, nextC);
    } else {
      applyPointedRange(nextR, nextC, nextR, nextC);
    }
    return true;
  };

  const handleFormulaKeyDown = (
    e: React.KeyboardEvent<HTMLElement>,
    source: 'bar' | 'cell'
  ) => {
    if (acVisible && acState) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setAcActiveIndex((i) => (i + 1) % acState.matches.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setAcActiveIndex((i) => (i - 1 + acState.matches.length) % acState.matches.length);
        return;
      }
      if (e.key === 'Tab' || e.key === 'Enter') {
        e.preventDefault();
        const chosen = acState.matches[Math.min(acActiveIndex, acState.matches.length - 1)];
        if (chosen) applyAutocompleteFn(chosen.name);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setAcDismissed(true);
        return;
      }
    } else if (helperVisible && e.key === 'Escape') {
      e.preventDefault();
      setHelperDismissed(true);
      return;
    }

    if (handleFormulaArrowPointing(e)) return;

    // Any non-arrow typing ends active pointing span
    if (e.key !== 'Shift' && e.key !== 'Control' && e.key !== 'Meta' && e.key !== 'Alt') {
      pointedRefSpanRef.current = null;
      pointingNavActiveRef.current = false;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      commitEdit('down');
    } else if (source === 'cell' && e.key === 'Tab') {
      e.preventDefault();
      commitEdit(e.shiftKey ? 'left' : 'right');
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setEditing(false);
      setAcDismissed(false);
      setHelperDismissed(false);
      pointedRefSpanRef.current = null;
      pointingNavActiveRef.current = false;
      requestAnimationFrame(() => gridContainerRef.current?.focus());
    }
  };

  const handleGridKeyDown = (e: React.KeyboardEvent) => {
    if (editing) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) undoManagerRef.current?.redo();
      else undoManagerRef.current?.undo();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c') {
      const r1 = Math.min(selected.row, rangeEnd.row);
      const r2 = Math.max(selected.row, rangeEnd.row);
      const c1 = Math.min(selected.col, rangeEnd.col);
      const c2 = Math.max(selected.col, rangeEnd.col);
      const matrix: string[][] = [];
      for (let r = r1; r <= r2; r++) {
        const line: string[] = [];
        for (let c = c1; c <= c2; c++) {
          line.push(formatCellValue(formulaEngine.evaluateCell(activeSheet.name, r, c), 'general'));
        }
        matrix.push(line);
      }
      navigator.clipboard?.writeText(serializeTsv(matrix)).catch(() => {});
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v' && canEdit) {
      navigator.clipboard?.readText().then((txt) => {
        const rows = parseTsv(txt);
        rows.forEach((row, dr) => {
          row.forEach((val, dc) => {
            setCellValue(selected.row + dr, selected.col + dc, val);
          });
        });
      }).catch(() => {});
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const base = e.shiftKey ? rangeEnd : selected;
      const next = { row: Math.min(activeSheet.rowCount - 1, base.row + 1), col: base.col };
      if (e.shiftKey) setRangeEnd(next);
      else { setSelected(next); setRangeEnd(next); }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const base = e.shiftKey ? rangeEnd : selected;
      const next = { row: Math.max(0, base.row - 1), col: base.col };
      if (e.shiftKey) setRangeEnd(next);
      else { setSelected(next); setRangeEnd(next); }
    } else if (e.key === 'ArrowRight' || e.key === 'Tab') {
      e.preventDefault();
      const base = e.shiftKey && e.key === 'ArrowRight' ? rangeEnd : selected;
      const delta = e.key === 'Tab' && e.shiftKey ? -1 : 1;
      const next = { row: base.row, col: Math.max(0, Math.min(activeSheet.colCount - 1, base.col + delta)) };
      if (e.shiftKey && e.key === 'ArrowRight') setRangeEnd(next);
      else { setSelected(next); setRangeEnd(next); }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const base = e.shiftKey ? rangeEnd : selected;
      const next = { row: base.row, col: Math.max(0, base.col - 1) };
      if (e.shiftKey) setRangeEnd(next);
      else { setSelected(next); setRangeEnd(next); }
    } else if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      startEditing();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (!canEdit) return;
      e.preventDefault();
      const r1 = Math.min(selected.row, rangeEnd.row);
      const r2 = Math.max(selected.row, rangeEnd.row);
      const c1 = Math.min(selected.col, rangeEnd.col);
      const c2 = Math.max(selected.col, rangeEnd.col);
      for (let r = r1; r <= r2; r++) {
        for (let c = c1; c <= c2; c++) setCellValue(r, c, '');
      }
    } else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey && canEdit) {
      e.preventDefault();
      startEditing(e.key);
    }
  };

  const sortActiveColumn = (asc: boolean) => {
    if (!canEdit) return;
    const proj = activeProjected;
    if (!proj) return;
    const col = selected.col;
    const hasMultiRowSel = Math.max(selected.row, rangeEnd.row) > Math.min(selected.row, rangeEnd.row);
    let minR: number;
    let maxR: number;

    if (hasMultiRowSel) {
      minR = Math.min(selected.row, rangeEnd.row);
      maxR = Math.max(selected.row, rangeEnd.row);
    } else {
      const populatedRows: number[] = [];
      for (const key of Object.keys(activeSheetCells)) {
        const [r] = key.split(':').map(Number);
        if (r >= (activeSheet.frozenRows || 0)) populatedRows.push(r);
      }
      const uniqueRows = Array.from(new Set(populatedRows)).sort((a, b) => a - b);
      if (uniqueRows.length < 2) return;
      minR = uniqueRows[0];
      maxR = uniqueRows[uniqueRows.length - 1];
      // Keep trailing summary row ("Total" / SUM formula) pinned below sorted data rows
      const lastLabel = (activeSheetCells[cellKey(maxR, 0)]?.value ?? '').trim().toLowerCase();
      if ((lastLabel === 'total' || lastLabel.startsWith('total ')) && maxR - minR >= 2) {
        maxR -= 1;
      }
    }

    const rowIndices = Array.from({ length: maxR - minR + 1 }, (_, i) => minR + i);
    const records = rowIndices.map((r) => {
      const rowId = proj.axis.rowIds[r];
      const sortVal = formulaEngine.evaluateCell(activeSheet.name, r, col);
      return { r, rowId, sortVal };
    });

    records.sort((a, b) => {
      const an = typeof a.sortVal === 'number' ? a.sortVal : NaN;
      const bn = typeof b.sortVal === 'number' ? b.sortVal : NaN;
      let cmp = 0;
      if (!Number.isNaN(an) && !Number.isNaN(bn)) cmp = an - bn;
      else cmp = String(a.sortVal ?? '').localeCompare(String(b.sortVal ?? ''));
      return asc ? cmp : -cmp;
    });

    reorderRowsInCRDT(ydoc, activeSheet.id, minR, records.map((rec) => rec.rowId));
  };

  const addSheet = () => {
    if (!canEdit) return;
    const id = `s_${uid('tab')}`;
    const name = `Sheet${sheets.length + 1}`;
    createSheetInCRDT(ydoc, {
      id,
      name,
      rowCount: 1000,
      colCount: 26,
      frozenRows: 0,
      frozenCols: 0,
      colWidths: {},
      rowHeights: {},
    });
    setActiveSheetId(id);
  };

  const renameSheet = (sheet: SheetMeta) => {
    if (!canEdit) return;
    setRenamingSheetId(sheet.id);
    setRenameDraft(sheet.name);
  };

  const commitRenameSheet = () => {
    if (!renamingSheetId) return;
    const trimmed = renameDraft.trim().slice(0, 31);
    if (trimmed) {
      updateSheetMeta(renamingSheetId, { name: trimmed });
    }
    setRenamingSheetId(null);
  };

  const duplicateSheet = (sheet: SheetMeta) => {
    if (!canEdit) return;
    const id = `s_${uid('tab')}`;
    const baseName = `${sheet.name} (2)`.slice(0, 31);
    const h = getSheetCRDTHandles(ydoc);
    const idx = h.sheetsArr.toArray().findIndex((s) => s.id === sheet.id);
    ydoc.transact(() => {
      const clone: SheetMeta = {
        ...sheet,
        id,
        name: baseName,
        hidden: false,
        colWidths: {},
        rowHeights: {},
      };
      h.sheetsArr.insert(idx >= 0 ? idx + 1 : h.sheetsArr.length, [clone]);
      // Clone CRDT axes, sparse cells, widths, heights, and style layers
      const srcR = h.rowOrderRoot.get(sheet.id);
      const srcC = h.colOrderRoot.get(sheet.id);
      const dstR = new Y.Array<string>();
      const dstC = new Y.Array<string>();
      if (srcR instanceof Y.Array) dstR.push(srcR.toArray());
      if (srcC instanceof Y.Array) dstC.push(srcC.toArray());
      h.rowOrderRoot.set(id, dstR);
      h.colOrderRoot.set(id, dstC);

      const copyMap = <T,>(root: Y.Map<Y.Map<T>>) => {
        const src = root.get(sheet.id);
        const dst = new Y.Map<T>();
        if (src instanceof Y.Map) src.forEach((v, k) => dst.set(k, v));
        root.set(id, dst);
      };
      copyMap(h.cellsRoot);
      copyMap(h.colStylesRoot);
      copyMap(h.rowStylesRoot);
      copyMap(h.colWidthsRoot);
      copyMap(h.rowHeightsRoot);
      copyMap(h.sheetStylesRoot);
    });
    setActiveSheetId(id);
  };

  const toggleHideSheet = (sheet: SheetMeta) => {
    if (!canEdit) return;
    const visibleSheets = sheets.filter((s) => !s.hidden);
    if (!sheet.hidden && visibleSheets.length <= 1) return;
    const nextHidden = !sheet.hidden;
    updateSheetMeta(sheet.id, { hidden: nextHidden });
    if (nextHidden && activeSheetId === sheet.id) {
      const fallback = visibleSheets.find((s) => s.id !== sheet.id);
      if (fallback) setActiveSheetId(fallback.id);
    }
  };

  const deleteSheet = (sheet: SheetMeta) => {
    if (!canEdit || sheets.length <= 1) return;
    const h = getSheetCRDTHandles(ydoc);
    const idx = h.sheetsArr.toArray().findIndex((s) => s.id === sheet.id);
    if (idx === -1) return;
    ydoc.transact(() => {
      h.sheetsArr.delete(idx, 1);
      h.cellsRoot.delete(sheet.id);
      h.rowOrderRoot.delete(sheet.id);
      h.colOrderRoot.delete(sheet.id);
      h.colStylesRoot.delete(sheet.id);
      h.rowStylesRoot.delete(sheet.id);
      h.colWidthsRoot.delete(sheet.id);
      h.rowHeightsRoot.delete(sheet.id);
      h.sheetStylesRoot.delete(sheet.id);
    });
    if (activeSheetId === sheet.id) {
      const remaining = sheets.filter((s) => s.id !== sheet.id);
      if (remaining[0]) setActiveSheetId(remaining[0].id);
    }
  };

  const resizeColumnsUniform = (cols: number[], width: number) => {
    if (!canEdit || cols.length === 0) return;
    const h = getSheetCRDTHandles(ydoc);
    ydoc.transact(() => {
      const cArr = ensureAxisArray(h.colOrderRoot, activeSheet.id, Math.max(activeSheet.colCount, ...cols.map((c) => c + 1)), deterministicColId);
      const cwMap = ensureYMap<number>(h.colWidthsRoot, activeSheet.id);
      for (const c of cols) {
        const cId = cArr.get(c);
        if (cId) cwMap.set(cId, width);
      }
    });
  };

  const resizeRowsUniform = (rows: number[], height: number) => {
    if (!canEdit || rows.length === 0) return;
    const h = getSheetCRDTHandles(ydoc);
    ydoc.transact(() => {
      const rArr = ensureAxisArray(h.rowOrderRoot, activeSheet.id, Math.max(activeSheet.rowCount, ...rows.map((r) => r + 1)), deterministicRowId);
      const rhMap = ensureYMap<number>(h.rowHeightsRoot, activeSheet.id);
      for (const r of rows) {
        const rId = rArr.get(r);
        if (rId) rhMap.set(rId, height);
      }
    });
  };

  const toggleMergeSelection = () => {
    if (!canEdit || !activeProjected) return;
    const existing = activeSheet.mergedCells ?? [];
    const exp = expandSelectionForMerges(selR1, selC1, selR2, selC2, mergeLookup);
    const toIdMerge = (r1: number, c1: number, r2: number, c2: number): SheetMergeIdRange | null => {
      const r1Id = activeProjected.axis.rowIds[r1];
      const r2Id = activeProjected.axis.rowIds[r2];
      const c1Id = activeProjected.axis.colIds[c1];
      const c2Id = activeProjected.axis.colIds[c2];
      if (!r1Id || !r2Id || !c1Id || !c2Id) return null;
      return { r1Id, c1Id, r2Id, c2Id };
    };
    const overlapsIdx = existing.findIndex((m) => {
      const nm = normalizeMergeRange(m);
      return !(nm.r2 < exp.r1 || nm.r1 > exp.r2 || nm.c2 < exp.c1 || nm.c1 > exp.c2);
    });
    if (overlapsIdx !== -1 && (selR1 === selR2 && selC1 === selC2 || (existing[overlapsIdx].r1 === exp.r1 && existing[overlapsIdx].r2 === exp.r2 && existing[overlapsIdx].c1 === exp.c1 && existing[overlapsIdx].c2 === exp.c2))) {
      const remaining = existing
        .filter((m) => {
          const nm = normalizeMergeRange(m);
          return nm.r2 < exp.r1 || nm.r1 > exp.r2 || nm.c2 < exp.c1 || nm.c1 > exp.c2;
        })
        .map((m) => toIdMerge(m.r1, m.c1, m.r2, m.c2))
        .filter((x): x is SheetMergeIdRange => x !== null);
      updateSheetMeta(activeSheet.id, { mergedCells: undefined, mergedCellsById: remaining });
      showSnackbar({ message: 'Unmerged cells.', tone: 'info' });
      return;
    }
    if (selR1 === selR2 && selC1 === selC2) return;
    const filtered = existing
      .filter((m) => {
        const nm = normalizeMergeRange(m);
        return nm.r2 < exp.r1 || nm.r1 > exp.r2 || nm.c2 < exp.c1 || nm.c1 > exp.c2;
      })
      .map((m) => toIdMerge(m.r1, m.c1, m.r2, m.c2))
      .filter((x): x is SheetMergeIdRange => x !== null);
    const nextIdMerge = toIdMerge(exp.r1, exp.c1, exp.r2, exp.c2);
    if (!nextIdMerge) return;
    updateSheetMeta(activeSheet.id, { mergedCells: undefined, mergedCellsById: [...filtered, nextIdMerge] });
    setSelected({ row: exp.r1, col: exp.c1 });
    setRangeEnd({ row: exp.r2, col: exp.c2 });
    showSnackbar({ message: 'Merged selected cells.', tone: 'success' });
    requestAnimationFrame(() => gridContainerRef.current?.focus());
  };

  const toggleProtectSelection = () => {
    if (!canEdit || !activeProjected) return;
    const existing = activeSheet.protectedRanges ?? [];
    const overlaps = existing.filter((pr) => {
      const rng = parseRange(pr.range.includes(':') ? pr.range : `${pr.range}:${pr.range}`);
      if (!rng) return false;
      return !(rng.r2 < selR1 || rng.r1 > selR2 || rng.c2 < selC1 || rng.c1 > selC2);
    });
    if (overlaps.length > 0) {
      const removeIds = new Set(overlaps.map((o) => o.id));
      updateSheetMeta(activeSheet.id, {
        protectedRanges: existing.filter((pr) => !removeIds.has(pr.id)),
      });
      showSnackbar({ message: 'Removed range protection.', tone: 'info' });
      return;
    }
    const newPr: ProtectedRange = {
      id: uid('prot'),
      range: selectionAddr,
      description: `Protected ${selectionAddr}`,
      r1Id: activeProjected.axis.rowIds[selR1],
      c1Id: activeProjected.axis.colIds[selC1],
      r2Id: activeProjected.axis.rowIds[selR2],
      c2Id: activeProjected.axis.colIds[selC2],
    };
    updateSheetMeta(activeSheet.id, { protectedRanges: [...existing, newPr] });
    showSnackbar({ message: `Protected ${selectionAddr}.`, tone: 'success' });
    requestAnimationFrame(() => gridContainerRef.current?.focus());
  };

  const insertRowAt = (targetRow: number) => {
    if (!canEdit) return;
    insertRowInCRDT(ydoc, activeSheet.id, targetRow);
  };

  const deleteRowAt = (targetRow: number) => {
    if (!canEdit) return;
    deleteRowInCRDT(ydoc, activeSheet.id, targetRow);
  };

  const copySelection = () => {
    const r1 = Math.min(selected.row, rangeEnd.row);
    const r2 = Math.max(selected.row, rangeEnd.row);
    const c1 = Math.min(selected.col, rangeEnd.col);
    const c2 = Math.max(selected.col, rangeEnd.col);
    const matrix: string[][] = [];
    const cells: { dr: number; dc: number; raw: string; evalStr: string; style?: CellStyle; note?: string }[] = [];
    for (let r = r1; r <= r2; r++) {
      const line: string[] = [];
      for (let c = c1; c <= c2; c++) {
        const evalStr = formatCellValue(getActiveEvalValue(r, c), 'general');
        const cellData = activeSheetCells[cellKey(r, c)];
        line.push(evalStr);
        cells.push({
          dr: r - r1,
          dc: c - c1,
          raw: cellData?.value ?? '',
          evalStr,
          style: cellData?.style ? { ...cellData.style } : undefined,
          note: cellData?.note,
        });
      }
      matrix.push(line);
    }
    const colWidths: number[] = [];
    for (let c = c1; c <= c2; c++) {
      colWidths.push(activeSheet.colWidths[c] ?? 116);
    }
    const conditionalRules = (activeSheet.conditionalRules ?? []).filter((cr) => {
      const rng = parseRange(cr.range.includes(':') ? cr.range : `${cr.range}:${cr.range}`);
      if (!rng) return false;
      return !(rng.r2 < r1 || rng.r1 > r2 || rng.c2 < c1 || rng.c1 > c2);
    });
    copiedRangeRef.current = { r1, c1, r2, c2, cells, colWidths, conditionalRules };
    if (activeCellData?.style) setCopiedStyle({ ...activeCellData.style });
    navigator.clipboard?.writeText(serializeTsv(matrix)).catch(() => {});
  };

  const clearSelection = () => {
    if (!canEdit) return;
    const r1 = Math.min(selected.row, rangeEnd.row);
    const r2 = Math.max(selected.row, rangeEnd.row);
    const c1 = Math.min(selected.col, rangeEnd.col);
    const c2 = Math.max(selected.col, rangeEnd.col);
    const h = getSheetCRDTHandles(ydoc);
    ydoc.transact(() => {
      const sm = h.cellsRoot.get(activeSheet.id);
      if (!(sm instanceof Y.Map)) return;
      const rArr = ensureAxisArray(h.rowOrderRoot, activeSheet.id, r2 + 1, deterministicRowId);
      const cArr = ensureAxisArray(h.colOrderRoot, activeSheet.id, c2 + 1, deterministicColId);
      for (let r = r1; r <= r2; r++) {
        const rId = rArr.get(r);
        for (let c = c1; c <= c2; c++) {
          const key = stableCellKey(rId, cArr.get(c));
          const existing = sm.get(key) as CellData | undefined;
          if (!existing) continue;
          if (!existing.style && !existing.note) sm.delete(key);
          else sm.set(key, { value: '', ...(existing.style ? { style: existing.style } : {}), ...(existing.note ? { note: existing.note } : {}) });
        }
      }
    });
  };

  const cutSelection = () => {
    copySelection();
    clearSelection();
  };

  const pasteSelection = () => {
    if (!canEdit) return;
    navigator.clipboard
      ?.readText()
      .then((txt) => {
        const rows = parseTsv(txt);
        ydoc.transact(() => {
          rows.forEach((row, dr) => {
            row.forEach((val, dc) => {
              setCellValue(selected.row + dr, selected.col + dc, val);
            });
          });
        });
      })
      .catch(() => {});
  };

  const jumpToNameBox = () => {
    setNameBoxEditing(false);
    const raw = nameBoxDraft.trim();
    if (!raw) return;
    if (raw.includes(':')) {
      const rng = parseRange(raw);
      if (rng) {
        setSelected({ row: Math.min(activeSheet.rowCount - 1, rng.r1), col: Math.min(activeSheet.colCount - 1, rng.c1) });
        setRangeEnd({ row: Math.min(activeSheet.rowCount - 1, rng.r2), col: Math.min(activeSheet.colCount - 1, rng.c2) });
      }
      return;
    }
    const addr = parseCellAddress(raw);
    if (addr) {
      const r = Math.min(activeSheet.rowCount - 1, Math.max(0, addr.row));
      const c = Math.min(activeSheet.colCount - 1, Math.max(0, addr.col));
      setSelected({ row: r, col: c });
      setRangeEnd({ row: r, col: c });
      scrollToCellRef.current?.(r, c);
    }
  };

  const commitAutoFill = (targetRow: number, targetCol: number) => {
    if (!canEdit) return;
    const r1 = Math.min(selected.row, rangeEnd.row);
    const r2 = Math.max(selected.row, rangeEnd.row);
    const c1 = Math.min(selected.col, rangeEnd.col);
    const c2 = Math.max(selected.col, rangeEnd.col);

    const rowDelta = targetRow > r2 ? targetRow - r2 : targetRow < r1 ? r1 - targetRow : 0;
    const colDelta = targetCol > c2 ? targetCol - c2 : targetCol < c1 ? c1 - targetCol : 0;
    if (rowDelta === 0 && colDelta === 0) return;

    const h = getSheetCRDTHandles(ydoc);
    ydoc.transact(() => {
      const sm = ensureYMap<unknown>(h.cellsRoot, activeSheet.id);
      const maxR = Math.max(r2, targetRow) + 1;
      const maxC = Math.max(c2, targetCol) + 1;
      const rArr = ensureAxisArray(h.rowOrderRoot, activeSheet.id, maxR, deterministicRowId);
      const cArr = ensureAxisArray(h.colOrderRoot, activeSheet.id, maxC, deterministicColId);

      if (rowDelta >= colDelta) {
        const direction = targetRow > r2 ? 'down' : 'up';
        const count = direction === 'down' ? targetRow - r2 : r1 - targetRow;
        for (let c = c1; c <= c2; c++) {
          const cId = cArr.get(c);
          const src: string[] = [];
          const srcStyles: (CellStyle | undefined)[] = [];
          for (let r = r1; r <= r2; r++) {
            // Read projected decompiled A1 formulas so shiftFormulaRefs preserves $ anchors cleanly
            const cell = activeSheetCells[cellKey(r, c)];
            src.push(cell?.value ?? '');
            srcStyles.push(cell?.style);
          }
          const filled = generateAutoFillValues(src, count, direction, 'row');
          filled.forEach((val, idx) => {
            const dstR = direction === 'down' ? r2 + 1 + idx : r1 - 1 - idx;
            const style = srcStyles[idx % srcStyles.length];
            const dstKey = stableCellKey(rArr.get(dstR), cId);
            sm.set(dstKey, {
              value: compileForStorage(val, activeSheet.id),
              ...(style ? { style } : {}),
            });
          });
        }
        setRangeEnd({ row: targetRow, col: c2 });
      } else {
        const direction = targetCol > c2 ? 'right' : 'left';
        const count = direction === 'right' ? targetCol - c2 : c1 - targetCol;
        for (let r = r1; r <= r2; r++) {
          const rId = rArr.get(r);
          const src: string[] = [];
          const srcStyles: (CellStyle | undefined)[] = [];
          for (let c = c1; c <= c2; c++) {
            const cell = activeSheetCells[cellKey(r, c)];
            src.push(cell?.value ?? '');
            srcStyles.push(cell?.style);
          }
          const filled = generateAutoFillValues(src, count, direction, 'col');
          filled.forEach((val, idx) => {
            const dstC = direction === 'right' ? c2 + 1 + idx : c1 - 1 - idx;
            const style = srcStyles[idx % srcStyles.length];
            const dstKey = stableCellKey(rId, cArr.get(dstC));
            sm.set(dstKey, {
              value: compileForStorage(val, activeSheet.id),
              ...(style ? { style } : {}),
            });
          });
        }
        setRangeEnd({ row: r2, col: targetCol });
      }
    });
  };

  const createChart = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    const chartsArr = ydoc.getArray<SheetChart>('charts');
    chartsArr.push([
      {
        id: uid('chart'),
        title: newChartTitle.trim() || 'Chart',
        type: newChartType,
        sheetId: activeSheet.id,
        labelRange: newChartLabels.trim(),
        valueRange: newChartValues.trim(),
        color: '#0F9D58',
      },
    ]);
    setChartModalOpen(false);
    setRightPanel('charts');
  };

  const updateChart = (id: string, patch: Partial<SheetChart>) => {
    if (!canEdit) return;
    const chartsArr = ydoc.getArray<SheetChart>('charts');
    const idx = chartsArr.toArray().findIndex((c) => c.id === id);
    if (idx === -1) return;
    ydoc.transact(() => {
      const cur = chartsArr.get(idx);
      chartsArr.delete(idx, 1);
      chartsArr.insert(idx, [{ ...cur, ...patch }]);
    });
  };

  const deleteChart = (id: string) => {
    if (!canEdit) return;
    const chartsArr = ydoc.getArray<SheetChart>('charts');
    const idx = chartsArr.toArray().findIndex((c) => c.id === id);
    if (idx !== -1) chartsArr.delete(idx, 1);
  };

  const handleInsertPivotSheet = (
    name: string,
    headers: string[],
    rows: (string | number)[][],
    totalsRow: (string | number)[],
  ) => {
    if (!canEdit) return;
    const id = `s_piv_${uid('tab')}`;
    const existingNames = new Set(sheets.map((s) => s.name));
    let sheetName = name.slice(0, 31);
    let suffix = 2;
    while (existingNames.has(sheetName)) {
      sheetName = `${name.slice(0, 27)} ${suffix++}`;
    }
    const h = getSheetCRDTHandles(ydoc);
    ydoc.transact(() => {
      createSheetInCRDT(ydoc, {
        id,
        name: sheetName,
        rowCount: Math.max(100, rows.length + 20),
        colCount: Math.max(26, headers.length + 4),
        frozenRows: 1,
        frozenCols: 0,
        colWidths: {},
        rowHeights: {},
      });
      const sm = ensureYMap<unknown>(h.cellsRoot, id);
      const rArr = h.rowOrderRoot.get(id)!;
      const cArr = h.colOrderRoot.get(id)!;
      headers.forEach((hd, c) => {
        sm.set(stableCellKey(rArr.get(0), cArr.get(c)), {
          value: String(hd),
          style: { bold: true, bg: '#E6F4EA', color: '#0D5524' },
        });
      });
      rows.forEach((row, ri) => {
        row.forEach((val, c) => {
          sm.set(stableCellKey(rArr.get(ri + 1), cArr.get(c)), { value: String(val) });
        });
      });
      totalsRow.forEach((val, c) => {
        sm.set(stableCellKey(rArr.get(rows.length + 1), cArr.get(c)), {
          value: String(val),
          style: { bold: true, bg: '#F8FAFD' },
        });
      });
    });
    setActiveSheetId(id);
    showSnackbar({ message: `Created pivot table in “${sheetName}”.`, tone: 'success' });
  };

  const handleAddNamedRange = (name: string, range: string) => {
    if (!canEdit) return;
    ydoc.getArray<SheetsNamedRange>('namedRanges').push([
      { id: uid('nr'), name, range, sheetId: activeSheet.id },
    ]);
  };

  const handleDeleteNamedRange = (id: string) => {
    if (!canEdit) return;
    const arr = ydoc.getArray<SheetsNamedRange>('namedRanges');
    const idx = arr.toArray().findIndex((nr) => nr.id === id);
    if (idx !== -1) arr.delete(idx, 1);
  };

  const handleAddNamedFunction = (fn: Omit<NamedFunction, 'id'>) => {
    if (!canEdit) return;
    ydoc.getArray<NamedFunction>('namedFunctions').push([{ ...fn, id: uid('nf') }]);
  };

  const handleDeleteNamedFunction = (id: string) => {
    if (!canEdit) return;
    const arr = ydoc.getArray<NamedFunction>('namedFunctions');
    const idx = arr.toArray().findIndex((nf) => nf.id === id);
    if (idx !== -1) arr.delete(idx, 1);
  };

  const handleCreateFilterView = (
    name: string,
    col: number,
    operator: FilterView['criteria'][number]['operator'],
    value: string,
  ) => {
    const newView: FilterView = {
      id: uid('fv'),
      sheetId: activeSheet.id,
      name,
      criteria: [{ col, operator, value }],
    };
    setFilterViews((prev) => [...prev, newView]);
    setActiveFilterViewId(newView.id);
    showSnackbar({ message: `Private filter view “${name}” activated.`, tone: 'success' });
  };

  const handleDeleteFilterView = (id: string) => {
    setFilterViews((prev) => prev.filter((fv) => fv.id !== id));
    if (activeFilterViewId === id) setActiveFilterViewId(null);
  };

  const handleAddSlicer = (col: number, title: string) => {
    if (!canEdit) return;
    const next: SheetSlicer[] = [
      ...(activeSheet.slicers ?? []),
      { id: uid('slc'), sheetId: activeSheet.id, col, title, selectedValues: [] },
    ];
    updateSheetMeta(activeSheet.id, { slicers: next });
  };

  const handleUpdateSlicerValues = (id: string, selectedValues: string[]) => {
    const next = (activeSheet.slicers ?? []).map((s) => (s.id === id ? { ...s, selectedValues } : s));
    updateSheetMeta(activeSheet.id, { slicers: next });
  };

  const handleDeleteSlicer = (id: string) => {
    const next = (activeSheet.slicers ?? []).filter((s) => s.id !== id);
    updateSheetMeta(activeSheet.id, { slicers: next });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const imported = await importSheetFile(file);
    applyImportedSheets(imported);
  };

  // Conditional formatting is evaluated per visible cell inside SheetCanvasGrid.

  // Selection bounds
  const selR1 = Math.min(selected.row, rangeEnd.row);
  const selR2 = Math.max(selected.row, rangeEnd.row);
  const selC1 = Math.min(selected.col, rangeEnd.col);
  const selC2 = Math.max(selected.col, rangeEnd.col);

  const selectionAddr =
    selR1 === selR2 && selC1 === selC2
      ? addressFromRowCol(selected.row, selected.col)
      : `${addressFromRowCol(selR1, selC1)}:${addressFromRowCol(selR2, selC2)}`;

  useEffect(() => {
    if (!nameBoxEditing) setNameBoxDraft(selectionAddr);
  }, [selectionAddr, nameBoxEditing]);

  useEffect(() => {
    if (!allSheetsOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (allSheetsRef.current && !allSheetsRef.current.contains(e.target as Node)) {
        setAllSheetsOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [allSheetsOpen]);

  useEffect(() => {
    if (!statusMenuOpen && !wrapMenuOpen && !rotateMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (statusMenuRef.current && !statusMenuRef.current.contains(e.target as Node)) setStatusMenuOpen(false);
      if (wrapMenuRef.current && !wrapMenuRef.current.contains(e.target as Node)) setWrapMenuOpen(false);
      if (rotateMenuRef.current && !rotateMenuRef.current.contains(e.target as Node)) setRotateMenuOpen(false);
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [statusMenuOpen, wrapMenuOpen, rotateMenuOpen]);

  // Live colored formula references (localized when editing in non-US locale)
  const activeRawFormulaText = activeCellData?.value ?? '';
  const activeFormulaText = editing
    ? draftValue
    : activeRawFormulaText.startsWith('=')
      ? localizeFormula(activeRawFormulaText, viewSettings.locale)
      : activeRawFormulaText;
  const formulaRefs = useMemo(
    () => (activeFormulaText.startsWith('=') ? extractFormulaReferences(activeFormulaText) : []),
    [activeFormulaText]
  );

  const renderColoredFormula = (text: string) => {
    if (!text.startsWith('=') || formulaRefs.length === 0) return text;
    const parts: React.ReactNode[] = [];
    let cursor = 0;
    formulaRefs.forEach((span, idx) => {
      if (span.startIdx > cursor) {
        parts.push(<span key={`t-${idx}`} className="text-[#1F1F1F]">{text.slice(cursor, span.startIdx)}</span>);
      }
      parts.push(
        <span
          key={`r-${idx}`}
          style={{
            color: span.color,
            backgroundColor: `${span.color}14`,
            borderRadius: '3px',
          }}
        >
          {text.slice(span.startIdx, span.endIdx)}
        </span>
      );
      cursor = span.endIdx;
    });
    if (cursor < text.length) {
      parts.push(<span key="tail" className="text-[#1F1F1F]">{text.slice(cursor)}</span>);
    }
    return parts;
  };

  // Asynchronous chunked selection stats (Sum / Avg / Min / Max / Count) for smooth 60fps large selections
  useEffect(() => {
    if (selR1 === selR2 && selC1 === selC2) {
      setAsyncStats(null);
      return;
    }
    let cancelled = false;
    const acc = createStatsAccumulator();
    const sheetName = activeSheet.name;
    // Collect only populated cell coordinates inside selection bounds for O(populated) speed
    const keysToEval: [number, number][] = [];
    const totalCells = (selR2 - selR1 + 1) * (selC2 - selC1 + 1);
    if (totalCells <= 4000) {
      for (let r = selR1; r <= selR2; r++) {
        for (let c = selC1; c <= selC2; c++) {
          if (activeSheetCells[cellKey(r, c)]?.value) keysToEval.push([r, c]);
        }
      }
    } else {
      for (const [k, cell] of Object.entries(activeSheetCells)) {
        if (!cell?.value) continue;
        const [rStr, cStr] = k.split(':');
        const r = Number(rStr);
        const c = Number(cStr);
        if (r >= selR1 && r <= selR2 && c >= selC1 && c <= selC2) {
          keysToEval.push([r, c]);
        }
      }
    }

    if (keysToEval.length === 0) {
      setAsyncStats(null);
      return;
    }

    let cursor = 0;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const CHUNK = 500;

    const processChunk = () => {
      if (cancelled) return;
      const limit = Math.min(keysToEval.length, cursor + CHUNK);
      for (; cursor < limit; cursor++) {
        const [r, c] = keysToEval[cursor];
        const v = formulaEngine.evaluateCell(sheetName, r, c);
        pushStatValue(acc, v);
      }
      if (cursor < keysToEval.length) {
        timerId = setTimeout(processChunk, 0);
      } else {
        setAsyncStats(finalizeStatsAccumulator(acc));
      }
    };

    timerId = setTimeout(processChunk, 0);
    return () => {
      cancelled = true;
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [selR1, selR2, selC1, selC2, activeSheetCells, formulaEngine, activeSheet.name]);

  const jumpToSheetCell = useCallback(
    (targetSheetId: string | undefined, row: number, col: number) => {
      if (targetSheetId && targetSheetId !== activeSheetId && sheets.some((s) => s.id === targetSheetId)) {
        setActiveSheetId(targetSheetId);
      }
      const targetSheet = sheets.find((s) => s.id === targetSheetId) ?? activeSheet;
      const safeRow = Math.min(Math.max(0, row), Math.max(0, targetSheet.rowCount - 1));
      const safeCol = Math.min(Math.max(0, col), Math.max(0, targetSheet.colCount - 1));
      setSelected({ row: safeRow, col: safeCol });
      setRangeEnd({ row: safeRow, col: safeCol });
      requestAnimationFrame(() => {
        scrollToCellRef.current?.(safeRow, safeCol);
      });
    },
    [activeSheet, activeSheetId, sheets]
  );

  const handleJumpToUser = useCallback(
    (target: AwarenessUser) => {
      const sel = target.selection;
      if (!sel?.cell) return;
      const parsed = parseCellAddress(sel.cell);
      if (!parsed) return;
      jumpToSheetCell(sel.sheetId, parsed.row, parsed.col);
    },
    [jumpToSheetCell]
  );

  const handleJumpToAnchor = useCallback(
    (thread: CommentThread) => {
      const anchor = thread.anchor;
      if (anchor?.kind === 'sheet') {
        const projSheet = workbookProjRef.current?.byId[anchor.sheetId];
        const rFromId = projSheet?.axis.rowIndexById.get(anchor.rowId);
        const cFromId = projSheet?.axis.colIndexById.get(anchor.colId);
        if (rFromId !== undefined && cFromId !== undefined) {
          jumpToSheetCell(anchor.sheetId, rFromId, cFromId);
          return;
        }
        const rowFromId = anchor.rowId.startsWith('row:') ? Number(anchor.rowId.slice(4)) : NaN;
        const colFromId = anchor.colId.startsWith('col:') ? Number(anchor.colId.slice(4)) : NaN;
        if (Number.isFinite(rowFromId) && Number.isFinite(colFromId)) {
          jumpToSheetCell(anchor.sheetId, rowFromId, colFromId);
          return;
        }
        if (anchor.fallbackCell) {
          const parsed = parseCellAddress(anchor.fallbackCell);
          if (parsed) {
            jumpToSheetCell(anchor.sheetId, parsed.row, parsed.col);
            return;
          }
        }
      }
      if (thread.anchorRef) {
        const parts = thread.anchorRef.split('!');
        const sheetName = parts.length > 1 ? parts[0] : undefined;
        const cellPart = parts.length > 1 ? parts[1] : parts[0];
        const parsed = parseCellAddress(cellPart);
        if (parsed) {
          const matchedSheet = sheetName ? sheets.find((s) => s.name === sheetName) : undefined;
          jumpToSheetCell(matchedSheet?.id, parsed.row, parsed.col);
        }
      }
    },
    [jumpToSheetCell, sheets]
  );

  const activeCellAnchorObject: CommentAnchor = useMemo(
    () => ({
      kind: 'sheet',
      sheetId: activeSheet.id,
      rowId: activeProjected?.axis.rowIds[selected.row] ?? `row:${selected.row}`,
      colId: activeProjected?.axis.colIds[selected.col] ?? `col:${selected.col}`,
      fallbackCell: addressFromRowCol(selected.row, selected.col),
    }),
    [activeSheet.id, activeProjected, selected.row, selected.col]
  );

  // Virtualization offsets & windowing are handled in O(log N) by FenwickAxis inside SheetCanvasGrid.

  useEffect(() => {
    try {
      localStorage.setItem(SHEETS_PREFS_KEY, JSON.stringify(viewSettings));
    } catch {
      // ignore storage errors
    }
  }, [viewSettings]);

  const updateViewSettings = useCallback((patch: Partial<SheetsViewSettings>) => {
    setViewSettings((prev) => ({ ...prev, ...patch }));
    const sharedKeys: (keyof SheetsViewSettings)[] = [
      'locale',
      'timezone',
      'recalcMode',
      'iterativeCalc',
      'maxIterations',
      'convergenceThreshold',
    ];
    if (canEdit && sharedKeys.some((k) => k in patch)) {
      const wbSettings = ydoc.getMap<unknown>('workbookSettings');
      ydoc.transact(() => {
        for (const k of sharedKeys) {
          if (k in patch && patch[k] !== undefined) {
            wbSettings.set(k, patch[k]);
          }
        }
      });
    }
  }, [canEdit, ydoc]);

  const insertColAt = (targetCol: number) => {
    if (!canEdit) return;
    insertColInCRDT(ydoc, activeSheet.id, targetCol);
  };

  const deleteColAt = (targetCol: number) => {
    if (!canEdit) return;
    deleteColInCRDT(ydoc, activeSheet.id, targetCol);
  };

  const clearSelectionFormatting = () => {
    if (!canEdit) return;
    const isFullCol = selR1 === 0 && selR2 >= activeSheet.rowCount - 1;
    const isFullRow = !isFullCol && selC1 === 0 && selC2 >= activeSheet.colCount - 1;
    const h = getSheetCRDTHandles(ydoc);
    ydoc.transact(() => {
      const sm = h.cellsRoot.get(activeSheet.id);
      const rArr = ensureAxisArray(h.rowOrderRoot, activeSheet.id, selR2 + 1, deterministicRowId);
      const cArr = ensureAxisArray(h.colOrderRoot, activeSheet.id, selC2 + 1, deterministicColId);
      if (isFullCol) {
        const csMap = h.colStylesRoot.get(activeSheet.id);
        for (let c = selC1; c <= selC2; c++) csMap?.delete(cArr.get(c));
      } else if (isFullRow) {
        const rsMap = h.rowStylesRoot.get(activeSheet.id);
        for (let r = selR1; r <= selR2; r++) rsMap?.delete(rArr.get(r));
      }
      if (!(sm instanceof Y.Map)) return;
      if (isFullCol || isFullRow) {
        const targets = new Set<string>();
        if (isFullCol) for (let c = selC1; c <= selC2; c++) targets.add(cArr.get(c));
        else for (let r = selR1; r <= selR2; r++) targets.add(rArr.get(r));
        sm.forEach((rawVal, key) => {
          const parsed = parseStableCellKey(key);
          if (!parsed) return;
          if ((isFullCol && targets.has(parsed.colId)) || (isFullRow && targets.has(parsed.rowId))) {
            const cur = rawVal as CellData | undefined;
            if (cur?.style) sm.set(key, { value: cur.value, ...(cur.note ? { note: cur.note } : {}) });
          }
        });
      } else {
        for (let r = selR1; r <= selR2; r++) {
          const rId = rArr.get(r);
          for (let c = selC1; c <= selC2; c++) {
            const key = stableCellKey(rId, cArr.get(c));
            const cur = sm.get(key) as CellData | undefined;
            if (cur) sm.set(key, { value: cur.value, ...(cur.note ? { note: cur.note } : {}) });
          }
        }
      }
    });
  };

  const copySelectionWithStyle = () => {
    copySelection();
    if (activeCellData?.style) setCopiedStyle({ ...activeCellData.style });
  };

  const pasteValuesOnly = () => {
    if (!canEdit) return;
    navigator.clipboard
      ?.readText()
      .then((txt) => {
        const rows = parseTsv(txt);
        const h = getSheetCRDTHandles(ydoc);
        ydoc.transact(() => {
          const sm = ensureYMap<unknown>(h.cellsRoot, activeSheet.id);
          rows.forEach((row, dr) => {
            row.forEach((val, dc) => {
              const { key } = resolveStableKey(activeSheet.id, selected.row + dr, selected.col + dc);
              const existing = sm.get(key) as CellData | undefined;
              sm.set(key, {
                value: compileForStorage(val, activeSheet.id),
                ...(existing?.style ? { style: existing.style } : {}),
                ...(existing?.note ? { note: existing.note } : {}),
              });
            });
          });
        });
      })
      .catch(() => showSnackbar({ message: 'Clipboard blocked by browser.', tone: 'info' }));
  };

  const handlePasteSpecial = (mode: PasteSpecialMode) => {
    if (!canEdit) return;
    const snap = copiedRangeRef.current;
    if (mode === 'values') {
      if (snap) {
        const h = getSheetCRDTHandles(ydoc);
        ydoc.transact(() => {
          const sm = ensureYMap<unknown>(h.cellsRoot, activeSheet.id);
          snap.cells.forEach((cell) => {
            const { key } = resolveStableKey(activeSheet.id, selected.row + cell.dr, selected.col + cell.dc);
            const cur = sm.get(key) as CellData | undefined;
            sm.set(key, {
              value: cell.evalStr,
              ...(cur?.style ? { style: cur.style } : {}),
              ...(cur?.note ? { note: cur.note } : {}),
            });
          });
        });
        showSnackbar({ message: 'Pasted values only.', tone: 'success' });
      } else {
        pasteValuesOnly();
      }
      return;
    }
    if (mode === 'format') {
      if (snap) {
        const h = getSheetCRDTHandles(ydoc);
        ydoc.transact(() => {
          const sm = ensureYMap<unknown>(h.cellsRoot, activeSheet.id);
          snap.cells.forEach((cell) => {
            if (!cell.style) return;
            const { key } = resolveStableKey(activeSheet.id, selected.row + cell.dr, selected.col + cell.dc);
            const cur = (sm.get(key) as CellData | undefined) ?? { value: '' };
            sm.set(key, { ...cur, style: { ...cell.style } });
          });
        });
        showSnackbar({ message: 'Pasted formatting only.', tone: 'success' });
      } else if (copiedStyle) {
        applyStyleToSelection(copiedStyle);
      } else {
        showSnackbar({ message: 'Copy a styled cell first.', tone: 'info' });
      }
      return;
    }
    if (mode === 'formula') {
      if (!snap) {
        pasteSelection();
        return;
      }
      const h = getSheetCRDTHandles(ydoc);
      ydoc.transact(() => {
        const sm = ensureYMap<unknown>(h.cellsRoot, activeSheet.id);
        snap.cells.forEach((cell) => {
          const { key } = resolveStableKey(activeSheet.id, selected.row + cell.dr, selected.col + cell.dc);
          const cur = sm.get(key) as CellData | undefined;
          sm.set(key, {
            value: compileForStorage(cell.raw, activeSheet.id),
            ...(cur?.style ? { style: cur.style } : {}),
            ...(cur?.note ? { note: cur.note } : {}),
          });
        });
      });
      showSnackbar({ message: 'Pasted formulas only.', tone: 'success' });
      return;
    }
    if (mode === 'conditional') {
      if (!snap || snap.conditionalRules.length === 0) {
        showSnackbar({ message: 'No conditional formatting rules in copied range.', tone: 'info' });
        return;
      }
      const cloned: ConditionalRule[] = snap.conditionalRules.map((rule) => ({
        ...rule,
        id: uid('cf'),
        range: selectionAddr,
        r1Id: activeProjected?.axis.rowIds[selR1],
        c1Id: activeProjected?.axis.colIds[selC1],
        r2Id: activeProjected?.axis.rowIds[selR2],
        c2Id: activeProjected?.axis.colIds[selC2],
      }));
      updateSheetMeta(activeSheet.id, {
        conditionalRules: [...(activeSheet.conditionalRules ?? []), ...cloned],
      });
      showSnackbar({ message: 'Pasted conditional formatting.', tone: 'success' });
      return;
    }
    if (mode === 'validation') {
      if (!snap) {
        showSnackbar({ message: 'Copy cells with validation first.', tone: 'info' });
        return;
      }
      const h = getSheetCRDTHandles(ydoc);
      ydoc.transact(() => {
        const sm = ensureYMap<unknown>(h.cellsRoot, activeSheet.id);
        snap.cells.forEach((cell) => {
          if (!cell.style?.validation) return;
          const { key } = resolveStableKey(activeSheet.id, selected.row + cell.dr, selected.col + cell.dc);
          const cur = (sm.get(key) as CellData | undefined) ?? { value: '' };
          sm.set(key, {
            ...cur,
            style: { ...cur.style, validation: [...cell.style.validation] },
          });
        });
      });
      showSnackbar({ message: 'Pasted data validation.', tone: 'success' });
      return;
    }
    if (mode === 'transpose') {
      if (snap) {
        ydoc.transact(() => {
          snap.cells.forEach((cell) => {
            setCellValue(selected.row + cell.dc, selected.col + cell.dr, cell.raw || cell.evalStr);
          });
        });
        showSnackbar({ message: 'Pasted transposed.', tone: 'success' });
      } else {
        navigator.clipboard
          ?.readText()
          .then((txt) => {
            const rows = parseTsv(txt);
            ydoc.transact(() => {
              rows.forEach((row, dr) => {
                row.forEach((val, dc) => {
                  setCellValue(selected.row + dc, selected.col + dr, val);
                });
              });
            });
          })
          .catch(() => showSnackbar({ message: 'Clipboard blocked by browser.', tone: 'info' }));
      }
      return;
    }
    if (mode === 'colWidths') {
      if (!snap || snap.colWidths.length === 0) {
        showSnackbar({ message: 'Copy columns first.', tone: 'info' });
        return;
      }
      const h = getSheetCRDTHandles(ydoc);
      ydoc.transact(() => {
        const cArr = ensureAxisArray(h.colOrderRoot, activeSheet.id, selected.col + snap.colWidths.length, deterministicColId);
        const cwMap = ensureYMap<number>(h.colWidthsRoot, activeSheet.id);
        snap.colWidths.forEach((w, offset) => {
          const cId = cArr.get(selected.col + offset);
          if (cId) cwMap.set(cId, w);
        });
      });
      showSnackbar({ message: 'Pasted column widths.', tone: 'success' });
      return;
    }
    if (mode === 'exceptBorders') {
      if (!snap) {
        pasteSelection();
        return;
      }
      const h = getSheetCRDTHandles(ydoc);
      ydoc.transact(() => {
        const sm = ensureYMap<unknown>(h.cellsRoot, activeSheet.id);
        snap.cells.forEach((cell) => {
          const { key } = resolveStableKey(activeSheet.id, selected.row + cell.dr, selected.col + cell.dc);
          const cur = (sm.get(key) as CellData | undefined) ?? { value: '' };
          const styleNoBorders: CellStyle = cell.style ? { ...cell.style } : {};
          delete styleNoBorders.border;
          delete styleNoBorders.borders;
          sm.set(key, {
            value: compileForStorage(cell.raw, activeSheet.id),
            style: {
              ...styleNoBorders,
              ...(cur.style?.border !== undefined ? { border: cur.style.border } : {}),
              ...(cur.style?.borders ? { borders: cur.style.borders } : {}),
            },
            ...(cell.note ? { note: cell.note } : cur.note ? { note: cur.note } : {}),
          });
        });
      });
      showSnackbar({ message: 'Pasted all except borders.', tone: 'success' });
    }
  };

  const insertPrebuiltTable = (kind: 'tracker' | 'budget' | 'roster') => {
    if (!canEdit) return;
    const data: Record<typeof kind, string[][]> = {
      tracker: [
        ['Task', 'Owner', 'Status', 'Due', 'Priority'],
        ['Finalize layout', user.name, 'Done', 'Q1 W2', 'High'],
        ['Sync validation', user.name, 'In Progress', 'Q1 W3', 'Medium'],
        ['Release review', 'Team', 'Planned', 'Q1 W4', 'High'],
      ],
      budget: [
        ['Category', 'Planned', 'Actual', 'Variance'],
        ['Infrastructure', '1200', '1140', '=B2-C2'],
        ['Design', '850', '920', '=B3-C3'],
        ['Marketing', '2400', '2150', '=B4-C4'],
        ['Total', '=SUM(B2:B4)', '=SUM(C2:C4)', '=SUM(D2:D4)'],
      ],
      roster: [
        ['Name', 'Role', 'Department', 'Status'],
        [user.name, 'Lead', 'Product', 'Active'],
        ['Alex Rivera', 'Engineer', 'Platform', 'Active'],
        ['Samira Chen', 'Designer', 'Design', 'Active'],
      ],
    };
    const rows = data[kind];
    const h = getSheetCRDTHandles(ydoc);
    ydoc.transact(() => {
      const sm = ensureYMap<unknown>(h.cellsRoot, activeSheet.id);
      rows.forEach((row, dr) => {
        row.forEach((val, dc) => {
          const r = selected.row + dr;
          const c = selected.col + dc;
          const { key } = resolveStableKey(activeSheet.id, r, c);
          const stored = compileForStorage(val, activeSheet.id);
          const cur = sm.get(key) as CellData | undefined;
          sm.set(key, {
            value: stored,
            style: dr === 0 ? { ...cur?.style, bold: true, bg: '#E6F4EA', color: '#0D5524' } : cur?.style,
          });
        });
      });
    });
    showSnackbar({ message: 'Inserted prebuilt table.', tone: 'success' });
  };

  const removeDuplicateRows = () => {
    if (!canEdit || !activeProjected) return;
    const rowsMap = new Map<number, Map<number, CellData>>();
    let maxCol = 0;
    for (const [k, cell] of Object.entries(activeSheetCells)) {
      const [r, c] = k.split(':').map(Number);
      if (!rowsMap.has(r)) rowsMap.set(r, new Map());
      rowsMap.get(r)!.set(c, cell);
      if (c > maxCol) maxCol = c;
    }
    const seen = new Set<string>();
    const dupRowIndices: number[] = [];
    Array.from(rowsMap.keys()).sort((a, b) => a - b).forEach((r) => {
      const cols = rowsMap.get(r)!;
      const sig = Array.from({ length: maxCol + 1 }, (_, c) => (cols.get(c)?.value ?? '').trim()).join('\x1f');
      if (seen.has(sig)) dupRowIndices.push(r);
      else seen.add(sig);
    });
    if (dupRowIndices.length > 0) {
      // Delete bottom-up so indices remain valid
      ydoc.transact(() => {
        for (let i = dupRowIndices.length - 1; i >= 0; i--) {
          deleteRowInCRDT(ydoc, activeSheet.id, dupRowIndices[i]);
        }
      });
    }
    showSnackbar({
      message: dupRowIndices.length > 0 ? `Removed ${dupRowIndices.length} duplicate row(s).` : 'No duplicate rows found.',
      tone: 'info',
    });
  };

  const trimWhitespaceInSheet = () => {
    if (!canEdit) return;
    const h = getSheetCRDTHandles(ydoc);
    const sm = h.cellsRoot.get(activeSheet.id);
    if (!(sm instanceof Y.Map)) return;
    let changed = 0;
    ydoc.transact(() => {
      sm.forEach((v, k) => {
        const cur = v as CellData;
        if (typeof cur?.value === 'string' && !cur.value.startsWith('=')) {
          const nextVal = cur.value.trim().replace(/\s{2,}/g, ' ');
          if (nextVal !== cur.value) {
            sm.set(k, { ...cur, value: nextVal });
            changed += 1;
          }
        }
      });
    });
    showSnackbar({ message: changed > 0 ? `Trimmed whitespace in ${changed} cell(s).` : 'No extra whitespace found.', tone: 'info' });
  };

  const splitSelectedColumn = (delimiter: string) => {
    if (!canEdit) return;
    ydoc.transact(() => {
      for (let r = selR1; r <= selR2; r++) {
        const cur = activeSheetCells[cellKey(r, selC1)]?.value ?? '';
        if (!cur || cur.startsWith('=')) continue;
        const parts = cur.split(delimiter).map((p) => p.trim());
        if (parts.length > 1) {
          parts.forEach((part, offset) => setCellValue(r, selC1 + offset, part));
        }
      }
    });
    showSnackbar({ message: 'Split text into columns.', tone: 'success' });
  };

  // O(1) Alternating color bands stored in sheetStyles (creates ZERO cell entries!)
  const toggleAlternatingColors = () => {
    if (!canEdit || !activeProjected) return;
    const maxR = selR2 > selR1 ? selR2 : Math.min(activeSheet.rowCount - 1, Math.max(selR1 + 9, 9));
    const maxC = selC2 > selC1 ? selC2 : Math.min(activeSheet.colCount - 1, Math.max(selC1 + 4, 4));
    const h = getSheetCRDTHandles(ydoc);

    ydoc.transact(() => {
      const rArr = ensureAxisArray(h.rowOrderRoot, activeSheet.id, maxR + 1, deterministicRowId);
      const cArr = ensureAxisArray(h.colOrderRoot, activeSheet.id, maxC + 1, deterministicColId);
      const ssMap = ensureYMap<unknown>(h.sheetStylesRoot, activeSheet.id);
      const existing = Array.isArray(ssMap.get('alternatingBands'))
        ? (ssMap.get('alternatingBands') as AlternatingColorBand[])
        : [];

      const overlaps = existing.filter((b) => {
        const bounds = resolveAlternatingBandBounds(b, activeProjected.axis.rowIndexById, activeProjected.axis.colIndexById);
        if (!bounds) return false;
        return !(bounds.r2 < selR1 || bounds.r1 > maxR || bounds.c2 < selC1 || bounds.c1 > maxC);
      });

      if (overlaps.length > 0) {
        const removeIds = new Set(overlaps.map((o) => o.id));
        ssMap.set('alternatingBands', existing.filter((b) => !removeIds.has(b.id)));
        showSnackbar({ message: 'Removed alternating colors.', tone: 'info' });
        return;
      }

      const newBand: AlternatingColorBand = {
        id: uid('band'),
        r1Id: rArr.get(selR1),
        c1Id: cArr.get(selC1),
        r2Id: rArr.get(maxR),
        c2Id: cArr.get(maxC),
        headerBg: '#E6F4EA',
        headerColor: '#0D5524',
        headerBold: true,
        oddBg: '#F8FAFD',
        evenBg: '#FFFFFF',
      };
      ssMap.set('alternatingBands', [...existing, newBand]);
      showSnackbar({ message: 'Applied alternating colors.', tone: 'success' });
    });
    if (!editing) requestAnimationFrame(() => gridContainerRef.current?.focus());
  };

  const handleAddConditionalRule = (rule: Omit<ConditionalRule, 'id'>) => {
    if (!canEdit || !activeProjected) return;
    const rng = parseRange(rule.range.includes(':') ? rule.range : `${rule.range}:${rule.range}`);
    const newRule: ConditionalRule = {
      ...rule,
      id: uid('cf'),
      ...(rng
        ? {
            r1Id: activeProjected.axis.rowIds[rng.r1],
            c1Id: activeProjected.axis.colIds[rng.c1],
            r2Id: activeProjected.axis.rowIds[rng.r2],
            c2Id: activeProjected.axis.colIds[rng.c2],
          }
        : {}),
    };
    const next = [...(activeSheet.conditionalRules ?? []), newRule];
    updateSheetMeta(activeSheet.id, { conditionalRules: next });
  };

  const handleDeleteConditionalRule = (id: string) => {
    if (!canEdit) return;
    const next = (activeSheet.conditionalRules ?? []).filter((r) => r.id !== id);
    updateSheetMeta(activeSheet.id, { conditionalRules: next });
  };

  const handleApplyValidation = (options: string[]) => {
    if (!canEdit) return;
    applyStyleToSelection({ validation: options.length > 0 ? options : undefined });
    showSnackbar({ message: options.length > 0 ? 'Dropdown validation applied.' : 'Validation removed.', tone: 'success' });
  };

  const handleFindReplace = (find: string, replace: string, replaceAll: boolean) => {
    const q = find.toLowerCase();
    const h = getSheetCRDTHandles(ydoc);
    const sm = h.cellsRoot.get(activeSheet.id);
    if (!(sm instanceof Y.Map)) return 0;
    let matches = 0;
    let firstMatch: { r: number; c: number } | null = null;
    const updates: [number, number, string][] = [];
    for (const [k, cur] of Object.entries(activeSheetCells)) {
      if (typeof cur?.value === 'string' && cur.value.toLowerCase().includes(q)) {
        matches += 1;
        const [r, c] = k.split(':').map(Number);
        if (!firstMatch) firstMatch = { r, c };
        if (replaceAll && canEdit) {
          const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          updates.push([r, c, cur.value.replace(new RegExp(escaped, 'gi'), replace)]);
        }
      }
    }
    if (updates.length > 0) {
      ydoc.transact(() => {
        updates.forEach(([r, c, val]) => {
          const { key } = resolveStableKey(activeSheet.id, r, c);
          const existing = sm.get(key) as CellData | undefined;
          sm.set(key, {
            ...existing,
            value: compileForStorage(val, activeSheet.id),
          });
        });
      });
    }
    if (firstMatch) {
      setSelected({ row: (firstMatch as { r: number; c: number }).r, col: (firstMatch as { r: number; c: number }).c });
      setRangeEnd({ row: (firstMatch as { r: number; c: number }).r, col: (firstMatch as { r: number; c: number }).c });
    }
    return matches;
  };

  const handleRunMacro = (macro: 'header' | 'sample' | 'cleanup') => {
    if (macro === 'header') {
      const h = getSheetCRDTHandles(ydoc);
      ydoc.transact(() => {
        const sm = ensureYMap<unknown>(h.cellsRoot, activeSheet.id);
        for (let c = 0; c < Math.min(activeSheet.colCount, 12); c++) {
          const { key } = resolveStableKey(activeSheet.id, selected.row, c);
          const cur = (sm.get(key) as CellData | undefined) ?? { value: '' };
          if (cur.value) sm.set(key, { ...cur, style: { ...cur.style, bold: true, bg: '#E6F4EA', color: '#0D5524' } });
        }
      });
      showSnackbar({ message: 'Formatted header row.', tone: 'success' });
    } else if (macro === 'sample') {
      insertPrebuiltTable('budget');
    } else {
      trimWhitespaceInSheet();
    }
    if (isRecordingMacro) {
      setRecordedActions((prev) => [...prev.slice(-99), { kind: 'runMacro', name: macro, ts: Date.now() }]);
    }
  };

  const handleCreateNewSheetFile = useCallback(async () => {
    try {
      const res = await apiFetch('/api/docs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'sheet', title: 'Untitled spreadsheet', ownerName: user.name, ownerEmail: user.email }),
      });
      if (res.ok) {
        const data = (await res.json()) as { doc: DocMeta };
        onNavigate(`/sheets/${data.doc.id}`);
      }
    } catch {
      showSnackbar({ message: 'Could not create spreadsheet.', tone: 'error' });
    }
  }, [user.name, user.email, onNavigate, showSnackbar]);

  const handleConfirmSheetDelete = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/docs/${encodeURIComponent(meta.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      });
      if (res.ok) {
        showSnackbar({ message: `Moved “${meta.title}” to Trash.`, tone: 'info' });
        onNavigate('/sheets');
      }
    } catch {
      showSnackbar({ message: 'Could not move spreadsheet to Trash.', tone: 'error' });
    }
  }, [meta.id, meta.title, onNavigate, showSnackbar]);

  const spellIssues = useMemo(() => {
    const issues: { addr: string; word: string; suggestion: string }[] = [];
    for (const [key, cell] of Object.entries(activeSheetCells)) {
      const val = cell?.value ?? '';
      if (!val || val.startsWith('=')) continue;
      for (const word of val.split(/\s+/)) {
        const clean = word.replace(/[^a-zA-Z]/g, '').toLowerCase();
        if (COMMON_TYPOS[clean]) {
          const [r, c] = key.split(':').map(Number);
          issues.push({ addr: addressFromRowCol(r, c), word: clean, suggestion: COMMON_TYPOS[clean] });
        }
      }
    }
    return issues.slice(0, 20);
  }, [activeSheetCells]);

  const handleApplySpellFix = (addr: string, fromWord: string, toWord: string) => {
    const pos = parseCellAddress(addr);
    if (!pos) return;
    const cur = activeSheetCells[cellKey(pos.row, pos.col)]?.value ?? '';
    setCellValue(pos.row, pos.col, cur.replace(new RegExp(`\\b${fromWord}\\b`, 'gi'), toWord));
  };

  // Global Sheets top-bar keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.shiftKey && !e.altKey && (e.key === 'h' || e.key === 'H')) {
        e.preventDefault();
        setActiveDialog('findReplace');
      } else if (mod && e.key === '\\') {
        e.preventDefault();
        clearSelectionFormatting();
      } else if (e.shiftKey && e.key === 'F11') {
        e.preventDefault();
        addSheet();
      } else if (mod && e.altKey && (e.key === 'm' || e.key === 'M')) {
        e.preventDefault();
        toggleRightPanel('comments');
      } else if (e.shiftKey && e.key === 'F2') {
        e.preventDefault();
        setNoteDraft(activeCellData?.note ?? '');
        setNoteModalOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, selR1, selR2, selC1, selC2, activeSheet.id, activeCellData?.note]);

  const coreActions = useMemo<EditorCoreActions>(
    () => ({
      onNewFile: () => void handleCreateNewSheetFile(),
      onOpenImport: () => fileInputRef.current?.click(),
      onUndo: () => undoManagerRef.current?.undo(),
      onRedo: () => undoManagerRef.current?.redo(),
      onCut: cutSelection,
      onCopy: copySelectionWithStyle,
      onPaste: pasteSelection,
      onPastePlain: pasteValuesOnly,
      onFindReplace: () => setActiveDialog('findReplace'),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [handleCreateNewSheetFile, selR1, selR2, selC1, selC2, activeSheet.id, canEdit]
  );

  const actions = useMemo(
    () =>
      buildSheetsActions({
        meta,
        sheets,
        activeSheet,
        rawBySheetName,
        selectedRow: selected.row,
        selectedCol: selected.col,
        settings: viewSettings,
        userName: user.name,
        t,
        onNavigate,
        onUpdateSettings: updateViewSettings,
        onUpdateSheetMeta: updateSheetMeta,
        onOpenDialog: setActiveDialog,
        onOpenComments: () => toggleRightPanel('comments'),
        onOpenNote: () => {
          setNoteDraft(activeCellData?.note ?? '');
          setNoteModalOpen(true);
        },
        onOpenCharts: () => toggleRightPanel('charts'),
        onOpenChartModal: () => setChartModalOpen(true),
        onOpenPivot: () => toggleRightPanel('pivot'),
        onOpenColumnStats: () => toggleRightPanel('stats'),
        onOpenSlicers: () => toggleRightPanel('slicers'),
        onPasteSpecial: handlePasteSpecial,
        onClearValues: clearSelection,
        onClearFormatting: clearSelectionFormatting,
        onDeleteRow: deleteRowAt,
        onDeleteCol: deleteColAt,
        onInsertRowAbove: () => insertRowAt(selected.row),
        onInsertRowBelow: () => insertRowAt(selected.row + 1),
        onInsertColLeft: () => insertColAt(selected.col),
        onInsertColRight: () => insertColAt(selected.col + 1),
        onAddSheetTab: addSheet,
        onInsertPrebuiltTable: insertPrebuiltTable,
        onInsertFormula: (fn) => {
          setDraftValue(`=${fn}(`);
          setEditing(true);
          editingSourceRef.current = 'bar';
          setTimeout(() => formulaBarRef.current?.focus(), 20);
        },
        onInsertCheckbox: () => setCellValue(selected.row, selected.col, '☐ '),
        onInsertSmartChip: (val) => setCellValue(selected.row, selected.col, val),
        onApplyStyle: applyStyleToSelection,
        onSortColumn: sortActiveColumn,
        onRemoveDuplicates: removeDuplicateRows,
        onTrimWhitespace: trimWhitespaceInSheet,
        onToggleAlternatingColors: toggleAlternatingColors,
        onRunMacro: handleRunMacro,
        onOpenAutomation: (tab) => {
          setAutomationTab(tab);
          setAutomationOpen(true);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, meta, sheets, activeSheet, rawBySheetName, canEdit, selected.row, selected.col, viewSettings, user.name]
  );

  const openCommentsCount = threads.filter((th) => th.status === 'open').length;

  const cellContextItems = useMemo<ContextMenuItem[]>(
    () => [
      { label: t('cut'), shortcut: 'Ctrl+X', icon: <Scissors className="w-4 h-4" />, disabled: !canEdit, onClick: cutSelection },
      { label: t('copy'), shortcut: 'Ctrl+C', icon: <Copy className="w-4 h-4" />, onClick: copySelection },
      { label: t('paste'), shortcut: 'Ctrl+V', icon: <ClipboardPaste className="w-4 h-4" />, disabled: !canEdit, onClick: pasteSelection },
      { label: t('sheetsInsertRowAbove'), icon: <ArrowUp className="w-4 h-4" />, disabled: !canEdit, dividerBefore: true, onClick: () => insertRowAt(selected.row) },
      { label: t('sheetsInsertRowBelow'), icon: <ArrowDown className="w-4 h-4" />, disabled: !canEdit, onClick: () => insertRowAt(selected.row + 1) },
      { label: t('sheetsDeleteRow'), icon: <Trash2 className="w-4 h-4" />, disabled: !canEdit, danger: true, onClick: () => deleteRowAt(selected.row) },
      { label: 'Merge / unmerge cells', icon: <Combine className="w-4 h-4" />, disabled: !canEdit, dividerBefore: true, onClick: toggleMergeSelection },
      { label: 'Add / edit note', icon: <StickyNote className="w-4 h-4" />, disabled: !canEdit, onClick: () => { setNoteDraft(activeCellData?.note ?? ''); setNoteModalOpen(true); } },
      { label: 'Protect / unprotect range', icon: <Lock className="w-4 h-4" />, disabled: !canEdit, onClick: toggleProtectSelection },
      { label: t('sheetsClearCells'), icon: <Eraser className="w-4 h-4" />, disabled: !canEdit, dividerBefore: true, onClick: clearSelection },
      { label: t('sheetsSortAsc'), icon: <ArrowUpDown className="w-4 h-4" />, disabled: !canEdit, onClick: () => sortActiveColumn(true) },
      { label: t('sheetsSortDesc'), icon: <ArrowUpDown className="w-4 h-4" />, disabled: !canEdit, onClick: () => sortActiveColumn(false) },
      { label: t('addComment'), icon: <MessageSquarePlus className="w-4 h-4" />, dividerBefore: true, onClick: () => toggleRightPanel('comments') },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, canEdit, selected.row, selR1, selR2, selC1, selC2, activeSheet.mergedCells, activeSheet.protectedRanges, activeCellData?.note]
  );

  const tabContextItems = useMemo<ContextMenuItem[]>(() => {
    const sh = tabCtxMenu.sheet;
    if (!sh) return [];
    const visibleCount = sheets.filter((s) => !s.hidden).length;
    return [
      { label: t('rename'), icon: <Edit3 className="w-4 h-4" />, disabled: !canEdit, onClick: () => renameSheet(sh) },
      { label: t('duplicate'), icon: <Copy className="w-4 h-4" />, disabled: !canEdit, onClick: () => duplicateSheet(sh) },
      {
        label: sh.hidden ? t('show') : t('hide'),
        icon: sh.hidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />,
        disabled: !canEdit || (!sh.hidden && visibleCount <= 1),
        onClick: () => toggleHideSheet(sh),
      },
      ...TAB_COLOR_SWATCHES.map((hex, i) => ({
        label: `${t('sheetsTabColor')} · ${['Grün', 'Blau', 'Rot', 'Orange', 'Violett', 'Türkis'][i]}`,
        icon: <span style={{ backgroundColor: hex }} className="w-3.5 h-3.5 rounded-full inline-block border border-black/10" />,
        disabled: !canEdit,
        dividerBefore: i === 0,
        onClick: () => updateSheetMeta(sh.id, { color: hex }),
      })),
      {
        label: `${t('sheetsTabColor')} · Standard`,
        icon: <Palette className="w-4 h-4" />,
        disabled: !canEdit || !sh.color,
        onClick: () => updateSheetMeta(sh.id, { color: undefined }),
      },
      {
        label: t('delete'),
        icon: <Trash2 className="w-4 h-4" />,
        danger: true,
        dividerBefore: true,
        disabled: !canEdit || sheets.length <= 1,
        onClick: () => deleteSheet(sh),
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabCtxMenu.sheet, sheets, canEdit, t]);

  const toolbar = (
    <div className="flex items-center gap-0.5">
      <button type="button" onClick={() => undoManagerRef.current?.undo()} disabled={!canEdit} aria-label={t('undo')} title={t('undo')} className="p-1.5 rounded-full text-[#444746] hover:bg-[#DCE7DE] disabled:opacity-35"><Undo2 className="w-4 h-4" /></button>
      <button type="button" onClick={() => undoManagerRef.current?.redo()} disabled={!canEdit} aria-label={t('redo')} title={t('redo')} className="p-1.5 rounded-full text-[#444746] hover:bg-[#DCE7DE] disabled:opacity-35"><Redo2 className="w-4 h-4" /></button>
      <div className="w-px h-5 bg-[#C5D1C8] mx-1 shrink-0" />

      <button type="button" onClick={() => applyStyleToSelection({ format: 'currency' })} disabled={!canEdit} aria-label="Currency" title="Currency ($)" className="p-1.5 rounded-full text-[#444746] hover:bg-[#DCE7DE] disabled:opacity-35"><DollarSign className="w-4 h-4" /></button>
      <button type="button" onClick={() => applyStyleToSelection({ format: 'percent' })} disabled={!canEdit} aria-label="Percent" title="Percent (%)" className="p-1.5 rounded-full text-[#444746] hover:bg-[#DCE7DE] disabled:opacity-35"><Percent className="w-4 h-4" /></button>
      <button type="button" onClick={() => applyStyleToSelection({ format: 'number' })} disabled={!canEdit} aria-label="Number" title="Number (0.00)" className="px-2 py-1 text-xs font-mono rounded-full text-[#444746] hover:bg-[#DCE7DE] disabled:opacity-35">0.00</button>
      <div className="w-px h-5 bg-[#C5D1C8] mx-1 shrink-0" />

      <button type="button" onClick={() => applyStyleToSelection({ bold: !activeCellStyle.bold })} disabled={!canEdit} aria-label="Bold" className={`p-1.5 rounded-full disabled:opacity-35 ${activeCellStyle.bold ? 'bg-[#CEEAD6] text-[#0D5524]' : 'text-[#444746] hover:bg-[#DCE7DE]'}`}><Bold className="w-4 h-4" /></button>
      <button type="button" onClick={() => applyStyleToSelection({ italic: !activeCellStyle.italic })} disabled={!canEdit} aria-label="Italic" className={`p-1.5 rounded-full disabled:opacity-35 ${activeCellStyle.italic ? 'bg-[#CEEAD6] text-[#0D5524]' : 'text-[#444746] hover:bg-[#DCE7DE]'}`}><Italic className="w-4 h-4" /></button>
      <button type="button" onClick={() => applyStyleToSelection({ underline: !activeCellStyle.underline })} disabled={!canEdit} aria-label="Underline" className={`p-1.5 rounded-full disabled:opacity-35 ${activeCellStyle.underline ? 'bg-[#CEEAD6] text-[#0D5524]' : 'text-[#444746] hover:bg-[#DCE7DE]'}`}><Underline className="w-4 h-4" /></button>

      <ExpressiveColorPicker
        testId="sheets-text-color"
        ariaLabel="Cell text color"
        label="Cell text color"
        disabled={!canEdit}
        value={activeCellStyle.color ?? '#0F172A'}
        defaultHex="#0F172A"
        accent="#137333"
        contrastAgainst={activeCellStyle.bg ?? '#FFFFFF'}
        previewText="123"
        onChange={(hex) => applyStyleToSelection({ color: hex })}
      />
      <ExpressiveColorPicker
        testId="sheets-fill-color"
        ariaLabel="Cell fill color"
        label="Cell fill color"
        disabled={!canEdit}
        value={activeCellStyle.bg ?? '#FFFFFF'}
        defaultHex="#FFFFFF"
        accent="#137333"
        contrastAgainst={activeCellStyle.color ?? '#0F172A'}
        previewText="Aa"
        previewMode="background"
        isEmpty={!activeCellStyle.bg}
        triggerIcon={<Palette className="w-3.5 h-3.5 text-[#1F1F1F]" />}
        onChange={(hex) => applyStyleToSelection({ bg: hex })}
        onClear={() => applyStyleToSelection({ bg: undefined })}
        clearLabel="No fill"
      />

      <div className="w-px h-5 bg-[#C5D1C8] mx-1 shrink-0" />
      <button type="button" onClick={() => applyStyleToSelection({ align: 'left' })} disabled={!canEdit} aria-label="Align left" className={`p-1.5 rounded-full disabled:opacity-35 ${activeCellStyle.align === 'left' ? 'bg-[#CEEAD6] text-[#0D5524]' : 'text-[#444746] hover:bg-[#DCE7DE]'}`}><AlignLeft className="w-4 h-4" /></button>
      <button type="button" onClick={() => applyStyleToSelection({ align: 'center' })} disabled={!canEdit} aria-label="Align center" className={`p-1.5 rounded-full disabled:opacity-35 ${activeCellStyle.align === 'center' ? 'bg-[#CEEAD6] text-[#0D5524]' : 'text-[#444746] hover:bg-[#DCE7DE]'}`}><AlignCenter className="w-4 h-4" /></button>
      <button type="button" onClick={() => applyStyleToSelection({ align: 'right' })} disabled={!canEdit} aria-label="Align right" className={`p-1.5 rounded-full disabled:opacity-35 ${activeCellStyle.align === 'right' ? 'bg-[#CEEAD6] text-[#0D5524]' : 'text-[#444746] hover:bg-[#DCE7DE]'}`}><AlignRight className="w-4 h-4" /></button>

      {/* Borders, Merge, Wrap, Rotation, Checkbox, Protect */}
      <button type="button" onClick={() => applyStyleToSelection({ border: !activeCellStyle.border, borders: undefined })} disabled={!canEdit} aria-label="Toggle borders" title="Borders" className={`p-1.5 rounded-full disabled:opacity-35 ${activeCellStyle.border ? 'bg-[#CEEAD6] text-[#0D5524]' : 'text-[#444746] hover:bg-[#DCE7DE]'}`}><Grid className="w-4 h-4" /></button>
      <button type="button" onClick={toggleMergeSelection} disabled={!canEdit} aria-label="Merge or unmerge cells" title="Merge cells" className="p-1.5 rounded-full text-[#444746] hover:bg-[#DCE7DE] disabled:opacity-35"><Combine className="w-4 h-4" /></button>

      <div ref={wrapMenuRef} className="relative">
        <button type="button" onClick={() => { setWrapMenuOpen((v) => !v); setRotateMenuOpen(false); }} disabled={!canEdit} aria-label="Text wrapping" title="Text wrapping" className={`p-1.5 rounded-full disabled:opacity-35 ${activeCellStyle.wrapMode === 'wrap' || activeCellStyle.wrap ? 'bg-[#CEEAD6] text-[#0D5524]' : 'text-[#444746] hover:bg-[#DCE7DE]'}`}><WrapText className="w-4 h-4" /></button>
        {wrapMenuOpen && (
          <div className="absolute left-0 top-full mt-1 z-50 bg-white border border-[#DCE2EA] rounded-xl shadow-lg py-1 min-w-[130px]">
            {([['overflow', 'Overflow'], ['wrap', 'Wrap'], ['clip', 'Clip']] as [CellWrapMode, string][]).map(([mode, label]) => (
              <button key={mode} type="button" onClick={() => { applyStyleToSelection({ wrapMode: mode, wrap: mode === 'wrap' }); setWrapMenuOpen(false); }} className={`w-full px-3 py-1.5 text-left text-xs hover:bg-[#EDF4EE] ${(activeCellStyle.wrapMode ?? (activeCellStyle.wrap ? 'wrap' : 'overflow')) === mode ? 'font-semibold text-[#0D5524] bg-[#EDF4EE]/60' : 'text-[#1F1F1F]'}`}>{label}</button>
            ))}
          </div>
        )}
      </div>

      <div ref={rotateMenuRef} className="relative">
        <button type="button" onClick={() => { setRotateMenuOpen((v) => !v); setWrapMenuOpen(false); }} disabled={!canEdit} aria-label="Text rotation" title="Text rotation" className={`p-1.5 rounded-full disabled:opacity-35 ${activeCellStyle.rotation ? 'bg-[#CEEAD6] text-[#0D5524]' : 'text-[#444746] hover:bg-[#DCE7DE]'}`}><RotateCw className="w-4 h-4" /></button>
        {rotateMenuOpen && (
          <div className="absolute left-0 top-full mt-1 z-50 bg-white border border-[#DCE2EA] rounded-xl shadow-lg py-1 min-w-[140px]">
            {([[0, 'None (0°)'], [45, 'Tilt up (45°)'], [-45, 'Tilt down (-45°)'], [90, 'Rotate up (90°)'], [-90, 'Rotate down (-90°)'], ['vertical', 'Stack vertically']] as [CellRotation, string][]).map(([rot, label]) => (
              <button key={String(rot)} type="button" onClick={() => { applyStyleToSelection({ rotation: rot }); setRotateMenuOpen(false); }} className={`w-full px-3 py-1.5 text-left text-xs hover:bg-[#EDF4EE] ${(activeCellStyle.rotation ?? 0) === rot ? 'font-semibold text-[#0D5524] bg-[#EDF4EE]/60' : 'text-[#1F1F1F]'}`}>{label}</button>
            ))}
          </div>
        )}
      </div>

      <button type="button" onClick={() => applyStyleToSelection({ checkbox: !activeCellStyle.checkbox })} disabled={!canEdit} aria-label="Toggle checkbox" title="Checkbox" className={`p-1.5 rounded-full disabled:opacity-35 ${activeCellStyle.checkbox ? 'bg-[#CEEAD6] text-[#0D5524]' : 'text-[#444746] hover:bg-[#DCE7DE]'}`}><CheckSquare className="w-4 h-4" /></button>
      <button type="button" onClick={toggleProtectSelection} disabled={!canEdit} aria-label="Protect or unprotect range" title="Protect range" className={`p-1.5 rounded-full disabled:opacity-35 ${isCellInProtectedRange(selected.row, selected.col, protectedRanges) ? 'bg-[#FEEFC3] text-[#92400E]' : 'text-[#444746] hover:bg-[#DCE7DE]'}`}><Lock className="w-4 h-4" /></button>

      <div className="w-px h-5 bg-[#C5D1C8] mx-1 shrink-0" />
      <button type="button" onClick={() => sortActiveColumn(true)} disabled={!canEdit} aria-label={t('sheetsSortAsc')} title={t('sheetsSortAsc')} className="p-1.5 rounded-full text-[#444746] hover:bg-[#DCE7DE] disabled:opacity-35"><ArrowUpDown className="w-4 h-4" /></button>
      <button type="button" onClick={() => updateSheetMeta(activeSheet.id, { frozenRows: activeSheet.frozenRows > 0 ? 0 : 1 })} disabled={!canEdit} aria-label={t('sheetsFreezeRow')} title={t('sheetsFreezeRow')} className={`p-1.5 rounded-full disabled:opacity-35 ${activeSheet.frozenRows > 0 ? 'bg-[#CEEAD6] text-[#0D5524]' : 'text-[#444746] hover:bg-[#DCE7DE]'}`}><Snowflake className="w-4 h-4" /></button>
      <button type="button" onClick={() => updateSheetMeta(activeSheet.id, { filterEnabled: !activeSheet.filterEnabled })} disabled={!canEdit} aria-label={t('sheetsFilter')} title={t('sheetsFilter')} className={`p-1.5 rounded-full disabled:opacity-35 ${activeSheet.filterEnabled ? 'bg-[#CEEAD6] text-[#0D5524]' : 'text-[#444746] hover:bg-[#DCE7DE]'}`}><ListFilter className="w-4 h-4" /></button>
      <button type="button" onClick={() => toggleRightPanel('charts')} aria-label={t('sheetsCharts')} title={t('sheetsCharts')} className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-full whitespace-nowrap ${rightPanel === 'charts' ? 'bg-[#CEEAD6] text-[#0D5524]' : 'text-[#444746] hover:bg-[#DCE7DE]'}`}>
        <BarChart3 className="w-4 h-4" />
        <span className="hidden sm:inline">{t('sheetsCharts')}</span>
      </button>
      <button type="button" onClick={() => fileInputRef.current?.click()} disabled={!canEdit} aria-label={t('importBtn')} className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-full text-[#444746] hover:bg-[#DCE7DE] whitespace-nowrap disabled:opacity-35">
        <Upload className="w-3.5 h-3.5" />
        {t('importBtn')}
      </button>
      <button type="button" onClick={() => exportSheetCsv(meta.title, activeSheet, rawBySheetName, sheets)} aria-label="Export CSV" className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-full text-[#444746] hover:bg-[#DCE7DE] whitespace-nowrap">
        <Download className="w-3.5 h-3.5" />
        CSV
      </button>
    </div>
  );

  const visibleTabs = sheets.filter((s) => !s.hidden || s.id === activeSheet.id);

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
      submenus={SHEETS_SUBMENUS}
      coreActions={coreActions}
      toolbar={toolbar}
      currentUser={user}
      companionTool={companionTool}
      onCompanionChange={handleCompanionChange}
      onBack={() => onNavigate('/sheets')}
      onNavigateDoc={onNavigate}
      onRename={onRename}
      onToggleStar={onToggleStar}
      onOpenComments={() => toggleRightPanel('comments')}
      onOpenHistory={() => toggleRightPanel('history')}
      onOpenShare={() => setShareOpen(true)}
      onSaveNamedVersion={onSaveNamedVersion}
      onTrashConfirmed={handleConfirmSheetDelete}
      onToggleOffline={onToggleOffline}
      onUpdateMeta={onUpdateMeta}
      moveOpen={moveOpen}
      onOpenMove={() => setMoveOpen(true)}
      onCloseMove={() => setMoveOpen(false)}
      onRestoreEditorFocus={() => gridContainerRef.current?.focus()}
      mobileEditing={mobileEditing}
      onMobileEditingChange={(editing) => {
        setMobileEditing(editing);
        if (!editing) setMobileFormatOpen(false);
      }}
      hideDesktopToolbarOnMobile
      mobileAccessoryBar={
        <MobileAccessoryBar
          accentColor="#137333"
          onDone={() => {
            setMobileFormatOpen(false);
            setMobileEditing(false);
            (document.activeElement as HTMLElement | null)?.blur?.();
          }}
          onUndo={() => undoManagerRef.current?.undo()}
          onRedo={() => undoManagerRef.current?.redo()}
          isBold={Boolean(activeCellStyle.bold)}
          isItalic={Boolean(activeCellStyle.italic)}
          isUnderline={Boolean(activeCellStyle.underline)}
          onBold={() => applyStyleToSelection({ bold: !activeCellStyle.bold })}
          onItalic={() => applyStyleToSelection({ italic: !activeCellStyle.italic })}
          onUnderline={() => applyStyleToSelection({ underline: !activeCellStyle.underline })}
          onColor={() => {
            setMobileFormatTab('text');
            setMobileFormatOpen(true);
          }}
          onAlign={() => {
            const next =
              activeCellStyle.align === 'center'
                ? 'right'
                : activeCellStyle.align === 'right'
                  ? 'left'
                  : 'center';
            applyStyleToSelection({ align: next });
          }}
          onInsert={() => {
            setMobileFormatTab('secondary');
            setMobileFormatOpen(true);
          }}
          onOpenFormatSheet={() => setMobileFormatOpen((v) => !v)}
          formatSheetOpen={mobileFormatOpen}
          extraActions={[
            {
              id: 'currency',
              label: 'Currency',
              icon: <DollarSign className="w-[18px] h-[18px]" />,
              disabled: !canEdit,
              onClick: () => applyStyleToSelection({ format: 'currency' }),
            },
            {
              id: 'percent',
              label: 'Percent',
              icon: <Percent className="w-[18px] h-[18px]" />,
              disabled: !canEdit,
              onClick: () => applyStyleToSelection({ format: 'percent' }),
            },
          ]}
        />
      }
      mobileFormatSheet={
        <MobileFormatSheet
          open={mobileFormatOpen}
          onClose={() => setMobileFormatOpen(false)}
          accentColor="#137333"
          textTabLabel="Text"
          secondaryTabLabel="Cell"
          activeTab={mobileFormatTab}
          onTabChange={setMobileFormatTab}
          textContent={
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'bold', label: 'Bold', active: Boolean(activeCellStyle.bold), icon: <Bold className="w-5 h-5" />, run: () => applyStyleToSelection({ bold: !activeCellStyle.bold }) },
                  { id: 'italic', label: 'Italic', active: Boolean(activeCellStyle.italic), icon: <Italic className="w-5 h-5" />, run: () => applyStyleToSelection({ italic: !activeCellStyle.italic }) },
                  { id: 'underline', label: 'Underline', active: Boolean(activeCellStyle.underline), icon: <Underline className="w-5 h-5" />, run: () => applyStyleToSelection({ underline: !activeCellStyle.underline }) },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={item.label}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={item.run}
                    className={`h-11 rounded-xl flex items-center justify-center border cursor-pointer ${
                      item.active
                        ? 'bg-[#CEEAD6] border-[#137333]/30 text-[#137333]'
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
                  {['#1F1F1F', '#5F6368', '#137333', '#0B57D0', '#C5221F', '#C2591A'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Text color ${c}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyStyleToSelection({ color: c })}
                      style={{ backgroundColor: c }}
                      className="w-9 h-9 rounded-full border-2 border-white shadow-sm ring-1 ring-slate-200 cursor-pointer"
                    />
                  ))}
                </div>
              </div>
            </div>
          }
          secondaryContent={
            <div className="space-y-4">
              <div>
                <p className="text-xs font-medium text-[#5F6368] mb-2">Number format</p>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { id: 'auto', label: 'Auto' },
                    { id: 'currency', label: '$ Currency' },
                    { id: 'percent', label: '% Percent' },
                    { id: 'number', label: '123' },
                  ].map((fmt) => (
                    <button
                      key={fmt.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyStyleToSelection({ format: fmt.id === 'auto' ? 'general' : (fmt.id as 'currency' | 'percent' | 'number') })}
                      className="h-10 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-[#1F1F1F] cursor-pointer"
                    >
                      {fmt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-[#5F6368] mb-2">Fill color</p>
                <div className="flex flex-wrap gap-2">
                  {['#FFFFFF', '#F8FAFD', '#E6F4EA', '#FEF7E0', '#E8F0FE', '#FCE8E6'].map((bg) => (
                    <button
                      key={bg}
                      type="button"
                      aria-label={`Fill ${bg}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyStyleToSelection({ bg })}
                      style={{ backgroundColor: bg }}
                      className="w-9 h-9 rounded-full border border-slate-300 shadow-sm cursor-pointer"
                    />
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => applyStyleToSelection({ align: 'left' })} className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"><AlignLeft className="w-4 h-4" /> Left</button>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => applyStyleToSelection({ align: 'center' })} className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"><AlignCenter className="w-4 h-4" /> Center</button>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => applyStyleToSelection({ align: 'right' })} className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"><AlignRight className="w-4 h-4" /> Right</button>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={addSheet} className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"><Plus className="w-4 h-4" /> New sheet</button>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => toggleRightPanel('charts')} className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"><BarChart3 className="w-4 h-4" /> Charts</button>
              </div>
            </div>
          }
        />
      }
    >
      <input ref={fileInputRef} type="file" accept=".csv,.xlsx" onChange={handleImportFile} className="hidden" />

      <div className="flex-1 min-w-0 flex flex-col bg-white overflow-hidden border-t border-[#E1E3E1]">
        {/* Editable Name Box + Colored Formula Bar */}
        {viewSettings.showFormulaBar && (
        <div className="no-print h-9 border-b border-[#E1E3E1] flex items-center bg-white shrink-0 relative z-20">
          <input
            aria-label={t('sheetsNameBox')}
            value={nameBoxDraft}
            onFocus={() => setNameBoxEditing(true)}
            onChange={(e) => setNameBoxDraft(e.target.value)}
            onBlur={jumpToNameBox}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                jumpToNameBox();
                gridContainerRef.current?.focus();
              } else if (e.key === 'Escape') {
                setNameBoxDraft(selectionAddr);
                setNameBoxEditing(false);
              }
            }}
            data-testid="sheets-name-box"
            className="w-24 h-full border-r border-[#E1E3E1] px-2 text-center font-mono text-xs font-semibold text-[#1F1F1F] bg-[#F8FAFD] focus:bg-white focus:ring-2 focus:ring-inset focus:ring-[#137333] outline-none shrink-0 tabular-nums"
          />
          <div className="px-2.5 text-xs font-serif italic font-semibold text-[#5F6368] border-r border-[#E1E3E1] h-full flex items-center shrink-0">
            fx
          </div>
          <div className="relative flex-1 h-full overflow-hidden">
            {/* Syntax-colored reference mirror overlay */}
            {activeFormulaText.startsWith('=') && formulaRefs.length > 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 px-3 flex items-center text-[13px] font-mono whitespace-pre overflow-hidden"
              >
                {renderColoredFormula(activeFormulaText)}
              </div>
            )}
            <input
              ref={formulaBarRef}
              aria-label="Formula bar"
              data-testid="sheets-formula-bar"
              disabled={!canEdit}
              value={activeFormulaText}
              onFocus={(e) => {
                editingSourceRef.current = 'bar';
                setEditingSource('bar');
                if (!editing && canEdit) {
                  const val = activeCellData?.value ?? '';
                  setDraftValue(val);
                  setFormulaCaret(e.currentTarget.selectionStart ?? val.length);
                  setAcDismissed(false);
                  setHelperDismissed(false);
                  setEditing(true);
                } else {
                  syncCaret(e.currentTarget);
                }
              }}
              onChange={(e) => {
                editingSourceRef.current = 'bar';
                setEditingSource('bar');
                pointedRefSpanRef.current = null;
                pointingNavActiveRef.current = false;
                if (!editing && canEdit) {
                  setEditing(true);
                  setHelperDismissed(false);
                }
                setDraftValue(e.target.value);
                setFormulaCaret(e.target.selectionStart ?? e.target.value.length);
                setAcDismissed(false);
              }}
              onClick={(e) => syncCaret(e.currentTarget)}
              onKeyUp={(e) => {
                if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
                  syncCaret(e.currentTarget);
                }
              }}
              onSelect={(e) => syncCaret(e.currentTarget)}
              onKeyDown={(e) => handleFormulaKeyDown(e, 'bar')}
              placeholder={t('sheetsFormulaPh')}
              className={`relative w-full h-full px-3 text-[13px] font-mono outline-none bg-transparent ${
                activeFormulaText.startsWith('=') && formulaRefs.length > 0
                  ? 'text-transparent caret-[#1F1F1F]'
                  : 'text-[#1F1F1F]'
              }`}
            />
          </div>

          {/* Formula autocomplete popup & active function helper tooltip (when editing in bar) */}
          {viewSettings.formulaAutocomplete && editingSource === 'bar' && acVisible && acState && (
            <div className="absolute left-3 sm:left-28 top-full mt-1 z-40">
              <FormulaAutocompletePopup
                matches={acState.matches}
                activeIndex={acActiveIndex}
                onSelect={applyAutocompleteFn}
                onHover={setAcActiveIndex}
              />
            </div>
          )}

          {viewSettings.formulaAutocomplete && editingSource === 'bar' && helperVisible && activeCall && (
            <div className="absolute left-3 sm:left-28 top-full mt-1 z-40">
              <FormulaHelperTooltip
                activeCall={activeCall}
                collapsed={helperCollapsed}
                onToggleCollapse={() => setHelperCollapsed((v) => !v)}
                onClose={() => setHelperDismissed(true)}
              />
            </div>
          )}
        </div>
        )}

        {/* Private Filter View Banner / Cycle Warning */}
        {(activeFilterView || (workerEval.result.cycles.length > 0 && !viewSettings.iterativeCalc)) && (
          <div className="no-print px-3 py-1 bg-[#E6F4EA] border-b border-[#CEEAD6] flex items-center justify-between text-xs text-[#0D5524] shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              {activeFilterView && (
                <span className="inline-flex items-center gap-1.5 font-medium truncate">
                  <ListFilter className="w-3.5 h-3.5 shrink-0" />
                  Private filter view: <strong>{activeFilterView.name}</strong>
                  <span className="text-[#137333]/80 font-normal">(only visible to you)</span>
                </span>
              )}
              {workerEval.result.cycles.length > 0 && !viewSettings.iterativeCalc && (
                <span className="inline-flex items-center gap-1 text-[#B3261E] font-medium">
                  Circular dependency detected ({workerEval.result.cycles.length} cycle{workerEval.result.cycles.length > 1 ? 's' : ''}) — enable Iterative calc in File → Settings
                </span>
              )}
            </div>
            {activeFilterView && (
              <button
                type="button"
                onClick={() => setActiveFilterViewId(null)}
                className="px-2.5 py-0.5 rounded-full bg-white border border-[#CEEAD6] text-[11px] font-medium text-[#0D5524] hover:bg-[#F8FAFD] cursor-pointer shrink-0"
              >
                Exit view
              </button>
            )}
          </div>
        )}

        {/* 60fps Virtualized <canvas> Grid Viewport */}
        <SheetCanvasGrid
          sheet={activeSheet}
          cells={activeSheetCells}
          rowIds={activeProjected?.axis.rowIds}
          colIds={activeProjected?.axis.colIds}
          rowIndexById={activeProjected?.axis.rowIndexById}
          colIndexById={activeProjected?.axis.colIndexById}
          defaultStyle={activeProjected?.defaultStyle}
          alternatingBands={activeProjected?.alternatingBands}
          colStyles={activeProjected?.colStyles}
          rowStyles={activeProjected?.rowStyles}
          formulaEngine={formulaEngine}
          getEvalValue={workerEval.getValue}
          spillRanges={activeSpillRanges}
          getSparkline={workerEval.getSparkline}
          hiddenRows={hiddenRows}
          locale={viewSettings.locale}
          formulaRefs={formulaRefs}
          selected={selected}
          rangeEnd={rangeEnd}
          canEdit={canEdit}
          showGridlines={viewSettings.showGridlines}
          showFormulas={viewSettings.showFormulas}
          zoom={viewSettings.zoom}
          editing={editing}
          editingSource={editingSource}
          draftValue={draftValue}
          formulaCaret={formulaCaret}
          isFormulaPointing={isPointingMode}
          showAutocomplete={viewSettings.formulaAutocomplete}
          acState={acState}
          acVisible={acVisible}
          acActiveIndex={acActiveIndex}
          helperVisible={helperVisible}
          activeCall={activeCall}
          helperCollapsed={helperCollapsed}
          threads={threads}
          awarenessStore={session.awarenessStore}
          currentUserId={user.id}
          autoFillHint={t('sheetsAutoFillHint')}
          scrollContainerRef={gridContainerRef}
          scrollToCellRef={scrollToCellRef}
          onSelectRange={(sel, end) => {
            if (editing) commitEdit();
            setSelected(sel);
            setRangeEnd(end);
          }}
          onStartEditing={startEditing}
          onDraftChange={(nextVal, nextCaret) => {
            editingSourceRef.current = 'cell';
            setEditingSource('cell');
            pointedRefSpanRef.current = null;
            pointingNavActiveRef.current = false;
            setDraftValue(nextVal);
            setFormulaCaret(nextCaret);
            setAcDismissed(false);
          }}
          onCaretChange={(nextCaret) => setFormulaCaret(nextCaret)}
          onEditorFocusSource={() => {
            editingSourceRef.current = 'cell';
            setEditingSource('cell');
          }}
          onEditorKeyDown={(e) => handleFormulaKeyDown(e, 'cell')}
          onEditorBlur={(e) => {
            // Keep editing alive if user focused the formula bar or clicked inside formula popups
            const next = e.relatedTarget as Node | null;
            if (next && formulaBarRef.current && formulaBarRef.current.contains(next)) return;
            if (isPointingMode) return;
            commitEdit();
          }}
          onSelectAc={applyAutocompleteFn}
          onHoverAc={setAcActiveIndex}
          onToggleHelperCollapse={() => setHelperCollapsed((v) => !v)}
          onCloseHelper={() => setHelperDismissed(true)}
          onGridKeyDown={handleGridKeyDown}
          onContextMenuCell={(clientX, clientY, r, c) => {
            const inSel = r >= selR1 && r <= selR2 && c >= selC1 && c <= selC2;
            if (!inSel) {
              setSelected({ row: r, col: c });
              setRangeEnd({ row: r, col: c });
            }
            setCellCtxMenu({ open: true, x: clientX, y: clientY });
          }}
          onFormulaPointStart={(r, c) => {
            applyPointedRange(r, c, r, c);
          }}
          onFormulaPointDrag={(r, c) => {
            const span = pointedRefSpanRef.current;
            if (span) applyPointedRange(span.anchorRow, span.anchorCol, r, c);
            else applyPointedRange(r, c, r, c);
          }}
          onFormulaPointEnd={() => {
            // Keep span active so Shift+Arrow can still adjust until user types
          }}
          onAutoFillCommit={commitAutoFill}
          onAutoFillDoubleClick={() => {
            const endRow = findAdjacentFillEndRow(activeSheetCells, selR1, selR2, selC1, selC2, activeSheet.rowCount);
            if (endRow !== null && endRow > selR2) {
              commitAutoFill(endRow, selC2);
            } else {
              showSnackbar({ message: 'No adjacent populated column to fill down.', tone: 'info' });
            }
          }}
          onResizeCols={resizeColumnsUniform}
          onResizeRows={resizeRowsUniform}
          onFreezeChange={(fr, fc) => updateSheetMeta(activeSheet.id, { frozenRows: fr, frozenCols: fc })}
          onToggleCheckbox={(r, c) => {
            const cur = activeSheetCells[cellKey(r, c)];
            setCellValue(r, c, toggleCheckboxValue(cur));
          }}
          onSelectDropdownValue={(r, c, val) => setCellValue(r, c, val)}
          onBlockedProtectedEdit={(desc) =>
            showSnackbar({ message: desc ? `Protected: ${desc}` : 'Cell is in a protected range.', tone: 'info' })
          }
        />

        {/* Material 3 Bottom Sheet Tabs Bar */}
        <footer className="no-print h-10 bg-[#EDF4EE]/60 border-t border-[#D7DBE0] px-2 flex items-center justify-between gap-3 shrink-0 relative">
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={addSheet}
              disabled={!canEdit}
              aria-label={t('sheetsAddSheet')}
              title={t('sheetsAddSheet')}
              className="p-1.5 rounded-full hover:bg-[#DCE7DE] text-[#444746] disabled:opacity-35 shrink-0"
            >
              <Plus className="w-4 h-4" />
            </button>

            <div ref={allSheetsRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setAllSheetsOpen((v) => !v)}
                aria-label={t('sheetsAllSheets')}
                title={t('sheetsAllSheets')}
                className="p-1.5 rounded-full hover:bg-[#DCE7DE] text-[#444746]"
              >
                <Menu className="w-4 h-4" />
              </button>
              {allSheetsOpen && (
                <div className="absolute left-0 bottom-full mb-1.5 min-w-[210px] bg-white border border-[#E1E3E1] rounded-xl shadow-[0_8px_24px_rgba(31,31,31,0.14)] py-1.5 z-50">
                  <div className="px-3 py-1 text-[11px] font-semibold text-[#5F6368] uppercase tracking-wider">
                    {t('sheetsAllSheets')}
                  </div>
                  {sheets.map((sh) => (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => {
                        if (sh.hidden) updateSheetMeta(sh.id, { hidden: false });
                        setActiveSheetId(sh.id);
                        setAllSheetsOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-[#EDF4EE] ${
                        sh.id === activeSheet.id ? 'font-semibold text-[#0D5524] bg-[#EDF4EE]/60' : 'text-[#1F1F1F]'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span
                          style={{ backgroundColor: sh.color ?? '#94A3B8' }}
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                        />
                        <span className="truncate">{sh.name}</span>
                      </span>
                      {sh.hidden && <span className="text-[11px] text-[#5F6368]">{t('sheetsHidden')}</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-0.5 overflow-x-auto thin-scrollbar ml-1">
              {visibleTabs.map((s) => {
                const active = s.id === activeSheet.id;
                const isRenaming = renamingSheetId === s.id;
                return (
                  <div
                    key={s.id}
                    style={{
                      borderBottomColor: s.color ?? (active ? '#137333' : 'transparent'),
                    }}
                    className={`group flex items-center gap-1 px-3 py-1.5 rounded-t-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 border-b-[3px] ${
                      active ? 'bg-white text-[#0D5524] font-semibold' : 'text-[#444746] hover:bg-[#DCE7DE]/70'
                    }`}
                    onClick={() => setActiveSheetId(s.id)}
                    onDoubleClick={() => renameSheet(s)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setTabCtxMenu({ open: true, x: e.clientX, y: e.clientY, sheet: s });
                    }}
                  >
                    {isRenaming ? (
                      <input
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={commitRenameSheet}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRenameSheet();
                          if (e.key === 'Escape') setRenamingSheetId(null);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="w-24 px-1 py-0 text-xs bg-white border border-[#137333] rounded outline-none"
                      />
                    ) : (
                      <span>{s.name}</span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const rect = e.currentTarget.getBoundingClientRect();
                        setTabCtxMenu({ open: true, x: rect.left, y: rect.top - 10, sheet: s });
                      }}
                      aria-label={`Tab options for ${s.name}`}
                      className="p-0.5 rounded hover:bg-black/5 text-[#5F6368] opacity-70 group-hover:opacity-100"
                    >
                      <ChevronDown className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {viewSettings.showStatusBar && (
          <div className="hidden sm:flex items-center gap-3 text-[11px] font-mono tabular-nums text-[#444746] shrink-0">
            {asyncStats && (
              <div ref={statusMenuRef} className="relative">
                <button
                  type="button"
                  data-testid="sheets-status-switcher"
                  onClick={() => setStatusMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-[#D7DBE0] hover:bg-[#EDF4EE] text-[#1F1F1F] transition-colors cursor-pointer"
                >
                  <span className="text-[#5F6368] font-medium">
                    {STATUS_METRICS.find((m) => m.key === statusMetric)?.label}:
                  </span>
                  <strong className="font-semibold">
                    {asyncStats[statusMetric].toLocaleString(undefined, { maximumFractionDigits: statusMetric === 'count' ? 0 : 2 })}
                  </strong>
                  <ChevronDown className="w-3 h-3 text-[#5F6368]" />
                </button>
                {statusMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Selection statistics"
                    data-testid="sheets-status-menu"
                    className="absolute right-0 bottom-full mb-1.5 min-w-[165px] bg-white border border-[#DCE2EA] rounded-xl shadow-[0_8px_24px_rgba(15,23,42,0.14)] py-1 z-50"
                  >
                    {STATUS_METRICS.map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        role="menuitemradio"
                        aria-checked={statusMetric === m.key}
                        onClick={() => {
                          setStatusMetric(m.key);
                          setStatusMenuOpen(false);
                        }}
                        className={`w-full px-3 py-1.5 flex items-center justify-between gap-4 text-xs hover:bg-[#EDF4EE] ${
                          statusMetric === m.key ? 'bg-[#E8F0FE] text-[#174EA6] font-semibold' : 'text-[#1F1F1F]'
                        }`}
                      >
                        <span>{m.label}</span>
                        <span className="tabular-nums font-mono">
                          {asyncStats[m.key].toLocaleString(undefined, { maximumFractionDigits: m.key === 'count' ? 0 : 2 })}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <span className="text-[#5F6368]">{activeSheet.rowCount.toLocaleString()} rows</span>
          </div>
          )}
        </footer>
      </div>

      <ContextMenu
        open={cellCtxMenu.open}
        x={cellCtxMenu.x}
        y={cellCtxMenu.y}
        items={cellContextItems}
        onClose={() => setCellCtxMenu((prev) => ({ ...prev, open: false }))}
      />

      <ContextMenu
        open={tabCtxMenu.open}
        x={tabCtxMenu.x}
        y={tabCtxMenu.y}
        items={tabContextItems}
        onClose={() => setTabCtxMenu((prev) => ({ ...prev, open: false }))}
      />

      {/* Right Panels */}
      {rightPanel === 'charts' && (
        <ReactiveChartsSidebar
          charts={charts}
          getSeries={(chart) => {
            const targetSheet = sheets.find((s) => s.id === chart.sheetId) ?? activeSheet;
            return extractChartSeries(chart, targetSheet.name, rawBySheetName);
          }}
          onCreateChart={() => setChartModalOpen(true)}
          onUpdateChart={updateChart}
          onDeleteChart={deleteChart}
          onClose={() => setRightPanel('none')}
          canEdit={canEdit}
        />
      )}
      {rightPanel === 'pivot' && (
        <PivotTableSidebar
          defaultRange={selR1 !== selR2 || selC1 !== selC2 ? selectionAddr : 'A1:F20'}
          getCellDisplay={(r, c) => formatCellValue(getActiveEvalValue(r, c), 'general')}
          onInsertPivotSheet={handleInsertPivotSheet}
          onClose={() => setRightPanel('none')}
          canEdit={canEdit}
        />
      )}
      {rightPanel === 'stats' && (
        <ColumnStatsSidebar
          colIndex={selected.col}
          headerName={formatCellValue(getActiveEvalValue(0, selected.col), 'general')}
          values={(() => {
            let maxR = 0;
            for (const k of Object.keys(activeSheetCells)) {
              const [r, c] = k.split(':').map(Number);
              if (c === selected.col && r > maxR) maxR = r;
            }
            const out: string[] = [];
            const startR = activeSheet.frozenRows > 0 ? activeSheet.frozenRows : 1;
            for (let r = startR; r <= maxR; r++) {
              out.push(formatCellValue(getActiveEvalValue(r, selected.col), 'general'));
            }
            return out;
          })()}
          onClose={() => setRightPanel('none')}
        />
      )}
      {rightPanel === 'slicers' && (
        <SlicersSidebar
          slicers={activeSheet.slicers ?? []}
          columnHeaders={Array.from({ length: Math.min(activeSheet.colCount, 26) }, (_, c) =>
            formatCellValue(getActiveEvalValue(0, c), 'general'),
          )}
          getUniqueValuesForCol={(col) => {
            const set = new Set<string>();
            let maxR = 0;
            for (const k of Object.keys(activeSheetCells)) {
              const [r, c] = k.split(':').map(Number);
              if (c === col && r > maxR) maxR = r;
            }
            const startR = activeSheet.frozenRows > 0 ? activeSheet.frozenRows : 1;
            for (let r = startR; r <= maxR; r++) {
              set.add(formatCellValue(getActiveEvalValue(r, col), 'general'));
            }
            return Array.from(set).sort();
          }}
          onAddSlicer={handleAddSlicer}
          onUpdateSlicerValues={handleUpdateSlicerValues}
          onDeleteSlicer={handleDeleteSlicer}
          onClose={() => setRightPanel('none')}
        />
      )}
      {rightPanel === 'comments' && (
        <CommentsPanel
          threads={threads}
          role={role}
          user={user}
          draftAnchor={activeCellData?.value ?? ''}
          draftAnchorRef={`${activeSheet.name}!${addressFromRowCol(selected.row, selected.col)}`}
          draftAnchorObject={activeCellAnchorObject}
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

      {chartModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          onClick={() => setChartModalOpen(false)}
        >
          <form
            onSubmit={createChart}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">Insert chart</h2>
              <button type="button" onClick={() => setChartModalOpen(false)} aria-label="Close chart modal" className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-sm">
              <div>
                <label htmlFor="chart-title" className="block text-xs font-medium text-slate-700 mb-1">Chart title</label>
                <input id="chart-title" value={newChartTitle} onChange={(e) => setNewChartTitle(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg outline-none focus:border-emerald-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#444746] mb-1">Type</label>
                <ExpressiveSelect<ChartType>
                  testId="sheets-chart-type-select"
                  fullWidth
                  label="Chart type"
                  ariaLabel="Chart type"
                  accent="#137333"
                  accentTint="#CEEAD6"
                  value={newChartType}
                  onChange={setNewChartType}
                  options={[
                    { value: 'bar', label: 'Bar chart', description: 'Compare values across categories' },
                    { value: 'line', label: 'Line chart', description: 'Track trends over time' },
                    { value: 'area', label: 'Area chart', description: 'Emphasize cumulative magnitude' },
                    { value: 'pie', label: 'Pie chart', description: 'Show part-to-whole shares' },
                    { value: 'scatter', label: 'Scatter plot', description: 'Inspect paired correlations' },
                  ]}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="chart-labels" className="block text-xs font-medium text-slate-700 mb-1">Label range</label>
                  <input id="chart-labels" value={newChartLabels} onChange={(e) => setNewChartLabels(e.target.value)} className="w-full font-mono text-xs px-3 py-2 border border-slate-200 rounded-lg outline-none focus:border-emerald-500" />
                </div>
                <div>
                  <label htmlFor="chart-values" className="block text-xs font-medium text-slate-700 mb-1">Value range</label>
                  <input id="chart-values" value={newChartValues} onChange={(e) => setNewChartValues(e.target.value)} className="w-full font-mono text-xs px-3 py-2 border border-slate-200 rounded-lg outline-none focus:border-emerald-500" />
                </div>
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setChartModalOpen(false)} className="px-4 py-2 text-sm text-[#444746] rounded-full hover:bg-slate-200/60">Cancel</button>
              <button type="submit" className="px-5 py-2 text-sm font-medium bg-[#137333] text-white rounded-full hover:bg-[#0F5C29]">Insert chart</button>
            </div>
          </form>
        </div>
      )}

      {noteModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          onClick={() => setNoteModalOpen(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setCellNote(selected.row, selected.col, noteDraft);
              setNoteModalOpen(false);
              gridContainerRef.current?.focus();
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Note for {addressFromRowCol(selected.row, selected.col)}
              </h2>
              <button type="button" onClick={() => setNoteModalOpen(false)} aria-label="Close note modal" className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4">
              <textarea
                autoFocus
                rows={4}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Write a note attached to this cell..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:border-[#137333] resize-none"
              />
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-between">
              <button
                type="button"
                onClick={() => {
                  setCellNote(selected.row, selected.col, '');
                  setNoteModalOpen(false);
                }}
                className="px-3 py-1.5 text-xs text-red-600 hover:bg-red-50 rounded-full"
              >
                Clear note
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setNoteModalOpen(false)} className="px-3.5 py-1.5 text-xs text-[#444746] rounded-full hover:bg-slate-200/60">Cancel</button>
                <button type="submit" className="px-4 py-1.5 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0F5C29]">Save note</button>
              </div>
            </div>
          </form>
        </div>
      )}

      <SheetsMenuDialogs
        active={activeDialog}
        onClose={() => setActiveDialog(null)}
        onRestoreFocus={() => gridContainerRef.current?.focus()}
        activeSheetName={activeSheet.name}
        selectionAddr={selectionAddr}
        settings={viewSettings}
        onUpdateSettings={updateViewSettings}
        conditionalRules={activeSheet.conditionalRules ?? []}
        onAddConditionalRule={handleAddConditionalRule}
        onDeleteConditionalRule={handleDeleteConditionalRule}
        onApplyValidation={handleApplyValidation}
        namedRanges={namedRanges}
        onAddNamedRange={handleAddNamedRange}
        onDeleteNamedRange={handleDeleteNamedRange}
        namedFunctions={namedFunctions}
        onAddNamedFunction={handleAddNamedFunction}
        onDeleteNamedFunction={handleDeleteNamedFunction}
        filterViews={filterViews.filter((fv) => fv.sheetId === activeSheet.id)}
        activeFilterViewId={activeFilterViewId}
        columnHeaders={Array.from({ length: Math.min(activeSheet.colCount, 26) }, (_, c) =>
          formatCellValue(getActiveEvalValue(0, c), 'general'),
        )}
        onCreateFilterView={handleCreateFilterView}
        onActivateFilterView={setActiveFilterViewId}
        onDeleteFilterView={handleDeleteFilterView}
        onApplyNumberFormatPattern={(pattern) => {
          applyStyleToSelection({ numberFormatPattern: pattern || undefined });
          showSnackbar({ message: pattern ? 'Applied custom number format.' : 'Cleared custom format.', tone: 'success' });
        }}
        onJumpToRange={(range) => {
          setNameBoxDraft(range);
          setTimeout(() => jumpToNameBox(), 0);
        }}
        onSplitText={splitSelectedColumn}
        onFindReplace={handleFindReplace}
        canEdit={canEdit}
        spellIssues={spellIssues}
        onApplySpellFix={handleApplySpellFix}
      />

      <AppsScriptModal
        open={automationOpen}
        initialTab={automationTab}
        onClose={() => setAutomationOpen(false)}
        docId={meta.id}
        sheetName={activeSheet.name}
        canEdit={canEdit}
        recording={isRecordingMacro}
        onToggleRecording={() => {
          setIsRecordingMacro((prev) => {
            const next = !prev;
            showSnackbar({ message: next ? 'Recording macro actions…' : 'Macro recording stopped.', tone: 'info' });
            return next;
          });
        }}
        recordedActions={recordedActions}
        onClearRecorded={() => setRecordedActions([])}
        savedMacros={savedMacros}
        onSaveMacro={(name, code) =>
          setSavedMacros((prev) => [...prev, { id: `macro-${Date.now()}`, name, code, createdAt: Date.now() }])
        }
        onDeleteMacro={(id) => setSavedMacros((prev) => prev.filter((m) => m.id !== id))}
        onGetCell={(addr) => {
          const parsed = parseCellAddress(addr);
          if (!parsed) return '';
          return getActiveEvalValue(parsed.row, parsed.col) as string;
        }}
        onSetCell={(addr, val) => {
          const parsed = parseCellAddress(addr);
          if (!parsed) return;
          setCellValue(parsed.row, parsed.col, val);
        }}
        onAppendRow={(values) => {
          let nextRow = 0;
          for (const [k, cell] of Object.entries(activeSheetCells)) {
            if (!cell?.value) continue;
            const r = Number(k.split(':')[0]);
            if (Number.isFinite(r) && r + 1 > nextRow) nextRow = r + 1;
          }
          values.forEach((v, c) => setCellValue(nextRow, c, v));
          if (isRecordingMacro) {
            setRecordedActions((prev) => [...prev.slice(-99), { kind: 'appendRow', values, ts: Date.now() }]);
          }
        }}
        onNotify={(message, tone) => showSnackbar({ message, tone })}
      />
    </EditorShell>
  );
}
