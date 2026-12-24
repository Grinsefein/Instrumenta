import * as Y from 'yjs';
import {
  addressFromRowCol,
  cellKey,
  parseRange,
} from './formulaEngine';
import {
  adjustRangeTokensForDelete,
  buildSheetAxisIndex,
  buildWorkbookAxisIndex,
  compileFormulaToTokens,
  decompileFormulaToA1,
  type SheetAxisIndex,
  type WorkbookAxisIndex,
} from './formulaTokens';
import { stripRedundantStyleDefaults } from './layeredStyles';
import type {
  AlternatingColorBand,
  CellData,
  CellStyle,
  ConditionalRule,
  ProtectedRange,
  SheetMergeIdRange,
  SheetMergeRange,
  SheetMeta,
} from '../types';

export const SHEETS_CRDT_SCHEMA_VERSION = 2;
export const MIGRATION_ORIGIN = 'workdesk-migration';

const LEGACY_KEY_RE = /^(\d+):(\d+)$/;

let idSeq = 0;

export function generateRowId(): string {
  idSeq = (idSeq + 1) & 0xfffff;
  const rand = Math.random().toString(36).slice(2, 7);
  return `r_${Date.now().toString(36)}${rand}${idSeq.toString(36)}`;
}

export function generateColId(): string {
  idSeq = (idSeq + 1) & 0xfffff;
  const rand = Math.random().toString(36).slice(2, 7);
  return `c_${Date.now().toString(36)}${rand}${idSeq.toString(36)}`;
}

export function deterministicRowId(index: number): string {
  return `r_${index}`;
}

export function deterministicColId(index: number): string {
  return `c_${index}`;
}

export function stableCellKey(rowId: string, colId: string): string {
  return `${rowId}:${colId}`;
}

export function parseLegacyCellKey(key: string): { row: number; col: number } | null {
  const m = LEGACY_KEY_RE.exec(key);
  if (!m) return null;
  return { row: parseInt(m[1], 10), col: parseInt(m[2], 10) };
}

export function isLegacyCellKey(key: string): boolean {
  return LEGACY_KEY_RE.test(key);
}

export function parseStableCellKey(key: string): { rowId: string; colId: string } | null {
  if (LEGACY_KEY_RE.test(key)) return null;
  const idx = key.indexOf(':');
  if (idx <= 0 || idx >= key.length - 1) return null;
  return { rowId: key.slice(0, idx), colId: key.slice(idx + 1) };
}

export interface SheetCRDTHandles {
  sheetsArr: Y.Array<SheetMeta>;
  cellsRoot: Y.Map<Y.Map<unknown>>;
  rowOrderRoot: Y.Map<Y.Array<string>>;
  colOrderRoot: Y.Map<Y.Array<string>>;
  colStylesRoot: Y.Map<Y.Map<CellStyle>>;
  rowStylesRoot: Y.Map<Y.Map<CellStyle>>;
  colWidthsRoot: Y.Map<Y.Map<number>>;
  rowHeightsRoot: Y.Map<Y.Map<number>>;
  sheetStylesRoot: Y.Map<Y.Map<unknown>>;
}

export function getSheetCRDTHandles(ydoc: Y.Doc): SheetCRDTHandles {
  return {
    sheetsArr: ydoc.getArray<SheetMeta>('sheets'),
    cellsRoot: ydoc.getMap<Y.Map<unknown>>('cells'),
    rowOrderRoot: ydoc.getMap<Y.Array<string>>('rowOrder'),
    colOrderRoot: ydoc.getMap<Y.Array<string>>('colOrder'),
    colStylesRoot: ydoc.getMap<Y.Map<CellStyle>>('colStyles'),
    rowStylesRoot: ydoc.getMap<Y.Map<CellStyle>>('rowStyles'),
    colWidthsRoot: ydoc.getMap<Y.Map<number>>('colWidths'),
    rowHeightsRoot: ydoc.getMap<Y.Map<number>>('rowHeights'),
    sheetStylesRoot: ydoc.getMap<Y.Map<unknown>>('sheetStyles'),
  };
}

export function ensureAxisArray(
  root: Y.Map<Y.Array<string>>,
  sheetId: string,
  minLength: number,
  makeId: (index: number) => string
): Y.Array<string> {
  let arr = root.get(sheetId);
  if (!(arr instanceof Y.Array)) {
    arr = new Y.Array<string>();
    const initial: string[] = [];
    for (let i = 0; i < minLength; i++) initial.push(makeId(i));
    if (initial.length > 0) arr.push(initial);
    root.set(sheetId, arr);
  } else if (arr.length < minLength) {
    const existing = new Set(arr.toArray());
    const extra: string[] = [];
    for (let i = arr.length; i < minLength; i++) {
      let id = makeId(i);
      while (existing.has(id)) id = `${id}x`;
      existing.add(id);
      extra.push(id);
    }
    if (extra.length > 0) arr.push(extra);
  }
  return arr;
}

