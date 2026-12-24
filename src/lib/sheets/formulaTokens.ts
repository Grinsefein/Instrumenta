import { colToLetter, letterToCol } from './formulaEngine';

export interface SheetAxisIndex {
  id: string;
  name: string;
  rowIds: string[];
  colIds: string[];
  rowIndexById: Map<string, number>;
  colIndexById: Map<string, number>;
}

export interface WorkbookAxisIndex {
  byId: Map<string, SheetAxisIndex>;
  byNameLower: Map<string, SheetAxisIndex>;
}

export function buildSheetAxisIndex(
  id: string,
  name: string,
  rowIds: string[],
  colIds: string[]
): SheetAxisIndex {
  const rowIndexById = new Map<string, number>();
  for (let i = 0; i < rowIds.length; i++) rowIndexById.set(rowIds[i], i);
  const colIndexById = new Map<string, number>();
  for (let i = 0; i < colIds.length; i++) colIndexById.set(colIds[i], i);
  return { id, name, rowIds, colIds, rowIndexById, colIndexById };
}

export function buildWorkbookAxisIndex(sheets: SheetAxisIndex[]): WorkbookAxisIndex {
  const byId = new Map<string, SheetAxisIndex>();
  const byNameLower = new Map<string, SheetAxisIndex>();
  for (const sh of sheets) {
    byId.set(sh.id, sh);
    byNameLower.set(sh.name.toLowerCase(), sh);
  }
  return { byId, byNameLower };
}

const TOKEN_PREFIX = '@{';

/** Returns true if a formula string contains internal rowId/colId reference tokens. */
export function hasFormulaTokens(formula: string): boolean {
  return formula.startsWith('=') && formula.includes(TOKEN_PREFIX);
}

function unquoteSheetName(raw: string): string {
  const stripped = raw.replace(/!$/, '');
  if (stripped.startsWith("'") && stripped.endsWith("'")) {
    return stripped.slice(1, -1).replace(/''/g, "'");
  }
  return stripped;
}

function formatSheetPrefixForA1(sheetName: string): string {
  if (/^[A-Za-z0-9_]+$/.test(sheetName)) return `${sheetName}!`;
  return `'${sheetName.replace(/'/g, "''")}'!`;
}

/**
 * Compiles a display formula in A1 notation into stable internal tokens referencing
 * `${sheetId}!${$?colId},${$?rowId}` (or `${$?colId},${$?rowId}` for the same sheet).
 * String literals and function names are preserved verbatim.
 */
export function compileFormulaToTokens(
  formula: string,
  workbook: WorkbookAxisIndex,
  activeSheetId: string
): string {
  if (!formula || !formula.startsWith('=')) return formula;
  const activeAxis = workbook.byId.get(activeSheetId);
  if (!activeAxis) return formula;

  // Match string literals (group 0, preserved) OR cell/range refs with optional sheet prefix
  const pattern =
    /"(?:""|[^"])*"|((?:'(?:''|[^'])+'!|[A-Za-z0-9_]+!)?(\$?)([A-Za-z]{1,3})(\$?)([1-9]\d*)(?::((?:'(?:''|[^'])+'!|[A-Za-z0-9_]+!)?)(\$?)([A-Za-z]{1,3})(\$?)([1-9]\d*))?)/g;

  const encodeSingle = (
    explicitSheetRaw: string | undefined,
    fallbackSheetAxis: SheetAxisIndex,
    absCol: string,
    colStr: string,
    absRow: string,
    rowStr: string
  ): { token: string; targetAxis: SheetAxisIndex } | null => {
    let targetAxis = fallbackSheetAxis;
    let includeSheet = false;
    if (explicitSheetRaw) {
      const targetName = unquoteSheetName(explicitSheetRaw);
      const found = workbook.byNameLower.get(targetName.toLowerCase());
      if (!found) return null; // leave unknown sheet refs untouched so FormulaEngine reports #REF!
      targetAxis = found;
      includeSheet = found.id !== activeSheetId;
    } else if (fallbackSheetAxis.id !== activeSheetId) {
      includeSheet = true;
    }

    const colIdx = letterToCol(colStr);
    const rowIdx = parseInt(rowStr, 10) - 1;
    if (colIdx < 0 || rowIdx < 0) return null;
    const colId = targetAxis.colIds[colIdx];
    const rowId = targetAxis.rowIds[rowIdx];
    if (!colId || !rowId) return null;

    const prefix = includeSheet ? `${targetAxis.id}!` : '';
    return {
      token: `@{${prefix}${absCol}${colId},${absRow}${rowId}}`,
      targetAxis,
    };
  };

  // Use exec loop so we can inspect surrounding characters (skip function names, identifiers, etc.)
  let out = '';
  let lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(formula)) !== null) {
    out += formula.slice(lastIndex, m.index);
    const fullMatch = m[0];
    const captured = m[1];
    if (!captured) {
      // String literal — keep verbatim
      out += fullMatch;
      lastIndex = m.index + fullMatch.length;
      continue;
    }

    const startIdx = m.index;
    const endIdx = startIdx + fullMatch.length;
    const prev = startIdx > 0 ? formula[startIdx - 1] : '';
    const next = endIdx < formula.length ? formula[endIdx] : '';

    // Skip function names like LOG10( or identifiers glued to letters/digits/dots
    if (next === '(' || /[A-Za-z0-9_]/.test(next)) {
      out += fullMatch;
      lastIndex = endIdx;
      continue;
    }

    const hasSheetPrefix = /^('(?:''|[^'])+'!|[A-Za-z0-9_]+!)/.exec(captured);
    const sheetRaw = hasSheetPrefix ? hasSheetPrefix[1] : undefined;
    if (/[A-Za-z0-9_.]/.test(prev) && !sheetRaw) {
      out += fullMatch;
      lastIndex = endIdx;
      continue;
    }
    // Skip if already inside an internal token @{...}
    if (prev === '{' || prev === ',') {
      out += fullMatch;
      lastIndex = endIdx;
      continue;
    }

    const absCol1 = m[2];
    const col1 = m[3];
    const absRow1 = m[4];
    const row1 = m[5];
    const rangeEndSheetRaw = m[6];
    const absCol2 = m[7];
    const col2 = m[8];
    const absRow2 = m[9];
    const row2 = m[10];

    const first = encodeSingle(sheetRaw, activeAxis, absCol1, col1, absRow1, row1);
    if (!first) {
      out += fullMatch;
      lastIndex = endIdx;
      continue;
    }

    if (col2 && row2) {
      const second = encodeSingle(
        rangeEndSheetRaw || undefined,
        first.targetAxis,
        absCol2,
        col2,
        absRow2,
        row2
      );
      if (!second) {
        out += fullMatch;
        lastIndex = endIdx;
        continue;
      }
      out += `${first.token}:${second.token}`;
    } else {
      out += first.token;
    }
    lastIndex = endIdx;
  }
  out += formula.slice(lastIndex);
  return out;
}

