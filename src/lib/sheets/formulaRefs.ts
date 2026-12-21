import { parseCellAddress, parseRange, shiftFormulaRefs } from './formulaEngine';

export const FORMULA_REF_COLORS = [
  '#1A73E8', // Blue
  '#D93025', // Red
  '#7B1FA2', // Purple
  '#0F9D58', // Green
  '#E37400', // Orange
  '#00897B', // Teal
];

export interface FormulaRefSpan {
  token: string;
  sheetName?: string;
  r1: number;
  c1: number;
  r2: number;
  c2: number;
  color: string;
  startIdx: number;
  endIdx: number;
}

/**
 * Extracts cell and range references from a formula string (ignoring quoted string literals)
 * and assigns deterministic accent colors matching Google Sheets formula highlighting.
 */
export function extractFormulaReferences(formula: string): FormulaRefSpan[] {
  if (!formula || !formula.startsWith('=')) return [];

  const spans: FormulaRefSpan[] = [];
  const colorByKey = new Map<string, string>();
  let colorCursor = 0;

  // Match either string literals (skipped) OR sheet-qualified/plain range or single cell refs
  const pattern =
    /"(?:""|[^"])*"|((?:'(?:''|[^'])+'!|[A-Za-z0-9_]+!)?\$?[A-Za-z]{1,3}\$?[1-9]\d*(?::(?:'(?:''|[^'])+'!|[A-Za-z0-9_]+!)?\$?[A-Za-z]{1,3}\$?[1-9]\d*)?)/g;

  let m: RegExpExecArray | null;
  while ((m = pattern.exec(formula)) !== null) {
    const token = m[1];
    if (!token) continue; // String literal skipped

    const startIdx = m.index;
    const endIdx = startIdx + token.length;

    // Avoid matching function names immediately followed by "(" or identifiers glued to letters
    const prev = startIdx > 0 ? formula[startIdx - 1] : '';
    const next = endIdx < formula.length ? formula[endIdx] : '';
    if (next === '(') continue;
    if (/[A-Za-z0-9_.]/.test(prev) && !token.includes('!')) continue;
    if (/[A-Za-z0-9_]/.test(next)) continue;

    let r1 = 0;
    let c1 = 0;
    let r2 = 0;
    let c2 = 0;
    let sheetName: string | undefined;

    if (token.includes(':')) {
      const range = parseRange(token);
      if (!range) continue;
      r1 = range.r1;
      c1 = range.c1;
      r2 = range.r2;
      c2 = range.c2;
      sheetName = range.sheetName;
    } else {
      const addr = parseCellAddress(token);
      if (!addr) continue;
      r1 = addr.row;
      c1 = addr.col;
      r2 = addr.row;
      c2 = addr.col;
      sheetName = addr.sheetName;
    }

    const normKey = `${sheetName ?? ''}|${r1}:${c1}:${r2}:${c2}`;
    let color = colorByKey.get(normKey);
    if (!color) {
      color = FORMULA_REF_COLORS[colorCursor % FORMULA_REF_COLORS.length];
      colorCursor++;
      colorByKey.set(normKey, color);
    }

    spans.push({ token, sheetName, r1, c1, r2, c2, color, startIdx, endIdx });
  }

  return spans;
}

const MONTH_LISTS: string[][] = [
  ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
  ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'],
  ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'],
];

function matchSequenceIndex(value: string): { list: string[]; idx: number; isUpper: boolean; isLower: boolean } | null {
  const trimmed = value.trim();
  const lower = trimmed.toLowerCase();
  for (const list of MONTH_LISTS) {
    const idx = list.findIndex((item) => item.toLowerCase() === lower);
    if (idx !== -1) {
      return {
        list,
        idx,
        isUpper: trimmed === trimmed.toUpperCase() && trimmed.length > 1,
        isLower: trimmed === trimmed.toLowerCase(),
      };
    }
  }
  return null;
}

function applyCase(template: string, ref: { isUpper: boolean; isLower: boolean }): string {
  if (ref.isUpper) return template.toUpperCase();
  if (ref.isLower) return template.toLowerCase();
  return template;
}

/**
 * Generates an auto-filled sequence of cell raw strings given a source series
 * (1 or more cells along the fill direction) and the target step offset.
 * - Formulas shift relative references while preserving `$` anchors.
 * - Multi-cell numeric progressions extrapolate linear step (e.g. 10, 20 -> 30, 40).
 * - Single numbers repeat unless `stepSeries` is requested (or increment labels like "Q1" -> "Q2").
 * - Months and weekdays cycle in English or German.
 */
