import { colToLetter, letterToCol } from './formulaEngine';
import { roundSig15 } from './numberFormat';

export type QueryCell = number | string | boolean | null;

interface SelectItem {
  agg?: 'SUM' | 'AVG' | 'COUNT' | 'MIN' | 'MAX';
  colIdx: number;
  alias?: string;
}

interface WhereCond {
  colIdx: number;
  op: '=' | '!=' | '<>' | '>' | '>=' | '<' | '<=' | 'CONTAINS' | 'STARTS WITH' | 'ENDS WITH';
  value: string | number;
  isString: boolean;
}

function resolveColIndex(token: string, headers: string[], colOffset = 0): number {
  const trimmed = token.trim();
  if (/^[A-Za-z]+$/.test(trimmed)) {
    const abs = letterToCol(trimmed);
    // Support both absolute sheet letter (A->0) and relative offset
    if (abs >= colOffset && abs - colOffset < headers.length) {
      return abs - colOffset;
    }
    if (abs >= 0 && abs < headers.length) return abs;
  }
  const colN = /^Col(\d+)$/i.exec(trimmed);
  if (colN) return parseInt(colN[1], 10) - 1;
  const hIdx = headers.findIndex((h) => h.trim().toLowerCase() === trimmed.toLowerCase());
  return hIdx;
}

function cellToNum(v: QueryCell): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === null || v === '') return NaN;
  const cleaned = String(v).replace(/[$,€£%\s]/g, '');
  if (cleaned === '') return NaN;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

function cellToStr(v: QueryCell): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return String(v);
}

function parseWhereClause(whereStr: string, headers: string[], colOffset: number): WhereCond[] {
  const parts = whereStr.split(/\s+AND\s+/i);
  const conds: WhereCond[] = [];
  for (const part of parts) {
    const m = /^\s*([A-Za-z0-9_]+)\s*(>=|<=|<>|!=|=|>|<|CONTAINS|STARTS\s+WITH|ENDS\s+WITH)\s*(.+?)\s*$/i.exec(part);
    if (!m) continue;
    const colIdx = resolveColIndex(m[1], headers, colOffset);
    if (colIdx < 0) continue;
    const rawOp = m[2].replace(/\s+/g, ' ').toUpperCase() as WhereCond['op'];
    let rawVal = m[3].trim();
    let isString = false;
    if ((rawVal.startsWith("'") && rawVal.endsWith("'")) || (rawVal.startsWith('"') && rawVal.endsWith('"'))) {
      rawVal = rawVal.slice(1, -1);
      isString = true;
    }
    const num = !isString ? Number(rawVal) : NaN;
    conds.push({
      colIdx,
      op: rawOp,
      value: !isString && Number.isFinite(num) ? num : rawVal,
      isString,
    });
  }
  return conds;
}

function matchesWhere(row: QueryCell[], conds: WhereCond[]): boolean {
  for (const c of conds) {
    const raw = row[c.colIdx] ?? null;
    if (c.op === 'CONTAINS') {
      if (!cellToStr(raw).toLowerCase().includes(String(c.value).toLowerCase())) return false;
      continue;
    }
    if (c.op === 'STARTS WITH') {
      if (!cellToStr(raw).toLowerCase().startsWith(String(c.value).toLowerCase())) return false;
      continue;
    }
    if (c.op === 'ENDS WITH') {
      if (!cellToStr(raw).toLowerCase().endsWith(String(c.value).toLowerCase())) return false;
      continue;
    }
    if (!c.isString && typeof c.value === 'number') {
      const n = cellToNum(raw);
      if (Number.isNaN(n)) return false;
      if (c.op === '=' && n !== c.value) return false;
      if ((c.op === '!=' || c.op === '<>') && n === c.value) return false;
      if (c.op === '>' && !(n > c.value)) return false;
      if (c.op === '>=' && !(n >= c.value)) return false;
      if (c.op === '<' && !(n < c.value)) return false;
      if (c.op === '<=' && !(n <= c.value)) return false;
    } else {
      const ls = cellToStr(raw).toLowerCase();
      const rs = String(c.value).toLowerCase();
      if (c.op === '=' && ls !== rs) return false;
      if ((c.op === '!=' || c.op === '<>') && ls === rs) return false;
      if (c.op === '>' && !(ls > rs)) return false;
      if (c.op === '>=' && !(ls >= rs)) return false;
      if (c.op === '<' && !(ls < rs)) return false;
      if (c.op === '<=' && !(ls <= rs)) return false;
    }
  }
  return true;
}

