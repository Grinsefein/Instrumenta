export interface BibtexEntry {
  type: string;
  key: string;
  fields: Record<string, string>;
}

export interface CslItem {
  id: string;
  type: string;
  title?: string;
  author?: { family: string; given: string }[];
  issued?: { 'date-parts': [[number]] };
  containerTitle?: string;
  DOI?: string;
  URL?: string;
}

function stripBraces(s: string): string {
  return s.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
}

/** Minimal BibTeX parser: @type{key, field = {value} | "value" | number, ...} */
export function parseBibtex(input: string): BibtexEntry[] {
  const entries: BibtexEntry[] = [];
  const entryStart = /@(\w+)\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = entryStart.exec(input)) !== null) {
    const type = m[1].toLowerCase();
    const bodyStart = entryStart.lastIndex;
    // Scan with brace-depth counting so nested {value} braces don't end the entry.
    let depth = 1;
    let i = bodyStart;
    while (i < input.length && depth > 0) {
      if (input[i] === '{') depth++;
      else if (input[i] === '}') depth--;
      i++;
    }
    const body = input.slice(bodyStart, i - 1);
    entryStart.lastIndex = i;
    if (type === 'comment' || type === 'preamble' || type === 'string') continue;
    const commaIdx = body.indexOf(',');
    if (commaIdx < 0) continue;
    const key = body.slice(0, commaIdx).trim();
    const rest = body.slice(commaIdx + 1);
    const fields: Record<string, string> = {};
    const fieldRe = /(\w+)\s*=\s*(?:\{([\s\S]*?)\}|"([\s\S]*?)"|([^,\n\}]+))/g;
    let f: RegExpExecArray | null;
    while ((f = fieldRe.exec(rest)) !== null) {
      const name = f[1].toLowerCase();
      const raw = f[2] ?? f[3] ?? f[4] ?? '';
      fields[name] = stripBraces(raw);
    }
    entries.push({ type, key, fields });
  }
  return entries;
}

const CSL_TYPE_MAP: Record<string, string> = {
  article: 'article-journal',
  book: 'book',
  inproceedings: 'paper-conference',
  incollection: 'chapter',
  phdthesis: 'thesis',
  thesis: 'thesis',
  techreport: 'report',
  misc: 'document',
  online: 'webpage',
};

export function parseAuthors(authorField: string): { family: string; given: string }[] {
  if (!authorField.trim()) return [];
  return authorField.split(/\s+and\s+/i).map((raw) => {
    const name = stripBraces(raw);
    const comma = name.indexOf(',');
    if (comma >= 0) {
      return { family: name.slice(0, comma).trim(), given: name.slice(comma + 1).trim() };
    }
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length <= 1) return { family: name, given: '' };
    return { family: parts[parts.length - 1], given: parts.slice(0, -1).join(' ') };
  });
}

export function bibtexEntryToCsl(entry: BibtexEntry): CslItem {
  const year = Number.parseInt(entry.fields.year ?? '', 10);
  const item: CslItem = {
    id: entry.key,
    type: CSL_TYPE_MAP[entry.type] ?? 'document',
  };
  if (entry.fields.title) item.title = entry.fields.title;
  const authors = parseAuthors(entry.fields.author ?? '');
  if (authors.length > 0) item.author = authors;
  if (Number.isFinite(year)) item.issued = { 'date-parts': [[year]] };
  const journal = entry.fields.journal || entry.fields.booktitle;
  if (journal) item.containerTitle = journal;
  if (entry.fields.doi) item.DOI = entry.fields.doi;
  if (entry.fields.url) item.URL = entry.fields.url;
  return item;
}

export function formatCitation(item: CslItem): string {
  const year = item.issued?.['date-parts']?.[0]?.[0];
  const yearText = year ? String(year) : 'n.d.';
  const authors = item.author ?? [];
  if (authors.length === 0) return `(${item.title ?? item.id}, ${yearText})`;
  if (authors.length === 1) return `(${authors[0].family}, ${yearText})`;
  if (authors.length === 2) return `(${authors[0].family} & ${authors[1].family}, ${yearText})`;
  return `(${authors[0].family} et al., ${yearText})`;
}

function initials(given: string): string {
  return given
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((p) => `${p.charAt(0).toUpperCase()}.`)
    .join(' ');
}

export function formatBibliographyEntry(item: CslItem): string {
  const year = item.issued?.['date-parts']?.[0]?.[0];
  const yearText = year ? String(year) : 'n.d.';
  const authorText = (item.author ?? [])
    .map((a) => (a.given ? `${a.family}, ${initials(a.given)}` : a.family))
    .join(', ');
  const parts: string[] = [];
  if (authorText) parts.push(`${authorText} (${yearText}).`);
  else parts.push(`(${yearText}).`);
  if (item.title) parts.push(`${item.title}.`);
  if (item.containerTitle) parts.push(`*${item.containerTitle}*.`);
  if (item.DOI) parts.push(`https://doi.org/${item.DOI}`);
  else if (item.URL) parts.push(item.URL);
  return parts.join(' ');
}
