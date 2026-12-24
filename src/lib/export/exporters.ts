import type { SheetChart, SheetMeta, SlidePage, SlideTheme, SlideThemeBundle } from '../types';
import { FormulaEngine, formatCellValue, parseRange } from '../sheets/formulaEngine';
import { serializeCsv } from '../sheets/csv';
import { escapeHtml, sanitizeHtml } from '../security/sanitize';
import { SLIDE_HEIGHT, SLIDE_WIDTH } from '../slides/themes';
import { buildThemeBundle, resolveSlideElements } from '../slides/themeCascade';
import { resolveConnector } from '../slides/connectors';
import { computeFittedFontSize } from '../slides/textFit';
import { renderSlideToSvgString } from '../slides/slideThumbnails';
import { prepareHtmlForPrint } from '../docs/printHelpers';

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeFilename(title: string, ext: string): string {
  const base = title.trim().replace(/[^a-zA-Z0-9._ -]/g, '').replace(/\s+/g, '-') || 'document';
  return `${base}.${ext}`;
}

// ---------- DOCS EXPORTS & IMPORTS ----------
export function exportDocHtml(title: string, htmlContent: string): void {
  const prepared = prepareHtmlForPrint(htmlContent);
  const full = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  @page { margin: 16.9mm; }
  body { font-family: "DM Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; max-width: 780px; margin: 48px auto; padding: 0 24px; line-height: 1.65; color: #1e293b; }
  h1, h2, h3, h4 { color: #0f172a; line-height: 1.25; }
  table { border-collapse: collapse; width: 100%; margin: 16px 0; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
  th { background: #f8fafc; }
  pre { background: #f1f5f9; padding: 12px; border-radius: 6px; overflow-x: auto; }
  blockquote { border-left: 2px solid #cbd5e1; margin: 16px 0; padding-left: 16px; color: #475569; }
  img { max-width: 100%; height: auto; }
  @media print {
    body { max-width: none; margin: 0; padding: 0; }
    p, li { orphans: 2; widows: 2; }
    h1, h2, h3, h4, h5, h6 { break-after: avoid; page-break-after: avoid; }
    .workdesk-page-break { height: 0; margin: 0; border: none; break-after: page; page-break-after: always; }
    .workdesk-page-break:last-child { break-after: auto; page-break-after: auto; }
  }
</style>
</head>
<body>${prepared}</body>
</html>`;
  downloadBlob(new Blob([full], { type: 'text/html;charset=utf-8' }), safeFilename(title, 'html'));
}

export function exportDocMarkdown(title: string, htmlContent: string): void {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlContent, 'text/html');

  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const inner = Array.from(el.childNodes).map(walk).join('');

    switch (tag) {
      case 'h1': return `# ${inner.trim()}\n\n`;
      case 'h2': return `## ${inner.trim()}\n\n`;
      case 'h3': return `### ${inner.trim()}\n\n`;
      case 'h4': return `#### ${inner.trim()}\n\n`;
      case 'p': return `${inner.trim()}\n\n`;
      case 'br': return '\n';
      case 'strong':
      case 'b': return `**${inner}**`;
      case 'em':
      case 'i': return `*${inner}*`;
      case 's':
      case 'del': return `~~${inner}~~`;
      case 'code':
        return el.parentElement?.tagName.toLowerCase() === 'pre' ? inner : `\`${inner}\``;
      case 'pre': return `\`\`\`\n${el.textContent ?? ''}\n\`\`\`\n\n`;
      case 'blockquote': return `> ${inner.trim().replace(/\n/g, '\n> ')}\n\n`;
      case 'hr': return `---\n\n`;
      case 'a': return `[${inner}](${el.getAttribute('href') ?? '#'})`;
      case 'img': return `![${el.getAttribute('alt') ?? 'image'}](${el.getAttribute('src') ?? ''})\n\n`;
      case 'ul': return `${Array.from(el.children).map((li) => `- ${walk(li).trim()}`).join('\n')}\n\n`;
      case 'ol': return `${Array.from(el.children).map((li, i) => `${i + 1}. ${walk(li).trim()}`).join('\n')}\n\n`;
      case 'li': return inner;
      case 'table': {
        const rows = Array.from(el.querySelectorAll('tr'));
        if (rows.length === 0) return '';
        const mdRows = rows.map((tr) =>
          '| ' + Array.from(tr.querySelectorAll('th,td')).map((c) => (c.textContent ?? '').trim().replace(/\|/g, '\\|')).join(' | ') + ' |'
        );
        const colCount = rows[0].querySelectorAll('th,td').length;
        const sep = '| ' + Array.from({ length: colCount }, () => '---').join(' | ') + ' |';
        return [mdRows[0], sep, ...mdRows.slice(1)].join('\n') + '\n\n';
      }
      default:
        return inner;
    }
  };

  const md = walk(doc.body).replace(/\n{3,}/g, '\n\n').trim() + '\n';
  downloadBlob(new Blob([md], { type: 'text/markdown;charset=utf-8' }), safeFilename(title, 'md'));
}

export function exportDocTxt(title: string, htmlContent: string): void {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlContent, 'text/html');
  const lines: string[] = [];
  for (const el of Array.from(doc.body.children)) {
    const tag = el.tagName.toLowerCase();
    if (tag === 'ul' || tag === 'ol') {
      Array.from(el.querySelectorAll('li')).forEach((li, idx) => {
        lines.push(`${tag === 'ol' ? `${idx + 1}.` : '-'} ${(li.textContent ?? '').trim()}`);
      });
      lines.push('');
    } else if (tag === 'table') {
      Array.from(el.querySelectorAll('tr')).forEach((tr) => {
        lines.push(Array.from(tr.querySelectorAll('th,td')).map((c) => (c.textContent ?? '').trim()).join('\t'));
      });
      lines.push('');
    } else {
      const txt = (el.textContent ?? '').trim();
      if (txt) {
        lines.push(txt);
        lines.push('');
      }
    }
  }
  const output = lines.join('\n').trim() + '\n';
  downloadBlob(new Blob([output], { type: 'text/plain;charset=utf-8' }), safeFilename(title, 'txt'));
}

export function exportDocRtf(title: string, htmlContent: string): void {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlContent, 'text/html');
  const escapeRtf = (str: string) =>
    str
      .replace(/\\/g, '\\\\')
      .replace(/\{/g, '\\{')
      .replace(/\}/g, '\\}')
      .replace(/[^\x20-\x7E]/g, (ch) => `\\u${ch.charCodeAt(0)}?`);

  const parts: string[] = ['{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0\\fswiss Helvetica;}}\\f0\\fs22'];
  for (const el of Array.from(doc.body.children)) {
    const tag = el.tagName.toLowerCase();
    if (tag === 'h1') {
      parts.push(`\\par\\pard\\b\\fs36 ${escapeRtf((el.textContent ?? '').trim())}\\b0\\fs22\\par`);
    } else if (tag === 'h2') {
      parts.push(`\\par\\pard\\b\\fs28 ${escapeRtf((el.textContent ?? '').trim())}\\b0\\fs22\\par`);
    } else if (tag === 'h3') {
      parts.push(`\\par\\pard\\b\\fs24 ${escapeRtf((el.textContent ?? '').trim())}\\b0\\fs22\\par`);
    } else if (tag === 'ul' || tag === 'ol') {
      Array.from(el.querySelectorAll('li')).forEach((li, i) => {
        const prefix = tag === 'ol' ? `${i + 1}. ` : '\\bullet  ';
        parts.push(`\\pard\\li360 ${prefix}${escapeRtf((li.textContent ?? '').trim())}\\par`);
      });
    } else {
      const txt = (el.textContent ?? '').trim();
      if (txt) parts.push(`\\pard ${escapeRtf(txt)}\\par\\par`);
    }
  }
  parts.push('}');
  downloadBlob(new Blob([parts.join('\n')], { type: 'application/rtf;charset=utf-8' }), safeFilename(title, 'rtf'));
}

export interface DocxExportComment {
  id: number;
  author: string;
  date?: string;
  text: string;
  anchorText?: string;
}

export interface DocxExportOptions {
  headerText?: string;
  footerText?: string;
  firstHeaderText?: string;
  firstFooterText?: string;
  evenHeaderText?: string;
  evenFooterText?: string;
  differentFirstPage?: boolean;
  differentOddEven?: boolean;
  comments?: DocxExportComment[];
}

export async function exportDocDocx(title: string, htmlContent: string, options: DocxExportOptions = {}): Promise<void> {
  const {
    Document, Packer, Paragraph, TextRun, HeadingLevel, ExternalHyperlink,
    InsertedTextRun, DeletedTextRun, FootnoteReferenceRun, Comment,
    CommentRangeStart, CommentRangeEnd, CommentReference, Header, Footer,
    Table, TableRow, TableCell, Bookmark, WidthType, PageBreak,
  } = await import('docx');

  interface Desc {
    kind: 'run' | 'ins' | 'del' | 'footnote' | 'commentStart' | 'commentEnd' | 'commentRef' | 'bookmark' | 'break';
    text?: string;
    id?: number;
    footnoteId?: string;
    bookmarkName?: string;
    author?: string;
    date?: string;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    strike?: boolean;
    color?: string;
    link?: string;
  }

  const parser = new DOMParser();
  const parsed = parser.parseFromString(htmlContent, 'text/html');

  const footnoteBodies = new Map<string, string[]>();
  parsed.querySelectorAll('[data-footnote-body-id]').forEach((bodyEl) => {
    const id = bodyEl.getAttribute('data-footnote-body-id') ?? '';
    const lines: string[] = [];
    bodyEl.querySelectorAll('p, h1, h2, h3, li').forEach((b) => {
      const t = (b.textContent ?? '').trim();
      if (t) lines.push(t);
    });
    if (lines.length === 0) {
      const t = (bodyEl.textContent ?? '').trim();
      if (t) lines.push(t);
    }
    if (id) footnoteBodies.set(id, lines);
  });

  let insSeq = 0;
  const collectRuns = (el: Element, inherited: Partial<Desc> = {}): Desc[] => {
    const out: Desc[] = [];
    el.childNodes.forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent ?? '';
        if (text) out.push({ kind: 'run', text, ...inherited });
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const child = node as Element;
      const tag = child.tagName.toLowerCase();
      if (tag === 'br') {
        out.push({ kind: 'break' });
        return;
      }
      if (tag === 'sup' && child.hasAttribute('data-footnote-id')) {
        out.push({ kind: 'footnote', footnoteId: child.getAttribute('data-footnote-id') ?? '' });
        return;
      }
      if (tag === 'span' && child.hasAttribute('data-bookmark-name')) {
        out.push({ kind: 'bookmark', bookmarkName: child.getAttribute('data-bookmark-name') ?? '' });
        return;
      }
      const suggType = tag === 'span' ? child.getAttribute('data-suggestion-type') : null;
      if (suggType === 'insert' || suggType === 'delete') {
        insSeq++;
        const created = Number(child.getAttribute('data-suggestion-created-at') ?? 0);
        out.push({
          kind: suggType === 'insert' ? 'ins' : 'del',
          id: insSeq,
          author: child.getAttribute('data-suggestion-author-name') ?? 'Unknown',
          date: created ? new Date(created).toISOString() : undefined,
          text: child.textContent ?? '',
          bold: inherited.bold,
          italic: inherited.italic,
        });
        return;
      }
      const next: Partial<Desc> = { ...inherited };
      if (tag === 'strong' || tag === 'b') next.bold = true;
      if (tag === 'em' || tag === 'i') next.italic = true;
      if (tag === 'u') next.underline = true;
      if (tag === 's' || tag === 'strike' || tag === 'del') next.strike = true;
      if (tag === 'a') {
        const href = child.getAttribute('href') ?? '';
        if (href.startsWith('http://') || href.startsWith('https://')) next.link = href;
        next.underline = true;
      }
      const style = child.getAttribute('style') ?? '';
      const colorMatch = style.match(/color:\s*([^;]+)/);
      if (colorMatch) next.color = colorMatch[1].trim();
      out.push(...collectRuns(child, next));
    });
    return out;
  };

  let bookmarkSeq = 0;
  const materialize = (descs: Desc[]): unknown[] => {
    const children: unknown[] = [];
    for (const d of descs) {
      if (d.kind === 'run') {
        const run = new TextRun({
          text: d.text ?? '',
          bold: d.bold,
          italics: d.italic,
          underline: d.underline ? {} : undefined,
          strike: d.strike,
          color: d.color?.replace('#', ''),
        });
        children.push(d.link ? new ExternalHyperlink({ children: [run], link: d.link }) : run);
      } else if (d.kind === 'ins') {
        children.push(new InsertedTextRun({ id: d.id ?? 1, author: d.author ?? 'Unknown', date: d.date ?? new Date().toISOString(), text: d.text ?? '', bold: d.bold, italics: d.italic }));
      } else if (d.kind === 'del') {
        children.push(new DeletedTextRun({ id: d.id ?? 1, author: d.author ?? 'Unknown', date: d.date ?? new Date().toISOString(), text: d.text ?? '', italics: d.italic }));
      } else if (d.kind === 'footnote') {
        const lines = footnoteBodies.get(d.footnoteId ?? '') ?? [];
        const bodyParas = (lines.length > 0 ? lines : ['']).map((line) => new Paragraph({ children: [new TextRun({ text: line })] }));
        children.push(new FootnoteReferenceRun({ children: bodyParas }));
      } else if (d.kind === 'commentStart') {
        children.push(new CommentRangeStart(d.id ?? 0));
      } else if (d.kind === 'commentEnd') {
        children.push(new CommentRangeEnd(d.id ?? 0));
      } else if (d.kind === 'commentRef') {
        children.push(new CommentReference(d.id ?? 0));
      } else if (d.kind === 'bookmark') {
        bookmarkSeq++;
        const safeName = (d.bookmarkName ?? 'bookmark').replace(/[^A-Za-z0-9_]/g, '_').slice(0, 40) || 'bookmark';
        children.push(new Bookmark({ id: `bm_${bookmarkSeq}_${safeName}`, children: [] }));
      } else if (d.kind === 'break') {
        children.push(new TextRun({ break: 1 }));
      }
    }
    return children;
  };

  const splitDescsForAnchor = (descs: Desc[], anchor: string, commentId: number): Desc[] | null => {
    const plain = descs.map((d) => (d.kind === 'run' || d.kind === 'ins' || d.kind === 'del' ? d.text ?? '' : '')).join('');
    const at = plain.indexOf(anchor);
    if (at < 0) return null;
    const end = at + anchor.length;
    const out: Desc[] = [];
    let pos = 0;
    let opened = false;
    for (const d of descs) {
      const len = d.kind === 'run' || d.kind === 'ins' || d.kind === 'del' ? (d.text ?? '').length : 0;
      if (len === 0) {
        out.push(d);
        continue;
      }
      const segStart = pos;
      const segEnd = pos + len;
      const pieces: { from: number; to: number }[] = [];
      if (segStart < at) pieces.push({ from: segStart, to: Math.min(segEnd, at) });
      if (segEnd > at && segStart < end) pieces.push({ from: Math.max(segStart, at), to: Math.min(segEnd, end) });
      if (segEnd > end) pieces.push({ from: Math.max(segStart, end), to: segEnd });
      for (const piece of pieces) {
        const inAnchor = piece.from >= at && piece.to <= end;
        if (inAnchor && !opened) {
          out.push({ kind: 'commentStart', id: commentId });
          opened = true;
        }
        const text = (d.text ?? '').slice(piece.from - segStart, piece.to - segStart);
        if (text) out.push({ ...d, text });
        if (inAnchor && piece.to === end) {
          out.push({ kind: 'commentEnd', id: commentId }, { kind: 'commentRef', id: commentId });
        }
      }
      pos = segEnd;
    }
    return out;
  };

  interface BlockOut {
    descs?: Desc[];
    heading?: number;
    bulletPrefix?: string;
    tableEl?: Element;
    pageBreak?: boolean;
  }
  const blocks: BlockOut[] = [];

  const walkBlocks = (el: Element) => {
    el.childNodes.forEach((node) => {
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const child = node as Element;
      const tag = child.tagName.toLowerCase();
      if (child.hasAttribute('data-footnote-section')) return;
      if (child.hasAttribute('data-section-break')) {
        if (child.getAttribute('data-kind') === 'nextPage') blocks.push({ pageBreak: true });
        return;
      }
      if (tag === 'table') {
        blocks.push({ tableEl: child });
      } else if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4' || tag === 'h5' || tag === 'h6') {
        blocks.push({ descs: collectRuns(child), heading: Number(tag.slice(1)) });
      } else if (tag === 'ul' || tag === 'ol') {
        const isTask = child.getAttribute('data-type') === 'taskList';
        Array.from(child.querySelectorAll(':scope > li')).forEach((li, i) => {
          const checked = li.getAttribute('data-checked') === 'true';
          const prefix = isTask ? (checked ? '☑ ' : '☐ ') : tag === 'ol' ? `${i + 1}. ` : '• ';
          blocks.push({ descs: collectRuns(li), bulletPrefix: prefix });
        });
      } else if (tag === 'blockquote' || tag === 'pre' || tag === 'p') {
        const descs = collectRuns(child, tag === 'blockquote' ? { italic: true } : {});
        if (descs.length > 0 || (child.textContent ?? '').trim()) blocks.push({ descs });
      } else if (tag === 'div' || tag === 'section' || tag === 'article') {
        walkBlocks(child);
      } else if ((child.textContent ?? '').trim()) {
        blocks.push({ descs: collectRuns(child) });
      }
    });
  };
  walkBlocks(parsed.body);

  const pendingComments = [...(options.comments ?? [])];
  if (pendingComments.length > 0) {
    for (const block of blocks) {
      if (!block.descs) continue;
      for (let i = pendingComments.length - 1; i >= 0; i--) {
        const comment = pendingComments[i];
        if (!comment.anchorText) continue;
        const split = splitDescsForAnchor(block.descs, comment.anchorText, comment.id);
        if (split) {
          block.descs = split;
          pendingComments.splice(i, 1);
        }
      }
    }
  }

  const HeadingLevelMap: Record<number, (typeof HeadingLevel)[keyof typeof HeadingLevel]> = {
    1: HeadingLevel.HEADING_1,
    2: HeadingLevel.HEADING_2,
    3: HeadingLevel.HEADING_3,
    4: HeadingLevel.HEADING_4,
    5: HeadingLevel.HEADING_5,
    6: HeadingLevel.HEADING_6,
  };

  const flowChildren: unknown[] = [];
  for (const block of blocks) {
    if (block.pageBreak) {
      flowChildren.push(new Paragraph({ children: [new PageBreak()] }));
      continue;
    }
    if (block.tableEl) {
      const rows: InstanceType<typeof TableRow>[] = [];
      block.tableEl.querySelectorAll('tr').forEach((tr) => {
        const cells: InstanceType<typeof TableCell>[] = [];
        tr.querySelectorAll('th, td').forEach((cell) => {
          cells.push(new TableCell({ children: [new Paragraph({ children: materialize(collectRuns(cell)) as never })] }));
        });
        if (cells.length > 0) rows.push(new TableRow({ children: cells }));
      });
      if (rows.length > 0) flowChildren.push(new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } }));
      continue;
    }
    const children = materialize(block.descs ?? []);
    const effective = block.bulletPrefix && children.length > 0
      ? [new TextRun({ text: block.bulletPrefix }), ...children]
      : children;
    if (block.heading) {
      flowChildren.push(new Paragraph({ children: effective as never, heading: HeadingLevelMap[block.heading] }));
    } else if (effective.length > 0) {
      flowChildren.push(new Paragraph({ children: effective as never, spacing: { after: 140 } }));
    }
  }

  if (flowChildren.length === 0) {
    flowChildren.push(new Paragraph({ text: title }));
  }

  const headerFooter = (text: string | undefined, isHeader: boolean) => {
    if (!text?.trim()) return undefined;
    const Wrapper = isHeader ? Header : Footer;
    return new Wrapper({ children: [new Paragraph({ children: [new TextRun({ text })] })] });
  };

  const section: Record<string, unknown> = { children: flowChildren };
  const headers: Record<string, unknown> = {};
  const footers: Record<string, unknown> = {};
  const defH = headerFooter(options.headerText, true);
  const firstH = headerFooter(options.firstHeaderText, true);
  const evenH = headerFooter(options.evenHeaderText, true);
  const defF = headerFooter(options.footerText, false);
  const firstF = headerFooter(options.firstFooterText, false);
  const evenF = headerFooter(options.evenFooterText, false);
  if (defH) headers.default = defH;
  if (firstH) headers.first = firstH;
  if (evenH) headers.even = evenH;
  if (defF) footers.default = defF;
  if (firstF) footers.first = firstF;
  if (evenF) footers.even = evenF;
  if (Object.keys(headers).length > 0) section.headers = headers;
  if (Object.keys(footers).length > 0) section.footers = footers;
  if (options.differentFirstPage) {
    section.properties = { titlePage: true };
  }

  const docOptions: Record<string, unknown> = { sections: [section] };
  if (options.differentOddEven) docOptions.evenAndOddHeaderAndFooters = true;
  if ((options.comments ?? []).length > 0) {
    docOptions.comments = {
      children: (options.comments ?? []).map(
        (c) =>
          new Comment({
            id: c.id,
            author: c.author || 'Unknown',
            initials: (c.author || 'U').split(/\s+/).map((w) => w.charAt(0)).join('').slice(0, 3).toUpperCase(),
            date: c.date ? new Date(c.date) : undefined,
            children: [new Paragraph({ children: [new TextRun({ text: c.text })] })],
          }),
      ),
    };
  }

  const doc = new Document(docOptions as never);
  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, safeFilename(title, 'docx'));
}

