import type { ConditionalRule, FilterView, PivotAggKind, PivotTableConfig, SheetSlicer } from '../types';

export interface PivotTableResult {
  headers: string[];
  rows: (string | number)[][];
  totalsRow: (string | number)[];
  grandTotal: number;
}

function aggregateNumbers(values: number[], agg: PivotAggKind): number {
  if (agg === 'count') return values.length;
  if (values.length === 0) return 0;
  if (agg === 'sum') return Number(values.reduce((a, b) => a + b, 0).toPrecision(15));
  if (agg === 'average') return Number((values.reduce((a, b) => a + b, 0) / values.length).toPrecision(15));
  if (agg === 'min') return Math.min(...values);
  return Math.max(...values);
}

/**
 * Computes a pivot table matrix from a 2D array where row 0 is the header row.
 */
export function computePivotTable(
  data: string[][],
  config: Pick<PivotTableConfig, 'rowCol' | 'colCol' | 'valueCol' | 'agg'>,
): PivotTableResult {
  if (data.length <= 1) {
    return { headers: ['Row Label', 'Value'], rows: [], totalsRow: ['Grand Total', 0], grandTotal: 0 };
  }
  const header = data[0];
  const rowLabelHeader = header[config.rowCol] || `Col ${config.rowCol + 1}`;
  const valHeader = `${config.agg.toUpperCase()} of ${header[config.valueCol] || `Col ${config.valueCol + 1}`}`;

  const colFieldIdx = config.colCol !== undefined && config.colCol >= 0 ? config.colCol : -1;
  const colKeysSet = new Set<string>();
  const rowKeysSet = new Set<string>();
  const buckets = new Map<string, number[]>();
  const rawCounts = new Map<string, number>();

  for (let r = 1; r < data.length; r++) {
    const rec = data[r];
    if (!rec || rec.every((c) => c === '' || c === undefined)) continue;
    const rk = String(rec[config.rowCol] ?? '(Blank)').trim() || '(Blank)';
    const ck = colFieldIdx >= 0 ? (String(rec[colFieldIdx] ?? '(Blank)').trim() || '(Blank)') : valHeader;
    rowKeysSet.add(rk);
    colKeysSet.add(ck);
    const key = `${rk}\u0000${ck}`;
    rawCounts.set(key, (rawCounts.get(key) ?? 0) + 1);
    const rawVal = String(rec[config.valueCol] ?? '').replace(/[$,€£\s]/g, '');
    const num = rawVal === '' ? NaN : Number(rawVal);
    if (Number.isFinite(num)) {
      const list = buckets.get(key) ?? [];
      list.push(num);
      buckets.set(key, list);
    } else if (config.agg === 'count') {
      const list = buckets.get(key) ?? [];
      if (rawVal !== '') list.push(1);
      buckets.set(key, list);
    }
  }

  const rowKeys = Array.from(rowKeysSet).sort((a, b) => a.localeCompare(b));
  const colKeys = Array.from(colKeysSet).sort((a, b) => a.localeCompare(b));

  const headers = colFieldIdx >= 0 ? [rowLabelHeader, ...colKeys, 'Total'] : [rowLabelHeader, valHeader];
  const colTotals = colKeys.map(() => [] as number[]);
  const rows: (string | number)[][] = [];
  const allVals: number[] = [];

  for (const rk of rowKeys) {
    const rowOut: (string | number)[] = [rk];
    const rowVals: number[] = [];
    for (let ci = 0; ci < colKeys.length; ci++) {
      const ck = colKeys[ci];
      const vals = buckets.get(`${rk}\u0000${ck}`) ?? [];
      const aggVal = config.agg === 'count' ? (rawCounts.get(`${rk}\u0000${ck}`) ?? 0) : aggregateNumbers(vals, config.agg);
      rowOut.push(aggVal);
      if (config.agg === 'count') {
        rowVals.push(aggVal);
        colTotals[ci].push(aggVal);
        allVals.push(aggVal);
      } else {
        rowVals.push(...vals);
        colTotals[ci].push(...vals);
        allVals.push(...vals);
      }
    }
    if (colFieldIdx >= 0) {
      rowOut.push(
        config.agg === 'count'
          ? rowVals.reduce((a, b) => a + b, 0)
          : aggregateNumbers(rowVals, config.agg),
      );
    }
    rows.push(rowOut);
  }

  const grandTotal =
    config.agg === 'count'
      ? allVals.reduce((a, b) => a + b, 0)
      : aggregateNumbers(allVals, config.agg);

  const totalsRow: (string | number)[] = ['Grand Total'];
  for (let ci = 0; ci < colKeys.length; ci++) {
    totalsRow.push(
      config.agg === 'count'
        ? colTotals[ci].reduce((a, b) => a + b, 0)
        : aggregateNumbers(colTotals[ci], config.agg),
    );
  }
  if (colFieldIdx >= 0) totalsRow.push(grandTotal);

  return { headers, rows, totalsRow, grandTotal };
}

