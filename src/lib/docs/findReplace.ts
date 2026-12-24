export interface TextSegmentInput {
  text: string;
  from: number;
}

export interface FindOptions {
  query: string;
  matchCase: boolean;
  useRegex: boolean;
  matchDiacritics: boolean;
  wholeWord?: boolean;
}

export interface FindMatch {
  from: number;
  to: number;
  text: string;
}

export interface FindResult {
  matches: FindMatch[];
  error?: string;
}

function stripDiacritics(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function normalizeText(s: string, opts: FindOptions): string {
  let out = s;
  if (opts.matchDiacritics) out = stripDiacritics(out);
  if (!opts.matchCase) out = out.toLowerCase();
  return out;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Find matches across text segments (e.g. ProseMirror text nodes with their
 * document positions). Segments are concatenated for searching; matches are
 * mapped back to per-segment document ranges. A match spanning segments is
 * reported once with from/to in document coordinates (start of first segment
 * run to end of last), assuming segments are contiguous in text order.
 */
export function findMatches(segments: TextSegmentInput[], opts: FindOptions): FindResult {
  const query = opts.query;
  if (!query) return { matches: [] };

  let pattern: string;
  try {
    pattern = opts.useRegex ? query : escapeRegExp(query);
  } catch {
    return { matches: [], error: 'Invalid search pattern.' };
  }
  if (opts.matchDiacritics && opts.useRegex) {
    pattern = stripDiacritics(pattern);
  }
  if (opts.wholeWord) {
    pattern = `(?<![\\p{L}\\p{N}_])(?:${pattern})(?![\\p{L}\\p{N}_])`;
  }
  const flags = `gu${opts.matchCase ? '' : 'i'}`;
  let regex: RegExp;
  try {
    regex = new RegExp(pattern, flags);
  } catch (e) {
    return { matches: [], error: e instanceof Error ? e.message : 'Invalid search pattern.' };
  }

  const haystackParts: string[] = [];
  const indexToPos: number[] = [];
  for (const seg of segments) {
    for (let i = 0; i < seg.text.length; i++) {
      indexToPos.push(seg.from + i);
    }
    haystackParts.push(seg.text);
  }
  const haystackRaw = haystackParts.join('');
  if (!haystackRaw) return { matches: [] };
  const haystack = normalizeText(haystackRaw, opts);

  const matches: FindMatch[] = [];
  let guard = 0;
  for (const m of haystack.matchAll(regex)) {
    guard++;
    if (guard > 10000) break;
    const start = m.index;
    const end = start + m[0].length;
    if (m[0].length === 0) {
      regex.lastIndex++;
      continue;
    }
    const from = indexToPos[start];
    const to = indexToPos[end - 1] + 1;
    matches.push({ from, to, text: haystackRaw.slice(start, end) });
  }
  return { matches };
}
