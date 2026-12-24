export interface SubstitutionPair {
  from: string;
  to: string;
}

export interface SmartTextPreferences {
  smartQuotes: boolean;
  substitutions: SubstitutionPair[];
}

export const DEFAULT_SUBSTITUTIONS: SubstitutionPair[] = [
  { from: '---', to: '\u2014' },
  { from: '--', to: '\u2013' },
  { from: '...', to: '\u2026' },
  { from: '(c)', to: '\u00a9' },
  { from: '(r)', to: '\u00ae' },
  { from: '(tm)', to: '\u2122' },
];

const OPENING_PRECEDERS = new Set([' ', '\t', '\n', '(', '[', '{', '\u2014', '\u2013', '\u2018', '\u201c']);

function curlQuotes(text: string, prevChar: string): string {
  let out = '';
  let prev = prevChar;
  for (const ch of text) {
    if (ch === '"') {
      const open = prev === '' || OPENING_PRECEDERS.has(prev);
      out += open ? '\u201c' : '\u201d';
    } else if (ch === "'") {
      const open = prev === '' || OPENING_PRECEDERS.has(prev);
      out += open ? '\u2018' : '\u2019';
    } else {
      out += ch;
    }
    prev = ch;
  }
  return out;
}

export interface SubstitutionEdit {
  /** Number of characters immediately preceding the caret to delete before inserting `text`. */
  deleteBack: number;
  text: string;
}

/**
 * Compute the replacement edit for newly typed text, including how many
 * preceding characters to remove when a multi-keystroke substitution completes
 * across the boundary (e.g. typing "-" after "a-" deletes the prior "-" and
 * inserts "–", producing "a–" instead of "a-–").
 */
export function computeSubstitutionEdit(
  prevText: string,
  inserted: string,
  prefs: SmartTextPreferences,
): SubstitutionEdit {
  if (!inserted) return { deleteBack: 0, text: inserted };
  let result = inserted;
  let deleteBack = 0;
  const combined = prevText + result;

  const pairs = [...prefs.substitutions]
    .filter((p) => p.from.length > 0)
    .sort((a, b) => b.from.length - a.from.length);
  for (const pair of pairs) {
    if (combined.endsWith(pair.from)) {
      const overlap = Math.min(result.length, pair.from.length);
      if (result.endsWith(pair.from.slice(pair.from.length - overlap))) {
        deleteBack = Math.min(prevText.length, pair.from.length - overlap);
        result = result.slice(0, result.length - overlap) + pair.to;
        break;
      }
    }
  }

  if (prefs.smartQuotes) {
    const effectivePrev = deleteBack > 0 ? prevText.slice(0, prevText.length - deleteBack) : prevText;
    const prevChar = effectivePrev.length > 0 ? effectivePrev.charAt(effectivePrev.length - 1) : '';
    result = curlQuotes(result, prevChar);
  }
  return { deleteBack, text: result };
}

/**
 * Transform newly typed text: custom substitution pairs (longest first,
 * applied when the inserted text ends with the pattern), built-in dash /
 * ellipsis / symbol replacements, and smart quotes. `prevText` is the text
 * immediately before the insertion point.
 */
export function transformTypedText(prevText: string, inserted: string, prefs: SmartTextPreferences): string {
  return computeSubstitutionEdit(prevText, inserted, prefs).text;
}
