import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FenwickAxis } from '../../lib/sheets/fenwick';
import {
  addressFromRowCol,
  cellKey,
  colToLetter,
  formatCellValue,
  formatCellValueWithColor,
  isError,
  parseCellAddress,
  parseSparklineValue,
  type CellValue,
  type FormulaEngine,
  type SparklineSpec,
  type SpillRangeInfo,
} from '../../lib/sheets/formulaEngine';
import { pickReadableTextColor, resolveColorScaleBg } from '../../lib/sheets/dataTools';
import type { FormulaRefSpan } from '../../lib/sheets/formulaRefs';
import type { ActiveFunctionCall, FormulaAutocompleteResult } from '../../lib/sheets/formulaAssist';
import {
  buildMergeLookup,
  computeTextOverflowCols,
  expandSelectionForMerges,
  getChipColors,
  getEffectiveWrapMode,
  getMergeForCell,
  isCellInProtectedRange,
  isCheckboxCell,
  isCheckboxChecked,
  parseProtectedRanges,
  wrapTextLines,
  type MergeLookup,
} from '../../lib/sheets/gridLayout';
import {
  getConditionalFormattingStyle,
  resolveAlternatingBandBounds,
  resolveCellStyle,
  resolveConditionalRulesBounds,
} from '../../lib/sheets/layeredStyles';
import type { AwarenessStore } from '../../lib/crdt/workspaceDoc';
import type {
  AlternatingColorBand,
  CellAlign,
  CellBorderSide,
  CellData,
  CellRotation,
  CellStyle,
  CommentThread,
  SheetMeta,
} from '../../lib/types';
import { FloatingCellEditor } from './FloatingCellEditor';

export const DEFAULT_ROW_HEIGHT = 28;
export const DEFAULT_COL_WIDTH = 112;
export const HEADER_COL_W = 48;
export const HEADER_ROW_H = 26;

const SELECTION_BLUE = '#1A73E8';
const SELECTION_FILL = 'rgba(26, 115, 232, 0.10)';
const HEADER_BG = '#F8FAFD';
const HEADER_ACTIVE_BG = '#D2E3FC';
const HEADER_ACTIVE_TEXT = '#174EA6';
const HEADER_TEXT = '#444746';
const HEADER_BORDER = '#D7DBE0';
const GRIDLINE_COLOR = '#E1E3E1';
const FREEZE_LINE_COLOR = '#80868B';
const FREEZE_LINE_ACTIVE = '#1A73E8';
const NOTE_TRIANGLE_COLOR = '#F59E0B';
const COMMENT_TRIANGLE_COLOR = '#E37400';

export interface SheetCanvasGridProps {
  sheet: SheetMeta;
  cells: Record<string, CellData>;
  rowIds?: string[];
  colIds?: string[];
  rowIndexById?: Map<string, number>;
  colIndexById?: Map<string, number>;
  defaultStyle?: CellStyle;
  alternatingBands?: AlternatingColorBand[];
  colStyles?: Record<string, CellStyle>;
  rowStyles?: Record<string, CellStyle>;
  formulaEngine: FormulaEngine;
  formulaRefs: FormulaRefSpan[];
  locale?: string;
  getEvalValue?: (sheetName: string, row: number, col: number) => CellValue;
  spillRanges?: SpillRangeInfo[];
  getSparkline?: (sheetName: string, row: number, col: number) => SparklineSpec | null;
  hiddenRows?: Set<number>;
  selected: { row: number; col: number };
  rangeEnd: { row: number; col: number };
  canEdit: boolean;
  showGridlines: boolean;
  showFormulas: boolean;
  zoom: number;
  editing: boolean;
  editingSource: 'bar' | 'cell';
  draftValue: string;
  formulaCaret: number;
  isFormulaPointing: boolean;
  showAutocomplete: boolean;
  acState: FormulaAutocompleteResult | null;
  acVisible: boolean;
  acActiveIndex: number;
  helperVisible: boolean;
  activeCall: ActiveFunctionCall | null;
  helperCollapsed: boolean;
  threads: CommentThread[];
  awarenessStore?: AwarenessStore;
  currentUserId: string;
  autoFillHint?: string;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onSelectRange: (sel: { row: number; col: number }, end: { row: number; col: number }) => void;
  onStartEditing: (initialText?: string) => void;
  onDraftChange: (nextVal: string, nextCaret: number) => void;
  onCaretChange: (nextCaret: number) => void;
  onEditorFocusSource: () => void;
  onEditorKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onEditorBlur: (e: React.FocusEvent<HTMLDivElement>) => void;
  onSelectAc: (fnName: string) => void;
  onHoverAc: (idx: number) => void;
  onToggleHelperCollapse: () => void;
  onCloseHelper: () => void;
  onGridKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onContextMenuCell: (clientX: number, clientY: number, row: number, col: number) => void;
  onFormulaPointStart: (row: number, col: number) => void;
  onFormulaPointDrag: (row: number, col: number) => void;
  onFormulaPointEnd: () => void;
  onAutoFillCommit: (targetRow: number, targetCol: number) => void;
  onAutoFillDoubleClick: () => void;
  onResizeCols: (cols: number[], width: number) => void;
  onResizeRows: (rows: number[], height: number) => void;
  onFreezeChange: (frozenRows: number, frozenCols: number) => void;
  onToggleCheckbox: (row: number, col: number) => void;
  onSelectDropdownValue: (row: number, col: number, value: string) => void;
  onBlockedProtectedEdit: (desc?: string) => void;
  scrollToCellRef?: React.MutableRefObject<((row: number, col: number) => void) | null>;
}

interface HitTarget {
  kind:
    | 'corner'
    | 'col-header'
    | 'col-resize'
    | 'row-header'
    | 'row-resize'
    | 'freeze-row'
    | 'freeze-col'
    | 'cell'
    | 'empty';
  row: number;
  col: number;
}

interface CellCommentInfo {
  count: number;
  preview: string;
  author: string;
}

interface HoverTooltipState {
  x: number;
  y: number;
  note?: string;
  comment?: CellCommentInfo;
}

interface DropdownMenuState {
  row: number;
  col: number;
  left: number;
  top: number;
  width: number;
  options: string[];
  currentValue: string;
  customColors?: Record<string, { bg: string; fg: string }>;
}

function getFontString(style: CellStyle, defaultSize = 13): string {
  const size = style.fontSize ?? defaultSize;
  const weight = style.bold ? '600' : '400';
  const italic = style.italic ? 'italic ' : '';
  const family = '"DM Sans", ui-sans-serif, system-ui, -apple-system, sans-serif';
  return `${italic}${weight} ${size}px ${family}`;
}

function getMonoFontString(style: CellStyle, defaultSize = 13): string {
  const size = style.fontSize ?? defaultSize;
  const weight = style.bold ? '600' : '400';
  const italic = style.italic ? 'italic ' : '';
  return `${italic}${weight} ${size}px "JetBrains Mono", ui-monospace, monospace`;
}

function createCrosshatchPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const tile = document.createElement('canvas');
  tile.width = 10;
  tile.height = 10;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  tctx.strokeStyle = 'rgba(100, 116, 139, 0.24)';
  tctx.lineWidth = 1;
  tctx.beginPath();
  tctx.moveTo(-1, 11);
  tctx.lineTo(11, -1);
  tctx.moveTo(-1, 1);
  tctx.lineTo(1, -1);
  tctx.moveTo(9, 11);
  tctx.lineTo(11, 9);
  tctx.stroke();
  return ctx.createPattern(tile, 'repeat');
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function normalizeBorderSide(side: CellBorderSide | undefined, fallbackBox?: boolean) {
  if (side && typeof side === 'object') {
    return {
      color: side.color ?? '#1F1F1F',
      width: Math.max(1, side.width ?? 1),
      style: side.style ?? 'solid',
    };
  }
  if (side === true || (side === undefined && fallbackBox)) {
    return { color: '#334155', width: 1, style: 'solid' as const };
  }
  return null;
}

function drawBorderLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  spec: { color: string; width: number; style: 'solid' | 'dashed' | 'dotted' }
): void {
  ctx.save();
  ctx.strokeStyle = spec.color;
  ctx.lineWidth = spec.width;
  if (spec.style === 'dashed') ctx.setLineDash([4, 3]);
  else if (spec.style === 'dotted') ctx.setLineDash([1.5, 2.5]);
  const off = spec.width % 2 === 1 ? 0.5 : 0;
  ctx.beginPath();
  ctx.moveTo(Math.round(x1) + off, Math.round(y1) + off);
  ctx.lineTo(Math.round(x2) + off, Math.round(y2) + off);
  ctx.stroke();
  ctx.restore();
}

