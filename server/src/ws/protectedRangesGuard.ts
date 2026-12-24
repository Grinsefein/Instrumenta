import * as Y from 'yjs';
import type { CellData, DocRole, ProtectedRange, SheetMeta } from '../../../src/lib/types.ts';

export interface GuardIdentity {
  email: string;
  role: DocRole;
}

export interface SheetProtectionSnapshot {
  sheetId: string;
  rowOrder: string[];
  colOrder: string[];
  protectedRanges: ProtectedRange[];
  cells: Map<string, CellData | undefined>;
}

function parseA1(raw: string): { row: number; col: number } | null {
  const clean = raw.trim().replace(/\$/g, '');
  const m = /^([A-Za-z]+)(\d+)$/.exec(clean);
  if (!m) return null;
  let col = 0;
  const upper = m[1].toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    col = col * 26 + (upper.charCodeAt(i) - 64);
  }
  const row = parseInt(m[2], 10) - 1;
  if (row < 0 || col - 1 < 0) return null;
  return { row, col: col - 1 };
}

function resolveProtectedBounds(
  pr: ProtectedRange,
  rowIndexById: Map<string, number>,
  colIndexById: Map<string, number>,
): { r1: number; c1: number; r2: number; c2: number } | null {
  if (pr.r1Id && pr.c1Id && pr.r2Id && pr.c2Id) {
    const r1 = rowIndexById.get(pr.r1Id);
    const c1 = colIndexById.get(pr.c1Id);
    const r2 = rowIndexById.get(pr.r2Id);
    const c2 = colIndexById.get(pr.c2Id);
    if (r1 !== undefined && c1 !== undefined && r2 !== undefined && c2 !== undefined) {
      return {
        r1: Math.min(r1, r2),
        c1: Math.min(c1, c2),
        r2: Math.max(r1, r2),
        c2: Math.max(c1, c2),
      };
    }
  }
  const parts = pr.range.split(':');
  if (parts.length !== 2) return null;
  const a = parseA1(parts[0]);
  const b = parseA1(parts[1]);
  if (!a || !b) return null;
  return {
    r1: Math.min(a.row, b.row),
    c1: Math.min(a.col, b.col),
    r2: Math.max(a.row, b.row),
    c2: Math.max(a.col, b.col),
  };
}

function cellCoordFromKey(
  key: string,
  rowIndexById: Map<string, number>,
  colIndexById: Map<string, number>,
): { row: number; col: number } | null {
  const legacy = /^(\d+):(\d+)$/.exec(key);
  if (legacy) {
    return { row: parseInt(legacy[1], 10), col: parseInt(legacy[2], 10) };
  }
  const sep = key.indexOf(':');
  if (sep <= 0) return null;
  const rId = key.slice(0, sep);
  const cId = key.slice(sep + 1);
  const row = rowIndexById.get(rId);
  const col = colIndexById.get(cId);
  if (row === undefined || col === undefined) return null;
  return { row, col };
}

function canBypassRange(identity: GuardIdentity, pr: ProtectedRange): boolean {
  if (identity.role === 'owner') return true;
  const email = identity.email.trim().toLowerCase();
  if (!email) return false;
  if (!Array.isArray(pr.allowedEmails)) return false;
  return pr.allowedEmails.some((e) => typeof e === 'string' && e.trim().toLowerCase() === email);
}

/**
 * Captures the authoritative protected-range state from `doc` before applying an untrusted
 * client update. Returns an empty map if no sheets have protected ranges.
 */
export function captureProtectionSnapshots(doc: Y.Doc): Map<string, SheetProtectionSnapshot> {
  const out = new Map<string, SheetProtectionSnapshot>();
  const sheetsArr = doc.getArray<SheetMeta>('sheets');
  const sheets = sheetsArr.toArray();
  if (sheets.length === 0) return out;

  const hasAny = sheets.some((s) => Array.isArray(s.protectedRanges) && s.protectedRanges.length > 0);
  if (!hasAny) return out;

  const cellsRoot = doc.getMap<Y.Map<CellData>>('cells');
  const rowOrderRoot = doc.getMap<Y.Array<string>>('rowOrder');
  const colOrderRoot = doc.getMap<Y.Array<string>>('colOrder');

  for (const s of sheets) {
    if (!s || !Array.isArray(s.protectedRanges) || s.protectedRanges.length === 0) continue;
    const rArr = rowOrderRoot.get(s.id);
    const cArr = colOrderRoot.get(s.id);
    const rowOrder = rArr instanceof Y.Array ? rArr.toArray() : [];
    const colOrder = cArr instanceof Y.Array ? cArr.toArray() : [];
    const cellMap = cellsRoot.get(s.id);
    const cells = new Map<string, CellData | undefined>();
    if (cellMap instanceof Y.Map) {
      cellMap.forEach((v, k) => {
        cells.set(k, v);
      });
    }
    out.set(s.id, {
      sheetId: s.id,
      rowOrder,
      colOrder,
      protectedRanges: s.protectedRanges.map((pr) => ({
        ...pr,
        allowedEmails: pr.allowedEmails ? [...pr.allowedEmails] : undefined,
      })),
      cells,
    });
  }
  return out;
}

