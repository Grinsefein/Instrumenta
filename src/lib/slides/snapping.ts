import type { SlideElement, SlideGuides } from '../types';
import { getElementAABB, type Rect } from './geometry';

export type SnapGuideKind = 'edge' | 'center' | 'ruler' | 'spacing';

export interface SnapGuideLine {
  axis: 'x' | 'y';
  pos: number;
  kind: SnapGuideKind;
  /** Optional span along the perpendicular axis (for equal-spacing indicators). */
  from?: number;
  to?: number;
  /** Optional gap value in slide units for equal-spacing guides. */
  gap?: number;
}

export interface SnapResult {
  dx: number;
  dy: number;
  guides: SnapGuideLine[];
}

export interface SnapTarget {
  pos: number;
  kind: Exclude<SnapGuideKind, 'spacing'>;
}

const SCREEN_SNAP_PX = 5;

function findClosestSnap(
  anchors: number[],
  targets: SnapTarget[],
  threshold: number,
): { delta: number; guide: SnapGuideLine } | null {
  let bestAbs = threshold + 1e-9;
  let bestDelta = 0;
  let bestGuide: SnapGuideLine | null = null;

  for (const a of anchors) {
    for (const t of targets) {
      const d = t.pos - a;
      const ad = Math.abs(d);
      if (ad < bestAbs) {
        bestAbs = ad;
        bestDelta = d;
        bestGuide = { axis: 'x', pos: t.pos, kind: t.kind };
      }
    }
  }
  return bestGuide ? { delta: bestDelta, guide: bestGuide } : null;
}

/**
 * Equal-spacing snap detection along one axis ('x' or 'y').
 * Looks for adjacent pairs of siblings with positive gap `G` and snaps the moving box
 * to continue that spacing interval on either side or centered in the middle.
 */
function findEqualSpacingSnap(
  movingStart: number,
  movingSize: number,
  movingCrossMid: number,
  siblingBoxes: Rect[],
  axis: 'x' | 'y',
  threshold: number,
): { delta: number; guides: SnapGuideLine[] } | null {
  if (siblingBoxes.length < 2) return null;

  const intervals = siblingBoxes
    .map((b) => ({
      start: axis === 'x' ? b.x : b.y,
      end: axis === 'x' ? b.x + b.w : b.y + b.h,
      crossStart: axis === 'x' ? b.y : b.x,
      crossEnd: axis === 'x' ? b.y + b.h : b.x + b.w,
    }))
    .sort((a, b) => a.start - b.start);

  let bestAbs = threshold + 1e-9;
  let bestResult: { delta: number; guides: SnapGuideLine[] } | null = null;

  for (let i = 0; i < intervals.length - 1; i++) {
    const a = intervals[i];
    const b = intervals[i + 1];
    const gap = b.start - a.end;
    if (gap <= 1) continue;

    // 1. Place moving box to the RIGHT of b with same gap: movingStart === b.end + gap
    const targetRight = b.end + gap;
    const dRight = targetRight - movingStart;
    if (Math.abs(dRight) < bestAbs) {
      bestAbs = Math.abs(dRight);
      bestResult = {
        delta: dRight,
        guides: [
          { axis, pos: a.end, kind: 'spacing', from: Math.min(a.crossStart, b.crossStart), to: Math.max(a.crossEnd, b.crossEnd), gap: Math.round(gap) },
          { axis, pos: b.end, kind: 'spacing', from: Math.min(b.crossStart, movingCrossMid - 20), to: Math.max(b.crossEnd, movingCrossMid + 20), gap: Math.round(gap) },
        ],
      };
    }

    // 2. Place moving box to the LEFT of a with same gap: movingStart + movingSize === a.start - gap
    const targetLeft = a.start - gap - movingSize;
    const dLeft = targetLeft - movingStart;
    if (Math.abs(dLeft) < bestAbs) {
      bestAbs = Math.abs(dLeft);
      bestResult = {
        delta: dLeft,
        guides: [
          { axis, pos: targetLeft + movingSize, kind: 'spacing', from: Math.min(a.crossStart, movingCrossMid - 20), to: Math.max(a.crossEnd, movingCrossMid + 20), gap: Math.round(gap) },
          { axis, pos: a.end, kind: 'spacing', from: Math.min(a.crossStart, b.crossStart), to: Math.max(a.crossEnd, b.crossEnd), gap: Math.round(gap) },
        ],
      };
    }

    // 3. Center moving box between a and b if it fits cleanly
    if (gap > movingSize + 2) {
      const equalHalfGap = (gap - movingSize) / 2;
      const targetMid = a.end + equalHalfGap;
      const dMid = targetMid - movingStart;
      if (Math.abs(dMid) < bestAbs) {
        bestAbs = Math.abs(dMid);
        bestResult = {
          delta: dMid,
          guides: [
            { axis, pos: a.end, kind: 'spacing', from: Math.min(a.crossStart, movingCrossMid - 20), to: Math.max(a.crossEnd, movingCrossMid + 20), gap: Math.round(equalHalfGap) },
            { axis, pos: targetMid + movingSize, kind: 'spacing', from: Math.min(b.crossStart, movingCrossMid - 20), to: Math.max(b.crossEnd, movingCrossMid + 20), gap: Math.round(equalHalfGap) },
          ],
        };
      }
    }
  }

  return bestResult;
}

