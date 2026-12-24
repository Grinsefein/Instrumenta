import {
  addressFromRowCol,
  cellKey,
  parseRange,
} from './formulaEngine';
import type {
  CellAlign,
  CellData,
  CellWrapMode,
  ProtectedRange,
  SheetMergeRange,
} from '../types';

export interface MergeLookup {
  /** Maps "r:c" of every cell inside a merge to its canonical merge range */
  byCell: Map<string, SheetMergeRange>;
  /** All normalized merge ranges */
  ranges: SheetMergeRange[];
}

export function normalizeMergeRange(m: SheetMergeRange): SheetMergeRange {
  return {
    r1: Math.min(m.r1, m.r2),
    c1: Math.min(m.c1, m.c2),
    r2: Math.max(m.r1, m.r2),
    c2: Math.max(m.c1, m.c2),
  };
}

export function buildMergeLookup(mergedCells?: SheetMergeRange[]): MergeLookup {
  const byCell = new Map<string, SheetMergeRange>();
  const ranges: SheetMergeRange[] = [];
  if (!mergedCells || mergedCells.length === 0) return { byCell, ranges };

  for (const raw of mergedCells) {
    const m = normalizeMergeRange(raw);
    if (m.r1 === m.r2 && m.c1 === m.c2) continue;
    ranges.push(m);
    for (let r = m.r1; r <= m.r2; r++) {
      for (let c = m.c1; c <= m.c2; c++) {
        byCell.set(cellKey(r, c), m);
      }
    }
  }
  return { byCell, ranges };
}

export function getMergeForCell(row: number, col: number, lookup: MergeLookup): SheetMergeRange | null {
  return lookup.byCell.get(cellKey(row, col)) ?? null;
}

export function expandSelectionForMerges(
  r1: number,
  c1: number,
  r2: number,
  c2: number,
  lookup: MergeLookup
): SheetMergeRange {
  let nr1 = Math.min(r1, r2);
  let nc1 = Math.min(c1, c2);
  let nr2 = Math.max(r1, r2);
  let nc2 = Math.max(c1, c2);

  if (lookup.ranges.length === 0) return { r1: nr1, c1: nc1, r2: nr2, c2: nc2 };

  let changed = true;
  while (changed) {
    changed = false;
    for (const m of lookup.ranges) {
      const overlaps = !(m.r2 < nr1 || m.r1 > nr2 || m.c2 < nc1 || m.c1 > nc2);
      if (overlaps) {
        if (m.r1 < nr1) { nr1 = m.r1; changed = true; }
        if (m.c1 < nc1) { nc1 = m.c1; changed = true; }
        if (m.r2 > nr2) { nr2 = m.r2; changed = true; }
        if (m.c2 > nc2) { nc2 = m.c2; changed = true; }
      }
    }
  }
  return { r1: nr1, c1: nc1, r2: nr2, c2: nc2 };
}

export interface ParsedProtectedRange {
  id: string;
  r1: number;
  c1: number;
  r2: number;
  c2: number;
  description?: string;
  allowedEmails?: string[];
}

export function parseProtectedRanges(ranges?: ProtectedRange[]): ParsedProtectedRange[] {
  if (!ranges || ranges.length === 0) return [];
  const out: ParsedProtectedRange[] = [];
  for (const pr of ranges) {
    const parsed = parseRange(pr.range.includes(':') ? pr.range : `${pr.range}:${pr.range}`);
    if (!parsed) continue;
    out.push({
      id: pr.id,
      r1: parsed.r1,
      c1: parsed.c1,
      r2: parsed.r2,
      c2: parsed.c2,
      description: pr.description,
      allowedEmails: pr.allowedEmails,
    });
  }
  return out;
}

export function isCellInProtectedRange(
  row: number,
  col: number,
  protectedRanges: ParsedProtectedRange[]
): ParsedProtectedRange | null {
  for (const pr of protectedRanges) {
    if (row >= pr.r1 && row <= pr.r2 && col >= pr.c1 && col <= pr.c2) {
      return pr;
    }
  }
  return null;
}

export function getEffectiveWrapMode(cell?: CellData): CellWrapMode {
  if (!cell?.style) return 'overflow';
  if (cell.style.wrapMode) return cell.style.wrapMode;
  return cell.style.wrap ? 'wrap' : 'overflow';
}

export function isCheckboxCell(cell?: CellData): boolean {
  if (!cell) return false;
  if (cell.style?.checkbox) return true;
  const v = cell.value ?? '';
  return v.startsWith('☐') || v.startsWith('☑');
}

export function isCheckboxChecked(cell?: CellData): boolean {
  if (!cell) return false;
  const v = (cell.value ?? '').trim();
  if (v.startsWith('☑')) return true;
  if (v.startsWith('☐')) return false;
  const upper = v.toUpperCase();
  return upper === 'TRUE' || upper === '1' || upper === 'YES' || upper === 'WAHR';
}

