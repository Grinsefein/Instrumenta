import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FormulaEngine,
  colToLetter,
  letterToCol,
  isError,
  shiftFormulaRefs,
  formatCellValue,
  parseSparklineValue,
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

test('expanded standard functions: ROUND*, SUBTOTAL, SUMPRODUCT, COUNTBLANK, TEXTJOIN, REGEX*, dates', () => {
  const engine = new FormulaEngine({
    defaultSheetName: 'S',
    sheets: {
      S: {
        '0:0': '10', '0:1': '2',
        '1:0': '20', '1:1': '3',
        '2:0': '',   '2:1': '5',
        '3:0': '=0.1+0.2',
        '3:1': '=ROUNDUP(1.231,2)',
        '3:2': '=ROUNDDOWN(1.239,2)',
        '4:0': '=SUMPRODUCT(A1:A3,B1:B3)',
        '4:1': '=SUBTOTAL(9,A1:A3)',
        '4:2': '=COUNTBLANK(A1:A3)',
        '5:0': '=TEXTJOIN(", ",TRUE,"Eng","","Ops")',
        '5:1': '=REGEXMATCH("abc-123","^[a-z]+-\\d+$")',
        '5:2': '=REGEXEXTRACT("Order #425","\\d+")',
        '6:0': '=REGEXREPLACE("foo-bar","-",":")',
        '6:1': '=DATEDIF("2026-01-01","2026-01-11","D")',
        '6:2': '=NETWORKDAYS("2026-01-05","2026-01-09")',
        '7:0': '=EDATE("2026-01-15",2)',
        '7:1': '=EOMONTH("2026-02-10",0)',
      },
    },
  });
  assert.equal(engine.evaluateCell('S', 3, 0), 0.3);
  assert.equal(engine.evaluateCell('S', 3, 1), 1.24);
  assert.equal(engine.evaluateCell('S', 3, 2), 1.23);
  assert.equal(engine.evaluateCell('S', 4, 0), 80);
  assert.equal(engine.evaluateCell('S', 4, 1), 30);
  assert.equal(engine.evaluateCell('S', 4, 2), 1);
  assert.equal(engine.evaluateCell('S', 5, 0), 'Eng, Ops');
  assert.equal(engine.evaluateCell('S', 5, 1), true);
  assert.equal(engine.evaluateCell('S', 5, 2), '425');
  assert.equal(engine.evaluateCell('S', 6, 0), 'foo:bar');
  assert.equal(engine.evaluateCell('S', 6, 1), 10);
  assert.equal(engine.evaluateCell('S', 6, 2), 5);
  assert.equal(engine.evaluateCell('S', 7, 0), '2026-03-15');
  assert.equal(engine.evaluateCell('S', 7, 1), '2026-02-28');
});

test('dynamic array spilling: UNIQUE, SORT, FILTER, QUERY, SPARKLINE, and #REF! collision', () => {
  const engine = new FormulaEngine({
    defaultSheetName: 'Data',
    sheets: {
      Data: {
        '0:0': 'Dept', '0:1': 'Spend',
        '1:0': 'Eng',  '1:1': '100',
        '2:0': 'Ops',  '2:1': '40',
        '3:0': 'Eng',  '3:1': '50',
        '4:0': 'Sales','4:1': '80',
        '0:3': '=UNIQUE(A2:A5)',
        '0:4': '=SORT(B2:B5,1,TRUE)',
        '0:5': '=FILTER(A2:A5,B2:B5>=80)',
        '0:6': '=QUERY(A1:B5,"SELECT A, SUM(B) GROUP BY A ORDER BY A ASC",1)',
        '5:0': '=SPARKLINE(B2:B5)',
        // Spill collision check: blocker in J2 blocks spill from J1
        '0:9': '=UNIQUE(A2:A5)',
        '1:9': 'BLOCKER',
      },
    },
  });

  const graphRes = engine.evaluateWorkbookWithGraph();
  assert.equal(graphRes.values['Data!0:3'], 'Eng');
  assert.equal(graphRes.spillValues['Data!1:3']?.value, 'Ops');
  assert.equal(graphRes.spillValues['Data!2:3']?.value, 'Sales');

  assert.equal(graphRes.values['Data!0:4'], 40);
  assert.equal(graphRes.spillValues['Data!1:4']?.value, 50);

  assert.equal(graphRes.values['Data!0:5'], 'Eng');
  assert.equal(graphRes.spillValues['Data!1:5']?.value, 'Sales');

  // QUERY returns header + Eng(150), Ops(40), Sales(80)
  assert.equal(graphRes.values['Data!0:6'], 'Dept');
  assert.equal(graphRes.spillValues['Data!1:6']?.value, 'Eng');
  assert.equal(graphRes.spillValues['Data!1:7']?.value, 150);

  // SPARKLINE parsed cleanly
  const sp = graphRes.sparklines['Data!5:0'] ?? parseSparklineValue(graphRes.values['Data!5:0']);
  assert.ok(sp);
  assert.deepEqual(sp.values, [100, 40, 50, 80]);

  // Spill collision produces #REF!
  const blocked = graphRes.values['Data!0:9'];
  assert.equal(isError(blocked) && blocked.code, '#REF!');
});

test('named ranges, named functions, and iterative SCC convergence work via graph evaluator', () => {
  const engine = new FormulaEngine({
    defaultSheetName: 'S',
    sheets: {
      S: {
        '0:0': '10',
        '0:1': '20',
        '1:0': '=SUM(MyNums)',
        '1:1': '=DOUBLE_PLUS(A1,5)',
        '2:0': '=0.5*A3+10', // converges to 20
      },
    },
    options: {
      namedRanges: [{ name: 'MyNums', range: 'A1:B1', sheetName: 'S' }],
      namedFunctions: [{ id: 'nf1', name: 'DOUBLE_PLUS', params: ['x', 'y'], body: 'x*2+y' }],
      iterativeCalc: true,
      maxIterations: 100,
      convergenceThreshold: 0.0001,
    },
  });
  const res = engine.evaluateWorkbookWithGraph();
  assert.equal(res.values['S!1:0'], 30);
  assert.equal(res.values['S!1:1'], 25);
  assert.equal(res.cycles.length, 1);
  assert.ok(Math.abs(Number(res.values['S!2:0']) - 20) < 0.01);
});