export async function importDocFile(file: File): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'docx') {
    const mammoth = await import('mammoth');
    const buf = await file.arrayBuffer();
    const res = await mammoth.convertToHtml({ arrayBuffer: buf });
    return sanitizeHtml(res.value);
  }
  const text = await file.text();
  if (ext === 'html' || ext === 'htm') {
    return sanitizeHtml(text);
  }
  if (ext === 'md' || ext === 'markdown') {
    const html = simpleMarkdownToHtml(text);
    return sanitizeHtml(html);
  }
  // Plain text
  return text
    .split(/\n{2,}/)
    .map((para) => `<p>${escapeHtml(para).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

export function simpleMarkdownToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inList = false;

  const inline = (s: string) =>
    escapeHtml(s)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code>$1</code>');

  for (const line of lines) {
    if (line.startsWith('# ')) {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<h1>${inline(line.slice(2))}</h1>`);
    } else if (line.startsWith('## ')) {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<h2>${inline(line.slice(3))}</h2>`);
    } else if (line.startsWith('### ')) {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<h3>${inline(line.slice(4))}</h3>`);
    } else if (/^[-*]\s+/.test(line)) {
      if (!inList) { out.push('<ul>'); inList = true; }
      out.push(`<li>${inline(line.replace(/^[-*]\s+/, ''))}</li>`);
    } else if (line.trim() === '---') {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push('<hr>');
    } else if (line.trim() === '') {
      if (inList) { out.push('</ul>'); inList = false; }
    } else {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<p>${inline(line)}</p>`);
    }
  }
  if (inList) out.push('</ul>');
  return out.join('\n');
}

// ---------- SHEETS EXPORTS & IMPORTS ----------
export function exportSheetCsv(
  title: string,
  activeSheet: SheetMeta,
  rawBySheet: Record<string, Record<string, string>>,
  allSheets: SheetMeta[]
): void {
  const engine = new FormulaEngine({ sheets: rawBySheet, defaultSheetName: activeSheet.name });
  const rawMap = rawBySheet[activeSheet.name] ?? {};
  let maxRow = 0;
  let maxCol = 0;
  for (const key of Object.keys(rawMap)) {
    const [r, c] = key.split(':').map(Number);
    if (r > maxRow) maxRow = r;
    if (c > maxCol) maxCol = c;
  }

  const rows: string[][] = [];
  for (let r = 0; r <= maxRow; r++) {
    const rowArr: string[] = [];
    for (let c = 0; c <= maxCol; c++) {
      const val = engine.evaluateCell(activeSheet.name, r, c);
      rowArr.push(formatCellValue(val, 'general'));
    }
    rows.push(rowArr);
  }
  void allSheets;
  const csv = serializeCsv(rows);
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), safeFilename(`${title}-${activeSheet.name}`, 'csv'));
}

export function exportSheetTsv(
  title: string,
  activeSheet: SheetMeta,
  rawBySheet: Record<string, Record<string, string>>
): void {
  const engine = new FormulaEngine({ sheets: rawBySheet, defaultSheetName: activeSheet.name });
  const rawMap = rawBySheet[activeSheet.name] ?? {};
  let maxRow = 0;
  let maxCol = 0;
  for (const key of Object.keys(rawMap)) {
    const [r, c] = key.split(':').map(Number);
    if (r > maxRow) maxRow = r;
    if (c > maxCol) maxCol = c;
  }
  const lines: string[] = [];
  for (let r = 0; r <= maxRow; r++) {
    const cols: string[] = [];
    for (let c = 0; c <= maxCol; c++) {
      cols.push(formatCellValue(engine.evaluateCell(activeSheet.name, r, c), 'general').replace(/\t|\r|\n/g, ' '));
    }
    lines.push(cols.join('\t'));
  }
  downloadBlob(new Blob([lines.join('\n') + '\n'], { type: 'text/tab-separated-values;charset=utf-8' }), safeFilename(`${title}-${activeSheet.name}`, 'tsv'));
}

export function exportSheetHtml(
  title: string,
  activeSheet: SheetMeta,
  rawBySheet: Record<string, Record<string, string>>
): void {
  const engine = new FormulaEngine({ sheets: rawBySheet, defaultSheetName: activeSheet.name });
  const rawMap = rawBySheet[activeSheet.name] ?? {};
  let maxRow = 0;
  let maxCol = 0;
  for (const key of Object.keys(rawMap)) {
    const [r, c] = key.split(':').map(Number);
    if (r > maxRow) maxRow = r;
    if (c > maxCol) maxCol = c;
  }
  const rowsHtml: string[] = [];
  for (let r = 0; r <= maxRow; r++) {
    const cellsHtml: string[] = [];
    for (let c = 0; c <= maxCol; c++) {
      const val = formatCellValue(engine.evaluateCell(activeSheet.name, r, c), 'general');
      cellsHtml.push(r === 0 ? `<th>${escapeHtml(val)}</th>` : `<td>${escapeHtml(val)}</td>`);
    }
    rowsHtml.push(`<tr>${cellsHtml.join('')}</tr>`);
  }
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>${escapeHtml(title)} - ${escapeHtml(activeSheet.name)}</title><style>body{font-family:system-ui,sans-serif;padding:24px;}table{border-collapse:collapse;}th,td{border:1px solid #cbd5e1;padding:6px 10px;text-align:left;font-size:13px;}th{background:#f1f5f9;font-weight:600;}</style></head><body><h1>${escapeHtml(title)} — ${escapeHtml(activeSheet.name)}</h1><table>${rowsHtml.join('')}</table></body></html>`;
  downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), safeFilename(`${title}-${activeSheet.name}`, 'html'));
}

