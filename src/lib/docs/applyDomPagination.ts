import type { Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import {
  getPageBounds,
  getPageIndexForY,
  PAGE_GAP_PX,
  PAGE_MARGIN_BOTTOM_PX,
  PAGE_MARGIN_TOP_PX,
  type LineBoxRect,
  type PaginationOptions,
} from './pagination.ts';
import {
  EMPTY_PAGE_LAYOUT_SPEC,
  pageLineSpacerPluginKey,
  type LineSpacerEntry,
  type NodeDecorationEntry,
  type PageLayoutDecorationSpec,
} from '../../components/docs/PageLineSpacerExtension.ts';

const HEADING_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
const LIST_TAGS = new Set(['UL', 'OL']);
const BREAK_TOLERANCE_PX = 1.5;

export interface DomPaginationResult {
  pageCount: number;
  lineSpacers: LineSpacerEntry[];
  signature: string;
}

export interface DomPaginationCacheEntry {
  sig: string;
  from: number;
  to: number;
  decos: NodeDecorationEntry[];
  spacers: LineSpacerEntry[];
  endShiftY: number;
  endHighestPage: number;
  endMaxBottomY: number;
  endForceNextPage: boolean;
  endPendingTargetPage: number;
}

export interface DomPaginationCache {
  metaKey: string;
  blocks: Map<number, DomPaginationCacheEntry>;
  states: Map<number, { shiftY: number; forceNextPage: boolean; pendingTargetPage: number }>;
  lastSignature: string;
  prevSignature: string;
  lastResult: DomPaginationResult | null;
}

export function createDomPaginationCache(): DomPaginationCache {
  return {
    metaKey: '',
    blocks: new Map(),
    states: new Map(),
    lastSignature: '',
    prevSignature: '',
    lastResult: null,
  };
}

function hashBlockText(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) {
    h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  }
  return `${text.length}:${h}`;
}

function getNumericMargin(el: Element, prop: 'marginTop' | 'marginBottom'): number {
  const val = Number.parseFloat(window.getComputedStyle(el)[prop]);
  return Number.isFinite(val) && val > 0 ? val : 0;
}

function getNumericPaddingTop(el: Element): number {
  const val = Number.parseFloat(window.getComputedStyle(el).paddingTop);
  return Number.isFinite(val) && val > 0 ? val : 0;
}

function getDirectTable(el: HTMLElement): HTMLTableElement | null {
  if (el.tagName === 'TABLE') return el as HTMLTableElement;
  if (el.classList.contains('tableWrapper')) {
    return el.querySelector(':scope > table') as HTMLTableElement | null;
  }
  return null;
}

function getTableRows(table: HTMLTableElement): HTMLTableRowElement[] {
  const rows: HTMLTableRowElement[] = [];
  for (const child of Array.from(table.children)) {
    if (child.tagName === 'THEAD' || child.tagName === 'TBODY' || child.tagName === 'TFOOT') {
      for (const tr of Array.from(child.children)) {
        if (tr.tagName === 'TR') rows.push(tr as HTMLTableRowElement);
      }
    } else if (child.tagName === 'TR') {
      rows.push(child as HTMLTableRowElement);
    }
  }
  return rows;
}

function getDirectListItems(list: HTMLElement): HTMLLIElement[] {
  return Array.from(list.children).filter((c): c is HTMLLIElement => c.tagName === 'LI');
}

