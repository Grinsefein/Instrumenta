import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getConditionalFormattingStyle,
  resolveAlternatingBandBounds,
  resolveCellStyle,
  resolveConditionalRulesBounds,
  stripRedundantStyleDefaults,
  stripStyleKeys,
} from './layeredStyles';
import type { AlternatingColorBand, CellStyle, ConditionalRule } from '../types';

test('enforces strict precedence: SheetDefault < AlternatingBands < Col < Row < Cell < Conditional', () => {
  const rowIndexById = new Map([['r0', 0], ['r1', 1], ['r2', 2]]);
  const colIndexById = new Map([['c0', 0], ['c1', 1]]);

  const defaultStyle: CellStyle = { bg: '#FFFFFF', color: '#111111', fontSize: 12, align: 'left' };
  const bands: AlternatingColorBand[] = [
    { id: 'b1', r1Id: 'r0', c1Id: 'c0', r2Id: 'r2', c2Id: 'c1', headerBg: '#E6F4EA', headerBold: true, oddBg: '#F8FAFD', evenBg: '#FFFFFF' },
  ];
  const resolvedBands = bands
    .map((b) => resolveAlternatingBandBounds(b, rowIndexById, colIndexById))
    .filter((x): x is NonNullable<typeof x> => x !== null);

  // Layer 1 + 2: band header beats SheetDefault
  const r0c0 = resolveCellStyle({ row: 0, col: 0, rowId: 'r0', colId: 'c0', defaultStyle, resolvedBands });
  assert.equal(r0c0.bg, '#E6F4EA');
  assert.equal(r0c0.bold, true);
  assert.equal(r0c0.fontSize, 12);

  // Layer 3: ColStyle beats AlternatingBand & SheetDefault
  const colStyles: Record<string, CellStyle> = { c1: { bg: '#FEF7E0', format: 'currency', align: 'right' } };
  const r1c1Col = resolveCellStyle({ row: 1, col: 1, rowId: 'r1', colId: 'c1', defaultStyle, resolvedBands, colStyles });
  assert.equal(r1c1Col.bg, '#FEF7E0');
  assert.equal(r1c1Col.format, 'currency');
  assert.equal(r1c1Col.align, 'right');

  // Layer 4: RowStyle beats ColStyle
  const rowStyles: Record<string, CellStyle> = { r1: { bg: '#E8F0FE', italic: true } };
  const r1c1Row = resolveCellStyle({ row: 1, col: 1, rowId: 'r1', colId: 'c1', defaultStyle, resolvedBands, colStyles, rowStyles });
  assert.equal(r1c1Row.bg, '#E8F0FE');
  assert.equal(r1c1Row.italic, true);
  assert.equal(r1c1Row.format, 'currency'); // inherited from ColStyle

  // Layer 5: CellStyle beats RowStyle
  const cellStyle: CellStyle = { bg: '#F3E8FD', bold: true };
  const r1c1Cell = resolveCellStyle({ row: 1, col: 1, rowId: 'r1', colId: 'c1', defaultStyle, resolvedBands, colStyles, rowStyles, cellStyle });
  assert.equal(r1c1Cell.bg, '#F3E8FD');
  assert.equal(r1c1Cell.bold, true);
  assert.equal(r1c1Cell.italic, true);

  // Layer 6: ConditionalFormatting beats CellStyle for bg/color
  const rules: ConditionalRule[] = [
    { id: 'cf1', range: 'B2:B2', r1Id: 'r1', c1Id: 'c1', r2Id: 'r1', c2Id: 'c1', operator: 'lt', value: '0', bg: '#FCE8E6', color: '#C5221F' },
  ];
  const resolvedRules = resolveConditionalRulesBounds(rules, rowIndexById, colIndexById);
  const condStyle = getConditionalFormattingStyle(1, 1, -50, resolvedRules);
  const r1c1Cond = resolveCellStyle({ row: 1, col: 1, rowId: 'r1', colId: 'c1', defaultStyle, resolvedBands, colStyles, rowStyles, cellStyle, conditionalStyle: condStyle });
  assert.equal(r1c1Cond.bg, '#FCE8E6');
  assert.equal(r1c1Cond.color, '#C5221F');
  assert.equal(r1c1Cond.bold, true);
});

test('merges nested borders side-by-side across layers', () => {
  const res = resolveCellStyle({
    row: 0,
    col: 0,
    rowId: 'r0',
    colId: 'c0',
    colStyles: { c0: { borders: { right: { color: '#111', width: 1 } } } },
    rowStyles: { r0: { borders: { bottom: { color: '#333', width: 2 } } } },
  });
  assert.deepEqual(res.borders, {
    right: { color: '#111', width: 1 },
    bottom: { color: '#333', width: 2 },
  });
});

test('strips redundant style defaults and explicit keys cleanly', () => {
  assert.deepEqual(
    stripRedundantStyleDefaults({ bold: false, italic: false, format: 'currency', rotation: 0 }),
    { format: 'currency' }
  );
  assert.equal(stripRedundantStyleDefaults({ bold: false, format: 'general' }), undefined);
  assert.equal(stripStyleKeys({ bold: true }, ['bold']), undefined);
  assert.deepEqual(stripStyleKeys({ bold: true, italic: true }, ['bold']), { italic: true });
});
