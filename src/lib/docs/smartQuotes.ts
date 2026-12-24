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

/**
 * Transform newly typed text: custom substitution pairs (longest first,
 * applied when the inserted text ends with the pattern), built-in dash /
 * ellipsis / symbol replacements, and smart quotes. `prevText` is the text
 * immediately before the insertion point (used for quote direction and for
 * patterns that span the boundary).
 */
export function transformTypedText(prevText: string, inserted: string, prefs: SmartTextPreferences): string {
  if (!inserted) return inserted;
  let result = inserted;
  const combined = prevText + result;

  const pairs = [...prefs.substitutions]
    .filter((p) => p.from.length > 0)
    .sort((a, b) => b.from.length - a.from.length);
  for (const pair of pairs) {
    if (combined.endsWith(pair.from) && result.endsWith(pair.from.slice(Math.max(0, pair.from.length - result.length)))) {
      // Replacement applies to the tail of the combined buffer; only the
      // portion inside `result` can be produced by this insertion.
      const overlap = Math.min(result.length, pair.from.length);
      if (result.endsWith(pair.from.slice(pair.from.length - overlap))) {
        result = result.slice(0, result.length - overlap) + pair.to;
        break;
      }
    }
  }

  if (prefs.smartQuotes) {
    const prevChar = prevText.length > 0 ? prevText.charAt(prevText.length - 1) : '';
    result = curlQuotes(result, prevChar);
  }
  return result;
}