function getNodeRangeForDom(
  editor: Editor,
  el: HTMLElement
): { from: number; to: number; node: ProseMirrorNode } | null {
  try {
    // Prefer resolving via the element's parent + offset for block nodes like tableWrapper/ul/h1/li/tr
    const rawPos = editor.view.posAtDOM(el, 0);
    const $pos = editor.state.doc.resolve(rawPos);

    // Check matching node types by tag
    const tag = el.tagName;
    const isTableWrapper = el.classList.contains('tableWrapper') || tag === 'TABLE';

    for (let d = $pos.depth; d >= 1; d--) {
      const n = $pos.node(d);
      const name = n.type.name;
      if (isTableWrapper && name === 'table') return { from: $pos.before(d), to: $pos.after(d), node: n };
      if (tag === 'TR' && name === 'tableRow') return { from: $pos.before(d), to: $pos.after(d), node: n };
      if ((tag === 'TD' || tag === 'TH') && (name === 'tableCell' || name === 'tableHeader')) {
        return { from: $pos.before(d), to: $pos.after(d), node: n };
      }
      if (tag === 'LI' && (name === 'listItem' || name === 'taskItem')) {
        return { from: $pos.before(d), to: $pos.after(d), node: n };
      }
      if (tag === 'UL' && (name === 'bulletList' || name === 'taskList')) {
        return { from: $pos.before(d), to: $pos.after(d), node: n };
      }
      if (tag === 'OL' && name === 'orderedList') {
        return { from: $pos.before(d), to: $pos.after(d), node: n };
      }
      if (HEADING_TAGS.has(tag) && name === 'heading') {
        return { from: $pos.before(d), to: $pos.after(d), node: n };
      }
      if (tag === 'P' && name === 'paragraph') {
        return { from: $pos.before(d), to: $pos.after(d), node: n };
      }
      if (tag === 'BLOCKQUOTE' && name === 'blockquote') {
        return { from: $pos.before(d), to: $pos.after(d), node: n };
      }
      if (tag === 'PRE' && name === 'codeBlock') {
        return { from: $pos.before(d), to: $pos.after(d), node: n };
      }
    }

    // Fallback for atom/leaf nodes (pageBreak, image, docChart, horizontalRule)
    const nodeAt = editor.state.doc.nodeAt(rawPos);
    if (nodeAt) return { from: rawPos, to: rawPos + nodeAt.nodeSize, node: nodeAt };
    const nodeBefore = rawPos > 0 ? editor.state.doc.nodeAt(rawPos - 1) : null;
    if (nodeBefore && nodeBefore.isAtom) return { from: rawPos - 1, to: rawPos - 1 + nodeBefore.nodeSize, node: nodeBefore };
  } catch {
    return null;
  }
  return null;
}

function getTopLevelNodeRanges(editor: Editor): { from: number; to: number; node: ProseMirrorNode }[] {
  const ranges: { from: number; to: number; node: ProseMirrorNode }[] = [];
  let pos = 0;
  for (let i = 0; i < editor.state.doc.childCount; i++) {
    const child = editor.state.doc.child(i);
    ranges.push({ from: pos, to: pos + child.nodeSize, node: child });
    pos += child.nodeSize;
  }
  return ranges;
}

export function clearDomPagination(_pm: HTMLElement, editor?: Editor | null): void {
  if (!editor) return;
  const state = pageLineSpacerPluginKey.getState(editor.state);
  if (state && (state.spec.nodes.length > 0 || state.spec.lineSpacers.length > 0)) {
    editor.view.dispatch(editor.state.tr.setMeta(pageLineSpacerPluginKey, EMPTY_PAGE_LAYOUT_SPEC));
  }
}

function dispatchDecorations(editor: Editor, spec: PageLayoutDecorationSpec): void {
  const prev = pageLineSpacerPluginKey.getState(editor.state)?.spec;
  if (prev && prev.signature === spec.signature) return;
  editor.view.dispatch(editor.state.tr.setMeta(pageLineSpacerPluginKey, spec));
}

function getFirstLinesPeekHeight(el: HTMLElement): number {
  const style = window.getComputedStyle(el);
  const lineH = Number.parseFloat(style.lineHeight);
  const twoLines = Number.isFinite(lineH) ? lineH * 2 : 44;
  const fullH = el.getBoundingClientRect().height;
  return Math.min(fullH, Math.max(36, twoLines));
}

