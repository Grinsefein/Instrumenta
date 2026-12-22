import type { SheetChart, SheetMeta, SlidePage, SlideTheme } from '../types';
import { FormulaEngine, formatCellValue, parseRange } from '../sheets/formulaEngine';
import { serializeCsv } from '../sheets/csv';
import { escapeHtml, sanitizeHtml } from '../security/sanitize';
import { SLIDE_HEIGHT, SLIDE_WIDTH } from '../slides/themes';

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
  const full = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: "DM Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; max-width: 780px; margin: 48px auto; padding: 0 24px; line-height: 1.65; color: #1e293b; }
  h1, h2, h3 { color: #0f172a; line-height: 1.25; }
  table { border-collapse: collapse; width: 100%; margin: 16px 0; }
  th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
  th { background: #f8fafc; }
  pre { background: #f1f5f9; padding: 12px; border-radius: 6px; overflow-x: auto; }
  blockquote { border-left: 2px solid #cbd5e1; margin: 16px 0; padding-left: 16px; color: #475569; }
  img { max-width: 100%; height: auto; }
</style>
</head>
<body>${htmlContent}</body>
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

export async function exportDocDocx(title: string, htmlContent: string): Promise<void> {
  const { Document, Packer, Paragraph, TextRun, HeadingLevel } = await import('docx');
  const parser = new DOMParser();
  const parsed = parser.parseFromString(htmlContent, 'text/html');
  const paragraphs: InstanceType<typeof Paragraph>[] = [];

  const blocks = Array.from(parsed.body.children);
  for (const el of blocks) {
    const tag = el.tagName.toLowerCase();
    const text = (el.textContent ?? '').trim();
    if (!text && tag !== 'hr') continue;
    if (tag === 'h1') {
      paragraphs.push(new Paragraph({ text, heading: HeadingLevel.HEADING_1 }));
    } else if (tag === 'h2') {
      paragraphs.push(new Paragraph({ text, heading: HeadingLevel.HEADING_2 }));
    } else if (tag === 'h3') {
      paragraphs.push(new Paragraph({ text, heading: HeadingLevel.HEADING_3 }));
    } else if (tag === 'ul' || tag === 'ol') {
      for (const li of Array.from(el.querySelectorAll('li'))) {
        paragraphs.push(new Paragraph({ text: `• ${(li.textContent ?? '').trim()}` }));
      }
    } else {
      const runs = [new TextRun({ text })];
      paragraphs.push(new Paragraph({ children: runs, spacing: { after: 140 } }));
    }
  }

  if (paragraphs.length === 0) {
    paragraphs.push(new Paragraph({ text: title }));
  }

  const doc = new Document({
    sections: [{ properties: {}, children: paragraphs }],
  });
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
export async function exportSlidesPptx(title: string, slides: SlidePage[], theme: SlideTheme): Promise<void> {
  const PptxGenJS = (await import('pptxgenjs')).default;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.title = title;

  const sx = 10 / SLIDE_WIDTH;
  const sy = 5.625 / SLIDE_HEIGHT;

  for (const slidePage of slides) {
    const slide = pptx.addSlide();
    const bg = (slidePage.background ?? theme.background).replace('#', '');
    slide.background = { color: bg };

    const sorted = [...slidePage.elements].sort((a, b) => a.z - b.z);
    for (const el of sorted) {
      const x = el.x * sx;
      const y = el.y * sy;
      const w = el.w * sx;
      const h = el.h * sy;

      if (el.type === 'text') {
        slide.addText(el.text ?? '', {
          x,
          y,
          w,
          h,
          fontFace: el.style.fontFamily ?? theme.bodyFont,
          fontSize: Math.max(8, Math.round((el.style.fontSize ?? 18) * 0.72)),
          bold: el.style.fontWeight === 'bold' || el.style.fontWeight === 'semibold',
          italic: el.style.fontStyle === 'italic',
          color: (el.style.color ?? theme.text).replace('#', ''),
          align: el.style.textAlign ?? 'left',
          valign: 'top',
          rotate: el.rotation || 0,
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
                  : pptx.ShapeType.rect;
        slide.addShape(shapeName, {
          x,
          y,
          w,
          h,
          fill: el.style.fill ? { color: el.style.fill.replace('#', '') } : undefined,
          line: el.style.stroke
            ? { color: el.style.stroke.replace('#', ''), width: el.style.strokeWidth ?? 1 }
            : { type: 'none' },
          rotate: el.rotation || 0,
        });
      } else if (el.type === 'line') {
        slide.addShape(pptx.ShapeType.line, {
          x,
          y,
          w,
          h: 0.01,
          line: { color: (el.style.stroke ?? theme.accent).replace('#', ''), width: el.style.strokeWidth ?? 2 },
        });
      } else if (el.type === 'image' && el.src) {
        try {
          slide.addImage({ path: el.src, x, y, w, h, rotate: el.rotation || 0 });
        } catch {
          // Skip images blocked by browser CORS when exporting
        }
      }
    }

    if (slidePage.notes) {
      slide.addNotes(slidePage.notes);
    }
  }

  await pptx.writeFile({ fileName: safeFilename(title, 'pptx') });
}

export function exportSlideSvg(title: string, slide: SlidePage, theme: SlideTheme, index: number): void {
  const bg = slide.background ?? theme.background;
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SLIDE_WIDTH}" height="${SLIDE_HEIGHT}" viewBox="0 0 ${SLIDE_WIDTH} ${SLIDE_HEIGHT}">`,
    `<rect width="${SLIDE_WIDTH}" height="${SLIDE_HEIGHT}" fill="${escapeHtml(bg)}" />`,
  ];

  const sorted = [...slide.elements].sort((a, b) => a.z - b.z);
  for (const el of sorted) {
    const cx = el.x + el.w / 2;
    const cy = el.y + el.h / 2;
    const tf = el.rotation ? ` transform="rotate(${el.rotation} ${cx} ${cy})"` : '';
    if (el.type === 'shape') {
      const fill = el.style.fill ?? theme.surface;
      const stroke = el.style.stroke ? ` stroke="${escapeHtml(el.style.stroke)}" stroke-width="${el.style.strokeWidth ?? 1}"` : '';
      if (el.shape === 'ellipse') {
        parts.push(`<ellipse cx="${cx}" cy="${cy}" rx="${el.w / 2}" ry="${el.h / 2}" fill="${escapeHtml(fill)}"${stroke}${tf} />`);
      } else {
        parts.push(`<rect x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" rx="${el.shape === 'rounded' ? (el.style.radius ?? 10) : 0}" fill="${escapeHtml(fill)}"${stroke}${tf} />`);
      }
    } else if (el.type === 'line') {
      parts.push(`<line x1="${el.x}" y1="${el.y}" x2="${el.x + el.w}" y2="${el.y}" stroke="${escapeHtml(el.style.stroke ?? theme.accent)}" stroke-width="${el.style.strokeWidth ?? 2}"${tf} />`);
    } else if (el.type === 'text') {
      const lines = (el.text ?? '').split('\n');
      const fs = el.style.fontSize ?? 20;
      const lh = fs * (el.style.lineHeight ?? 1.35);
      const anchor = el.style.textAlign === 'center' ? 'middle' : el.style.textAlign === 'right' ? 'end' : 'start';
      const tx = el.style.textAlign === 'center' ? el.x + el.w / 2 : el.style.textAlign === 'right' ? el.x + el.w - 8 : el.x + 8;
      parts.push(`<text x="${tx}" y="${el.y + fs + 6}" font-family="${escapeHtml(el.style.fontFamily ?? theme.bodyFont)}, sans-serif" font-size="${fs}" font-weight="${el.style.fontWeight === 'bold' ? '700' : '400'}" fill="${escapeHtml(el.style.color ?? theme.text)}" text-anchor="${anchor}"${tf}>`);
      lines.forEach((line, i) => {
        parts.push(`<tspan x="${tx}" dy="${i === 0 ? 0 : lh}">${escapeHtml(line)}</tspan>`);
      });
      parts.push(`</text>`);
    }
  }
  parts.push(`</svg>`);

  downloadBlob(new Blob([parts.join('\n')], { type: 'image/svg+xml;charset=utf-8' }), safeFilename(`${title}-slide-${index + 1}`, 'svg'));
}

export function exportSlidesJson(title: string, slides: SlidePage[], themeId: string): void {
  const payload = JSON.stringify({ title, themeId, slides }, null, 2);
  downloadBlob(new Blob([payload], { type: 'application/json;charset=utf-8' }), safeFilename(title, 'json'));
}

export function exportSlidesTxt(title: string, slides: SlidePage[]): void {
  const blocks = slides.map((s, idx) => {
    const lines = [`=== Slide ${idx + 1}${s.skipped ? ' (skipped)' : ''} ===`];
    for (const el of s.elements) {
      if (el.type === 'text' && el.text?.trim()) {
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
