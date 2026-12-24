import { parseRange, toNumber } from './formulaEngine';
import type {
  AlternatingColorBand,
  CellStyle,
  ConditionalRule,
} from '../types';

export interface ResolvedBandBounds {
  band: AlternatingColorBand;
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export interface SheetStyleLayers {
  defaultStyle?: CellStyle;
  alternatingBands?: AlternatingColorBand[];
  colStyles?: Record<string, CellStyle>; // keyed by colId
  rowStyles?: Record<string, CellStyle>; // keyed by rowId
}

/**
 * Merges an override style layer on top of a base style, merging nested `borders`
 * side-by-side and skipping `undefined` override values.
 */
export function mergeStyleLayer(base: CellStyle, override: CellStyle | undefined): CellStyle {
  if (!override) return base;
  const out: CellStyle = { ...base };
  for (const [k, v] of Object.entries(override) as [keyof CellStyle, CellStyle[keyof CellStyle]][]) {
    if (v === undefined) continue;
    if (k === 'borders' && v && typeof v === 'object') {
      out.borders = { ...(out.borders ?? {}), ...(v as CellStyle['borders']) };
    } else {
      (out as Record<string, unknown>)[k] = v;
    }
  }
  return out;
}

/**
 * Strips specified keys from a CellStyle object and returns `undefined` if no keys remain.
 */
export function stripStyleKeys(
  style: CellStyle | undefined,
  keys: (keyof CellStyle)[]
): CellStyle | undefined {
  if (!style) return undefined;
  const copy: Record<string, unknown> = { ...style };
  for (const k of keys) delete copy[k];
  for (const [k, v] of Object.entries(copy)) {
    if (v === undefined) delete copy[k];
  }
  return Object.keys(copy).length > 0 ? (copy as CellStyle) : undefined;
}

/**
 * Strips redundant false/undefined default flags from sparse cell styles so
 * legacy seeded cells don't unintentionally mask column/row style inheritance.
 */
export function stripRedundantStyleDefaults(style: CellStyle | undefined): CellStyle | undefined {
  if (!style) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(style)) {
    if (v === undefined) continue;
    if ((k === 'bold' || k === 'italic' || k === 'underline' || k === 'strike' || k === 'border' || k === 'wrap' || k === 'checkbox') && v === false) {
      continue;
    }
    if (k === 'rotation' && v === 0) continue;
    if (k === 'format' && v === 'general') continue;
    out[k] = v;
  }
  return Object.keys(out).length > 0 ? (out as CellStyle) : undefined;
}

/**
 * Resolves an AlternatingColorBand's current row/col bounds using stable IDs when
 * present, falling back to its A1 `range` string.
 */
export function resolveAlternatingBandBounds(
  band: AlternatingColorBand,
  rowIndexById?: Map<string, number>,
  colIndexById?: Map<string, number>
): ResolvedBandBounds | null {
  if (band.r1Id && band.c1Id && band.r2Id && band.c2Id && rowIndexById && colIndexById) {
    const rA = rowIndexById.get(band.r1Id);
    const rB = rowIndexById.get(band.r2Id);
    const cA = colIndexById.get(band.c1Id);
    const cB = colIndexById.get(band.c2Id);
    if (rA !== undefined && rB !== undefined && cA !== undefined && cB !== undefined) {
      return {
        band,
        r1: Math.min(rA, rB),
        c1: Math.min(cA, cB),
        r2: Math.max(rA, rB),
        c2: Math.max(cA, cB),
      };
    }
    return null;
  }
  if (band.range) {
    const parsed = parseRange(band.range.includes(':') ? band.range : `${band.range}:${band.range}`);
    if (parsed) {
      return { band, r1: parsed.r1, c1: parsed.c1, r2: parsed.r2, c2: parsed.c2 };
    }
  }
  return null;
}

export function resolveConditionalRulesBounds(
  rules: ConditionalRule[] | undefined,
  rowIndexById?: Map<string, number>,
  colIndexById?: Map<string, number>
): { rule: ConditionalRule; r1: number; c1: number; r2: number; c2: number }[] {
  if (!rules || rules.length === 0) return [];
  const out: { rule: ConditionalRule; r1: number; c1: number; r2: number; c2: number }[] = [];
  for (const rule of rules) {
    if (rule.r1Id && rule.c1Id && rule.r2Id && rule.c2Id && rowIndexById && colIndexById) {
      const rA = rowIndexById.get(rule.r1Id);
      const rB = rowIndexById.get(rule.r2Id);
      const cA = colIndexById.get(rule.c1Id);
      const cB = colIndexById.get(rule.c2Id);
      if (rA !== undefined && rB !== undefined && cA !== undefined && cB !== undefined) {
        out.push({ rule, r1: Math.min(rA, rB), c1: Math.min(cA, cB), r2: Math.max(rA, rB), c2: Math.max(cA, cB) });
        continue;
      }
      continue;
    }
    const rng = parseRange(rule.range.includes(':') ? rule.range : `${rule.range}:${rule.range}`);
    if (rng) {
      out.push({ rule, r1: rng.r1, c1: rng.c1, r2: rng.r2, c2: rng.c2 });
    }
  }
  return out;
}

