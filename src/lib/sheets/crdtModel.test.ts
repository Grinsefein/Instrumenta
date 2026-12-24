import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import {
  createSheetInCRDT,
  deleteColInCRDT,
  deleteRowInCRDT,
  getSheetCRDTHandles,
  insertColInCRDT,
  insertRowInCRDT,
  isLegacyCellKey,
  migrateWorkbookToStableIds,
  projectWorkbook,
  reorderRowsInCRDT,
  stableCellKey,
} from './crdtModel';
import { compileFormulaToTokens } from './formulaTokens';
import { FormulaEngine } from './formulaEngine';
import type { CellData, CellStyle, SheetMeta } from '../types';

function makeLegacyDoc(): Y.Doc {
  const doc = new Y.Doc();
  const sheetsArr = doc.getArray<SheetMeta>('sheets');
  const cellsRoot = doc.getMap<Y.Map<CellData>>('cells');
  sheetsArr.push([
    {
      id: 's1',
      name: 'Budget',
      rowCount: 20,
      colCount: 6,
      frozenRows: 1,
      frozenCols: 0,
      colWidths: { 0: 180, 1: 120 },
      rowHeights: { 0: 32 },
      mergedCells: [{ r1: 0, c1: 0, r2: 0, c2: 1 }],
      protectedRanges: [{ id: 'p1', range: 'D2:D4', description: 'Locked' }],
      conditionalRules: [{ id: 'cf1', range: 'B2:B4', operator: 'lt', value: '0', bg: '#FCE8E6', color: '#C5221F' }],
    },
    {
      id: 's2',
      name: 'Summary',
      rowCount: 10,
      colCount: 4,
      frozenRows: 0,
      frozenCols: 0,
      colWidths: {},
      rowHeights: {},
    },
  ]);

  const s1 = new Y.Map<CellData>();
  s1.set('0:0', { value: 'Item', style: { bold: true } });
  s1.set('0:1', { value: 'Amount', style: { bold: true } });
  s1.set('1:0', { value: 'Hosting' });
  s1.set('1:1', { value: '100', style: { bold: false, format: 'currency' } });
  s1.set('2:0', { value: 'Design' });
  s1.set('2:1', { value: '250', style: { bold: false, format: 'currency' } });
  s1.set('3:0', { value: 'Total' });
  s1.set('3:1', { value: '=SUM(B2:B3)' });
  s1.set('4:1', { value: '=B2*2+$B$3', note: 'Cross-check' });
  cellsRoot.set('s1', s1);

  const s2 = new Y.Map<CellData>();
  s2.set('0:0', { value: '=Budget!B4' });
  cellsRoot.set('s2', s2);

  return doc;
}

test('auto-migrates legacy A1 sheets idempotently and preserves formulas/metadata', () => {
  const doc = makeLegacyDoc();
  const migrated = migrateWorkbookToStableIds(doc);
  assert.equal(migrated, true);

  // Second run is a no-op
  assert.equal(migrateWorkbookToStableIds(doc), false);

  const h = getSheetCRDTHandles(doc);
  const s1Map = h.cellsRoot.get('s1')!;
  for (const k of s1Map.keys()) {
    assert.equal(isLegacyCellKey(k), false, `Expected stable key, got legacy key ${k}`);
  }

  // Raw stored formulas use stable tokens
  const totalCell = s1Map.get(stableCellKey('r_3', 'c_1')) as CellData;
  assert.equal(totalCell.value, '=SUM(@{c_1,r_1}:@{c_1,r_2})');

  // Redundant bold: false was stripped so column styles can apply cleanly
  const hostingAmt = s1Map.get(stableCellKey('r_1', 'c_1')) as CellData;
  assert.equal(hostingAmt.style?.bold, undefined);
  assert.equal(hostingAmt.style?.format, 'currency');

  // Projected workbook decompiles live A1 notation and evaluates identically
  const proj = projectWorkbook(doc);
  assert.equal(proj.byId.s1.cellsByPos['3:1'].value, '=SUM(B2:B3)');
  assert.equal(proj.byId.s2.cellsByPos['0:0'].value, '=Budget!B4');
  assert.equal(proj.byId.s1.meta.colWidths[0], 180);
  assert.equal(proj.byId.s1.meta.rowHeights[0], 32);

  const engine = new FormulaEngine({ sheets: proj.rawBySheetName, defaultSheetName: 'Budget' });
  assert.equal(engine.evaluateCell('Budget', 3, 1), 350);
  assert.equal(engine.evaluateCell('Summary', 0, 0), 350);
});

