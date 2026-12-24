import type { EditorState } from '@tiptap/pm/state';

export type TriState = boolean | 'mixed';

export interface MarkLike {
  type: string;
  attrs?: Record<string, unknown> | null;
}

export interface SelectionStyleSummary {
  bold: TriState;
  italic: TriState;
  underline: TriState;
  strike: TriState;
  code: TriState;
  highlight: TriState;
  /** Distinct font families across the selection; null when mixed or unset. */
  fontFamily: string | null;
  fontFamilies: string[];
  /** Distinct font sizes across the selection; null when mixed or unset. */
  fontSize: string | null;
  fontSizes: string[];
  /** Distinct text colors across the selection. */
  colors: string[];
}

function triState(sets: MarkLike[][], markType: string): TriState {
  if (sets.length === 0) return false;
  let seenTrue = false;
  let seenFalse = false;
  for (const set of sets) {
    if (set.some((m) => m.type === markType)) seenTrue = true;
    else seenFalse = true;
  }
  if (seenTrue && seenFalse) return 'mixed';
  return seenTrue;
}

function distinctAttrValues(sets: MarkLike[][], markType: string, attr: string): string[] {
  const values = new Set<string>();
  for (const set of sets) {
    for (const mark of set) {
      if (mark.type !== markType) continue;
      const v = mark.attrs?.[attr];
      if (typeof v === 'string' && v.trim()) values.add(v.trim());
    }
  }
  return Array.from(values).sort();
}

function uniformAttrValue(sets: MarkLike[][], markType: string, attr: string): { value: string | null; values: string[] } {
  const values = new Set<string>();
  let seenUnset = false;
  for (const set of sets) {
    const mark = set.find((m) => m.type === markType);
    const v = mark?.attrs?.[attr];
    if (typeof v === 'string' && v.trim()) {
      values.add(v.trim());
    } else {
      seenUnset = true;
    }
  }
  const list = Array.from(values).sort();
  return {
    value: list.length === 1 && !seenUnset ? list[0] : null,
    values: list,
  };
}

export function summarizeMarkSets(sets: MarkLike[][]): SelectionStyleSummary {
  const fam = uniformAttrValue(sets, 'textStyle', 'fontFamily');
  const size = uniformAttrValue(sets, 'textStyle', 'fontSize');
  return {
    bold: triState(sets, 'bold'),
    italic: triState(sets, 'italic'),
    underline: triState(sets, 'underline'),
    strike: triState(sets, 'strike'),
    code: triState(sets, 'code'),
    highlight: triState(sets, 'highlight'),
    fontFamily: fam.value,
    fontFamilies: fam.values,
    fontSize: size.value,
    fontSizes: size.values,
    colors: distinctAttrValues(sets, 'textStyle', 'color'),
  };
}

/** Summarize marks over the current selection (or caret stored marks). */
export function getSelectionStyleSummary(state: EditorState): SelectionStyleSummary {
  const { from, to } = state.selection;
  const sets: MarkLike[][] = [];
  if (to > from) {
    state.doc.nodesBetween(from, to, (node) => {
      if (node.isText && node.text) {
        sets.push(node.marks.map((m) => ({ type: m.type.name, attrs: m.attrs as Record<string, unknown> })));
      }
    });
  } else {
    const marks = state.storedMarks ?? state.selection.$from.marks();
    sets.push(marks.map((m) => ({ type: m.type.name, attrs: m.attrs as Record<string, unknown> })));
  }
  return summarizeMarkSets(sets);
}