export async function exportSheetXlsx(
  title: string,
  sheets: SheetMeta[],
  rawBySheet: Record<string, Record<string, string>>
): Promise<void> {
  const ExcelJS = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const engine = new FormulaEngine({ sheets: rawBySheet, defaultSheetName: sheets[0]?.name ?? 'Sheet1' });

  for (const sheet of sheets) {
    const ws = wb.addWorksheet(sheet.name.slice(0, 31));
    const rawMap = rawBySheet[sheet.name] ?? {};
    let maxRow = 0;
    let maxCol = 0;
    for (const key of Object.keys(rawMap)) {
      const [r, c] = key.split(':').map(Number);
      if (r > maxRow) maxRow = r;
      if (c > maxCol) maxCol = c;
    }

    for (let r = 0; r <= maxRow; r++) {
      for (let c = 0; c <= maxCol; c++) {
        const raw = rawMap[`${r}:${c}`];
        if (!raw) continue;
        const cell = ws.getCell(r + 1, c + 1);
        const evaluated = engine.evaluateCell(sheet.name, r, c);
        if (raw.startsWith('=')) {
          cell.value = {
            formula: raw.slice(1),
            result: typeof evaluated === 'number' || typeof evaluated === 'string' || typeof evaluated === 'boolean' ? evaluated : undefined,
          };
        } else {
          cell.value = typeof evaluated === 'number' || typeof evaluated === 'boolean' ? evaluated : raw;
        }
      }
    }
  }

  const buffer = await wb.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    safeFilename(title, 'xlsx')
  );
}

