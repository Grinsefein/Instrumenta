import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FormulaEngine,
  colToLetter,
  letterToCol,
  isError,
  shiftFormulaRefs,
  formatCellValue,
} from './formulaEngine';
import { parseCsv, serializeCsv } from './csv';

test('column letter conversions round-trip accurately', () => {
  assert.equal(colToLetter(0), 'A');
  assert.equal(colToLetter(25), 'Z');
  assert.equal(colToLetter(26), 'AA');
  assert.equal(letterToCol('A'), 0);
  assert.equal(letterToCol('Z'), 25);
  assert.equal(letterToCol('AA'), 26);
});

test('formula engine evaluates arithmetic, precedence, and percentages', () => {
  const engine = new FormulaEngine({
    defaultSheetName: 'Sheet1',
    sheets: {
      Sheet1: {
        '0:0': '=2+3*4',
        '1:0': '=(2+3)*4',
        '2:0': '=2^3',
        '3:0': '=100*15%',
        '4:0': '=10/0',
      },
    },
  });
  assert.equal(engine.evaluateCell('Sheet1', 0, 0), 14);
  assert.equal(engine.evaluateCell('Sheet1', 1, 0), 20);
  assert.equal(engine.evaluateCell('Sheet1', 2, 0), 8);
  assert.equal(engine.evaluateCell('Sheet1', 3, 0), 15);
  const divErr = engine.evaluateCell('Sheet1', 4, 0);
  assert.equal(isError(divErr) && divErr.code, '#DIV/0!');
});

test('formula engine evaluates ranges, conditionals, lookups, and cross-sheet refs', () => {
  const engine = new FormulaEngine({
    defaultSheetName: 'Budget',
    sheets: {
      Budget: {
        '0:0': 'Team', '0:1': 'Planned', '0:2': 'Actual',
        '1:0': 'Eng', '1:1': '100', '1:2': '90',
        '2:0': 'Ops', '2:1': '50', '2:2': '60',
        '3:0': 'Design', '3:1': '40', '3:2': '30',
        '4:1': '=SUM(B2:B4)',
        '4:2': '=AVERAGE(C2:C4)',
        '5:0': '=SUMIF(A2:A4,"Eng",B2:B4)',
        '5:1': '=COUNTIF(C2:C4,">50")',
        '5:2': '=IF(C2<=B2,"OK","Over")',
        '6:0': '=VLOOKUP("Design",A2:C4,3,FALSE)',
        '6:1': '=XLOOKUP("Ops",A2:A4,C2:C4)',
        '6:2': '=INDEX(B2:B4,2)',
        '7:0': '=MATCH("Ops",A2:A4,0)',
        '7:1': '=IFERROR(1/0,42)',
        '7:2': '=CONCAT(LEFT(A2,2),"-",UPPER(A3))',
      },
      Summary: {
        '0:0': '=Budget!B5',
      },
    },
  });

  assert.equal(engine.evaluateCell('Budget', 4, 1), 190);
  assert.equal(engine.evaluateCell('Budget', 4, 2), 60);
  assert.equal(engine.evaluateCell('Budget', 5, 0), 100);
  assert.equal(engine.evaluateCell('Budget', 5, 1), 2);
  assert.equal(engine.evaluateCell('Budget', 5, 2), 'OK');
  assert.equal(engine.evaluateCell('Budget', 6, 0), 30);
  assert.equal(engine.evaluateCell('Budget', 6, 1), 60);
  assert.equal(engine.evaluateCell('Budget', 6, 2), 50);
  assert.equal(engine.evaluateCell('Budget', 7, 0), 2);
  assert.equal(engine.evaluateCell('Budget', 7, 1), 42);
  assert.equal(engine.evaluateCell('Budget', 7, 2), 'En-OPS');
  assert.equal(engine.evaluateCell('Summary', 0, 0), 190);
});

test('formula engine detects circular references cleanly', () => {
  const engine = new FormulaEngine({
    defaultSheetName: 'Sheet1',
    sheets: {
      Sheet1: {
        '0:0': '=B1+1',
        '0:1': '=A1+1',
      },
    },
  });
  const res = engine.evaluateCell('Sheet1', 0, 0);
  assert.equal(isError(res) && res.code, '#CIRC!');
});

test('shiftFormulaRefs preserves absolute references', () => {
  assert.equal(shiftFormulaRefs('=A1+$B$2+C$3+$D4', 2, 1), '=B3+$B$2+D$3+$D6');
});

test('formatCellValue renders currency and percent properly', () => {
  assert.equal(formatCellValue(1234.5, 'currency'), '$1,234.50');
  assert.equal(formatCellValue(0.856, 'percent'), '85.6%');
});

test('CSV export neutralizes formula injection payloads', () => {
  const csv = serializeCsv([
    ['Name', 'Formula'],
    ['Alice', '=CMD|"/C calc"!A0'],
    ['Bob', '+123'],
    ['Note', 'Hello, "world"'],
  ]);
  assert.ok(csv.includes("'=CMD"));
  assert.ok(csv.includes("'+123"));
  assert.ok(csv.includes('"Hello, ""world"""'));

  const parsed = parseCsv('A,B\n"1,000","Line ""quoted"""');
  assert.deepEqual(parsed, [
    ['A', 'B'],
    ['1,000', 'Line "quoted"'],
  ]);
});
