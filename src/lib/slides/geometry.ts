import type { SlideElement } from '../types';

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;

export function rotateVector(vx: number, vy: number, rad: number): Point {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: vx * c - vy * s, y: vx * s + vy * c };
}

export function localToWorld(lx: number, ly: number, cx: number, cy: number, rad: number): Point {
  const r = rotateVector(lx, ly, rad);
  return { x: cx + r.x, y: cy + r.y };
}

export function worldToLocal(dx: number, dy: number, rad: number): Point {
  return rotateVector(dx, dy, -rad);
}

/**
 * Returns the 4 world-space corners of a rotated element (TL, TR, BR, BL).
 */
export function getElementOBBCorners(el: Pick<SlideElement, 'x' | 'y' | 'w' | 'h' | 'rotation'>): [Point, Point, Point, Point] {
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  const hw = el.w / 2;
  const hh = el.h / 2;
  const rad = (el.rotation || 0) * DEG_TO_RAD;
  return [
    localToWorld(-hw, -hh, cx, cy, rad),
    localToWorld(hw, -hh, cx, cy, rad),
    localToWorld(hw, hh, cx, cy, rad),
    localToWorld(-hw, hh, cx, cy, rad),
  ];
}

/**
 * Computes the axis-aligned bounding box enclosing a rotated element.
 */
export function getElementAABB(el: Pick<SlideElement, 'x' | 'y' | 'w' | 'h' | 'rotation'>): Rect {
  if (!el.rotation) {
    return { x: el.x, y: el.y, w: el.w, h: el.h };
  }
  const corners = getElementOBBCorners(el);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of corners) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/**
 * Local-space anchor sign opposite to the dragged resize handle.
 * Returns -1, 0, or +1 for each axis.
 */
export function getAnchorSigns(handle: ResizeHandle): { ax: number; ay: number } {
  const ax = handle.includes('e') ? -1 : handle.includes('w') ? 1 : 0;
  const ay = handle.includes('s') ? -1 : handle.includes('n') ? 1 : 0;
  return { ax, ay };
}

/**
 * Oriented Bounding Box (OBB) resize.
 *
 * Projects the world pointer delta into the element's unrotated local space (-angle),
 * computes new (w, h) respecting minimum bounds and optional Shift aspect lock,
 * then pins the opposite anchor point in world space so rotated shapes NEVER drift.
 */
export function computeOBBResize(options: {
  orig: Rect;
  rotationDeg: number;
  handle: ResizeHandle;
  worldDx: number;
  worldDy: number;
  lockAspect?: boolean;
  minW?: number;
  minH?: number;
}): Rect {
  const {
    orig,
    rotationDeg,
    handle,
    worldDx,
    worldDy,
    lockAspect = false,
    minW = 24,
    minH = 16,
  } = options;

  const rad = rotationDeg * DEG_TO_RAD;
  const origCx = orig.x + orig.w / 2;
  const origCy = orig.y + orig.h / 2;

  const { ax, ay } = getAnchorSigns(handle);

  // World position of the fixed anchor opposite the dragged handle
  const anchorWorld = localToWorld(ax * (orig.w / 2), ay * (orig.h / 2), origCx, origCy, rad);

  // Project pointer delta into element's local unrotated space
  const localDelta = worldToLocal(worldDx, worldDy, rad);

  let nextW = orig.w;
  let nextH = orig.h;

  if (handle.includes('e')) nextW = orig.w + localDelta.x;
  else if (handle.includes('w')) nextW = orig.w - localDelta.x;

  if (handle.includes('s')) nextH = orig.h + localDelta.y;
  else if (handle.includes('n')) nextH = orig.h - localDelta.y;

  const isCorner = (handle.includes('n') || handle.includes('s')) && (handle.includes('e') || handle.includes('w'));

  if (lockAspect && isCorner && orig.w > 0 && orig.h > 0) {
    const aspect = orig.w / orig.h;
    const scaleX = nextW / orig.w;
    const scaleY = nextH / orig.h;
    // Choose the axis with larger absolute deviation from 1 so dragging feels natural
    if (Math.abs(scaleX - 1) >= Math.abs(scaleY - 1)) {
      nextW = Math.max(minW, nextW);
      nextH = nextW / aspect;
      if (nextH < minH) {
        nextH = minH;
        nextW = nextH * aspect;
      }
    } else {
      nextH = Math.max(minH, nextH);
      nextW = nextH * aspect;
      if (nextW < minW) {
        nextW = minW;
        nextH = nextW / aspect;
      }
    }
  } else {
    nextW = Math.max(minW, nextW);
    nextH = Math.max(minH, nextH);
  }

  // Recompute center such that the opposite anchor stays pinned at anchorWorld
  const newAnchorLocalOffset = rotateVector(ax * (nextW / 2), ay * (nextH / 2), rad);
  const newCx = anchorWorld.x - newAnchorLocalOffset.x;
  const newCy = anchorWorld.y - newAnchorLocalOffset.y;

  return {
    x: newCx - nextW / 2,
    y: newCy - nextH / 2,
    w: nextW,
    h: nextH,
  };
}

