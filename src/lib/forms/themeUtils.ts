import { sanitizeUrl } from '../security/sanitize.ts';
import type { FormFontFamily } from './types.ts';

/** Allow only safe image URLs or raster base64 data URIs (excludes SVG to avoid script vectors). */
export function sanitizeMediaSrc(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 2_800_000) return null;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    return trimmed.slice(0, 1000);
  }
  const safe = sanitizeUrl(trimmed);
  if (safe !== '#' && /^https?:\/\//i.test(safe)) {
    return safe.slice(0, 1000);
  }
  return null;
}

/** Convert YouTube / Vimeo URLs into safe embed URLs; returns null for unsupported hosts. */
export function toSafeVideoEmbedUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (/^[A-Za-z0-9_-]{6,20}$/.test(id)) return `https://www.youtube.com/embed/${id}`;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const v = u.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{6,20}$/.test(v)) return `https://www.youtube.com/embed/${v}`;
      const embedMatch = /^\/(?:embed|shorts)\/([A-Za-z0-9_-]{6,20})/.exec(u.pathname);
      if (embedMatch) return `https://www.youtube.com/embed/${embedMatch[1]}`;
    }
    if (host === 'vimeo.com') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (/^\d{4,14}$/.test(id)) return `https://player.vimeo.com/video/${id}`;
    }
    if (host === 'player.vimeo.com' && /^\/video\/\d{4,14}/.test(u.pathname)) {
      return `https://player.vimeo.com${u.pathname}`;
    }
    return null;
  } catch {
    return null;
  }
}

export function mixHexWithWhite(hex: string, ratio: number): string {
  const clean = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return '#F0EBF8';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const mix = (c: number) => Math.max(0, Math.min(255, Math.round(c * ratio + 255 * (1 - ratio))));
  return `#${mix(r).toString(16).padStart(2, '0')}${mix(g).toString(16).padStart(2, '0')}${mix(b).toString(16).padStart(2, '0')}`.toUpperCase();
}

/** Auto-compute 4 harmonious Background Tint shades from any primary accent hex. */
export function deriveBackgroundTints(primaryHex: string): { label: string; value: string }[] {
  return [
    { label: 'Light', value: mixHexWithWhite(primaryHex, 0.08) },
    { label: 'Medium', value: mixHexWithWhite(primaryHex, 0.14) },
    { label: 'Rich', value: mixHexWithWhite(primaryHex, 0.22) },
    { label: 'Neutral', value: '#F6F6F8' },
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

/**
 * Extract up to 5 dominant accent-friendly hex colors from an image URL or data URI
 * via offscreen canvas sampling (runs fully client-side).
 */
export async function extractPaletteFromImage(src: string): Promise<string[]> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return [];
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve([]);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        const buckets = new Map<string, { r: number; g: number; b: number; count: number; score: number }>();

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 180) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          // Skip near-white and near-black pixels so suggestions work well as button/accent colors
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          if (luma > 235 || luma < 25) continue;
          const sat = max === 0 ? 0 : (max - min) / max;
          const qr = Math.round(r / 32) * 32;
          const qg = Math.round(g / 32) * 32;
          const qb = Math.round(b / 32) * 32;
          const key = `${qr},${qg},${qb}`;
          const prev = buckets.get(key) ?? { r: 0, g: 0, b: 0, count: 0, score: 0 };
          prev.r += r;
          prev.g += g;
          prev.b += b;
          prev.count += 1;
          prev.score += 1 + sat * 2.5;
          buckets.set(key, prev);
        }

        const ranked = Array.from(buckets.values())
          .sort((a, b) => b.score - a.score)
          .map((item) => rgbToHex(item.r / item.count, item.g / item.count, item.b / item.count));

        // Deduplicate very close colors
        const chosen: string[] = [];
        for (const hex of ranked) {
          const r1 = parseInt(hex.slice(1, 3), 16);
          const g1 = parseInt(hex.slice(3, 5), 16);
          const b1 = parseInt(hex.slice(5, 7), 16);
          const tooClose = chosen.some((other) => {
            const r2 = parseInt(other.slice(1, 3), 16);
            const g2 = parseInt(other.slice(3, 5), 16);
            const b2 = parseInt(other.slice(5, 7), 16);
            return Math.hypot(r1 - r2, g1 - g2, b1 - b2) < 42;
          });
          if (!tooClose) {
            chosen.push(hex);
            if (chosen.length >= 5) break;
          }
        }
        resolve(chosen);
      } catch {
        resolve([]);
      }
    };
    img.onerror = () => resolve([]);
    img.src = src;
  });
}

export function fontFamilyCss(font: FormFontFamily | undefined): string {
  switch (font) {
    case 'serif':
      return "'Lora', Georgia, serif";
    case 'display':
      return "'Plus Jakarta Sans', 'DM Sans', system-ui, sans-serif";
    case 'mono':
      return "'JetBrains Mono', ui-monospace, monospace";
    default:
      return "'DM Sans', system-ui, sans-serif";
  }
}

export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildEmbedIframeHtml(url: string, width: number, height: number, title: string): string {
  const safeW = Math.max(200, Math.min(2400, Math.round(Number(width) || 640)));
  const safeH = Math.max(200, Math.min(3200, Math.round(Number(height) || 820)));
  const safeUrl = sanitizeUrl(url);
  const finalSrc = safeUrl === '#' ? '' : safeUrl;
  return `<iframe src="${escapeHtmlAttr(finalSrc)}" width="${safeW}" height="${safeH}" frameborder="0" marginheight="0" marginwidth="0" title="${escapeHtmlAttr(title || 'Form')}">Loading…</iframe>`;
}
