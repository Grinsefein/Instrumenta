import type { Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import {
  detectPaginationCycle,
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
  type RepeatedHeaderCellEntry,
} from '../../components/docs/PageLineSpacerExtension.ts';

const HEADING_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
const LIST_TAGS = new Set(['UL', 'OL']);
const BREAK_TOLERANCE_PX = 1.5;

export interface DomPaginationResult {
  pageCount: number;
  lineSpacers: LineSpacerEntry[];
  repeatedHeaders: RepeatedHeaderCellEntry[];
  signature: string;
  measuredBlockCount: number;
  reusedBlockCount: number;
  dirtyFromIndex: number;
  stoppedEarlyAt: number | null;
  oscillationGuarded: boolean;
  durationMs: number;
}

interface SubItemMeasure {
  height: number;
  marginTop: number;
  marginBottom: number;
  relTop: number;
  range: { from: number; to: number } | null;
}

interface TableRowMeasure {
  height: number;
  relTop: number;
  hasHeaderCells: boolean;
  rowRange: { from: number; to: number } | null;
  cells: {
    basePadTop: number;
    range: { from: number; to: number } | null;
    text: string;
    textAlign: string;
  }[];
}

interface LineAnchorMeasure {
  pos: number;
  relTop: number;
  relBottom: number;
}

interface BlockRawMeasure {
  tagName: string;
  isPageBreak: boolean;
  isHeading: boolean;
  isList: boolean;
  isTable: boolean;
  isFootnoteSection: boolean;
  natTop: number;
  natBottom: number;
  height: number;
  marginTop: number;
  marginBottom: number;
  sig: string;
  listItems?: SubItemMeasure[];
  listPadTop?: number;
  tableRows?: TableRowMeasure[];
  tableOffsetTop?: number;
  tableHeaderHeight?: number;
  tableHeaderCells?: { text: string; textAlign: string }[];
  tableHasRepeatingHeader?: boolean;
  lineAnchors?: LineAnchorMeasure[];
  effectiveBottomOffset?: number;
}

export interface DomPaginationCacheEntry {
  sig: string;
  from: number;
  to: number;
  tagName: string;
  natTop: number;
  natBottom: number;
  height: number;
  marginTop: number;
  marginBottom: number;
  pageIndex: number;
  startShiftY: number;
  appliedMarginTopDelta: number;
  appliedSubSpacerSum: number;
  appliedLineSpacerSum: number;
  decos: NodeDecorationEntry[];
  spacers: LineSpacerEntry[];
  repeatedHeaders: RepeatedHeaderCellEntry[];
  endShiftY: number;
  endHighestPage: number;
  endMaxBottomY: number;
  endForceNextPage: boolean;
  endPendingTargetPage: number;
}

export interface DomPaginationCache {
  metaKey: string;
  blockCount: number;
  blocks: Map<number, DomPaginationCacheEntry>;
  states: Map<number, { shiftY: number; forceNextPage: boolean; pendingTargetPage: number }>;
  signatureHistory: string[];
  lastSignature: string;
  prevSignature: string;
  lastResult: DomPaginationResult | null;
  lastFootnoteReservePage: number;
}

export function createDomPaginationCache(): DomPaginationCache {
  return {
    metaKey: '',
    blockCount: 0,
    blocks: new Map(),
    states: new Map(),
    signatureHistory: [],
    lastSignature: '',
    prevSignature: '',
    lastResult: null,
    lastFootnoteReservePage: -1,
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

function isHeaderRow(tr: HTMLTableRowElement): boolean {
  if (tr.parentElement?.tagName === 'THEAD') return true;
  const cells = Array.from(tr.children);
  return cells.length > 0 && cells.every((c) => c.tagName === 'TH');
}

function getDirectListItems(list: HTMLElement): HTMLLIElement[] {
  return Array.from(list.children).filter((c): c is HTMLLIElement => c.tagName === 'LI');
}

function getNodeRangeForDom(
  editor: Editor,
  el: HTMLElement
): { from: number; to: number; node: ProseMirrorNode } | null {
  try {
    const rawPos = editor.view.posAtDOM(el, 0);
    const $pos = editor.state.doc.resolve(rawPos);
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
  if (
    state &&
    (state.spec.nodes.length > 0 ||
      state.spec.lineSpacers.length > 0 ||
      (state.spec.repeatedHeaders?.length ?? 0) > 0)
  ) {
    editor.view.dispatch(editor.state.tr.setMeta(pageLineSpacerPluginKey, EMPTY_PAGE_LAYOUT_SPEC));
  }
}

function dispatchDecorations(editor: Editor, spec: PageLayoutDecorationSpec): void {
  const prev = pageLineSpacerPluginKey.getState(editor.state)?.spec;
  if (prev && prev.signature === spec.signature) return;
  editor.view.dispatch(editor.state.tr.setMeta(pageLineSpacerPluginKey, spec));
}

function computeBlockSignature(el: HTMLElement, height: number): string {
  let mediaSig = '';
  if (el.tagName === 'IMG' || el.querySelector('img,video')) {
    const media = el.tagName === 'IMG' ? el : el.querySelector('img,video');
    mediaSig = `|m:${media?.getAttribute('src')?.slice(0, 48) ?? ''}:${(media as HTMLElement | null)?.offsetHeight ?? 0}`;
  }
  return `${el.tagName}|${el.childElementCount}|${Math.round(height)}|${hashBlockText(el.textContent ?? '')}${mediaSig}`;
}

function getFirstLinesPeekHeightFromElement(el: HTMLElement, fullHeight: number): number {
  const style = window.getComputedStyle(el);
  const lineH = Number.parseFloat(style.lineHeight);
  const twoLines = Number.isFinite(lineH) ? lineH * 2 : 44;
  return Math.min(fullHeight, Math.max(36, twoLines));
}

function collectLineClientRects(el: HTMLElement, elTop: number): LineBoxRect[] {
  const rects: LineBoxRect[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node: Text | null;
  while ((node = walker.nextNode() as Text | null)) {
    if (!node.nodeValue || !node.nodeValue.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const r of Array.from(range.getClientRects())) {
      if (r.width > 0 && r.height > 0) {
        rects.push({ top: r.top - elTop, bottom: r.bottom - elTop });
      }
    }
  }
  return rects;
}

/**
 * Pure read-only extraction of visual line anchors for blocks taller than one page.
 * Runs exclusively in Phase 1 (before any ProseMirror decoration writes).
 */
function measureLineAnchors(el: HTMLElement, elTop: number, editor: Editor): LineAnchorMeasure[] {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let textNode: Text | null;

  interface RawAnchor {
    node: Text;
    offset: number;
    relTop: number;
    relBottom: number;
  }
  const rawAnchors: RawAnchor[] = [];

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
        const relTop = r.top - elTop;
        const relBottom = r.bottom - elTop;
        const last = rawAnchors[rawAnchors.length - 1];
        if (!last || relTop - last.relTop > Math.max(6, (last.relBottom - last.relTop) * 0.45)) {
          rawAnchors.push({ node: textNode, offset: match.index, relTop, relBottom });
        } else if (relBottom > last.relBottom) {
          last.relBottom = relBottom;
        }
      }
    }
  }

  const out: LineAnchorMeasure[] = [];
  for (const a of rawAnchors) {
    try {
      const pos = editor.view.posAtDOM(a.node, a.offset);
      out.push({ pos, relTop: a.relTop, relBottom: a.relBottom });
    } catch {
      // Ignore unmapped DOM nodes
    }
  }
  return out;
}

/**
 * Phase 2 pure solver for splitting an oversized block (> 1 usable page) between
 * whole visual lines while enforcing widow/orphan prevention (min 2 lines each side).
 */
function solveOversizedLineSpacers(
  anchors: LineAnchorMeasure[],
  blockTopY: number,
  options: PaginationOptions,
  docSize: number
): { entries: LineSpacerEntry[]; addedShift: number } {
  if (anchors.length < 2) return { entries: [], addedShift: 0 };

  const entries: LineSpacerEntry[] = [];
  let addedShift = 0;
  let activePage = getPageIndexForY(blockTopY + anchors[0].relTop, options);
  let segmentStart = 0;

  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i];
    const shiftedBottom = blockTopY + a.relBottom + addedShift;
    const bounds = getPageBounds(activePage, options);

    if (shiftedBottom > bounds.contentBottom - BREAK_TOLERANCE_PX) {
      let breakIdx = i;
      const isLastLine = i === anchors.length - 1;
      if (isLastLine && i - 1 - segmentStart >= 2) {
        breakIdx = i - 1;
      } else if (
        i - segmentStart < 2 &&
        blockTopY + anchors[segmentStart].relTop + addedShift > bounds.contentTop + 4
      ) {
        breakIdx = segmentStart;
      }
      const anchor = anchors[breakIdx];
      const nextPage = activePage + 1;
      const nextBounds = getPageBounds(nextPage, options);
      const shiftedTop = blockTopY + anchor.relTop + addedShift;
      const spacerHeight = Math.max(0, Math.ceil(nextBounds.contentTop - shiftedTop));

      if (spacerHeight > 0 && anchor.pos > 0 && anchor.pos < docSize) {
        entries.push({ pos: anchor.pos, heightPx: spacerHeight });
        addedShift += spacerHeight;
        activePage = nextPage;
        segmentStart = breakIdx;
      }
    }
  }

  return { entries, addedShift };
}

