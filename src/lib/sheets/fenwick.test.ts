import test from 'node:test';
import assert from 'node:assert/strict';
import { FenwickAxis } from './fenwick';

test('FenwickAxis computes prefix sums and totalSize with default and custom sizes', () => {
  const axis = new FenwickAxis(10, 28, { 1: 60, 4: 100 });
  assert.equal(axis.sizeAt(0), 28);
  assert.equal(axis.sizeAt(1), 60);
  assert.equal(axis.sizeAt(4), 100);
  assert.equal(axis.offsetOf(0), 0);
  assert.equal(axis.offsetOf(1), 28);
  assert.equal(axis.offsetOf(2), 88);
  assert.equal(axis.endOf(1), 88);
  assert.equal(axis.offsetOf(5), 28 + 60 + 28 + 28 + 100);
  assert.equal(axis.totalSize, 8 * 28 + 60 + 100);
});

test('FenwickAxis findIndexAt binary lifts accurately in O(log N)', () => {
  const axis = new FenwickAxis(1000, 28, { 0: 40, 2: 80, 500: 120 });
  assert.equal(axis.findIndexAt(0), 0);
  assert.equal(axis.findIndexAt(39), 0);
  assert.equal(axis.findIndexAt(40), 1);
  assert.equal(axis.findIndexAt(67), 1);
  assert.equal(axis.findIndexAt(68), 2);
  assert.equal(axis.findIndexAt(147), 2);
  assert.equal(axis.findIndexAt(148), 3);

  const off500 = axis.offsetOf(500);
  assert.equal(axis.findIndexAt(off500), 500);
  assert.equal(axis.findIndexAt(off500 + 119), 500);
  assert.equal(axis.findIndexAt(off500 + 120), 501);
  assert.equal(axis.findIndexAt(axis.totalSize + 999), 999);
});

test('FenwickAxis setSize updates offsets and visible range dynamically', () => {
  const axis = new FenwickAxis(100, 25);
  assert.equal(axis.offsetOf(10), 250);
  axis.setSize(3, 100); // +75 delta
  assert.equal(axis.sizeAt(3), 100);
  assert.equal(axis.offsetOf(4), 175);
  assert.equal(axis.offsetOf(10), 325);
  assert.equal(axis.totalSize, 2575);

  const vis = axis.getVisibleRange(175, 100, 0, 1);
  assert.equal(vis.start, 3);
  assert.equal(vis.end, 9);
});
