export type PageSizeKey = 'letter' | 'a4' | 'legal' | 'a3' | 'a5';
export type PageOrientation = 'portrait' | 'landscape';

export interface PageFormat {
  key: PageSizeKey;
  label: string;
  sublabel: string;
  widthPx: number;
  heightPx: number;
}

export const PAGE_FORMATS: Record<PageSizeKey, PageFormat> = {
  letter: {
    key: 'letter',
    label: 'US Letter',
    sublabel: '8.5 × 11 in',
    widthPx: 816,
    heightPx: 1056,
  },
  a4: {
    key: 'a4',
    label: 'A4',
    sublabel: '210 × 297 mm',
    widthPx: 794,
    heightPx: 1123,
  },
  legal: {
    key: 'legal',
    label: 'Legal',
    sublabel: '8.5 × 14 in',
    widthPx: 816,
    heightPx: 1344,
  },
  a3: {
    key: 'a3',
    label: 'A3',
    sublabel: '297 × 420 mm',
    widthPx: 1123,
    heightPx: 1587,
  },
  a5: {
    key: 'a5',
    label: 'A5',
    sublabel: '148 × 210 mm',
    widthPx: 559,
    heightPx: 794,
  },
};

export function getOrientedPageFormat(key: PageSizeKey, orientation: PageOrientation): PageFormat {
  const base = PAGE_FORMATS[key];
  if (orientation === 'landscape') {
    return { ...base, widthPx: base.heightPx, heightPx: base.widthPx };
  }
  return base;
}

/** CSS px at 96dpi -> mm, for generating matching `@page` rules. */
export function pxToMm(px: number): number {
  return Math.round(((px * 25.4) / 96) * 10) / 10;
}

export function pageFormatToMm(format: PageFormat): { widthMm: number; heightMm: number } {
  return { widthMm: pxToMm(format.widthPx), heightMm: pxToMm(format.heightPx) };
}

export interface PrintPageCssOptions {
  pagedMode: boolean;
  pageSize: PageSizeKey;
  orientation: PageOrientation;
  marginTopPx: number;
  marginRightPx: number;
  marginBottomPx: number;
  marginLeftPx: number;
  pageColor?: string;
}

/**
 * Generates the exact runtime `@page` rule matching the on-screen paper size,
 * orientation, and margins so `@media print` and browser PDF export share the
 * rendered page geometry without double margins or trailing blank pages.
 */
export function getPrintPageCss(opts: PrintPageCssOptions): string {
  if (!opts.pagedMode) {
    return `@page { size: auto; margin: 16mm; }`;
  }
  const format = getOrientedPageFormat(opts.pageSize, opts.orientation);
  const { widthMm, heightMm } = pageFormatToMm(format);
  const topMm = pxToMm(Math.max(0, opts.marginTopPx));
  const rightMm = pxToMm(Math.max(0, opts.marginRightPx));
  const bottomMm = pxToMm(Math.max(0, opts.marginBottomPx));
  const leftMm = pxToMm(Math.max(0, opts.marginLeftPx));
  return `@page { size: ${widthMm}mm ${heightMm}mm; margin: ${topMm}mm ${rightMm}mm ${bottomMm}mm ${leftMm}mm; }`;
}

/**
 * Detects repeating pagination signature cycles (A->B->A or longer loops such
 * as a footnote pushing its own anchor across a page boundary).
 */
export function detectPaginationCycle(
  history: string[],
  nextSignature: string,
  maxHistory = 6,
): { oscillating: boolean; nextHistory: string[] } {
  const oscillating = history.length >= 2 && history.slice(0, -1).includes(nextSignature);
  const nextHistory = history[history.length - 1] === nextSignature
    ? history
    : [...history, nextSignature].slice(-Math.max(3, maxHistory));
  return { oscillating, nextHistory };
}

export const PAGE_GAP_PX = 28;
export const PAGE_MARGIN_TOP_PX = 64;
export const PAGE_MARGIN_BOTTOM_PX = 64;

export interface PageBlockMeasure {
  height: number;
  marginTop: number;
  marginBottom: number;
  isPageBreak: boolean;
  isHeading?: boolean;
  keepWithNext?: boolean;
  /** Minimum height of the immediately following content to keep attached to a heading. */
  minKeepNextHeight?: number;
}

export interface PaginationOptions {
  pageHeightPx: number;
  marginTopPx?: number;
  marginBottomPx?: number;
  gapPx?: number;
}