const INTERNAL_TOKEN_RE = /"(?:""|[^"])*"|@\{(?:([^!{},]+)!)?(\$?)([^,{}$]+),(\$?)([^,{}$]+)\}/g;

/**
 * Decompiles internal stable-ID tokens back into live A1 notation using the current
 * CRDT row/col list order and sheet names. Missing/deleted targets become `#REF!`.
 */
export function decompileFormulaToA1(
  formula: string,
  workbook: WorkbookAxisIndex,
  activeSheetId: string
): string {
  if (!formula || !formula.startsWith('=') || !formula.includes(TOKEN_PREFIX)) {
    return formula;
  }
  const activeAxis = workbook.byId.get(activeSheetId);

  // Track if a range endpoint emitted a sheet prefix so `Sheet2!A1:B5` doesn't duplicate `Sheet2!A1:Sheet2!B5`
  const rangesNormalized = formula.replace(
    /"(?:""|[^"])*"|(@\{(?:([^!{},]+)!)?(\$?)([^,{}$]+),(\$?)([^,{}$]+)\}):(@\{(?:([^!{},]+)!)?(\$?)([^,{}$]+),(\$?)([^,{}$]+)\})/g,
    (
      match,
      _startFull: string,
      sId1: string | undefined,
      absC1: string,
      cId1: string,
      absR1: string,
      rId1: string,
      _endFull: string,
      sId2: string | undefined,
      absC2: string,
      cId2: string,
      absR2: string,
      rId2: string
    ) => {
      if (match.startsWith('"')) return match;
      const axis1 = sId1 ? workbook.byId.get(sId1) : activeAxis;
      const axis2 = sId2 ? workbook.byId.get(sId2) : axis1;
      if (!axis1 || !axis2) return '#REF!';

      const cIdx1 = axis1.colIndexById.get(cId1);
      const rIdx1 = axis1.rowIndexById.get(rId1);
      const cIdx2 = axis2.colIndexById.get(cId2);
      const rIdx2 = axis2.rowIndexById.get(rId2);
      if (cIdx1 === undefined || rIdx1 === undefined || cIdx2 === undefined || rIdx2 === undefined) {
        return '#REF!';
      }

      const prefix = axis1.id !== activeSheetId ? formatSheetPrefixForA1(axis1.name) : '';
      const a1Start = `${prefix}${absC1}${colToLetter(cIdx1)}${absR1}${rIdx1 + 1}`;
      const a1End = `${absC2}${colToLetter(cIdx2)}${absR2}${rIdx2 + 1}`;
      return `${a1Start}:${a1End}`;
    }
  );

  return rangesNormalized.replace(
    INTERNAL_TOKEN_RE,
    (
      match,
      sheetId: string | undefined,
      absCol: string,
      colId: string,
      absRow: string,
      rowId: string
    ) => {
      if (match.startsWith('"')) return match;
      const axis = sheetId ? workbook.byId.get(sheetId) : activeAxis;
      if (!axis) return '#REF!';
      const cIdx = axis.colIndexById.get(colId);
      const rIdx = axis.rowIndexById.get(rowId);
      if (cIdx === undefined || rIdx === undefined) return '#REF!';
      const prefix = axis.id !== activeSheetId ? formatSheetPrefixForA1(axis.name) : '';
      return `${prefix}${absCol}${colToLetter(cIdx)}${absRow}${rIdx + 1}`;
    }
  );
}

