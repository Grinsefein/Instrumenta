import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildArrowPoints,
  buildCalloutPath,
  computeMarqueeSelection,
  computeOBBResize,
  computeShapeParamFromLocalPoint,
  computeVectorRotation,
  constrainDragAxis,
  DEG_TO_RAD,
  getElementOBBCorners,
  getShapeParamHandle,
  localToWorld,
} from './geometry';
import type { SlideElement } from '../types';

function approxEqual(a: number, b: number, eps = 1e-6) {
  assert.ok(Math.abs(a - b) <= eps, `Expected ${a} to be within ${eps} of ${b} (diff=${Math.abs(a - b)})`);
}

describe('slides geometry (OBB resize, rotation, marquee, shape params)', () => {
  it('keeps the opposite corner pinned in world space when resizing rotated shapes', () => {
    const orig = { x: 200, y: 150, w: 180, h: 100 };
    const angles = [0, 30, 45, 90, 135, -60, 180];
    const handleChecks: Array<{ handle: 'nw' | 'ne' | 'se' | 'sw' | 'n' | 's' | 'e' | 'w'; cornerIdx: number }> = [
      { handle: 'se', cornerIdx: 0 }, // opposite is TL
      { handle: 'sw', cornerIdx: 1 }, // opposite is TR
      { handle: 'nw', cornerIdx: 2 }, // opposite is BR
      { handle: 'ne', cornerIdx: 3 }, // opposite is BL
    ];

    for (const deg of angles) {
      for (const { handle, cornerIdx } of handleChecks) {
        const beforeCorners = getElementOBBCorners({ ...orig, rotation: deg });
        const fixedBefore = beforeCorners[cornerIdx];

        const next = computeOBBResize({
          orig,
          rotationDeg: deg,
          handle,
          worldDx: 37,
          worldDy: -23,
        });

        const afterCorners = getElementOBBCorners({ ...next, rotation: deg });
        const fixedAfter = afterCorners[cornerIdx];

        approxEqual(fixedAfter.x, fixedBefore.x, 1e-6);
        approxEqual(fixedAfter.y, fixedBefore.y, 1e-6);
      }

      // Edge handle keeps opposite midpoint pinned
      const rad = deg * DEG_TO_RAD;
      const beforeAnchorE = localToWorld(-orig.w / 2, 0, orig.x + orig.w / 2, orig.y + orig.h / 2, rad);
      const nextE = computeOBBResize({ orig, rotationDeg: deg, handle: 'e', worldDx: 42, worldDy: 15 });
      const afterAnchorE = localToWorld(-nextE.w / 2, 0, nextE.x + nextE.w / 2, nextE.y + nextE.h / 2, rad);
      approxEqual(afterAnchorE.x, beforeAnchorE.x, 1e-6);
      approxEqual(afterAnchorE.y, beforeAnchorE.y, 1e-6);
    }
  });

  it('locks aspect ratio when Shift is held during corner resize on rotated shapes', () => {
    const orig = { x: 100, y: 100, w: 200, h: 100 }; // aspect 2:1
    const next = computeOBBResize({
      orig,
      rotationDeg: 45,
      handle: 'se',
      worldDx: 80,
      worldDy: 10,
      lockAspect: true,
    });
    approxEqual(next.w / next.h, 2, 1e-4);
  });

  it('snaps vector rotation to 15 degree increments when Shift is held', () => {
    const snapped = computeVectorRotation({
      origRotationDeg: 0,
      startPointerAngleRad: -Math.PI / 2, // pointing straight up
      centerClientX: 100,
      centerClientY: 100,
      pointerClientX: 120,
      pointerClientY: 20, // ~14° clockwise from top -> snaps to 15°
      snap15: true,
    });
    assert.equal(snapped, 15);
  });

  it('constrains drag axis when Shift is held', () => {
    assert.deepEqual(constrainDragAxis(40, 12, true), { x: 40, y: 0 });
    assert.deepEqual(constrainDragAxis(10, -35, true), { x: 0, y: -35 });
    assert.deepEqual(constrainDragAxis(10, -35, false), { x: 10, y: -35 });
  });

  it('selects elements whose AABB intersects marquee rectangle', () => {
    const els: SlideElement[] = [
      { id: 'a', type: 'shape', shape: 'rect', x: 10, y: 10, w: 80, h: 60, rotation: 0, z: 1, style: {} },
      { id: 'b', type: 'shape', shape: 'rect', x: 300, y: 300, w: 80, h: 60, rotation: 0, z: 2, style: {} },
      { id: 'c', type: 'shape', shape: 'rect', x: 120, y: 50, w: 100, h: 40, rotation: 45, z: 3, style: {} },
    ];
    const ids = computeMarqueeSelection(els, { x: 0, y: 0, w: 160, h: 100 });
    assert.deepEqual(ids.sort(), ['a', 'c']);
  });

  it('computes and clamps yellow diamond shape parameters', () => {
    const rounded: SlideElement = { id: 'r', type: 'shape', shape: 'rounded', x: 0, y: 0, w: 200, h: 100, rotation: 0, z: 1, style: { radius: 12 } };
    assert.equal(getShapeParamHandle(rounded)?.kind, 'radius');
    assert.deepEqual(computeShapeParamFromLocalPoint(rounded, 'radius', 999, 0), { radius: 50 });

    const arrow: SlideElement = { id: 'ar', type: 'shape', shape: 'arrow', x: 0, y: 0, w: 200, h: 80, rotation: 0, z: 1, style: { arrowHeadRatio: 0.35 } };
    assert.equal(getShapeParamHandle(arrow)?.kind, 'arrowHead');
    assert.deepEqual(computeShapeParamFromLocalPoint(arrow, 'arrowHead', 100, 20), { arrowHeadRatio: 0.5 });
    assert.ok(buildArrowPoints(200, 80, 0.5).includes('100,0'));

    const callout: SlideElement = { id: 'c', type: 'shape', shape: 'callout', x: 0, y: 0, w: 200, h: 100, rotation: 0, z: 1, style: {} };
    assert.equal(getShapeParamHandle(callout)?.kind, 'calloutTail');
    const patch = computeShapeParamFromLocalPoint(callout, 'calloutTail', 150, 140);
    assert.equal(patch.calloutTailX, 0.75);
    assert.equal(patch.calloutTailY, 1.4);
    assert.ok(buildCalloutPath(200, 100, 12, 0.75, 1.4).includes('L 150 140'));
  });
});