export function generateAutoFillValues(
  sourceValues: string[],
  targetCount: number,
  direction: 'down' | 'up' | 'right' | 'left',
  shiftAxis: 'row' | 'col',
  options?: { sourceIndexStart?: number }
): string[] {
  const len = sourceValues.length;
  if (len === 0 || targetCount <= 0) return [];

  const sign = direction === 'down' || direction === 'right' ? 1 : -1;
  const out: string[] = [];

  // Check if all source values are pure numbers and len >= 2 -> linear regression / step
  const numericVals = sourceValues.map((v) => {
    const t = v.trim();
    if (t === '' || t.startsWith('=')) return NaN;
    const n = Number(t);
    return Number.isFinite(n) ? n : NaN;
  });
  const allNumeric = len >= 2 && numericVals.every((n) => Number.isFinite(n));
  if (allNumeric) {
    const step = numericVals[len - 1] - numericVals[len - 2];
    const consistent = numericVals.every((v, i) => i === 0 || Math.abs(v - numericVals[i - 1] - step) < 1e-9);
    if (consistent) {
      for (let k = 1; k <= targetCount; k++) {
        const next = sign > 0 ? numericVals[len - 1] + step * k : numericVals[0] - step * k;
        out.push(String(Math.round(next * 1e10) / 1e10));
      }
      return out;
    }
  }

  // Single quarter/label pattern e.g. "Q1" -> "Q2", "Item 3" -> "Item 4"
  if (len === 1 && !sourceValues[0].startsWith('=')) {
    const single = sourceValues[0];
    const seqMatch = matchSequenceIndex(single);
    if (seqMatch) {
      for (let k = 1; k <= targetCount; k++) {
        const nextIdx = (seqMatch.idx + sign * k + seqMatch.list.length * 100) % seqMatch.list.length;
        out.push(applyCase(seqMatch.list[nextIdx], seqMatch));
      }
      return out;
    }
    const labelMatch = /^(.*?)(\d+)([^0-9]*)$/.exec(single);
    if (labelMatch && labelMatch[1].trim().length > 0 && !/^-?\d/.test(single.trim())) {
      const prefix = labelMatch[1];
      const num = parseInt(labelMatch[2], 10);
      const suffix = labelMatch[3];
      for (let k = 1; k <= targetCount; k++) {
        const nextNum = Math.max(0, num + sign * k);
        out.push(`${prefix}${nextNum}${suffix}`);
      }
      return out;
    }
  }

  // Multi-cell month/weekday sequence
  if (len >= 2) {
    const firstSeq = matchSequenceIndex(sourceValues[0]);
    if (firstSeq) {
      const matchesSame = sourceValues.every((v) => {
        const m = matchSequenceIndex(v);
        return m && m.list === firstSeq.list;
      });
      if (matchesSame) {
        const secondSeq = matchSequenceIndex(sourceValues[1])!;
        const listLen = firstSeq.list.length;
        const step = (secondSeq.idx - firstSeq.idx + listLen) % listLen;
        const lastSeq = matchSequenceIndex(sourceValues[len - 1])!;
        for (let k = 1; k <= targetCount; k++) {
          const baseIdx = sign > 0 ? lastSeq.idx : firstSeq.idx;
          const nextIdx = (baseIdx + sign * step * k + listLen * 100) % listLen;
          out.push(applyCase(firstSeq.list[nextIdx], firstSeq));
        }
        return out;
      }
    }
  }

  // Default: cycle through source entries and shift formulas relative to their offset
  for (let k = 1; k <= targetCount; k++) {
    const srcIdx = sign > 0 ? (k - 1) % len : ((len - (k % len)) % len);
    const val = sourceValues[srcIdx];
    const delta =
      sign > 0
        ? (options?.sourceIndexStart ?? 0) + (len - srcIdx) + (k - 1)
        : -((srcIdx + 1) + (k - 1));
    if (val.startsWith('=')) {
      const dRow = shiftAxis === 'row' ? delta : 0;
      const dCol = shiftAxis === 'col' ? delta : 0;
      out.push(shiftFormulaRefs(val, dRow, dCol));
    } else {
      out.push(val);
    }
  }

  return out;
}
