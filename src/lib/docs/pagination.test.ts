import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computePagination,
  getPageNumberForOffset,
  PAGE_FORMATS,
  PAGE_GAP_PX,
  PAGE_MARGIN_BOTTOM_PX,
  PAGE_MARGIN_TOP_PX,
  type PageBlockMeasure,
} from './pagination.ts';

const block = (height: number, marginTop = 8, marginBottom = 10, isPageBreak = false): PageBlockMeasure => ({
  height,
  marginTop,
  marginBottom,
  isPageBreak,
});

describe('computePagination', () => {
  it('returns 1 page for empty or short documents', () => {
    const empty = computePagination([], { pageHeightPx: PAGE_FORMATS.letter.heightPx });
    assert.equal(empty.pageCount, 1);
    assert.equal(empty.totalHeightPx, PAGE_FORMATS.letter.heightPx);
    assert.deepEqual(empty.marginTopOverrides, []);

    const short = computePagination(
      [block(36, 20, 12), block(80, 8, 12)],
      { pageHeightPx: PAGE_FORMATS.letter.heightPx }
    );
    assert.equal(short.pageCount, 1);
    assert.equal(short.totalHeightPx, PAGE_FORMATS.letter.heightPx);
    // First block collapses top margin at the top of page 1
    assert.equal(short.marginTopOverrides[0], 0);
    assert.equal(short.marginTopOverrides[1], null);
    assert.deepEqual(short.blockPages, [0, 0]);
  });

  it('pushes overflowing blocks cleanly onto page 2 across the grey gap', () => {
    const pageH = 1056;
    const mTop = 56;
    const mBot = 60;
    const gap = 24;
    // Usable height = 940px
    const blocks = [
      block(500, 0, 10), // ends at 556, prevEndY = 566
      block(380, 10, 10), // candidateTop = 576, bottom = 956 <= 996, prevEndY = 966
      block(120, 10, 10), // candidateTop = 976, bottom = 1096 > 996 -> push to page 2!
    ];
    const result = computePagination(blocks, {
      pageHeightPx: pageH,
      marginTopPx: mTop,
      marginBottomPx: mBot,
      gapPx: gap,
    });
    assert.equal(result.pageCount, 2);
    assert.equal(result.totalHeightPx, 2 * pageH + gap);
    assert.deepEqual(result.blockPages, [0, 0, 1]);
    // Page 2 content starts at (1056 + 24) + 56 = 1136; prevEndY was 966 -> spacer = 170
    assert.equal(result.marginTopOverrides[2], 1136 - 966);
  });

  it('handles manual page breaks by moving the following block to the next page', () => {
    const blocks = [
      block(100, 0, 10),
      block(0, 0, 0, true), // manual page break
      block(100, 12, 10),
      block(0, 0, 0, true), // second manual page break
      block(100, 12, 10),
    ];
    const result = computePagination(blocks, {
      pageHeightPx: 1056,
      marginTopPx: 56,
      marginBottomPx: 60,
      gapPx: 24,
    });
    assert.equal(result.pageCount, 3);
    assert.deepEqual(result.blockPages, [0, 0, 1, 1, 2]);
    // Block 2 should jump to page 2 top (1136) from prevEndY (166) -> 970
    assert.equal(result.marginTopOverrides[2], 1136 - 166);
    // Block 4 should jump to page 3 top (2 * 1080 + 56 = 2216) from prevEndY (1136 + 110 = 1246) -> 970
    assert.equal(result.marginTopOverrides[4], 2216 - 1246);
  });

  it('does not infinitely push a single block taller than one page', () => {
    const blocks = [
      block(1500, 0, 10),
      block(60, 10, 10),
    ];
    const result = computePagination(blocks, {
      pageHeightPx: 1056,
      marginTopPx: 56,
      marginBottomPx: 60,
      gapPx: 24,
    });
    assert.equal(result.pageCount, 2);
    assert.equal(result.blockPages[0], 0);
    assert.equal(result.blockPages[1], 1);
    assert.equal(result.marginTopOverrides[0], null);
  });

  it('uses A4 dimensions accurately', () => {
    const blocks = [block(1000, 0, 0), block(100, 0, 0)];
    const a4 = computePagination(blocks, { pageHeightPx: PAGE_FORMATS.a4.heightPx });
    // A4 usable height = 1123 - 56 - 60 = 1007 >= 1000, so block 0 fits on page 1, block 1 wraps to page 2
    assert.equal(a4.pageCount, 2);
    assert.equal(a4.totalHeightPx, 2 * PAGE_FORMATS.a4.heightPx + PAGE_GAP_PX);
    assert.deepEqual(a4.blockPages, [0, 1]);
  });

  it('computes 1-based page number from scroll/caret offset', () => {
    assert.equal(getPageNumberForOffset(0, 1056, 4), 1);
    assert.equal(getPageNumberForOffset(900, 1056, 4), 1);
    assert.equal(getPageNumberForOffset(1080, 1056, 4), 2);
    assert.equal(getPageNumberForOffset(2200, 1056, 4), 3);
    assert.equal(getPageNumberForOffset(99999, 1056, 4), 4);
    assert.equal(getPageNumberForOffset(-50, 1056, 4), 1);
  });

  it('accounts for trailing manual page break so the new empty page is visible', () => {
    const blocks = [block(120, 0, 10), block(0, 0, 0, true)];
    const result = computePagination(blocks, {
      pageHeightPx: 1056,
      marginTopPx: PAGE_MARGIN_TOP_PX,
      marginBottomPx: PAGE_MARGIN_BOTTOM_PX,
      gapPx: PAGE_GAP_PX,
    });
    assert.equal(result.pageCount, 2);
  });
});
