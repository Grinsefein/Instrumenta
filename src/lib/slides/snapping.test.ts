import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeSnap } from './snapping';
import type { SlideElement } from '../types';

function box(id: string, x: number, y: number, w: number, h: number): SlideElement {
  return { id, type: 'shape', shape: 'rect', x, y, w, h, rotation: 0, z: 1, style: {} };
}

describe('slides snapping engine (5px screen space)', () => {
  it('snaps to slide center within 5px screen space scaled by zoom', () => {
    // At scale 0.5, 5px screen = 10 slide units threshold
    const hitZoomOut = computeSnap({
      movingBox: { x: 430 + 8, y: 100, w: 100, h: 60 }, // center = 488, diff from 480 is 8
      siblings: [],
      slideWidth: 960,
      slideHeight: 540,
      scale: 0.5,
    });
    assert.equal(hitZoomOut.dx, -8);
    assert.ok(hitZoomOut.guides.some((g) => g.axis === 'x' && g.pos === 480 && g.kind === 'center'));

    // At scale 2.0, 5px screen = 2.5 slide units threshold -> 8 should NOT snap
    const missZoomIn = computeSnap({
      movingBox: { x: 430 + 8, y: 100, w: 100, h: 60 },
      siblings: [],
      slideWidth: 960,
      slideHeight: 540,
      scale: 2.0,
    });
    assert.equal(missZoomIn.dx, 0);
    assert.equal(missZoomIn.guides.length, 0);
  });

  it('snaps to sibling edges and persistent ruler guides', () => {
    const res = computeSnap({
      movingBox: { x: 198, y: 317, w: 80, h: 50 },
      siblings: [box('s1', 200, 100, 100, 80)],
      slideWidth: 960,
      slideHeight: 540,
      scale: 1,
      rulerGuides: { x: [], y: [320] },
    });
    assert.equal(res.dx, 2); // snaps left edge 198 -> 200
    assert.equal(res.dy, 3); // snaps top edge 317 -> 320 ruler guide
    assert.ok(res.guides.some((g) => g.axis === 'x' && g.pos === 200 && g.kind === 'edge'));
    assert.ok(res.guides.some((g) => g.axis === 'y' && g.pos === 320 && g.kind === 'ruler'));
  });

  it('detects equal-spacing intervals between adjacent siblings', () => {
    // Sibling A: [100..180], gap = 40, Sibling B: [220..300]
    // Moving box near 340 (e.g. 343) should snap to 340 with spacing guides!
    const res = computeSnap({
      movingBox: { x: 343, y: 200, w: 80, h: 60 },
      siblings: [box('a', 100, 200, 80, 60), box('b', 220, 200, 80, 60)],
      slideWidth: 960,
      slideHeight: 540,
      scale: 1,
    });
    // Wait: y aligns with sibling edges (200), x has no edge/center target near 343 -> equal-spacing kicks in!
    assert.equal(res.dx, -3);
    assert.ok(res.guides.some((g) => g.axis === 'x' && g.kind === 'spacing' && g.gap === 40));
  });
});