/**
 * Evaluates alternating color band styling for a cell coordinate in O(bands).
 */
export function getAlternatingBandStyle(
  r: number,
  c: number,
  bands: ResolvedBandBounds[]
): CellStyle | undefined {
  for (let i = bands.length - 1; i >= 0; i--) {
    const { band, r1, c1, r2, c2 } = bands[i];
    if (r < r1 || r > r2 || c < c1 || c > c2) continue;
    if (r === r1 && (band.headerBg || band.headerColor || band.headerBold !== undefined)) {
      return {
        bg: band.headerBg,
        color: band.headerColor,
        bold: band.headerBold,
      };
    }
    if (r === r2 && r2 > r1 && (band.footerBg || band.footerBold !== undefined)) {
      return {
        bg: band.footerBg,
        bold: band.footerBold,
      };
    }
    const offset = r - r1;
    const bg = offset % 2 === 1 ? (band.oddBg ?? '#F8FAFD') : (band.evenBg ?? '#FFFFFF');
    return { bg };
  }
  return undefined;
}

/**
 * Evaluates conditional formatting rules for a cell given its evaluated value.
 */
export function getConditionalFormattingStyle(
  r: number,
  c: number,
  evaluated: unknown,
  resolvedRules: { rule: ConditionalRule; r1: number; c1: number; r2: number; c2: number }[]
): { bg?: string; color?: string } | undefined {
  for (const { rule, r1, c1, r2, c2 } of resolvedRules) {
    if (r < r1 || r > r2 || c < c1 || c > c2) continue;
    const num = typeof evaluated === 'number' ? evaluated : toNumber(String(evaluated ?? ''));
    const target = Number(rule.value);
    let matched = false;
    if (rule.operator === 'lt' && Number.isFinite(num) && num < target) matched = true;
    if (rule.operator === 'gt' && Number.isFinite(num) && num > target) matched = true;
    if (rule.operator === 'eq' && String(evaluated ?? '').toLowerCase() === rule.value.toLowerCase()) matched = true;
    if (rule.operator === 'contains' && String(evaluated ?? '').toLowerCase().includes(rule.value.toLowerCase())) matched = true;
    if (matched) return { bg: rule.bg, color: rule.color };
  }
  return undefined;
}

export interface ResolveCellStyleParams {
  row: number;
  col: number;
  rowId?: string;
  colId?: string;
  defaultStyle?: CellStyle;
  resolvedBands?: ResolvedBandBounds[];
  colStyles?: Record<string, CellStyle>;
  rowStyles?: Record<string, CellStyle>;
  cellStyle?: CellStyle;
  conditionalStyle?: { bg?: string; color?: string };
}

/**
 * Resolves the effective style for a cell using strict O(1) layered sparse precedence:
 * SheetDefault < AlternatingColorBands < ColStyle < RowStyle < CellStyle < ConditionalFormatting
 */
export function resolveCellStyle(params: ResolveCellStyleParams): CellStyle {
  let result: CellStyle = {};
  if (params.defaultStyle) {
    result = mergeStyleLayer(result, params.defaultStyle);
  }
  if (params.resolvedBands && params.resolvedBands.length > 0) {
    const bandStyle = getAlternatingBandStyle(params.row, params.col, params.resolvedBands);
    if (bandStyle) result = mergeStyleLayer(result, bandStyle);
  }
  if (params.colId && params.colStyles?.[params.colId]) {
    result = mergeStyleLayer(result, params.colStyles[params.colId]);
  }
  if (params.rowId && params.rowStyles?.[params.rowId]) {
    result = mergeStyleLayer(result, params.rowStyles[params.rowId]);
  }
  if (params.cellStyle) {
    result = mergeStyleLayer(result, params.cellStyle);
  }
  if (params.conditionalStyle) {
    result = mergeStyleLayer(result, params.conditionalStyle);
  }
  return result;
}
