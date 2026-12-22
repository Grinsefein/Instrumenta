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

export const PAGE_GAP_PX = 24;
export const PAGE_MARGIN_TOP_PX = 56;
export const PAGE_MARGIN_BOTTOM_PX = 60;

export interface PageBlockMeasure {
  height: number;
  marginTop: number;
  marginBottom: number;
  isPageBreak: boolean;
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
      // Keep the page break marker snug on the current page and push the
      // following block to the top margin of the next page.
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

    // Guard if the previous oversized block pushed prevEndY past this page's usable bottom
    const landsInFooterOrGap = candidateTop >= pageUsableBottom || candidateTop < pageContentTop;
    const overflowsPage = candidateBottom > pageUsableBottom && height <= usableHeight;

    if ((!atTopOfPage && overflowsPage) || (landsInFooterOrGap && candidateTop >= pageUsableBottom)) {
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

    // Normal fit on current page
    if (atTopOfPage && natTop > 0) {
      // Collapse top heading margin at top of a page so lines align with the page margin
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

    // Update currentPage if an oversized block spans across multiple pages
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

  // Avoid adding a trailing blank phantom page if a manual break or tall block is at the very end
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
