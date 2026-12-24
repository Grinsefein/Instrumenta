import type { SlideElement, SlidePage } from '../types';
import { buildArrowPoints, buildCalloutPath, getArrowHeadRatio, getCalloutTailPoint, getShapeRadius } from './geometry';

export const SLIDE_THUMB_WIDTH = 960;
export const SLIDE_THUMB_HEIGHT = 540;

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeImageHref(raw: string): string {
  const trimmed = raw.trim();
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.href;
  } catch {
    // reject invalid URLs
  }
  return '';
}

function wrapTextLines(text: string, maxWidthPx: number, fontSize: number): string[] {
  const approxCharWidth = Math.max(4, fontSize * 0.54);
  const maxChars = Math.max(4, Math.floor(maxWidthPx / approxCharWidth));
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    if (!para) {
      out.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (candidate.length <= maxChars || !line) {
        line = candidate;
      } else {
        out.push(line);
        line = word;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

function renderElementSvg(el: SlideElement): string {
  const opacity = el.style.opacity ?? 1;
  const rot = el.rotation || 0;
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  const transformAttr = rot ? ` transform="rotate(${rot} ${cx} ${cy})"` : '';
  const opAttr = opacity < 1 ? ` opacity="${opacity}"` : '';

  let inner = '';

  if (el.type === 'shape') {
    const fill = escapeXml(el.style.fill ?? '#E2E8F0');
    const stroke = el.style.stroke ? ` stroke="${escapeXml(el.style.stroke)}"` : '';
    const sw = el.style.strokeWidth ?? 0;
    const swAttr = sw > 0 && el.style.stroke ? ` stroke-width="${sw}"` : '';

    if (el.shape === 'ellipse') {
      const rx = Math.max(1, el.w / 2 - sw);
      const ry = Math.max(1, el.h / 2 - sw);
      inner = `<ellipse cx="${el.w / 2}" cy="${el.h / 2}" rx="${rx}" ry="${ry}" fill="${fill}"${stroke}${swAttr}/>`;
    } else if (el.shape === 'triangle') {
      inner = `<polygon points="${el.w / 2},0 ${el.w},${el.h} 0,${el.h}" fill="${fill}"${stroke}${swAttr}/>`;
    } else if (el.shape === 'diamond') {
      inner = `<polygon points="${el.w / 2},0 ${el.w},${el.h / 2} ${el.w / 2},${el.h} 0,${el.h / 2}" fill="${fill}"${stroke}${swAttr}/>`;
    } else if (el.shape === 'arrow') {
      const pts = buildArrowPoints(el.w, el.h, getArrowHeadRatio(el));
      inner = `<polygon points="${pts}" fill="${fill}"${stroke}${swAttr}/>`;
    } else if (el.shape === 'callout') {
      const tail = getCalloutTailPoint(el);
      const d = buildCalloutPath(
        el.w,
        el.h,
        el.style.radius ?? 12,
        el.w > 0 ? tail.x / el.w : 0.25,
        el.h > 0 ? tail.y / el.h : 1.28,
      );
      inner = `<path d="${d}" fill="${fill}"${stroke}${swAttr}/>`;
    } else {
      const r = getShapeRadius(el);
      inner = `<rect x="0" y="0" width="${el.w}" height="${el.h}" rx="${r}" fill="${fill}"${stroke}${swAttr}/>`;
    }
    return `<g${transformAttr}${opAttr}><g transform="translate(${el.x} ${el.y})">${inner}</g></g>`;
  }

  if (el.type === 'line') {
    const stroke = escapeXml(el.style.stroke ?? '#1A73E8');
    const sw = el.style.strokeWidth ?? 2;
    const midY = Math.max(2, el.h / 2);
    return `<g${transformAttr}${opAttr}><line x1="${el.x}" y1="${el.y + midY}" x2="${el.x + el.w}" y2="${el.y + midY}" stroke="${stroke}" stroke-width="${sw}"/></g>`;
  }

  if (el.type === 'image' && el.src) {
    const safe = sanitizeImageHref(el.src);
    if (!safe) return '';
    const r = el.style.radius ?? 0;
    const clipId = `clip_${escapeXml(el.id.replace(/[^a-zA-Z0-9_-]/g, '_'))}`;
    const clipDef = r > 0 ? `<defs><clipPath id="${clipId}"><rect x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" rx="${r}"/></clipPath></defs>` : '';
    const clipAttr = r > 0 ? ` clip-path="url(#${clipId})"` : '';
    return `<g${transformAttr}${opAttr}>${clipDef}<image href="${escapeXml(safe)}" x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" preserveAspectRatio="xMidYMid slice"${clipAttr}/></g>`;
  }

  if (el.type === 'table' && el.tableData && el.tableData.length > 0) {
    const rows = el.tableData.length;
    const cols = Math.max(1, el.tableData[0].length);
    const cellW = el.w / cols;
    const cellH = el.h / rows;
    const borderColor = escapeXml(el.style.stroke ?? '#CBD5E1');
    const textColor = escapeXml(el.style.color ?? '#0F172A');
    const fontSize = el.style.fontSize ?? 14;
    const cells: string[] = [];
    el.tableData.forEach((row, ri) => {
      row.forEach((val, ci) => {
        const cx0 = ci * cellW;
        const cy0 = ri * cellH;
        const bg = ri === 0 ? '#F8FAFD' : '#FFFFFF';
        const weight = ri === 0 ? ' font-weight="600"' : '';
        cells.push(
          `<rect x="${cx0}" y="${cy0}" width="${cellW}" height="${cellH}" fill="${bg}" stroke="${borderColor}" stroke-width="${el.style.strokeWidth ?? 1}"/>`,
          `<text x="${cx0 + 6}" y="${cy0 + cellH / 2 + fontSize * 0.35}" font-family="DM Sans, sans-serif" font-size="${fontSize}" fill="${textColor}"${weight}>${escapeXml(val.slice(0, 28))}</text>`,
        );
      });
    });
    return `<g${transformAttr}${opAttr}><g transform="translate(${el.x} ${el.y})">${cells.join('')}</g></g>`;
  }

  if (el.type === 'text' && el.text) {
    const fontSize = el.style.fontSize ?? 20;
    const lineHeightPx = fontSize * (el.style.lineHeight ?? 1.4);
    const pad = el.style.padding ?? 4;
    const color = escapeXml(el.style.color ?? '#0F172A');
    const family = escapeXml(el.style.fontFamily ?? 'DM Sans');
    const weight = el.style.fontWeight === 'bold' ? '700' : el.style.fontWeight === 'semibold' ? '600' : '400';
    const fontStyle = el.style.fontStyle ?? 'normal';
    const align = el.style.textAlign ?? 'left';
    const anchor = align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start';
    const textX = align === 'center' ? el.w / 2 : align === 'right' ? el.w - pad : pad;
    const maxLines = Math.max(1, Math.floor((el.h - pad) / lineHeightPx) + 1);
    const lines = wrapTextLines(el.text, Math.max(20, el.w - pad * 2), fontSize).slice(0, maxLines);

    const clipId = `tclip_${escapeXml(el.id.replace(/[^a-zA-Z0-9_-]/g, '_'))}`;
    const tspans = lines
      .map((line, i) => `<tspan x="${textX}" y="${pad + fontSize + i * lineHeightPx}">${escapeXml(line)}</tspan>`)
      .join('');
    return `<g${transformAttr}${opAttr}><defs><clipPath id="${clipId}"><rect x="0" y="0" width="${el.w}" height="${el.h}"/></clipPath></defs><g transform="translate(${el.x} ${el.y})" clip-path="url(#${clipId})"><text font-family="${family}, sans-serif" font-size="${fontSize}" font-weight="${weight}" font-style="${fontStyle}" fill="${color}" text-anchor="${anchor}">${tspans}</text></g></g>`;
  }

  return '';
}

/**
 * Computes a fast deterministic signature for a slide snapshot cache key.
 */
export function computeSlideSignature(
  slide: SlidePage,
  themeBackground: string,
  slideNumber?: number,
  showSlideNumber = false,
): string {
  const bg = slide.background ?? themeBackground;
  const numPart = showSlideNumber && typeof slideNumber === 'number' ? String(slideNumber) : '';
  const elPart = slide.elements
    .map(
      (e) =>
        `${e.id}|${e.type}|${e.shape ?? ''}|${Math.round(e.x)},${Math.round(e.y)},${Math.round(e.w)},${Math.round(e.h)}|${e.rotation}|${e.z}|${e.text ?? ''}|${e.src ? e.src.length : ''}|${e.tableData ? JSON.stringify(e.tableData) : ''}|${JSON.stringify(e.style)}`,
    )
    .join(';');
  return `${bg}#${numPart}#${elPart}`;
}

/**
 * Renders a SlidePage into a standalone crisp SVG string.
 */
export function renderSlideToSvgString(
  slide: SlidePage,
  themeBackground: string,
  options?: { slideNumber?: number; showSlideNumber?: boolean },
): string {
  const bg = escapeXml(slide.background ?? themeBackground);
  const sorted = [...slide.elements].sort((a, b) => a.z - b.z);
  const body = sorted.map(renderElementSvg).join('');
  const numBadge =
    options?.showSlideNumber && typeof options.slideNumber === 'number'
      ? `<text x="${SLIDE_THUMB_WIDTH - 16}" y="${SLIDE_THUMB_HEIGHT - 12}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="14" fill="#5F6368" opacity="0.8">${options.slideNumber}</text>`
      : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SLIDE_THUMB_WIDTH} ${SLIDE_THUMB_HEIGHT}" width="${SLIDE_THUMB_WIDTH}" height="${SLIDE_THUMB_HEIGHT}"><rect x="0" y="0" width="${SLIDE_THUMB_WIDTH}" height="${SLIDE_THUMB_HEIGHT}" fill="${bg}"/>${body}${numBadge}</svg>`;
}

/**
 * Encodes a SlidePage SVG snapshot as an `image/svg+xml` data URI for cached filmstrip / grid thumbnails.
 */
export function renderSlideToSvgDataUrl(
  slide: SlidePage,
  themeBackground: string,
  options?: { slideNumber?: number; showSlideNumber?: boolean },
): string {
  const svg = renderSlideToSvgString(slide, themeBackground, options);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
