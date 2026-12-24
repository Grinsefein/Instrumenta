import test from 'node:test';
import assert from 'node:assert/strict';
import { RangeIntervalTree } from './intervalTree';

test('RangeIntervalTree finds all overlapping rectangles for point and range queries', () => {
  const tree = new RangeIntervalTree<string>();
  tree.insert(0, 0, 10, 2, 'R1');
  tree.insert(5, 1, 15, 5, 'R2');
  tree.insert(20, 0, 30, 0, 'R3');
  assert.equal(tree.size, 3);

  assert.deepEqual(tree.queryPoint(2, 1).sort(), ['R1']);
  assert.deepEqual(tree.queryPoint(7, 2).sort(), ['R1', 'R2']);
  assert.deepEqual(tree.queryPoint(7, 4).sort(), ['R2']);
  assert.deepEqual(tree.queryPoint(25, 0).sort(), ['R3']);
  assert.deepEqual(tree.queryPoint(18, 0), []);

  assert.deepEqual(tree.queryRange(8, 2, 22, 2).sort(), ['R1', 'R2']);
  assert.deepEqual(tree.queryRange(12, 0, 25, 1).sort(), ['R2', 'R3']);
});

test('RangeIntervalTree stays accurate under 500 inserted ranges', () => {
  const tree = new RangeIntervalTree<number>();
  for (let i = 0; i < 500; i++) {
    tree.insert(i * 2, 0, i * 2 + 10, 5, i);
  }
  const hits = tree.queryPoint(100, 3);
  const expected: number[] = [];
  for (let i = 0; i < 500; i++) {
    if (i * 2 <= 100 && 100 <= i * 2 + 10) expected.push(i);
  }
  assert.deepEqual(hits.sort((a, b) => a - b), expected);

  tree.clear();
  assert.equal(tree.size, 0);
  assert.deepEqual(tree.queryPoint(100, 3), []);
});
