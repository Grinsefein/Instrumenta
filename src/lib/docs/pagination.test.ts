import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeIncrementalPagination,
  computePagelessLayout,
  computePagination,
  computeSubBlockBreaks,
  detectPaginationCycle,
  findSafeLineSplit,
  getOrientedPageFormat,
  getPageBounds,
  getPageIndexForY,
  getPageNumberForOffset,
  getPrintPageCss,
  PAGE_FORMATS,
  PAGE_GAP_PX,
  PAGE_MARGIN_BOTTOM_PX,
  PAGE_MARGIN_TOP_PX,
  pageFormatToMm,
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
    const blocks = [block(990, 0, 0), block(100, 0, 0)];
    const a4 = computePagination(blocks, { pageHeightPx: PAGE_FORMATS.a4.heightPx });
    // A4 usable height = 1123 - 64 - 64 = 995 >= 990, so block 0 fits on page 1, block 1 wraps to page 2
    assert.equal(a4.pageCount, 2);
    assert.equal(a4.totalHeightPx, 2 * PAGE_FORMATS.a4.heightPx + PAGE_GAP_PX);
    assert.deepEqual(a4.blockPages, [0, 1]);
  });

  it('computes 1-based page number from scroll/caret offset', () => {
    assert.equal(getPageNumberForOffset(0, 1056, 4), 1);
    assert.equal(getPageNumberForOffset(900, 1056, 4), 1);
    assert.equal(getPageNumberForOffset(1056 + PAGE_GAP_PX, 1056, 4), 2);
    assert.equal(getPageNumberForOffset(2 * (1056 + PAGE_GAP_PX) + 20, 1056, 4), 3);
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

  it('keeps headings paired with their immediately following block', () => {
    const blocks: PageBlockMeasure[] = [
      block(840, 0, 10), // leaves ~78px usable on page 1 (usable = 928)
      { height: 34, marginTop: 12, marginBottom: 8, isPageBreak: false, isHeading: true },
      block(80, 8, 10),
    ];
    const result = computePagination(blocks, {
      pageHeightPx: 1056,
      marginTopPx: 64,
      marginBottomPx: 64,
      gapPx: 28,
    });
    assert.equal(result.pageCount, 2);
    assert.deepEqual(result.blockPages, [0, 1, 1]);
    assert.ok((result.marginTopOverrides[1] ?? 0) > 100);
  });

  it('keeps chained headings together with the body block after them', () => {
    const blocks: PageBlockMeasure[] = [
      block(810, 0, 10),
      { height: 36, marginTop: 10, marginBottom: 6, isPageBreak: false, isHeading: true },
      { height: 28, marginTop: 8, marginBottom: 6, isPageBreak: false, isHeading: true },
      block(90, 8, 10),
    ];
    const result = computePagination(blocks, {
      pageHeightPx: 1056,
      marginTopPx: 64,
      marginBottomPx: 64,
      gapPx: 28,
    });
    assert.equal(result.pageCount, 2);
    assert.deepEqual(result.blockPages, [0, 1, 1, 1]);
  });
});

describe('computeSubBlockBreaks', () => {
  it('splits list items cleanly across multiple pages without slicing any item', () => {
    const items = Array.from({ length: 12 }, () => ({ height: 95, marginTop: 4, marginBottom: 4 }));
    const opts = { pageHeightPx: 1056, marginTopPx: 64, marginBottomPx: 64, gapPx: 28 };
    const result = computeSubBlockBreaks(items, 500, opts);

    assert.ok(result.endPage >= 1);
    assert.equal(result.itemPages.length, 12);
    assert.equal(result.itemSpacerOverrides.length, 12);
    // First page break occurs cleanly with a positive spacer override
    const firstBreakIdx = result.itemPages.findIndex((p) => p === 1);
    assert.ok(firstBreakIdx > 0);
    assert.ok((result.itemSpacerOverrides[firstBreakIdx] ?? 0) > 0);
  });
});

