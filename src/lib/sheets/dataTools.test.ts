import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeColumnStats,
  computeHiddenRows,
  computePivotTable,
  pickReadableTextColor,
  resolveColorScaleBg,
} from './dataTools';

test('computePivotTable aggregates rows and optional column breakdown', () => {
  const data = [
    ['Dept', 'Quarter', 'Amount'],
    ['Eng', 'Q1', '100'],
    ['Eng', 'Q2', '150'],
    ['Ops', 'Q1', '50'],
    ['Ops', 'Q2', '75'],
  ];
  const pivot = computePivotTable(data, { rowCol: 0, colCol: 1, valueCol: 2, agg: 'sum' });
  assert.deepEqual(pivot.headers, ['Dept', 'Q1', 'Q2', 'Total']);
  assert.deepEqual(pivot.rows, [
    ['Eng', 100, 150, 250],
    ['Ops', 50, 75, 125],
  ]);
  assert.deepEqual(pivot.totalsRow, ['Grand Total', 150, 225, 375]);
  assert.equal(pivot.grandTotal, 375);
});

test('computeColumnStats returns summary metrics, histogram bins, and frequencies', () => {
  const stats = computeColumnStats(['10', '20', '20', '30', '40', ''], 4);
  assert.equal(stats.nonEmptyCount, 5);
  assert.equal(stats.emptyCount, 1);
  assert.equal(stats.uniqueCount, 4);
  assert.equal(stats.numericCount, 5);
  assert.equal(stats.sum, 120);
  assert.equal(stats.avg, 24);
  assert.equal(stats.median, 20);
  assert.equal(stats.histogram.length, 4);
  assert.equal(stats.histogram.reduce((s, b) => s + b.count, 0), 5);
  assert.deepEqual(stats.frequencies[0], { value: '20', count: 2 });
});

test('computeHiddenRows filters via private FilterView and Slicers while keeping header rows', () => {
  const grid = [
    ['Name', 'Dept', 'Cost'],
    ['Alice', 'Eng', '120'],
    ['Bob', 'Ops', '60'],
    ['Cara', 'Eng', '80'],
  ];
  const hidden = computeHiddenRows(
    grid.length,
    (r, c) => grid[r]?.[c] ?? '',
    {
      id: 'fv1',
      sheetId: 's1',
      name: 'High cost',
      criteria: [{ col: 2, operator: 'gt', value: '70' }],
    },
    [{ id: 'sl1', sheetId: 's1', col: 1, title: 'Dept', selectedValues: ['Eng'] }],
    1,
  );
  assert.equal(hidden.has(0), false);
  assert.equal(hidden.has(1), false);
  assert.equal(hidden.has(2), true);
  assert.equal(hidden.has(3), false);
});

test('resolveColorScaleBg interpolates 2-color and 3-color scales and picks readable ink', () => {
  const low = resolveColorScaleBg(0, { minColor: '#ff0000', midColor: '#ffffff', maxColor: '#00ff00' }, 0, 100);
  const mid = resolveColorScaleBg(50, { minColor: '#ff0000', midColor: '#ffffff', maxColor: '#00ff00' }, 0, 100);
  const high = resolveColorScaleBg(100, { minColor: '#ff0000', midColor: '#ffffff', maxColor: '#00ff00' }, 0, 100);
  assert.equal(low, '#ff0000');
  assert.equal(mid, '#ffffff');
  assert.equal(high, '#00ff00');
  assert.equal(pickReadableTextColor('#ffffff'), '#1F1F1F');
  assert.equal(pickReadableTextColor('#0D5524'), '#FFFFFF');
});