function aggRows(rows: QueryCell[][], item: SelectItem): QueryCell {
  if (!item.agg) {
    return rows[0]?.[item.colIdx] ?? null;
  }
  if (item.agg === 'COUNT') {
    return rows.filter((r) => r[item.colIdx] !== null && r[item.colIdx] !== '').length;
  }
  const nums = rows.map((r) => cellToNum(r[item.colIdx] ?? null)).filter((n) => Number.isFinite(n));
  if (nums.length === 0) return 0;
  if (item.agg === 'SUM') return roundSig15(nums.reduce((a, b) => a + b, 0));
  if (item.agg === 'AVG') return roundSig15(nums.reduce((a, b) => a + b, 0) / nums.length);
  if (item.agg === 'MIN') return Math.min(...nums);
  return Math.max(...nums);
}

/**
 * Evaluates a Google Sheets QUERY() SQL subset against a 2D table matrix:
 *   SELECT <cols or SUM/AVG/COUNT/MIN/MAX(col)> [WHERE ...] [GROUP BY ...] [ORDER BY ... [ASC|DESC]] [LIMIT n]
 */
export function runQuerySql(
  matrix: QueryCell[][],
  query: string,
  headerRowCount = 1,
  colOffset = 0,
): QueryCell[][] | { error: string } {
  if (!matrix.length) return [];
  const hasHeader = headerRowCount > 0 && matrix.length >= 1;
  const headers = hasHeader
    ? matrix[0].map((v, i) => (cellToStr(v) || colToLetter(colOffset + i)))
    : (matrix[0] ?? []).map((_, i) => colToLetter(colOffset + i));
  const dataRows = hasHeader ? matrix.slice(headerRowCount) : matrix;

  const q = query.trim();
  const clauseRegex = /^(?:SELECT\s+(.+?))?(?:\s+WHERE\s+(.+?))?(?:\s+GROUP\s+BY\s+(.+?))?(?:\s+ORDER\s+BY\s+(.+?))?(?:\s+LIMIT\s+(\d+))?$/i;
  const m = clauseRegex.exec(q);
  if (!m) {
    return { error: 'Invalid QUERY syntax' };
  }

  const [, selectRaw, whereRaw, groupRaw, orderRaw, limitRaw] = m;

  // Parse SELECT list
  const selectItems: SelectItem[] = [];
  const selExpr = (selectRaw ?? '*').trim();
  if (selExpr === '*') {
    for (let i = 0; i < headers.length; i++) {
      selectItems.push({ colIdx: i });
    }
  } else {
    for (const part of selExpr.split(',')) {
      const p = part.trim();
      const aliasSplit = /^(.*?)\s+LABEL\s+['"](.*)['"]$/i.exec(p);
      const expr = aliasSplit ? aliasSplit[1].trim() : p;
      const alias = aliasSplit ? aliasSplit[2] : undefined;
      const aggM = /^(SUM|AVG|COUNT|MIN|MAX)\(\s*([A-Za-z0-9_]+)\s*\)$/i.exec(expr);
      if (aggM) {
        const idx = resolveColIndex(aggM[2], headers, colOffset);
        if (idx < 0) return { error: `Unknown column in QUERY: ${aggM[2]}` };
        selectItems.push({
          agg: aggM[1].toUpperCase() as SelectItem['agg'],
          colIdx: idx,
          alias,
        });
      } else {
        const idx = resolveColIndex(expr, headers, colOffset);
        if (idx < 0) return { error: `Unknown column in QUERY: ${expr}` };
        selectItems.push({ colIdx: idx, alias });
      }
    }
  }

  // Filter rows via WHERE
  const whereConds = whereRaw ? parseWhereClause(whereRaw, headers, colOffset) : [];
  const filtered = whereConds.length > 0 ? dataRows.filter((r) => matchesWhere(r, whereConds)) : dataRows;

  // Output header row
  const outHeader: QueryCell[] = hasHeader
    ? selectItems.map((it) => {
        if (it.alias) return it.alias;
        if (it.agg) return `${it.agg} ${headers[it.colIdx]}`;
        return headers[it.colIdx];
      })
    : [];

  let bodyRows: QueryCell[][] = [];
  const hasAgg = selectItems.some((it) => Boolean(it.agg));

  if (groupRaw || hasAgg) {
    const groupCols = groupRaw
      ? groupRaw
          .split(',')
          .map((g) => resolveColIndex(g, headers, colOffset))
          .filter((i) => i >= 0)
      : [];
    const groups = new Map<string, QueryCell[][]>();
    if (groupCols.length === 0) {
      groups.set('__all__', filtered);
    } else {
      for (const r of filtered) {
        const key = groupCols.map((c) => cellToStr(r[c] ?? null)).join('\u0000');
        const list = groups.get(key) ?? [];
        list.push(r);
        groups.set(key, list);
      }
    }
    for (const grpRows of groups.values()) {
      bodyRows.push(selectItems.map((it) => aggRows(grpRows, it)));
    }
  } else {
    bodyRows = filtered.map((r) => selectItems.map((it) => r[it.colIdx] ?? null));
  }

  // ORDER BY
  if (orderRaw) {
    const ordParts = /^\s*([A-Za-z0-9_() ]+?)(?:\s+(ASC|DESC))?\s*$/i.exec(orderRaw);
    if (ordParts) {
      const targetToken = ordParts[1].trim();
      const desc = ordParts[2]?.toUpperCase() === 'DESC';
      // Find matching output column by header/alias or original col index
      let sortOutIdx = outHeader.findIndex(
        (h) => cellToStr(h).toLowerCase() === targetToken.toLowerCase(),
      );
      if (sortOutIdx < 0) {
        const srcIdx = resolveColIndex(targetToken, headers, colOffset);
        sortOutIdx = selectItems.findIndex((it) => it.colIdx === srcIdx);
      }
      if (sortOutIdx < 0 && /^(SUM|AVG|COUNT|MIN|MAX)\(/i.test(targetToken)) {
        const aggM = /^(SUM|AVG|COUNT|MIN|MAX)\(\s*([A-Za-z0-9_]+)\s*\)$/i.exec(targetToken);
        if (aggM) {
          const srcIdx = resolveColIndex(aggM[2], headers, colOffset);
          sortOutIdx = selectItems.findIndex(
            (it) => it.agg === aggM[1].toUpperCase() && it.colIdx === srcIdx,
          );
        }
      }
      if (sortOutIdx >= 0) {
        bodyRows.sort((a, b) => {
          const av = a[sortOutIdx] ?? null;
          const bv = b[sortOutIdx] ?? null;
          const an = cellToNum(av);
          const bn = cellToNum(bv);
          let cmp = 0;
          if (!Number.isNaN(an) && !Number.isNaN(bn)) cmp = an - bn;
          else cmp = cellToStr(av).localeCompare(cellToStr(bv));
          return desc ? -cmp : cmp;
        });
      }
    }
  }

  // LIMIT
  if (limitRaw) {
    const lim = Math.max(0, parseInt(limitRaw, 10));
    bodyRows = bodyRows.slice(0, lim);
  }

  return hasHeader ? [outHeader, ...bodyRows] : bodyRows;
}
