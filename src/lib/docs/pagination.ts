export type PageSizeKey = 'letter' | 'a4';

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
};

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
  const gapPx = Math.max(0, options.gapPx ?? PAGE_GAP_PX);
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
export function findSafeLineSplit(
  lineRects: LineBoxRect[],
  options: PaginationOptions,
  tolerancePx = 1
): LineSplitCandidate | null {
  if (lineRects.length < 2) return null;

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

  const firstPage = getPageIndexForY(lines[0].top, options);
  const bounds = getPageBounds(firstPage, options);

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.bottom > bounds.contentBottom + tolerancePx) {
      const nextBounds = getPageBounds(firstPage + 1, options);
      const breakTopY = line.top;
      const spacerHeightPx = Math.max(0, Math.ceil(nextBounds.contentTop - breakTopY));
      return {
        lineIndex: i,
        breakTopY,
        spacerHeightPx,
      };
    }
  }

  return null;
}

export function computePagination(
  blocks: PageBlockMeasure[],
  options: PaginationOptions
): PaginationResult {
  const pageHeightPx = Math.max(120, options.pageHeightPx);
  const marginTopPx = Math.max(0, options.marginTopPx ?? PAGE_MARGIN_TOP_PX);
  const marginBottomPx = Math.max(0, options.marginBottomPx ?? PAGE_MARGIN_BOTTOM_PX);
  const gapPx = Math.max(0, options.gapPx ?? PAGE_GAP_PX);
  const stride = pageHeightPx + gapPx;
  const usableHeight = Math.max(40, pageHeightPx - marginTopPx - marginBottomPx);

  const marginTopOverrides: (number | null)[] = [];
  const blockPages: number[] = [];

  let currentPage = 0;
  let prevEndY = marginTopPx;
  let atTopOfPage = true;
  let forceNextPage = false;

  for (let i = 0; i < blocks.length; i++) {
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
  }

  const highestUsedPage = blockPages.length > 0 ? Math.max(...blockPages) : 0;
  const pageCount = Math.max(1, forceNextPage ? currentPage + 1 : Math.max(currentPage, highestUsedPage) + 1);
  const totalHeightPx = pageCount * pageHeightPx + (pageCount - 1) * gapPx;

  return {
    pageCount,
    totalHeightPx,
    marginTopOverrides,
    blockPages,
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
