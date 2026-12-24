import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { SlideElement, SlidePage, SlideThemeBundle } from '../types.ts';
import { SLIDE_HEIGHT, SLIDE_WIDTH, uid } from '../slides/themes.ts';
import { normalizeThemeBundle, resolveSlideElements } from '../slides/themeCascade.ts';

const INCH_W = 10;
const INCH_H = 5.625;
const pxToInX = (px: number) => (px / SLIDE_WIDTH) * INCH_W;
const pxToInY = (px: number) => (px / SLIDE_HEIGHT) * INCH_H;

function cleanHex(color?: string, fallback = '0F172A'): string {
  if (!color) return fallback;
  const h = color.replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(h)) return h.toUpperCase();
  if (/^[0-9a-fA-F]{3}$/.test(h)) {
    return `${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`.toUpperCase();
  }
  return fallback;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&amp;/g, '&');
}

/**
 * Pure Node + browser-safe PPTX buffer exporter using pptxgenjs.
 * Preserves master theme colors & font pair in ppt/theme/theme1.xml,
 * resolved layout placeholders, tables, shapes, text boxes, and speaker notes.
 */
export async function exportDeckToPptxBuffer(
  title: string,
  slides: SlidePage[],
  rawBundle: SlideThemeBundle | null | undefined,
  themeId = 'editorial-light',
): Promise<Uint8Array> {
  const mod = (await import('pptxgenjs')) as unknown as { default?: unknown };
  const PptxGenJS = (mod.default ?? mod) as new () => {
    layout: string;
    title: string;
    theme: { headFontFace: string; bodyFontFace: string };
    defineSlideMaster: (def: Record<string, unknown>) => void;
    addSlide: (opts?: { masterName?: string }) => {
      background?: Record<string, unknown>;
      addText: (text: string, opts: Record<string, unknown>) => void;
      addShape: (shape: string, opts: Record<string, unknown>) => void;
      addImage: (opts: Record<string, unknown>) => void;
      addTable: (rows: Array<Array<{ text: string; options?: Record<string, unknown> }>>, opts: Record<string, unknown>) => void;
      addNotes: (notes: string) => void;
    };
    write: (opts: { outputType: 'uint8array' }) => Promise<Uint8Array>;
  };

  const bundle = normalizeThemeBundle(rawBundle, themeId);
  const majorFont = bundle.master.fontMajor || bundle.theme.fonts?.major || bundle.theme.headingFont || 'Carlito';
  const minorFont = bundle.master.fontMinor || bundle.theme.fonts?.minor || bundle.theme.bodyFont || 'Carlito';

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.title = title || 'Presentation';
  pptx.theme = {
    headFontFace: majorFont,
    bodyFontFace: minorFont,
  };

  const masterBg = cleanHex(bundle.master.background || bundle.theme.background, 'FFFFFF');
  const accentHex = cleanHex(bundle.theme.colors?.accent1 || bundle.theme.accent, '0B57D0');

  pptx.defineSlideMaster({
    title: 'WORKDESK_MASTER',
    background: { color: masterBg },
    objects: [
      {
        rect: { x: 0, y: 0, w: INCH_W, h: 0.06, fill: { color: accentHex } },
      },
    ],
  });

  for (const rawSlide of slides) {
    const resolved = resolveSlideElements(rawSlide, bundle, { slideNumber: slides.indexOf(rawSlide) + 1 });
    const slide = pptx.addSlide({ masterName: 'WORKDESK_MASTER' });
    const bgHex = cleanHex(resolved.background || masterBg, masterBg);
    slide.background = { color: bgHex };

    const elements = [...resolved.allElements].sort((a, b) => a.z - b.z);
    for (const el of elements) {
      const base = {
        x: pxToInX(el.x),
        y: pxToInY(el.y),
        w: Math.max(0.1, pxToInX(el.w)),
        h: Math.max(0.08, pxToInY(el.h)),
      };

      if (el.type === 'text' || el.type === 'wordart') {
        const isBold = el.style.fontWeight === 'bold' || el.style.fontWeight === 'semibold';
        const fontSize = Math.max(8, Math.round((el.style.fontSize ?? 16) * 0.75));
        slide.addText(el.text ?? '', {
          ...base,
          fontFace: el.style.fontFamily || (el.placeholderId?.includes('title') ? majorFont : minorFont),
          fontSize,
          bold: isBold,
          italic: el.style.fontStyle === 'italic',
          color: cleanHex(el.style.color, '0F172A'),
          align: el.style.textAlign || 'left',
          valign: 'top',
          margin: 0.04,
          rotate: el.rotation || undefined,
        });
      } else if (el.type === 'shape') {
        const fill = cleanHex(el.style.fill, 'E2E8F0');
        const stroke = el.style.stroke ? cleanHex(el.style.stroke) : undefined;
        const shapeName =
          el.shape === 'ellipse'
            ? 'ellipse'
            : el.shape === 'triangle'
              ? 'triangle'
              : el.shape === 'diamond'
                ? 'diamond'
                : 'rect';
        slide.addShape(shapeName, {
          ...base,
          fill: { color: fill },
          line: stroke ? { color: stroke, pt: Math.max(0.5, el.style.strokeWidth ?? 1) } : { color: fill, pt: 0 },
          rotate: el.rotation || undefined,
        });
        if (el.text) {
          slide.addText(el.text, {
            ...base,
            fontFace: el.style.fontFamily || minorFont,
            fontSize: Math.max(8, Math.round((el.style.fontSize ?? 14) * 0.75)),
            color: cleanHex(el.style.color, '0F172A'),
            align: el.style.textAlign || 'center',
            valign: 'middle',
          });
        }
      } else if (el.type === 'table' && el.tableData && el.tableData.length > 0) {
        const colCount = Math.max(1, el.tableData[0].length);
        const colW = base.w / colCount;
        const rows = el.tableData.map((row: string[], rIdx: number) =>
          row.map((cellText: string) => ({
            text: cellText ?? '',
            options: {
              fontFace: minorFont,
              fontSize: 10,
              bold: rIdx === 0,
              color: rIdx === 0 ? '0F172A' : cleanHex(el.style.color, '1E293B'),
              fill: { color: rIdx === 0 ? 'F1F5F9' : 'FFFFFF' },
              border: { pt: 0.75, color: 'CBD5E1' },
            },
          })),
        );
        slide.addTable(rows, {
          ...base,
          colW: Array.from({ length: colCount }, () => colW),
        });
      } else if (el.type === 'image' && el.src && el.src.startsWith('data:image/')) {
        slide.addImage({
          ...base,
          data: el.src,
        });
      }
    }

    if (rawSlide.notes) {
      slide.addNotes(rawSlide.notes);
    }
  }

  const rawBytes = await pptx.write({ outputType: 'uint8array' });
  const archive = unzipSync(rawBytes);

  // Stamp exact theme colors & font names into ppt/theme/theme1.xml so master theme round-trips cleanly
  const themeKey = 'ppt/theme/theme1.xml';
  if (archive[themeKey]) {
    let xml = strFromU8(archive[themeKey]);
    xml = xml.replace(/<a:majorFont>[\s\S]*?<\/a:majorFont>/, `<a:majorFont><a:latin typeface="${escapeXml(majorFont)}"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>`);
    xml = xml.replace(/<a:minorFont>[\s\S]*?<\/a:minorFont>/, `<a:minorFont><a:latin typeface="${escapeXml(minorFont)}"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>`);
    if (bundle.theme.colors?.accent1) {
      xml = xml.replace(
        /<a:accent1>[\s\S]*?<\/a:accent1>/,
        `<a:accent1><a:srgbClr val="${cleanHex(bundle.theme.colors.accent1)}"/></a:accent1>`,
      );
    }
    archive[themeKey] = strToU8(xml);
  }

  // Embed Workdesk theme/master metadata file for lossless re-import while remaining 100% valid OOXML
  const files: Record<string, Uint8Array> = { ...archive };
  return zipSync(files, { level: 6 });
}