function getKeepWithNextHeight(children: HTMLElement[], headingIdx: number, usableHeight: number): number {
  let peek = 0;
  let cursor = headingIdx + 1;
  let chainedHeadings = 0;

  while (cursor < children.length) {
    const next = children[cursor];
    if (next.getAttribute('data-type') === 'page-break') return 0;

    const natTop = getNumericMargin(next, 'marginTop');
    const natBottom = getNumericMargin(next, 'marginBottom');

    if (HEADING_TAGS.has(next.tagName) && chainedHeadings < 2) {
      peek += natTop + next.getBoundingClientRect().height + natBottom;
      chainedHeadings += 1;
      cursor += 1;
      continue;
    }

    const table = getDirectTable(next);
    if (table) {
      const rows = getTableRows(table);
      const firstTwoHeight = rows
        .slice(0, rows.length > 1 && rows[0].querySelector('th') ? 2 : 1)
        .reduce((sum, r) => sum + r.getBoundingClientRect().height, 0);
      peek += natTop + Math.max(36, firstTwoHeight || getFirstLinesPeekHeight(next));
      break;
    }

    if (LIST_TAGS.has(next.tagName)) {
      const items = getDirectListItems(next);
      const firstItemH = items[0] ? items[0].getBoundingClientRect().height : getFirstLinesPeekHeight(next);
      peek += natTop + Math.min(usableHeight * 0.45, Math.max(24, firstItemH));
      break;
    }

    peek += natTop + getFirstLinesPeekHeight(next);
    break;
  }

  return Math.min(usableHeight * 0.65, peek);
}

function collectLineClientRects(el: HTMLElement, paperTop: number): LineBoxRect[] {
  const rects: LineBoxRect[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node: Text | null;
  while ((node = walker.nextNode() as Text | null)) {
    if (!node.nodeValue || !node.nodeValue.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const r of Array.from(range.getClientRects())) {
      if (r.width > 0 && r.height > 0) {
        rects.push({ top: r.top - paperTop, bottom: r.bottom - paperTop });
      }
    }
  }
  return rects;
}

function getEffectiveBlockBottom(el: HTMLElement, paperTop: number): number {
  const rectBottom = el.getBoundingClientRect().bottom - paperTop;
  const lineRects = collectLineClientRects(el, paperTop);
  if (!lineRects.length) return rectBottom;
  const lastLineBottom = Math.max(...lineRects.map((r) => r.bottom));
  return Math.max(rectBottom, lastLineBottom);
}

function findOversizedBlockLineSpacers(
  el: HTMLElement,
  paperTop: number,
  shiftY: number,
  options: PaginationOptions,
  editor: Editor
): { entries: LineSpacerEntry[]; addedShift: number } {
  const entries: LineSpacerEntry[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let textNode: Text | null;

  interface WordLineAnchor {
    node: Text;
    offset: number;
    top: number;
    bottom: number;
  }

  const anchors: WordLineAnchor[] = [];

  while ((textNode = walker.nextNode() as Text | null)) {
    const raw = textNode.nodeValue ?? '';
    if (!raw.trim()) continue;
    const range = document.createRange();
    const wordRegex = /\S+/g;
    let match: RegExpExecArray | null;
    while ((match = wordRegex.exec(raw)) !== null) {
      range.setStart(textNode, match.index);
      range.setEnd(textNode, match.index + match[0].length);
      for (const r of Array.from(range.getClientRects())) {
        if (r.height <= 0 || r.width <= 0) continue;
        const top = r.top - paperTop + shiftY;
        const bottom = r.bottom - paperTop + shiftY;
        const last = anchors[anchors.length - 1];
        if (!last || top - last.top > Math.max(6, (last.bottom - last.top) * 0.45)) {
          anchors.push({ node: textNode, offset: match.index, top, bottom });
        } else if (bottom > last.bottom) {
          last.bottom = bottom;
        }
      }
    }
  }

  if (anchors.length < 2) return { entries, addedShift: 0 };

  let addedShift = 0;
  let activePage = getPageIndexForY(anchors[0].top, options);
  let segmentStart = 0;

  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i];
    const shiftedBottom = a.bottom + addedShift;
    const bounds = getPageBounds(activePage, options);

    if (shiftedBottom > bounds.contentBottom - BREAK_TOLERANCE_PX) {
      // Widow/orphan guard (min 2 lines each side): a lone last line carries
      // one more line with it; a segment with <2 lines on the page is pushed
      // wholesale to the next page instead of stranding its first line.
      let breakIdx = i;
      const isLastLine = i === anchors.length - 1;
      if (isLastLine && i - 1 - segmentStart >= 2) {
        breakIdx = i - 1;
      } else if (i - segmentStart < 2 && anchors[segmentStart].top + addedShift > bounds.contentTop + 4) {
        breakIdx = segmentStart;
      }
      const anchor = anchors[breakIdx];
      const nextPage = activePage + 1;
      const nextBounds = getPageBounds(nextPage, options);
      const shiftedTop = anchor.top + addedShift;
      const spacerHeight = Math.max(0, Math.ceil(nextBounds.contentTop - shiftedTop));

      try {
        const pos = editor.view.posAtDOM(anchor.node, anchor.offset);
        if (spacerHeight > 0 && pos > 0 && pos < editor.state.doc.content.size) {
          entries.push({ pos, heightPx: spacerHeight });
          addedShift += spacerHeight;
          activePage = nextPage;
          segmentStart = breakIdx;
        }
      } catch {
        // Ignore unmapped DOM positions
      }
    }
  }

  return { entries, addedShift };
}