export function toggleCheckboxValue(cell?: CellData): string {
  const checked = isCheckboxChecked(cell);
  const v = cell?.value ?? '';
  if (v.startsWith('☐') || v.startsWith('☑')) {
    const rest = v.slice(1);
    return `${checked ? '☐' : '☑'}${rest}`;
  }
  return checked ? 'FALSE' : 'TRUE';
}

const CHIP_PALETTE: { bg: string; fg: string }[] = [
  { bg: '#E8F0FE', fg: '#174EA6' },
  { bg: '#E6F4EA', fg: '#137333' },
  { bg: '#FEF7E0', fg: '#B06000' },
  { bg: '#FCE8E6', fg: '#C5221F' },
  { bg: '#F3E8FD', fg: '#7627BB' },
  { bg: '#E4F7FB', fg: '#007B83' },
  { bg: '#F1F3F4', fg: '#3C4043' },
];

const STATUS_CHIP_COLORS: Record<string, { bg: string; fg: string }> = {
  done: { bg: '#CEEAD6', fg: '#0D652D' },
  complete: { bg: '#CEEAD6', fg: '#0D652D' },
  completed: { bg: '#CEEAD6', fg: '#0D652D' },
  approved: { bg: '#CEEAD6', fg: '#0D652D' },
  active: { bg: '#CEEAD6', fg: '#0D652D' },
  erledigt: { bg: '#CEEAD6', fg: '#0D652D' },
  'in progress': { bg: '#D2E3FC', fg: '#174EA6' },
  working: { bg: '#D2E3FC', fg: '#174EA6' },
  review: { bg: '#F3E8FD', fg: '#7627BB' },
  planned: { bg: '#FEEFC3', fg: '#B06000' },
  pending: { bg: '#FEEFC3', fg: '#B06000' },
  medium: { bg: '#FEEFC3', fg: '#B06000' },
  low: { bg: '#E6F4EA', fg: '#137333' },
  high: { bg: '#FAD2CF', fg: '#A50E0E' },
  blocked: { bg: '#FAD2CF', fg: '#A50E0E' },
  overdue: { bg: '#FAD2CF', fg: '#A50E0E' },
  rejected: { bg: '#FAD2CF', fg: '#A50E0E' },
};

export function getChipColors(
  label: string,
  customColors?: Record<string, { bg: string; fg: string }>
): { bg: string; fg: string } {
  const trimmed = label.trim();
  if (customColors?.[trimmed]) return customColors[trimmed];
  const lower = trimmed.toLowerCase();
  if (STATUS_CHIP_COLORS[lower]) return STATUS_CHIP_COLORS[lower];
  let hash = 0;
  for (let i = 0; i < lower.length; i++) {
    hash = ((hash << 5) - hash + lower.charCodeAt(i)) | 0;
  }
  return CHIP_PALETTE[Math.abs(hash) % CHIP_PALETTE.length];
}

/**
 * Scans empty neighboring cells to determine how many columns a text cell may overflow into.
 */
export function computeTextOverflowCols(
  row: number,
  col: number,
  align: CellAlign,
  textWidth: number,
  cellWidth: number,
  maxCol: number,
  getColWidth: (c: number) => number,
  isEmptyCell: (r: number, c: number) => boolean
): { startCol: number; endCol: number } {
  if (textWidth <= cellWidth) return { startCol: col, endCol: col };

  let startCol = col;
  let endCol = col;
  const paddingNeeded = 12;

  if (align === 'left') {
    let available = cellWidth;
    while (endCol + 1 <= maxCol && available < textWidth + paddingNeeded) {
      if (!isEmptyCell(row, endCol + 1)) break;
      endCol++;
      available += getColWidth(endCol);
    }
  } else if (align === 'right') {
    let available = cellWidth;
    while (startCol - 1 >= 0 && available < textWidth + paddingNeeded) {
      if (!isEmptyCell(row, startCol - 1)) break;
      startCol--;
      available += getColWidth(startCol);
    }
  } else {
    // Center: expand symmetrically while both sides are empty
    let leftAvail = cellWidth / 2;
    let rightAvail = cellWidth / 2;
    const halfNeeded = (textWidth + paddingNeeded) / 2;
    while (rightAvail < halfNeeded && endCol + 1 <= maxCol && isEmptyCell(row, endCol + 1)) {
      endCol++;
      rightAvail += getColWidth(endCol);
    }
    while (leftAvail < halfNeeded && startCol - 1 >= 0 && isEmptyCell(row, startCol - 1)) {
      startCol--;
      leftAvail += getColWidth(startCol);
    }
  }

  return { startCol, endCol };
}

/**
 * Word-wraps text into visual lines for a given pixel width using a caller-supplied measureText fn.
 */
