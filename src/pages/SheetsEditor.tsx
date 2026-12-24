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
} from 'lucide-react';
import { useDocSession } from '../hooks/useDocSession';
import { EditorShell, type EditorCoreActions } from '../components/EditorShell';
import { CommentsPanel } from '../components/CommentsPanel';
import { VersionHistoryPanel } from '../components/VersionHistoryPanel';
import { ShareDialog } from '../components/ShareDialog';
import { ChartView } from '../components/ChartView';
import { RemoteSheetPresenceOverlay } from '../components/sheets/RemoteSheetPresenceOverlay';
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import type { CompanionTool } from '../components/CompanionRail';
import { useI18n } from '../lib/i18n';
import { useSnackbar } from '../components/expressive/SnackbarProvider';
import { apiFetch } from '../lib/auth';
import { ExpressiveColorPicker } from '../components/expressive/ExpressiveColorPicker';
import { ExpressiveSelect } from '../components/expressive/ExpressiveSelect';
import { MobileFloatingToolbar } from '../components/expressive/MobileFloatingToolbar';
import {
  SheetsMenuDialogs,
  type SheetsDialogKind,
  type SheetsNamedRange,
  type SheetsViewSettings,
} from '../components/sheets/SheetsMenuDialogs';
import { buildSheetsActions, SHEETS_SUBMENUS } from '../lib/sheets/sheetsActions';
import {
  FormulaEngine,
  addressFromRowCol,
  cellKey,
  colToLetter,
  formatCellValue,
  isError,
  parseCellAddress,
  parseRange,
  toNumber,
} from '../lib/sheets/formulaEngine';
import {
  applyFunctionCompletion,
  getActiveFunctionCall,
  getFormulaAutocomplete,
} from '../lib/sheets/formulaAssist';
import { FormulaAutocompletePopup, FormulaHelperTooltip } from '../components/sheets/FormulaAssistPopup';
import { extractFormulaReferences, generateAutoFillValues } from '../lib/sheets/formulaRefs';
import { parseTsv, serializeTsv } from '../lib/sheets/csv';
import { exportSheetCsv, extractChartSeries, importSheetFile } from '../lib/export/exporters';
import { uid } from '../lib/slides/themes';
import type {
  AwarenessUser,
  CellData,
  CellStyle,
  ChartType,
  CommentAnchor,
  CommentThread,
  ConditionalRule,
  DocMeta,
  DocRole,
  SheetChart,
  SheetMeta,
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

const ROW_HEIGHT = 28;
const DEFAULT_COL_WIDTH = 112;
const HEADER_COL_W = 48;
const HEADER_ROW_H = 26;
const TAB_COLOR_SWATCHES = ['#137333', '#0B57D0', '#D93025', '#E37400', '#7B1FA2', '#00897B'];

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
  const ydoc = session.doc;
  const undoManagerRef = useRef<Y.UndoManager | null>(null);

  const [sheets, setSheets] = useState<SheetMeta[]>([]);
  const [activeSheetId, setActiveSheetId] = useState<string>('s1');
  const [cellsSnapshot, setCellsSnapshot] = useState<Record<string, Record<string, CellData>>>({});
  const [charts, setCharts] = useState<SheetChart[]>([]);

  const [selected, setSelected] = useState<{ row: number; col: number }>({ row: 0, col: 0 });
  const [rangeEnd, setRangeEnd] = useState<{ row: number; col: number }>({ row: 0, col: 0 });
  const [isSelecting, setIsSelecting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftValue, setDraftValue] = useState('');
  const [formulaCaret, setFormulaCaret] = useState(0);
  const [acActiveIndex, setAcActiveIndex] = useState(0);
  const [acDismissed, setAcDismissed] = useState(false);
  const [helperCollapsed, setHelperCollapsed] = useState(false);
  const [helperDismissed, setHelperDismissed] = useState(false);
  const editingSourceRef = useRef<'bar' | 'cell'>('cell');

  const [nameBoxEditing, setNameBoxEditing] = useState(false);
  const [nameBoxDraft, setNameBoxDraft] = useState('A1');
  const [autoFillDrag, setAutoFillDrag] = useState<{ targetRow: number; targetCol: number } | null>(null);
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

  const [rightPanel, setRightPanel] = useState<'none' | 'comments' | 'history' | 'charts'>('none');
  const [companionTool, setCompanionTool] = useState<CompanionTool | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [chartModalOpen, setChartModalOpen] = useState(false);
  const [newChartTitle, setNewChartTitle] = useState('New chart');
  const [newChartType, setNewChartType] = useState<ChartType>('bar');
  const [newChartLabels, setNewChartLabels] = useState('A2:A7');
  const [newChartValues, setNewChartValues] = useState('C2:C7');
  const [resizingCol, setResizingCol] = useState<{ col: number; startX: number; startW: number } | null>(null);
  const [scrollState, setScrollState] = useState({ top: 0, left: 0, h: 600, w: 1100 });
  const [activeDialog, setActiveDialog] = useState<SheetsDialogKind>(null);
  const [copiedStyle, setCopiedStyle] = useState<CellStyle | null>(null);
  const [namedRanges, setNamedRanges] = useState<SheetsNamedRange[]>([]);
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
    };
    try {
      const raw = localStorage.getItem(SHEETS_PREFS_KEY);
      return raw ? { ...defaults, ...(JSON.parse(raw) as Partial<SheetsViewSettings>) } : defaults;
    } catch {
      return defaults;
    }
  });
  const gridContainerRef = useRef<HTMLDivElement | null>(null);
  const editInputRef = useRef<HTMLInputElement | null>(null);
  const formulaBarRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const allSheetsRef = useRef<HTMLDivElement | null>(null);

  const toggleRightPanel = (next: 'comments' | 'history' | 'charts') => {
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
    const sheetsArr = ydoc.getArray<SheetMeta>('sheets').toArray();
    const chartsArr = ydoc.getArray<SheetChart>('charts').toArray();
    const cellsRoot = ydoc.getMap<Y.Map<unknown>>('cells');
    const nextCells: Record<string, Record<string, CellData>> = {};

    cellsRoot.forEach((sheetMap, sid) => {
      const obj: Record<string, CellData> = {};
      if (sheetMap instanceof Y.Map) {
        sheetMap.forEach((val, key) => {
          obj[key] = val as CellData;
        });
      }
      nextCells[sid] = obj;
    });

    setSheets(sheetsArr);
    setCharts(chartsArr);
    setCellsSnapshot(nextCells);
    if (sheetsArr.length > 0 && !sheetsArr.some((s) => s.id === activeSheetId)) {
      setActiveSheetId(sheetsArr[0].id);
    }
  }, [ydoc, activeSheetId]);

  useEffect(() => {
    const sheetsArr = ydoc.getArray<SheetMeta>('sheets');
    const chartsArr = ydoc.getArray<SheetChart>('charts');
    const cellsRoot = ydoc.getMap<Y.Map<unknown>>('cells');

    undoManagerRef.current = new Y.UndoManager([cellsRoot, sheetsArr, chartsArr]);

    const onChange = () => syncFromYDoc();
    sheetsArr.observeDeep(onChange);
    chartsArr.observeDeep(onChange);
    cellsRoot.observeDeep(onChange);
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
      sheetsArr.unobserveDeep(onChange);
      chartsArr.unobserveDeep(onChange);
      cellsRoot.unobserveDeep(onChange);
      undoManagerRef.current?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ydoc, docId]);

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

  // Build formula context keyed by sheet name
  const rawBySheetName = useMemo(() => {
    const out: Record<string, Record<string, string>> = {};
    for (const s of sheets) {
      const sheetCells = cellsSnapshot[s.id] ?? {};
      const map: Record<string, string> = {};
      for (const [k, cell] of Object.entries(sheetCells)) {
        if (cell?.value !== undefined && cell.value !== '') {
          map[k] = cell.value;
        }
      }
      out[s.name] = map;
    }
    return out;
  }, [sheets, cellsSnapshot]);

  const formulaEngine = useMemo(
    () => new FormulaEngine({ sheets: rawBySheetName, defaultSheetName: activeSheet.name }),
    [rawBySheetName, activeSheet.name]
  );

  const activeSheetCells = cellsSnapshot[activeSheet.id] ?? {};
  const activeCellKey = cellKey(selected.row, selected.col);
  const activeCellData = activeSheetCells[activeCellKey];
  const activeCellStyle = activeCellData?.style ?? {};

  const getColWidth = (col: number) => activeSheet.colWidths?.[col] ?? DEFAULT_COL_WIDTH;

  // Track container size for smooth virtualization
  useEffect(() => {
    const el = gridContainerRef.current;
    if (!el) return;
    const updateSize = () => {
      setScrollState((prev) => ({ ...prev, h: el.clientHeight, w: el.clientWidth }));
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Column resize drag
  useEffect(() => {
    if (!resizingCol) return;
    const onMove = (e: MouseEvent) => {
      const nextW = Math.max(56, Math.min(480, resizingCol.startW + (e.clientX - resizingCol.startX)));
      updateSheetMeta(activeSheet.id, {
        colWidths: { ...activeSheet.colWidths, [resizingCol.col]: nextW },
      });
    };
    const onUp = () => setResizingCol(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resizingCol, activeSheet]);

  // Global mouseup safety for auto-fill and cell range selection
  useEffect(() => {
    if (!autoFillDrag && !isSelecting) return;
    const onUp = () => {
      if (autoFillDrag) {
        commitAutoFill(autoFillDrag.targetRow, autoFillDrag.targetCol);
        setAutoFillDrag(null);
      }
      setIsSelecting(false);
    };
    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFillDrag, isSelecting]);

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
    const root = ydoc.getMap<Y.Map<unknown>>('cells');
    ydoc.transact(() => {
      let sheetMap = root.get(sheetId);
      if (!(sheetMap instanceof Y.Map)) {
        sheetMap = new Y.Map<unknown>();
        root.set(sheetId, sheetMap);
      }
      const key = cellKey(row, col);
      const existing = sheetMap.get(key) as CellData | undefined;
      if (value === '' && !existing?.style) {
        sheetMap.delete(key);
      } else {
        sheetMap.set(key, { value, style: existing?.style });
      }
    });
  };

  const applyStyleToSelection = (stylePatch: Partial<CellStyle>) => {
    if (!canEdit) return;
    const r1 = Math.min(selected.row, rangeEnd.row);
    const r2 = Math.max(selected.row, rangeEnd.row);
    const c1 = Math.min(selected.col, rangeEnd.col);
    const c2 = Math.max(selected.col, rangeEnd.col);
    const root = ydoc.getMap<Y.Map<unknown>>('cells');

    ydoc.transact(() => {
      let sheetMap = root.get(activeSheet.id);
      if (!(sheetMap instanceof Y.Map)) {
        sheetMap = new Y.Map<unknown>();
        root.set(activeSheet.id, sheetMap);
      }
      for (let r = r1; r <= r2; r++) {
        for (let c = c1; c <= c2; c++) {
          const key = cellKey(r, c);
          const existing = (sheetMap.get(key) as CellData | undefined) ?? { value: '' };
          sheetMap.set(key, {
            value: existing.value ?? '',
            style: { ...existing.style, ...stylePatch },
          });
        }
      }
    });
  };

  const applyImportedSheets = (imported: { name: string; rows: string[][] }[]) => {
    if (imported.length === 0) return;
    const sheetsArr = ydoc.getArray<SheetMeta>('sheets');
    const cellsRoot = ydoc.getMap<Y.Map<unknown>>('cells');
    ydoc.transact(() => {
      sheetsArr.delete(0, sheetsArr.length);
      for (const k of Array.from(cellsRoot.keys())) cellsRoot.delete(k);

      imported.forEach((imp, idx) => {
        const sid = `s${idx + 1}_${uid('sh')}`;
        const maxCols = Math.max(26, ...imp.rows.map((r) => r.length));
        sheetsArr.push([
          {
            id: sid,
            name: imp.name.slice(0, 31) || `Sheet${idx + 1}`,
            rowCount: Math.max(1000, imp.rows.length + 100),
            colCount: maxCols,
            frozenRows: 1,
            frozenCols: 0,
            colWidths: {},
            rowHeights: {},
          },
        ]);
        const sm = new Y.Map<unknown>();
        imp.rows.forEach((row, r) => {
          row.forEach((val, c) => {
            if (val !== undefined && val !== '') {
              sm.set(cellKey(r, c), {
                value: val,
                style: r === 0 ? { bold: true, bg: '#EEF2F6' } : undefined,
              });
            }
          });
        });
        cellsRoot.set(sid, sm);
      });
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
    const raw = initialText !== undefined ? initialText : (activeCellData?.value ?? '');
    editingSourceRef.current = 'cell';
    setDraftValue(raw);
    setFormulaCaret(raw.length);
    setAcDismissed(false);
    setHelperDismissed(false);
    setAcActiveIndex(0);
    setEditing(true);
    setTimeout(() => {
      const el = editInputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(raw.length, raw.length);
      }
    }, 0);
  };

  const commitEdit = (moveDir?: 'down' | 'right' | 'left' | 'up') => {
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
  };

  const syncCaret = (el: HTMLInputElement | null) => {
    if (!el) return;
    const pos = el.selectionStart ?? el.value.length;
    setFormulaCaret(pos);
  };

  const applyAutocompleteFn = (fnName: string) => {
    const target = acState ?? { start: draftValue.length, end: draftValue.length };
    const { nextFormula, nextCaret } = applyFunctionCompletion(
      draftValue,
      target.start,
      target.end,
      fnName
    );
    setDraftValue(nextFormula);
    setFormulaCaret(nextCaret);
    setAcActiveIndex(0);
    setAcDismissed(false);
    setHelperDismissed(false);
    requestAnimationFrame(() => {
      const el = editingSourceRef.current === 'bar' ? formulaBarRef.current : editInputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  const handleFormulaKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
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

    if (e.key === 'Enter') {
      e.preventDefault();
      commitEdit('down');
    } else if (source === 'cell' && e.key === 'Tab') {
      e.preventDefault();
      commitEdit(e.shiftKey ? 'left' : 'right');
    } else if (e.key === 'Escape') {
      setEditing(false);
      setAcDismissed(false);
      setHelperDismissed(false);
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
      const next = { row: Math.min(activeSheet.rowCount - 1, selected.row + 1), col: selected.col };
      setSelected(next);
      setRangeEnd(next);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const next = { row: Math.max(0, selected.row - 1), col: selected.col };
      setSelected(next);
      setRangeEnd(next);
    } else if (e.key === 'ArrowRight' || e.key === 'Tab') {
      e.preventDefault();
      const next = { row: selected.row, col: Math.min(activeSheet.colCount - 1, selected.col + (e.shiftKey ? -1 : 1)) };
      if (next.col >= 0) {
        setSelected(next);
        setRangeEnd(next);
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = { row: selected.row, col: Math.max(0, selected.col - 1) };
      setSelected(next);
      setRangeEnd(next);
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
    const col = selected.col;
    const populatedRows: number[] = [];
    for (const key of Object.keys(activeSheetCells)) {
      const [r] = key.split(':').map(Number);
      if (r >= (activeSheet.frozenRows || 0)) populatedRows.push(r);
    }
    const uniqueRows = Array.from(new Set(populatedRows)).sort((a, b) => a - b);
    if (uniqueRows.length < 2) return;
    const minR = uniqueRows[0];
    const maxR = uniqueRows[uniqueRows.length - 1];

    const records = uniqueRows.map((r) => {
      const rowData: Record<number, CellData> = {};
      for (let c = 0; c < activeSheet.colCount; c++) {
        const cell = activeSheetCells[cellKey(r, c)];
        if (cell) rowData[c] = cell;
      }
      const sortVal = formulaEngine.evaluateCell(activeSheet.name, r, col);
      return { r, rowData, sortVal };
    });

    records.sort((a, b) => {
      const an = typeof a.sortVal === 'number' ? a.sortVal : NaN;
      const bn = typeof b.sortVal === 'number' ? b.sortVal : NaN;
      let cmp = 0;
      if (!Number.isNaN(an) && !Number.isNaN(bn)) cmp = an - bn;
      else cmp = String(a.sortVal ?? '').localeCompare(String(b.sortVal ?? ''));
      return asc ? cmp : -cmp;
    });

    const root = ydoc.getMap<Y.Map<unknown>>('cells');
    ydoc.transact(() => {
      let sm = root.get(activeSheet.id);
      if (!(sm instanceof Y.Map)) {
        sm = new Y.Map<unknown>();
        root.set(activeSheet.id, sm);
      }
      for (let r = minR; r <= maxR; r++) {
        for (let c = 0; c < activeSheet.colCount; c++) sm.delete(cellKey(r, c));
      }
      records.forEach((rec, i) => {
        const dstR = minR + i;
        for (const [cStr, cell] of Object.entries(rec.rowData)) {
          sm.set(cellKey(dstR, Number(cStr)), cell);
        }
      });
    });
  };

  const addSheet = () => {
    if (!canEdit) return;
    const id = `s_${uid('tab')}`;
    const name = `Sheet${sheets.length + 1}`;
    const arr = ydoc.getArray<SheetMeta>('sheets');
    const root = ydoc.getMap<Y.Map<unknown>>('cells');
    ydoc.transact(() => {
      arr.push([
        {
          id,
          name,
          rowCount: 1000,
          colCount: 26,
          frozenRows: 0,
          frozenCols: 0,
          colWidths: {},
          rowHeights: {},
        },
      ]);
      root.set(id, new Y.Map<unknown>());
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
    const arr = ydoc.getArray<SheetMeta>('sheets');
    const root = ydoc.getMap<Y.Map<unknown>>('cells');
    const idx = arr.toArray().findIndex((s) => s.id === sheet.id);
    ydoc.transact(() => {
      const clone: SheetMeta = {
        ...sheet,
        id,
        name: baseName,
        hidden: false,
        colWidths: { ...sheet.colWidths },
        rowHeights: { ...sheet.rowHeights },
      };
      arr.insert(idx >= 0 ? idx + 1 : arr.length, [clone]);
      const srcMap = root.get(sheet.id);
      const dstMap = new Y.Map<unknown>();
      if (srcMap instanceof Y.Map) {
        srcMap.forEach((v, k) => dstMap.set(k, v));
      }
      root.set(id, dstMap);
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
    const arr = ydoc.getArray<SheetMeta>('sheets');
    const root = ydoc.getMap<Y.Map<unknown>>('cells');
    const idx = arr.toArray().findIndex((s) => s.id === sheet.id);
    if (idx === -1) return;
    ydoc.transact(() => {
      arr.delete(idx, 1);
      root.delete(sheet.id);
    });
    if (activeSheetId === sheet.id) {
      const remaining = sheets.filter((s) => s.id !== sheet.id);
      if (remaining[0]) setActiveSheetId(remaining[0].id);
    }
  };

  const autoFitColumn = (col: number) => {
    if (!canEdit) return;
    let maxLen = 6;
    for (const [k, cell] of Object.entries(activeSheetCells)) {
      const [rStr, cStr] = k.split(':');
      if (Number(cStr) !== col || !cell?.value) continue;
      const evaluated = formulaEngine.evaluateCell(activeSheet.name, Number(rStr), col);
      const disp = formatCellValue(evaluated, cell.style?.format);
      if (disp.length > maxLen) maxLen = disp.length;
    }
    const width = Math.max(64, Math.min(360, Math.round(maxLen * 8.2 + 24)));
    updateSheetMeta(activeSheet.id, {
      colWidths: { ...activeSheet.colWidths, [col]: width },
    });
  };

  const insertRowAt = (targetRow: number) => {
    if (!canEdit) return;
    const root = ydoc.getMap<Y.Map<unknown>>('cells');
    ydoc.transact(() => {
      let sm = root.get(activeSheet.id);
      if (!(sm instanceof Y.Map)) {
        sm = new Y.Map<unknown>();
        root.set(activeSheet.id, sm);
      }
      const entries: [number, number, CellData][] = [];
      sm.forEach((val, key) => {
        const [r, c] = key.split(':').map(Number);
        entries.push([r, c, val as CellData]);
      });
      sm.clear();
      for (const [r, c, val] of entries) {
        const dstR = r >= targetRow ? r + 1 : r;
        sm.set(cellKey(dstR, c), val);
      }
    });
  };

  const deleteRowAt = (targetRow: number) => {
    if (!canEdit) return;
    const root = ydoc.getMap<Y.Map<unknown>>('cells');
    ydoc.transact(() => {
      const sm = root.get(activeSheet.id);
      if (!(sm instanceof Y.Map)) return;
      const entries: [number, number, CellData][] = [];
      sm.forEach((val, key) => {
        const [r, c] = key.split(':').map(Number);
        if (r === targetRow) return;
        entries.push([r > targetRow ? r - 1 : r, c, val as CellData]);
      });
      sm.clear();
      for (const [r, c, val] of entries) {
        sm.set(cellKey(r, c), val);
      }
    });
  };

  const copySelection = () => {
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
  };

  const clearSelection = () => {
    if (!canEdit) return;
    const r1 = Math.min(selected.row, rangeEnd.row);
    const r2 = Math.max(selected.row, rangeEnd.row);
    const c1 = Math.min(selected.col, rangeEnd.col);
    const c2 = Math.max(selected.col, rangeEnd.col);
    const root = ydoc.getMap<Y.Map<unknown>>('cells');
    ydoc.transact(() => {
      const sm = root.get(activeSheet.id);
      if (!(sm instanceof Y.Map)) return;
      for (let r = r1; r <= r2; r++) {
        for (let c = c1; c <= c2; c++) {
          const key = cellKey(r, c);
          const existing = sm.get(key) as CellData | undefined;
          if (!existing?.style) sm.delete(key);
          else sm.set(key, { value: '', style: existing.style });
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
      const el = gridContainerRef.current;
      if (el) {
        el.scrollTo({
          top: Math.max(0, r * ROW_HEIGHT - el.clientHeight / 2),
          left: Math.max(0, (colLeftOffsets[c] ?? 0) - el.clientWidth / 2),
          behavior: 'smooth',
        });
      }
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

    const root = ydoc.getMap<Y.Map<unknown>>('cells');
    ydoc.transact(() => {
      let sm = root.get(activeSheet.id);
      if (!(sm instanceof Y.Map)) {
        sm = new Y.Map<unknown>();
        root.set(activeSheet.id, sm);
      }

      if (rowDelta >= colDelta) {
        const direction = targetRow > r2 ? 'down' : 'up';
        const count = direction === 'down' ? targetRow - r2 : r1 - targetRow;
        for (let c = c1; c <= c2; c++) {
          const src: string[] = [];
          const srcStyles: (CellStyle | undefined)[] = [];
          for (let r = r1; r <= r2; r++) {
            const cell = sm.get(cellKey(r, c)) as CellData | undefined;
            src.push(cell?.value ?? '');
            srcStyles.push(cell?.style);
          }
          const filled = generateAutoFillValues(src, count, direction, 'row');
          filled.forEach((val, idx) => {
            const dstR = direction === 'down' ? r2 + 1 + idx : r1 - 1 - idx;
            const style = srcStyles[idx % srcStyles.length];
            sm.set(cellKey(dstR, c), { value: val, style });
          });
        }
        setRangeEnd({ row: targetRow, col: c2 });
      } else {
        const direction = targetCol > c2 ? 'right' : 'left';
        const count = direction === 'right' ? targetCol - c2 : c1 - targetCol;
        for (let r = r1; r <= r2; r++) {
          const src: string[] = [];
          const srcStyles: (CellStyle | undefined)[] = [];
          for (let c = c1; c <= c2; c++) {
            const cell = sm.get(cellKey(r, c)) as CellData | undefined;
            src.push(cell?.value ?? '');
            srcStyles.push(cell?.style);
          }
          const filled = generateAutoFillValues(src, count, direction, 'col');
          filled.forEach((val, idx) => {
            const dstC = direction === 'right' ? c2 + 1 + idx : c1 - 1 - idx;
            const style = srcStyles[idx % srcStyles.length];
            sm.set(cellKey(r, dstC), { value: val, style });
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

  const deleteChart = (id: string) => {
    if (!canEdit) return;
    const chartsArr = ydoc.getArray<SheetChart>('charts');
    const idx = chartsArr.toArray().findIndex((c) => c.id === id);
    if (idx !== -1) chartsArr.delete(idx, 1);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const imported = await importSheetFile(file);
    applyImportedSheets(imported);
  };

  // Conditional formatting lookup
  const getConditionalStyle = (r: number, c: number, evaluated: unknown): { bg?: string; color?: string } => {
    const rules = activeSheet.conditionalRules ?? [];
    for (const rule of rules) {
      const rng = parseRange(rule.range);
      if (!rng) continue;
      if (r < rng.r1 || r > rng.r2 || c < rng.c1 || c > rng.c2) continue;
      const num = typeof evaluated === 'number' ? evaluated : toNumber(String(evaluated ?? ''));
      const target = Number(rule.value);
      let matched = false;
      if (rule.operator === 'lt' && Number.isFinite(num) && num < target) matched = true;
      if (rule.operator === 'gt' && Number.isFinite(num) && num > target) matched = true;
      if (rule.operator === 'eq' && String(evaluated ?? '').toLowerCase() === rule.value.toLowerCase()) matched = true;
      if (rule.operator === 'contains' && String(evaluated ?? '').toLowerCase().includes(rule.value.toLowerCase())) matched = true;
      if (matched) return { bg: rule.bg, color: rule.color };
    }
    return {};
  };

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

  // Live colored formula references
  const activeFormulaText = editing ? draftValue : (activeCellData?.value ?? '');
  const formulaRefs = useMemo(
    () => (activeFormulaText.startsWith('=') ? extractFormulaReferences(activeFormulaText) : []),
    [activeFormulaText]
  );

  // Compute auto-fill preview target bounds
  const fillPreviewBounds = useMemo(() => {
    if (!autoFillDrag) return null;
    const { targetRow, targetCol } = autoFillDrag;
    const rowDelta = targetRow > selR2 ? targetRow - selR2 : targetRow < selR1 ? selR1 - targetRow : 0;
    const colDelta = targetCol > selC2 ? targetCol - selC2 : targetCol < selC1 ? selC1 - targetCol : 0;
    if (rowDelta === 0 && colDelta === 0) return null;
    if (rowDelta >= colDelta) {
      return {
        r1: targetRow > selR2 ? selR2 + 1 : targetRow,
        r2: targetRow > selR2 ? targetRow : selR1 - 1,
        c1: selC1,
        c2: selC2,
      };
    }
    return {
      r1: selR1,
      r2: selR2,
      c1: targetCol > selC2 ? selC2 + 1 : targetCol,
      c2: targetCol > selC2 ? targetCol : selC1 - 1,
    };
  }, [autoFillDrag, selR1, selR2, selC1, selC2]);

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

  // Compute selection stats
  const selectionStats = useMemo(() => {
    if (selR1 === selR2 && selC1 === selC2) return null;
    let sum = 0;
    let count = 0;
    for (let r = selR1; r <= selR2; r++) {
      for (let c = selC1; c <= selC2; c++) {
        const v = formulaEngine.evaluateCell(activeSheet.name, r, c);
        if (typeof v === 'number' && Number.isFinite(v)) {
          sum += v;
          count++;
        }
      }
    }
    return count > 0 ? { sum, avg: sum / count, count } : null;
  }, [selR1, selR2, selC1, selC2, formulaEngine, activeSheet.name]);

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
        const el = gridContainerRef.current;
        if (!el) return;
        let left = 0;
        for (let c = 0; c < safeCol; c++) {
          left += targetSheet.colWidths?.[c] ?? DEFAULT_COL_WIDTH;
        }
        el.scrollTo({
          top: Math.max(0, safeRow * ROW_HEIGHT - el.clientHeight / 2),
          left: Math.max(0, left - el.clientWidth / 2),
          behavior: 'smooth',
        });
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
      rowId: `row:${selected.row}`,
      colId: `col:${selected.col}`,
      fallbackCell: addressFromRowCol(selected.row, selected.col),
    }),
    [activeSheet.id, selected.row, selected.col]
  );

  // Virtual row windowing for smooth 60fps scrolling even at 50,000 rows
  const overscan = 8;
  const startRow = Math.max(0, Math.floor(scrollState.top / ROW_HEIGHT) - overscan);
  const endRow = Math.min(
    activeSheet.rowCount - 1,
    Math.ceil((scrollState.top + scrollState.h) / ROW_HEIGHT) + overscan
  );
  const visibleRows: number[] = [];
  if (activeSheet.frozenRows > 0 && startRow > 0) {
    visibleRows.push(0);
  }
  for (let r = startRow; r <= endRow; r++) {
    if (activeSheet.frozenRows > 0 && r === 0 && startRow > 0) continue;
    visibleRows.push(r);
  }

  const totalWidth = useMemo(() => {
    let w = HEADER_COL_W;
    for (let c = 0; c < activeSheet.colCount; c++) w += getColWidth(c);
    return w;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSheet.colCount, activeSheet.colWidths]);

  const colLeftOffsets = useMemo(() => {
    const offsets: number[] = [];
    let acc = HEADER_COL_W;
    for (let c = 0; c < activeSheet.colCount; c++) {
      offsets.push(acc);
      acc += getColWidth(c);
    }
    return offsets;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSheet.colCount, activeSheet.colWidths]);

  const totalHeight = HEADER_ROW_H + activeSheet.rowCount * ROW_HEIGHT;

  useEffect(() => {
    try {
      localStorage.setItem(SHEETS_PREFS_KEY, JSON.stringify(viewSettings));
    } catch {
      // ignore storage errors
    }
  }, [viewSettings]);

  const updateViewSettings = useCallback((patch: Partial<SheetsViewSettings>) => {
    setViewSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const insertColAt = (targetCol: number) => {
    if (!canEdit) return;
    const root = ydoc.getMap<Y.Map<unknown>>('cells');
    ydoc.transact(() => {
      const sm = root.get(activeSheet.id);
      if (!(sm instanceof Y.Map)) return;
      const entries: [number, number, CellData][] = [];
      sm.forEach((val, key) => {
        const [r, c] = key.split(':').map(Number);
        entries.push([r, c, val as CellData]);
      });
      sm.clear();
      for (const [r, c, val] of entries) {
        sm.set(cellKey(r, c >= targetCol ? c + 1 : c), val);
      }
    });
  };

  const deleteColAt = (targetCol: number) => {
    if (!canEdit) return;
    const root = ydoc.getMap<Y.Map<unknown>>('cells');
    ydoc.transact(() => {
      const sm = root.get(activeSheet.id);
      if (!(sm instanceof Y.Map)) return;
      const entries: [number, number, CellData][] = [];
      sm.forEach((val, key) => {
        const [r, c] = key.split(':').map(Number);
        if (c === targetCol) return;
        entries.push([r, c > targetCol ? c - 1 : c, val as CellData]);
      });
      sm.clear();
      for (const [r, c, val] of entries) {
        sm.set(cellKey(r, c), val);
      }
    });
  };

  const clearSelectionFormatting = () => {
    if (!canEdit) return;
    const root = ydoc.getMap<Y.Map<unknown>>('cells');
    ydoc.transact(() => {
      const sm = root.get(activeSheet.id);
      if (!(sm instanceof Y.Map)) return;
      for (let r = selR1; r <= selR2; r++) {
        for (let c = selC1; c <= selC2; c++) {
          const key = cellKey(r, c);
          const cur = sm.get(key) as CellData | undefined;
          if (cur) sm.set(key, { value: cur.value });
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
        const root = ydoc.getMap<Y.Map<unknown>>('cells');
        ydoc.transact(() => {
          let sm = root.get(activeSheet.id);
          if (!(sm instanceof Y.Map)) {
            sm = new Y.Map<unknown>();
            root.set(activeSheet.id, sm);
          }
          rows.forEach((row, dr) => {
            row.forEach((val, dc) => {
              const key = cellKey(selected.row + dr, selected.col + dc);
              const existing = sm!.get(key) as CellData | undefined;
              sm!.set(key, { value: val, style: existing?.style });
            });
          });
        });
      })
      .catch(() => showSnackbar({ message: 'Clipboard blocked by browser.', tone: 'info' }));
  };

  const pasteFormatOnly = () => {
    if (!canEdit || !copiedStyle) {
      showSnackbar({ message: 'Copy a styled cell first.', tone: 'info' });
      return;
    }
    applyStyleToSelection(copiedStyle);
  };

  const pasteTranspose = () => {
    if (!canEdit) return;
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
    ydoc.transact(() => {
      rows.forEach((row, dr) => {
        row.forEach((val, dc) => {
          const r = selected.row + dr;
          const c = selected.col + dc;
          setCellValue(r, c, val);
          if (dr === 0) {
            const root = ydoc.getMap<Y.Map<unknown>>('cells');
            const sm = root.get(activeSheet.id);
            if (sm instanceof Y.Map) {
              const cur = sm.get(cellKey(r, c)) as CellData | undefined;
              sm.set(cellKey(r, c), { value: cur?.value ?? val, style: { ...cur?.style, bold: true, bg: '#E6F4EA', color: '#0D5524' } });
            }
          }
        });
      });
    });
    showSnackbar({ message: 'Inserted prebuilt table.', tone: 'success' });
  };

  const removeDuplicateRows = () => {
    if (!canEdit) return;
    const root = ydoc.getMap<Y.Map<unknown>>('cells');
    const sm = root.get(activeSheet.id);
    if (!(sm instanceof Y.Map)) return;
    const rowsMap = new Map<number, Map<number, CellData>>();
    let maxCol = 0;
    sm.forEach((v, k) => {
      const [r, c] = k.split(':').map(Number);
      if (!rowsMap.has(r)) rowsMap.set(r, new Map());
      rowsMap.get(r)!.set(c, v as CellData);
      if (c > maxCol) maxCol = c;
    });
    const seen = new Set<string>();
    const kept: Map<number, CellData>[] = [];
    let removed = 0;
    Array.from(rowsMap.keys()).sort((a, b) => a - b).forEach((r) => {
      const cols = rowsMap.get(r)!;
      const sig = Array.from({ length: maxCol + 1 }, (_, c) => (cols.get(c)?.value ?? '').trim()).join('\x1f');
      if (seen.has(sig)) {
        removed += 1;
      } else {
        seen.add(sig);
        kept.push(cols);
      }
    });
    if (removed > 0) {
      ydoc.transact(() => {
        sm.clear();
        kept.forEach((cols, newR) => {
          cols.forEach((data, c) => sm.set(cellKey(newR, c), data));
        });
      });
    }
    showSnackbar({ message: removed > 0 ? `Removed ${removed} duplicate row(s).` : 'No duplicate rows found.', tone: 'info' });
  };

  const trimWhitespaceInSheet = () => {
    if (!canEdit) return;
    const root = ydoc.getMap<Y.Map<unknown>>('cells');
    const sm = root.get(activeSheet.id);
    if (!(sm instanceof Y.Map)) return;
    let changed = 0;
    ydoc.transact(() => {
      sm.forEach((v, k) => {
        const cur = v as CellData;
        if (typeof cur?.value === 'string') {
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

  const toggleAlternatingColors = () => {
    if (!canEdit) return;
    const root = ydoc.getMap<Y.Map<unknown>>('cells');
    ydoc.transact(() => {
      let sm = root.get(activeSheet.id);
      if (!(sm instanceof Y.Map)) {
        sm = new Y.Map<unknown>();
        root.set(activeSheet.id, sm);
      }
      const maxR = selR2 > selR1 ? selR2 : Math.max(selR1 + 9, 9);
      const maxC = selC2 > selC1 ? selC2 : Math.max(selC1 + 4, 4);
      for (let r = selR1; r <= maxR; r++) {
        for (let c = selC1; c <= maxC; c++) {
          const key = cellKey(r, c);
          const cur = (sm.get(key) as CellData | undefined) ?? { value: '' };
          const bg = r === selR1 ? '#E6F4EA' : (r - selR1) % 2 === 1 ? '#F8FAFD' : '#FFFFFF';
          sm.set(key, { ...cur, style: { ...cur.style, bg, bold: r === selR1 ? true : cur.style?.bold } });
        }
      }
    });
  };

  const handleAddConditionalRule = (rule: Omit<ConditionalRule, 'id'>) => {
    if (!canEdit) return;
    const next = [...(activeSheet.conditionalRules ?? []), { ...rule, id: uid('cf') }];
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
    const root = ydoc.getMap<Y.Map<unknown>>('cells');
    const sm = root.get(activeSheet.id);
    if (!(sm instanceof Y.Map)) return 0;
    let matches = 0;
    let firstMatch: { r: number; c: number } | null = null;
    const updates: [string, CellData][] = [];
    sm.forEach((v, k) => {
      const cur = v as CellData;
      if (typeof cur?.value === 'string' && cur.value.toLowerCase().includes(q)) {
        matches += 1;
        const [r, c] = k.split(':').map(Number);
        if (!firstMatch) firstMatch = { r, c };
        if (replaceAll && canEdit) {
          const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          updates.push([k, { ...cur, value: cur.value.replace(new RegExp(escaped, 'gi'), replace) }]);
        }
      }
    });
    if (updates.length > 0) {
      ydoc.transact(() => {
        updates.forEach(([k, val]) => sm.set(k, val));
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
      ydoc.transact(() => {
        const root = ydoc.getMap<Y.Map<unknown>>('cells');
        const sm = root.get(activeSheet.id);
        if (!(sm instanceof Y.Map)) return;
        for (let c = 0; c < Math.min(activeSheet.colCount, 12); c++) {
          const key = cellKey(selected.row, c);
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
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, selR1, selR2, selC1, selC2, activeSheet.id]);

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
        onOpenCharts: () => toggleRightPanel('charts'),
        onOpenChartModal: () => setChartModalOpen(true),
        onPasteFormat: pasteFormatOnly,
        onPasteTranspose: pasteTranspose,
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
      { label: t('sheetsClearCells'), icon: <Eraser className="w-4 h-4" />, disabled: !canEdit, dividerBefore: true, onClick: clearSelection },
      { label: t('sheetsSortAsc'), icon: <ArrowUpDown className="w-4 h-4" />, disabled: !canEdit, onClick: () => sortActiveColumn(true) },
      { label: t('sheetsSortDesc'), icon: <ArrowUpDown className="w-4 h-4" />, disabled: !canEdit, onClick: () => sortActiveColumn(false) },
      { label: t('addComment'), icon: <MessageSquarePlus className="w-4 h-4" />, dividerBefore: true, onClick: () => toggleRightPanel('comments') },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, canEdit, selected.row]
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
      <button type="button" onClick={() => applyStyleToSelection({ align: 'left' })} disabled={!canEdit} aria-label="Align left" className="p-1.5 rounded-full text-[#444746] hover:bg-[#DCE7DE] disabled:opacity-35"><AlignLeft className="w-4 h-4" /></button>
      <button type="button" onClick={() => applyStyleToSelection({ align: 'center' })} disabled={!canEdit} aria-label="Align center" className="p-1.5 rounded-full text-[#444746] hover:bg-[#DCE7DE] disabled:opacity-35"><AlignCenter className="w-4 h-4" /></button>
      <button type="button" onClick={() => applyStyleToSelection({ align: 'right' })} disabled={!canEdit} aria-label="Align right" className="p-1.5 rounded-full text-[#444746] hover:bg-[#DCE7DE] disabled:opacity-35"><AlignRight className="w-4 h-4" /></button>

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

          {/* Formula autocomplete popup & active function helper tooltip */}
          {viewSettings.formulaAutocomplete && acVisible && acState && (
            <div className="absolute left-3 sm:left-28 top-full mt-1 z-40">
              <FormulaAutocompletePopup
                matches={acState.matches}
                activeIndex={acActiveIndex}
                onSelect={applyAutocompleteFn}
                onHover={setAcActiveIndex}
              />
            </div>
          )}

          {viewSettings.formulaAutocomplete && helperVisible && activeCall && (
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

        {/* Virtualized Grid Viewport */}
        <div
          ref={gridContainerRef}
          tabIndex={0}
          onKeyDown={handleGridKeyDown}
          onScroll={(e) => {
            const target = e.currentTarget;
            setScrollState({
              top: target.scrollTop,
              left: target.scrollLeft,
              h: target.clientHeight,
              w: target.clientWidth,
            });
          }}
          data-testid="sheets-grid"
          className="flex-1 overflow-auto thin-scrollbar relative outline-none bg-white select-none"
        >
          <div
            style={{
              width: totalWidth,
              height: totalHeight,
              position: 'relative',
              zoom: viewSettings.zoom !== 100 ? viewSettings.zoom / 100 : undefined,
            }}
          >
            {/* Combined sticky corner + column letters header row */}
            <div
              style={{ top: 0, height: HEADER_ROW_H, width: totalWidth }}
              className="sticky left-0 z-30 flex bg-[#F8FAFD] border-b border-[#D7DBE0]"
            >
              <div
                style={{ width: HEADER_COL_W, left: 0 }}
                className="sticky z-40 shrink-0 h-full bg-[#F8FAFD] border-r border-[#D7DBE0]"
              />
              {Array.from({ length: activeSheet.colCount }).map((_, c) => {
                const w = getColWidth(c);
                const isActiveCol = c >= selC1 && c <= selC2;
                return (
                  <div
                    key={c}
                    style={{ width: w }}
                    className={`relative shrink-0 h-full border-r border-[#D7DBE0] flex items-center justify-center text-[11px] font-semibold font-mono ${
                      isActiveCol ? 'bg-[#CEEAD6]/70 text-[#0D5524]' : 'text-[#444746]'
                    }`}
                  >
                    <span>{colToLetter(c)}</span>
                    {activeSheet.filterEnabled && <ChevronDown className="w-3 h-3 ml-1 text-[#5F6368]" />}
                    {canEdit && (
                      <div
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          setResizingCol({ col: c, startX: e.clientX, startW: w });
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          autoFitColumn(c);
                        }}
                        title="Double-click to auto-fit"
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#137333]/50"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            {/* Colored Formula Reference Highlight Overlays inside Grid */}
            {formulaRefs.map((ref, idx) => {
              if (ref.sheetName && ref.sheetName !== activeSheet.name) return null;
              const left = colLeftOffsets[ref.c1];
              const rightEnd = colLeftOffsets[ref.c2] !== undefined ? colLeftOffsets[ref.c2] + getColWidth(ref.c2) : undefined;
              if (left === undefined || rightEnd === undefined) return null;
              const top = HEADER_ROW_H + ref.r1 * ROW_HEIGHT;
              const height = (ref.r2 - ref.r1 + 1) * ROW_HEIGHT;
              return (
                <div
                  key={`fref-${idx}`}
                  data-testid="formula-ref-overlay"
                  style={{
                    left,
                    top,
                    width: rightEnd - left,
                    height,
                    borderColor: ref.color,
                    backgroundColor: `${ref.color}12`,
                  }}
                  className="pointer-events-none absolute border-2 border-dashed z-[25] rounded-[2px]"
                />
              );
            })}

            {/* Auto-fill Drag Preview Box */}
            {fillPreviewBounds && colLeftOffsets[fillPreviewBounds.c1] !== undefined && (
              <div
                style={{
                  left: colLeftOffsets[fillPreviewBounds.c1],
                  top: HEADER_ROW_H + fillPreviewBounds.r1 * ROW_HEIGHT,
                  width:
                    (colLeftOffsets[fillPreviewBounds.c2] ?? colLeftOffsets[fillPreviewBounds.c1]) +
                    getColWidth(fillPreviewBounds.c2) -
                    colLeftOffsets[fillPreviewBounds.c1],
                  height: (fillPreviewBounds.r2 - fillPreviewBounds.r1 + 1) * ROW_HEIGHT,
                }}
                className="pointer-events-none absolute border-2 border-dashed border-[#137333] bg-[#CEEAD6]/20 z-[26]"
              />
            )}

            {/* Isolated awareness presence overlay — never re-renders grid cells */}
            <RemoteSheetPresenceOverlay
              awarenessStore={session.awarenessStore}
              currentUserId={user.id}
              activeSheetId={activeSheet.id}
              colLeftOffsets={colLeftOffsets}
              getColWidth={getColWidth}
              headerRowHeight={HEADER_ROW_H}
              rowHeight={ROW_HEIGHT}
              rowCount={activeSheet.rowCount}
              colCount={activeSheet.colCount}
            />

            {/* Virtualized rows */}
            {visibleRows.map((r) => {
              const isFrozen = activeSheet.frozenRows > 0 && r === 0;
              const y = isFrozen ? HEADER_ROW_H : HEADER_ROW_H + r * ROW_HEIGHT;
              const isActiveRow = r >= selR1 && r <= selR2;

              return (
                <div
                  key={r}
                  style={{
                    position: isFrozen ? 'sticky' : 'absolute',
                    top: y,
                    left: 0,
                    width: totalWidth,
                    height: ROW_HEIGHT,
                    zIndex: isFrozen ? 15 : 1,
                  }}
                  className="flex"
                >
                  {/* Row number header */}
                  <div
                    style={{ width: HEADER_COL_W }}
                    className={`sticky left-0 z-10 shrink-0 h-full border-r border-b border-[#D7DBE0] flex items-center justify-center text-[11px] font-mono tabular-nums ${
                      isActiveRow ? 'bg-[#CEEAD6]/70 text-[#0D5524] font-semibold' : 'bg-[#F8FAFD] text-[#5F6368]'
                    }`}
                  >
                    {r + 1}
                  </div>

                  {/* Cells in row */}
                  {Array.from({ length: activeSheet.colCount }).map((_, c) => {
                    const w = getColWidth(c);
                    const key = cellKey(r, c);
                    const cell = activeSheetCells[key];
                    const raw = cell?.value ?? '';
                    const style = cell?.style ?? {};
                    const isPrimary = selected.row === r && selected.col === c;
                    const isFillCorner = canEdit && !editing && r === selR2 && c === selC2;
                    const inSelection = r >= selR1 && r <= selR2 && c >= selC1 && c <= selC2;

                    const evaluated = raw !== '' ? formulaEngine.evaluateCell(activeSheet.name, r, c) : null;
                    const displayText = evaluated !== null ? formatCellValue(evaluated, style.format) : '';
                    const errFlag = isError(evaluated);
                    const condStyle = raw !== '' ? getConditionalStyle(r, c, evaluated) : {};
                    const addr = addressFromRowCol(r, c);

                    const textAlign =
                      style.align ??
                      (typeof evaluated === 'number' && !errFlag ? 'right' : 'left');

                    return (
                      <div
                        key={c}
                        style={{
                          width: w,
                          backgroundColor: condStyle.bg ?? style.bg ?? (inSelection && !isPrimary ? '#E8F5EB' : isFrozen ? '#F8FAFD' : '#FFFFFF'),
                          color: errFlag ? '#D93025' : (condStyle.color ?? style.color ?? '#1F1F1F'),
                          fontWeight: style.bold ? 600 : 400,
                          fontStyle: style.italic ? 'italic' : 'normal',
                          textDecoration: style.strike ? 'line-through' : style.underline ? 'underline' : 'none',
                          fontSize: style.fontSize ? `${style.fontSize}px` : undefined,
                          textAlign,
                        }}
                        onMouseDown={(e) => {
                          if (e.button !== 0) return;
                          if (editing && !isPrimary) commitEdit();
                          if (e.shiftKey) {
                            setRangeEnd({ row: r, col: c });
                          } else {
                            setSelected({ row: r, col: c });
                            setRangeEnd({ row: r, col: c });
                            setIsSelecting(true);
                          }
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          if (!inSelection) {
                            setSelected({ row: r, col: c });
                            setRangeEnd({ row: r, col: c });
                          }
                          setCellCtxMenu({ open: true, x: e.clientX, y: e.clientY });
                        }}
                        onMouseEnter={() => {
                          if (autoFillDrag) {
                            setAutoFillDrag({ targetRow: r, targetCol: c });
                          } else if (isSelecting) {
                            setRangeEnd({ row: r, col: c });
                          }
                        }}
                        onDoubleClick={() => startEditing()}
                        data-cell={addr}
                        className={`relative shrink-0 h-full ${viewSettings.showGridlines ? 'border-r border-b border-[#E1E3E1]' : 'border-r border-b border-transparent'} px-2 flex items-center text-[13px] tabular-nums cursor-cell ${
                          isPrimary ? 'z-20 ring-2 ring-inset ring-[#137333]' : ''
                        }`}
                      >
                        {isPrimary && editing ? (
                          <input
                            ref={editInputRef}
                            aria-label={`Edit cell ${addr}`}
                            value={draftValue}
                            onFocus={(e) => {
                              editingSourceRef.current = 'cell';
                              syncCaret(e.currentTarget);
                            }}
                            onChange={(e) => {
                              editingSourceRef.current = 'cell';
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
                            onKeyDown={(e) => handleFormulaKeyDown(e, 'cell')}
                            onBlur={() => commitEdit()}
                            className="w-full h-full bg-white text-[#1F1F1F] font-mono text-[13px] outline-none"
                          />
                        ) : (
                          <span
                            className={`w-full ${style.wrap ? 'whitespace-normal leading-tight' : 'truncate'} ${textAlign === 'right' ? 'text-right' : textAlign === 'center' ? 'text-center' : 'text-left'}`}
                          >
                            {viewSettings.showFormulas && raw.startsWith('=') ? raw : displayText}
                          </span>
                        )}

                        {/* Auto-Fill Handle */}
                        {isFillCorner && (
                          <div
                            data-testid="sheets-autofill-handle"
                            title={t('sheetsAutoFillHint')}
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              setAutoFillDrag({ targetRow: r, targetCol: c });
                            }}
                            className="absolute -right-[4px] -bottom-[4px] w-[8px] h-[8px] bg-[#137333] border border-white cursor-crosshair z-30 hover:scale-125 transition-transform"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
            <span className="sr-only" data-offset-debug={colLeftOffsets.length} />
          </div>
        </div>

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
            {selectionStats && (
              <span>
                Sum: <strong className="text-[#1F1F1F]">{selectionStats.sum.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong>
                {' · '}
                Avg: <strong className="text-[#1F1F1F]">{selectionStats.avg.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong>
                {' · '}
                Count: <strong className="text-[#1F1F1F]">{selectionStats.count}</strong>
              </span>
            )}
            <span>{activeSheet.rowCount.toLocaleString()}</span>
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
        <aside aria-label="Embedded charts" className="no-print w-full sm:w-[360px] shrink-0 bg-slate-50 border-l border-slate-200 flex flex-col h-full z-20">
          <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-900">Charts</h2>
            <div className="flex items-center gap-1">
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setChartModalOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              )}
              <button type="button" onClick={() => setRightPanel('none')} aria-label="Close charts panel" className="p-1 rounded hover:bg-slate-100 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto thin-scrollbar p-3 space-y-3">
            {charts.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">No charts yet. Click Add to visualize a range.</p>
            ) : (
              charts.map((chart) => {
                const targetSheet = sheets.find((s) => s.id === chart.sheetId) ?? activeSheet;
                const data = extractChartSeries(chart, targetSheet.name, rawBySheetName);
                return (
                  <div key={chart.id} className="relative group">
                    <ChartView title={chart.title} type={chart.type} data={data} color={chart.color} />
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => deleteChart(chart.id)}
                        aria-label={`Delete chart ${chart.title}`}
                        className="absolute top-2.5 right-2.5 p-1 rounded bg-white/90 text-slate-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>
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
        onAddNamedRange={(name, range) => setNamedRanges((prev) => [...prev, { id: uid('nr'), name, range, sheetId: activeSheet.id }])}
        onDeleteNamedRange={(id) => setNamedRanges((prev) => prev.filter((nr) => nr.id !== id))}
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

      <MobileFloatingToolbar
        accent="#137333"
        accentTint="#CEEAD6"
        actions={[
          { id: 'currency', label: 'Currency', icon: <DollarSign className="w-4 h-4" />, disabled: !canEdit, onClick: () => applyStyleToSelection({ format: 'currency' }) },
          { id: 'percent', label: 'Percent', icon: <Percent className="w-4 h-4" />, disabled: !canEdit, onClick: () => applyStyleToSelection({ format: 'percent' }) },
          { id: 'bold', label: 'Bold', icon: <Bold className="w-4 h-4" />, active: Boolean(activeCellStyle.bold), disabled: !canEdit, onClick: () => applyStyleToSelection({ bold: !activeCellStyle.bold }) },
          { id: 'charts', label: t('sheetsCharts'), icon: <BarChart3 className="w-4 h-4" />, active: rightPanel === 'charts', onClick: () => toggleRightPanel('charts') },
        ]}
        primaryAction={{
          id: 'add-sheet',
          label: 'Add sheet',
          icon: <Plus className="w-5 h-5" />,
          disabled: !canEdit,
          onClick: addSheet,
        }}
      />
    </EditorShell>
  );
}