function buildNodeDecoKey(
  nodes: NodeDecorationEntry[],
  lineSpacers: LineSpacerEntry[],
  repeatedHeaders: RepeatedHeaderCellEntry[]
): string {
  const nKey = nodes
    .map((n) => `${n.from}-${n.to}:${Object.entries(n.attrs).map(([k, v]) => `${k}=${v}`).join(';')}`)
    .join('|');
  const lKey = lineSpacers.map((s) => `${s.pos}:${Math.ceil(s.heightPx)}`).join('|');
  const rKey = repeatedHeaders.map((r) => `${r.pos}:${Math.ceil(r.spacerPx)}:${Math.ceil(r.heightPx)}`).join('|');
  return `${nKey}#${lKey}#${rKey}`;
}

function computeKeepWithNextPeek(
  measures: BlockRawMeasure[],
  headingIdx: number,
  usableHeight: number,
  peekHeights: Map<number, number>
): number {
  let peek = 0;
  let cursor = headingIdx + 1;
  let chainedHeadings = 0;

  while (cursor < measures.length) {
    const next = measures[cursor];
    if (next.isPageBreak) return 0;

    if (next.isHeading && chainedHeadings < 2) {
      peek += next.marginTop + next.height + next.marginBottom;
      chainedHeadings += 1;
      cursor += 1;
      continue;
    }

    if (next.isTable && next.tableRows && next.tableRows.length > 0) {
      const keepCount = next.tableRows.length > 1 && next.tableRows[0].hasHeaderCells ? 2 : 1;
      const firstTwoH = next.tableRows.slice(0, keepCount).reduce((sum, r) => sum + r.height, 0);
      peek += next.marginTop + Math.max(36, firstTwoH);
      break;
    }

    if (next.isList && next.listItems && next.listItems.length > 0) {
      peek += next.marginTop + Math.min(usableHeight * 0.45, Math.max(24, next.listItems[0].height));
      break;
    }

    const bodyPeek = peekHeights.get(cursor) ?? Math.min(next.height, 44);
    peek += next.marginTop + bodyPeek;
    break;
  }

  return Math.min(usableHeight * 0.65, peek);
}