export function wrapTextLines(
  text: string,
  maxWidth: number,
  measureWidth: (s: string) => number
): string[] {
  if (!text) return [''];
  const effectiveWidth = Math.max(12, maxWidth);
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    if (measureWidth(para) <= effectiveWidth) {
      lines.push(para);
      continue;
    }
    const words = para.split(/(\s+)/);
    let current = '';
    for (const part of words) {
      const candidate = current + part;
      if (measureWidth(candidate) <= effectiveWidth) {
        current = candidate;
      } else {
        if (current.trim().length > 0) {
          lines.push(current.trimEnd());
          current = part.trimStart();
        } else {
          // Single token wider than cell — break by character
          let chunk = '';
          for (const ch of part) {
            if (chunk && measureWidth(chunk + ch) > effectiveWidth) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current.length > 0) lines.push(current.trimEnd());
  }
  return lines.length > 0 ? lines : [''];
}

/**
 * Returns true if the formula editor caret is at a token position where clicking/arrow-keying
 * another cell should insert a cell reference (Formula Pointing Mode).
 */
export function isFormulaPointingPosition(formula: string, caret: number): boolean {
  if (!formula.startsWith('=')) return false;
  const clamped = Math.max(0, Math.min(formula.length, caret));
  const before = formula.slice(0, clamped);
  // Ignore if inside an unclosed string literal
  let inQuotes = false;
  for (let i = 0; i < before.length; i++) {
    if (before[i] === '"') {
      if (inQuotes && before[i + 1] === '"') i++;
      else inQuotes = !inQuotes;
    }
  }
  if (inQuotes) return false;
  // Right after = or any operator / separator / open paren / colon
  return /[=+\-*/^&(,;<>:]$/.test(before.trimEnd());
}

export interface PointedRefSpan {
  start: number;
  end: number;
  anchorRow: number;
  anchorCol: number;
}

export function formatRefRange(r1: number, c1: number, r2: number, c2: number): string {
  const nr1 = Math.min(r1, r2);
  const nc1 = Math.min(c1, c2);
  const nr2 = Math.max(r1, r2);
  const nc2 = Math.max(c1, c2);
  if (nr1 === nr2 && nc1 === nc2) {
    return addressFromRowCol(nr1, nc1);
  }
  return `${addressFromRowCol(nr1, nc1)}:${addressFromRowCol(nr2, nc2)}`;
}

export function insertOrReplacePointedRef(
  formula: string,
  caret: number,
  refText: string,
  activeSpan: PointedRefSpan | null
): { nextFormula: string; nextCaret: number; span: { start: number; end: number } } {
  const start = activeSpan ? activeSpan.start : Math.max(0, Math.min(formula.length, caret));
  const end = activeSpan ? activeSpan.end : start;
  const nextFormula = formula.slice(0, start) + refText + formula.slice(end);
  const nextCaret = start + refText.length;
  return {
    nextFormula,
    nextCaret,
    span: { start, end: nextCaret },
  };
}

/**
 * Finds the ending row for double-click AutoFill down by scanning the contiguous
 * populated column adjacent to [c1..c2] (checks left column first, then right column).
 */
export function findAdjacentFillEndRow(
  cells: Record<string, CellData>,
  r1: number,
  r2: number,
  c1: number,
  c2: number,
  maxRows: number
): number | null {
  const candidates = [c1 - 1, c2 + 1].filter((c) => c >= 0);
  for (const col of candidates) {
    const startCheck = r2;
    const hasAdjacentAtStart = Boolean((cells[cellKey(startCheck, col)]?.value ?? '').trim());
    const hasAdjacentNext = Boolean((cells[cellKey(startCheck + 1, col)]?.value ?? '').trim());
    if (!hasAdjacentAtStart && !hasAdjacentNext) continue;
    let endR = startCheck;
    while (endR + 1 < maxRows && Boolean((cells[cellKey(endR + 1, col)]?.value ?? '').trim())) {
      endR++;
    }
    if (endR > r2) return endR;
    // Also check from r1 if r2 had no data next to it
    if (r1 < r2) {
      let alt = r1;
      while (alt + 1 < maxRows && Boolean((cells[cellKey(alt + 1, col)]?.value ?? '').trim())) {
        alt++;
      }
      if (alt > r2) return alt;
    }
  }
  return null;
}

export type StatusBarMetric = 'sum' | 'avg' | 'min' | 'max' | 'count';

export interface SelectionNumericStats {
  sum: number;
  avg: number;
  min: number;
  max: number;
  count: number;
}

export function createStatsAccumulator() {
  return {
    sum: 0,
    min: Infinity,
    max: -Infinity,
    count: 0,
  };
}

export function pushStatValue(
  acc: { sum: number; min: number; max: number; count: number },
  val: unknown
): void {
  if (typeof val === 'number' && Number.isFinite(val)) {
    acc.sum += val;
    if (val < acc.min) acc.min = val;
    if (val > acc.max) acc.max = val;
    acc.count += 1;
  }
}

export function finalizeStatsAccumulator(
  acc: { sum: number; min: number; max: number; count: number }
): SelectionNumericStats | null {
  if (acc.count === 0) return null;
  return {
    sum: acc.sum,
    avg: acc.sum / acc.count,
    min: acc.min,
    max: acc.max,
    count: acc.count,
  };
}