export function ensureYMap<T>(root: Y.Map<Y.Map<T>>, sheetId: string): Y.Map<T> {
  let map = root.get(sheetId);
  if (!(map instanceof Y.Map)) {
    map = new Y.Map<T>();
    root.set(sheetId, map);
  }
  return map;
}

/**
 * Checks quickly whether any sheet in the Y.Doc still needs migration to the stable-ID schema.
 */
export function needsStableIdMigration(ydoc: Y.Doc): boolean {
  const h = getSheetCRDTHandles(ydoc);
  const sheets = h.sheetsArr.toArray();
  if (sheets.length === 0) return false;

  for (const s of sheets) {
    if (!s.schemaVersion || s.schemaVersion < SHEETS_CRDT_SCHEMA_VERSION) return true;
    if (!(h.rowOrderRoot.get(s.id) instanceof Y.Array)) return true;
    if (!(h.colOrderRoot.get(s.id) instanceof Y.Array)) return true;
    const sm = h.cellsRoot.get(s.id);
    if (sm instanceof Y.Map) {
      for (const k of sm.keys()) {
        if (isLegacyCellKey(k)) return true;
      }
    }
  }
  return false;
}

/**
 * Idempotently migrates legacy `"row:col"` sheets to stable `rowId`/`colId` CRDT lists,
 * sparse `${rowId}:${colId}` cell maps, tokenized formulas, and ID-anchored metadata.
 * Runs inside a transaction tagged with `MIGRATION_ORIGIN` so it does not pollute Undo history.
 */
