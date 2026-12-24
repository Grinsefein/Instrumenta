import type { CropMaskShape, ImageCropConfig } from '../types.ts';
import { buildArrowPoints, buildCalloutPath } from './geometry.ts';

export const CROP_MASK_OPTIONS: { value: CropMaskShape; label: string }[] = [
  { value: 'none', label: 'None (Rectangle)' },
  { value: 'rounded', label: 'Rounded rectangle' },
  { value: 'ellipse', label: 'Oval / Circle' },
  { value: 'triangle', label: 'Triangle' },
  { value: 'diamond', label: 'Diamond' },
  { value: 'hexagon', label: 'Hexagon' },
  { value: 'star', label: 'Star' },
  { value: 'arrow', label: 'Arrow' },
  { value: 'callout', label: 'Callout' },
];

export function normalizeCrop(crop?: ImageCropConfig): Required<ImageCropConfig> {
  return {
    top: Math.max(0, Math.min(0.45, crop?.top ?? 0)),
    right: Math.max(0, Math.min(0.45, crop?.right ?? 0)),
    bottom: Math.max(0, Math.min(0.45, crop?.bottom ?? 0)),
    left: Math.max(0, Math.min(0.45, crop?.left ?? 0)),
    shape: crop?.shape ?? 'none',
  };
}

/**
 * Generates an SVG clip-path inner shape element string for a width×height box.
 */
export function buildMaskClipShapeSvg(shape: CropMaskShape | undefined, w: number, h: number, radius = 12): string {
  switch (shape) {
    case 'rounded':
      return `<rect x="0" y="0" width="${w}" height="${h}" rx="${Math.min(radius, Math.min(w, h) / 4)}"/>`;
    case 'ellipse':
      return `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2}" ry="${h / 2}"/>`;
    case 'triangle':
      return `<polygon points="${w / 2},0 ${w},${h} 0,${h}"/>`;
    case 'diamond':
      return `<polygon points="${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}"/>`;
    case 'hexagon':
      return `<polygon points="${w * 0.25},0 ${w * 0.75},0 ${w},${h / 2} ${w * 0.75},${h} ${w * 0.25},${h} 0,${h / 2}"/>`;
    case 'star': {
      const pts: string[] = [];
      const cx = w / 2;
      const cy = h / 2;
      for (let i = 0; i < 10; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI) / 5;
        const rFrac = i % 2 === 0 ? 0.5 : 0.22;
        pts.push(`${(cx + Math.cos(ang) * w * rFrac).toFixed(1)},${(cy + Math.sin(ang) * h * rFrac).toFixed(1)}`);
      }
      return `<polygon points="${pts.join(' ')}"/>`;
    }
    case 'arrow':
      return `<polygon points="${buildArrowPoints(w, h, 0.35)}"/>`;
    case 'callout':
      return `<path d="${buildCalloutPath(w, h, 12, 0.25, 1.0)}"/>`;
    case 'rect':
    case 'none':
    default:
      return `<rect x="0" y="0" width="${w}" height="${h}"/>`;
  }
}

/**
 * Generates CSS `clip-path` property string for crisp live browser rendering of cropped images.
 */
export function buildCssMaskClipPath(shape: CropMaskShape | undefined, radius = 12): string | undefined {
  switch (shape) {
    case 'rounded':
      return `inset(0% round ${radius}px)`;
    case 'ellipse':
      return 'ellipse(50% 50% at 50% 50%)';
    case 'triangle':
      return 'polygon(50% 0%, 100% 100%, 0% 100%)';
    case 'diamond':
      return 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)';
    case 'hexagon':
      return 'polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)';
    case 'star':
      return 'polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)';
    case 'arrow':
      return 'polygon(0% 25%, 65% 25%, 65% 0%, 100% 50%, 65% 100%, 65% 75%, 0% 75%)';
    case 'callout':
      return 'polygon(0% 0%, 100% 0%, 100% 82%, 40% 82%, 22% 100%, 22% 82%, 0% 82%)';
    default:
      return undefined;
  }
}

/**
 * Computes CSS transform / sizing so an image element displays the cropped sub-region cleanly inside its box.
 */
export function getCroppedImageCss(crop?: ImageCropConfig): {
  width: string;
  height: string;
  left: string;
  top: string;
} {
  const c = normalizeCrop(crop);
  const visW = Math.max(0.1, 1 - c.left - c.right);
  const visH = Math.max(0.1, 1 - c.top - c.bottom);
  return {
    width: `${(100 / visW).toFixed(2)}%`,
    height: `${(100 / visH).toFixed(2)}%`,
    left: `${((-c.left / visW) * 100).toFixed(2)}%`,
    top: `${((-c.top / visH) * 100).toFixed(2)}%`,
  };
}