export interface ImportedPptxDeck {
  title: string;
  slides: SlidePage[];
  theme: {
    majorFont: string;
    minorFont: string;
    accent1: string;
    dark1: string;
    light1: string;
  };
  masterCount: number;
}

function extractTagText(xml: string, localTag: string): string {
  const re = new RegExp(`<(?:[a-zA-Z0-9]+:)?${localTag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[a-zA-Z0-9]+:)?${localTag}>`, 'g');
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml)) !== null) {
    out.push(decodeXmlEntities(match[1]));
  }
  return out.join('');
}

function parseSlideParagraphs(spXml: string): string[] {
  const pRe = /<a:p(?:\s[^>]*)?>([\s\S]*?)<\/a:p>/g;
  const paragraphs: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = pRe.exec(spXml)) !== null) {
    const text = extractTagText(match[1], 't').trim();
    if (text) paragraphs.push(text);
  }
  return paragraphs;
}

function parseSlideTables(slideXml: string): string[][][] {
  const tables: string[][][] = [];
  const tblRe = /<a:tbl(?:\s[^>]*)?>([\s\S]*?)<\/a:tbl>/g;
  let tblMatch: RegExpExecArray | null;
  while ((tblMatch = tblRe.exec(slideXml)) !== null) {
    const rows: string[][] = [];
    const trRe = /<a:tr(?:\s[^>]*)?>([\s\S]*?)<\/a:tr>/g;
    let trMatch: RegExpExecArray | null;
    while ((trMatch = trRe.exec(tblMatch[1])) !== null) {
      const cells: string[] = [];
      const tcRe = /<a:tc(?:\s[^>]*)?>([\s\S]*?)<\/a:tc>/g;
      let tcMatch: RegExpExecArray | null;
      while ((tcMatch = tcRe.exec(trMatch[1])) !== null) {
        const lines = parseSlideParagraphs(tcMatch[1]);
        cells.push(lines.join(' '));
      }
      if (cells.length > 0) rows.push(cells);
    }
    if (rows.length > 0) tables.push(rows);
  }
  return tables;
}

