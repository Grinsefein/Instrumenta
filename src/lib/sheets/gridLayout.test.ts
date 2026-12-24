import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMergeLookup,
  computeTextOverflowCols,
  createStatsAccumulator,
  expandSelectionForMerges,
  finalizeStatsAccumulator,
  findAdjacentFillEndRow,
  formatRefRange,
  getChipColors,
  insertOrReplacePointedRef,
  isCellInProtectedRange,
  isCheckboxCell,
  isCheckboxChecked,
  isFormulaPointingPosition,
  parseProtectedRanges,
  pushStatValue,
  toggleCheckboxValue,
  wrapTextLines,
} from './gridLayout';
import type { CellData } from '../types';

test('merge lookup expands overlapping selection ranges transitively', () => {
  const lookup = buildMergeLookup([
    { r1: 0, c1: 0, r2: 1, c2: 2 },
    { r1: 1, c1: 2, r2: 2, c2: 3 },
  ]);
  const expanded = expandSelectionForMerges(0, 1, 0, 1, lookup);
  assert.deepEqual(expanded, { r1: 0, c1: 0, r2: 2, c2: 3 });
});

test('protected range matching detects interior and boundary cells', () => {
  const parsed = parseProtectedRanges([{ id: 'p1', range: 'B2:D4', description: 'Locked' }]);
  assert.ok(isCellInProtectedRange(1, 1, parsed));
  assert.ok(isCellInProtectedRange(3, 3, parsed));
  assert.equal(isCellInProtectedRange(0, 1, parsed), null);
  assert.equal(isCellInProtectedRange(4, 2, parsed), null);
});

test('checkbox helpers detect and toggle both glyph and boolean styles', () => {
  const glyphUnchecked: CellData = { value: '☐ Ship v2' };
  assert.equal(isCheckboxCell(glyphUnchecked), true);
  assert.equal(isCheckboxChecked(glyphUnchecked), false);
  assert.equal(toggleCheckboxValue(glyphUnchecked), '☑ Ship v2');

  const boolChecked: CellData = { value: 'TRUE', style: { checkbox: true } };
  assert.equal(isCheckboxCell(boolChecked), true);
  assert.equal(isCheckboxChecked(boolChecked), true);
  assert.equal(toggleCheckboxValue(boolChecked), 'FALSE');
});

test('getChipColors returns deterministic status colors and custom overrides', () => {
  const done = getChipColors('Done');
  const blocked = getChipColors('Blocked');
  assert.notEqual(done.bg, blocked.bg);
  assert.deepEqual(getChipColors('Custom', { Custom: { bg: '#111111', fg: '#ffffff' } }), {
    bg: '#111111',
    fg: '#ffffff',
  });
});

test('computeTextOverflowCols scans empty neighbor cells and stops at occupied ones', () => {
  const occupied = new Set(['0:3']);
  const span = computeTextOverflowCols(
    0,
    1,
    'left',
    260,
    100,
    10,
    () => 100,
    (r, c) => !occupied.has(`${r}:${c}`)
  );
  assert.deepEqual(span, { startCol: 1, endCol: 2 });

  const rightSpan = computeTextOverflowCols(
    0,
    4,
    'right',
    240,
    100,
    10,
    () => 100,
    (r, c) => !occupied.has(`${r}:${c}`)
  );
  assert.deepEqual(rightSpan, { startCol: 4, endCol: 4 });
});

test('wrapTextLines wraps paragraphs and long tokens cleanly', () => {
  const lines = wrapTextLines('Alpha Beta Gamma Delta\nOne', 100, (s) => s.length * 10);
  assert.ok(lines.length >= 3);
  assert.equal(lines[lines.length - 1], 'One');
});

test('formula pointing helpers detect insertion context and replace active pointed ref', () => {
  assert.equal(isFormulaPointingPosition('=', 1), true);
  assert.equal(isFormulaPointingPosition('=SUM(', 5), true);
  assert.equal(isFormulaPointingPosition('=A1+', 4), true);
  assert.equal(isFormulaPointingPosition('=SUM(A1,', 8), true);
  assert.equal(isFormulaPointingPosition('=SUM(A1)', 8), false);
  assert.equal(isFormulaPointingPosition('="hello+', 8), false);

  const ins = insertOrReplacePointedRef('=SUM(', 5, formatRefRange(1, 1, 3, 1), null);
  assert.equal(ins.nextFormula, '=SUM(B2:B4');
  assert.equal(ins.nextCaret, 10);

  const rep = insertOrReplacePointedRef(ins.nextFormula, ins.nextCaret, 'B2:B6', {
    ...ins.span,
    anchorRow: 1,
    anchorCol: 1,
  });
  assert.equal(rep.nextFormula, '=SUM(B2:B6');
});

test('findAdjacentFillEndRow scans left then right contiguous column', () => {
  const cells: Record<string, CellData> = {
    '0:0': { value: 'Jan' },
    '1:0': { value: 'Feb' },
    '2:0': { value: 'Mar' },
    '3:0': { value: 'Apr' },
    '0:1': { value: '100' },
  };
  assert.equal(findAdjacentFillEndRow(cells, 0, 0, 1, 1, 100), 3);
  assert.equal(findAdjacentFillEndRow(cells, 0, 0, 3, 3, 100), null);
});

test('stats accumulator computes sum, avg, min, max, count accurately', () => {
  const acc = createStatsAccumulator();
  [10, 'abc', 25, -5, NaN, 50].forEach((v) => pushStatValue(acc, v));
  const stats = finalizeStatsAccumulator(acc);
  assert.deepEqual(stats, {
    sum: 80,
    avg: 20,
    min: -5,
    max: 50,
    count: 4,
  });
});