export interface PaginationResult {
  pageCount: number;
  totalHeightPx: number;
  /**
   * Resolved inline margin-top (px) for each top-level block index.
   * `null` means leave the element's natural CSS margin untouched.
   */
  marginTopOverrides: (number | null)[];
  /**
   * 0-based page index where each top-level block begins.
   */
  blockPages: number[];
  /**
   * Solver state after each block (index-aligned with the input). Enables
   * incremental re-pagination that resumes at the first dirty block.
   */
  checkpoints: PaginationCheckpoint[];
}

export interface SubBlockMeasure {
  height: number;
  marginTop: number;
  marginBottom: number;
}

export interface SubBlockPaginationResult {
  /** Resolved margin-top / padding-top spacer (px) for each item, or null to leave untouched. */
  itemSpacerOverrides: (number | null)[];
  /** 0-based page index where each item begins. */
  itemPages: number[];
  endPage: number;
  endY: number;
}

export interface LineBoxRect {
  top: number;
  bottom: number;
}

export interface LineSplitCandidate {
  lineIndex: number;
  breakTopY: number;
  spacerHeightPx: number;
}

export function getPageBounds(
  pageIndex: number,
  options: PaginationOptions
): { sheetTop: number; sheetBottom: number; contentTop: number; contentBottom: number; stride: number; usableHeight: number } {
  const pageHeightPx = Math.max(120, options.pageHeightPx);
  const marginTopPx = Math.max(0, options.marginTopPx ?? PAGE_MARGIN_TOP_PX);
  const marginBottomPx = Math.max(0, options.marginBottomPx ?? PAGE_MARGIN_BOTTOM_PX);
  const gapPx = Math.max(0, options.gapPx ?? PAGE_GAP_PX);
  const stride = pageHeightPx + gapPx;
  const sheetTop = pageIndex * stride;
  const sheetBottom = sheetTop + pageHeightPx;
  return {
    sheetTop,
    sheetBottom,
    contentTop: sheetTop + marginTopPx,
    contentBottom: sheetBottom - marginBottomPx,
    stride,
    usableHeight: Math.max(40, pageHeightPx - marginTopPx - marginBottomPx),
  };
}

export function getPageIndexForY(y: number, options: PaginationOptions): number {
  const stride = Math.max(1, Math.max(120, options.pageHeightPx) + Math.max(0, options.gapPx ?? PAGE_GAP_PX));
  return Math.max(0, Math.floor(Math.max(0, y) / stride));
}

function computeKeepNextPeekHeight(
  blocks: PageBlockMeasure[],
  headingIndex: number,
  usableHeight: number
): number {
  const heading = blocks[headingIndex];
  if (heading.minKeepNextHeight !== undefined) {
    return Math.min(usableHeight * 0.6, Math.max(0, heading.minKeepNextHeight));
  }

  let peek = 0;
  let cursor = headingIndex + 1;
  let chainedHeadings = 0;

  while (cursor < blocks.length) {
    const next = blocks[cursor];
    if (next.isPageBreak) return 0;
    const natTop = Math.max(0, next.marginTop);
    const natBottom = Math.max(0, next.marginBottom);

    if ((next.isHeading || next.keepWithNext) && chainedHeadings < 2) {
      peek += natTop + Math.max(0, next.height) + natBottom;
      chainedHeadings += 1;
      cursor += 1;
      continue;
    }

    const bodyPeek =
      next.minKeepNextHeight !== undefined
        ? Math.max(0, next.minKeepNextHeight)
        : Math.min(Math.max(0, next.height), 48);
    peek += natTop + bodyPeek;
    break;
  }

  return Math.min(usableHeight * 0.65, peek);
}

/**
 * Pure solver for splitting sequential child items (list items or table rows)
 * across fixed-height pages without slicing any item mid-height.
 */