export interface HistogramBin {
  label: string;
  min: number;
  max: number;
  count: number;
}

export interface FrequencyEntry {
  value: string;
  count: number;
}

export interface ColumnStatsResult {
  totalRows: number;
  nonEmptyCount: number;
  emptyCount: number;
  uniqueCount: number;
  numericCount: number;
  sum: number | null;
  avg: number | null;
  min: number | null;
  max: number | null;
  median: number | null;
  histogram: HistogramBin[];
  frequencies: FrequencyEntry[];
}

export function computeColumnStats(values: string[], binCount = 8): ColumnStatsResult {
  const totalRows = values.length;
  const nonEmpty = values.map((v) => v.trim()).filter(Boolean);
  const emptyCount = totalRows - nonEmpty.length;
  const uniqueMap = new Map<string, number>();
  const nums: number[] = [];

  for (const v of nonEmpty) {
    uniqueMap.set(v, (uniqueMap.get(v) ?? 0) + 1);
    const cleaned = v.replace(/[$,€£%\s]/g, '');
    if (cleaned !== '' && /^-?\d+(\.\d+)?$/.test(cleaned)) {
      const n = Number(cleaned);
      if (Number.isFinite(n)) nums.push(n);
    }
  }

  let sum: number | null = null;
  let avg: number | null = null;
  let min: number | null = null;
  let max: number | null = null;
  let median: number | null = null;
  const histogram: HistogramBin[] = [];

  if (nums.length > 0) {
    nums.sort((a, b) => a - b);
    sum = Number(nums.reduce((a, b) => a + b, 0).toPrecision(15));
    avg = Number((sum / nums.length).toPrecision(15));
    min = nums[0];
    max = nums[nums.length - 1];
    const mid = Math.floor(nums.length / 2);
    median = nums.length % 2 === 1 ? nums[mid] : Number(((nums[mid - 1] + nums[mid]) / 2).toPrecision(15));

    const bins = Math.max(1, Math.min(binCount, nums.length));
    if (max === min) {
      histogram.push({ label: String(min), min, max, count: nums.length });
    } else {
      const step = (max - min) / bins;
      for (let i = 0; i < bins; i++) {
        const bMin = min + i * step;
        const bMax = i === bins - 1 ? max : min + (i + 1) * step;
        histogram.push({
          label: `${Number(bMin.toFixed(1))}–${Number(bMax.toFixed(1))}`,
          min: bMin,
          max: bMax,
          count: 0,
        });
      }
      for (const n of nums) {
        const idx = Math.min(bins - 1, Math.floor((n - min) / step));
        histogram[idx].count++;
      }
    }
  }

  const frequencies = Array.from(uniqueMap.entries())
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
    .slice(0, 15);

  return {
    totalRows,
    nonEmptyCount: nonEmpty.length,
    emptyCount,
    uniqueCount: uniqueMap.size,
    numericCount: nums.length,
    sum,
    avg,
    min,
    max,
    median,
    histogram,
    frequencies,
  };
}

/**
 * Returns a Set of row indices (0-based) that should be hidden by the user's
 * active private FilterView and/or active Slicers.
 */