export async function importSheetFile(file: File): Promise<{ name: string; rows: string[][] }[]> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'xlsx') {
    const ExcelJS = await import('exceljs');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    return wb.worksheets.map((ws) => {
      const rows: string[][] = [];
      ws.eachRow({ includeEmpty: true }, (row, rowNumber) => {
        const arr: string[] = [];
        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          const val = cell.value;
          if (val && typeof val === 'object' && 'formula' in val && val.formula) {
            arr[colNumber - 1] = `=${val.formula}`;
          } else {
            arr[colNumber - 1] = val == null ? '' : String(val);
          }
        });
        rows[rowNumber - 1] = arr;
      });
      return { name: ws.name, rows };
    });
  }
  const { parseCsv } = await import('../sheets/csv');
  const text = await file.text();
  return [{ name: file.name.replace(/\.[^.]+$/, '') || 'Sheet1', rows: parseCsv(text) }];
}

export function extractChartSeries(
  chart: SheetChart,
  sheetName: string,
  rawBySheet: Record<string, Record<string, string>>
): { label: string; value: number }[] {
  const engine = new FormulaEngine({ sheets: rawBySheet, defaultSheetName: sheetName });
  const lRange = parseRange(chart.labelRange);
  const vRange = parseRange(chart.valueRange);
  if (!lRange || !vRange) return [];

  const labels: string[] = [];
  for (let r = lRange.r1; r <= lRange.r2; r++) {
    for (let c = lRange.c1; c <= lRange.c2; c++) {
      labels.push(formatCellValue(engine.evaluateCell(sheetName, r, c), 'general'));
    }
  }
  const values: number[] = [];
  for (let r = vRange.r1; r <= vRange.r2; r++) {
    for (let c = vRange.c1; c <= vRange.c2; c++) {
      const val = engine.evaluateCell(sheetName, r, c);
      values.push(typeof val === 'number' && Number.isFinite(val) ? val : 0);
    }
  }

  return labels.map((label, i) => ({
    label: label || `Item ${i + 1}`,
    value: values[i] ?? 0,
  }));
}