test('concurrent row/col insertions on two Y.Docs preserve formula targets without corruption', () => {
  const docA = makeLegacyDoc();
  migrateWorkbookToStableIds(docA);

  const docB = new Y.Doc();
  Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));

  // Client A inserts a row above row 2 (index 1)
  insertRowInCRDT(docA, 's1', 1);
  // Client B concurrently inserts a column before column B (index 1)
  insertColInCRDT(docB, 's1', 1);

  // Sync both ways (CRDT merge)
  const updateFromA = Y.encodeStateAsUpdate(docA);
  const updateFromB = Y.encodeStateAsUpdate(docB);
  Y.applyUpdate(docA, updateFromB);
  Y.applyUpdate(docB, updateFromA);

  const projA = projectWorkbook(docA);
  const projB = projectWorkbook(docB);

  // Both peers converge identically
  assert.deepEqual(projA.byId.s1.axis.rowIds, projB.byId.s1.axis.rowIds);
  assert.deepEqual(projA.byId.s1.axis.colIds, projB.byId.s1.axis.colIds);

  // Total formula shifted from SUM(B2:B3) -> SUM(C3:C4) and still evaluates to 350!
  assert.equal(projA.byId.s1.cellsByPos['4:2'].value, '=SUM(C3:C4)');
  assert.equal(projA.byId.s1.cellsByPos['5:2'].value, '=C3*2+$C$4');
  assert.equal(projA.byId.s2.cellsByPos['0:0'].value, '=Budget!C5');

  const engine = new FormulaEngine({ sheets: projA.rawBySheetName, defaultSheetName: 'Budget' });
  assert.equal(engine.evaluateCell('Budget', 4, 2), 350);
  assert.equal(engine.evaluateCell('Budget', 5, 2), 450);
  assert.equal(engine.evaluateCell('Summary', 0, 0), 350);
});

test('sorting rows via rowOrder keeps formulas attached to original row data', () => {
  const doc = makeLegacyDoc();
  migrateWorkbookToStableIds(doc);

  // Swap row 1 (Hosting: 100) and row 2 (Design: 250) -> Design first, Hosting second
  reorderRowsInCRDT(doc, 's1', 1, ['r_2', 'r_1']);

  const proj = projectWorkbook(doc);
  assert.equal(proj.byId.s1.cellsByPos['1:0'].value, 'Design');
  assert.equal(proj.byId.s1.cellsByPos['2:0'].value, 'Hosting');

  // Formula '=B2*2+$B$3' originally pointed to Hosting (r_1) and Design (r_2)
  // After swap, Hosting is B3 and Design is B2!
  assert.equal(proj.byId.s1.cellsByPos['4:1'].value, '=B3*2+$B$2');

  const engine = new FormulaEngine({ sheets: proj.rawBySheetName, defaultSheetName: 'Budget' });
  assert.equal(engine.evaluateCell('Budget', 4, 1), 450);
  assert.equal(engine.evaluateCell('Budget', 3, 1), 350);
});

test('deleting a row updates range endpoints and evaluates deleted single-cell refs as #REF!', () => {
  const doc = makeLegacyDoc();
  migrateWorkbookToStableIds(doc);

  // Delete row 1 (Hosting, r_1)
  deleteRowInCRDT(doc, 's1', 1);

  const proj = projectWorkbook(doc);
  // Total SUM(B2:B3) contracted to SUM(B2:B2) -> evaluates to 250
  assert.equal(proj.byId.s1.cellsByPos['2:1'].value, '=SUM(B2:B2)');
  // '=B2*2+$B$3' now references deleted r_1 -> '#REF!*2+$B$2'
  assert.equal(proj.byId.s1.cellsByPos['3:1'].value, '=#REF!*2+$B$2');

  const engine = new FormulaEngine({ sheets: proj.rawBySheetName, defaultSheetName: 'Budget' });
  assert.equal(engine.evaluateCell('Budget', 2, 1), 250);
  const broken = engine.evaluateCell('Budget', 3, 1);
  assert.equal(typeof broken === 'object' && broken !== null && '__error' in broken && broken.code, '#REF!');

  // Delete col 0 (Item) -> B becomes A
  deleteColInCRDT(doc, 's1', 0);
  const proj2 = projectWorkbook(doc);
  assert.equal(proj2.byId.s1.cellsByPos['2:0'].value, '=SUM(A2:A2)');
});

test('full-column styling and alternating colors take O(1) storage without creating cell entries', () => {
  const doc = new Y.Doc();
  createSheetInCRDT(doc, {
    id: 's1',
    name: 'Big',
    rowCount: 1000,
    colCount: 26,
    frozenRows: 0,
    frozenCols: 0,
    colWidths: {},
    rowHeights: {},
  });

  const h = getSheetCRDTHandles(doc);
  const cs = h.colStylesRoot.get('s1')!;
  cs.set('c_3', { bold: true, format: 'currency', bg: '#E6F4EA' } as CellStyle);

  const ss = h.sheetStylesRoot.get('s1')!;
  ss.set('alternatingBands', [
    { id: 'band1', r1Id: 'r_0', c1Id: 'c_0', r2Id: 'r_999', c2Id: 'c_5', oddBg: '#F8FAFD', evenBg: '#FFFFFF' },
  ]);

  // Zero cell entries were created!
  assert.equal(h.cellsRoot.get('s1')!.size, 0);
  assert.equal(cs.size, 1);

  const proj = projectWorkbook(doc);
  assert.equal(proj.byId.s1.colStyles['c_3'].format, 'currency');
  assert.equal(proj.byId.s1.alternatingBands.length, 1);

  // Also test compiling formula on newly created sheet
  const compiled = compileFormulaToTokens('=SUM(D1:D5)', proj.workbookAxis, 's1');
  assert.equal(compiled, '=SUM(@{c_3,r_0}:@{c_3,r_4})');
});
