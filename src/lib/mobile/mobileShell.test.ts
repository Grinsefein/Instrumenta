import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeViewportMetrics,
  KEYBOARD_HEIGHT_THRESHOLD,
} from '../../hooks/useVisualViewport.ts';
import {
  DEFAULT_LONG_PRESS_MOVE_THRESHOLD,
  isWithinMoveThreshold,
} from '../../hooks/useLongPress.ts';

describe('useVisualViewport metrics', () => {
  it('detects phone viewport without keyboard', () => {
    const m = computeViewportMetrics({
      layoutHeight: 844,
      visualHeight: 844,
      visualWidth: 390,
      offsetTop: 0,
      isCoarsePointer: true,
    });
    assert.equal(m.isMobile, true);
    assert.equal(m.isTablet, false);
    assert.equal(m.isCoarsePointer, true);
    assert.equal(m.keyboardHeight, 0);
    assert.equal(m.isKeyboardOpen, false);
  });

  it('detects open virtual keyboard when height delta exceeds threshold', () => {
    const m = computeViewportMetrics({
      layoutHeight: 844,
      visualHeight: 504,
      visualWidth: 390,
      offsetTop: 0,
      isCoarsePointer: true,
    });
    assert.equal(m.keyboardHeight, 340);
    assert.ok(m.keyboardHeight > KEYBOARD_HEIGHT_THRESHOLD);
    assert.equal(m.isKeyboardOpen, true);
    assert.equal(m.height, 504);
  });

  it('subtracts visualViewport offsetTop and clamps negative keyboard delta', () => {
    const scrolled = computeViewportMetrics({
      layoutHeight: 844,
      visualHeight: 520,
      visualWidth: 390,
      offsetTop: 280,
      isCoarsePointer: true,
    });
    assert.equal(scrolled.keyboardHeight, 44);
    assert.equal(scrolled.isKeyboardOpen, false);

    const pinchZoom = computeViewportMetrics({
      layoutHeight: 844,
      visualHeight: 900,
      visualWidth: 390,
      offsetTop: 0,
      isCoarsePointer: true,
    });
    assert.equal(pinchZoom.keyboardHeight, 0);
  });

  it('classifies tablet and desktop breakpoints accurately', () => {
    const tabletLow = computeViewportMetrics({
      layoutHeight: 1024,
      visualHeight: 1024,
      visualWidth: 768,
      offsetTop: 0,
      isCoarsePointer: true,
    });
    assert.equal(tabletLow.isMobile, false);
    assert.equal(tabletLow.isTablet, true);

    const tabletHigh = computeViewportMetrics({
      layoutHeight: 768,
      visualHeight: 768,
      visualWidth: 1024,
      offsetTop: 0,
      isCoarsePointer: false,
    });
    assert.equal(tabletHigh.isMobile, false);
    assert.equal(tabletHigh.isTablet, true);

    const desktop = computeViewportMetrics({
      layoutHeight: 900,
      visualHeight: 900,
      visualWidth: 1440,
      offsetTop: 0,
      isCoarsePointer: false,
    });
    assert.equal(desktop.isMobile, false);
    assert.equal(desktop.isTablet, false);
  });
});

describe('useLongPress move threshold', () => {
  it('stays valid when drift is strictly below 8px', () => {
    assert.equal(DEFAULT_LONG_PRESS_MOVE_THRESHOLD, 8);
    assert.equal(isWithinMoveThreshold({ x: 100, y: 100 }, { x: 100, y: 100 }), true);
    assert.equal(isWithinMoveThreshold({ x: 100, y: 100 }, { x: 105, y: 105 }), true); // ~7.07px
  });

  it('cancels when drift equals or exceeds 8px', () => {
    assert.equal(isWithinMoveThreshold({ x: 100, y: 100 }, { x: 108, y: 100 }), false); // 8px
    assert.equal(isWithinMoveThreshold({ x: 100, y: 100 }, { x: 100, y: 109 }), false); // 9px
    assert.equal(isWithinMoveThreshold({ x: 100, y: 100 }, { x: 106, y: 106 }), false); // ~8.49px
  });
});
