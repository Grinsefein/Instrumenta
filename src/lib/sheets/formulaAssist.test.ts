import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyFunctionCompletion,
  getActiveFunctionCall,
  getFormulaAutocomplete,
} from './formulaAssist';

describe('formulaAssist', () => {
  it('suggests core functions SUM, AVERAGE, COUNT, and IF when typing =', () => {
    const res = getFormulaAutocomplete('=');
    assert.ok(res);
    assert.deepEqual(
      res.matches.map((m) => m.name),
      ['SUM', 'AVERAGE', 'COUNT', 'IF']
    );
  });

  it('filters and prioritizes core functions for prefixes', () => {
    const sumRes = getFormulaAutocomplete('=su');
    assert.ok(sumRes);
    assert.equal(sumRes.matches[0].name, 'SUM');
    assert.equal(sumRes.start, 1);
    assert.equal(sumRes.end, 3);

    const avgRes = getFormulaAutocomplete('=AV');
    assert.ok(avgRes);
    assert.equal(avgRes.matches[0].name, 'AVERAGE');

    const countRes = getFormulaAutocomplete('=cou');
    assert.ok(countRes);
    assert.equal(countRes.matches[0].name, 'COUNT');

    const ifRes = getFormulaAutocomplete('=i');
    assert.ok(ifRes);
    assert.equal(ifRes.matches[0].name, 'IF');
  });

  it('ignores non-formulas, quoted strings, and cell references', () => {
    assert.equal(getFormulaAutocomplete('SUM'), null);
    assert.equal(getFormulaAutocomplete('=IF(A1="sum'), null);
    assert.equal(getFormulaAutocomplete('=A1+B2'), null);
  });

  it('detects active function call and highlights current argument accurately', () => {
    const sumCall = getActiveFunctionCall('=SUM(A1:A5, B2');
    assert.ok(sumCall);
    assert.equal(sumCall.name, 'SUM');
    assert.equal(sumCall.argIndex, 1);
    assert.equal(sumCall.highlightedParamIndex, 1);

    // Variadic clamping stays on value2 for extra arguments
    const sumThird = getActiveFunctionCall('=SUM(A1, B1, C1');
    assert.ok(sumThird);
    assert.equal(sumThird.highlightedParamIndex, 1);

    // Nested calls track the innermost open function
    const nestedInner = getActiveFunctionCall('=IF(AVERAGE(B2:B5');
    assert.ok(nestedInner);
    assert.equal(nestedInner.name, 'AVERAGE');
    assert.equal(nestedInner.highlightedParamIndex, 0);

    // After closing AVERAGE(), context returns to IF's value_if_true parameter
    const nestedOuter = getActiveFunctionCall('=IF(AVERAGE(B2:B5)>10, "Yes"');
    assert.ok(nestedOuter);
    assert.equal(nestedOuter.name, 'IF');
    assert.equal(nestedOuter.highlightedParamIndex, 1);

    // Commas inside string literals do not advance argument index
    const quotedComma = getActiveFunctionCall('=IF(A1="one, two, three", "Pass", "Fail"');
    assert.ok(quotedComma);
    assert.equal(quotedComma.name, 'IF');
    assert.equal(quotedComma.argIndex, 2);
    assert.equal(quotedComma.highlightedParamIndex, 2);
  });

  it('applies function completion cleanly preserving surrounding formula text', () => {
    const result = applyFunctionCompletion('=1+su+B2', 3, 5, 'SUM');
    assert.equal(result.nextFormula, '=1+SUM(+B2');
    assert.equal(result.nextCaret, 7);
  });
});