export interface EnforcementResult {
  rejectedCount: number;
  correctionUpdate: Uint8Array | null;
}

/**
 * Reverts any unauthorized modifications to protected ranges or protected-range definitions
 * made inside the most recent Yjs update. Returns a corrective Yjs update to sync back to
 * the offending client if anything was reverted.
 */
export function enforceProtectedRangesAfterUpdate(
  doc: Y.Doc,
  snapshots: Map<string, SheetProtectionSnapshot>,
  identity: GuardIdentity,
): EnforcementResult {
  if (snapshots.size === 0 || identity.role === 'owner') {
    return { rejectedCount: 0, correctionUpdate: null };
  }

  let rejectedCount = 0;
  const beforeCorrection = Y.encodeStateVector(doc);
  const cellsRoot = doc.getMap<Y.Map<CellData>>('cells');
  const sheetsArr = doc.getArray<SheetMeta>('sheets');

  doc.transact(() => {
    // 1. Prevent non-owners from deleting/weakening protectedRanges metadata
    const curSheets = sheetsArr.toArray();
    for (const [sheetId, snap] of snapshots.entries()) {
      const sIdx = curSheets.findIndex((s) => s.id === sheetId);
      if (sIdx === -1) continue;
      const curSheet = curSheets[sIdx];
      const prevJson = JSON.stringify(snap.protectedRanges);
      const curJson = JSON.stringify(curSheet.protectedRanges ?? []);
      if (prevJson !== curJson) {
        rejectedCount++;
        sheetsArr.delete(sIdx, 1);
        sheetsArr.insert(sIdx, [{ ...curSheet, protectedRanges: snap.protectedRanges }]);
      }
    }

    // 2. Revert unauthorized mutations to cells inside any protected range
    for (const [sheetId, snap] of snapshots.entries()) {
      const restrictedRanges = snap.protectedRanges.filter((pr) => !canBypassRange(identity, pr));
      if (restrictedRanges.length === 0) continue;

      const rowIndexById = new Map<string, number>();
      snap.rowOrder.forEach((id, i) => rowIndexById.set(id, i));
      const colIndexById = new Map<string, number>();
      snap.colOrder.forEach((id, i) => colIndexById.set(id, i));

      const boundsList = restrictedRanges
        .map((pr) => resolveProtectedBounds(pr, rowIndexById, colIndexById))
        .filter((b): b is { r1: number; c1: number; r2: number; c2: number } => b !== null);
      if (boundsList.length === 0) continue;

      const isProtectedKey = (key: string): boolean => {
        const coord = cellCoordFromKey(key, rowIndexById, colIndexById);
        if (!coord) return false;
        return boundsList.some(
          (b) => coord.row >= b.r1 && coord.row <= b.r2 && coord.col >= b.c1 && coord.col <= b.c2,
        );
      };

      let sm = cellsRoot.get(sheetId);
      const allKeys = new Set<string>(snap.cells.keys());
      if (sm instanceof Y.Map) {
        sm.forEach((_v, k) => allKeys.add(k));
      }

      for (const key of allKeys) {
        if (!isProtectedKey(key)) continue;
        const prevVal = snap.cells.get(key);
        const curVal = sm instanceof Y.Map ? sm.get(key) : undefined;
        if (JSON.stringify(prevVal) === JSON.stringify(curVal)) continue;

        rejectedCount++;
        if (!(sm instanceof Y.Map)) {
          sm = new Y.Map<CellData>();
          cellsRoot.set(sheetId, sm);
        }
        if (prevVal === undefined) {
          sm.delete(key);
        } else {
          sm.set(key, prevVal);
        }
      }
    }
  }, 'protected-range-revert');

  if (rejectedCount === 0) {
    return { rejectedCount: 0, correctionUpdate: null };
  }
  return {
    rejectedCount,
    correctionUpdate: Y.encodeStateAsUpdate(doc, beforeCorrection),
  };
}
