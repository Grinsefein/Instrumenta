import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SlideElement } from '../types.ts';
import {
  alignElements,
  centerSelectionOnPage,
  distributeElements,
  expandGroupSelection,
  groupElements,
  ungroupElements,
} from './arrange.ts';

const mk = (id: string, x: number, y: number, w: number, h: number, groupId?: string): SlideElement => ({
  id,
  type: 'shape',
  shape: 'rect',
  x,
  y,
  w,
  h,
  rotation: 0,
  z: 1,
  groupId,
  style: {},
});

describe('arrange & grouping helpers', () => {
  it('aligns elements to slide and to selection bounds', () => {
    const els = [mk('a', 100, 50, 80, 40), mk('b', 300, 120, 100, 40)];
    const toSlide = alignElements(els, ['a', 'b'], 'left', 'slide', 960, 540);
    assert.equal(toSlide[0].x, 0);
    assert.equal(toSlide[1].x, 0);

    const toSel = alignElements(els, ['a', 'b'], 'right', 'selection', 960, 540);
    assert.equal(toSel[0].x, 320); // 400 - 80
    assert.equal(toSel[1].x, 300);
  });

  it('centers selection on page and distributes 3+ elements evenly', () => {
    const els = [mk('a', 100, 100, 60, 40), mk('b', 180, 100, 60, 40), mk('c', 500, 100, 60, 40)];
    const dist = distributeElements(els, ['a', 'b', 'c'], 'h');
    const gap1 = dist[1].x - (dist[0].x + dist[0].w);
    const gap2 = dist[2].x - (dist[1].x + dist[1].w);
    assert.equal(gap1, gap2);

    const centered = centerSelectionOnPage([mk('a', 0, 0, 200, 100)], ['a'], 'both', 960, 540);
    assert.equal(centered[0].x, 380);
    assert.equal(centered[0].y, 220);
  });

  it('groups, expands selection, supports ignoreGroups, and ungroups', () => {
    const els = [mk('a', 10, 10, 50, 50), mk('b', 90, 10, 50, 50), mk('c', 200, 10, 50, 50)];
    const { elements: grouped, groupId } = groupElements(els, ['a', 'b']);
    assert.equal(grouped[0].groupId, groupId);
    assert.equal(grouped[1].groupId, groupId);
    assert.equal(grouped[2].groupId, undefined);

    assert.deepEqual(expandGroupSelection(grouped, ['a']).sort(), ['a', 'b']);
    assert.deepEqual(expandGroupSelection(grouped, ['a'], true), ['a']);

    const ungrouped = ungroupElements(grouped, ['a']);
    assert.equal(ungrouped[0].groupId, undefined);
    assert.equal(ungrouped[1].groupId, undefined);
  });
});