export function migrateWorkbookToStableIds(ydoc: Y.Doc): boolean {
  if (!needsStableIdMigration(ydoc)) return false;

  ydoc.transact(() => {
    const h = getSheetCRDTHandles(ydoc);
    const sheets = h.sheetsArr.toArray();
    if (sheets.length === 0) return;

    // Pass 1: Ensure every sheet has rowOrder and colOrder large enough for all legacy data
    const axisList: SheetAxisIndex[] = [];
    for (const s of sheets) {
      let maxR = Math.max(0, (s.rowCount || 1000) - 1);
      let maxC = Math.max(0, (s.colCount || 26) - 1);
      const sm = h.cellsRoot.get(s.id);
      if (sm instanceof Y.Map) {
        sm.forEach((_v, k) => {
          const leg = parseLegacyCellKey(k);
          if (leg) {
            if (leg.row > maxR) maxR = leg.row;
            if (leg.col > maxC) maxC = leg.col;
          }
        });
      }
      const rArr = ensureAxisArray(h.rowOrderRoot, s.id, maxR + 1, deterministicRowId);
      const cArr = ensureAxisArray(h.colOrderRoot, s.id, maxC + 1, deterministicColId);
      axisList.push(buildSheetAxisIndex(s.id, s.name, rArr.toArray(), cArr.toArray()));
    }
    const workbook = buildWorkbookAxisIndex(axisList);

    // Pass 2: Migrate cells, widths, heights, merges, protected ranges, conditional rules, alternating bands
    for (let sIdx = 0; sIdx < sheets.length; sIdx++) {
      const s = sheets[sIdx];
      const axis = axisList[sIdx];

      const sm = ensureYMap<unknown>(h.cellsRoot, s.id);
      const toAdd: [string, CellData][] = [];
      const toDelete: string[] = [];
      const isAlreadyV2 = Boolean(s.schemaVersion && s.schemaVersion >= SHEETS_CRDT_SCHEMA_VERSION);

      sm.forEach((rawVal, key) => {
        const cell = rawVal as CellData | undefined;
        if (!cell) return;
        const leg = parseLegacyCellKey(key);
        if (leg) {
          const rId = axis.rowIds[leg.row];
          const cId = axis.colIds[leg.col];
          if (!rId || !cId) return;
          const nextValue =
            typeof cell.value === 'string' && cell.value.startsWith('=')
              ? compileFormulaToTokens(cell.value, workbook, s.id)
              : cell.value;
          const nextStyle = stripRedundantStyleDefaults(cell.style);
          const nextCell: CellData = { value: nextValue };
          if (nextStyle) nextCell.style = nextStyle;
          if (cell.note) nextCell.note = cell.note;
          toDelete.push(key);
          toAdd.push([stableCellKey(rId, cId), nextCell]);
        } else if (!isAlreadyV2 && typeof cell.value === 'string' && cell.value.startsWith('=') && !cell.value.includes('@{')) {
          const compiled = compileFormulaToTokens(cell.value, workbook, s.id);
          if (compiled !== cell.value) {
            toAdd.push([key, { ...cell, value: compiled }]);
          }
        }
      });

      for (const k of toDelete) sm.delete(k);
      for (const [k, v] of toAdd) {
        if (!sm.has(k) || toDelete.length === 0) {
          sm.set(k, v);
        }
      }

      // Migrate colWidths & rowHeights into CRDT Y.Maps keyed by stable ID
      const cwMap = ensureYMap<number>(h.colWidthsRoot, s.id);
      if (s.colWidths) {
        for (const [cIdxStr, w] of Object.entries(s.colWidths)) {
          const cIdx = Number(cIdxStr);
          const cId = axis.colIds[cIdx];
          if (cId && typeof w === 'number' && Number.isFinite(w) && w > 0 && !cwMap.has(cId)) {
            cwMap.set(cId, w);
          }
        }
      }
      const rhMap = ensureYMap<number>(h.rowHeightsRoot, s.id);
      if (s.rowHeights) {
        for (const [rIdxStr, ht] of Object.entries(s.rowHeights)) {
          const rIdx = Number(rIdxStr);
          const rId = axis.rowIds[rIdx];
          if (rId && typeof ht === 'number' && Number.isFinite(ht) && ht > 0 && !rhMap.has(rId)) {
            rhMap.set(rId, ht);
          }
        }
      }

      // Ensure style maps exist
      ensureYMap<CellStyle>(h.colStylesRoot, s.id);
      ensureYMap<CellStyle>(h.rowStylesRoot, s.id);
      const ssMap = ensureYMap<unknown>(h.sheetStylesRoot, s.id);
      if (s.defaultStyle && !ssMap.has('defaultStyle')) {
        ssMap.set('defaultStyle', s.defaultStyle);
      }
      if (s.alternatingBands && !ssMap.has('alternatingBands')) {
        ssMap.set('alternatingBands', s.alternatingBands);
      }

      // Migrate mergedCells -> mergedCellsById
      let nextMergedById = s.mergedCellsById;
      if (!nextMergedById && s.mergedCells && s.mergedCells.length > 0) {
        nextMergedById = s.mergedCells
          .map((m) => {
            const r1Id = axis.rowIds[Math.min(m.r1, m.r2)];
            const r2Id = axis.rowIds[Math.max(m.r1, m.r2)];
            const c1Id = axis.colIds[Math.min(m.c1, m.c2)];
            const c2Id = axis.colIds[Math.max(m.c1, m.c2)];
            if (!r1Id || !r2Id || !c1Id || !c2Id) return null;
            return { r1Id, c1Id, r2Id, c2Id };
          })
          .filter((x): x is SheetMergeIdRange => x !== null);
      }

      // Anchor protectedRanges by ID
      const nextProtected = s.protectedRanges?.map((pr) => {
        if (pr.r1Id && pr.c1Id && pr.r2Id && pr.c2Id) return pr;
        const rng = parseRange(pr.range.includes(':') ? pr.range : `${pr.range}:${pr.range}`);
        if (!rng) return pr;
        const r1Id = axis.rowIds[rng.r1];
        const r2Id = axis.rowIds[rng.r2];
        const c1Id = axis.colIds[rng.c1];
        const c2Id = axis.colIds[rng.c2];
        if (!r1Id || !r2Id || !c1Id || !c2Id) return pr;
        return { ...pr, r1Id, c1Id, r2Id, c2Id };
      });

      // Anchor conditionalRules by ID
      const nextCond = s.conditionalRules?.map((rule) => {
        if (rule.r1Id && rule.c1Id && rule.r2Id && rule.c2Id) return rule;
        const rng = parseRange(rule.range.includes(':') ? rule.range : `${rule.range}:${rule.range}`);
        if (!rng) return rule;
        const r1Id = axis.rowIds[rng.r1];
        const r2Id = axis.rowIds[rng.r2];
        const c1Id = axis.colIds[rng.c1];
        const c2Id = axis.colIds[rng.c2];
        if (!r1Id || !r2Id || !c1Id || !c2Id) return rule;
        return { ...rule, r1Id, c1Id, r2Id, c2Id };
      });

      if (
        !isAlreadyV2 ||
        s.rowCount !== axis.rowIds.length ||
        s.colCount !== axis.colIds.length ||
        nextMergedById !== s.mergedCellsById
      ) {
        const updated: SheetMeta = {
          ...s,
          schemaVersion: SHEETS_CRDT_SCHEMA_VERSION,
          rowCount: axis.rowIds.length,
          colCount: axis.colIds.length,
          colWidths: {},
          rowHeights: {},
          ...(nextMergedById ? { mergedCellsById: nextMergedById } : {}),
          ...(nextProtected ? { protectedRanges: nextProtected } : {}),
          ...(nextCond ? { conditionalRules: nextCond } : {}),
        };
        h.sheetsArr.delete(sIdx, 1);
        h.sheetsArr.insert(sIdx, [updated]);
      }
    }
  }, MIGRATION_ORIGIN);

  return true;
}