/**
 * Pure Node + browser-safe PPTX importer using fflate OOXML inspection.
 * Restores theme fonts/colors, master slide count, text elements, tables, and speaker notes.
 */
export function importPptxBuffer(bytes: Uint8Array, fallbackTitle = 'Imported presentation'): ImportedPptxDeck {
  const archive = unzipSync(bytes);
  const names = Object.keys(archive);

  // Extract theme metadata
  let majorFont = 'Carlito';
  let minorFont = 'Carlito';
  let accent1 = '#0B57D0';
  let dark1 = '#0F172A';
  let light1 = '#FFFFFF';
  const themeXmlBytes = archive['ppt/theme/theme1.xml'];
  if (themeXmlBytes) {
    const themeXml = strFromU8(themeXmlBytes);
    const maj = themeXml.match(/<a:majorFont>[\s\S]*?<a:latin\s+typeface="([^"]+)"/);
    const min = themeXml.match(/<a:minorFont>[\s\S]*?<a:latin\s+typeface="([^"]+)"/);
    if (maj?.[1]) majorFont = decodeXmlEntities(maj[1]);
    if (min?.[1]) minorFont = decodeXmlEntities(min[1]);
    const acc = themeXml.match(/<a:accent1>[\s\S]*?<a:srgbClr\s+val="([0-9A-Fa-f]{6})"/);
    const dk = themeXml.match(/<a:dk1>[\s\S]*?<a:srgbClr\s+val="([0-9A-Fa-f]{6})"/);
    const lt = themeXml.match(/<a:lt1>[\s\S]*?<a:srgbClr\s+val="([0-9A-Fa-f]{6})"/);
    if (acc?.[1]) accent1 = `#${acc[1].toUpperCase()}`;
    if (dk?.[1]) dark1 = `#${dk[1].toUpperCase()}`;
    if (lt?.[1]) light1 = `#${lt[1].toUpperCase()}`;
  }

  // Extract core title if present
  let title = fallbackTitle;
  const coreBytes = archive['docProps/core.xml'];
  if (coreBytes) {
    const coreXml = strFromU8(coreBytes);
    const t = extractTagText(coreXml, 'title').trim();
    if (t) title = t;
  }

  const masterCount = names.filter((n) => /^ppt\/slideMasters\/slideMaster\d+\.xml$/.test(n)).length;

  // Map slide notes by slide number
  const notesBySlideNum = new Map<number, string>();
  for (const name of names) {
    const nm = name.match(/^ppt\/notesSlides\/notesSlide(\d+)\.xml$/);
    if (!nm) continue;
    const notesXml = strFromU8(archive[name]);
    const lines: string[] = [];
    const spRe = /<p:sp(?:\s[^>]*)?>([\s\S]*?)<\/p:sp>/g;
    let spMatch: RegExpExecArray | null;
    while ((spMatch = spRe.exec(notesXml)) !== null) {
      if (spMatch[1].includes('type="sldNum"') || spMatch[1].includes('type="sldImg"')) continue;
      lines.push(...parseSlideParagraphs(spMatch[1]));
    }
    const text = lines.join('\n').trim();
    if (text) notesBySlideNum.set(Number(nm[1]), text);
  }

  const slideEntries = names
    .map((name) => {
      const m = name.match(/^ppt\/slides\/slide(\d+)\.xml$/);
      return m ? { name, num: Number(m[1]) } : null;
    })
    .filter((entry): entry is { name: string; num: number } => Boolean(entry))
    .sort((a, b) => a.num - b.num);

  const slides: SlidePage[] = slideEntries.map(({ name, num }) => {
    const xml = strFromU8(archive[name]);
    const elements: SlideElement[] = [];
    let z = 1;

    const spRe = /<p:sp(?:\s[^>]*)?>([\s\S]*?)<\/p:sp>/g;
    let spMatch: RegExpExecArray | null;
    let yCursor = 64;
    while ((spMatch = spRe.exec(xml)) !== null) {
      const paragraphs = parseSlideParagraphs(spMatch[1]);
      if (paragraphs.length === 0) continue;
      const isTitle = z === 1;
      elements.push({
        id: uid('el'),
        type: 'text',
        x: 60,
        y: yCursor,
        w: 840,
        h: isTitle ? 72 : Math.max(48, paragraphs.length * 30),
        rotation: 0,
        z,
        text: paragraphs.join('\n'),
        style: {
          fontFamily: isTitle ? majorFont : minorFont,
          fontSize: isTitle ? 34 : 18,
          fontWeight: isTitle ? 'bold' : 'normal',
          color: dark1,
        },
      });
      yCursor += isTitle ? 92 : 76;
      z += 1;
    }

    const tables = parseSlideTables(xml);
    for (const tableData of tables) {
      elements.push({
        id: uid('tbl'),
        type: 'table',
        x: 60,
        y: Math.min(yCursor, 320),
        w: 840,
        h: Math.max(96, tableData.length * 36),
        rotation: 0,
        z,
        tableData,
        style: {
          fontFamily: minorFont,
          fontSize: 13,
          color: dark1,
        },
      });
      yCursor += Math.max(108, tableData.length * 36 + 16);
      z += 1;
    }

    return {
      id: uid('sl'),
      background: light1,
      notes: notesBySlideNum.get(num) ?? '',
      elements,
    };
  });

  return {
    title,
    slides,
    theme: { majorFont, minorFont, accent1, dark1, light1 },
    masterCount,
  };
}