export function computeSubBlockBreaks(
  items: SubBlockMeasure[],
  startY: number,
  options: PaginationOptions
): SubBlockPaginationResult {
  const pageHeightPx = Math.max(120, options.pageHeightPx);
  const marginTopPx = Math.max(0, options.marginTopPx ?? PAGE_MARGIN_TOP_PX);
  const marginBottomPx = Math.max(0, options.marginBottomPx ?? PAGE_MARGIN_BOTTOM_PX);
  const usableHeight = Math.max(40, pageHeightPx - marginTopPx - marginBottomPx);

  const itemSpacerOverrides: (number | null)[] = [];
  const itemPages: number[] = [];

  let currentPage = getPageIndexForY(startY, options);
  let prevBottom = startY;
  let hasPlacedOnPage = startY > getPageBounds(currentPage, options).contentTop + 2;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const height = Math.max(0, item.height);
    const natTop = Math.max(0, item.marginTop);
    const natBottom = Math.max(0, item.marginBottom);

    const bounds = getPageBounds(currentPage, options);
    const candidateTop = i === 0 ? prevBottom : prevBottom + Math.max(natTop, i > 0 ? Math.max(0, items[i - 1].marginBottom) : 0);
    const candidateBottom = candidateTop + height;

    const startsInFooterOrGap = candidateTop >= bounds.contentBottom || candidateTop < bounds.contentTop - 1;
    const straddlesBottom = candidateBottom > bounds.contentBottom && height <= usableHeight;

    if ((hasPlacedOnPage && straddlesBottom) || (startsInFooterOrGap && candidateTop >= bounds.contentBottom)) {
      currentPage += 1;
      const nextBounds = getPageBounds(currentPage, options);
      const override = Math.max(0, Math.ceil(nextBounds.contentTop - prevBottom));
      itemSpacerOverrides.push(override);
      itemPages.push(currentPage);
      prevBottom = nextBounds.contentTop + height;
      hasPlacedOnPage = true;
    } else {
      itemSpacerOverrides.push(null);
      itemPages.push(currentPage);
      prevBottom = candidateBottom;
      hasPlacedOnPage = true;
    }

    // Advance currentPage if a single item is taller than an entire page
    const endBounds = getPageBounds(currentPage, options);
    if (prevBottom > endBounds.contentBottom && height > usableHeight) {
      const endPage = getPageIndexForY(prevBottom, options);
      currentPage = endPage;
    }

    if (i === items.length - 1) {
      prevBottom += natBottom;
    }
  }

  return {
    itemSpacerOverrides,
    itemPages,
    endPage: currentPage,
    endY: prevBottom,
  };
}

/**
 * Given sorted client line rects (relative to paper top) for a block taller than one page,
 * returns the first safe inter-line split pushing the crossing line to the next page top.
 */
export interface WidowOrphanGuard {
  /** Minimum lines left at the bottom of a page (orphan prevention). */
  minLinesBeforeBreak?: number;
  /** Minimum lines carried to the next page (widow prevention). */
  minLinesAfterBreak?: number;
}

export function findSafeLineSplit(
  lineRects: LineBoxRect[],
  options: PaginationOptions,
  tolerancePx = 1,
  guard?: WidowOrphanGuard
): LineSplitCandidate | null {
  if (lineRects.length < 2) return null;
  const minBefore = Math.max(1, Math.floor(guard?.minLinesBeforeBreak ?? 2));
  const minAfter = Math.max(1, Math.floor(guard?.minLinesAfterBreak ?? 2));

  // Group fragments that share the same visual line row
  const lines: LineBoxRect[] = [];
  for (const rect of lineRects) {
    if (rect.bottom <= rect.top) continue;
    const last = lines[lines.length - 1];
    if (last && Math.abs(rect.top - last.top) < Math.min(8, Math.max(3, (last.bottom - last.top) * 0.45))) {
      last.top = Math.min(last.top, rect.top);
      last.bottom = Math.max(last.bottom, rect.bottom);
    } else {
      lines.push({ top: rect.top, bottom: rect.bottom });
    }
  }

  if (lines.length < 2) return null;

  const makeSplit = (lineIndex: number, page: number): LineSplitCandidate => {
    const nextBounds = getPageBounds(page + 1, options);
    const breakTopY = lines[lineIndex].top;
    return {
      lineIndex,
      breakTopY,
      spacerHeightPx: Math.max(0, Math.ceil(nextBounds.contentTop - breakTopY)),
    };
  };

  let segmentStart = 0;
  let activePage = getPageIndexForY(lines[0].top, options);

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    const bounds = getPageBounds(activePage, options);
    if (line.bottom > bounds.contentBottom + tolerancePx) {
      const linesBefore = i - segmentStart;
      const linesAfter = lines.length - i;

      // Widow prevention: never strand fewer than `minAfter` lines on the
      // next page — break earlier so exactly `minAfter` lines carry over.
      if (linesAfter < minAfter) {
        const adjusted = lines.length - minAfter;
        if (adjusted - segmentStart >= minBefore && adjusted > segmentStart) {
          return makeSplit(adjusted, activePage);
        }
        return null;
      }

      // Orphan prevention: breaking here would leave fewer than `minBefore`
      // lines at the page bottom. No safe inter-line split exists on this
      // page; the caller should move the whole block instead.
      if (linesBefore < minBefore) {
        return null;
      }

      return makeSplit(i, activePage);
    }

    // Line starts beyond this page entirely (tall gap): roll to its page.
    const linePage = getPageIndexForY(line.top, options);
    if (linePage > activePage) {
      activePage = linePage;
      segmentStart = i;
    }
  }

  return null;
}