export interface ProjectedSheet {
  meta: SheetMeta; // projected with current rowCount, colCount, colWidths, rowHeights, mergedCells, protectedRanges, conditionalRules
  axis: SheetAxisIndex;
  /** Decompiled cell map keyed by "r:c" for rendering, FormulaEngine, export, etc. */
  cellsByPos: Record<string, CellData>;
  /** Raw cell map keyed by "${rowId}:${colId}" as stored in Yjs */
  cellsById: Record<string, CellData>;
  /** Sparse O(1) style layers keyed by stable IDs */
  defaultStyle?: CellStyle;
  alternatingBands: AlternatingColorBand[];
  colStyles: Record<string, CellStyle>;
  rowStyles: Record<string, CellStyle>;
  /** Decompiled raw formula/value strings keyed by "r:c" for FormulaEngine */
  rawByPos: Record<string, string>;
}

export interface ProjectedWorkbook {
  sheets: SheetMeta[];
  byId: Record<string, ProjectedSheet>;
  workbookAxis: WorkbookAxisIndex;
  rawBySheetName: Record<string, Record<string, string>>;
}

function projectRangeString(
  r1Id: string | undefined,
  c1Id: string | undefined,
  r2Id: string | undefined,
  c2Id: string | undefined,
  fallback: string,
  axis: SheetAxisIndex
): string | null {
  if (!r1Id || !c1Id || !r2Id || !c2Id) return fallback;
  const rA = axis.rowIndexById.get(r1Id);
  const rB = axis.rowIndexById.get(r2Id);
  const cA = axis.colIndexById.get(c1Id);
  const cB = axis.colIndexById.get(c2Id);
  if (rA === undefined || rB === undefined || cA === undefined || cB === undefined) return null;
  const r1 = Math.min(rA, rB);
  const r2 = Math.max(rA, rB);
  const c1 = Math.min(cA, cB);
  const c2 = Math.max(cA, cB);
  return r1 === r2 && c1 === c2
    ? addressFromRowCol(r1, c1)
    : `${addressFromRowCol(r1, c1)}:${addressFromRowCol(r2, c2)}`;
}

/**
 * Projects the CRDT Y.Doc into live positional coordinates and decompiled A1 formulas.
 */
