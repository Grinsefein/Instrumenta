import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { binarySearchFontSize, computeFittedFontSize, estimateWrappedTextHeight } from './textFit.ts';

describe('textFit binary-search autofit', () => {
  it('keeps base font size when text comfortably fits', () => {
    const fs = computeFittedFontSize({
      text: 'Short heading',
      boxWidth: 400,
      boxHeight: 120,
      baseFontSize: 28,
    });
    assert.equal(fs, 28);
  });

  it('shrinks font size cleanly when text overflows the box', () => {
    const longText = 'Collaborative presentation software makes it simple to structure complex stories clearly across teams. '.repeat(6);
    const fs = computeFittedFontSize({
      text: longText,
      boxWidth: 260,
      boxHeight: 110,
      baseFontSize: 32,
      minFontSize: 8,
    });
    assert.ok(fs < 32, `expected shrunk font size < 32, got ${fs}`);
    assert.ok(fs >= 8);
    assert.ok(estimateWrappedTextHeight(longText, 260, fs) <= 110 || fs === 8);
  });

  it('finds the exact integer maximum via binarySearchFontSize', () => {
    const best = binarySearchFontSize((fs) => fs * 4, 40, 62, 8);
    assert.equal(best, 15);
  });
});
