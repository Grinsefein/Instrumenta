import * as Y from 'yjs';
import type { CellData, DocKind, SheetChart, SheetMeta, SlidePage, SlideThemeBundle } from '../../../src/lib/types.ts';
import type { FormDefinition } from '../../../src/lib/forms/types.ts';
import { escapeHtml } from '../../../src/lib/security/sanitize.ts';
import type { WorkspaceStore } from '../store.ts';

export interface ExtractedDocComment {
  id: number;
  author: string;
  date: string;
  text: string;
  anchorText?: string;
}

export interface ExtractedSheetTab {
  meta: SheetMeta;
  cells: Record<string, CellData>;
  colWidths: Record<number, number>;
  rowHeights: Record<number, number>;
}

export interface ExtractedPrintData {
  docId: string;
  kind: DocKind;
  title: string;
  updatedAt: number;
  /** Docs HTML content extracted from Yjs XmlFragment or seedHtml fallback */
  html?: string;
  comments?: ExtractedDocComment[];
  /** Sheets workbook data */
  sheets?: ExtractedSheetTab[];
  charts?: SheetChart[];
  /** Slides deck data */
  themeId?: string;
  themeBundle?: SlideThemeBundle | null;
  slides?: SlidePage[];
  /** Forms definition */
  form?: FormDefinition | null;
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/\n/g, ' ');
}

function isSafeHref(href: string): boolean {
  const trimmed = href.trim().toLowerCase();
  return trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('mailto:');
}

function serializeXmlText(node: Y.XmlText): string {
  const delta = node.toDelta() as Array<{ insert?: unknown; attributes?: Record<string, unknown> }>;
  const parts: string[] = [];
  for (const op of delta) {
    if (typeof op.insert !== 'string') continue;
    let html = escapeHtml(op.insert).replace(/\n/g, '<br />');
    const attrs = op.attributes ?? {};
    if (attrs.code) html = `<code>${html}</code>`;
    if (attrs.bold) html = `<strong>${html}</strong>`;
    if (attrs.italic) html = `<em>${html}</em>`;
    if (attrs.underline) html = `<u>${html}</u>`;
    if (attrs.strike) html = `<s>${html}</s>`;
    if (attrs.textStyle && typeof attrs.textStyle === 'object') {
      const ts = attrs.textStyle as Record<string, unknown>;
      const styles: string[] = [];
      if (typeof ts.color === 'string' && ts.color) styles.push(`color:${escapeAttr(ts.color)}`);
      if (typeof ts.fontFamily === 'string' && ts.fontFamily) styles.push(`font-family:${escapeAttr(ts.fontFamily)}`);
      if (typeof ts.fontSize === 'string' && ts.fontSize) styles.push(`font-size:${escapeAttr(ts.fontSize)}`);
      if (styles.length > 0) html = `<span style="${styles.join(';')}">${html}</span>`;
    }
    if (attrs.link && typeof attrs.link === 'object') {
      const href = String((attrs.link as Record<string, unknown>).href ?? '');
      if (isSafeHref(href)) {
        html = `<a href="${escapeAttr(href)}">${html}</a>`;
      }
    }
    parts.push(html);
  }
  return parts.join('');
}

const PROSEMIRROR_TAG_MAP: Record<string, string> = {
  paragraph: 'p',
  heading: 'h1',
  bulletList: 'ul',
  orderedList: 'ol',
  listItem: 'li',
  blockquote: 'blockquote',
  codeBlock: 'pre',
  horizontalRule: 'hr',
  hardBreak: 'br',
  table: 'table',
  tableRow: 'tr',
  tableHeader: 'th',
  tableCell: 'td',
  image: 'img',
  pageBreak: 'div',
};

function serializeXmlElement(node: Y.XmlElement): string {
  const name = node.nodeName;
  const attrs = node.getAttributes() as Record<string, unknown>;

  let tag = PROSEMIRROR_TAG_MAP[name] ?? name;
  if (name === 'heading') {
    const level = Number(attrs.level);
    const clamped = Number.isFinite(level) && level >= 1 && level <= 6 ? Math.floor(level) : 1;
    tag = `h${clamped}`;
  }

  if (tag === 'hr') return '<hr />';
  if (tag === 'br') return '<br />';
  if (name === 'pageBreak') return '<div class="workdesk-page-break"></div>';
  if (tag === 'img') {
    const src = typeof attrs.src === 'string' ? attrs.src : '';
    if (!src.startsWith('data:image/') && !src.startsWith('https://') && !src.startsWith('http://') && !src.startsWith('/')) {
      return '';
    }
    const alt = typeof attrs.alt === 'string' ? escapeAttr(attrs.alt) : '';
    return `<img src="${escapeAttr(src)}" alt="${alt}" />`;
  }

  const attrList: string[] = [];
  const styleParts: string[] = [];
  if (typeof attrs.textAlign === 'string' && /^(left|center|right|justify)$/.test(attrs.textAlign)) {
    styleParts.push(`text-align:${attrs.textAlign}`);
  }
  if (styleParts.length > 0) attrList.push(`style="${styleParts.join(';')}"`);
  if ((tag === 'td' || tag === 'th') && Number(attrs.colspan) > 1) {
    attrList.push(`colspan="${Math.min(20, Math.floor(Number(attrs.colspan)))}"`);
  }
  if ((tag === 'td' || tag === 'th') && Number(attrs.rowspan) > 1) {
    attrList.push(`rowspan="${Math.min(50, Math.floor(Number(attrs.rowspan)))}"`);
  }

  const childrenHtml = serializeChildren(node);
  const open = attrList.length > 0 ? `<${tag} ${attrList.join(' ')}>` : `<${tag}>`;
  if (tag === 'pre') {
    return `<pre><code>${childrenHtml}</code></pre>`;
  }
  return `${open}${childrenHtml}</${tag}>`;
}