export function projectWorkbook(ydoc: Y.Doc): ProjectedWorkbook {
  const h = getSheetCRDTHandles(ydoc);
  const rawSheets = h.sheetsArr.toArray();

  // Build axis indexes for every sheet first (required for cross-sheet formula decompilation)
  const axes: SheetAxisIndex[] = rawSheets.map((s) => {
    const rArr = h.rowOrderRoot.get(s.id);
    const cArr = h.colOrderRoot.get(s.id);
    const rowIds = rArr instanceof Y.Array ? rArr.toArray() : [];
    const colIds = cArr instanceof Y.Array ? cArr.toArray() : [];
    return buildSheetAxisIndex(s.id, s.name, rowIds, colIds);
  });
  const workbookAxis = buildWorkbookAxisIndex(axes);

  const byId: Record<string, ProjectedSheet> = {};
  const projectedSheets: SheetMeta[] = [];
  const rawBySheetName: Record<string, Record<string, string>> = {};

  for (let i = 0; i < rawSheets.length; i++) {
    const s = rawSheets[i];
    const axis = axes[i];
    const hasStableAxes = axis.rowIds.length > 0 && axis.colIds.length > 0;

    // Project colWidths / rowHeights from stable IDs to current positions
    const colWidths: Record<number, number> = { ...s.colWidths };
    const cwMap = h.colWidthsRoot.get(s.id);
    if (cwMap instanceof Y.Map) {
      cwMap.forEach((w, colId) => {
        const idx = axis.colIndexById.get(colId);
        if (idx !== undefined && typeof w === 'number' && Number.isFinite(w) && w > 0) {
          colWidths[idx] = w;
        }
      });
    }
    const rowHeights: Record<number, number> = { ...s.rowHeights };
    const rhMap = h.rowHeightsRoot.get(s.id);
    if (rhMap instanceof Y.Map) {
      rhMap.forEach((ht, rowId) => {
        const idx = axis.rowIndexById.get(rowId);
        if (idx !== undefined && typeof ht === 'number' && Number.isFinite(ht) && ht > 0) {
          rowHeights[idx] = ht;
        }
      });
    }

    // Sparse O(1) style layers
    const colStyles: Record<string, CellStyle> = {};
    const csMap = h.colStylesRoot.get(s.id);
    if (csMap instanceof Y.Map) {
      csMap.forEach((st, colId) => {
        if (st && typeof st === 'object') colStyles[colId] = st;
      });
    }
    const rowStyles: Record<string, CellStyle> = {};
    const rsMap = h.rowStylesRoot.get(s.id);
    if (rsMap instanceof Y.Map) {
      rsMap.forEach((st, rowId) => {
        if (st && typeof st === 'object') rowStyles[rowId] = st;
      });
    }
    const ssMap = h.sheetStylesRoot.get(s.id);
    const defaultStyle =
      ssMap instanceof Y.Map
        ? ((ssMap.get('defaultStyle') as CellStyle | undefined) ?? s.defaultStyle)
        : s.defaultStyle;
    const alternatingBands =
      ssMap instanceof Y.Map && Array.isArray(ssMap.get('alternatingBands'))
        ? (ssMap.get('alternatingBands') as AlternatingColorBand[])
        : (s.alternatingBands ?? []);

    // Project mergedCells from ID ranges
    let mergedCells: SheetMergeRange[] | undefined = s.mergedCells;
    if (s.mergedCellsById) {
      mergedCells = [];
      for (const m of s.mergedCellsById) {
        const rA = axis.rowIndexById.get(m.r1Id);
        const rB = axis.rowIndexById.get(m.r2Id);
        const cA = axis.colIndexById.get(m.c1Id);
        const cB = axis.colIndexById.get(m.c2Id);
        if (rA !== undefined && rB !== undefined && cA !== undefined && cB !== undefined) {
          mergedCells.push({
            r1: Math.min(rA, rB),
            c1: Math.min(cA, cB),
            r2: Math.max(rA, rB),
            c2: Math.max(cA, cB),
          });
        }
      }
    }

    // Project protectedRanges with live A1 strings
    const protectedRanges: ProtectedRange[] | undefined = s.protectedRanges
      ?.map((pr) => {
        const liveRange = projectRangeString(pr.r1Id, pr.c1Id, pr.r2Id, pr.c2Id, pr.range, axis);
        if (!liveRange) return null;
        return { ...pr, range: liveRange };
      })
      .filter((x): x is ProtectedRange => x !== null);

    // Project conditionalRules with live A1 strings
    const conditionalRules: ConditionalRule[] | undefined = s.conditionalRules
      ?.map((rule) => {
        const liveRange = projectRangeString(rule.r1Id, rule.c1Id, rule.r2Id, rule.c2Id, rule.range, axis);
        if (!liveRange) return null;
        return { ...rule, range: liveRange };
      })
      .filter((x): x is ConditionalRule => x !== null);

    // Project cells sparsely into positional map with dynamically decompiled A1 formulas
    const cellsByPos: Record<string, CellData> = {};
    const cellsById: Record<string, CellData> = {};
    const rawByPos: Record<string, string> = {};
    const sm = h.cellsRoot.get(s.id);
    if (sm instanceof Y.Map) {
      sm.forEach((rawVal, key) => {
        const cell = rawVal as CellData | undefined;
        if (!cell) return;
        const stable = parseStableCellKey(key);
        if (stable && hasStableAxes) {
          const r = axis.rowIndexById.get(stable.rowId);
          const c = axis.colIndexById.get(stable.colId);
          if (r === undefined || c === undefined) return; // row/col deleted
          cellsById[key] = cell;
          const displayValue =
            typeof cell.value === 'string' && cell.value.startsWith('=')
              ? decompileFormulaToA1(cell.value, workbookAxis, s.id)
              : cell.value;
          const posKey = cellKey(r, c);
          cellsByPos[posKey] =
            displayValue === cell.value ? cell : { ...cell, value: displayValue };
          if (displayValue !== undefined && displayValue !== '') {
            rawByPos[posKey] = displayValue;
          }
        } else {
          // Legacy fallback (pre-migration)
          const leg = parseLegacyCellKey(key);
          if (!leg) return;
          const posKey = cellKey(leg.row, leg.col);
          cellsByPos[posKey] = cell;
          if (cell.value !== undefined && cell.value !== '') {
            rawByPos[posKey] = cell.value;
          }
        }
      });
    }

    const meta: SheetMeta = {
      ...s,
      rowCount: hasStableAxes ? axis.rowIds.length : s.rowCount,
      colCount: hasStableAxes ? axis.colIds.length : s.colCount,
      colWidths,
      rowHeights,
      mergedCells,
      protectedRanges,
      conditionalRules,
      defaultStyle,
      alternatingBands,
    };

    projectedSheets.push(meta);
    rawBySheetName[s.name] = rawByPos;
    byId[s.id] = {
      meta,
      axis,
      cellsByPos,
      cellsById,
      defaultStyle,
      alternatingBands,
      colStyles,
      rowStyles,
      rawByPos,
    };
  }

  return { sheets: projectedSheets, byId, workbookAxis, rawBySheetName };
}

/**
 * Inserts a new stable rowId into `rowOrder` at `index`.
 * Existing cells and tokenized formulas require zero rewriting.
 */