// ---------- SLIDES EXPORTS ----------
export async function exportSlidesPptx(
  title: string,
  slides: SlidePage[],
  theme: SlideTheme,
  themeBundle?: SlideThemeBundle,
): Promise<void> {
  const PptxGenJS = (await import('pptxgenjs')).default;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.title = title;

  const bundle = themeBundle ?? buildThemeBundle(theme);
  pptx.theme = {
    headFontFace: bundle.master.fontMajor || bundle.theme.headingFont,
    bodyFontFace: bundle.master.fontMinor || bundle.theme.bodyFont,
  };

  const sx = 10 / SLIDE_WIDTH;
  const sy = 5.625 / SLIDE_HEIGHT;

  const toHex6 = (raw?: string, fallback = '0F172A') => {
    const clean = (raw || '').replace('#', '').trim();
    if (/^[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
    if (/^[0-9a-fA-F]{3}$/.test(clean)) {
      return clean.split('').map((c) => c + c).join('').toUpperCase();
    }
    return fallback;
  };

  for (let sIdx = 0; sIdx < slides.length; sIdx++) {
    const slidePage = slides[sIdx];
    const slide = pptx.addSlide();
    const resolved = resolveSlideElements(slidePage, bundle, {
      slideNumber: sIdx + 1,
      showSlideNumber: bundle.master.showSlideNumber,
      includeMaster: true,
    });
    slide.background = { color: toHex6(resolved.background, 'FFFFFF') };

    const sorted = [...resolved.allElements].sort((a, b) => a.z - b.z);
    for (const el of sorted) {
      const x = el.x * sx;
      const y = el.y * sy;
      const w = el.w * sx;
      const h = el.h * sy;
      const opacity = typeof el.style.opacity === 'number' ? el.style.opacity : 1;
      const shadowObj = el.style.dropShadow?.enabled
        ? {
            type: 'outer' as const,
            color: toHex6(el.style.dropShadow.color, '0F172A'),
            opacity: Math.max(0.05, Math.min(1, el.style.dropShadow.opacity ?? 0.25)),
            angle: el.style.dropShadow.angle ?? 45,
            offset: Math.max(1, (el.style.dropShadow.distance ?? 4) * 0.75),
            blur: Math.max(1, (el.style.dropShadow.blur ?? 8) * 0.75),
          }
        : undefined;

      if (el.type === 'text' || el.type === 'wordart') {
        const baseFs = el.style.fontSize ?? (el.type === 'wordart' ? 56 : 18);
        const effFs =
          el.type === 'text' && el.style.autofit === 'shrink' && el.text
            ? computeFittedFontSize({
                text: el.text,
                boxWidth: el.w,
                boxHeight: el.h,
                baseFontSize: baseFs,
                lineHeight: el.style.lineHeight ?? 1.4,
                padding: el.style.padding ?? 4,
              })
            : baseFs;
        const fillColor = el.type === 'wordart' ? el.style.gradientFrom ?? el.style.color : el.style.color;
        slide.addText(el.text ?? '', {
          x,
          y,
          w,
          h,
          fontFace: el.style.fontFamily ?? bundle.theme.bodyFont,
          fontSize: Math.max(8, Math.round(effFs * 0.72)),
          bold: el.type === 'wordart' || el.style.fontWeight === 'bold' || el.style.fontWeight === 'semibold',
          italic: el.style.fontStyle === 'italic',
          color: toHex6(fillColor, '1E293B'),
          align: el.type === 'wordart' ? 'center' : (el.style.textAlign ?? 'left'),
          valign: el.type === 'wordart' ? 'middle' : 'top',
          rotate: el.rotation || 0,
          shadow: shadowObj,
          transparency: Math.round((1 - opacity) * 100),
          fit: el.style.autofit === 'shrink' ? 'shrink' : 'none',
        });
      } else if (el.type === 'shape') {
        const shapeName =
          el.shape === 'ellipse'
            ? pptx.ShapeType.ellipse
            : el.shape === 'triangle'
              ? pptx.ShapeType.triangle
              : el.shape === 'rounded'
                ? pptx.ShapeType.roundRect
                : el.shape === 'diamond'
                  ? pptx.ShapeType.diamond
                  : el.shape === 'arrow'
                    ? pptx.ShapeType.rightArrow
                    : el.shape === 'callout'
                      ? pptx.ShapeType.wedgeRoundRectCallout
                      : pptx.ShapeType.rect;
        slide.addShape(shapeName, {
          x,
          y,
          w,
          h,
          fill:
            el.style.fill && el.style.fill !== 'transparent'
              ? { color: toHex6(el.style.fill, 'E2E8F0'), transparency: Math.round((1 - opacity) * 100) }
              : undefined,
          line:
            el.style.stroke && (el.style.strokeWidth ?? 0) > 0
              ? { color: toHex6(el.style.stroke, '334155'), width: el.style.strokeWidth ?? 1 }
              : { type: 'none' },
          rotate: el.rotation || 0,
          shadow: shadowObj,
          flipH: Boolean(el.style.flipH),
          flipV: Boolean(el.style.flipV),
        });
      } else if (el.type === 'line') {
        slide.addShape(pptx.ShapeType.line, {
          x,
          y,
          w,
          h: 0.01,
          line: {
            color: toHex6(el.style.stroke ?? bundle.theme.accent, '1A73E8'),
            width: el.style.strokeWidth ?? 2,
          },
          rotate: el.rotation || 0,
        });
      } else if (el.type === 'connector') {
        const conn = resolveConnector(el, resolved.allElements);
        const pts = conn.points;
        const lineColor = toHex6(el.style.stroke ?? '#334155', '334155');
        const lw = el.style.strokeWidth ?? 2;
        for (let i = 0; i < pts.length - 1; i++) {
          const p0 = pts[i];
          const p1 = pts[i + 1];
          const lx = Math.min(p0.x, p1.x) * sx;
          const ly = Math.min(p0.y, p1.y) * sy;
          const lwBox = Math.max(0.01, Math.abs(p1.x - p0.x) * sx);
          const lhBox = Math.max(0.01, Math.abs(p1.y - p0.y) * sy);
          const flipH = p1.x < p0.x;
          const flipV = p1.y < p0.y;
          const isLast = i === pts.length - 2;
          const isFirst = i === 0;
          slide.addShape(pptx.ShapeType.line, {
            x: lx,
            y: ly,
            w: lwBox,
            h: lhBox,
            flipH,
            flipV,
            line: {
              color: lineColor,
              width: lw,
              beginArrowType: isFirst && el.connector?.startArrow === 'arrow' ? 'triangle' : isFirst && el.connector?.startArrow === 'dot' ? 'oval' : undefined,
              endArrowType: isLast && el.connector?.endArrow === 'arrow' ? 'triangle' : isLast && el.connector?.endArrow === 'dot' ? 'oval' : undefined,
            },
          });
        }
      } else if (el.type === 'table' && el.tableData?.length) {
        const rows = el.tableData.map((r, ri) =>
          r.map((cell) => ({
            text: cell,
            options: {
              bold: ri === 0,
              fill: { color: ri === 0 ? 'F1F5F9' : 'FFFFFF' },
              color: toHex6(el.style.color, '0F172A'),
              fontSize: Math.max(8, Math.round((el.style.fontSize ?? 13) * 0.72)),
              border: { color: toHex6(el.style.stroke, 'CBD5E1'), pt: Math.max(0.5, el.style.strokeWidth ?? 1) },
            },
          })),
        );
        slide.addTable(rows as never, { x, y, w, h });
      } else if (el.type === 'chart' && el.chartData && el.chartData.series.length > 0) {
        try {
          const chartType =
            el.chartData.type === 'pie'
              ? pptx.ChartType.pie
              : el.chartData.type === 'line'
                ? pptx.ChartType.line
                : el.chartData.type === 'area'
                  ? pptx.ChartType.area
                  : el.chartData.type === 'scatter'
                    ? pptx.ChartType.scatter
                    : pptx.ChartType.bar;
          slide.addChart(
            chartType,
            [
              {
                name: el.chartData.title,
                labels: el.chartData.series.map((d) => d.label),
                values: el.chartData.series.map((d) => d.value),
              },
            ],
            {
              x,
              y,
              w,
              h,
              showTitle: true,
              title: el.chartData.title,
              chartColors: [toHex6(el.chartData.color ?? bundle.theme.accent, '1A73E8')],
            },
          );
        } catch {
          // ignore chart render issues
        }
      } else if (el.type === 'image' && el.src) {
        try {
          const opts: Record<string, unknown> = {
            x,
            y,
            w,
            h,
            rotate: el.rotation || 0,
            flipH: Boolean(el.style.flipH),
            flipV: Boolean(el.style.flipV),
            transparency: Math.round((1 - opacity) * 100),
            shadow: shadowObj,
          };
          if (el.src.startsWith('data:')) opts.data = el.src;
          else opts.path = el.src;
          slide.addImage(opts as never);
        } catch {
          // Skip images blocked by browser CORS when exporting
        }
      }
    }

    if (bundle.master.showSlideNumber) {
      slide.addText(String(sIdx + 1), {
        x: 9.2,
        y: 5.25,
        w: 0.6,
        h: 0.25,
        fontSize: 9,
        align: 'right',
        color: '64748B',
      });
    }

    if (slidePage.notes) {
      slide.addNotes(slidePage.notes);
    }
  }

  await pptx.writeFile({ fileName: safeFilename(title, 'pptx') });
}

export function exportSlideSvg(
  title: string,
  slide: SlidePage,
  theme: SlideTheme,
  index: number,
  themeBundle?: SlideThemeBundle,
): void {
  const bundle = themeBundle ?? buildThemeBundle(theme);
  const svg = renderSlideToSvgString(slide, theme.background, {
    slideNumber: index + 1,
    showSlideNumber: bundle.master.showSlideNumber,
    themeBundle: bundle,
  });
  downloadBlob(
    new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
    safeFilename(`${title}-slide-${index + 1}`, 'svg'),
  );
}

/**
 * Renders a single slide via resolved SVG onto an offscreen canvas at 2x resolution
 * and downloads a crisp PNG or JPEG image.
 */
export async function exportSlideRaster(
  title: string,
  slide: SlidePage,
  theme: SlideTheme,
  index: number,
  format: 'png' | 'jpg',
  themeBundle?: SlideThemeBundle,
  scale = 2,
): Promise<void> {
  const bundle = themeBundle ?? buildThemeBundle(theme);
  const svg = renderSlideToSvgString(slide, theme.background, {
    slideNumber: index + 1,
    showSlideNumber: bundle.master.showSlideNumber,
    themeBundle: bundle,
  });
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to render slide image'));
      el.src = svgUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = SLIDE_WIDTH * scale;
    canvas.height = SLIDE_HEIGHT * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    if (format === 'jpg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.94));
    if (!blob) throw new Error('Failed to encode image');
    downloadBlob(blob, safeFilename(`${title}-slide-${index + 1}`, format));
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export function exportSlidesJson(title: string, slides: SlidePage[], themeId: string, themeBundle?: SlideThemeBundle): void {
  const payload = JSON.stringify({ title, themeId, themeBundle, slides }, null, 2);
  downloadBlob(new Blob([payload], { type: 'application/json;charset=utf-8' }), safeFilename(title, 'json'));
}

export function exportSlidesTxt(title: string, slides: SlidePage[]): void {
  const blocks = slides.map((s, idx) => {
    const lines = [`=== Slide ${idx + 1}${s.skipped ? ' (skipped)' : ''} ===`];
    for (const el of s.elements) {
      if ((el.type === 'text' || el.type === 'wordart') && el.text?.trim()) {
        lines.push(el.text.trim());
      } else if (el.type === 'table' && el.tableData?.length) {
        for (const row of el.tableData) {
          lines.push(row.join('\t'));
        }
      }
    }
    if (s.notes?.trim()) {
      lines.push(`[Notes] ${s.notes.trim()}`);
    }
    return lines.join('\n');
  });
  downloadBlob(new Blob([blocks.join('\n\n') + '\n'], { type: 'text/plain;charset=utf-8' }), safeFilename(title, 'txt'));
}