function serializeChildren(parent: Y.XmlFragment | Y.XmlElement): string {
  const out: string[] = [];
  for (let i = 0; i < parent.length; i++) {
    const child = parent.get(i);
    if (child instanceof Y.XmlText) {
      out.push(serializeXmlText(child));
    } else if (child instanceof Y.XmlElement) {
      out.push(serializeXmlElement(child));
    }
  }
  return out.join('');
}

export function extractDocHtmlFromYDoc(ydoc: Y.Doc): string {
  const frag = ydoc.getXmlFragment('default');
  if (frag.length > 0) {
    const rendered = serializeChildren(frag).trim();
    if (rendered) return rendered;
  }
  const seedHtml = ydoc.getMap<unknown>('meta').get('seedHtml');
  return typeof seedHtml === 'string' ? seedHtml : '';
}

export function extractDocComments(store: WorkspaceStore, docId: string): ExtractedDocComment[] {
  const threads = store.listComments(docId);
  const out: ExtractedDocComment[] = [];
  let seq = 1;
  for (const t of threads) {
    const text = (t.comments ?? [])
      .map((r) => `${r.authorName}: ${r.body}`)
      .filter(Boolean)
      .join('\n');
    out.push({
      id: seq++,
      author: t.createdBy || 'Collaborator',
      date: new Date(t.ts || Date.now()).toISOString(),
      text: text || t.anchorText || '',
      anchorText: t.anchorText || undefined,
    });
  }
  return out;
}

export function extractSheetTabsFromYDoc(ydoc: Y.Doc): { sheets: ExtractedSheetTab[]; charts: SheetChart[] } {
  const sheetsArr = ydoc.getArray<SheetMeta>('sheets').toArray();
  const charts = ydoc.getArray<SheetChart>('charts').toArray();
  const cellsRoot = ydoc.getMap<Y.Map<CellData>>('cells');
  const colWidthsRoot = ydoc.getMap<Y.Map<number>>('colWidths');
  const rowHeightsRoot = ydoc.getMap<Y.Map<number>>('rowHeights');

  const sheets: ExtractedSheetTab[] = sheetsArr.map((meta) => {
    const cells: Record<string, CellData> = {};
    const tabCells = cellsRoot.get(meta.id);
    if (tabCells && typeof tabCells.forEach === 'function') {
      tabCells.forEach((cell, key) => {
        if (cell && (cell.value !== undefined || cell.style || cell.note)) {
          cells[key] = cell;
        }
      });
    }
    const colWidths: Record<number, number> = {};
    const tabCw = colWidthsRoot.get(meta.id);
    if (tabCw && typeof tabCw.forEach === 'function') {
      tabCw.forEach((w, key) => {
        const idx = Number(key);
        if (Number.isFinite(idx) && typeof w === 'number') colWidths[idx] = w;
      });
    }
    const rowHeights: Record<number, number> = {};
    const tabRh = rowHeightsRoot.get(meta.id);
    if (tabRh && typeof tabRh.forEach === 'function') {
      tabRh.forEach((h, key) => {
        const idx = Number(key);
        if (Number.isFinite(idx) && typeof h === 'number') rowHeights[idx] = h;
      });
    }
    return { meta, cells, colWidths, rowHeights };
  });

  return { sheets, charts };
}

export function extractPrintData(store: WorkspaceStore, docId: string): ExtractedPrintData | null {
  const meta = store.getDocMeta(docId);
  if (!meta) return null;

  if (meta.kind === 'form') {
    return {
      docId: meta.id,
      kind: 'form',
      title: meta.title,
      updatedAt: meta.updatedAt,
      form: store.getFormDefinition(docId),
    };
  }

  const ydoc = store.getYDoc(docId);
  if (meta.kind === 'doc') {
    return {
      docId: meta.id,
      kind: 'doc',
      title: meta.title,
      updatedAt: meta.updatedAt,
      html: extractDocHtmlFromYDoc(ydoc),
      comments: extractDocComments(store, docId),
    };
  }

  if (meta.kind === 'sheet') {
    const { sheets, charts } = extractSheetTabsFromYDoc(ydoc);
    return {
      docId: meta.id,
      kind: 'sheet',
      title: meta.title,
      updatedAt: meta.updatedAt,
      sheets,
      charts,
    };
  }

  // slide
  const slides = ydoc.getArray<SlidePage>('slides').toArray();
  const metaMap = ydoc.getMap<unknown>('meta');
  const themeId = typeof metaMap.get('themeId') === 'string' ? (metaMap.get('themeId') as string) : 'editorial-light';
  const themeBundle = (metaMap.get('themeBundle') as SlideThemeBundle | null | undefined) ?? null;
  return {
    docId: meta.id,
    kind: 'slide',
    title: meta.title,
    updatedAt: meta.updatedAt,
    themeId,
    themeBundle,
    slides,
  };
}