export function insertRowInCRDT(ydoc: Y.Doc, sheetId: string, index: number): string {
  const h = getSheetCRDTHandles(ydoc);
  const newId = generateRowId();
  ydoc.transact(() => {
    const rArr = ensureAxisArray(h.rowOrderRoot, sheetId, Math.max(1, index), deterministicRowId);
    const clamped = Math.max(0, Math.min(rArr.length, index));
    rArr.insert(clamped, [newId]);
    // Keep SheetMeta.rowCount in sync
    const sheets = h.sheetsArr.toArray();
    const sIdx = sheets.findIndex((s) => s.id === sheetId);
    if (sIdx !== -1) {
      const cur = sheets[sIdx];
      h.sheetsArr.delete(sIdx, 1);
      h.sheetsArr.insert(sIdx, [{ ...cur, rowCount: rArr.length }]);
    }
  });
  return newId;
}

/**
 * Deletes the row at `index` from `rowOrder` and cleans up its sparse cells/style.
 * Also contracts range endpoints referencing the deleted row so `SUM(B2:B5)` becomes `SUM(B2:B4)`
 * while single-cell refs cleanly become `#REF!`.
 */
export function deleteRowInCRDT(ydoc: Y.Doc, sheetId: string, index: number): string | null {
  const h = getSheetCRDTHandles(ydoc);
  let deletedId: string | null = null;
  ydoc.transact(() => {
    const rArr = h.rowOrderRoot.get(sheetId);
    if (!(rArr instanceof Y.Array) || rArr.length <= 1) return;
    if (index < 0 || index >= rArr.length) return;
    const orderBefore = rArr.toArray();
    deletedId = orderBefore[index];

    // Adjust formula ranges across ALL sheets referencing deletedId as an endpoint
    h.cellsRoot.forEach((sm, sid) => {
      if (!(sm instanceof Y.Map)) return;
      const updates: [string, CellData][] = [];
      sm.forEach((rawVal, key) => {
        const cell = rawVal as CellData | undefined;
        if (!cell || typeof cell.value !== 'string' || !cell.value.startsWith('=')) return;
        const nextVal = adjustRangeTokensForDelete(cell.value, sheetId, sid, 'row', deletedId!, orderBefore);
        if (nextVal !== cell.value) {
          updates.push([key, { ...cell, value: nextVal }]);
        }
      });
      for (const [k, v] of updates) sm.set(k, v);
    });

    // Contract alternating bands / merges / protected ranges if deleted row is an endpoint
    const prevId = index > 0 ? orderBefore[index - 1] : undefined;
    const nextId = index + 1 < orderBefore.length ? orderBefore[index + 1] : undefined;
    const replaceEndpoint = (
      r1Id?: string,
      r2Id?: string
    ): { r1Id?: string; r2Id?: string; removed?: boolean } => {
      if (r1Id !== deletedId && r2Id !== deletedId) return { r1Id, r2Id };
      if (r1Id === deletedId && r2Id === deletedId) return { removed: true };
      return {
        r1Id: r1Id === deletedId ? nextId : r1Id,
        r2Id: r2Id === deletedId ? prevId : r2Id,
      };
    };

    const ssMap = h.sheetStylesRoot.get(sheetId);
    if (ssMap instanceof Y.Map && Array.isArray(ssMap.get('alternatingBands'))) {
      const bands = ssMap.get('alternatingBands') as AlternatingColorBand[];
      const nextBands = bands.flatMap((b): AlternatingColorBand[] => {
        const rep = replaceEndpoint(b.r1Id, b.r2Id);
        if (rep.removed) return [];
        const next: AlternatingColorBand = { ...b };
        if (rep.r1Id !== undefined) next.r1Id = rep.r1Id; else delete next.r1Id;
        if (rep.r2Id !== undefined) next.r2Id = rep.r2Id; else delete next.r2Id;
        return [next];
      });
      if (nextBands.length !== bands.length || JSON.stringify(nextBands) !== JSON.stringify(bands)) {
        ssMap.set('alternatingBands', nextBands);
      }
    }

    // Remove sparse cell entries belonging to deleted rowId
    const sm = h.cellsRoot.get(sheetId);
    if (sm instanceof Y.Map) {
      const delKeys: string[] = [];
      sm.forEach((_v, k) => {
        const parsed = parseStableCellKey(k);
        if (parsed && parsed.rowId === deletedId) delKeys.push(k);
      });
      for (const k of delKeys) sm.delete(k);
    }
    h.rowStylesRoot.get(sheetId)?.delete(deletedId);
    h.rowHeightsRoot.get(sheetId)?.delete(deletedId);

    rArr.delete(index, 1);

    const sheets = h.sheetsArr.toArray();
    const sIdx = sheets.findIndex((s) => s.id === sheetId);
    if (sIdx !== -1) {
      const cur = sheets[sIdx];
      const nextMerged = cur.mergedCellsById
        ?.map((m) => {
          const rep = replaceEndpoint(m.r1Id, m.r2Id);
          return rep.removed || !rep.r1Id || !rep.r2Id ? null : { ...m, r1Id: rep.r1Id, r2Id: rep.r2Id };
        })
        .filter((x): x is SheetMergeIdRange => x !== null);
      const nextProt = cur.protectedRanges?.flatMap((p): ProtectedRange[] => {
        const rep = replaceEndpoint(p.r1Id, p.r2Id);
        if (rep.removed) return [];
        const next: ProtectedRange = { ...p };
        if (rep.r1Id !== undefined) next.r1Id = rep.r1Id; else delete next.r1Id;
        if (rep.r2Id !== undefined) next.r2Id = rep.r2Id; else delete next.r2Id;
        return [next];
      });
      const nextCond = cur.conditionalRules?.flatMap((r): ConditionalRule[] => {
        const rep = replaceEndpoint(r.r1Id, r.r2Id);
        if (rep.removed) return [];
        const next: ConditionalRule = { ...r };
        if (rep.r1Id !== undefined) next.r1Id = rep.r1Id; else delete next.r1Id;
        if (rep.r2Id !== undefined) next.r2Id = rep.r2Id; else delete next.r2Id;
        return [next];
      });
      h.sheetsArr.delete(sIdx, 1);
      h.sheetsArr.insert(sIdx, [{
        ...cur,
        rowCount: rArr.length,
        ...(nextMerged !== undefined ? { mergedCellsById: nextMerged } : {}),
        ...(nextProt !== undefined ? { protectedRanges: nextProt } : {}),
        ...(nextCond !== undefined ? { conditionalRules: nextCond } : {}),
      }]);
    }
  });
  return deletedId;
}