export interface PaginationCheckpoint {
  page: number;
  endY: number;
  atTopOfPage: boolean;
  forceNextPage: boolean;
}

interface PaginationSolverState {
  currentPage: number;
  prevEndY: number;
  atTopOfPage: boolean;
  forceNextPage: boolean;
}

function measuresEqual(a: PageBlockMeasure, b: PageBlockMeasure): boolean {
  return (
    a.height === b.height &&
    a.marginTop === b.marginTop &&
    a.marginBottom === b.marginBottom &&
    a.isPageBreak === b.isPageBreak &&
    Boolean(a.isHeading) === Boolean(b.isHeading) &&
    Boolean(a.keepWithNext) === Boolean(b.keepWithNext) &&
    (a.minKeepNextHeight ?? null) === (b.minKeepNextHeight ?? null)
  );
}

function solvePagination(
  blocks: PageBlockMeasure[],
  options: PaginationOptions,
  startIndex: number,
  init: PaginationSolverState,
  earlyStop?: (index: number, checkpoint: PaginationCheckpoint) => boolean,
): {
  marginTopOverrides: (number | null)[];
  blockPages: number[];
  checkpoints: PaginationCheckpoint[];
  endState: PaginationSolverState;
  stoppedEarlyAt: number | null;
} {
  const pageHeightPx = Math.max(120, options.pageHeightPx);
  const marginTopPx = Math.max(0, options.marginTopPx ?? PAGE_MARGIN_TOP_PX);
  const marginBottomPx = Math.max(0, options.marginBottomPx ?? PAGE_MARGIN_BOTTOM_PX);
  const gapPx = Math.max(0, options.gapPx ?? PAGE_GAP_PX);
  const stride = pageHeightPx + gapPx;
  const usableHeight = Math.max(40, pageHeightPx - marginTopPx - marginBottomPx);

  const marginTopOverrides: (number | null)[] = [];
  const blockPages: number[] = [];
  const checkpoints: PaginationCheckpoint[] = [];

  let { currentPage, prevEndY, atTopOfPage, forceNextPage } = init;
  let stoppedEarlyAt: number | null = null;

  const finishBlock = (i: number): boolean => {
    const cp: PaginationCheckpoint = { page: currentPage, endY: prevEndY, atTopOfPage, forceNextPage };
    checkpoints.push(cp);
    if (earlyStop && earlyStop(i, cp)) {
      stoppedEarlyAt = i;
      return true;
    }
    return false;
  };

  for (let i = startIndex; i < blocks.length; i++) {
    const block = blocks[i];
    const natTop = Math.max(0, block.marginTop);
    const natBottom = Math.max(0, block.marginBottom);
    const height = Math.max(0, block.height);

    if (block.isPageBreak) {
      marginTopOverrides.push(0);
      blockPages.push(currentPage);
      prevEndY += height;
      currentPage += 1;
      atTopOfPage = true;
      forceNextPage = true;
      if (finishBlock(i)) break;
      continue;
    }

    if (forceNextPage) {
      const nextPageContentTop = currentPage * stride + marginTopPx;
      const override = Math.max(0, Math.round(nextPageContentTop - prevEndY));
      marginTopOverrides.push(override);
      blockPages.push(currentPage);

      const blockTop = nextPageContentTop;
      const blockBottom = blockTop + height;
      prevEndY = blockBottom + natBottom;
      atTopOfPage = false;
      forceNextPage = false;

      if (height > usableHeight) {
        const endPage = Math.max(currentPage, Math.floor(Math.max(0, blockBottom - marginTopPx) / stride));
        const endPageUsableBottom = endPage * stride + pageHeightPx - marginBottomPx;
        if (blockBottom > endPageUsableBottom) {
          currentPage = endPage + 1;
          atTopOfPage = true;
          forceNextPage = true;
        } else {
          currentPage = endPage;
        }
      }
      if (finishBlock(i)) break;
      continue;
    }

    const pageContentTop = currentPage * stride + marginTopPx;
    const pageUsableBottom = currentPage * stride + pageHeightPx - marginBottomPx;

    let effectiveTopGap = atTopOfPage ? 0 : natTop;
    let candidateTop = prevEndY + effectiveTopGap;
    let candidateBottom = candidateTop + height;

    // Keep-with-next protection for headings so headings never orphan at page bottom
    const shouldKeepWithNext = Boolean(block.isHeading || block.keepWithNext);
    const keepNextPeek =
      shouldKeepWithNext && !atTopOfPage
        ? computeKeepNextPeekHeight(blocks, i, usableHeight)
        : 0;
    const totalNeededWithNext = height + natBottom + keepNextPeek;

    const landsInFooterOrGap = candidateTop >= pageUsableBottom || candidateTop < pageContentTop;
    const overflowsPage = candidateBottom > pageUsableBottom && height <= usableHeight;
    const orphansHeading =
      keepNextPeek > 0 &&
      candidateBottom + natBottom + keepNextPeek > pageUsableBottom &&
      totalNeededWithNext <= usableHeight;

    if ((!atTopOfPage && (overflowsPage || orphansHeading)) || (landsInFooterOrGap && candidateTop >= pageUsableBottom)) {
      currentPage += 1;
      const nextPageContentTop = currentPage * stride + marginTopPx;
      const override = Math.max(0, Math.round(nextPageContentTop - prevEndY));
      marginTopOverrides.push(override);
      blockPages.push(currentPage);

      const blockBottom = nextPageContentTop + height;
      prevEndY = blockBottom + natBottom;
      atTopOfPage = false;

      if (height > usableHeight) {
        const endPage = Math.max(currentPage, Math.floor(Math.max(0, blockBottom - marginTopPx) / stride));
        const endPageUsableBottom = endPage * stride + pageHeightPx - marginBottomPx;
        if (blockBottom > endPageUsableBottom) {
          currentPage = endPage + 1;
          atTopOfPage = true;
          forceNextPage = true;
        } else {
          currentPage = endPage;
        }
      }
      if (finishBlock(i)) break;
      continue;
    }

    if (atTopOfPage && natTop > 0) {
      marginTopOverrides.push(0);
      effectiveTopGap = 0;
      candidateTop = prevEndY;
      candidateBottom = candidateTop + height;
    } else {
      marginTopOverrides.push(null);
    }

    blockPages.push(currentPage);
    prevEndY = candidateBottom + natBottom;
    atTopOfPage = false;

    if (candidateBottom > pageUsableBottom) {
      const endPage = Math.max(currentPage, Math.floor(Math.max(0, candidateBottom - marginTopPx) / stride));
      const endPageUsableBottom = endPage * stride + pageHeightPx - marginBottomPx;
      if (candidateBottom > endPageUsableBottom) {
        currentPage = endPage + 1;
        atTopOfPage = true;
        forceNextPage = true;
      } else {
        currentPage = endPage;
      }
    }
    if (finishBlock(i)) break;
  }

  return {
    marginTopOverrides,
    blockPages,
    checkpoints,
    endState: { currentPage, prevEndY, atTopOfPage, forceNextPage },
    stoppedEarlyAt,
  };
}