export function computeHiddenRows(
  rowCount: number,
  getCellDisplay: (row: number, col: number) => string,
  filterView: FilterView | null,
  slicers: SheetSlicer[],
  headerRows = 1,
): Set<number> {
  const hidden = new Set<number>();
  const activeCriteria = filterView?.criteria ?? [];
  const hiddenValueEntries = Object.entries(filterView?.hiddenValues ?? {});
  const activeSlicers = slicers.filter((s) => s.selectedValues.length > 0);

  if (activeCriteria.length === 0 && hiddenValueEntries.length === 0 && activeSlicers.length === 0) {
    return hidden;
  }

  for (let r = headerRows; r < rowCount; r++) {
    let rowHasAnyData = false;
    let match = true;

    for (const c of activeCriteria) {
      const val = getCellDisplay(r, c.col);
      if (val !== '') rowHasAnyData = true;
      const lowerVal = val.toLowerCase();
      const lowerTarget = c.value.toLowerCase();
      if (c.operator === 'nonEmpty' && val.trim() === '') match = false;
      else if (c.operator === 'contains' && !lowerVal.includes(lowerTarget)) match = false;
      else if (c.operator === 'eq' && lowerVal !== lowerTarget) match = false;
      else if (c.operator === 'gt') {
        const n = Number(val.replace(/[$,€£%\s]/g, ''));
        const t = Number(c.value);
        if (!Number.isFinite(n) || !Number.isFinite(t) || !(n > t)) match = false;
      } else if (c.operator === 'lt') {
        const n = Number(val.replace(/[$,€£%\s]/g, ''));
        const t = Number(c.value);
        if (!Number.isFinite(n) || !Number.isFinite(t) || !(n < t)) match = false;
      }
      if (!match) break;
    }

    if (match) {
      for (const [colStr, blocked] of hiddenValueEntries) {
        if (!blocked || blocked.length === 0) continue;
        const val = getCellDisplay(r, Number(colStr));
        if (val !== '') rowHasAnyData = true;
        if (blocked.includes(val)) {
          match = false;
          break;
        }
      }
    }

    if (match) {
      for (const slicer of activeSlicers) {
        const val = getCellDisplay(r, slicer.col);
        if (val !== '') rowHasAnyData = true;
        if (!slicer.selectedValues.includes(val)) {
          match = false;
          break;
        }
      }
    }

    // Leave completely blank trailing rows hidden only if a criterion explicitly excludes them
    if (!match && (rowHasAnyData || activeCriteria.length > 0 || activeSlicers.length > 0)) {
      hidden.add(r);
    }
  }

  return hidden;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [255, 255, 255];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (x: number) => Math.max(0, Math.min(255, Math.round(x)));
  return `#${((1 << 24) + (clamp(r) << 16) + (clamp(g) << 8) + clamp(b)).toString(16).slice(1)}`;
}

function lerpColor(a: string, b: string, t: number): string {
  const [r1, g1, b1] = parseHexRgb(a);
  const [r2, g2, b2] = parseHexRgb(b);
  const k = Math.max(0, Math.min(1, t));
  return rgbToHex(r1 + (r2 - r1) * k, g1 + (g2 - g1) * k, b1 + (b2 - b1) * k);
}

/**
 * Resolves a smooth 2-color or 3-color gradient background color for color-scale conditional formatting.
 */
export function resolveColorScaleBg(
  value: number,
  rule: Pick<ConditionalRule, 'minColor' | 'midColor' | 'maxColor'>,
  min: number,
  max: number,
): string {
  const minC = rule.minColor || '#FEE2E2';
  const maxC = rule.maxColor || '#BBF7D0';
  if (!Number.isFinite(value) || max <= min) return minC;
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  if (rule.midColor) {
    if (t <= 0.5) return lerpColor(minC, rule.midColor, t * 2);
    return lerpColor(rule.midColor, maxC, (t - 0.5) * 2);
  }
  return lerpColor(minC, maxC, t);
}

export function pickReadableTextColor(bgHex: string): string {
  const [r, g, b] = parseHexRgb(bgHex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.58 ? '#1F1F1F' : '#FFFFFF';
}
