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

const COMBINING_RE = /[\u0300-\u036f]/g;

function stripDiacritics(s: string): string {
  return s.normalize('NFD').replace(COMBINING_RE, '');
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildNormalizedHaystack(
  segments: TextSegmentInput[],
  stripAccents: boolean,
  lowerCase: boolean,
): { raw: string; normalized: string; indexToPos: number[] } {
  const rawParts: string[] = [];
  const normParts: string[] = [];
  const indexToPos: number[] = [];

  for (const seg of segments) {
    rawParts.push(seg.text);
    for (let i = 0; i < seg.text.length; i++) {
      const ch = seg.text[i];
      let norm = ch;
      if (stripAccents) norm = stripDiacritics(norm);
      if (lowerCase) norm = norm.toLowerCase();
      if (norm.length === 0) continue; // dropped combining mark
      normParts.push(norm);
      for (let k = 0; k < norm.length; k++) {
        indexToPos.push(seg.from + i);
      }
    }
  }

  return { raw: rawParts.join(''), normalized: normParts.join(''), indexToPos };
}

/**
 * Find matches across text segments (e.g. ProseMirror text nodes with their
 * document positions). `matchDiacritics: true` enforces exact accent matching;
 * `matchDiacritics: false` matches accent-insensitively (e.g. "cafe" -> "Café").
 */
export function findMatches(segments: TextSegmentInput[], opts: FindOptions): FindResult {
  const query = opts.query;
  if (!query) return { matches: [] };

  const stripAccents = !opts.matchDiacritics;
  const lowerCase = !opts.matchCase;

  let pattern: string;
  try {
    if (opts.useRegex) {
      pattern = stripAccents ? stripDiacritics(query) : query;
    } else {
      const normQuery = stripAccents ? stripDiacritics(query) : query;
      pattern = escapeRegExp(normQuery);
    }
  } catch {
    return { matches: [], error: 'Invalid search pattern.' };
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

  const { raw, normalized, indexToPos } = buildNormalizedHaystack(segments, stripAccents, lowerCase);
  if (!normalized) return { matches: [] };

  const matches: FindMatch[] = [];
  let guard = 0;
  for (const m of normalized.matchAll(regex)) {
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
    // Slice raw text by mapping doc-space offset relative to first segment when possible.
    matches.push({ from, to, text: extractRawSlice(segments, from, to, raw) });
  }
  return { matches };
}

function extractRawSlice(segments: TextSegmentInput[], from: number, to: number, fallback: string): string {
  let out = '';
  for (const seg of segments) {
    const segEnd = seg.from + seg.text.length;
    if (segEnd <= from || seg.from >= to) continue;
    const start = Math.max(0, from - seg.from);
    const end = Math.min(seg.text.length, to - seg.from);
    out += seg.text.slice(start, end);
  }
  return out || fallback.slice(0, Math.max(0, to - from));
}