export function computePagination(
  blocks: PageBlockMeasure[],
  options: PaginationOptions
): PaginationResult {
  const pageHeightPx = Math.max(120, options.pageHeightPx);
  const marginTopPx = Math.max(0, options.marginTopPx ?? PAGE_MARGIN_TOP_PX);
  const gapPx = Math.max(0, options.gapPx ?? PAGE_GAP_PX);

  const solved = solvePagination(blocks, options, 0, {
    currentPage: 0,
    prevEndY: marginTopPx,
    atTopOfPage: true,
    forceNextPage: false,
  });

  const highestUsedPage = solved.blockPages.length > 0 ? Math.max(...solved.blockPages) : 0;
  const pageCount = Math.max(
    1,
    solved.endState.forceNextPage
      ? solved.endState.currentPage + 1
      : Math.max(solved.endState.currentPage, highestUsedPage) + 1,
  );
  const totalHeightPx = pageCount * pageHeightPx + (pageCount - 1) * gapPx;

  return {
    pageCount,
    totalHeightPx,
    marginTopOverrides: solved.marginTopOverrides,
    blockPages: solved.blockPages,
    checkpoints: solved.checkpoints,
  };
}

/**
 * Incremental re-pagination: resume from `dirtyFromIndex` and stop as soon
 * as the recomputed checkpoint matches the previous pass at the same index
 * and every remaining block measure is unchanged — the rest of the previous
 * result is reused verbatim.
 */