/**
 * Inserts a new stable colId into `colOrder` at `index`.
 */
export function insertColInCRDT(ydoc: Y.Doc, sheetId: string, index: number): string {
  const h = getSheetCRDTHandles(ydoc);
  const newId = generateColId();
  ydoc.transact(() => {
    const cArr = ensureAxisArray(h.colOrderRoot, sheetId, Math.max(1, index), deterministicColId);
    const clamped = Math.max(0, Math.min(cArr.length, index));
    cArr.insert(clamped, [newId]);
    const sheets = h.sheetsArr.toArray();
    const sIdx = sheets.findIndex((s) => s.id === sheetId);
    if (sIdx !== -1) {
      const cur = sheets[sIdx];
      h.sheetsArr.delete(sIdx, 1);
      h.sheetsArr.insert(sIdx, [{ ...cur, colCount: cArr.length }]);
    }
  });
  return newId;
}

/**
 * Deletes the column at `index` from `colOrder` and cleans up its sparse cells/style.
 */
export function deleteColInCRDT(ydoc: Y.Doc, sheetId: string, index: number): string | null {
  const h = getSheetCRDTHandles(ydoc);
  let deletedId: string | null = null;
  ydoc.transact(() => {
    const cArr = h.colOrderRoot.get(sheetId);
    if (!(cArr instanceof Y.Array) || cArr.length <= 1) return;
    if (index < 0 || index >= cArr.length) return;
    const orderBefore = cArr.toArray();
    deletedId = orderBefore[index];

    h.cellsRoot.forEach((sm, sid) => {
      if (!(sm instanceof Y.Map)) return;
      const updates: [string, CellData][] = [];
      sm.forEach((rawVal, key) => {
        const cell = rawVal as CellData | undefined;
        if (!cell || typeof cell.value !== 'string' || !cell.value.startsWith('=')) return;
        const nextVal = adjustRangeTokensForDelete(cell.value, sheetId, sid, 'col', deletedId!, orderBefore);
        if (nextVal !== cell.value) {
          updates.push([key, { ...cell, value: nextVal }]);
        }
      });
      for (const [k, v] of updates) sm.set(k, v);
    });

    const prevId = index > 0 ? orderBefore[index - 1] : undefined;
    const nextId = index + 1 < orderBefore.length ? orderBefore[index + 1] : undefined;
    const replaceEndpoint = (
      c1Id?: string,
      c2Id?: string
    ): { c1Id?: string; c2Id?: string; removed?: boolean } => {
      if (c1Id !== deletedId && c2Id !== deletedId) return { c1Id, c2Id };
      if (c1Id === deletedId && c2Id === deletedId) return { removed: true };
      return {
        c1Id: c1Id === deletedId ? nextId : c1Id,
        c2Id: c2Id === deletedId ? prevId : c2Id,
      };
    };

    const ssMap = h.sheetStylesRoot.get(sheetId);
    if (ssMap instanceof Y.Map && Array.isArray(ssMap.get('alternatingBands'))) {
      const bands = ssMap.get('alternatingBands') as AlternatingColorBand[];
      const nextBands = bands.flatMap((b): AlternatingColorBand[] => {
        const rep = replaceEndpoint(b.c1Id, b.c2Id);
        if (rep.removed) return [];
        const next: AlternatingColorBand = { ...b };
        if (rep.c1Id !== undefined) next.c1Id = rep.c1Id; else delete next.c1Id;
        if (rep.c2Id !== undefined) next.c2Id = rep.c2Id; else delete next.c2Id;
        return [next];
      });
      if (nextBands.length !== bands.length || JSON.stringify(nextBands) !== JSON.stringify(bands)) {
        ssMap.set('alternatingBands', nextBands);
      }
    }

    const sm = h.cellsRoot.get(sheetId);
    if (sm instanceof Y.Map) {
      const delKeys: string[] = [];
      sm.forEach((_v, k) => {
        const parsed = parseStableCellKey(k);
        if (parsed && parsed.colId === deletedId) delKeys.push(k);
      });
      for (const k of delKeys) sm.delete(k);
    }
    h.colStylesRoot.get(sheetId)?.delete(deletedId);
    h.colWidthsRoot.get(sheetId)?.delete(deletedId);

    cArr.delete(index, 1);

    const sheets = h.sheetsArr.toArray();
    const sIdx = sheets.findIndex((s) => s.id === sheetId);
    if (sIdx !== -1) {
      const cur = sheets[sIdx];
      const nextMerged = cur.mergedCellsById
        ?.map((m) => {
          const rep = replaceEndpoint(m.c1Id, m.c2Id);
          return rep.removed || !rep.c1Id || !rep.c2Id ? null : { ...m, c1Id: rep.c1Id, c2Id: rep.c2Id };
        })
        .filter((x): x is SheetMergeIdRange => x !== null);
      const nextProt = cur.protectedRanges?.flatMap((p): ProtectedRange[] => {
        const rep = replaceEndpoint(p.c1Id, p.c2Id);
        if (rep.removed) return [];
        const next: ProtectedRange = { ...p };
        if (rep.c1Id !== undefined) next.c1Id = rep.c1Id; else delete next.c1Id;
        if (rep.c2Id !== undefined) next.c2Id = rep.c2Id; else delete next.c2Id;
        return [next];
      });
      const nextCond = cur.conditionalRules?.flatMap((r): ConditionalRule[] => {
        const rep = replaceEndpoint(r.c1Id, r.c2Id);
        if (rep.removed) return [];
        const next: ConditionalRule = { ...r };
        if (rep.c1Id !== undefined) next.c1Id = rep.c1Id; else delete next.c1Id;
        if (rep.c2Id !== undefined) next.c2Id = rep.c2Id; else delete next.c2Id;
        return [next];
      });
      h.sheetsArr.delete(sIdx, 1);
      h.sheetsArr.insert(sIdx, [{
        ...cur,
        colCount: cArr.length,
        ...(nextMerged !== undefined ? { mergedCellsById: nextMerged } : {}),
        ...(nextProt !== undefined ? { protectedRanges: nextProt } : {}),
        ...(nextCond !== undefined ? { conditionalRules: nextCond } : {}),
      }]);
    }
  });
  return deletedId;
}

