import type { SlideElement, SlidePage, SlideThemeBundle } from '../types.ts';
import {
  buildArrowPoints,
  buildCalloutPath,
  getArrowHeadRatio,
  getCalloutTailPoint,
  getShapeRadius,
} from './geometry.ts';
import { buildArrowheadPoints, resolveConnector } from './connectors.ts';
import { buildMaskClipShapeSvg, normalizeCrop } from './cropMask.ts';
import { computeFittedFontSize } from './textFit.ts';
import { resolveSlideElements } from './themeCascade.ts';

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
  if (/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return trimmed;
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

function buildShadowFilterDef(el: SlideElement, safeId: string): { def: string; attr: string } {
  const ds = el.style.dropShadow;
  if (!ds?.enabled) return { def: '', attr: '' };
  const rad = ((ds.angle ?? 45) * Math.PI) / 180;
  const dx = Math.cos(rad) * (ds.distance ?? 4);
  const dy = Math.sin(rad) * (ds.distance ?? 4);
  const std = Math.max(0.5, (ds.blur ?? 8) / 2);
  const fid = `sh_${safeId}`;
  return {
    def: `<filter id="${fid}" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="${dx.toFixed(1)}" dy="${dy.toFixed(1)}" stdDeviation="${std.toFixed(1)}" flood-color="${escapeXml(ds.color || '#0F172A')}" flood-opacity="${(ds.opacity ?? 0.28).toFixed(2)}"/></filter>`,
    attr: ` filter="url(#${fid})"`,
  };
}

function renderChartSvg(el: SlideElement, safeId: string): string {
  const data = el.chartData;
  if (!data || data.series.length === 0) return '';
  const w = el.w;
  const h = el.h;
  const padL = 46;
  const padR = 16;
  const padT = 34;
  const padB = 30;
  const plotW = Math.max(20, w - padL - padR);
  const plotH = Math.max(20, h - padT - padB);
  const color = escapeXml(data.color || '#1A73E8');
  const title = `<text x="14" y="22" font-family="Plus Jakarta Sans, sans-serif" font-size="14" font-weight="600" fill="#0F172A">${escapeXml(data.title)}</text>`;
  const bg = `<rect x="0" y="0" width="${w}" height="${h}" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>`;
  const palette = ['#1A73E8', '#0F9D58', '#F4B400', '#EA4335', '#7C3AED', '#0D9488'];

  if (data.type === 'pie') {
    const total = data.series.reduce((s, d) => s + Math.max(0, d.value), 0) || 1;
    const cx = Math.min(w * 0.35, h * 0.5 + 10);
    const cy = padT + plotH / 2;
    const r = Math.max(16, Math.min(plotW * 0.32, plotH * 0.44));
    let ang = -Math.PI / 2;
    const slices = data.series.map((d, i) => {
      const frac = Math.max(0, d.value) / total;
      const a0 = ang;
      ang += frac * Math.PI * 2;
      const a1 = ang;
      const x1 = cx + r * Math.cos(a0);
      const y1 = cy + r * Math.sin(a0);
      const x2 = cx + r * Math.cos(a1);
      const y2 = cy + r * Math.sin(a1);
      const path =
        frac >= 0.999
          ? `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${r * 2} 0 a ${r} ${r} 0 1 0 -${r * 2} 0`
          : `M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${frac > 0.5 ? 1 : 0} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
      return `<path d="${path}" fill="${palette[i % palette.length]}" stroke="#FFFFFF" stroke-width="1.5"/>`;
    });
    const legend = data.series.slice(0, 6).map((d, i) => {
      const ly = padT + 14 + i * 20;
      const lx = cx + r + 24;
      const pct = Math.round((Math.max(0, d.value) / total) * 100);
      return `<rect x="${lx}" y="${ly - 9}" width="10" height="10" rx="2" fill="${palette[i % palette.length]}"/><text x="${lx + 16}" y="${ly}" font-family="DM Sans, sans-serif" font-size="11" fill="#334155">${escapeXml(d.label.slice(0, 14))} (${pct}%)</text>`;
    });
    return `<g id="chart_${safeId}">${bg}${title}${slices.join('')}${legend.join('')}</g>`;
  }

  const maxVal = Math.max(1, ...data.series.map((d) => Math.max(0, d.value)));
  const stepX = plotW / Math.max(1, data.series.length);
  const grid = [0, 0.5, 1]
    .map((t) => {
      const y = padT + plotH - t * plotH;
      const lbl = Math.round(maxVal * t);
      return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="#E2E8F0" stroke-width="1"/><text x="${padL - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="10" fill="#64748B">${lbl}</text>`;
    })
    .join('');

  let seriesSvg = '';
  if (data.type === 'bar') {
    seriesSvg = data.series
      .map((d, i) => {
        const bw = Math.max(8, Math.min(44, stepX * 0.6));
        const bh = Math.max(1, (Math.max(0, d.value) / maxVal) * plotH);
        const bx = padL + i * stepX + (stepX - bw) / 2;
        const by = padT + plotH - bh;
        return `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${color}"/>`;
      })
      .join('');
  } else {
    const pts = data.series.map((d, i) => ({
      x: padL + (i / Math.max(1, data.series.length - 1)) * plotW,
      y: padT + plotH - (Math.max(0, d.value) / maxVal) * plotH,
    }));
    const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    if (data.type === 'area') {
      const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${padT + plotH} L ${pts[0].x.toFixed(1)} ${padT + plotH} Z`;
      seriesSvg += `<path d="${areaD}" fill="${color}" fill-opacity="0.18"/>`;
    }
    if (data.type !== 'scatter') {
      seriesSvg += `<path d="${lineD}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>`;
    }
    seriesSvg += pts.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5" fill="${color}" stroke="#FFFFFF" stroke-width="1.5"/>`).join('');
  }

  const xLabels = data.series
    .map((d, i) => {
      const lx =
        data.type === 'bar'
          ? padL + i * stepX + stepX / 2
          : padL + (i / Math.max(1, data.series.length - 1)) * plotW;
      return `<text x="${lx.toFixed(1)}" y="${h - 10}" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="10" fill="#475569">${escapeXml(d.label.slice(0, 10))}</text>`;
    })
    .join('');

  return `<g id="chart_${safeId}">${bg}${title}${grid}${seriesSvg}${xLabels}</g>`;
}

function renderElementSvg(el: SlideElement, allElements: SlideElement[]): string {
  const safeId = escapeXml(el.id.replace(/[^a-zA-Z0-9_-]/g, '_'));
  const opacity = el.style.opacity ?? 1;
  const rot = el.rotation || 0;
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  const flipSx = el.style.flipH ? -1 : 1;
  const flipSy = el.style.flipV ? -1 : 1;
  const flipPart = el.style.flipH || el.style.flipV ? ` translate(${cx} ${cy}) scale(${flipSx} ${flipSy}) translate(${-cx} ${-cy})` : '';
  const rotPart = rot ? ` rotate(${rot} ${cx} ${cy})` : '';
  const transformAttr = rotPart || flipPart ? ` transform="${(rotPart + flipPart).trim()}"` : '';
  const opAttr = opacity < 1 ? ` opacity="${opacity}"` : '';
  const { def: shDef, attr: shAttr } = buildShadowFilterDef(el, safeId);

  if (el.type === 'connector') {
    const resolved = resolveConnector(el, allElements);
    const stroke = escapeXml(el.style.stroke ?? '#334155');
    const sw = el.style.strokeWidth ?? 2;
    const pts = resolved.points;
    let markers = '';
    if (el.connector?.endArrow === 'arrow' && pts.length >= 2) {
      markers += `<polygon points="${buildArrowheadPoints(pts[pts.length - 2], pts[pts.length - 1], Math.max(8, sw * 3.5))}" fill="${stroke}"/>`;
    } else if (el.connector?.endArrow === 'dot' && pts.length >= 1) {
      markers += `<circle cx="${resolved.end.x}" cy="${resolved.end.y}" r="${Math.max(4, sw * 1.8)}" fill="${stroke}"/>`;
    }
    if (el.connector?.startArrow === 'arrow' && pts.length >= 2) {
      markers += `<polygon points="${buildArrowheadPoints(pts[1], pts[0], Math.max(8, sw * 3.5))}" fill="${stroke}"/>`;
    } else if (el.connector?.startArrow === 'dot' && pts.length >= 1) {
      markers += `<circle cx="${resolved.start.x}" cy="${resolved.start.y}" r="${Math.max(4, sw * 1.8)}" fill="${stroke}"/>`;
    }
    return `<g${opAttr}${shAttr}>${shDef ? `<defs>${shDef}</defs>` : ''}<path d="${resolved.path}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>${markers}</g>`;
  }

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
    return `<g${transformAttr}${opAttr}${shAttr}>${shDef ? `<defs>${shDef}</defs>` : ''}<g transform="translate(${el.x} ${el.y})">${inner}</g></g>`;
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
    const crop = normalizeCrop(el.crop);
    const r = el.style.radius ?? 0;
    const clipId = `clip_${safeId}`;
    const maskShape =
      crop.shape && crop.shape !== 'none'
        ? buildMaskClipShapeSvg(crop.shape, el.w, el.h, r || 12)
        : `<rect x="0" y="0" width="${el.w}" height="${el.h}" rx="${r}"/>`;
    const visW = Math.max(0.1, 1 - crop.left - crop.right);
    const visH = Math.max(0.1, 1 - crop.top - crop.bottom);
    const imgW = el.w / visW;
    const imgH = el.h / visH;
    const imgX = -(crop.left / visW) * el.w;
    const imgY = -(crop.top / visH) * el.h;
    const hasClip = r > 0 || (crop.shape && crop.shape !== 'none') || crop.left > 0 || crop.top > 0 || crop.right > 0 || crop.bottom > 0;
    const defs = `<defs>${shDef}${hasClip ? `<clipPath id="${clipId}">${maskShape}</clipPath>` : ''}</defs>`;
    const clipAttr = hasClip ? ` clip-path="url(#${clipId})"` : '';
    return `<g${transformAttr}${opAttr}${shAttr}>${defs}<g transform="translate(${el.x} ${el.y})"${clipAttr}><image href="${escapeXml(safe)}" x="${imgX.toFixed(1)}" y="${imgY.toFixed(1)}" width="${imgW.toFixed(1)}" height="${imgH.toFixed(1)}" preserveAspectRatio="xMidYMid slice"/></g></g>`;
  }

  if (el.type === 'chart') {
    return `<g${transformAttr}${opAttr}${shAttr}>${shDef ? `<defs>${shDef}</defs>` : ''}<g transform="translate(${el.x} ${el.y})">${renderChartSvg(el, safeId)}</g></g>`;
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
    return `<g${transformAttr}${opAttr}${shAttr}>${shDef ? `<defs>${shDef}</defs>` : ''}<g transform="translate(${el.x} ${el.y})">${cells.join('')}</g></g>`;
  }

  if (el.type === 'wordart' && el.text) {
    const gradId = `wg_${safeId}`;
    const from = escapeXml(el.style.gradientFrom ?? el.style.color ?? '#1A73E8');
    const to = escapeXml(el.style.gradientTo ?? '#7C3AED');
    const angle = el.style.gradientAngle ?? 20;
    const rad = (angle * Math.PI) / 180;
    const x2 = Math.round(50 + Math.cos(rad) * 50);
    const y2 = Math.round(50 + Math.sin(rad) * 50);
    const fontSize = el.style.fontSize ?? 58;
    const family = escapeXml(el.style.fontFamily ?? 'Plus Jakarta Sans');
    const strokeAttr = el.style.textStroke
      ? ` stroke="${escapeXml(el.style.textStroke)}" stroke-width="${el.style.textStrokeWidth ?? 1.5}" paint-order="stroke"`
      : '';
    return `<g${transformAttr}${opAttr}${shAttr}><defs>${shDef}<linearGradient id="${gradId}" x1="0%" y1="0%" x2="${x2}%" y2="${y2}%"><stop offset="0%" stop-color="${from}"/><stop offset="100%" stop-color="${to}"/></linearGradient></defs><text x="${cx}" y="${cy + fontSize * 0.32}" font-family="${family}, sans-serif" font-size="${fontSize}" font-weight="800" text-anchor="middle" fill="url(#${gradId})"${strokeAttr}>${escapeXml(el.text)}</text></g>`;
  }

  if (el.type === 'text' && el.text) {
    const baseFontSize = el.style.fontSize ?? 20;
    const lhRatio = el.style.lineHeight ?? 1.4;
    const pad = el.style.padding ?? 4;
    const fontSize =
      el.style.autofit === 'shrink'
        ? computeFittedFontSize({
            text: el.text,
            boxWidth: el.w,
            boxHeight: el.h,
            baseFontSize,
            lineHeight: lhRatio,
            padding: pad,
          })
        : baseFontSize;
    const lineHeightPx = fontSize * lhRatio;
    const color = escapeXml(el.style.color ?? '#0F172A');
    const family = escapeXml(el.style.fontFamily ?? 'DM Sans');
    const weight = el.style.fontWeight === 'bold' ? '700' : el.style.fontWeight === 'semibold' ? '600' : '400';
    const fontStyle = el.style.fontStyle ?? 'normal';
    const align = el.style.textAlign ?? 'left';
    const anchor = align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start';
    const textX = align === 'center' ? el.w / 2 : align === 'right' ? el.w - pad : pad;
    const maxLines = Math.max(1, Math.floor((el.h - pad) / lineHeightPx) + 1);
    const lines = wrapTextLines(el.text, Math.max(20, el.w - pad * 2), fontSize).slice(0, maxLines);

    const clipId = `tclip_${safeId}`;
    const tspans = lines
      .map((line, i) => `<tspan x="${textX}" y="${pad + fontSize + i * lineHeightPx}">${escapeXml(line)}</tspan>`)
      .join('');
    return `<g${transformAttr}${opAttr}${shAttr}><defs>${shDef}<clipPath id="${clipId}"><rect x="0" y="0" width="${el.w}" height="${el.h}"/></clipPath></defs><g transform="translate(${el.x} ${el.y})" clip-path="url(#${clipId})"><text font-family="${family}, sans-serif" font-size="${fontSize}" font-weight="${weight}" font-style="${fontStyle}" fill="${color}" text-anchor="${anchor}">${tspans}</text></g></g>`;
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
  themeBundle?: SlideThemeBundle,
): string {
  const bg = slide.background ?? themeBackground;
  const bundleSig = themeBundle
    ? `${themeBundle.themeId}|${JSON.stringify(themeBundle.theme.colors ?? {})}|${themeBundle.master.background ?? ''}|${themeBundle.master.backgroundToken ?? ''}|${themeBundle.master.fontMajor ?? ''}|${themeBundle.master.fontMinor ?? ''}|${themeBundle.master.footerText ?? ''}|${themeBundle.master.logo ? themeBundle.master.logo.src.length : ''}`
    : '';
  const numPart = showSlideNumber && typeof slideNumber === 'number' ? String(slideNumber) : '';
  const elPart = slide.elements
    .map(
      (e) =>
        `${e.id}|${e.type}|${e.shape ?? ''}|${e.placeholderId ?? ''}|${Math.round(e.x)},${Math.round(e.y)},${Math.round(e.w)},${Math.round(e.h)}|${e.rotation}|${e.z}|${e.text ?? ''}|${e.src ? e.src.length : ''}|${e.crop ? JSON.stringify(e.crop) : ''}|${e.connector ? JSON.stringify(e.connector) : ''}|${e.chartData ? JSON.stringify(e.chartData) : ''}|${e.tableData ? JSON.stringify(e.tableData) : ''}|${JSON.stringify(e.style)}`,
    )
    .join(';');
  return `${bg}#${bundleSig}#${numPart}#${elPart}`;
}

/**
 * Renders a SlidePage into a standalone crisp SVG string.
 * Supports optional 3-tier `themeBundle` for full Master/Layout/Token cascading.
 */
export function renderSlideToSvgString(
  slide: SlidePage,
  themeBackground: string,
  options?: { slideNumber?: number; showSlideNumber?: boolean; themeBundle?: SlideThemeBundle },
): string {
  let bgHex = slide.background ?? themeBackground;
  let elementsToRender: SlideElement[];

  if (options?.themeBundle) {
    const resolved = resolveSlideElements(slide, options.themeBundle, {
      slideNumber: options.slideNumber,
      showSlideNumber: options.showSlideNumber,
      includeMaster: true,
    });
    bgHex = resolved.background;
    elementsToRender = resolved.allElements;
  } else {
    elementsToRender = slide.elements;
  }

  const bg = escapeXml(bgHex);
  const sorted = [...elementsToRender].sort((a, b) => a.z - b.z);
  const body = sorted.map((el) => renderElementSvg(el, elementsToRender)).join('');
  const showNum = options?.showSlideNumber || options?.themeBundle?.master.showSlideNumber;
  const numBadge =
    showNum && typeof options?.slideNumber === 'number'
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
  options?: { slideNumber?: number; showSlideNumber?: boolean; themeBundle?: SlideThemeBundle },
): string {
  const svg = renderSlideToSvgString(slide, themeBackground, options);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
