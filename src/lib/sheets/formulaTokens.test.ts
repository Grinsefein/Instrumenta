import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSheetAxisIndex,
  buildWorkbookAxisIndex,
  compileFormulaToTokens,
  decompileFormulaToA1,
  adjustRangeTokensForDelete,
  hasFormulaTokens,
} from './formulaTokens';

function makeWorkbook() {
  const s1 = buildSheetAxisIndex('s1', 'Budget', ['r0', 'r1', 'r2', 'r3', 'r4'], ['c0', 'c1', 'c2', 'c3']);
  const s2 = buildSheetAxisIndex('s2', 'Q1 Sales', ['x0', 'x1', 'x2'], ['y0', 'y1']);
  return buildWorkbookAxisIndex([s1, s2]);
}

test('compiles and decompiles A1 refs and ranges preserving $ absolute markers', () => {
  const wb = makeWorkbook();
  const compiled = compileFormulaToTokens('=SUM(B2:B4)+$C$1+$A2+D$3', wb, 's1');
  assert.equal(hasFormulaTokens(compiled), true);
  assert.equal(compiled, '=SUM(@{c1,r1}:@{c1,r3})+@{$c2,$r0}+@{$c0,r1}+@{c3,$r2}');
  assert.equal(decompileFormulaToA1(compiled, wb, 's1'), '=SUM(B2:B4)+$C$1+$A2+D$3');
});

test('ignores string literals and function names during compilation', () => {
  const wb = makeWorkbook();
  const compiled = compileFormulaToTokens('=IF(A1="B2:B5","C3",SUM(B2:B3))', wb, 's1');
  assert.equal(compiled, '=IF(@{c0,r0}="B2:B5","C3",SUM(@{c1,r1}:@{c1,r2}))');
  assert.equal(decompileFormulaToA1(compiled, wb, 's1'), '=IF(A1="B2:B5","C3",SUM(B2:B3))');
});

test('cross-sheet references survive sheet renames and target row insertions', () => {
  const wb = makeWorkbook();
  const compiled = compileFormulaToTokens("='Q1 Sales'!$B$2+SUM('Q1 Sales'!A1:A2)", wb, 's1');
  assert.equal(compiled, '=@{s2!$y1,$x1}+SUM(@{s2!y0,x0}:@{s2!y0,x1})');

  // Rename sheet s2 and insert a new row at top of s2
  const s1 = buildSheetAxisIndex('s1', 'Budget', ['r0', 'r1', 'r2', 'r3', 'r4'], ['c0', 'c1', 'c2', 'c3']);
  const s2Renamed = buildSheetAxisIndex('s2', 'Sales 2026', ['x_new', 'x0', 'x1', 'x2'], ['y0', 'y1']);
  const wbAfter = buildWorkbookAxisIndex([s1, s2Renamed]);

  assert.equal(
    decompileFormulaToA1(compiled, wbAfter, 's1'),
    "='Sales 2026'!$B$3+SUM('Sales 2026'!A2:A3)"
  );
});

test('inserting and sorting rows updates decompiled A1 notation dynamically', () => {
  const wb = makeWorkbook();
  const formula = compileFormulaToTokens('=B2-C2', wb, 's1');

  // Insert row at index 1 and swap r1 with r3
  const s1Updated = buildSheetAxisIndex(
    's1',
    'Budget',
    ['r0', 'r_new', 'r3', 'r2', 'r1', 'r4'],
    ['c0', 'c1', 'c2', 'c3']
  );
  const wbAfter = buildWorkbookAxisIndex([s1Updated]);
  assert.equal(decompileFormulaToA1(formula, wbAfter, 's1'), '=B5-C5');
});

test('deleted single-cell token decompiles to #REF!', () => {
  const wb = makeWorkbook();
  const compiled = compileFormulaToTokens('=B2+C3', wb, 's1');

  const s1After = buildSheetAxisIndex('s1', 'Budget', ['r0', 'r2', 'r3', 'r4'], ['c0', 'c1', 'c2', 'c3']);
  const wbAfter = buildWorkbookAxisIndex([s1After]);
  assert.equal(decompileFormulaToA1(compiled, wbAfter, 's1'), '=#REF!+C2');
});

test('adjustRangeTokensForDelete contracts range endpoints instead of producing #REF!', () => {
  const wb = makeWorkbook();
  const compiled = compileFormulaToTokens('=SUM(B2:B4)', wb, 's1');
  const contracted = adjustRangeTokensForDelete(compiled, 's1', 's1', 'row', 'r1', ['r0', 'r1', 'r2', 'r3', 'r4']);
  const s1After = buildSheetAxisIndex('s1', 'Budget', ['r0', 'r2', 'r3', 'r4'], ['c0', 'c1', 'c2', 'c3']);
  assert.equal(decompileFormulaToA1(contracted, buildWorkbookAxisIndex([s1After]), 's1'), '=SUM(B2:B3)');

  // Deleting entire single-row range turns it into #REF!
  const single = compileFormulaToTokens('=SUM(B2:B2)', wb, 's1');
  const deletedSingle = adjustRangeTokensForDelete(single, 's1', 's1', 'row', 'r1', ['r0', 'r1', 'r2', 'r3', 'r4']);
  assert.equal(deletedSingle, '=SUM(#REF!)');
});