describe('findSafeLineSplit & bounds helpers', () => {
  it('groups inline fragments sharing a visual line and splits before the crossing line', () => {
    const opts = { pageHeightPx: 400, marginTopPx: 40, marginBottomPx: 40, gapPx: 20 };
    // Usable bottom of page 0 = 360; next page contentTop = 420 + 40 = 460
    const rects = [
      { top: 300, bottom: 320 },
      { top: 300, bottom: 320 }, // same line fragment
      { top: 326, bottom: 346 },
      { top: 350, bottom: 372 }, // crosses 360!
      { top: 378, bottom: 398 },
    ];
    const split = findSafeLineSplit(rects, opts);
    assert.ok(split !== null);
    assert.equal(split.lineIndex, 2);
    assert.equal(split.breakTopY, 350);
    assert.equal(split.spacerHeightPx, 460 - 350);
  });

  it('moves a lone last line (widow) with one more line to the next page', () => {
    const opts = { pageHeightPx: 400, marginTopPx: 40, marginBottomPx: 40, gapPx: 20 };
    // Content bottom of page 0 = 360. Crossing line is the LAST line (index 3).
    const rects = [
      { top: 200, bottom: 220 },
      { top: 226, bottom: 246 },
      { top: 252, bottom: 272 },
      { top: 278, bottom: 298 },
      { top: 340, bottom: 362 }, // crosses 360 as final line
    ];
    const split = findSafeLineSplit(rects, opts);
    assert.ok(split !== null);
    // Widow guard: break at line 3 (not 4) so 2 lines land on page 2.
    assert.equal(split.lineIndex, 3);
    assert.equal(split.breakTopY, 278);
  });

  it('refuses an orphan split leaving a single line at the page bottom', () => {
    const opts = { pageHeightPx: 400, marginTopPx: 40, marginBottomPx: 40, gapPx: 20 };
    const rects = [
      { top: 330, bottom: 350 },
      { top: 356, bottom: 376 }, // crosses with only 1 line before it on the page
      { top: 382, bottom: 402 },
      { top: 408, bottom: 428 },
    ];
    assert.equal(findSafeLineSplit(rects, opts), null);
  });

  it('exposes Legal/A3/A5 formats and landscape orientation with mm sizes for @page', () => {
    assert.equal(PAGE_FORMATS.legal.heightPx, 1344);
    assert.equal(PAGE_FORMATS.a3.widthPx, 1123);
    assert.equal(PAGE_FORMATS.a5.heightPx, 794);
    const landscapeA4 = getOrientedPageFormat('a4', 'landscape');
    assert.deepEqual({ w: landscapeA4.widthPx, h: landscapeA4.heightPx }, { w: 1123, h: 794 });
    assert.deepEqual(pageFormatToMm(getOrientedPageFormat('a4', 'portrait')), { widthMm: 210.1, heightMm: 297.1 });
    assert.deepEqual(pageFormatToMm(PAGE_FORMATS.letter), { widthMm: 215.9, heightMm: 279.4 });
  });

  it('pageless layout is a single continuous page with no overrides', () => {
    const blocks = [block(500, 10, 10), block(400, 10, 10), block(300, 10, 10)];
    const pageless = computePagelessLayout(blocks);
    assert.equal(pageless.pageCount, 1);
    assert.deepEqual(pageless.marginTopOverrides, [null, null, null]);
    assert.deepEqual(pageless.blockPages, [0, 0, 0]);
    // Same blocks paged overflow to a second page, pageless never does.
    assert.ok(computePagination(blocks, { pageHeightPx: 1056 }).pageCount >= 2);
  });

  it('incremental re-pagination matches a full solve on a 20+ page document', () => {
    const opts = { pageHeightPx: 1056, marginTopPx: 64, marginBottomPx: 64, gapPx: 28 };
    const blocks: PageBlockMeasure[] = Array.from({ length: 220 }, () => block(100, 0, 10));
    const full = computePagination(blocks, opts);
    assert.ok(full.pageCount >= 20, `expected 20+ pages, got ${full.pageCount}`);

    // Grow a middle block; incremental from that block must equal a full solve.
    const edited = blocks.map((b, i) => (i === 100 ? { ...b, height: 260 } : b));
    const incremental = computeIncrementalPagination(edited, opts, { blocks, result: full }, 100);
    const expected = computePagination(edited, opts);
    assert.deepEqual(incremental.marginTopOverrides, expected.marginTopOverrides);
    assert.deepEqual(incremental.blockPages, expected.blockPages);
    assert.equal(incremental.pageCount, expected.pageCount);

    // Shrink a block within page slack: breaks stabilize, suffix is reused.
    const slack = blocks.map((b, i) => (i === 150 ? { ...b, height: 92 } : b));
    const inc2 = computeIncrementalPagination(slack, opts, { blocks, result: full }, 150);
    const exp2 = computePagination(slack, opts);
    assert.deepEqual(inc2.blockPages, exp2.blockPages);
    assert.equal(inc2.pageCount, exp2.pageCount);
    assert.equal(inc2.checkpoints.length, exp2.checkpoints.length);
  });

  it('computes accurate page bounds and page indices', () => {
    const opts = { pageHeightPx: 1056, marginTopPx: 64, marginBottomPx: 64, gapPx: 28 };
    const p1 = getPageBounds(1, opts);
    assert.equal(p1.sheetTop, 1084);
    assert.equal(p1.contentTop, 1148);
    assert.equal(p1.contentBottom, 2076);
    assert.equal(getPageIndexForY(0, opts), 0);
    assert.equal(getPageIndexForY(1084, opts), 1);
    assert.equal(getPageIndexForY(2200, opts), 2);
  });

  it('generates exact @page CSS with paper size, orientation, and all 4 margins for Pages vs Pageless', () => {
    const pagedA4Landscape = getPrintPageCss({
      pagedMode: true,
      pageSize: 'a4',
      orientation: 'landscape',
      marginTopPx: 48,
      marginRightPx: 72,
      marginBottomPx: 64,
      marginLeftPx: 96,
    });
    assert.equal(pagedA4Landscape, '@page { size: 297.1mm 210.1mm; margin: 12.7mm 19.1mm 16.9mm 25.4mm; }');

    const pagedLegalPortrait = getPrintPageCss({
      pagedMode: true,
      pageSize: 'legal',
      orientation: 'portrait',
      marginTopPx: 64,
      marginRightPx: 64,
      marginBottomPx: 64,
      marginLeftPx: 64,
    });
    assert.equal(pagedLegalPortrait, '@page { size: 215.9mm 355.6mm; margin: 16.9mm 16.9mm 16.9mm 16.9mm; }');

    const pageless = getPrintPageCss({
      pagedMode: false,
      pageSize: 'letter',
      orientation: 'portrait',
      marginTopPx: 64,
      marginRightPx: 64,
      marginBottomPx: 64,
      marginLeftPx: 64,
    });
    assert.equal(pageless, '@page { size: auto; margin: 16mm; }');
  });

  it('detects A->B->A and longer repeating footnote/pagination oscillation cycles', () => {
    let state = detectPaginationCycle([], 'sig-A');
    assert.equal(state.oscillating, false);
    state = detectPaginationCycle(state.nextHistory, 'sig-B');
    assert.equal(state.oscillating, false);
    state = detectPaginationCycle(state.nextHistory, 'sig-A');
    assert.equal(state.oscillating, true);

    // 3-step cycle A -> B -> C -> A
    let h: string[] = [];
    for (const s of ['A', 'B', 'C']) {
      const r = detectPaginationCycle(h, s);
      assert.equal(r.oscillating, false);
      h = r.nextHistory;
    }
    assert.equal(detectPaginationCycle(h, 'A').oscillating, true);
    // Repeated identical stable signature is NOT an oscillation
    assert.equal(detectPaginationCycle(['A', 'B'], 'B').oscillating, false);
  });

  it('handles 20+ page mixed heading + body + split-table sub-block pagination accurately', () => {
    const opts = { pageHeightPx: PAGE_FORMATS.a4.heightPx, marginTopPx: 64, marginBottomPx: 64, gapPx: 28 };
    const blocks: PageBlockMeasure[] = [];
    for (let i = 0; i < 60; i++) {
      blocks.push({ height: 32, marginTop: 14, marginBottom: 8, isPageBreak: false, isHeading: true });
      blocks.push(block(160, 0, 12));
      blocks.push(block(140, 0, 12));
    }
    const base = computePagination(blocks, opts);
    assert.ok(base.pageCount >= 20, `expected >= 20 pages, got ${base.pageCount}`);

    // Split a 30-row table spanning multiple pages without clipping any row
    const tableRows = Array.from({ length: 30 }, () => ({ height: 48, marginTop: 0, marginBottom: 0 }));
    const split = computeSubBlockBreaks(tableRows, 600, opts);
    assert.ok(split.endPage >= 1);
    assert.equal(split.itemPages.length, 30);
    // Every row sits strictly inside its assigned page's usable bounds
    for (let r = 0; r < tableRows.length; r++) {
      const p = split.itemPages[r];
      const b = getPageBounds(p, opts);
      assert.ok(b.usableHeight >= tableRows[r].height);
    }
    const firstJump = split.itemSpacerOverrides.findIndex((o) => o !== null && o > 0);
    assert.ok(firstJump > 0);

    // Edit near the end of the 20+ page doc and confirm incremental matches full
    const edited = blocks.map((b, i) => (i === 160 ? { ...b, height: 155 } : b));
    const inc = computeIncrementalPagination(edited, opts, { blocks, result: base }, 160);
    const full = computePagination(edited, opts);
    assert.deepEqual(inc.blockPages, full.blockPages);
    assert.equal(inc.pageCount, full.pageCount);
  });
});