/**
 * Adjusts range endpoints inside a formula token string when a user explicitly deletes
 * a row or column so ranges like `SUM(B2:B5)` contract to `SUM(B2:B4)` instead of `#REF!`
 * when an edge row is deleted (while single-cell refs to the deleted row become `#REF!`).
 */
export function adjustRangeTokensForDelete(
  formula: string,
  targetSheetId: string,
  activeSheetId: string,
  axis: 'row' | 'col',
  deletedId: string,
  orderBeforeDelete: string[]
): string {
  if (!formula.startsWith('=') || !formula.includes(TOKEN_PREFIX)) return formula;
  const delIdx = orderBeforeDelete.indexOf(deletedId);
  if (delIdx === -1) return formula;

  return formula.replace(
    /"(?:""|[^"])*"|@\{(?:([^!{},]+)!)?(\$?)([^,{}$]+),(\$?)([^,{}$]+)\}:@\{(?:([^!{},]+)!)?(\$?)([^,{}$]+),(\$?)([^,{}$]+)\}/g,
    (
      match,
      sId1: string | undefined,
      absC1: string,
      cId1: string,
      absR1: string,
      rId1: string,
      sId2: string | undefined,
      absC2: string,
      cId2: string,
      absR2: string,
      rId2: string
    ) => {
      if (match.startsWith('"')) return match;
      const effSheet1 = sId1 ?? activeSheetId;
      const effSheet2 = sId2 ?? effSheet1;
      if (effSheet1 !== targetSheetId || effSheet2 !== targetSheetId) return match;

      const id1 = axis === 'row' ? rId1 : cId1;
      const id2 = axis === 'row' ? rId2 : cId2;
      if (id1 !== deletedId && id2 !== deletedId) return match;

      const idx1 = orderBeforeDelete.indexOf(id1);
      const idx2 = orderBeforeDelete.indexOf(id2);
      if (idx1 === -1 || idx2 === -1) return match;

      const lo = Math.min(idx1, idx2);
      const hi = Math.max(idx1, idx2);
      if (lo === hi) {
        // Entire single-row or single-col range deleted
        return '#REF!';
      }

      const newStartIdx = lo === delIdx ? lo + 1 : lo;
      const newEndIdx = hi === delIdx ? hi - 1 : hi;
      if (newStartIdx > newEndIdx) return '#REF!';

      const newStartId = orderBeforeDelete[newStartIdx];
      const newEndId = orderBeforeDelete[newEndIdx];

      const p1 = sId1 ? `${sId1}!` : '';
      const p2 = sId2 ? `${sId2}!` : '';
      if (axis === 'row') {
        const nr1 = idx1 <= idx2 ? newStartId : newEndId;
        const nr2 = idx1 <= idx2 ? newEndId : newStartId;
        return `@{${p1}${absC1}${cId1},${absR1}${nr1}}:@{${p2}${absC2}${cId2},${absR2}${nr2}}`;
      }
      const nc1 = idx1 <= idx2 ? newStartId : newEndId;
      const nc2 = idx1 <= idx2 ? newEndId : newStartId;
      return `@{${p1}${absC1}${nc1},${absR1}${rId1}}:@{${p2}${absC2}${nc2},${absR2}${rId2}}`;
    }
  );
}

/**
 * Extracts all unique referenced row/col IDs from a tokenized formula.
 */
export function extractTokenReferences(
  formula: string,
  activeSheetId: string
): { sheetId: string; colId: string; rowId: string; absCol: boolean; absRow: boolean }[] {
  if (!formula.startsWith('=') || !formula.includes(TOKEN_PREFIX)) return [];
  const refs: { sheetId: string; colId: string; rowId: string; absCol: boolean; absRow: boolean }[] = [];
  const re = new RegExp(INTERNAL_TOKEN_RE.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(formula)) !== null) {
    if (m[0].startsWith('"')) continue;
    refs.push({
      sheetId: m[1] || activeSheetId,
      absCol: m[2] === '$',
      colId: m[3],
      absRow: m[4] === '$',
      rowId: m[5],
    });
  }
  return refs;
}