function buildNodeDecoKey(nodes: NodeDecorationEntry[], lineSpacers: LineSpacerEntry[]): string {
  const nKey = nodes
    .map((n) => `${n.from}-${n.to}:${Object.entries(n.attrs).map(([k, v]) => `${k}=${v}`).join(';')}`)
    .join('|');
  const lKey = lineSpacers.map((s) => `${s.pos}:${Math.ceil(s.heightPx)}`).join('|');
  return `${nKey}#${lKey}`;
}

/**
 * Computes exact, Google Docs-style pagination purely from natural layout geometry
 * and applies ALL visual spacers via ProseMirror `Decoration.node` and `Decoration.widget`.
 *
 * Guarantees:
 *   - Headings stay paired with their following content (keep-with-next)
 *   - Lists split cleanly between whole `<li>` items (including nested lists)
 *   - Tables split cleanly between whole `<tr>` rows with crisp continuation top rules
 *   - Standard paragraphs never slice mid-line across page boundaries
 *   - Rare giant blocks taller than one page split cleanly between whole visual lines
 *   - Survives Yjs sync, focus, typing, and ProseMirror DOM reconciliation untouched
 */
export function applyDomPagination(
  paper: HTMLElement,
  editor: Editor | null | undefined,
  options: {
    pageHeightPx: number;
    pageWidthPx: number;
    pageSize: string;
    marginTopPx?: number;
    marginBottomPx?: number;
    gapPx?: number;
    cache?: DomPaginationCache;
  }
): DomPaginationResult | null {
  if (!editor) return null;
  const pm = paper.querySelector('.ProseMirror') as HTMLElement | null;
  if (!pm) return null;

  const opts: PaginationOptions = {
    pageHeightPx: options.pageHeightPx,
    marginTopPx: options.marginTopPx ?? PAGE_MARGIN_TOP_PX,
    marginBottomPx: options.marginBottomPx ?? PAGE_MARGIN_BOTTOM_PX,
    gapPx: options.gapPx ?? PAGE_GAP_PX,
  };
  const usableHeight = getPageBounds(0, opts).usableHeight;

  // Step 1: Temporarily measure natural unspaced geometry if decorations exist
  const prevState = pageLineSpacerPluginKey.getState(editor.state);
  const hadDecos = Boolean(prevState && (prevState.spec.nodes.length > 0 || prevState.spec.lineSpacers.length > 0));
  if (hadDecos) {
    // Use direct synchronous measurement on unspaced state by reading doc nodes after a single clean pass
    // Keep track of previous signature so we only replace when geometry actually changed
    editor.view.dispatch(editor.state.tr.setMeta(pageLineSpacerPluginKey, EMPTY_PAGE_LAYOUT_SPEC));
  }

  const paperTop = paper.getBoundingClientRect().top;
  const children = Array.from(pm.children) as HTMLElement[];
  const topRanges = getTopLevelNodeRanges(editor);

  // ---- Phase 1: measure reads only (natural geometry, decorations cleared).
  // One rect read per top-level block; subtree walks happen lazily only for
  // blocks at/after the first dirty index during placement below.
  const cache = options.cache ?? null;
  const metaKey = `${options.pageSize}:${options.pageHeightPx}x${options.pageWidthPx}:${opts.marginTopPx ?? PAGE_MARGIN_TOP_PX}:${opts.marginBottomPx ?? PAGE_MARGIN_BOTTOM_PX}:${opts.gapPx ?? PAGE_GAP_PX}`;
  if (cache && cache.metaKey !== metaKey) {
    cache.metaKey = metaKey;
    cache.blocks.clear();
    cache.states.clear();
    cache.lastSignature = '';
    cache.prevSignature = '';
    cache.lastResult = null;
  }

  interface BlockMeasure {
    top: number;
    bottom: number;
    height: number;
    marginTop: number;
    marginBottom: number;
    sig: string;
  }
  const measures: BlockMeasure[] = children.map((el) => {
    const rect = el.getBoundingClientRect();
    let mediaSig = '';
    if (el.tagName === 'IMG' || el.querySelector('img,video')) {
      const media = el.tagName === 'IMG' ? el : el.querySelector('img,video');
      mediaSig = `|m:${media?.getAttribute('src')?.slice(0, 48) ?? ''}:${(media as HTMLElement | null)?.offsetHeight ?? 0}`;
    }
    return {
      top: rect.top - paperTop,
      bottom: rect.bottom - paperTop,
      height: rect.height,
      marginTop: getNumericMargin(el, 'marginTop'),
      marginBottom: getNumericMargin(el, 'marginBottom'),
      sig: `${el.tagName}|${el.childElementCount}|${Math.round(rect.height)}|${hashBlockText(el.textContent ?? '')}${mediaSig}`,
    };
  });

  // First dirty block: prefix blocks keep identical sigs, so their recorded
  // decorations replay verbatim and no subtree measurement is needed for them.
  let dirtyIndex = 0;
  if (cache) {
    dirtyIndex = measures.length;
    for (let i = 0; i < measures.length; i++) {
      if (cache.blocks.get(i)?.sig !== measures[i].sig) {
        dirtyIndex = i;
        break;
      }
    }
  }
  let stabilized = dirtyIndex >= measures.length;

  const nodeDecos: NodeDecorationEntry[] = [];
  const lineSpacers: LineSpacerEntry[] = [];

  // Track cumulative vertical shift introduced by all spacers applied above the current element
  let shiftY = 0;
  let highestPage = 0;
  let forceNextPageFromBreak = false;
  let pendingBreakTargetPage = 0;
  let maxContentBottomY = opts.marginTopPx ?? PAGE_MARGIN_TOP_PX;

  const pushNodeStyle = (range: { from: number; to: number } | null, attrs: Record<string, string>) => {
    if (!range) return;
    nodeDecos.push({ from: range.from, to: range.to, attrs });
  };

  for (let i = 0; i < children.length; i++) {
    const el = children[i];
    const range = topRanges[i] ?? getNodeRangeForDom(editor, el);
    const isPageBreak = el.getAttribute('data-type') === 'page-break';
    const measure = measures[i];
    const stateAtStart = { shiftY, forceNextPage: forceNextPageFromBreak, pendingTargetPage: pendingBreakTargetPage };
    const blockDecoStart = nodeDecos.length;
    const blockSpacerStart = lineSpacers.length;

    const recordEntry = () => {
      if (!cache || !range) return;
      cache.blocks.set(i, {
        sig: measure.sig,
        from: range.from,
        to: range.to,
        decos: nodeDecos.slice(blockDecoStart),
        spacers: lineSpacers.slice(blockSpacerStart),
        endShiftY: shiftY,
        endHighestPage: highestPage,
        endMaxBottomY: maxContentBottomY,
        endForceNextPage: forceNextPageFromBreak,
        endPendingTargetPage: pendingBreakTargetPage,
      });
      cache.states.set(i, stateAtStart);
    };

    // Early-stop stabilization: once the incoming state matches the previous
    // pass at this index, the remaining placements are deterministic replays.
    if (!stabilized && cache && i > dirtyIndex) {
      const prevState = cache.states.get(i);
      if (
        prevState &&
        prevState.shiftY === shiftY &&
        prevState.forceNextPage === forceNextPageFromBreak &&
        prevState.pendingTargetPage === pendingBreakTargetPage
      ) {
        stabilized = true;
      }
    }

    const cachedEntry = cache?.blocks.get(i);
    if (cache && cachedEntry && cachedEntry.sig === measure.sig && (i < dirtyIndex || stabilized)) {
      const posDelta = (range?.from ?? cachedEntry.from) - cachedEntry.from;
      for (const deco of cachedEntry.decos) {
        nodeDecos.push({ from: deco.from + posDelta, to: deco.to + posDelta, attrs: deco.attrs });
      }
      for (const spacer of cachedEntry.spacers) {
        lineSpacers.push({ pos: spacer.pos + posDelta, heightPx: spacer.heightPx });
      }
      shiftY = cachedEntry.endShiftY;
      highestPage = Math.max(highestPage, cachedEntry.endHighestPage);
      maxContentBottomY = Math.max(maxContentBottomY, cachedEntry.endMaxBottomY);
      forceNextPageFromBreak = cachedEntry.endForceNextPage;
      pendingBreakTargetPage = cachedEntry.endPendingTargetPage;
      continue;
    }

    const rect = el.getBoundingClientRect();
    const natTop = measure.top;
    const natBottom = measure.bottom;
    const height = measure.height;

    const prevElBottom = i > 0
      ? measures[i - 1].bottom + shiftY
      : (opts.marginTopPx ?? PAGE_MARGIN_TOP_PX);

    // Note: in flex-column ProseMirror, natural gap between prevEl.bottom and el.top is prevMB + elMT
    const cssMarginTop = measure.marginTop;
    const prevCssMarginBottom = i > 0 ? measures[i - 1].marginBottom : 0;

    if (isPageBreak) {
      pushNodeStyle(range, { style: 'margin-top: 0px;', 'data-page-spacer': '1' });
      const adjustedBreakTop = prevElBottom + prevCssMarginBottom;
      shiftY += adjustedBreakTop - natTop;
      const brPage = getPageIndexForY(adjustedBreakTop, opts);
      pendingBreakTargetPage = brPage + 1;
      forceNextPageFromBreak = true;
      highestPage = Math.max(highestPage, pendingBreakTargetPage);
      recordEntry();
      continue;
    }

    let curTop = natTop + shiftY;
    let curBottom = natBottom + shiftY;

    // Helper: snap this top-level block cleanly to `targetY`
    const moveBlockTo = (targetY: number) => {
      const override = Math.max(0, Math.ceil(targetY - prevElBottom - prevCssMarginBottom));
      pushNodeStyle(range, { style: `margin-top: ${override}px;`, 'data-page-spacer': '1' });
      const delta = (prevElBottom + prevCssMarginBottom + override) - curTop;
      shiftY += delta;
      curTop += delta;
      curBottom += delta;
    };

    // Collapse top margin on very first block of page 1
    if (i === 0 && cssMarginTop > 0) {
      const targetTop = opts.marginTopPx ?? PAGE_MARGIN_TOP_PX;
      const delta = targetTop - curTop;
      pushNodeStyle(range, { style: 'margin-top: 0px;', 'data-page-spacer': '1' });
      shiftY += delta;
      curTop += delta;
      curBottom += delta;
    } else if (forceNextPageFromBreak) {
      const nextBounds = getPageBounds(pendingBreakTargetPage, opts);
      moveBlockTo(nextBounds.contentTop);
      forceNextPageFromBreak = false;
    }

    let currentPage = getPageIndexForY(curTop, opts);
    let bounds = getPageBounds(currentPage, opts);
    let isAtTopOfPage = i === 0 || Math.abs(curTop - bounds.contentTop) <= 4;

    // If element starts inside bottom margin or inter-page gutter, snap to next page top
    if (curTop >= bounds.contentBottom - BREAK_TOLERANCE_PX) {
      const nextBounds = getPageBounds(currentPage + 1, opts);
      moveBlockTo(nextBounds.contentTop);
      currentPage += 1;
      bounds = nextBounds;
      isAtTopOfPage = true;
    }

    const isHeading = HEADING_TAGS.has(el.tagName);
    const isList = LIST_TAGS.has(el.tagName);
    const table = getDirectTable(el);

    if (isHeading && !isAtTopOfPage) {
      const peek = getKeepWithNextHeight(children, i, usableHeight);
      const natMB = getNumericMargin(el, 'marginBottom');
      const neededBottom = curBottom + (peek > 0 ? natMB + peek : 0);
      if (neededBottom > bounds.contentBottom - BREAK_TOLERANCE_PX && height + natMB + peek <= usableHeight) {
        const nextBounds = getPageBounds(currentPage + 1, opts);
        moveBlockTo(nextBounds.contentTop);
        currentPage += 1;
        bounds = nextBounds;
      }
    } else if (isList) {
      const items = getDirectListItems(el);
      const firstItem = items[0];
      const firstItemHeight = firstItem ? firstItem.getBoundingClientRect().height : height;
      const listPadTop = firstItem ? firstItem.getBoundingClientRect().top - rect.top : 0;

      // Push entire list if even its first item cannot fit on the current page
      if (
        !isAtTopOfPage &&
        curTop + listPadTop + firstItemHeight > bounds.contentBottom - BREAK_TOLERANCE_PX &&
        listPadTop + firstItemHeight <= usableHeight
      ) {
        const nextBounds = getPageBounds(currentPage + 1, opts);
        moveBlockTo(nextBounds.contentTop);
        currentPage += 1;
        bounds = nextBounds;
      }

      // Walk list items and split cleanly between whole <li> items
      let prevItemBot = curTop;
      let prevItemMB = 0;

      for (let liIdx = 0; liIdx < items.length; liIdx++) {
        const li = items[liIdx];
        const liRect = li.getBoundingClientRect();
        const liTop = liRect.top - paperTop + shiftY;
        const liBottom = liRect.bottom - paperTop + shiftY;
        const liH = liRect.height;
        const liMB = getNumericMargin(li, 'marginBottom');
        const liPage = getPageIndexForY(liTop, opts);
        const liBounds = getPageBounds(liPage, opts);
        const liRange = getNodeRangeForDom(editor, li);

        if (liIdx > 0 && liBottom > liBounds.contentBottom - BREAK_TOLERANCE_PX && liH <= usableHeight) {
          const nextPage = liTop >= liBounds.sheetBottom ? liPage : liPage + 1;
          const nextBounds = getPageBounds(nextPage, opts);
          // In CSS block flow inside <ul>/<ol>, margin-top collapses with prevItemMB -> max(prevItemMB, override) = override
          const override = Math.max(0, Math.ceil(nextBounds.contentTop - prevItemBot));
          const naturalGap = Math.max(liTop - prevItemBot, prevItemMB);
          const addedDelta = override - naturalGap;
          pushNodeStyle(liRange, { style: `margin-top: ${override}px;`, 'data-page-item-spacer': '1' });
          shiftY += addedDelta;
          prevItemBot = nextBounds.contentTop + liH;
          curBottom = Math.max(curBottom, prevItemBot);
        } else if (liH > usableHeight) {
          const res = findOversizedBlockLineSpacers(li, paperTop, shiftY, opts, editor);
          lineSpacers.push(...res.entries);
          shiftY += res.addedShift;
          prevItemBot = liBottom + res.addedShift;
          curBottom = Math.max(curBottom, prevItemBot);
        } else {
          prevItemBot = liBottom;
          curBottom = Math.max(curBottom, liBottom);
        }
        prevItemMB = liMB;
      }
    } else if (table) {
      const rows = getTableRows(table);
      const firstKeepRows = rows.slice(0, rows.length > 1 && rows[0].querySelector('th') ? 2 : 1);
      const firstKeepHeight = firstKeepRows.reduce((sum, r) => sum + r.getBoundingClientRect().height, 0);
      const tableOffsetTop = rows[0] ? rows[0].getBoundingClientRect().top - rect.top : 0;

      // Push entire table if header + first data row won't fit on the current page
      if (
        !isAtTopOfPage &&
        curTop + tableOffsetTop + firstKeepHeight > bounds.contentBottom - BREAK_TOLERANCE_PX &&
        tableOffsetTop + firstKeepHeight <= usableHeight
      ) {
        const nextBounds = getPageBounds(currentPage + 1, opts);
        moveBlockTo(nextBounds.contentTop);
        currentPage += 1;
        bounds = nextBounds;
      }

      // Walk table rows and push crossing rows cleanly to next page top via cell padding-top spacer
      for (let r = 0; r < rows.length; r++) {
        const tr = rows[r];
        const trRect = tr.getBoundingClientRect();
        const trTop = trRect.top - paperTop + shiftY;
        const trBottom = trRect.bottom - paperTop + shiftY;
        const trH = trRect.height;
        const trPage = getPageIndexForY(trTop, opts);
        const trBounds = getPageBounds(trPage, opts);

        if (r > 0 && (trBottom > trBounds.contentBottom - BREAK_TOLERANCE_PX || trTop >= trBounds.contentBottom - BREAK_TOLERANCE_PX) && trH <= usableHeight) {
          const nextPage = trTop >= trBounds.sheetBottom ? trPage : trPage + 1;
          const nextBounds = getPageBounds(nextPage, opts);
          const spacer = Math.max(0, Math.ceil(nextBounds.contentTop - trTop));

          if (spacer > 0) {
            const prevRowRange = getNodeRangeForDom(editor, rows[r - 1]);
            const curRowRange = getNodeRangeForDom(editor, tr);
            pushNodeStyle(prevRowRange, { 'data-page-row-end': '1' });
            pushNodeStyle(curRowRange, { 'data-page-row-break': '1' });

            for (const cell of Array.from(tr.children) as HTMLElement[]) {
              const basePad = getNumericPaddingTop(cell);
              const cellRange = getNodeRangeForDom(editor, cell);
              pushNodeStyle(cellRange, {
                style: `--wd-row-break-spacer: ${spacer}px; padding-top: ${basePad + spacer}px;`,
                'data-page-cell-pad': '1',
              });
            }

            shiftY += spacer;
            curBottom = Math.max(curBottom, trBottom + spacer);
            continue;
          }
        }
        curBottom = Math.max(curBottom, trBottom);
      }
    } else {
      // Standard block: paragraph, blockquote, pre, image, chart
      const effectiveBottom = Math.max(curBottom, getEffectiveBlockBottom(el, paperTop) + shiftY);
      if (effectiveBottom > bounds.contentBottom - BREAK_TOLERANCE_PX) {
        if (!isAtTopOfPage && height <= usableHeight) {
          const nextBounds = getPageBounds(currentPage + 1, opts);
          const beforeTop = curTop;
          moveBlockTo(nextBounds.contentTop);
          curBottom = Math.max(curBottom, effectiveBottom + (curTop - beforeTop));
        } else if (height > usableHeight) {
          const res = findOversizedBlockLineSpacers(el, paperTop, shiftY, opts, editor);
          lineSpacers.push(...res.entries);
          shiftY += res.addedShift;
          curBottom = Math.max(effectiveBottom + res.addedShift, curBottom);
        }
      }
    }

    if (curBottom > maxContentBottomY) maxContentBottomY = curBottom;
    highestPage = Math.max(highestPage, getPageIndexForY(Math.max(curTop, curBottom - 2), opts));
    recordEntry();
  }

  const pageCount = Math.max(1, highestPage + 1);
  const decoSig = buildNodeDecoKey(nodeDecos, lineSpacers);
  const signature = `${options.pageSize}:${options.pageHeightPx}:${options.pageWidthPx}:${pageCount}:${Math.round(maxContentBottomY)}:${decoSig}`;

  const result: DomPaginationResult = {
    pageCount,
    lineSpacers,
    signature,
  };

  // Oscillation cycle guard (A-B-A signatures): if this pass reproduces the
  // signature from two passes ago, the layout is flip-flopping (e.g. a tall
  // block anchoring itself across the boundary). Lock the previous pass.
  if (cache && cache.lastResult && signature === cache.prevSignature && signature !== cache.lastSignature) {
    return cache.lastResult;
  }
  if (cache) {
    cache.prevSignature = cache.lastSignature;
    cache.lastSignature = signature;
    cache.lastResult = result;
  }

  dispatchDecorations(editor, {
    nodes: nodeDecos,
    lineSpacers,
    signature,
  });

  return result;
}
