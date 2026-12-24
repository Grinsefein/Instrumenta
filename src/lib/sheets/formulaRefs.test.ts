import test from 'node:test';
import assert from 'node:assert/strict';
import { extractFormulaReferences, generateAutoFillValues } from './formulaRefs';

test('extractFormulaReferences highlights plain, range, absolute, and cross-sheet refs while ignoring strings', () => {
  const spans = extractFormulaReferences('=SUM(B2:B7)+C9+Budget!$D$4+"A1:Z9"+AVERAGE(B2:B7)');
  assert.equal(spans.length, 4);
  assert.equal(spans[0].token, 'B2:B7');
  assert.equal(spans[0].r1, 1);
  assert.equal(spans[0].c1, 1);
  assert.equal(spans[0].r2, 6);
  assert.equal(spans[0].c2, 1);

  assert.equal(spans[1].token, 'C9');
  assert.notEqual(spans[1].color, spans[0].color);

  assert.equal(spans[2].sheetName, 'Budget');
  assert.equal(spans[2].r1, 3);
  assert.equal(spans[2].c1, 3);

  // Repeated B2:B7 gets the same deterministic color
  assert.equal(spans[3].color, spans[0].color);
});

test('extractFormulaReferences returns empty list for non-formulas', () => {
  assert.deepEqual(extractFormulaReferences('B2:B7'), []);
  assert.deepEqual(extractFormulaReferences(''), []);
});

test('generateAutoFillValues extrapolates numeric series and single label numbers', () => {
  assert.deepEqual(generateAutoFillValues(['10', '20', '30'], 3, 'down', 'row'), ['40', '50', '60']);
  assert.deepEqual(generateAutoFillValues(['Q1'], 3, 'right', 'col'), ['Q2', 'Q3', 'Q4']);
  assert.deepEqual(generateAutoFillValues(['Item 1'], 2, 'down', 'row'), ['Item 2', 'Item 3']);
});

test('generateAutoFillValues cycles German and English months and weekdays', () => {
  assert.deepEqual(generateAutoFillValues(['Januar'], 3, 'right', 'col'), ['Februar', 'März', 'April']);
  assert.deepEqual(generateAutoFillValues(['Mon', 'Wed'], 2, 'down', 'row'), ['Fri', 'Sun']);
  assert.deepEqual(generateAutoFillValues(['Mo'], 2, 'right', 'col'), ['Di', 'Mi']);
});

test('generateAutoFillValues shifts relative formula references while preserving absolute anchors', () => {
  const filled = generateAutoFillValues(['=B2*$D$1'], 3, 'down', 'row');
  assert.deepEqual(filled, ['=B3*$D$1', '=B4*$D$1', '=B5*$D$1']);
});

test('generateAutoFillValues extrapolates ISO, German, and US date patterns', () => {
  assert.deepEqual(generateAutoFillValues(['2026-01-10'], 2, 'down', 'row'), ['2026-01-11', '2026-01-12']);
  assert.deepEqual(generateAutoFillValues(['2026-01-01', '2026-01-08'], 2, 'down', 'row'), ['2026-01-15', '2026-01-22']);
  assert.deepEqual(generateAutoFillValues(['2026-01-15', '2026-02-15'], 2, 'down', 'row'), ['2026-03-15', '2026-04-15']);
  assert.deepEqual(generateAutoFillValues(['15.01.2026'], 2, 'down', 'row'), ['16.01.2026', '17.01.2026']);
  assert.deepEqual(generateAutoFillValues(['1/5/2026', '1/7/2026'], 2, 'down', 'row'), ['1/9/2026', '1/11/2026']);
});