/**
 * Two-phase, incremental DOM pagination engine.
 *
 * Performance:
 *   - Never clears existing ProseMirror decorations during typing (eliminates the
 *     double full-document forced reflow per keystroke).
 *   - Phase 1 performs strictly READ-ONLY DOM measurements and skips untouched
 *     prefix blocks when `dirtyFromPos` points inside a later block.
 *   - Phase 2 solves placement purely in JS (zero layout reads) with early-stop
 *     stabilization once break boundaries match the prior pass, then issues at
 *     most ONE ProseMirror transaction if the decoration signature changed.
 *
 * Guarantees:
 *   - `keepWithNext` for headings (including chained headings)
 *   - Widow/orphan prevention (min 2 lines each side on split blocks)
 *   - Repeating table header rows (`<thead>` / leading all-`<th>` row) on split tables
 *   - Clean splits between whole `<li>` items and `<tr>` rows
 *   - Oscillation cycle guard for repeating signatures (e.g. footnotes pushing
 *     their own anchors across page boundaries)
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
    /** Minimum ProseMirror position changed since the last pass (enables O(tail) incremental pass). */
    dirtyFromPos?: number | null;
  }
): DomPaginationResult | null {
  if (!editor) return null;
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const pm = paper.querySelector('.ProseMirror') as HTMLElement | null;
  if (!pm) return null;

  const marginTopPx = options.marginTopPx ?? PAGE_MARGIN_TOP_PX;
  const marginBottomPx = options.marginBottomPx ?? PAGE_MARGIN_BOTTOM_PX;
  const gapPx = options.gapPx ?? PAGE_GAP_PX;
  const opts: PaginationOptions = {
    pageHeightPx: options.pageHeightPx,
    marginTopPx,
    marginBottomPx,
    gapPx,
  };
  const usableHeight = getPageBounds(0, opts).usableHeight;

  const cache = options.cache ?? null;
  const metaKey = `${options.pageSize}:${options.pageHeightPx}x${options.pageWidthPx}:${marginTopPx}:${marginBottomPx}:${gapPx}`;
  const metaChanged = Boolean(cache && cache.metaKey !== metaKey);

  if (metaChanged && cache) {
    // Only clear decorations when page geometry (size/orientation/margins/width) changes.
    clearDomPagination(pm, editor);
    cache.metaKey = metaKey;
    cache.blockCount = 0;
    cache.blocks.clear();
    cache.states.clear();
    cache.signatureHistory = [];
    cache.lastSignature = '';
    cache.prevSignature = '';
    cache.lastResult = null;
    cache.lastFootnoteReservePage = -1;
  } else if (!cache) {
    // Stateless callers still measure natural unspaced geometry.
    clearDomPagination(pm, editor);
  }

  const children = Array.from(pm.children) as HTMLElement[];
  const topRanges = getTopLevelNodeRanges(editor);
  const blockCount = children.length;
  const sameBlockCount = Boolean(cache && !metaChanged && cache.blockCount === blockCount && cache.blocks.size > 0);

  // Determine the earliest possible dirty block index from the ProseMirror tx range.
  let hintDirtyIndex = 0;
  if (sameBlockCount && typeof options.dirtyFromPos === 'number' && options.dirtyFromPos >= 0) {
    const pos = options.dirtyFromPos;
    hintDirtyIndex = blockCount;
    for (let i = 0; i < topRanges.length; i++) {
      if (topRanges[i].to >= pos) {
        hintDirtyIndex = i;
        break;
      }
    }
  }

  // If a dirty block currently contains internal sub-spacers or line spacers,
  // check its live total height first: when typing didn't change the block's
  // height, skip clearing decorations completely (zero reflow, zero cache wipe).
  if (cache && sameBlockCount && hintDirtyIndex < blockCount) {
    const candidate = cache.blocks.get(hintDirtyIndex);
    const hasInternalSpacers = Boolean(
      candidate && (candidate.appliedLineSpacerSum > 0 || candidate.appliedSubSpacerSum > 0)
    );
    if (hasInternalSpacers && candidate) {
      const liveRectH = children[hintDirtyIndex]?.getBoundingClientRect().height ?? 0;
      const expectedTotalH = candidate.height + candidate.appliedLineSpacerSum + candidate.appliedSubSpacerSum;
      if (Math.abs(liveRectH - expectedTotalH) <= 1.5) {
        return {
          ...(cache.lastResult ?? {
            pageCount: Math.max(1, candidate.endHighestPage + 1),
            lineSpacers: [],
            repeatedHeaders: [],
            signature: cache.lastSignature,
          }),
          measuredBlockCount: 1,
          reusedBlockCount: Math.max(0, blockCount - 1),
          dirtyFromIndex: hintDirtyIndex,
          stoppedEarlyAt: hintDirtyIndex,
          oscillationGuarded: false,
          durationMs: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt,
        };
      }
      // Height genuinely changed inside a block with internal spacers: clear
      // decorations once to read clean unspaced sub-element heights.
      clearDomPagination(pm, editor);
      cache.blocks.clear();
      cache.states.clear();
      hintDirtyIndex = 0;
    }
  }

  // =========================================================================
  // PHASE 1: STRICTLY READ-ONLY MEASUREMENTS (zero DOM writes, zero dispatches)
  // =========================================================================
  const paperTop = paper.getBoundingClientRect().top;
  const measures: BlockRawMeasure[] = new Array(blockCount);
  const peekHeights = new Map<number, number>();
  let measuredBlockCount = 0;
  let reusedBlockCount = 0;
  let dirtyIndex = sameBlockCount ? hintDirtyIndex : 0;

  // Step 1a: If we have a valid prefix hint, reuse prefix entries with ZERO layout reads.
  const canReusePrefixDirectly =
    sameBlockCount && typeof options.dirtyFromPos === 'number' && options.dirtyFromPos >= 0 && hintDirtyIndex > 0;

  for (let i = 0; i < blockCount; i++) {
    const cached = cache?.blocks.get(i);
    if (canReusePrefixDirectly && i < hintDirtyIndex && cached) {
      measures[i] = {
        tagName: cached.tagName,
        isPageBreak: false,
        isHeading: HEADING_TAGS.has(cached.tagName),
        isList: LIST_TAGS.has(cached.tagName),
        isTable: cached.tagName === 'TABLE' || cached.tagName === 'DIV',
        isFootnoteSection: false,
        natTop: cached.natTop,
        natBottom: cached.natBottom,
        height: cached.height,
        marginTop: cached.marginTop,
        marginBottom: cached.marginBottom,
        sig: cached.sig,
      };
      reusedBlockCount += 1;
      continue;
    }

    const el = children[i];
    const rect = el.getBoundingClientRect();
    measuredBlockCount += 1;

    const tagName = el.tagName;
    const isPageBreak = el.getAttribute('data-type') === 'page-break';
    const isHeading = HEADING_TAGS.has(tagName);
    const isList = LIST_TAGS.has(tagName);
    const table = getDirectTable(el);
    const isTable = Boolean(table);
    const isFootnoteSection = el.hasAttribute('data-footnote-section');

    // Recover natural unspaced height & margins without stripping decorations.
    const hasNodeSpacer = el.hasAttribute('data-page-spacer');
    const marginTop =
      hasNodeSpacer && cached && cached.tagName === tagName
        ? cached.marginTop
        : getNumericMargin(el, 'marginTop');
    const marginBottom =
      cached && cached.tagName === tagName && hasNodeSpacer
        ? cached.marginBottom
        : getNumericMargin(el, 'marginBottom');

    const internalSpacerSum =
      cached && cached.tagName === tagName && cached.sig === computeBlockSignature(el, rect.height - cached.appliedLineSpacerSum - cached.appliedSubSpacerSum)
        ? cached.appliedLineSpacerSum + cached.appliedSubSpacerSum
        : 0;
    const height = Math.max(0, rect.height - internalSpacerSum);
    const sig = computeBlockSignature(el, height);

    // Compute natural unspaced top purely from previous block's natural bottom
    // when available (immune to subpixel rounding drift and applied shifts).
    let natTop: number;
    if (i === 0) {
      natTop = marginTopPx + marginTop;
    } else if (measures[i - 1]) {
      natTop = measures[i - 1].natBottom + measures[i - 1].marginBottom + marginTop;
    } else {
      natTop = rect.top - paperTop - (cached?.startShiftY ?? 0);
    }
    const natBottom = natTop + height;

    // Detect the earliest block whose signature changed when scanning without a pos hint.
    if (sameBlockCount && i === dirtyIndex && cached && cached.sig === sig && !canReusePrefixDirectly) {
      dirtyIndex = i + 1;
    }

    measures[i] = {
      tagName,
      isPageBreak,
      isHeading,
      isList,
      isTable,
      isFootnoteSection,
      natTop,
      natBottom,
      height,
      marginTop,
      marginBottom,
      sig,
    };

    // Fast path: if we had a dirtyFromPos hint, this block's height didn't change,
    // and its cached sig matches, nothing below moved — we can reuse the rest!
    if (
      canReusePrefixDirectly &&
      i === hintDirtyIndex &&
      cached &&
      cached.sig === sig &&
      cached.height === height
    ) {
      for (let j = i + 1; j < blockCount; j++) {
        const tailCached = cache?.blocks.get(j);
        if (tailCached) {
          measures[j] = {
            tagName: tailCached.tagName,
            isPageBreak: false,
            isHeading: HEADING_TAGS.has(tailCached.tagName),
            isList: LIST_TAGS.has(tailCached.tagName),
            isTable: tailCached.tagName === 'TABLE' || tailCached.tagName === 'DIV',
            isFootnoteSection: false,
            natTop: tailCached.natTop,
            natBottom: tailCached.natBottom,
            height: tailCached.height,
            marginTop: tailCached.marginTop,
            marginBottom: tailCached.marginBottom,
            sig: tailCached.sig,
          };
          reusedBlockCount += 1;
        }
      }
      if (cache?.lastResult) {
        return {
          ...cache.lastResult,
          measuredBlockCount,
          reusedBlockCount,
          dirtyFromIndex: hintDirtyIndex,
          stoppedEarlyAt: hintDirtyIndex,
          durationMs: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt,
        };
      }
      break;
    }

    // Lazily measure subtree geometry ONLY for dirty/unmatched blocks in Phase 1.
    const needsSubMeasure = !cached || cached.sig !== sig || i >= dirtyIndex || metaChanged || !sameBlockCount;
    if (needsSubMeasure && !isPageBreak) {
      if (isHeading && i + 1 < blockCount) {
        const nextEl = children[i + 1];
        if (nextEl && !HEADING_TAGS.has(nextEl.tagName) && nextEl.getAttribute('data-type') !== 'page-break') {
          peekHeights.set(i + 1, getFirstLinesPeekHeightFromElement(nextEl, nextEl.getBoundingClientRect().height));
        }
      }
      if (!isHeading && !isList && !isTable) {
        peekHeights.set(i, getFirstLinesPeekHeightFromElement(el, height));
        const lineRects = collectLineClientRects(el, rect.top);
        if (lineRects.length > 0) {
          const maxLineBottom = Math.max(...lineRects.map((r) => r.bottom));
          measures[i].effectiveBottomOffset = Math.max(height, maxLineBottom);
        }
        if (height > usableHeight) {
          measures[i].lineAnchors = measureLineAnchors(el, rect.top, editor);
        }
      } else if (isList) {
        const items = getDirectListItems(el);
        const listItems: SubItemMeasure[] = items.map((li) => {
          const liRect = li.getBoundingClientRect();
          return {
            height: liRect.height,
            marginTop: getNumericMargin(li, 'marginTop'),
            marginBottom: getNumericMargin(li, 'marginBottom'),
            relTop: liRect.top - rect.top,
            range: getNodeRangeForDom(editor, li),
          };
        });
        measures[i].listItems = listItems;
        measures[i].listPadTop = items[0] ? items[0].getBoundingClientRect().top - rect.top : 0;
      } else if (table) {
        const rows = getTableRows(table);
        const rowMeasures: TableRowMeasure[] = rows.map((tr) => {
          const trRect = tr.getBoundingClientRect();
          const hasHeaderCells = isHeaderRow(tr);
          const cells = (Array.from(tr.children) as HTMLElement[]).map((cell) => ({
            basePadTop: getNumericPaddingTop(cell),
            range: getNodeRangeForDom(editor, cell),
            text: (cell.textContent ?? '').trim(),
            textAlign: window.getComputedStyle(cell).textAlign || 'left',
          }));
          return {
            height: trRect.height,
            relTop: trRect.top - rect.top,
            hasHeaderCells,
            rowRange: getNodeRangeForDom(editor, tr),
            cells,
          };
        });
        measures[i].tableRows = rowMeasures;
        measures[i].tableOffsetTop = rows[0] ? rows[0].getBoundingClientRect().top - rect.top : 0;
        const hasRepeatingHeader = rowMeasures.length > 1 && rowMeasures[0].hasHeaderCells;
        measures[i].tableHasRepeatingHeader = hasRepeatingHeader;
        if (hasRepeatingHeader) {
          measures[i].tableHeaderHeight = Math.ceil(rowMeasures[0].height);
          measures[i].tableHeaderCells = rowMeasures[0].cells.map((c) => ({
            text: c.text,
            textAlign: c.textAlign,
          }));
        }
      }
    }
  }

  // =========================================================================
  // PHASE 2: PURE JS PLACEMENT SOLVER (zero layout reads, single write)
  // =========================================================================
  const nodeDecos: NodeDecorationEntry[] = [];
  const lineSpacers: LineSpacerEntry[] = [];
  const repeatedHeaders: RepeatedHeaderCellEntry[] = [];

  let shiftY = 0;
  let highestPage = 0;
  let forceNextPageFromBreak = false;
  let pendingBreakTargetPage = 0;
  let maxContentBottomY = marginTopPx;
  let stabilized = dirtyIndex >= blockCount;
  let stoppedEarlyAt: number | null = stabilized ? dirtyIndex : null;
  const docSize = editor.state.doc.content.size;

  const pushNodeStyle = (range: { from: number; to: number } | null, attrs: Record<string, string>) => {
    if (!range) return;
    nodeDecos.push({ from: range.from, to: range.to, attrs });
  };

  for (let i = 0; i < blockCount; i++) {
    const m = measures[i];
    const range = topRanges[i] ?? null;
    const stateAtStart = {
      shiftY,
      forceNextPage: forceNextPageFromBreak,
      pendingTargetPage: pendingBreakTargetPage,
    };
    const blockDecoStart = nodeDecos.length;
    const blockSpacerStart = lineSpacers.length;
    const blockHeaderStart = repeatedHeaders.length;
    let appliedMarginTopDelta = 0;
    let appliedSubSpacerSum = 0;
    let appliedLineSpacerSum = 0;
    let placedPage = 0;

    const recordEntry = () => {
      if (!cache || !range) return;
      cache.blocks.set(i, {
        sig: m.sig,
        from: range.from,
        to: range.to,
        tagName: m.tagName,
        natTop: m.natTop,
        natBottom: m.natBottom,
        height: m.height,
        marginTop: m.marginTop,
        marginBottom: m.marginBottom,
        pageIndex: placedPage,
        startShiftY: stateAtStart.shiftY,
        appliedMarginTopDelta,
        appliedSubSpacerSum,
        appliedLineSpacerSum,
        decos: nodeDecos.slice(blockDecoStart),
        spacers: lineSpacers.slice(blockSpacerStart),
        repeatedHeaders: repeatedHeaders.slice(blockHeaderStart),
        endShiftY: shiftY,
        endHighestPage: highestPage,
        endMaxBottomY: maxContentBottomY,
        endForceNextPage: forceNextPageFromBreak,
        endPendingTargetPage: pendingBreakTargetPage,
      });
      cache.states.set(i, stateAtStart);
    };

    // Early-stop stabilization: once incoming placement state matches the prior
    // pass after dirtyIndex, every remaining block replays verbatim.
    if (!stabilized && cache && sameBlockCount && i > dirtyIndex) {
      const prevState = cache.states.get(i);
      if (
        prevState &&
        Math.abs(prevState.shiftY - shiftY) <= 0.5 &&
        prevState.forceNextPage === forceNextPageFromBreak &&
        prevState.pendingTargetPage === pendingBreakTargetPage
      ) {
        stabilized = true;
        stoppedEarlyAt = i;
      }
    }

    const cachedEntry = cache?.blocks.get(i);
    if (cache && sameBlockCount && cachedEntry && cachedEntry.sig === m.sig && (i < dirtyIndex || stabilized)) {
      const posDelta = (range?.from ?? cachedEntry.from) - cachedEntry.from;
      for (const deco of cachedEntry.decos) {
        nodeDecos.push({ from: deco.from + posDelta, to: deco.to + posDelta, attrs: deco.attrs });
      }
      for (const spacer of cachedEntry.spacers) {
        lineSpacers.push({ pos: spacer.pos + posDelta, heightPx: spacer.heightPx });
      }
      for (const hdr of cachedEntry.repeatedHeaders) {
        repeatedHeaders.push({
          ...hdr,
          pos: hdr.pos + posDelta,
        });
      }
      shiftY = cachedEntry.endShiftY;
      highestPage = Math.max(highestPage, cachedEntry.endHighestPage);
      maxContentBottomY = Math.max(maxContentBottomY, cachedEntry.endMaxBottomY);
      forceNextPageFromBreak = cachedEntry.endForceNextPage;
      pendingBreakTargetPage = cachedEntry.endPendingTargetPage;
      continue;
    }

    const natTop = m.natTop;
    const natBottom = m.natBottom;
    const height = m.height;
    const prevElBottom = i > 0 ? measures[i - 1].natBottom + shiftY : marginTopPx;
    const prevCssMarginBottom = i > 0 ? measures[i - 1].marginBottom : 0;

    if (m.isPageBreak) {
      pushNodeStyle(range, { style: 'margin-top: 0px;', 'data-page-spacer': '1' });
      const adjustedBreakTop = prevElBottom + prevCssMarginBottom;
      const delta = adjustedBreakTop - natTop;
      shiftY += delta;
      appliedMarginTopDelta += delta;
      const brPage = getPageIndexForY(adjustedBreakTop, opts);
      pendingBreakTargetPage = brPage + 1;
      forceNextPageFromBreak = true;
      placedPage = brPage;
      highestPage = Math.max(highestPage, pendingBreakTargetPage);
      recordEntry();
      continue;
    }

    let curTop = natTop + shiftY;
    let curBottom = natBottom + shiftY;

    const moveBlockTo = (targetY: number) => {
      const override = Math.max(0, Math.ceil(targetY - prevElBottom - prevCssMarginBottom));
      pushNodeStyle(range, { style: `margin-top: ${override}px;`, 'data-page-spacer': '1' });
      const delta = prevElBottom + prevCssMarginBottom + override - curTop;
      shiftY += delta;
      appliedMarginTopDelta += delta;
      curTop += delta;
      curBottom += delta;
    };

    if (i === 0 && m.marginTop > 0) {
      const targetTop = marginTopPx;
      const delta = targetTop - curTop;
      pushNodeStyle(range, { style: 'margin-top: 0px;', 'data-page-spacer': '1' });
      shiftY += delta;
      appliedMarginTopDelta += delta;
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

    if (curTop >= bounds.contentBottom - BREAK_TOLERANCE_PX) {
      const nextBounds = getPageBounds(currentPage + 1, opts);
      moveBlockTo(nextBounds.contentTop);
      currentPage += 1;
      bounds = nextBounds;
      isAtTopOfPage = true;
    }

    // Footnote section oscillation guard: if a footnote section already pushed
    // to a new page in the previous cycle, pin it cleanly instead of flip-flopping.
    if (m.isFootnoteSection && cache && cache.lastFootnoteReservePage >= currentPage) {
      const pinnedBounds = getPageBounds(cache.lastFootnoteReservePage, opts);
      if (curTop < pinnedBounds.contentTop) {
        moveBlockTo(pinnedBounds.contentTop);
        currentPage = cache.lastFootnoteReservePage;
        bounds = pinnedBounds;
        isAtTopOfPage = true;
      }
    }

    placedPage = currentPage;

    if (m.isHeading && !isAtTopOfPage) {
      const peek = computeKeepWithNextPeek(measures, i, usableHeight, peekHeights);
      const neededBottom = curBottom + (peek > 0 ? m.marginBottom + peek : 0);
      if (neededBottom > bounds.contentBottom - BREAK_TOLERANCE_PX && height + m.marginBottom + peek <= usableHeight) {
        const nextBounds = getPageBounds(currentPage + 1, opts);
        moveBlockTo(nextBounds.contentTop);
        currentPage += 1;
        bounds = nextBounds;
        placedPage = currentPage;
      }
    } else if (m.isList && m.listItems) {
      const items = m.listItems;
      const listPadTop = m.listPadTop ?? 0;
      const firstItemHeight = items[0]?.height ?? height;

      if (
        !isAtTopOfPage &&
        curTop + listPadTop + firstItemHeight > bounds.contentBottom - BREAK_TOLERANCE_PX &&
        listPadTop + firstItemHeight <= usableHeight
      ) {
        const nextBounds = getPageBounds(currentPage + 1, opts);
        moveBlockTo(nextBounds.contentTop);
        currentPage += 1;
        bounds = nextBounds;
        placedPage = currentPage;
      }

      let prevItemBot = curTop;
      let prevItemMB = 0;

      for (let liIdx = 0; liIdx < items.length; liIdx++) {
        const li = items[liIdx];
        const liTop = curTop + li.relTop + appliedSubSpacerSum;
        const liBottom = liTop + li.height;
        const liPage = getPageIndexForY(liTop, opts);
        const liBounds = getPageBounds(liPage, opts);

        if (liIdx > 0 && liBottom > liBounds.contentBottom - BREAK_TOLERANCE_PX && li.height <= usableHeight) {
          const nextPage = liTop >= liBounds.sheetBottom ? liPage : liPage + 1;
          const nextBounds = getPageBounds(nextPage, opts);
          const override = Math.max(0, Math.ceil(nextBounds.contentTop - prevItemBot));
          const naturalGap = Math.max(liTop - prevItemBot, prevItemMB);
          const addedDelta = override - naturalGap;
          pushNodeStyle(li.range, { style: `margin-top: ${override}px;`, 'data-page-item-spacer': '1' });
          shiftY += addedDelta;
          appliedSubSpacerSum += addedDelta;
          prevItemBot = nextBounds.contentTop + li.height;
          curBottom = Math.max(curBottom, prevItemBot);
        } else {
          prevItemBot = liBottom;
          curBottom = Math.max(curBottom, liBottom);
        }
        prevItemMB = li.marginBottom;
      }
    } else if (m.isTable && m.tableRows) {
      const rows = m.tableRows;
      const tableOffsetTop = m.tableOffsetTop ?? 0;
      const keepCount = rows.length > 1 && rows[0].hasHeaderCells ? 2 : 1;
      const firstKeepHeight = rows.slice(0, keepCount).reduce((sum, r) => sum + r.height, 0);

      if (
        !isAtTopOfPage &&
        curTop + tableOffsetTop + firstKeepHeight > bounds.contentBottom - BREAK_TOLERANCE_PX &&
        tableOffsetTop + firstKeepHeight <= usableHeight
      ) {
        const nextBounds = getPageBounds(currentPage + 1, opts);
        moveBlockTo(nextBounds.contentTop);
        currentPage += 1;
        bounds = nextBounds;
        placedPage = currentPage;
      }

      const headerH = m.tableHasRepeatingHeader ? (m.tableHeaderHeight ?? 0) : 0;
      const headerCells = m.tableHeaderCells ?? [];

      for (let r = 0; r < rows.length; r++) {
        const tr = rows[r];
        const trTop = curTop + tr.relTop + appliedSubSpacerSum;
        const trBottom = trTop + tr.height;
        const trPage = getPageIndexForY(trTop, opts);
        const trBounds = getPageBounds(trPage, opts);

        if (
          r > 0 &&
          (trBottom > trBounds.contentBottom - BREAK_TOLERANCE_PX || trTop >= trBounds.contentBottom - BREAK_TOLERANCE_PX) &&
          tr.height + headerH <= usableHeight
        ) {
          const nextPage = trTop >= trBounds.sheetBottom ? trPage : trPage + 1;
          const nextBounds = getPageBounds(nextPage, opts);
          const rawSpacer = Math.max(0, Math.ceil(nextBounds.contentTop - trTop));
          const totalPadExtra = rawSpacer + headerH;

          if (rawSpacer > 0) {
            pushNodeStyle(rows[r - 1].rowRange, { 'data-page-row-end': '1' });
            pushNodeStyle(tr.rowRange, { 'data-page-row-break': '1' });

            for (let c = 0; c < tr.cells.length; c++) {
              const cell = tr.cells[c];
              pushNodeStyle(cell.range, {
                style: `--wd-row-break-spacer: ${rawSpacer}px; --wd-row-header-height: ${headerH}px; padding-top: ${cell.basePadTop + totalPadExtra}px;`,
                'data-page-cell-pad': '1',
              });

              if (headerH > 0 && headerCells[c] && cell.range) {
                repeatedHeaders.push({
                  pos: cell.range.from + 1,
                  text: headerCells[c].text,
                  heightPx: headerH,
                  spacerPx: rawSpacer,
                  textAlign: headerCells[c].textAlign,
                });
              }
            }

            shiftY += totalPadExtra;
            appliedSubSpacerSum += totalPadExtra;
            curBottom = Math.max(curBottom, trBottom + totalPadExtra);
            continue;
          }
        }
        curBottom = Math.max(curBottom, trBottom);
      }
    } else {
      const effectiveBottom = curTop + (m.effectiveBottomOffset ?? height);
      if (effectiveBottom > bounds.contentBottom - BREAK_TOLERANCE_PX) {
        if (!isAtTopOfPage && height <= usableHeight) {
          const nextBounds = getPageBounds(currentPage + 1, opts);
          const beforeTop = curTop;
          moveBlockTo(nextBounds.contentTop);
          placedPage = currentPage + 1;
          curBottom = Math.max(curBottom, effectiveBottom + (curTop - beforeTop));
        } else if (height > usableHeight && m.lineAnchors && m.lineAnchors.length >= 2) {
          const res = solveOversizedLineSpacers(m.lineAnchors, curTop, opts, docSize);
          lineSpacers.push(...res.entries);
          shiftY += res.addedShift;
          appliedLineSpacerSum += res.addedShift;
          curBottom = Math.max(effectiveBottom + res.addedShift, curBottom);
        }
      }
    }

    if (m.isFootnoteSection && cache) {
      cache.lastFootnoteReservePage = getPageIndexForY(Math.max(curTop, curBottom - 2), opts);
    }
    if (curBottom > maxContentBottomY) maxContentBottomY = curBottom;
    highestPage = Math.max(highestPage, getPageIndexForY(Math.max(curTop, curBottom - 2), opts));
    recordEntry();
  }

  const pageCount = Math.max(1, highestPage + 1);
  const decoSig = buildNodeDecoKey(nodeDecos, lineSpacers, repeatedHeaders);
  const signature = `${options.pageSize}:${options.pageHeightPx}:${options.pageWidthPx}:${pageCount}:${Math.round(maxContentBottomY)}:${decoSig}`;
  const durationMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt;

  const result: DomPaginationResult = {
    pageCount,
    lineSpacers,
    repeatedHeaders,
    signature,
    measuredBlockCount,
    reusedBlockCount,
    dirtyFromIndex: dirtyIndex,
    stoppedEarlyAt,
    oscillationGuarded: false,
    durationMs,
  };

  if (cache) {
    const cycle = detectPaginationCycle(cache.signatureHistory, signature);
    cache.signatureHistory = cycle.nextHistory;
    if (cycle.oscillating && cache.lastResult) {
      return {
        ...cache.lastResult,
        measuredBlockCount,
        reusedBlockCount,
        dirtyFromIndex: dirtyIndex,
        stoppedEarlyAt,
        oscillationGuarded: true,
        durationMs,
      };
    }
    cache.blockCount = blockCount;
    cache.prevSignature = cache.lastSignature;
    cache.lastSignature = signature;
    cache.lastResult = result;
  }

  dispatchDecorations(editor, {
    nodes: nodeDecos,
    lineSpacers,
    repeatedHeaders,
    signature,
  });

  return result;
}