/**
 * Normalizes an angle in degrees to (-180, 180].
 */
export function normalizeAngleDeg(deg: number): number {
  let a = deg % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return a;
}

/**
 * True vector rotation around element center using atan2.
 * Supports Shift snapping to 15° increments.
 */
export function computeVectorRotation(options: {
  origRotationDeg: number;
  startPointerAngleRad: number;
  centerClientX: number;
  centerClientY: number;
  pointerClientX: number;
  pointerClientY: number;
  snap15?: boolean;
}): number {
  const {
    origRotationDeg,
    startPointerAngleRad,
    centerClientX,
    centerClientY,
    pointerClientX,
    pointerClientY,
    snap15 = false,
  } = options;
  const currentAngleRad = Math.atan2(pointerClientY - centerClientY, pointerClientX - centerClientX);
  const deltaDeg = (currentAngleRad - startPointerAngleRad) * RAD_TO_DEG;
  let angle = origRotationDeg + deltaDeg;
  if (snap15) {
    angle = Math.round(angle / 15) * 15;
  }
  return Math.round(normalizeAngleDeg(angle) * 10) / 10;
}

/**
 * Constrains a drag delta (dx, dy) to either purely horizontal or purely vertical
 * when Shift is held.
 */
export function constrainDragAxis(dx: number, dy: number, constrain: boolean): Point {
  if (!constrain) return { x: dx, y: dy };
  return Math.abs(dx) >= Math.abs(dy) ? { x: dx, y: 0 } : { x: 0, y: dy };
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function normalizeRect(p1: Point, p2: Point): Rect {
  const x = Math.min(p1.x, p2.x);
  const y = Math.min(p1.y, p2.y);
  return { x, y, w: Math.abs(p2.x - p1.x), h: Math.abs(p2.y - p1.y) };
}

/**
 * Returns element IDs whose world AABB intersects the marquee rectangle.
 */
export function computeMarqueeSelection(elements: SlideElement[], marquee: Rect): string[] {
  if (marquee.w < 2 && marquee.h < 2) return [];
  const hits: string[] = [];
  for (const el of elements) {
    if (rectsIntersect(marquee, getElementAABB(el))) {
      hits.push(el.id);
    }
  }
  return hits;
}

// --- Yellow Diamond Shape Parameter Handles ---

export type ShapeParamKind = 'radius' | 'arrowHead' | 'calloutTail';

export interface ShapeParamHandle {
  kind: ShapeParamKind;
  x: number; // local element coordinate (0..w)
  y: number; // local element coordinate (0..h, or >h for callout tail)
  label: string;
}

export function getArrowHeadRatio(el: Pick<SlideElement, 'style'>): number {
  const raw = el.style.arrowHeadRatio ?? 0.35;
  return Math.max(0.15, Math.min(0.85, raw));
}

export function getCalloutTailPoint(el: Pick<SlideElement, 'w' | 'h' | 'style'>): Point {
  const tx = Math.max(0.08, Math.min(0.92, el.style.calloutTailX ?? 0.25));
  const ty = Math.max(0.95, Math.min(1.8, el.style.calloutTailY ?? 1.28));
  return { x: el.w * tx, y: el.h * ty };
}

export function getShapeRadius(el: Pick<SlideElement, 'w' | 'h' | 'shape' | 'style'>): number {
  const maxR = Math.max(0, Math.min(el.w, el.h) / 2);
  const fallback = el.shape === 'rounded' ? 10 : 0;
  const raw = el.style.radius ?? fallback;
  return Math.max(0, Math.min(maxR, raw));
}

export function getShapeParamHandle(el: SlideElement): ShapeParamHandle | null {
  if (el.type !== 'shape') return null;
  if (el.shape === 'rounded' || el.shape === 'rect') {
    const r = getShapeRadius(el);
    return {
      kind: 'radius',
      x: Math.max(6, Math.min(el.w / 2, r)),
      y: 0,
      label: 'Adjust corner radius',
    };
  }
  if (el.shape === 'arrow') {
    const ratio = getArrowHeadRatio(el);
    const neckX = el.w * (1 - ratio);
    return {
      kind: 'arrowHead',
      x: neckX,
      y: el.h * 0.25,
      label: 'Adjust arrow head',
    };
  }
  if (el.shape === 'callout') {
    const tail = getCalloutTailPoint(el);
    return {
      kind: 'calloutTail',
      x: tail.x,
      y: tail.y,
      label: 'Adjust callout tail',
    };
  }
  return null;
}

/**
 * Given a local-space pointer position (lx, ly) relative to element top-left (0, 0),
 * returns the updated style patch for the yellow diamond shape parameter handle.
 */
export function computeShapeParamFromLocalPoint(
  el: SlideElement,
  kind: ShapeParamKind,
  localX: number,
  localY: number,
): Partial<SlideElement['style']> {
  if (kind === 'radius') {
    const maxR = Math.max(0, Math.min(el.w, el.h) / 2);
    const r = Math.round(Math.max(0, Math.min(maxR, localX)));
    return { radius: r };
  }
  if (kind === 'arrowHead') {
    const neckFrac = el.w > 0 ? localX / el.w : 0.65;
    const ratio = Math.max(0.15, Math.min(0.85, 1 - neckFrac));
    return { arrowHeadRatio: Math.round(ratio * 100) / 100 };
  }
  // calloutTail
  const tx = el.w > 0 ? Math.max(0.08, Math.min(0.92, localX / el.w)) : 0.25;
  const ty = el.h > 0 ? Math.max(0.95, Math.min(1.8, localY / el.h)) : 1.28;
  return {
    calloutTailX: Math.round(tx * 100) / 100,
    calloutTailY: Math.round(ty * 100) / 100,
  };
}

// --- Shared SVG Path / Points Builders (used by SlideSurface & Thumbnails) ---

export function buildArrowPoints(w: number, h: number, headRatio = 0.35): string {
  const clamped = Math.max(0.15, Math.min(0.85, headRatio));
  const neck = w * (1 - clamped);
  return `0,${h * 0.25} ${neck},${h * 0.25} ${neck},0 ${w},${h / 2} ${neck},${h} ${neck},${h * 0.75} 0,${h * 0.75}`;
}

export function buildCalloutPath(
  w: number,
  h: number,
  radius = 12,
  tailXNorm = 0.25,
  tailYNorm = 1.28,
): string {
  const r = Math.max(0, Math.min(radius, Math.min(w, h) * 0.35));
  const tx = Math.max(0.08, Math.min(0.92, tailXNorm)) * w;
  const ty = Math.max(0.95, Math.min(1.8, tailYNorm)) * h;
  const baseW = Math.min(w * 0.22, 36);
  const tailLeft = Math.max(r + 4, Math.min(w - r - baseW - 4, tx - baseW * 0.35));
  const tailRight = Math.min(w - r - 4, tailLeft + baseW);

  return [
    `M ${r} 0`,
    `H ${w - r}`,
    `Q ${w} 0 ${w} ${r}`,
    `V ${h - r}`,
    `Q ${w} ${h} ${w - r} ${h}`,
    `H ${tailRight}`,
    `L ${tx} ${ty}`,
    `L ${tailLeft} ${h}`,
    `H ${r}`,
    `Q 0 ${h} 0 ${h - r}`,
    `V ${r}`,
    `Q 0 0 ${r} 0`,
    'Z',
  ].join(' ');
}