/**
 * Computes snapping adjustments within 5px screen space (`5 / scale` slide units)
 * against slide edges/center, persistent ruler Guides, sibling edges/centers,
 * and equal-spacing intervals.
 */
export function computeSnap(options: {
  movingBox: Rect;
  siblings: SlideElement[];
  slideWidth: number;
  slideHeight: number;
  scale: number;
  rulerGuides?: SlideGuides;
  enabled?: boolean;
}): SnapResult {
  const {
    movingBox,
    siblings,
    slideWidth,
    slideHeight,
    scale,
    rulerGuides,
    enabled = true,
  } = options;

  if (!enabled) return { dx: 0, dy: 0, guides: [] };

  const safeScale = Math.max(0.1, scale);
  const threshold = SCREEN_SNAP_PX / safeScale;

  const xTargets: SnapTarget[] = [
    { pos: 0, kind: 'edge' },
    { pos: slideWidth / 2, kind: 'center' },
    { pos: slideWidth, kind: 'edge' },
  ];
  const yTargets: SnapTarget[] = [
    { pos: 0, kind: 'edge' },
    { pos: slideHeight / 2, kind: 'center' },
    { pos: slideHeight, kind: 'edge' },
  ];

  if (rulerGuides) {
    for (const gx of rulerGuides.x) xTargets.push({ pos: gx, kind: 'ruler' });
    for (const gy of rulerGuides.y) yTargets.push({ pos: gy, kind: 'ruler' });
  }

  const siblingAABBs = siblings.map((s) => getElementAABB(s));
  for (const b of siblingAABBs) {
    xTargets.push(
      { pos: b.x, kind: 'edge' },
      { pos: b.x + b.w / 2, kind: 'center' },
      { pos: b.x + b.w, kind: 'edge' },
    );
    yTargets.push(
      { pos: b.y, kind: 'edge' },
      { pos: b.y + b.h / 2, kind: 'center' },
      { pos: b.y + b.h, kind: 'edge' },
    );
  }

  const xAnchors = [movingBox.x, movingBox.x + movingBox.w / 2, movingBox.x + movingBox.w];
  const yAnchors = [movingBox.y, movingBox.y + movingBox.h / 2, movingBox.y + movingBox.h];

  const guides: SnapGuideLine[] = [];
  let dx = 0;
  let dy = 0;

  const xHit = findClosestSnap(xAnchors, xTargets, threshold);
  if (xHit) {
    dx = xHit.delta;
    guides.push({ ...xHit.guide, axis: 'x' });
  } else {
    const sx = findEqualSpacingSnap(
      movingBox.x,
      movingBox.w,
      movingBox.y + movingBox.h / 2,
      siblingAABBs,
      'x',
      threshold,
    );
    if (sx) {
      dx = sx.delta;
      guides.push(...sx.guides);
    }
  }

  const yHit = findClosestSnap(yAnchors, yTargets, threshold);
  if (yHit) {
    dy = yHit.delta;
    guides.push({ ...yHit.guide, axis: 'y' });
  } else {
    const sy = findEqualSpacingSnap(
      movingBox.y,
      movingBox.h,
      movingBox.x + movingBox.w / 2,
      siblingAABBs,
      'y',
      threshold,
    );
    if (sy) {
      dy = sy.delta;
      guides.push(...sy.guides);
    }
  }

  return { dx, dy, guides };
}