export function SheetCanvasGrid({
  sheet,
  cells,
  rowIds,
  colIds,
  rowIndexById,
  colIndexById,
  defaultStyle,
  alternatingBands,
  colStyles,
  rowStyles,
  formulaEngine,
  formulaRefs,
  locale,
  getEvalValue,
  spillRanges,
  getSparkline,
  hiddenRows,
  selected,
  rangeEnd,
  canEdit,
  showGridlines,
  showFormulas,
  zoom,
  editing,
  editingSource,
  draftValue,
  formulaCaret,
  isFormulaPointing,
  showAutocomplete,
  acState,
  acVisible,
  acActiveIndex,
  helperVisible,
  activeCall,
  helperCollapsed,
  threads,
  awarenessStore,
  currentUserId,
  autoFillHint = 'Drag to fill series · Double-click to fill down',
  scrollContainerRef,
  onSelectRange,
  onStartEditing,
  onDraftChange,
  onCaretChange,
  onEditorFocusSource,
  onEditorKeyDown,
  onEditorBlur,
  onSelectAc,
  onHoverAc,
  onToggleHelperCollapse,
  onCloseHelper,
  onGridKeyDown,
  onContextMenuCell,
  onFormulaPointStart,
  onFormulaPointDrag,
  onFormulaPointEnd,
  onAutoFillCommit,
  onAutoFillDoubleClick,
  onResizeCols,
  onResizeRows,
  onFreezeChange,
  onToggleCheckbox,
  onSelectDropdownValue,
  onBlockedProtectedEdit,
  scrollToCellRef,
}: SheetCanvasGridProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const measureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const crosshatchRef = useRef<CanvasPattern | null>(null);
  const rafRef = useRef<number | null>(null);

  const [viewportSize, setViewportSize] = useState({ width: 1000, height: 600 });
  const [scrollPos, setScrollPos] = useState({ left: 0, top: 0 });
  const [cursorStyle, setCursorStyle] = useState<string>('cell');
  const [hoverTooltip, setHoverTooltip] = useState<HoverTooltipState | null>(null);
  const [dropdownMenu, setDropdownMenu] = useState<DropdownMenuState | null>(null);
  const [awarenessTick, setAwarenessTick] = useState(0);

  // Local interactive drag states (refs for 60fps zero-lag + state only for overlays)
  const dragStateRef = useRef<
    | null
    | { kind: 'select'; anchorRow: number; anchorCol: number }
    | { kind: 'select-col'; anchorCol: number }
    | { kind: 'select-row'; anchorRow: number }
    | { kind: 'formula-point' }
    | { kind: 'autofill'; targetRow: number; targetCol: number }
    | { kind: 'resize-col'; col: number; startX: number; startW: number; targetCols: number[]; currentW: number }
    | { kind: 'resize-row'; row: number; startY: number; startH: number; targetRows: number[]; currentH: number }
    | { kind: 'freeze-row'; previewRows: number }
    | { kind: 'freeze-col'; previewCols: number }
  >(null);

  const [dragPreview, setDragPreview] = useState<{
    kind: 'autofill' | 'resize-col' | 'resize-row' | 'freeze-row' | 'freeze-col';
    targetRow?: number;
    targetCol?: number;
    guidePos?: number;
    freezeCount?: number;
    badgeText?: string;
  } | null>(null);

  const scale = Math.max(0.5, Math.min(2.5, zoom / 100));

  const getMeasureCtx = useCallback(() => {
    if (!measureCanvasRef.current) {
      measureCanvasRef.current = document.createElement('canvas');
    }
    return measureCanvasRef.current.getContext('2d');
  }, []);

  // Build merge lookup & protected range lookup
  const mergeLookup: MergeLookup = useMemo(
    () => buildMergeLookup(sheet.mergedCells),
    [sheet.mergedCells]
  );
  const protectedRanges = useMemo(
    () => parseProtectedRanges(sheet.protectedRanges),
    [sheet.protectedRanges]
  );

  // Resolve alternating color bands & conditional formatting bounds once per frame
  const resolvedBands = useMemo(() => {
    const list = alternatingBands ?? sheet.alternatingBands ?? [];
    return list
      .map((b) => resolveAlternatingBandBounds(b, rowIndexById, colIndexById))
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [alternatingBands, sheet.alternatingBands, rowIndexById, colIndexById]);

  const resolvedCondRules = useMemo(
    () => resolveConditionalRulesBounds(sheet.conditionalRules, rowIndexById, colIndexById),
    [sheet.conditionalRules, rowIndexById, colIndexById]
  );

  // Map open comments anchored to cells on this sheet (supports stable rowId/colId + legacy)
  const commentMap = useMemo(() => {
    const map = new Map<string, CellCommentInfo>();
    for (const th of threads) {
      if (th.status === 'resolved') continue;
      let row = -1;
      let col = -1;
      if (th.anchor?.kind === 'sheet') {
        if (th.anchor.sheetId !== sheet.id) continue;
        const rFromMap = rowIndexById?.get(th.anchor.rowId);
        const cFromMap = colIndexById?.get(th.anchor.colId);
        if (rFromMap !== undefined && cFromMap !== undefined) {
          row = rFromMap;
          col = cFromMap;
        } else {
          const rNum = th.anchor.rowId.startsWith('row:') ? Number(th.anchor.rowId.slice(4)) : NaN;
          const cNum = th.anchor.colId.startsWith('col:') ? Number(th.anchor.colId.slice(4)) : NaN;
          if (Number.isFinite(rNum) && Number.isFinite(cNum)) {
            row = rNum;
            col = cNum;
          } else if (th.anchor.fallbackCell) {
            const parsed = parseCellAddress(th.anchor.fallbackCell);
            if (parsed) {
              row = parsed.row;
              col = parsed.col;
            }
          }
        }
      } else if (th.anchorRef) {
        const parts = th.anchorRef.split('!');
        const sheetPart = parts.length > 1 ? parts[0] : undefined;
        if (sheetPart && sheetPart !== sheet.name) continue;
        const parsed = parseCellAddress(parts.length > 1 ? parts[1] : parts[0]);
        if (parsed) {
          row = parsed.row;
          col = parsed.col;
        }
      }
      if (row < 0 || col < 0) continue;
      const key = cellKey(row, col);
      const firstBody = th.comments[0]?.body ?? '';
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, {
          count: 1,
          preview: firstBody,
          author: th.createdBy,
        });
      }
    }
    return map;
  }, [threads, sheet.id, sheet.name, rowIndexById, colIndexById]);

  // Build column FenwickAxis
  const colAxis = useMemo(
    () => new FenwickAxis(sheet.colCount, DEFAULT_COL_WIDTH, sheet.colWidths),
    [sheet.colCount, sheet.colWidths]
  );

  // Compute auto-expanded row heights for wrapped or rotated cells, layered beneath explicit user rowHeights
  const effectiveRowOverrides = useMemo(() => {
    const out: Record<number, number> = {};
    // First seed explicit heights
    if (sheet.rowHeights) {
      for (const [k, v] of Object.entries(sheet.rowHeights)) {
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
          out[Number(k)] = v;
        }
      }
    }
    const mctx = getMeasureCtx();
    if (!mctx) return out;

    for (const [key, cell] of Object.entries(cells)) {
      if (!cell?.value) continue;
      const [rStr, cStr] = key.split(':');
      const r = Number(rStr);
      const c = Number(cStr);
      if (!Number.isFinite(r) || !Number.isFinite(c) || r < 0 || r >= sheet.rowCount) continue;

      const style = resolveCellStyle({
        row: r,
        col: c,
        rowId: rowIds?.[r],
        colId: colIds?.[c],
        defaultStyle,
        resolvedBands,
        colStyles,
        rowStyles,
        cellStyle: cell.style,
      });
      const wrapMode = getEffectiveWrapMode({ value: cell.value, style });
      const rotation = style.rotation ?? 0;
      const hasNewline = cell.value.includes('\n');
      if (wrapMode !== 'wrap' && !rotation && !hasNewline) continue;

      const fontSize = style.fontSize ?? 13;
      const evaluated = formulaEngine.evaluateCell(sheet.name, r, c);
      const disp = showFormulas && cell.value.startsWith('=')
        ? cell.value
        : formatCellValue(evaluated, style.format);
      if (!disp) continue;

      mctx.font = getFontString(style, fontSize);
      const merge = getMergeForCell(r, c, mergeLookup);
      if (merge && (merge.r1 !== r || merge.c1 !== c)) continue;

      let width = 0;
      const endC = merge ? merge.c2 : c;
      for (let cc = c; cc <= endC; cc++) width += colAxis.sizeAt(cc);

      let needed = DEFAULT_ROW_HEIGHT;
      if (rotation === 90 || rotation === -90) {
        needed = Math.max(DEFAULT_ROW_HEIGHT, Math.min(200, Math.ceil(mctx.measureText(disp).width + 16)));
      } else if (rotation === 45 || rotation === -45) {
        const w = mctx.measureText(disp).width;
        needed = Math.max(DEFAULT_ROW_HEIGHT, Math.min(180, Math.ceil(w * 0.707 + fontSize + 14)));
      } else if (rotation === 'vertical') {
        needed = Math.max(DEFAULT_ROW_HEIGHT, Math.min(220, disp.length * (fontSize + 1) + 12));
      } else if (wrapMode === 'wrap' || hasNewline) {
        const lines = wrapTextLines(disp, width - 14, (s) => mctx.measureText(s).width);
        const lineH = Math.round(fontSize * 1.32);
        const rawH = Math.max(DEFAULT_ROW_HEIGHT, lines.length * lineH + 10);
        // Only divide across merged rows if vertically merged
        const rowSpan = merge ? merge.r2 - merge.r1 + 1 : 1;
        needed = Math.ceil(rawH / rowSpan);
      }

      if (needed > (out[r] ?? DEFAULT_ROW_HEIGHT) && !sheet.rowHeights?.[r]) {
        out[r] = needed;
      }
    }
    if (hiddenRows && hiddenRows.size > 0) {
      for (const hr of hiddenRows) {
        if (hr >= 0 && hr < sheet.rowCount) out[hr] = 0;
      }
    }
    return out;
  }, [sheet.rowHeights, sheet.rowCount, sheet.name, cells, formulaEngine, showFormulas, colAxis, mergeLookup, getMeasureCtx, rowIds, colIds, defaultStyle, resolvedBands, colStyles, rowStyles, hiddenRows]);

  const rowAxis = useMemo(
    () => new FenwickAxis(sheet.rowCount, DEFAULT_ROW_HEIGHT, effectiveRowOverrides),
    [sheet.rowCount, effectiveRowOverrides]
  );

  // Frozen region dimensions in unscaled logical pixels
  const frozenRows = Math.max(0, Math.min(sheet.frozenRows ?? 0, Math.max(0, sheet.rowCount - 1)));
  const frozenCols = Math.max(0, Math.min(sheet.frozenCols ?? 0, Math.max(0, sheet.colCount - 1)));
  const frozenWidth = frozenCols > 0 ? colAxis.offsetOf(frozenCols) : 0;
  const frozenHeight = frozenRows > 0 ? rowAxis.offsetOf(frozenRows) : 0;

  const totalSpacerW = Math.ceil((HEADER_COL_W + colAxis.totalSize) * scale);
  const totalSpacerH = Math.ceil((HEADER_ROW_H + rowAxis.totalSize) * scale);

  // Selection normalized bounds
  const selR1 = Math.min(selected.row, rangeEnd.row);
  const selR2 = Math.max(selected.row, rangeEnd.row);
  const selC1 = Math.min(selected.col, rangeEnd.col);
  const selC2 = Math.max(selected.col, rangeEnd.col);

  // Precompute min/max stats for colorScale conditional rules
  const colorScaleStats = useMemo(() => {
    const map = new Map<string, { min: number; max: number }>();
    for (const r of resolvedCondRules) {
      if (r.rule.type !== 'colorScale') continue;
      let min = Infinity;
      let max = -Infinity;
      for (let rr = r.r1; rr <= r.r2; rr++) {
        for (let cc = r.c1; cc <= r.c2; cc++) {
          const val = getEvalValue ? getEvalValue(sheet.name, rr, cc) : formulaEngine.evaluateCell(sheet.name, rr, cc);
          if (typeof val === 'number' && Number.isFinite(val)) {
            if (val < min) min = val;
            if (val > max) max = val;
          }
        }
      }
      if (Number.isFinite(min) && Number.isFinite(max)) {
        map.set(r.rule.id, { min, max });
      }
    }
    return map;
  }, [resolvedCondRules, getEvalValue, formulaEngine, sheet.name]);

  // Conditional formatting lookup (supports single-color & 2/3-color gradient scales)
  const getConditionalStyle = useCallback(
    (r: number, c: number, evaluated: unknown): { bg?: string; color?: string } | undefined => {
      if (resolvedCondRules.length === 0) return undefined;
      for (const entry of resolvedCondRules) {
        if (entry.rule.type !== 'colorScale') continue;
        if (r >= entry.r1 && r <= entry.r2 && c >= entry.c1 && c <= entry.c2) {
          if (typeof evaluated === 'number' && Number.isFinite(evaluated)) {
            const st = colorScaleStats.get(entry.rule.id);
            if (st) {
              const bg = resolveColorScaleBg(evaluated, entry.rule, st.min, st.max);
              return { bg, color: pickReadableTextColor(bg) };
            }
          }
        }
      }
      return getConditionalFormattingStyle(r, c, evaluated, resolvedCondRules);
    },
    [resolvedCondRules, colorScaleStats]
  );

  // Subscribe directly to AwarenessStore to repaint remote cursors without re-rendering SheetsEditor
  useEffect(() => {
    if (!awarenessStore) return;
    return awarenessStore.subscribe(() => {
      setAwarenessTick((t) => t + 1);
    });
  }, [awarenessStore]);

  // Measure viewport via ResizeObserver
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const measure = () => {
      setViewportSize({
        width: Math.max(100, el.clientWidth),
        height: Math.max(100, el.clientHeight),
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [scrollContainerRef]);

  // Expose scrollToCell helper to parent (Name Box jump, comment jump, etc.)
  useEffect(() => {
    if (!scrollToCellRef) return;
    scrollToCellRef.current = (row: number, col: number) => {
      const el = scrollContainerRef.current;
      if (!el) return;
      const targetX = colAxis.offsetOf(col) * scale;
      const targetY = rowAxis.offsetOf(row) * scale;
      const viewW = el.clientWidth - HEADER_COL_W * scale;
      const viewH = el.clientHeight - HEADER_ROW_H * scale;
      const nextLeft = col < frozenCols ? el.scrollLeft : Math.max(0, targetX - viewW / 2);
      const nextTop = row < frozenRows ? el.scrollTop : Math.max(0, targetY - viewH / 2);
      el.scrollTo({ left: nextLeft, top: nextTop, behavior: 'smooth' });
    };
    return () => {
      scrollToCellRef.current = null;
    };
  }, [scrollToCellRef, scrollContainerRef, colAxis, rowAxis, scale, frozenCols, frozenRows]);

  // Keep active cell visible when arrow-keying (except while formula-pointing or dragging)
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || dragStateRef.current) return;
    const r = selected.row;
    const c = selected.col;
    const sLeft = el.scrollLeft / scale;
    const sTop = el.scrollTop / scale;
    const viewW = el.clientWidth / scale - HEADER_COL_W;
    const viewH = el.clientHeight / scale - HEADER_ROW_H;

    let nextLeft = el.scrollLeft;
    let nextTop = el.scrollTop;

    if (c >= frozenCols) {
      const cellL = colAxis.offsetOf(c);
      const cellR = colAxis.endOf(c);
      const visL = sLeft + frozenWidth;
      const visR = sLeft + viewW;
      if (cellL < visL) nextLeft = Math.max(0, (cellL - frozenWidth) * scale);
      else if (cellR > visR) nextLeft = Math.max(0, (cellR - viewW) * scale);
    }
    if (r >= frozenRows) {
      const cellT = rowAxis.offsetOf(r);
      const cellB = rowAxis.endOf(r);
      const visT = sTop + frozenHeight;
      const visB = sTop + viewH;
      if (cellT < visT) nextTop = Math.max(0, (cellT - frozenHeight) * scale);
      else if (cellB > visB) nextTop = Math.max(0, (cellB - viewH) * scale);
    }

    if (nextLeft !== el.scrollLeft || nextTop !== el.scrollTop) {
      el.scrollLeft = nextLeft;
      el.scrollTop = nextTop;
      setScrollPos({ left: nextLeft, top: nextTop });
    }
  }, [selected.row, selected.col, colAxis, rowAxis, frozenCols, frozenRows, frozenWidth, frozenHeight, scale, scrollContainerRef]);

  // Compute screen coordinates (CSS pixels inside sticky viewport) for any cell rectangle given quadrant
  const getCellScreenRect = useCallback(
    (r1: number, c1: number, r2: number, c2: number) => {
      const sLeft = scrollPos.left / scale;
      const sTop = scrollPos.top / scale;
      const inFrozenR = r1 < frozenRows;
      const inFrozenC = c1 < frozenCols;
      const x = HEADER_COL_W + colAxis.offsetOf(c1) - (inFrozenC ? 0 : sLeft);
      const y = HEADER_ROW_H + rowAxis.offsetOf(r1) - (inFrozenR ? 0 : sTop);
      const w = colAxis.endOf(c2) - colAxis.offsetOf(c1);
      const h = rowAxis.endOf(r2) - rowAxis.offsetOf(r1);
      return {
        left: x * scale,
        top: y * scale,
        width: w * scale,
        height: h * scale,
      };
    },
    [scrollPos.left, scrollPos.top, scale, frozenRows, frozenCols, colAxis, rowAxis]
  );

  // Hit-testing mouse position (relative to sticky viewport CSS px)
  const hitTest = useCallback(
    (clientX: number, clientY: number): HitTarget => {
      const canvas = canvasRef.current;
      if (!canvas) return { kind: 'empty', row: 0, col: 0 };
      const rect = canvas.getBoundingClientRect();
      const lx = (clientX - rect.left) / scale;
      const ly = (clientY - rect.top) / scale;
      const sLeft = scrollPos.left / scale;
      const sTop = scrollPos.top / scale;

      const freezeX = HEADER_COL_W + frozenWidth;
      const freezeY = HEADER_ROW_H + frozenHeight;
      const freezeGrab = 5;

      // Freeze-line divider bars on top-left headers (always draggable!)
      if (canEdit && ly <= HEADER_ROW_H + 2 && Math.abs(lx - freezeX) <= freezeGrab && lx >= HEADER_COL_W - 4) {
        return { kind: 'freeze-col', row: -1, col: frozenCols };
      }
      if (canEdit && lx <= HEADER_COL_W + 2 && Math.abs(ly - freezeY) <= freezeGrab && ly >= HEADER_ROW_H - 4) {
        return { kind: 'freeze-row', row: frozenRows, col: -1 };
      }

      // Corner cell
      if (lx < HEADER_COL_W && ly < HEADER_ROW_H) {
        return { kind: 'corner', row: -1, col: -1 };
      }

      // Column header row
      if (ly < HEADER_ROW_H && lx >= HEADER_COL_W) {
        const isFrozenColArea = frozenCols > 0 && lx < freezeX;
        const axisX = isFrozenColArea ? lx - HEADER_COL_W : lx - HEADER_COL_W + sLeft;
        const col = colAxis.findIndexAt(axisX);
        const colEndX = colAxis.endOf(col);
        const prevColEnd = col > 0 ? colAxis.endOf(col - 1) : -1;
        if (canEdit && Math.abs(axisX - colEndX) <= 5) {
          return { kind: 'col-resize', row: -1, col };
        }
        if (canEdit && col > 0 && Math.abs(axisX - prevColEnd) <= 5) {
          return { kind: 'col-resize', row: -1, col: col - 1 };
        }
        return { kind: 'col-header', row: -1, col };
      }

      // Row header column
      if (lx < HEADER_COL_W && ly >= HEADER_ROW_H) {
        const isFrozenRowArea = frozenRows > 0 && ly < freezeY;
        const axisY = isFrozenRowArea ? ly - HEADER_ROW_H : ly - HEADER_ROW_H + sTop;
        const row = rowAxis.findIndexAt(axisY);
        const rowEndY = rowAxis.endOf(row);
        const prevRowEnd = row > 0 ? rowAxis.endOf(row - 1) : -1;
        if (canEdit && Math.abs(axisY - rowEndY) <= 5) {
          return { kind: 'row-resize', row, col: -1 };
        }
        if (canEdit && row > 0 && Math.abs(axisY - prevRowEnd) <= 5) {
          return { kind: 'row-resize', row: row - 1, col: -1 };
        }
        return { kind: 'row-header', row, col: -1 };
      }

      // Body quadrant lookup
      const inFrozenC = frozenCols > 0 && lx < freezeX;
      const inFrozenR = frozenRows > 0 && ly < freezeY;
      const axisX = inFrozenC ? lx - HEADER_COL_W : lx - HEADER_COL_W + sLeft;
      const axisY = inFrozenR ? ly - HEADER_ROW_H : ly - HEADER_ROW_H + sTop;

      if (axisX > colAxis.totalSize || axisY > rowAxis.totalSize) {
        return { kind: 'empty', row: sheet.rowCount - 1, col: sheet.colCount - 1 };
      }
      const col = colAxis.findIndexAt(axisX);
      const row = rowAxis.findIndexAt(axisY);
      const merge = getMergeForCell(row, col, mergeLookup);
      if (merge) {
        return { kind: 'cell', row: merge.r1, col: merge.c1 };
      }
      return { kind: 'cell', row, col };
    },
    [scale, scrollPos.left, scrollPos.top, frozenWidth, frozenHeight, frozenCols, frozenRows, canEdit, colAxis, rowAxis, sheet.rowCount, sheet.colCount, mergeLookup]
  );

  // Main 60fps Canvas Render Routine
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = viewportSize.width;
    const cssH = viewportSize.height;
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    if (!crosshatchRef.current) {
      crosshatchRef.current = createCrosshatchPattern(ctx);
    }

    ctx.save();
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);

    const viewW = cssW / scale;
    const viewH = cssH / scale;
    const sLeft = scrollPos.left / scale;
    const sTop = scrollPos.top / scale;

    // Clear full sheet background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, viewW, viewH);

    const freezeX = HEADER_COL_W + frozenWidth;
    const freezeY = HEADER_ROW_H + frozenHeight;
    const bodyW = Math.max(0, viewW - HEADER_COL_W);
    const bodyH = Math.max(0, viewH - HEADER_ROW_H);

    // Visible ranges via O(log N) FenwickAxis lookups
    const scrollColRange = colAxis.getVisibleRange(
      sLeft + frozenWidth,
      Math.max(0, bodyW - frozenWidth),
      frozenCols,
      1
    );
    const scrollRowRange = rowAxis.getVisibleRange(
      sTop + frozenHeight,
      Math.max(0, bodyH - frozenHeight),
      frozenRows,
      1
    );

    const remoteCursors = awarenessStore
      ? awarenessStore
          .getSnapshot()
          .filter((u) => u.user.id !== currentUserId && u.selection?.sheetId === sheet.id && Boolean(u.selection.cell))
          .map((u) => {
            const parsed = parseCellAddress(u.selection!.cell!);
            if (!parsed || parsed.row < 0 || parsed.row >= sheet.rowCount || parsed.col < 0 || parsed.col >= sheet.colCount) {
              return null;
            }
            return { name: u.user.name, color: u.user.color, row: parsed.row, col: parsed.col };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null)
      : [];

    // Compute autofill preview rectangle if dragging handle
    let fillPreview: { r1: number; c1: number; r2: number; c2: number } | null = null;
    if (dragPreview?.kind === 'autofill' && dragPreview.targetRow !== undefined && dragPreview.targetCol !== undefined) {
      const tr = dragPreview.targetRow;
      const tc = dragPreview.targetCol;
      const rowDelta = tr > selR2 ? tr - selR2 : tr < selR1 ? selR1 - tr : 0;
      const colDelta = tc > selC2 ? tc - selC2 : tc < selC1 ? selC1 - tc : 0;
      if (rowDelta > 0 || colDelta > 0) {
        if (rowDelta >= colDelta) {
          fillPreview = {
            r1: tr > selR2 ? selR2 + 1 : tr,
            r2: tr > selR2 ? tr : selR1 - 1,
            c1: selC1,
            c2: selC2,
          };
        } else {
          fillPreview = {
            r1: selR1,
            r2: selR2,
            c1: tc > selC2 ? selC2 + 1 : tc,
            c2: tc > selC2 ? tc : selC1 - 1,
          };
        }
      }
    }

    // Helper: draw one clipped quadrant
    const drawQuadrant = (
      clipX: number,
      clipY: number,
      clipW: number,
      clipH: number,
      rStart: number,
      rEnd: number,
      cStart: number,
      cEnd: number,
      offsetX: number,
      offsetY: number,
      isFrozenRowQuad: boolean
    ) => {
      if (clipW <= 0 || clipH <= 0 || rEnd < rStart || cEnd < cStart) return;

      ctx.save();
      ctx.beginPath();
      ctx.rect(clipX, clipY, clipW, clipH);
      ctx.clip();

      // Draw quadrant base
      ctx.fillStyle = isFrozenRowQuad ? '#FAFCFF' : '#FFFFFF';
      ctx.fillRect(clipX, clipY, clipW, clipH);

      const drawnMerges = new Set<string>();
      const overflowCells: {
        r: number;
        c: number;
        x: number;
        y: number;
        w: number;
        h: number;
        clipLeft: number;
        clipRight: number;
        text: string;
        style: CellStyle;
        align: CellAlign;
        color: string;
        isErrorVal: boolean;
      }[] = [];

      // Pass 1: Gridlines (+0.5px crisp alignment)
      if (showGridlines) {
        ctx.strokeStyle = GRIDLINE_COLOR;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let r = rStart; r <= rEnd; r++) {
          const y = Math.floor(HEADER_ROW_H + rowAxis.endOf(r) - offsetY) + 0.5;
          if (y >= clipY - 1 && y <= clipY + clipH + 1) {
            ctx.moveTo(clipX, y);
            ctx.lineTo(clipX + clipW, y);
          }
        }
        for (let c = cStart; c <= cEnd; c++) {
          const x = Math.floor(HEADER_COL_W + colAxis.endOf(c) - offsetX) + 0.5;
          if (x >= clipX - 1 && x <= clipX + clipW + 1) {
            ctx.moveTo(x, clipY);
            ctx.lineTo(x, clipY + clipH);
          }
        }
        ctx.stroke();
      }

      // Helper to render a single cell (or merged cell master) using O(1) layered sparse styles
      const renderCell = (r: number, c: number, spanR2: number, spanC2: number, isMerged: boolean) => {
        const key = cellKey(r, c);
        const cell = cells[key];
        const raw = cell?.value ?? '';
        const x = HEADER_COL_W + colAxis.offsetOf(c) - offsetX;
        const y = HEADER_ROW_H + rowAxis.offsetOf(r) - offsetY;
        const w = colAxis.endOf(spanC2) - colAxis.offsetOf(c);
        const h = rowAxis.endOf(spanR2) - rowAxis.offsetOf(r);
        if (h <= 0 || w <= 0) return;

        const inSelection = !(spanR2 < selR1 || r > selR2 || spanC2 < selC1 || c > selC2);
        const isPrimary = r === selected.row && c === selected.col;
        const isProt = isCellInProtectedRange(r, c, protectedRanges) !== null;

        const evaluated = getEvalValue
          ? getEvalValue(sheet.name, r, c)
          : (raw !== '' ? formulaEngine.evaluateCell(sheet.name, r, c) : null);
        const hasVal = raw !== '' || (evaluated !== null && evaluated !== undefined && evaluated !== '');
        const errFlag = isError(evaluated);
        const condStyle = hasVal ? getConditionalStyle(r, c, evaluated) : undefined;
        const style = resolveCellStyle({
          row: r,
          col: c,
          rowId: rowIds?.[r],
          colId: colIds?.[c],
          defaultStyle,
          resolvedBands,
          colStyles,
          rowStyles,
          cellStyle: cell?.style,
          conditionalStyle: condStyle,
        });
        const baseBg = isFrozenRowQuad ? '#FAFCFF' : '#FFFFFF';
        const bg = style.bg ?? baseBg;

        // Clear inner gridlines for merged cells & paint custom/layered background
        if (isMerged || bg !== baseBg) {
          ctx.fillStyle = bg;
          ctx.fillRect(x, y, w, h);
          if (showGridlines && isMerged) {
            ctx.strokeStyle = GRIDLINE_COLOR;
            ctx.lineWidth = 1;
            ctx.strokeRect(Math.floor(x) + 0.5, Math.floor(y) + 0.5, Math.floor(w), Math.floor(h));
          } else if (showGridlines && bg !== baseBg) {
            // Preserve crisp gridlines over alternating stripes / full-column fills
            ctx.strokeStyle = GRIDLINE_COLOR;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x, Math.floor(y + h) + 0.5);
            ctx.lineTo(x + w, Math.floor(y + h) + 0.5);
            ctx.moveTo(Math.floor(x + w) + 0.5, y);
            ctx.lineTo(Math.floor(x + w) + 0.5, y + h);
            ctx.stroke();
          }
        }

        // Protected range crosshatch overlay
        if (isProt && crosshatchRef.current) {
          ctx.fillStyle = crosshatchRef.current;
          ctx.fillRect(x, y, w, h);
        }

        // Selection range tint (light translucent blue matching Google Sheets)
        if (inSelection && (!isPrimary || selR1 !== selR2 || selC1 !== selC2)) {
          ctx.fillStyle = SELECTION_FILL;
          ctx.fillRect(x, y, w, h);
        }

        // Inline SPARKLINE mini-chart rendering
        const spark = getSparkline?.(sheet.name, r, c) ?? parseSparklineValue(evaluated);
        if (spark && spark.values.length > 0 && !(showFormulas && raw.startsWith('='))) {
          const padX = 5;
          const padY = 4;
          const cw = Math.max(4, w - padX * 2);
          const ch = Math.max(4, h - padY * 2);
          const sVals = spark.values;
          const sMin = spark.min ?? Math.min(0, ...sVals);
          const sMax = spark.max ?? Math.max(...sVals, sMin + 1);
          const range = sMax - sMin || 1;
          ctx.save();
          if (spark.chartType === 'bar' || spark.chartType === 'column' || spark.chartType === 'winloss') {
            const bw = Math.max(1.5, cw / sVals.length - 1.5);
            const zeroY = y + padY + ch - ((0 - sMin) / range) * ch;
            sVals.forEach((v, idx) => {
              const bx = x + padX + idx * (cw / sVals.length);
              if (spark.chartType === 'winloss') {
                const bh = ch * 0.4;
                ctx.fillStyle = v >= 0 ? (spark.color ?? '#137333') : (spark.negColor ?? '#C5221F');
                ctx.fillRect(bx, v >= 0 ? zeroY - bh : zeroY + 1, bw, bh);
              } else {
                const valY = y + padY + ch - ((v - sMin) / range) * ch;
                ctx.fillStyle = v >= 0 ? (spark.color ?? '#137333') : (spark.negColor ?? '#C5221F');
                ctx.fillRect(bx, Math.min(valY, zeroY), bw, Math.max(1.5, Math.abs(zeroY - valY)));
              }
            });
          } else {
            ctx.strokeStyle = spark.color ?? '#137333';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            sVals.forEach((v, idx) => {
              const px = sVals.length === 1 ? x + padX + cw / 2 : x + padX + (idx / (sVals.length - 1)) * cw;
              const py = y + padY + ch - ((v - sMin) / range) * ch;
              if (idx === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            });
            ctx.stroke();
          }
          ctx.restore();
          return;
        }

        // Cell content rendering (supports custom Excel format patterns & locale colors)
        const formatted =
          showFormulas && raw.startsWith('=')
            ? { text: raw, color: undefined }
            : evaluated !== null
              ? formatCellValueWithColor(evaluated, style.format, locale, style.numberFormatPattern)
              : { text: '', color: undefined };
        const displayText = formatted.text;
        const textColor = errFlag ? '#D93025' : (condStyle?.color ?? formatted.color ?? style.color ?? '#1F1F1F');
        const fontSize = style.fontSize ?? 13;
        const align: CellAlign = style.align ?? (typeof evaluated === 'number' && !errFlag ? 'right' : 'left');
        const checkbox = isCheckboxCell({ value: raw, style });
        const hasDropdown = Array.isArray(style.validation) && style.validation.length > 0;

        if (checkbox) {
          const checked = isCheckboxChecked(cell);
          const boxSz = 14;
          const restText = raw.startsWith('☐') || raw.startsWith('☑') ? raw.slice(1).trim() : '';
          const bx = restText ? x + 8 : x + Math.round((w - boxSz) / 2);
          const by = y + Math.round((h - boxSz) / 2);
          drawRoundedRectPath(ctx, bx, by, boxSz, boxSz, 3);
          if (checked) {
            ctx.fillStyle = SELECTION_BLUE;
            ctx.fill();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 1.8;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(bx + 3.2, by + 7.2);
            ctx.lineTo(bx + 6, by + 10);
            ctx.lineTo(bx + 10.8, by + 4.2);
            ctx.stroke();
          } else {
            ctx.fillStyle = '#FFFFFF';
            ctx.fill();
            ctx.strokeStyle = '#5F6368';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
          if (restText) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(bx + boxSz + 5, y, Math.max(0, w - (bx - x) - boxSz - 8), h);
            ctx.clip();
            ctx.font = getFontString(style, fontSize);
            ctx.fillStyle = textColor;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(restText, bx + boxSz + 6, y + h / 2);
            ctx.restore();
          }
        } else if (hasDropdown) {
          const chipLabel = displayText || style.validation![0] || '';
          const chipColors = getChipColors(chipLabel, style.chipColors);
          const hasVal = displayText.trim().length > 0;
          ctx.font = `500 ${Math.min(12, fontSize)}px "DM Sans", ui-sans-serif, system-ui, sans-serif`;
          const maxPillW = Math.max(24, w - 10);
          const textW = hasVal ? ctx.measureText(displayText).width : 0;
          const pillW = Math.min(maxPillW, hasVal ? textW + 26 : Math.min(maxPillW, 28));
          const pillH = Math.min(h - 6, 20);
          const px = x + (align === 'right' ? w - pillW - 5 : align === 'center' ? (w - pillW) / 2 : 5);
          const py = y + (h - pillH) / 2;

          drawRoundedRectPath(ctx, px, py, pillW, pillH, pillH / 2);
          ctx.fillStyle = hasVal ? chipColors.bg : '#F1F3F4';
          ctx.fill();

          if (hasVal) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(px + 6, py, Math.max(0, pillW - 22), pillH);
            ctx.clip();
            ctx.fillStyle = chipColors.fg;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(displayText, px + 8, py + pillH / 2 + 0.5);
            ctx.restore();
          }
          // Dropdown chevron triangle
          const cx = px + pillW - 10;
          const cy = py + pillH / 2;
          ctx.fillStyle = hasVal ? chipColors.fg : '#5F6368';
          ctx.beginPath();
          ctx.moveTo(cx - 3, cy - 1.5);
          ctx.lineTo(cx + 3, cy - 1.5);
          ctx.lineTo(cx, cy + 2.2);
          ctx.closePath();
          ctx.fill();
        } else if (displayText !== '') {
          const rotation: CellRotation = style.rotation ?? 0;
          const wrapMode = getEffectiveWrapMode({ value: raw, style });
          ctx.font = showFormulas && raw.startsWith('=')
            ? getMonoFontString(style, fontSize)
            : getFontString(style, fontSize);

          if (rotation) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(x + 1, y + 1, Math.max(0, w - 2), Math.max(0, h - 2));
            ctx.clip();
            ctx.fillStyle = textColor;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            if (rotation === 'vertical') {
              const step = fontSize + 1;
              const startY = y + h / 2 - ((displayText.length - 1) * step) / 2;
              for (let i = 0; i < displayText.length; i++) {
                ctx.fillText(displayText[i], x + w / 2, startY + i * step);
              }
            } else {
              const rad = (-rotation * Math.PI) / 180;
              ctx.translate(x + w / 2, y + h / 2);
              ctx.rotate(rad);
              ctx.fillText(displayText, 0, 0);
            }
            ctx.restore();
          } else if (wrapMode === 'wrap' || displayText.includes('\n')) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(x + 1, y + 1, Math.max(0, w - 2), Math.max(0, h - 2));
            ctx.clip();
            ctx.fillStyle = textColor;
            const lines = wrapTextLines(displayText, w - 12, (s) => ctx.measureText(s).width);
            const lineH = Math.round(fontSize * 1.32);
            const totalTextH = lines.length * lineH;
            let startY = y + Math.max(lineH / 2 + 3, (h - totalTextH) / 2 + lineH / 2);
            ctx.textAlign = align;
            ctx.textBaseline = 'middle';
            const tx = align === 'right' ? x + w - 7 : align === 'center' ? x + w / 2 : x + 7;
            for (const line of lines) {
              ctx.fillText(line, tx, startY);
              if (style.underline || style.strike) {
                const lw = ctx.measureText(line).width;
                const lxStart = align === 'right' ? tx - lw : align === 'center' ? tx - lw / 2 : tx;
                const lyPos = style.strike ? startY : startY + fontSize * 0.45;
                ctx.strokeStyle = textColor;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(lxStart, lyPos);
                ctx.lineTo(lxStart + lw, lyPos);
                ctx.stroke();
              }
              startY += lineH;
            }
            ctx.restore();
          } else if (wrapMode === 'overflow' && !isMerged && !errFlag) {
            const textW = ctx.measureText(displayText).width;
            if (textW > w - 12) {
              const span = computeTextOverflowCols(
                r,
                c,
                align,
                textW,
                w,
                sheet.colCount - 1,
                (cc) => colAxis.sizeAt(cc),
                (rr, cc) => {
                  const nb = cells[cellKey(rr, cc)];
                  return (!nb || !nb.value) && !getMergeForCell(rr, cc, mergeLookup);
                }
              );
              const ovL = HEADER_COL_W + colAxis.offsetOf(span.startCol) - offsetX;
              const ovR = HEADER_COL_W + colAxis.endOf(span.endCol) - offsetX;
              overflowCells.push({
                r,
                c,
                x,
                y,
                w,
                h,
                clipLeft: ovL,
                clipRight: ovR,
                text: displayText,
                style,
                align,
                color: textColor,
                isErrorVal: errFlag,
              });
            } else {
              ctx.fillStyle = textColor;
              ctx.textAlign = align;
              ctx.textBaseline = 'middle';
              const tx = align === 'right' ? x + w - 7 : align === 'center' ? x + w / 2 : x + 7;
              ctx.fillText(displayText, tx, y + h / 2 + 0.5);
              if (style.underline || style.strike) {
                const lxStart = align === 'right' ? tx - textW : align === 'center' ? tx - textW / 2 : tx;
                const lyPos = style.strike ? y + h / 2 + 0.5 : y + h / 2 + fontSize * 0.45;
                ctx.strokeStyle = textColor;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(lxStart, lyPos);
                ctx.lineTo(lxStart + textW, lyPos);
                ctx.stroke();
              }
            }
          } else {
            // Clip mode (or merged single-line)
            ctx.save();
            ctx.beginPath();
            ctx.rect(x + 2, y + 1, Math.max(0, w - 4), Math.max(0, h - 2));
            ctx.clip();
            ctx.fillStyle = textColor;
            ctx.textAlign = align;
            ctx.textBaseline = 'middle';
            const tx = align === 'right' ? x + w - 7 : align === 'center' ? x + w / 2 : x + 7;
            ctx.fillText(displayText, tx, y + h / 2 + 0.5);
            if (style.underline || style.strike) {
              const tw = ctx.measureText(displayText).width;
              const lxStart = align === 'right' ? tx - tw : align === 'center' ? tx - tw / 2 : tx;
              const lyPos = style.strike ? y + h / 2 + 0.5 : y + h / 2 + fontSize * 0.45;
              ctx.strokeStyle = textColor;
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(lxStart, lyPos);
              ctx.lineTo(lxStart + tw, lyPos);
              ctx.stroke();
            }
            ctx.restore();
          }
        }

        // Custom per-side or box borders
        if (style.border || style.borders) {
          const top = normalizeBorderSide(style.borders?.top, style.border);
          const right = normalizeBorderSide(style.borders?.right, style.border);
          const bottom = normalizeBorderSide(style.borders?.bottom, style.border);
          const left = normalizeBorderSide(style.borders?.left, style.border);
          if (top) drawBorderLine(ctx, x, y, x + w, y, top);
          if (right) drawBorderLine(ctx, x + w, y, x + w, y + h, right);
          if (bottom) drawBorderLine(ctx, x, y + h, x + w, y + h, bottom);
          if (left) drawBorderLine(ctx, x, y, x, y + h, left);
        }

        // Comment / Note corner triangle (top-right)
        const hasComment = commentMap.has(key);
        const hasNote = Boolean(cell?.note && cell.note.trim());
        if (hasComment || hasNote) {
          ctx.fillStyle = hasComment ? COMMENT_TRIANGLE_COLOR : NOTE_TRIANGLE_COLOR;
          ctx.beginPath();
          ctx.moveTo(x + w - 7, y);
          ctx.lineTo(x + w, y);
          ctx.lineTo(x + w, y + 7);
          ctx.closePath();
          ctx.fill();
        }
      };

      // Pass 2: Render all cells in quadrant (plus any merged range overlapping this quadrant)
      for (let r = rStart; r <= rEnd; r++) {
        for (let c = cStart; c <= cEnd; c++) {
          const merge = getMergeForCell(r, c, mergeLookup);
          if (merge) {
            const mKey = `${merge.r1}:${merge.c1}`;
            if (drawnMerges.has(mKey)) continue;
            drawnMerges.add(mKey);
            renderCell(merge.r1, merge.c1, merge.r2, merge.c2, true);
          } else {
            renderCell(r, c, r, c, false);
          }
        }
      }

      // Pass 3: Render overflowing text over neighboring empty cells
      for (const ov of overflowCells) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(ov.clipLeft + 1, ov.y + 1, Math.max(0, ov.clipRight - ov.clipLeft - 2), Math.max(0, ov.h - 2));
        ctx.clip();
        ctx.font = getFontString(ov.style, ov.style.fontSize ?? 13);
        ctx.fillStyle = ov.color;
        ctx.textAlign = ov.align;
        ctx.textBaseline = 'middle';
        const tx = ov.align === 'right' ? ov.x + ov.w - 7 : ov.align === 'center' ? ov.x + ov.w / 2 : ov.x + 7;
        ctx.fillText(ov.text, tx, ov.y + ov.h / 2 + 0.5);
        ctx.restore();
      }

      // Pass 3b: Dashed border around dynamic array spill output ranges
      if (spillRanges && spillRanges.length > 0) {
        for (const sr of spillRanges) {
          if (sr.sheetName !== sheet.name) continue;
          const rx = HEADER_COL_W + colAxis.offsetOf(sr.c1) - offsetX;
          const ry = HEADER_ROW_H + rowAxis.offsetOf(sr.r1) - offsetY;
          const rw = colAxis.endOf(Math.min(sheet.colCount - 1, sr.c2)) - colAxis.offsetOf(sr.c1);
          const rh = rowAxis.endOf(Math.min(sheet.rowCount - 1, sr.r2)) - rowAxis.offsetOf(sr.r1);
          ctx.save();
          ctx.strokeStyle = 'rgba(26, 115, 232, 0.55)';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([4, 3]);
          ctx.strokeRect(Math.floor(rx) + 0.5, Math.floor(ry) + 0.5, Math.max(0, Math.floor(rw) - 1), Math.max(0, Math.floor(rh) - 1));
          ctx.restore();
        }
      }

      // Pass 4: Colored dashed formula reference highlights
      if (formulaRefs.length > 0) {
        for (const ref of formulaRefs) {
          if (ref.sheetName && ref.sheetName !== sheet.name) continue;
          const rx = HEADER_COL_W + colAxis.offsetOf(ref.c1) - offsetX;
          const ry = HEADER_ROW_H + rowAxis.offsetOf(ref.r1) - offsetY;
          const rw = colAxis.endOf(Math.min(sheet.colCount - 1, ref.c2)) - colAxis.offsetOf(ref.c1);
          const rh = rowAxis.endOf(Math.min(sheet.rowCount - 1, ref.r2)) - rowAxis.offsetOf(ref.r1);
          ctx.save();
          ctx.fillStyle = `${ref.color}16`;
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeStyle = ref.color;
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 3]);
          ctx.strokeRect(rx + 1, ry + 1, Math.max(0, rw - 2), Math.max(0, rh - 2));
          ctx.restore();
        }
      }

      // Pass 5: AutoFill drag preview box
      if (fillPreview) {
        const fx = HEADER_COL_W + colAxis.offsetOf(fillPreview.c1) - offsetX;
        const fy = HEADER_ROW_H + rowAxis.offsetOf(fillPreview.r1) - offsetY;
        const fw = colAxis.endOf(fillPreview.c2) - colAxis.offsetOf(fillPreview.c1);
        const fh = rowAxis.endOf(fillPreview.r2) - rowAxis.offsetOf(fillPreview.r1);
        ctx.save();
        ctx.fillStyle = 'rgba(26, 115, 232, 0.08)';
        ctx.fillRect(fx, fy, fw, fh);
        ctx.strokeStyle = SELECTION_BLUE;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(Math.floor(fx) + 0.5, Math.floor(fy) + 0.5, Math.floor(fw), Math.floor(fh));
        ctx.restore();
      }

      // Pass 6: Remote collaborator cursors
      for (const rc of remoteCursors) {
        const rx = HEADER_COL_W + colAxis.offsetOf(rc.col) - offsetX;
        const ry = HEADER_ROW_H + rowAxis.offsetOf(rc.row) - offsetY;
        const rw = colAxis.sizeAt(rc.col);
        const rh = rowAxis.sizeAt(rc.row);
        ctx.save();
        ctx.strokeStyle = rc.color;
        ctx.lineWidth = 2;
        ctx.strokeRect(rx + 1, ry + 1, Math.max(0, rw - 2), Math.max(0, rh - 2));
        ctx.font = '600 9px "DM Sans", sans-serif';
        const tagW = ctx.measureText(rc.name).width + 8;
        const tagY = Math.max(clipY, ry - 14);
        ctx.fillStyle = rc.color;
        ctx.fillRect(rx, tagY, tagW, 13);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(rc.name, rx + 4, tagY + 7);
        ctx.restore();
      }

      // Pass 7: Selection outline border (blue #1A73E8) + bottom-right AutoFill Handle square
      const sx = HEADER_COL_W + colAxis.offsetOf(selC1) - offsetX;
      const sy = HEADER_ROW_H + rowAxis.offsetOf(selR1) - offsetY;
      const sw = colAxis.endOf(selC2) - colAxis.offsetOf(selC1);
      const sh = rowAxis.endOf(selR2) - rowAxis.offsetOf(selR1);

      ctx.strokeStyle = SELECTION_BLUE;
      ctx.lineWidth = 2;
      ctx.strokeRect(Math.floor(sx) + 1, Math.floor(sy) + 1, Math.max(0, Math.floor(sw) - 1), Math.max(0, Math.floor(sh) - 1));

      if (canEdit && !editing) {
        const hx = sx + sw;
        const hy = sy + sh;
        ctx.fillStyle = SELECTION_BLUE;
        ctx.fillRect(hx - 4, hy - 4, 8, 8);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(hx - 4, hy - 4, 8, 8);
      }

      ctx.restore();
    };

    // Render 4 clipped quadrants in painter's order (bottom-right -> bottom-left -> top-right -> top-left)
    // Q4: Scrollable rows × Scrollable cols
    drawQuadrant(
      freezeX,
      freezeY,
      viewW - freezeX,
      viewH - freezeY,
      scrollRowRange.start,
      scrollRowRange.end,
      scrollColRange.start,
      scrollColRange.end,
      sLeft,
      sTop,
      false
    );
    // Q3: Scrollable rows × Frozen cols
    if (frozenCols > 0) {
      drawQuadrant(
        HEADER_COL_W,
        freezeY,
        frozenWidth,
        viewH - freezeY,
        scrollRowRange.start,
        scrollRowRange.end,
        0,
        frozenCols - 1,
        0,
        sTop,
        false
      );
    }
    // Q2: Frozen rows × Scrollable cols
    if (frozenRows > 0) {
      drawQuadrant(
        freezeX,
        HEADER_ROW_H,
        viewW - freezeX,
        frozenHeight,
        0,
        frozenRows - 1,
        scrollColRange.start,
        scrollColRange.end,
        sLeft,
        0,
        true
      );
    }
    // Q1: Frozen rows × Frozen cols
    if (frozenRows > 0 && frozenCols > 0) {
      drawQuadrant(
        HEADER_COL_W,
        HEADER_ROW_H,
        frozenWidth,
        frozenHeight,
        0,
        frozenRows - 1,
        0,
        frozenCols - 1,
        0,
        0,
        true
      );
    }

    // --- Column Headers ---
    const drawColHeaderSlice = (clipX: number, clipW: number, cStart: number, cEnd: number, offsetX: number) => {
      if (clipW <= 0 || cEnd < cStart) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(clipX, 0, clipW, HEADER_ROW_H);
      ctx.clip();
      ctx.fillStyle = HEADER_BG;
      ctx.fillRect(clipX, 0, clipW, HEADER_ROW_H);

      for (let c = cStart; c <= cEnd; c++) {
        const x = HEADER_COL_W + colAxis.offsetOf(c) - offsetX;
        const w = colAxis.sizeAt(c);
        const isActiveCol = c >= selC1 && c <= selC2;
        if (isActiveCol) {
          ctx.fillStyle = HEADER_ACTIVE_BG;
          ctx.fillRect(x, 0, w, HEADER_ROW_H);
        }
        ctx.strokeStyle = HEADER_BORDER;
        ctx.lineWidth = 1;
        const rx = Math.floor(x + w) + 0.5;
        ctx.beginPath();
        ctx.moveTo(rx, 0);
        ctx.lineTo(rx, HEADER_ROW_H);
        ctx.stroke();

        ctx.fillStyle = isActiveCol ? HEADER_ACTIVE_TEXT : HEADER_TEXT;
        ctx.font = `${isActiveCol ? '700' : '600'} 11px "JetBrains Mono", ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(colToLetter(c), x + w / 2, HEADER_ROW_H / 2 + 0.5);

        if (sheet.filterEnabled && w >= 42) {
          const fx = x + w - 11;
          const fy = HEADER_ROW_H / 2;
          ctx.fillStyle = '#5F6368';
          ctx.beginPath();
          ctx.moveTo(fx - 3, fy - 1.5);
          ctx.lineTo(fx + 3, fy - 1.5);
          ctx.lineTo(fx, fy + 2.2);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.strokeStyle = HEADER_BORDER;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(clipX, HEADER_ROW_H - 0.5);
      ctx.lineTo(clipX + clipW, HEADER_ROW_H - 0.5);
      ctx.stroke();
      ctx.restore();
    };

    drawColHeaderSlice(freezeX, viewW - freezeX, scrollColRange.start, scrollColRange.end, sLeft);
    if (frozenCols > 0) {
      drawColHeaderSlice(HEADER_COL_W, frozenWidth, 0, frozenCols - 1, 0);
    }

    // --- Row Headers ---
    const drawRowHeaderSlice = (clipY: number, clipH: number, rStart: number, rEnd: number, offsetY: number) => {
      if (clipH <= 0 || rEnd < rStart) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, clipY, HEADER_COL_W, clipH);
      ctx.clip();
      ctx.fillStyle = HEADER_BG;
      ctx.fillRect(0, clipY, HEADER_COL_W, clipH);

      for (let r = rStart; r <= rEnd; r++) {
        const y = HEADER_ROW_H + rowAxis.offsetOf(r) - offsetY;
        const h = rowAxis.sizeAt(r);
        if (h <= 0) continue;
        const isActiveRow = r >= selR1 && r <= selR2;
        if (isActiveRow) {
          ctx.fillStyle = HEADER_ACTIVE_BG;
          ctx.fillRect(0, y, HEADER_COL_W, h);
        }
        ctx.strokeStyle = HEADER_BORDER;
        ctx.lineWidth = 1;
        const by = Math.floor(y + h) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, by);
        ctx.lineTo(HEADER_COL_W, by);
        ctx.stroke();

        ctx.fillStyle = isActiveRow ? HEADER_ACTIVE_TEXT : HEADER_TEXT;
        ctx.font = `${isActiveRow ? '700' : '500'} 11px "JetBrains Mono", ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(r + 1), HEADER_COL_W / 2, y + h / 2 + 0.5);
      }
      ctx.strokeStyle = HEADER_BORDER;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(HEADER_COL_W - 0.5, clipY);
      ctx.lineTo(HEADER_COL_W - 0.5, clipY + clipH);
      ctx.stroke();
      ctx.restore();
    };

    drawRowHeaderSlice(freezeY, viewH - freezeY, scrollRowRange.start, scrollRowRange.end, sTop);
    if (frozenRows > 0) {
      drawRowHeaderSlice(HEADER_ROW_H, frozenHeight, 0, frozenRows - 1, 0);
    }

    // --- Top-left corner select-all cell ---
    ctx.fillStyle = HEADER_BG;
    ctx.fillRect(0, 0, HEADER_COL_W, HEADER_ROW_H);
    ctx.strokeStyle = HEADER_BORDER;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(HEADER_COL_W - 0.5, 0);
    ctx.lineTo(HEADER_COL_W - 0.5, HEADER_ROW_H);
    ctx.moveTo(0, HEADER_ROW_H - 0.5);
    ctx.lineTo(HEADER_COL_W, HEADER_ROW_H - 0.5);
    ctx.stroke();

    // --- Draggable Freeze-Line Divider Bars ---
    // Horizontal freeze bar (below frozen rows; subtle grab bar at bottom of corner when frozenRows === 0)
    if (frozenRows > 0) {
      ctx.fillStyle = dragPreview?.kind === 'freeze-row' ? FREEZE_LINE_ACTIVE : FREEZE_LINE_COLOR;
      ctx.fillRect(0, freezeY - 2, viewW, 3);
      if (sTop > 2) {
        const grad = ctx.createLinearGradient(0, freezeY + 1, 0, freezeY + 7);
        grad.addColorStop(0, 'rgba(15, 23, 42, 0.08)');
        grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, freezeY + 1, viewW, 6);
      }
    } else if (canEdit) {
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(2, HEADER_ROW_H - 3, HEADER_COL_W - 4, 3);
    }

    // Vertical freeze bar (right of frozen cols; subtle grab bar at right of corner when frozenCols === 0)
    if (frozenCols > 0) {
      ctx.fillStyle = dragPreview?.kind === 'freeze-col' ? FREEZE_LINE_ACTIVE : FREEZE_LINE_COLOR;
      ctx.fillRect(freezeX - 2, 0, 3, viewH);
      if (sLeft > 2) {
        const grad = ctx.createLinearGradient(freezeX + 1, 0, freezeX + 7, 0);
        grad.addColorStop(0, 'rgba(15, 23, 42, 0.08)');
        grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(freezeX + 1, 0, 6, viewH);
      }
    } else if (canEdit) {
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(HEADER_COL_W - 3, 2, 3, HEADER_ROW_H - 4);
    }

    // --- Live drag guides for resize / freeze drags ---
    if (dragPreview?.kind === 'resize-col' && dragPreview.guidePos !== undefined) {
      ctx.strokeStyle = SELECTION_BLUE;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(dragPreview.guidePos, 0);
      ctx.lineTo(dragPreview.guidePos, viewH);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (dragPreview?.kind === 'resize-row' && dragPreview.guidePos !== undefined) {
      ctx.strokeStyle = SELECTION_BLUE;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(0, dragPreview.guidePos);
      ctx.lineTo(viewW, dragPreview.guidePos);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (dragPreview?.kind === 'freeze-row' && dragPreview.guidePos !== undefined) {
      ctx.fillStyle = FREEZE_LINE_ACTIVE;
      ctx.fillRect(0, dragPreview.guidePos - 2, viewW, 4);
    }
    if (dragPreview?.kind === 'freeze-col' && dragPreview.guidePos !== undefined) {
      ctx.fillStyle = FREEZE_LINE_ACTIVE;
      ctx.fillRect(dragPreview.guidePos - 2, 0, 4, viewH);
    }

    ctx.restore();
  }, [
    viewportSize,
    scale,
    scrollPos,
    colAxis,
    rowAxis,
    frozenCols,
    frozenRows,
    frozenWidth,
    frozenHeight,
    cells,
    sheet,
    showGridlines,
    showFormulas,
    selR1,
    selR2,
    selC1,
    selC2,
    selected.row,
    selected.col,
    canEdit,
    editing,
    formulaEngine,
    formulaRefs,
    locale,
    getEvalValue,
    spillRanges,
    getSparkline,
    mergeLookup,
    protectedRanges,
    commentMap,
    getConditionalStyle,
    rowIds,
    colIds,
    defaultStyle,
    resolvedBands,
    colStyles,
    rowStyles,
    awarenessStore,
    currentUserId,
    awarenessTick,
    dragPreview,
  ]);

  // Schedule draw via requestAnimationFrame for crisp 60fps painting
  useEffect(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      draw();
    });
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [draw]);

  // Auto-fit column width using canvas measureText
  const autoFitColumn = useCallback(
    (col: number) => {
      const mctx = getMeasureCtx();
      if (!mctx) return;
      let maxW = 54;
      for (const [k, cell] of Object.entries(cells)) {
        const [rStr, cStr] = k.split(':');
        if (Number(cStr) !== col || !cell?.value) continue;
        const r = Number(rStr);
        const style = resolveCellStyle({
          row: r,
          col,
          rowId: rowIds?.[r],
          colId: colIds?.[col],
          defaultStyle,
          resolvedBands,
          colStyles,
          rowStyles,
          cellStyle: cell.style,
        });
        const evaluated = formulaEngine.evaluateCell(sheet.name, r, col);
        const disp = showFormulas && cell.value.startsWith('=') ? cell.value : formatCellValue(evaluated, style.format);
        mctx.font = getFontString(style, style.fontSize ?? 13);
        const extra = style.validation?.length ? 30 : 20;
        const w = Math.ceil(mctx.measureText(disp).width + extra);
        if (w > maxW) maxW = w;
      }
      const clamped = Math.max(52, Math.min(440, maxW));
      const multiCols = col >= selC1 && col <= selC2 && selC2 > selC1
        ? Array.from({ length: selC2 - selC1 + 1 }, (_, i) => selC1 + i)
        : [col];
      onResizeCols(multiCols, clamped);
    },
    [cells, formulaEngine, sheet.name, showFormulas, getMeasureCtx, selC1, selC2, onResizeCols, rowIds, colIds, defaultStyle, resolvedBands, colStyles, rowStyles]
  );

  // Auto-fit row height using canvas measureText
  const autoFitRow = useCallback(
    (row: number) => {
      const mctx = getMeasureCtx();
      if (!mctx) return;
      let maxH = DEFAULT_ROW_HEIGHT;
      for (const [k, cell] of Object.entries(cells)) {
        const [rStr, cStr] = k.split(':');
        if (Number(rStr) !== row || !cell?.value) continue;
        const c = Number(cStr);
        const style = resolveCellStyle({
          row,
          col: c,
          rowId: rowIds?.[row],
          colId: colIds?.[c],
          defaultStyle,
          resolvedBands,
          colStyles,
          rowStyles,
          cellStyle: cell.style,
        });
        const fontSize = style.fontSize ?? 13;
        const evaluated = formulaEngine.evaluateCell(sheet.name, row, c);
        const disp = showFormulas && cell.value.startsWith('=') ? cell.value : formatCellValue(evaluated, style.format);
        mctx.font = getFontString(style, fontSize);
        const lines = wrapTextLines(disp, colAxis.sizeAt(c) - 12, (s) => mctx.measureText(s).width);
        const h = Math.max(DEFAULT_ROW_HEIGHT, lines.length * Math.round(fontSize * 1.32) + 12);
        if (h > maxH) maxH = h;
      }
      const clamped = Math.max(22, Math.min(280, maxH));
      const multiRows = row >= selR1 && row <= selR2 && selR2 > selR1
        ? Array.from({ length: selR2 - selR1 + 1 }, (_, i) => selR1 + i)
        : [row];
      onResizeRows(multiRows, clamped);
    },
    [cells, formulaEngine, sheet.name, showFormulas, getMeasureCtx, colAxis, selR1, selR2, onResizeRows, rowIds, colIds, defaultStyle, resolvedBands, colStyles, rowStyles]
  );

  // Global mousemove / mouseup handler for drag operations
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;

      if (drag.kind === 'resize-col') {
        const nextW = Math.max(40, Math.min(600, Math.round(drag.startW + (e.clientX - drag.startX) / scale)));
        drag.currentW = nextW;
        const sLeft = scrollPos.left / scale;
        const isFrozenC = drag.col < frozenCols;
        const guide = HEADER_COL_W + colAxis.offsetOf(drag.col) + nextW - (isFrozenC ? 0 : sLeft);
        setDragPreview({
          kind: 'resize-col',
          guidePos: guide,
          badgeText: drag.targetCols.length > 1 ? `${drag.targetCols.length} cols · ${nextW}px` : `${nextW}px`,
        });
        return;
      }

      if (drag.kind === 'resize-row') {
        const nextH = Math.max(20, Math.min(400, Math.round(drag.startH + (e.clientY - drag.startY) / scale)));
        drag.currentH = nextH;
        const sTop = scrollPos.top / scale;
        const isFrozenR = drag.row < frozenRows;
        const guide = HEADER_ROW_H + rowAxis.offsetOf(drag.row) + nextH - (isFrozenR ? 0 : sTop);
        setDragPreview({
          kind: 'resize-row',
          guidePos: guide,
          badgeText: drag.targetRows.length > 1 ? `${drag.targetRows.length} rows · ${nextH}px` : `${nextH}px`,
        });
        return;
      }

      if (drag.kind === 'freeze-row') {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const ly = (e.clientY - rect.top) / scale;
        const axisY = ly - HEADER_ROW_H;
        const row = axisY <= 6 ? 0 : Math.min(Math.min(sheet.rowCount - 1, 20), rowAxis.findIndexAt(axisY) + 1);
        drag.previewRows = row;
        const guide = HEADER_ROW_H + (row > 0 ? rowAxis.offsetOf(row) : 0);
        setDragPreview({
          kind: 'freeze-row',
          freezeCount: row,
          guidePos: guide,
          badgeText: row === 0 ? 'Unfreeze rows' : `Freeze ${row} row${row > 1 ? 's' : ''}`,
        });
        return;
      }

      if (drag.kind === 'freeze-col') {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const lx = (e.clientX - rect.left) / scale;
        const axisX = lx - HEADER_COL_W;
        const col = axisX <= 6 ? 0 : Math.min(Math.min(sheet.colCount - 1, 10), colAxis.findIndexAt(axisX) + 1);
        drag.previewCols = col;
        const guide = HEADER_COL_W + (col > 0 ? colAxis.offsetOf(col) : 0);
        setDragPreview({
          kind: 'freeze-col',
          freezeCount: col,
          guidePos: guide,
          badgeText: col === 0 ? 'Unfreeze cols' : `Freeze ${col} col${col > 1 ? 's' : ''}`,
        });
        return;
      }

      const hit = hitTest(e.clientX, e.clientY);
      if (drag.kind === 'autofill') {
        const tr = Math.max(0, Math.min(sheet.rowCount - 1, hit.row >= 0 ? hit.row : drag.targetRow));
        const tc = Math.max(0, Math.min(sheet.colCount - 1, hit.col >= 0 ? hit.col : drag.targetCol));
        drag.targetRow = tr;
        drag.targetCol = tc;
        setDragPreview({ kind: 'autofill', targetRow: tr, targetCol: tc });
        return;
      }

      if (drag.kind === 'formula-point') {
        if (hit.kind === 'cell') {
          onFormulaPointDrag(hit.row, hit.col);
        }
        return;
      }

      if (drag.kind === 'select' && hit.kind === 'cell') {
        const exp = expandSelectionForMerges(drag.anchorRow, drag.anchorCol, hit.row, hit.col, mergeLookup);
        onSelectRange({ row: drag.anchorRow, col: drag.anchorCol }, { row: hit.row, col: hit.col });
        // Note: keep anchor/end semantic cleanly if expanded
        if (exp.r1 !== Math.min(drag.anchorRow, hit.row) || exp.c1 !== Math.min(drag.anchorCol, hit.col)) {
          onSelectRange({ row: exp.r1, col: exp.c1 }, { row: exp.r2, col: exp.c2 });
        }
        return;
      }

      if (drag.kind === 'select-col' && hit.col >= 0) {
        onSelectRange({ row: 0, col: drag.anchorCol }, { row: sheet.rowCount - 1, col: hit.col });
        return;
      }

      if (drag.kind === 'select-row' && hit.row >= 0) {
        onSelectRange({ row: drag.anchorRow, col: 0 }, { row: hit.row, col: sheet.colCount - 1 });
      }
    };

    const onUp = () => {
      const drag = dragStateRef.current;
      if (!drag) return;
      dragStateRef.current = null;
      setDragPreview(null);

      if (drag.kind === 'resize-col') {
        onResizeCols(drag.targetCols, drag.currentW);
      } else if (drag.kind === 'resize-row') {
        onResizeRows(drag.targetRows, drag.currentH);
      } else if (drag.kind === 'freeze-row') {
        onFreezeChange(drag.previewRows, frozenCols);
      } else if (drag.kind === 'freeze-col') {
        onFreezeChange(frozenRows, drag.previewCols);
      } else if (drag.kind === 'autofill') {
        onAutoFillCommit(drag.targetRow, drag.targetCol);
      } else if (drag.kind === 'formula-point') {
        onFormulaPointEnd();
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [
    scale,
    scrollPos.left,
    scrollPos.top,
    frozenCols,
    frozenRows,
    colAxis,
    rowAxis,
    sheet.rowCount,
    sheet.colCount,
    hitTest,
    mergeLookup,
    onSelectRange,
    onResizeCols,
    onResizeRows,
    onFreezeChange,
    onAutoFillCommit,
    onFormulaPointDrag,
    onFormulaPointEnd,
  ]);

  // Canvas pointer handlers
  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    setDropdownMenu(null);
    setHoverTooltip(null);

    const hit = hitTest(e.clientX, e.clientY);

    // Formula Pointing Mode: intercept cell clicks instead of moving focus out of the editor!
    if (editing && isFormulaPointing && hit.kind === 'cell') {
      e.preventDefault();
      e.stopPropagation();
      dragStateRef.current = { kind: 'formula-point' };
      onFormulaPointStart(hit.row, hit.col);
      return;
    }

    scrollContainerRef.current?.focus();

    if (hit.kind === 'freeze-row') {
      e.preventDefault();
      dragStateRef.current = { kind: 'freeze-row', previewRows: frozenRows };
      setDragPreview({
        kind: 'freeze-row',
        freezeCount: frozenRows,
        guidePos: HEADER_ROW_H + frozenHeight,
        badgeText: frozenRows === 0 ? 'Drag down to freeze rows' : `Freeze ${frozenRows} row${frozenRows > 1 ? 's' : ''}`,
      });
      return;
    }

    if (hit.kind === 'freeze-col') {
      e.preventDefault();
      dragStateRef.current = { kind: 'freeze-col', previewCols: frozenCols };
      setDragPreview({
        kind: 'freeze-col',
        freezeCount: frozenCols,
        guidePos: HEADER_COL_W + frozenWidth,
        badgeText: frozenCols === 0 ? 'Drag right to freeze cols' : `Freeze ${frozenCols} col${frozenCols > 1 ? 's' : ''}`,
      });
      return;
    }

    if (hit.kind === 'col-resize') {
      e.preventDefault();
      const targetCols =
        hit.col >= selC1 && hit.col <= selC2 && selC2 > selC1
          ? Array.from({ length: selC2 - selC1 + 1 }, (_, i) => selC1 + i)
          : [hit.col];
      const startW = colAxis.sizeAt(hit.col);
      dragStateRef.current = {
        kind: 'resize-col',
        col: hit.col,
        startX: e.clientX,
        startW,
        targetCols,
        currentW: startW,
      };
      return;
    }

    if (hit.kind === 'row-resize') {
      e.preventDefault();
      const targetRows =
        hit.row >= selR1 && hit.row <= selR2 && selR2 > selR1
          ? Array.from({ length: selR2 - selR1 + 1 }, (_, i) => selR1 + i)
          : [hit.row];
      const startH = rowAxis.sizeAt(hit.row);
      dragStateRef.current = {
        kind: 'resize-row',
        row: hit.row,
        startY: e.clientY,
        startH,
        targetRows,
        currentH: startH,
      };
      return;
    }

    if (hit.kind === 'corner') {
      onSelectRange({ row: 0, col: 0 }, { row: sheet.rowCount - 1, col: sheet.colCount - 1 });
      return;
    }

    if (hit.kind === 'col-header') {
      if (e.shiftKey) {
        onSelectRange({ row: 0, col: selected.col }, { row: sheet.rowCount - 1, col: hit.col });
      } else {
        onSelectRange({ row: 0, col: hit.col }, { row: sheet.rowCount - 1, col: hit.col });
        dragStateRef.current = { kind: 'select-col', anchorCol: hit.col };
      }
      return;
    }

    if (hit.kind === 'row-header') {
      if (e.shiftKey) {
        onSelectRange({ row: selected.row, col: 0 }, { row: hit.row, col: sheet.colCount - 1 });
      } else {
        onSelectRange({ row: hit.row, col: 0 }, { row: hit.row, col: sheet.colCount - 1 });
        dragStateRef.current = { kind: 'select-row', anchorRow: hit.row };
      }
      return;
    }

    if (hit.kind === 'cell') {
      const cell = cells[cellKey(hit.row, hit.col)];
      const effStyle = resolveCellStyle({
        row: hit.row,
        col: hit.col,
        rowId: rowIds?.[hit.row],
        colId: colIds?.[hit.col],
        defaultStyle,
        resolvedBands,
        colStyles,
        rowStyles,
        cellStyle: cell?.style,
      });
      const effCell: CellData = { value: cell?.value ?? '', style: effStyle, note: cell?.note };
      const canvasRect = canvasRef.current?.getBoundingClientRect();

      // Check checkbox direct click toggle
      if (canEdit && isCheckboxCell(effCell) && canvasRect && !e.shiftKey) {
        const cellRect = getCellScreenRect(hit.row, hit.col, hit.row, hit.col);
        const relX = e.clientX - canvasRect.left - cellRect.left;
        const restText = effCell.value.startsWith('☐') || effCell.value.startsWith('☑')
          ? effCell.value.slice(1).trim()
          : '';
        const inBox = restText
          ? relX >= 4 && relX <= 26
          : Math.abs(relX - cellRect.width / 2) <= 13;
        if (inBox) {
          const prot = isCellInProtectedRange(hit.row, hit.col, protectedRanges);
          if (prot) {
            onBlockedProtectedEdit(prot.description);
            return;
          }
          onSelectRange({ row: hit.row, col: hit.col }, { row: hit.row, col: hit.col });
          onToggleCheckbox(hit.row, hit.col);
          return;
        }
      }

      // Check dropdown chip direct click open
      if (canEdit && effStyle.validation && effStyle.validation.length > 0 && !e.shiftKey) {
        const prot = isCellInProtectedRange(hit.row, hit.col, protectedRanges);
        if (prot) {
          onBlockedProtectedEdit(prot.description);
          return;
        }
        const merge = getMergeForCell(hit.row, hit.col, mergeLookup);
        const rect = getCellScreenRect(
          merge ? merge.r1 : hit.row,
          merge ? merge.c1 : hit.col,
          merge ? merge.r2 : hit.row,
          merge ? merge.c2 : hit.col
        );
        onSelectRange({ row: hit.row, col: hit.col }, { row: hit.row, col: hit.col });
        setDropdownMenu({
          row: hit.row,
          col: hit.col,
          left: rect.left,
          top: rect.top + rect.height + 2,
          width: Math.max(150, rect.width),
          options: effStyle.validation,
          currentValue: effCell.value,
          customColors: effStyle.chipColors,
        });
        return;
      }

      if (e.shiftKey) {
        const exp = expandSelectionForMerges(selected.row, selected.col, hit.row, hit.col, mergeLookup);
        onSelectRange({ row: exp.r1, col: exp.c1 }, { row: exp.r2, col: exp.c2 });
      } else {
        const merge = getMergeForCell(hit.row, hit.col, mergeLookup);
        if (merge) {
          onSelectRange({ row: merge.r1, col: merge.c1 }, { row: merge.r2, col: merge.c2 });
        } else {
          onSelectRange({ row: hit.row, col: hit.col }, { row: hit.row, col: hit.col });
        }
        dragStateRef.current = { kind: 'select', anchorRow: hit.row, anchorCol: hit.col };
      }
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (dragStateRef.current) return;
    const hit = hitTest(e.clientX, e.clientY);

    if (hit.kind === 'col-resize') {
      setCursorStyle('col-resize');
      setHoverTooltip(null);
      return;
    }
    if (hit.kind === 'row-resize') {
      setCursorStyle('row-resize');
      setHoverTooltip(null);
      return;
    }
    if (hit.kind === 'freeze-row') {
      setCursorStyle('row-resize');
      setHoverTooltip(null);
      return;
    }
    if (hit.kind === 'freeze-col') {
      setCursorStyle('col-resize');
      setHoverTooltip(null);
      return;
    }
    if (hit.kind === 'col-header' || hit.kind === 'row-header' || hit.kind === 'corner') {
      setCursorStyle('pointer');
      setHoverTooltip(null);
      return;
    }

    setCursorStyle('cell');

    if (hit.kind === 'cell') {
      const key = cellKey(hit.row, hit.col);
      const cell = cells[key];
      const comment = commentMap.get(key);
      const note = cell?.note?.trim() || undefined;
      if (comment || note) {
        const rect = getCellScreenRect(hit.row, hit.col, hit.row, hit.col);
        setHoverTooltip({
          x: Math.min(viewportSize.width - 230, rect.left + rect.width + 6),
          y: Math.max(8, rect.top),
          note,
          comment,
        });
        return;
      }
    }
    setHoverTooltip(null);
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = hitTest(e.clientX, e.clientY);
    if (hit.kind === 'col-resize') {
      autoFitColumn(hit.col);
      return;
    }
    if (hit.kind === 'row-resize') {
      autoFitRow(hit.row);
      return;
    }
    if (hit.kind === 'cell') {
      const prot = isCellInProtectedRange(hit.row, hit.col, protectedRanges);
      if (prot) {
        onBlockedProtectedEdit(prot.description);
        return;
      }
      onStartEditing();
    }
  };

  const handleCanvasContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const hit = hitTest(e.clientX, e.clientY);
    if (hit.kind === 'cell') {
      onContextMenuCell(e.clientX, e.clientY, hit.row, hit.col);
    } else if (hit.kind === 'col-header') {
      onSelectRange({ row: 0, col: hit.col }, { row: sheet.rowCount - 1, col: hit.col });
      onContextMenuCell(e.clientX, e.clientY, 0, hit.col);
    } else if (hit.kind === 'row-header') {
      onSelectRange({ row: hit.row, col: 0 }, { row: hit.row, col: sheet.colCount - 1 });
      onContextMenuCell(e.clientX, e.clientY, hit.row, 0);
    }
  };

  // Screen rect for active cell (accounting for merge span)
  const activeMerge = getMergeForCell(selected.row, selected.col, mergeLookup);
  const activeCellRect = getCellScreenRect(
    activeMerge ? activeMerge.r1 : selected.row,
    activeMerge ? activeMerge.c1 : selected.col,
    activeMerge ? activeMerge.r2 : selected.row,
    activeMerge ? activeMerge.c2 : selected.col
  );
  const activeCellData = cells[cellKey(selected.row, selected.col)];

  // Screen rect for bottom-right AutoFill Handle
  const selectionRect = getCellScreenRect(selR1, selC1, selR2, selC2);
  const handleVisible =
    canEdit &&
    !editing &&
    selectionRect.left + selectionRect.width >= HEADER_COL_W * scale &&
    selectionRect.top + selectionRect.height >= HEADER_ROW_H * scale &&
    selectionRect.left + selectionRect.width <= viewportSize.width + 8 &&
    selectionRect.top + selectionRect.height <= viewportSize.height + 8;

  return (
    <div
      ref={scrollContainerRef}
      tabIndex={0}
      onKeyDown={onGridKeyDown}
      onScroll={(e) => {
        const t = e.currentTarget;
        setScrollPos({ left: t.scrollLeft, top: t.scrollTop });
        setDropdownMenu(null);
      }}
      data-testid="sheets-grid"
      className="flex-1 overflow-auto thin-scrollbar relative outline-none bg-white select-none"
    >
      {/* Spacer defines exact native scrollbars without resizing the GPU canvas */}
      <div style={{ width: totalSpacerW, height: totalSpacerH, position: 'relative' }}>
        {/* Sticky viewport layer holding DPR-scaled <canvas> & lightweight overlays */}
        <div
          style={{ width: viewportSize.width, height: viewportSize.height }}
          className="sticky top-0 left-0 overflow-hidden"
        >
          <canvas
            ref={canvasRef}
            data-testid="sheets-canvas"
            data-active-cell={addressFromRowCol(selected.row, selected.col)}
            data-selection={`${addressFromRowCol(selR1, selC1)}:${addressFromRowCol(selR2, selC2)}`}
            data-frozen-rows={frozenRows}
            data-frozen-cols={frozenCols}
            style={{ width: viewportSize.width, height: viewportSize.height, cursor: cursorStyle }}
            onMouseDown={handleCanvasMouseDown}
            onMouseMove={handleCanvasMouseMove}
            onMouseLeave={() => setHoverTooltip(null)}
            onDoubleClick={handleCanvasDoubleClick}
            onContextMenu={handleCanvasContextMenu}
            className="block"
          />

          {/* Interactive hit target synced over the blue AutoFill handle */}
          {handleVisible && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Auto-fill handle"
              data-testid="sheets-autofill-handle"
              title={autoFillHint}
              style={{
                left: selectionRect.left + selectionRect.width - 7,
                top: selectionRect.top + selectionRect.height - 7,
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                dragStateRef.current = { kind: 'autofill', targetRow: selR2, targetCol: selC2 };
                setDragPreview({ kind: 'autofill', targetRow: selR2, targetCol: selC2 });
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onAutoFillDoubleClick();
              }}
              className="absolute w-[14px] h-[14px] bg-transparent cursor-crosshair z-30 p-0 border-0"
            />
          )}

          {/* Dragging badge for resize or freeze bars */}
          {dragPreview?.badgeText && (
            <div
              style={{
                left:
                  dragPreview.kind === 'resize-col' || dragPreview.kind === 'freeze-col'
                    ? Math.max(8, (dragPreview.guidePos ?? 60) * scale + 8)
                    : 58,
                top:
                  dragPreview.kind === 'resize-row' || dragPreview.kind === 'freeze-row'
                    ? Math.max(8, (dragPreview.guidePos ?? 40) * scale + 8)
                    : 34,
              }}
              className="pointer-events-none absolute z-50 px-2 py-0.5 rounded-md bg-[#1A73E8] text-white text-[11px] font-medium shadow-md whitespace-nowrap"
            >
              {dragPreview.badgeText}
            </div>
          )}

          {/* Hover preview tooltip for Notes & Comments */}
          {hoverTooltip && !editing && !dropdownMenu && (
            <div
              style={{ left: hoverTooltip.x, top: hoverTooltip.y }}
              className="pointer-events-none absolute z-40 max-w-[220px] rounded-lg bg-[#FFFDF2] border border-[#F5D67B] shadow-md px-2.5 py-2 text-[11px] text-[#3C4043] space-y-1"
            >
              {hoverTooltip.note && (
                <div>
                  <div className="font-semibold text-[#92400E] uppercase tracking-wider text-[9px]">Note</div>
                  <div className="leading-snug whitespace-pre-wrap">{hoverTooltip.note}</div>
                </div>
              )}
              {hoverTooltip.comment && (
                <div>
                  <div className="font-semibold text-[#C2410C] uppercase tracking-wider text-[9px]">
                    {hoverTooltip.comment.author} · {hoverTooltip.comment.count} comment{hoverTooltip.comment.count > 1 ? 's' : ''}
                  </div>
                  <div className="leading-snug line-clamp-3">{hoverTooltip.comment.preview}</div>
                </div>
              )}
            </div>
          )}

          {/* Colored Dropdown Chip Picker Menu */}
          {dropdownMenu && (
            <div
              role="listbox"
              aria-label="Cell dropdown options"
              style={{
                left: Math.min(viewportSize.width - dropdownMenu.width - 8, Math.max(8, dropdownMenu.left)),
                top: Math.min(viewportSize.height - 200, Math.max(8, dropdownMenu.top)),
                minWidth: dropdownMenu.width,
              }}
              onMouseDown={(e) => e.stopPropagation()}
              className="absolute z-50 bg-white border border-[#DCE2EA] rounded-xl shadow-[0_10px_28px_rgba(15,23,42,0.18)] py-1 max-h-56 overflow-y-auto thin-scrollbar"
            >
              {dropdownMenu.options.map((opt) => {
                const colors = getChipColors(opt, dropdownMenu.customColors);
                const active = opt === dropdownMenu.currentValue;
                return (
                  <button
                    key={opt}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      onSelectDropdownValue(dropdownMenu.row, dropdownMenu.col, opt);
                      setDropdownMenu(null);
                      scrollContainerRef.current?.focus();
                    }}
                    className={`w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left text-xs hover:bg-[#F4F7F5] ${
                      active ? 'bg-[#E8F0FE]' : ''
                    }`}
                  >
                    <span
                      style={{ backgroundColor: colors.bg, color: colors.fg }}
                      className="px-2 py-0.5 rounded-full font-medium text-[11px] truncate"
                    >
                      {opt}
                    </span>
                    {active && <span className="text-[#1A73E8] text-xs font-bold">✓</span>}
                  </button>
                );
              })}
              <div className="border-t border-[#E6EAF0] mt-1 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onSelectDropdownValue(dropdownMenu.row, dropdownMenu.col, '');
                    setDropdownMenu(null);
                    scrollContainerRef.current?.focus();
                  }}
                  className="w-full px-3 py-1 text-left text-[11px] text-[#5F6368] hover:bg-[#F4F7F5]"
                >
                  Clear selection
                </button>
              </div>
            </div>
          )}

          {/* Single Floating Active Cell Editor Overlay (<div contenteditable>) */}
          {editing && (
            <FloatingCellEditor
              rect={activeCellRect}
              address={addressFromRowCol(selected.row, selected.col)}
              value={draftValue}
              caret={formulaCaret}
              isFormula={draftValue.startsWith('=')}
              editingSource={editingSource}
              showAutocomplete={showAutocomplete}
              acState={acState}
              acVisible={acVisible}
              acActiveIndex={acActiveIndex}
              helperVisible={helperVisible}
              activeCall={activeCall}
              helperCollapsed={helperCollapsed}
              fontSize={Math.round((activeCellData?.style?.fontSize ?? 13) * scale)}
              bold={activeCellData?.style?.bold}
              italic={activeCellData?.style?.italic}
              color={activeCellData?.style?.color}
              bg={activeCellData?.style?.bg ?? '#FFFFFF'}
              onChange={onDraftChange}
              onCaretChange={onCaretChange}
              onFocusSource={onEditorFocusSource}
              onKeyDown={onEditorKeyDown}
              onBlur={onEditorBlur}
              onSelectAc={onSelectAc}
              onHoverAc={onHoverAc}
              onToggleHelperCollapse={onToggleHelperCollapse}
              onCloseHelper={onCloseHelper}
            />
          )}
        </div>
      </div>
    </div>
  );
}