export function computeIncrementalPagination(
  blocks: PageBlockMeasure[],
  options: PaginationOptions,
  previous: { blocks: PageBlockMeasure[]; result: PaginationResult } | null,
  dirtyFromIndex: number,
): PaginationResult {
  if (!previous || dirtyFromIndex <= 0 || previous.result.checkpoints.length === 0) {
    return computePagination(blocks, options);
  }
  const dirty = Math.min(Math.max(1, Math.floor(dirtyFromIndex)), blocks.length);
  const resumeCp = previous.result.checkpoints[dirty - 1];
  if (!resumeCp) return computePagination(blocks, options);

  const pageHeightPx = Math.max(120, options.pageHeightPx);
  const gapPx = Math.max(0, options.gapPx ?? PAGE_GAP_PX);

  const suffixUnchangedFrom = (afterIndex: number): boolean => {
    if (previous.blocks.length !== blocks.length) return false;
    for (let j = afterIndex + 1; j < blocks.length; j++) {
      if (!measuresEqual(blocks[j], previous.blocks[j])) return false;
    }
    return true;
  };

  const solved = solvePagination(
    blocks,
    options,
    dirty,
    {
      currentPage: resumeCp.page,
      prevEndY: resumeCp.endY,
      atTopOfPage: resumeCp.atTopOfPage,
      forceNextPage: resumeCp.forceNextPage,
    },
    (index, cp) => {
      const prevCp = previous.result.checkpoints[index];
      if (!prevCp) return false;
      if (cp.page !== prevCp.page || cp.endY !== prevCp.endY || cp.forceNextPage !== prevCp.forceNextPage) {
        return false;
      }
      return suffixUnchangedFrom(index);
    },
  );

  const marginTopOverrides = [
    ...previous.result.marginTopOverrides.slice(0, dirty),
    ...solved.marginTopOverrides,
  ];
  const blockPages = [...previous.result.blockPages.slice(0, dirty), ...solved.blockPages];
  const checkpoints = [...previous.result.checkpoints.slice(0, dirty), ...solved.checkpoints];

  if (solved.stoppedEarlyAt !== null) {
    const stop = solved.stoppedEarlyAt;
    return {
      pageCount: Math.max(previous.result.pageCount, stop >= 1 ? previous.result.checkpoints[stop].page + 1 : 1),
      totalHeightPx: previous.result.totalHeightPx,
      marginTopOverrides: [...marginTopOverrides, ...previous.result.marginTopOverrides.slice(stop + 1)],
      blockPages: [...blockPages, ...previous.result.blockPages.slice(stop + 1)],
      checkpoints: [...checkpoints, ...previous.result.checkpoints.slice(stop + 1)],
    };
  }

  const highestUsedPage = blockPages.length > 0 ? Math.max(...blockPages) : 0;
  const pageCount = Math.max(
    1,
    solved.endState.forceNextPage
      ? solved.endState.currentPage + 1
      : Math.max(solved.endState.currentPage, highestUsedPage) + 1,
  );
  return {
    pageCount,
    totalHeightPx: pageCount * pageHeightPx + (pageCount - 1) * gapPx,
    marginTopOverrides,
    blockPages,
    checkpoints,
  };
}

/** Pageless mode: one continuous flow, no page breaks or spacer overrides. */
export function computePagelessLayout(blocks: PageBlockMeasure[]): PaginationResult {
  let y = 0;
  const checkpoints: PaginationCheckpoint[] = blocks.map((b) => {
    y += Math.max(0, b.height) + Math.max(0, b.marginBottom);
    return { page: 0, endY: y, atTopOfPage: false, forceNextPage: false };
  });
  return {
    pageCount: 1,
    totalHeightPx: y,
    marginTopOverrides: blocks.map(() => null),
    blockPages: blocks.map(() => 0),
    checkpoints,
  };
}

/**
 * Returns the 1-based page number currently centered in the scroll viewport.
 */
export function getPageNumberForOffset(
  offsetY: number,
  pageHeightPx: number,
  pageCount: number,
  gapPx = PAGE_GAP_PX
): number {
  const safeCount = Math.max(1, pageCount);
  const stride = Math.max(1, pageHeightPx + gapPx);
  const raw = Math.floor(Math.max(0, offsetY) / stride) + 1;
  return Math.min(safeCount, Math.max(1, raw));
}
