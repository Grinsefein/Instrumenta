import { Extension, Mark } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Fragment, Slice, type Mark as PmMark, type Node as PmNode } from '@tiptap/pm/model';
import { AddMarkStep, RemoveMarkStep, ReplaceStep } from '@tiptap/pm/transform';
import type { EditorView } from '@tiptap/pm/view';
import { ySyncPluginKey, yUndoPluginKey } from '@tiptap/y-tiptap';

export type SuggestionType = 'insert' | 'delete' | 'format';
export type DocEditMode = 'editing' | 'suggesting' | 'viewing';

export interface SuggestionAuthor {
  id: string;
  name: string;
}

export interface SuggestionAttrs {
  id: string;
  type: SuggestionType;
  authorId: string;
  authorName: string;
  createdAt: number;
  formatMark: string | null;
  formatRemoved: boolean;
}

export interface CollectedSuggestion extends SuggestionAttrs {
  ranges: { from: number; to: number }[];
  text: string;
}

const SUGGESTION_BYPASS = 'workdeskSuggestionInternal';
export const suggestionPluginKey = new PluginKey('workdeskSuggestions');

function makeSuggestionId(): string {
  return `sg_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function suggestionMarkType(state: EditorState) {
  return state.schema.marks.suggestion;
}

function createSuggestionMark(state: EditorState, attrs: Partial<SuggestionAttrs> & { type: SuggestionType }, author: SuggestionAuthor): PmMark {
  const type = suggestionMarkType(state);
  return type.create({
    id: attrs.id ?? makeSuggestionId(),
    type: attrs.type,
    authorId: attrs.authorId ?? author.id,
    authorName: attrs.authorName ?? author.name,
    createdAt: attrs.createdAt ?? Date.now(),
    formatMark: attrs.formatMark ?? null,
    formatRemoved: attrs.formatRemoved ?? false,
  });
}

function getSuggestionMark(node: PmNode | null | undefined): PmMark | null {
  if (!node || !node.isText) return null;
  return node.marks.find((m) => m.type.name === 'suggestion') ?? null;
}

interface TextSegment {
  from: number;
  to: number;
  suggestion: PmMark | null;
}

/** Split [from,to) into maximal same-suggestion text segments. */
export function collectTextSegments(doc: PmNode, from: number, to: number): TextSegment[] {
  const segments: TextSegment[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText || !node.text) return;
    const segFrom = Math.max(from, pos);
    const segTo = Math.min(to, pos + node.text.length);
    if (segTo <= segFrom) return;
    const suggestion = getSuggestionMark(node);
    const last = segments[segments.length - 1];
    const sameId =
      last &&
      last.to === segFrom &&
      ((last.suggestion == null && suggestion == null) ||
        (last.suggestion && suggestion && last.suggestion.attrs.id === suggestion.attrs.id));
    if (sameId) {
      last.to = segTo;
    } else {
      segments.push({ from: segFrom, to: segTo, suggestion });
    }
  });
  return segments;
}

function sliceHasText(fragment: Fragment): boolean {
  let found = false;
  fragment.forEach((node) => {
    if (node.isText && node.text && node.text.length > 0) found = true;
    if (node.content && sliceHasText(node.content)) found = true;
  });
  return found;
}

function addSuggestionToFragment(fragment: Fragment, mark: PmMark): Fragment {
  const out: PmNode[] = [];
  fragment.forEach((node) => {
    if (node.isText) {
      out.push(node.mark(mark.addToSet(node.marks.filter((m) => m.type.name !== 'suggestion'))));
    } else if (node.content && node.content.size > 0) {
      out.push(node.copy(addSuggestionToFragment(node.content, mark)));
    } else {
      out.push(node);
    }
  });
  return Fragment.fromArray(out);
}

function isBypassed(tr: Transaction): boolean {
  return Boolean(
    tr.getMeta(SUGGESTION_BYPASS) ||
      tr.getMeta(ySyncPluginKey) ||
      (yUndoPluginKey ? tr.getMeta(yUndoPluginKey) : false),
  );
}

interface SegmentAction {
  deleteRanges: { from: number; to: number }[];
  markDeleteRanges: { from: number; to: number }[];
}

/** Classify segments of [from,to): my own insert suggestions delete directly,
 * everything else is marked for deletion instead of being removed. */
function planSuggestionDelete(doc: PmNode, from: number, to: number, author: SuggestionAuthor): SegmentAction {
  const deleteRanges: { from: number; to: number }[] = [];
  const markDeleteRanges: { from: number; to: number }[] = [];
  for (const seg of collectTextSegments(doc, from, to)) {
    const sg = seg.suggestion;
    if (sg && sg.attrs.type === 'insert' && sg.attrs.authorId === author.id) {
      deleteRanges.push({ from: seg.from, to: seg.to });
    } else if (sg && sg.attrs.type === 'delete') {
      // already marked for deletion — leave as is
    } else {
      markDeleteRanges.push({ from: seg.from, to: seg.to });
    }
  }
  return { deleteRanges, markDeleteRanges };
}

function findAdjacentDeleteMark(doc: PmNode, rangeFrom: number, rangeTo: number, author: SuggestionAuthor): PmMark | null {
  try {
    const after = getSuggestionMark(doc.resolve(rangeTo).nodeAfter);
    if (after && after.attrs.type === 'delete' && after.attrs.authorId === author.id) return after;
  } catch { /* ignore out-of-range */ }
  try {
    const before = getSuggestionMark(doc.resolve(rangeFrom).nodeBefore);
    if (before && before.attrs.type === 'delete' && before.attrs.authorId === author.id) return before;
  } catch { /* ignore out-of-range */ }
  return null;
}

function applyDeletePlan(tr: Transaction, state: EditorState, plan: SegmentAction, author: SuggestionAuthor): Transaction {
  const desc = [...plan.deleteRanges].sort((a, b) => b.from - a.from);
  for (const range of desc) {
    tr.delete(range.from, range.to);
  }
  if (plan.markDeleteRanges.length > 0) {
    // Coalesce contiguous delete marks by the same author into one suggestion id
    // (including extending an adjacent existing delete suggestion).
    let sharedMark: PmMark | null = null;
    for (const range of plan.markDeleteRanges) {
      let shift = 0;
      for (const del of plan.deleteRanges) {
        if (del.to <= range.from) shift += del.to - del.from;
      }
      const adj: PmMark | null = sharedMark ?? findAdjacentDeleteMark(state.doc, range.from, range.to, author);
      const mark: PmMark = adj ?? createSuggestionMark(state, { type: 'delete' }, author);
      if (!sharedMark) sharedMark = mark;
      tr.addMark(range.from - shift, range.to - shift, mark);
    }
  }
  return tr;
}

interface DeletePlanOutcome {
  /** True when the caller should let ProseMirror perform the normal delete
   * (range consists strictly of my own uncommitted insert suggestions). */
  allowNativeDelete: boolean;
  /** True when the range contains only already-delete-marked chars (no-op). */
  alreadyDeletedOnly: boolean;
  plan: SegmentAction;
}

function inspectDeletePlan(doc: PmNode, from: number, to: number, author: SuggestionAuthor): DeletePlanOutcome {
  const plan = planSuggestionDelete(doc, from, to, author);
  const segs = collectTextSegments(doc, from, to);
  const hasDeleteMarked = segs.some((seg) => seg.suggestion?.attrs.type === 'delete');
  const allowNativeDelete = plan.markDeleteRanges.length === 0 && !hasDeleteMarked && plan.deleteRanges.length > 0;
  const alreadyDeletedOnly = plan.markDeleteRanges.length === 0 && plan.deleteRanges.length === 0 && hasDeleteMarked;
  return { allowNativeDelete, alreadyDeletedOnly, plan };
}

/** Apply a suggestion-delete over [from,to). Returns false ONLY if the range is
 * entirely my own insertions (caller should let the default deletion run). */
function dispatchSuggestionDelete(
  view: EditorView,
  from: number,
  to: number,
  author: SuggestionAuthor,
  direction?: 'backward' | 'forward',
): boolean {
  const state = view.state;
  const { allowNativeDelete, alreadyDeletedOnly, plan } = inspectDeletePlan(state.doc, from, to, author);
  if (allowNativeDelete) return false;
  if (alreadyDeletedOnly) {
    // Move the caret past the already-deleted character instead of removing it.
    if (state.selection.empty && direction) {
      const targetPos = direction === 'backward' ? from : to;
      const tr = state.tr
        .setSelection(TextSelection.near(state.doc.resolve(targetPos), direction === 'backward' ? -1 : 1))
        .setMeta(SUGGESTION_BYPASS, true);
      view.dispatch(tr);
    }
    return true;
  }
  const tr = applyDeletePlan(state.tr, state, plan, author).setMeta(SUGGESTION_BYPASS, true);
  // Step the caret across the newly delete-marked character so holding
  // Backspace/Delete walks smoothly over the whole word instead of stalling.
  if (state.selection.empty && direction) {
    const rawTarget = direction === 'backward' ? from : to;
    const mapped = tr.mapping.map(rawTarget, direction === 'backward' ? -1 : 1);
    tr.setSelection(TextSelection.near(tr.doc.resolve(mapped), direction === 'backward' ? -1 : 1));
  }
  view.dispatch(tr);
  return true;
}

function charRangeBefore(state: EditorState, pos: number): { from: number; to: number } | null {
  const $pos = state.doc.resolve(pos);
  if ($pos.parentOffset > 0) return { from: pos - 1, to: pos };
  return null;
}

function charRangeAfter(state: EditorState, pos: number): { from: number; to: number } | null {
  const $pos = state.doc.resolve(pos);
  if ($pos.parentOffset < $pos.parent.content.size) return { from: pos, to: pos + 1 };
  return null;
}

export const SuggestionMark = Mark.create({
  name: 'suggestion',
  inclusive: false,
  excludes: 'suggestion',
  addAttributes() {
    return {
      id: { default: '' },
      type: { default: 'insert' },
      authorId: { default: '' },
      authorName: { default: '' },
      createdAt: { default: 0 },
      formatMark: { default: null },
      formatRemoved: { default: false },
    };
  },
  parseHTML() {
    return [
      {
        tag: 'span[data-suggestion-id]',
        getAttrs: (node) => {
          const el = node as HTMLElement;
          return {
            id: el.getAttribute('data-suggestion-id') ?? '',
            type: el.getAttribute('data-suggestion-type') ?? 'insert',
            authorId: el.getAttribute('data-suggestion-author-id') ?? '',
            authorName: el.getAttribute('data-suggestion-author-name') ?? '',
            createdAt: Number(el.getAttribute('data-suggestion-created-at') ?? 0) || 0,
            formatMark: el.getAttribute('data-suggestion-format-mark'),
            formatRemoved: el.getAttribute('data-suggestion-format-removed') === '1',
          };
        },
      },
    ];
  },
  renderHTML({ mark }) {
    const attrs = mark.attrs as SuggestionAttrs;
    const htmlAttrs: Record<string, string> = {
      'data-suggestion-id': String(attrs.id),
      'data-suggestion-type': String(attrs.type),
      'data-suggestion-author-id': String(attrs.authorId),
      'data-suggestion-author-name': String(attrs.authorName),
      'data-suggestion-created-at': String(attrs.createdAt),
      class: `suggestion suggestion-${attrs.type}`,
      title: `Suggested ${attrs.type} by ${attrs.authorName}`,
    };
    if (attrs.formatMark) htmlAttrs['data-suggestion-format-mark'] = String(attrs.formatMark);
    if (attrs.formatRemoved) htmlAttrs['data-suggestion-format-removed'] = '1';
    return ['span', htmlAttrs, 0];
  },
});

interface SuggestionExtensionOptions {
  getMode: () => DocEditMode;
  getAuthor: () => SuggestionAuthor;
}

export const SuggestionExtension = Extension.create<SuggestionExtensionOptions>({
  name: 'workdeskSuggestions',

  addOptions() {
    return {
      getMode: () => 'editing' as DocEditMode,
      getAuthor: () => ({ id: 'anonymous', name: 'Anonymous' }),
    };
  },

  addProseMirrorPlugins() {
    const getMode = () => this.options.getMode();
    const getAuthor = () => this.options.getAuthor();
    const enabled = () => getMode() === 'suggesting';

    return [
      new Plugin({
        key: suggestionPluginKey,

        view(editorView) {
          activeSuggestionView = editorView;
          return {
            destroy() {
              if (activeSuggestionView === editorView) activeSuggestionView = null;
            },
          };
        },

        filterTransaction(tr, state) {
          if (!enabled() || isBypassed(tr)) return true;
          const author = getAuthor();

          // Convert format mark steps into `format` suggestions (all steps atomically).
          const formatSteps = tr.steps.filter(
            (s): s is AddMarkStep | RemoveMarkStep =>
              (s instanceof AddMarkStep || s instanceof RemoveMarkStep) && s.mark.type.name !== 'suggestion',
          );
          if (formatSteps.length > 0) {
            const isOnlyMarkSteps = tr.steps.every(
              (s) => s instanceof AddMarkStep || s instanceof RemoveMarkStep,
            );
            if (!isOnlyMarkSteps) return true;
            const replacement = state.tr.setMeta(SUGGESTION_BYPASS, true);
            for (const fs of formatSteps) {
              const sugg = createSuggestionMark(
                state,
                {
                  type: 'format',
                  formatMark: fs.mark.type.name,
                  formatRemoved: fs instanceof RemoveMarkStep,
                },
                author,
              );
              replacement.addMark(fs.from, fs.to, sugg);
            }
            dispatchReplacement(replacement);
            return false;
          }

          // Convert pure deletions of permanent text into delete suggestions,
          // and unmarked text insertions into insert suggestions.
          for (const step of tr.steps) {
            if (!(step instanceof ReplaceStep)) continue;
            const { from, to, slice } = step;
            const sliceHas = sliceHasText(slice.content);
            if (to > from && !sliceHas) {
              if (dispatchSuggestionDeleteForFilter(state, from, to, author)) return false;
            } else if (sliceHas) {
              const replacement = state.tr.setMeta(SUGGESTION_BYPASS, true);
              let insertPos = from;
              if (to > from) {
                const plan = planSuggestionDelete(state.doc, from, to, author);
                applyDeletePlan(replacement, state, plan, author);
                insertPos =
                  plan.markDeleteRanges.length > 0
                    ? replacement.mapping.map(to, 1)
                    : replacement.mapping.map(from, -1);
              }
              const mark = createSuggestionMark(state, { type: 'insert' }, author);
              const marked = addSuggestionToFragment(slice.content, mark);
              replacement.replace(insertPos, insertPos, new Slice(marked, slice.openStart, slice.openEnd));
              dispatchReplacement(replacement);
              return false;
            }
          }
          return true;
        },

        props: {
          handleTextInput(view, from, to, text) {
            if (!enabled()) return false;
            const author = getAuthor();
            const state = view.state;
            const tr = state.tr.setMeta(SUGGESTION_BYPASS, true);
            let insertPos = from;
            let hasMarkedDelete = false;
            if (to > from) {
              const plan = planSuggestionDelete(state.doc, from, to, author);
              hasMarkedDelete = plan.markDeleteRanges.length > 0;
              applyDeletePlan(tr, state, plan, author);
              insertPos = hasMarkedDelete ? tr.mapping.map(to, 1) : tr.mapping.map(from, -1);
            }
            // Coalesce with an adjacent insert suggestion by the same author.
            const $before = state.doc.resolve(from);
            const beforeMark = !hasMarkedDelete ? getSuggestionMark($before.nodeBefore) : null;
            const mark =
              beforeMark && beforeMark.attrs.type === 'insert' && beforeMark.attrs.authorId === author.id
                ? beforeMark
                : createSuggestionMark(state, { type: 'insert' }, author);
            tr.insertText(text, insertPos);
            tr.addMark(insertPos, insertPos + text.length, mark);
            tr.setSelection(TextSelection.create(tr.doc, insertPos + text.length));
            view.dispatch(tr);
            return true;
          },

          handlePaste(view, event) {
            if (!enabled()) return false;
            const clipboard = event.clipboardData;
            if (!clipboard) return false;
            const text = clipboard.getData('text/plain');
            if (!text) return false;
            const author = getAuthor();
            const state = view.state;
            const { from, to } = state.selection;
            const tr = state.tr.setMeta(SUGGESTION_BYPASS, true);
            let insertPos = from;
            if (to > from) {
              const plan = planSuggestionDelete(state.doc, from, to, author);
              applyDeletePlan(tr, state, plan, author);
              insertPos = plan.markDeleteRanges.length > 0 ? tr.mapping.map(to, 1) : tr.mapping.map(from, -1);
            }
            const mark = createSuggestionMark(state, { type: 'insert' }, author);
            tr.insertText(text, insertPos);
            tr.addMark(insertPos, insertPos + text.length, mark);
            tr.setSelection(TextSelection.create(tr.doc, insertPos + text.length));
            view.dispatch(tr);
            return true;
          },

          handleKeyDown(view, event) {
            if (!enabled()) return false;
            if (event.key !== 'Backspace' && event.key !== 'Delete') return false;
            if (event.metaKey || event.ctrlKey || event.altKey) return false;
            const author = getAuthor();
            const state = view.state;
            const { from, to } = state.selection;
            let range: { from: number; to: number } | null = null;
            let direction: 'backward' | 'forward' | undefined;
            if (to > from) {
              range = { from, to };
            } else if (event.key === 'Backspace') {
              range = charRangeBefore(state, from);
              direction = 'backward';
            } else {
              range = charRangeAfter(state, from);
              direction = 'forward';
            }
            if (!range) return false;
            return dispatchSuggestionDelete(view, range.from, range.to, author, direction);
          },
        },
      }),
    ];
  },
});

// filterTransaction cannot dispatch synchronously on the view (it has no
// view handle), so the extension stashes the active view on creation.
function dispatchReplacement(tr: Transaction): void {
  // filterTransaction must not dispatch synchronously; defer to a microtask
  // after the blocked transaction settles. The replacement was built against
  // tr.before, so it is only safe if the doc has not changed since.
  queueMicrotask(() => {
    pendingReplacements.push(tr);
    flushPendingReplacements();
  });
}

const pendingReplacements: Transaction[] = [];
let activeSuggestionView: EditorView | null = null;

function flushPendingReplacements(): void {
  if (!activeSuggestionView) return;
  const queue = pendingReplacements.splice(0, pendingReplacements.length);
  for (const tr of queue) {
    if (activeSuggestionView.state.doc !== tr.before) {
      // Transaction was built against a stale doc; rebuild by dispatching
      // through the current view is unsafe, so drop it. The next user
      // action re-attempts the conversion.
      continue;
    }
    activeSuggestionView.dispatch(tr);
  }
}

function dispatchSuggestionDeleteForFilter(state: EditorState, from: number, to: number, author: SuggestionAuthor): boolean {
  const { allowNativeDelete, alreadyDeletedOnly, plan } = inspectDeletePlan(state.doc, from, to, author);
  if (allowNativeDelete) return false;
  if (alreadyDeletedOnly) return true;
  const tr = applyDeletePlan(state.tr, state, plan, author).setMeta(SUGGESTION_BYPASS, true);
  dispatchReplacement(tr);
  return true;
}

/** Collect all suggestions grouped by id, in document order. */
export function collectSuggestions(doc: PmNode): CollectedSuggestion[] {
  const byId = new Map<string, CollectedSuggestion & { textParts: string[] }>();
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    const mark = getSuggestionMark(node);
    if (!mark) return;
    const attrs = mark.attrs as SuggestionAttrs;
    const key = String(attrs.id);
    let entry = byId.get(key);
    if (!entry) {
      entry = {
        id: attrs.id,
        type: attrs.type,
        authorId: attrs.authorId,
        authorName: attrs.authorName,
        createdAt: Number(attrs.createdAt) || 0,
        formatMark: attrs.formatMark ?? null,
        formatRemoved: Boolean(attrs.formatRemoved),
        ranges: [],
        text: '',
        textParts: [],
      };
      byId.set(key, entry);
    }
    entry.ranges.push({ from: pos, to: pos + node.text.length });
    entry.textParts.push(node.text);
  });
  return Array.from(byId.values()).map((e) => ({ ...e, text: e.textParts.join('') }));
}

function applySuggestionResolution(
  tr: Transaction,
  state: EditorState,
  suggestion: CollectedSuggestion,
  range: { from: number; to: number },
  action: 'accept' | 'reject',
): void {
  const suggType = suggestionMarkType(state);
  if (suggestion.type === 'insert') {
    if (action === 'accept') {
      tr.removeMark(range.from, range.to, suggType);
    } else {
      tr.delete(range.from, range.to);
    }
  } else if (suggestion.type === 'delete') {
    if (action === 'accept') {
      tr.delete(range.from, range.to);
    } else {
      tr.removeMark(range.from, range.to, suggType);
    }
  } else {
    // format
    if (action === 'accept' && suggestion.formatMark) {
      const formatType = state.schema.marks[suggestion.formatMark];
      if (formatType) {
        if (suggestion.formatRemoved) {
          tr.removeMark(range.from, range.to, formatType);
        } else {
          tr.addMark(range.from, range.to, formatType.create());
        }
      }
    }
    tr.removeMark(range.from, range.to, suggType);
  }
}

function resolveSuggestion(view: EditorView, suggestion: CollectedSuggestion, action: 'accept' | 'reject'): void {
  const state = view.state;
  const tr = state.tr.setMeta(SUGGESTION_BYPASS, true);
  const rangesDesc = [...suggestion.ranges].sort((a, b) => b.from - a.from);
  for (const range of rangesDesc) {
    applySuggestionResolution(tr, state, suggestion, range, action);
  }
  view.dispatch(tr);
}

export function acceptSuggestion(view: EditorView, id: string): void {
  const target = collectSuggestions(view.state.doc).find((s) => s.id === id);
  if (target) resolveSuggestion(view, target, 'accept');
}

export function rejectSuggestion(view: EditorView, id: string): void {
  const target = collectSuggestions(view.state.doc).find((s) => s.id === id);
  if (target) resolveSuggestion(view, target, 'reject');
}

export function resolveAllSuggestions(view: EditorView, action: 'accept' | 'reject'): void {
  // Batch every range across all suggestions into a single atomic transaction,
  // sorted strictly descending so deletions never invalidate earlier ranges and
  // Undo reverts Accept All / Reject All in one step.
  const state = view.state;
  const ops: Array<{ suggestion: CollectedSuggestion; range: { from: number; to: number } }> = [];
  for (const suggestion of collectSuggestions(state.doc)) {
    for (const range of suggestion.ranges) {
      ops.push({ suggestion, range });
    }
  }
  if (ops.length === 0) return;
  ops.sort((a, b) => b.range.from - a.range.from);
  const tr = state.tr.setMeta(SUGGESTION_BYPASS, true);
  for (const op of ops) {
    applySuggestionResolution(tr, state, op.suggestion, op.range, action);
  }
  view.dispatch(tr);
}

/** Suggestion mark at the caret (for the floating review card), if any. */
export function suggestionAtCaret(state: EditorState): CollectedSuggestion | null {
  const sel = state.selection as unknown as {
    $cursor?: { marks(): PmMark[]; nodeBefore: PmNode | null; nodeAfter: PmNode | null };
  };
  const $pos = sel.$cursor ?? state.selection.$anchor;
  const marks = [
    ...$pos.marks(),
    ...($pos.nodeBefore?.marks ?? []),
    ...($pos.nodeAfter?.marks ?? []),
  ];
  const mark = marks.find((m) => m.type.name === 'suggestion');
  if (!mark) return null;
  return collectSuggestions(state.doc).find((s) => s.id === mark.attrs.id) ?? null;
}
