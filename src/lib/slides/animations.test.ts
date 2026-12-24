import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAnimationSteps,
  getElementRuntimeState,
  getParagraphLines,
  getTransitionCssClass,
} from './animations';
import type { SlideElement, SlideObjectAnimation } from '../types';

const makeTextEl = (id: string, text: string): SlideElement => ({
  id,
  type: 'text',
  x: 10,
  y: 10,
  w: 300,
  h: 120,
  rotation: 0,
  z: 1,
  text,
  style: {},
});

test('getParagraphLines splits multiline text and ignores blank lines', () => {
  assert.deepEqual(getParagraphLines('First\n\nSecond\r\nThird'), ['First', 'Second', 'Third']);
  assert.deepEqual(getParagraphLines(''), []);
});

test('getTransitionCssClass maps all transition kinds cleanly', () => {
  assert.equal(getTransitionCssClass('none'), '');
  assert.equal(getTransitionCssClass('dissolve'), 'wd-tr-dissolve');
  assert.equal(getTransitionCssClass('fade'), 'wd-tr-fade');
  assert.equal(getTransitionCssClass('slide-right'), 'wd-tr-slide-right');
  assert.equal(getTransitionCssClass('slide-left'), 'wd-tr-slide-left');
  assert.equal(getTransitionCssClass('flip'), 'wd-tr-flip');
  assert.equal(getTransitionCssClass('cube'), 'wd-tr-cube');
  assert.equal(getTransitionCssClass('gallery'), 'wd-tr-gallery');
});

test('buildAnimationSteps groups on-click, with-previous, and after-previous triggers', () => {
  const els = [makeTextEl('a', 'A'), makeTextEl('b', 'B'), makeTextEl('c', 'C')];
  const anims: SlideObjectAnimation[] = [
    { id: '1', elementId: 'a', effect: 'fade-in', trigger: 'on-click', durationMs: 400 },
    { id: '2', elementId: 'b', effect: 'fly-in', trigger: 'with-previous', durationMs: 500 },
    { id: '3', elementId: 'c', effect: 'zoom-in', trigger: 'after-previous', durationMs: 300 },
  ];
  const { steps, totalClickSteps } = buildAnimationSteps(anims, els);
  assert.equal(totalClickSteps, 1);
  assert.equal(steps.length, 3);
  assert.equal(steps[0].clickStep, 1);
  assert.equal(steps[0].delayMs, 0);
  assert.equal(steps[1].clickStep, 1);
  assert.equal(steps[1].delayMs, 0);
  assert.equal(steps[2].clickStep, 1);
  assert.equal(steps[2].delayMs, 500);
});

test('buildAnimationSteps expands byParagraph into sequential click sub-steps', () => {
  const els = [makeTextEl('p', 'Point 1\nPoint 2\nPoint 3')];
  const anims: SlideObjectAnimation[] = [
    { id: 'a1', elementId: 'p', effect: 'fade-in', trigger: 'on-click', durationMs: 400, byParagraph: true },
  ];
  const { steps, totalClickSteps } = buildAnimationSteps(anims, els);
  assert.equal(totalClickSteps, 3);
  assert.deepEqual(steps.map((s) => [s.clickStep, s.paragraphIndex]), [
    [1, 0],
    [2, 1],
    [3, 2],
  ]);

  const at0 = getElementRuntimeState('p', steps, 0, false);
  assert.equal(at0?.paragraphStates?.[0].visible, false);
  assert.equal(at0?.paragraphStates?.[1].visible, false);

  const at2 = getElementRuntimeState('p', steps, 2, true);
  assert.equal(at2?.paragraphStates?.[0].visible, true);
  assert.equal(at2?.paragraphStates?.[1].visible, true);
  assert.equal(at2?.paragraphStates?.[1].activeClass, 'wd-anim-fade-in');
  assert.equal(at2?.paragraphStates?.[2].visible, false);
});

test('getElementRuntimeState handles entrance followed by exit animations', () => {
  const els = [makeTextEl('x', 'Hello')];
  const anims: SlideObjectAnimation[] = [
    { id: 'in', elementId: 'x', effect: 'appear', trigger: 'on-click', durationMs: 100 },
    { id: 'out', elementId: 'x', effect: 'fade-out', trigger: 'on-click', durationMs: 400 },
  ];
  const { steps } = buildAnimationSteps(anims, els);
  assert.equal(getElementRuntimeState('x', steps, 0, false)?.visible, false);
  assert.equal(getElementRuntimeState('x', steps, 1, true)?.visible, true);
  // While exiting at step 2 with animation enabled, stay mounted to play exit
  const exitPlaying = getElementRuntimeState('x', steps, 2, true);
  assert.equal(exitPlaying?.visible, true);
  assert.equal(exitPlaying?.activeClass, 'wd-anim-fade-out');
  // Once settled without active animation, hidden
  assert.equal(getElementRuntimeState('x', steps, 2, false)?.visible, false);
});