/**
 * Permutes a contiguous slice `[startRow..endRow]` of `rowOrder` in-place.
 * Zero cell keys are rewritten — all formulas referencing moved rows automatically
 * stay locked to their original row data.
 */
export function reorderRowsInCRDT(
  ydoc: Y.Doc,
  sheetId: string,
  startRow: number,
  reorderedIds: string[]
): void {
  const h = getSheetCRDTHandles(ydoc);
  ydoc.transact(() => {
    const rArr = h.rowOrderRoot.get(sheetId);
    if (!(rArr instanceof Y.Array)) return;
    if (startRow < 0 || startRow + reorderedIds.length > rArr.length) return;
    rArr.delete(startRow, reorderedIds.length);
    rArr.insert(startRow, reorderedIds);
  });
}

/**
 * Initializes a brand-new v2 sheet tab with ordered CRDT row/col ID lists and empty sparse maps.
 */
export function createSheetInCRDT(
  ydoc: Y.Doc,
  meta: Omit<SheetMeta, 'schemaVersion'>
): SheetMeta {
  const h = getSheetCRDTHandles(ydoc);
  const fullMeta: SheetMeta = {
    ...meta,
    schemaVersion: SHEETS_CRDT_SCHEMA_VERSION,
  };
  ydoc.transact(() => {
    h.sheetsArr.push([fullMeta]);
    ensureAxisArray(h.rowOrderRoot, meta.id, meta.rowCount, deterministicRowId);
    ensureAxisArray(h.colOrderRoot, meta.id, meta.colCount, deterministicColId);
    ensureYMap<unknown>(h.cellsRoot, meta.id);
    ensureYMap<CellStyle>(h.colStylesRoot, meta.id);
    ensureYMap<CellStyle>(h.rowStylesRoot, meta.id);
    ensureYMap<number>(h.colWidthsRoot, meta.id);
    ensureYMap<number>(h.rowHeightsRoot, meta.id);
    ensureYMap<unknown>(h.sheetStylesRoot, meta.id);
  });
  return fullMeta;
}
