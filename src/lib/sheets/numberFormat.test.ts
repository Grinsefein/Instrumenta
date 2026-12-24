import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalizeFormula,
  formatByKindAndLocale,
  formatWithPattern,
  getLocaleConfig,
  localizeFormula,
  roundDownToPlaces,
  roundSig15,
  roundUpToPlaces,
  safeAdd,
  safeDiv,
  safeMul,
  safeSub,
} from './numberFormat';

test('decimal-safe arithmetic eliminates IEEE-754 floating-point noise', () => {
  assert.equal(safeAdd(0.1, 0.2), 0.3);
  assert.equal(safeSub(0.3, 0.1), 0.2);
  assert.equal(safeMul(0.1, 0.2), 0.02);
  assert.equal(safeDiv(0.3, 0.1), 3);
  assert.equal(roundSig15(1.0000000000000002), 1);
  assert.equal(roundUpToPlaces(1.231, 2), 1.24);
  assert.equal(roundUpToPlaces(-1.231, 2), -1.24);
  assert.equal(roundDownToPlaces(1.239, 2), 1.23);
  assert.equal(roundDownToPlaces(-1.239, 2), -1.23);
});

test('localizeFormula and canonicalizeFormula swap separators without touching strings', () => {
  const de = getLocaleConfig('Germany (de-DE)');
  assert.equal(de.argSep, ';');
  assert.equal(de.decimalSep, ',');

  const localized = localizeFormula('=IF(A1>1.5,"a,b.c",SUM(B1,2.25))', 'Germany (de-DE)');
  assert.equal(localized, '=IF(A1>1,5;"a,b.c";SUM(B1;2,25))');

  const canonical = canonicalizeFormula(localized, 'de-DE');
  assert.equal(canonical, '=IF(A1>1.5,"a,b.c",SUM(B1,2.25))');

  // US locale is identity
  assert.equal(localizeFormula('=SUM(A1,1.5)', 'en-US'), '=SUM(A1,1.5)');
  assert.equal(canonicalizeFormula('=SUM(A1,1.5)', 'en-US'), '=SUM(A1,1.5)');
});

test('formatWithPattern supports multi-section Excel patterns, colors, zeros, and dates', () => {
  const pos = formatWithPattern(1234.5, '#,##0.00 €;[Red]-#,##0.00 €', 'de-DE');
  assert.equal(pos.text, '1.234,50 €');
  assert.equal(pos.color, undefined);

  const neg = formatWithPattern(-98.4, '#,##0.00 €;[Red]-#,##0.00 €', 'de-DE');
  assert.equal(neg.text, '-98,40 €');
  assert.equal(neg.color, '#C5221F');

  const zero = formatWithPattern(0, '#,##0;(#,##0);"-"', 'en-US');
  assert.equal(zero.text, '-');

  const pct = formatWithPattern(0.256, '0.00%', 'en-US');
  assert.equal(pct.text, '25.60%');

  const dt = formatWithPattern('2026-04-15', 'dd.mm.yyyy', 'de-DE');
  assert.equal(dt.text, '15.04.2026');

  const eur = formatByKindAndLocale(1500, 'currency', 'Germany (de-DE)');
  assert.ok(eur.text.includes('€'));
});
