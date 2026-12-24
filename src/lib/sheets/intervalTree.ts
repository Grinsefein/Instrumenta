/**
 * Augmented Interval Tree for fast O(log M + K) lookup of formula range dependencies.
 * Used by FormulaGraph to find every formula cell whose range reference covers a dirty cell.
 */

export interface RangeInterval<T> {
  low: number;
  high: number;
  c1: number;
  c2: number;
  value: T;
}

interface IntervalNode<T> {
  entry: RangeInterval<T>;
  maxHigh: number;
  height: number;
  left: IntervalNode<T> | null;
  right: IntervalNode<T> | null;
}

function nodeHeight<T>(node: IntervalNode<T> | null): number {
  return node ? node.height : 0;
}

function nodeMax<T>(node: IntervalNode<T> | null): number {
  return node ? node.maxHigh : -Infinity;
}

function updateNode<T>(node: IntervalNode<T>): void {
  node.height = Math.max(nodeHeight(node.left), nodeHeight(node.right)) + 1;
  node.maxHigh = Math.max(node.entry.high, nodeMax(node.left), nodeMax(node.right));
}

function rotateRight<T>(y: IntervalNode<T>): IntervalNode<T> {
  const x = y.left!;
  const t2 = x.right;
  x.right = y;
  y.left = t2;
  updateNode(y);
  updateNode(x);
  return x;
}

function rotateLeft<T>(x: IntervalNode<T>): IntervalNode<T> {
  const y = x.right!;
  const t2 = y.left;
  y.left = x;
  x.right = t2;
  updateNode(x);
  updateNode(y);
  return y;
}

function balanceFactor<T>(node: IntervalNode<T>): number {
  return nodeHeight(node.left) - nodeHeight(node.right);
}

function insertNode<T>(node: IntervalNode<T> | null, entry: RangeInterval<T>): IntervalNode<T> {
  if (!node) {
    return { entry, maxHigh: entry.high, height: 1, left: null, right: null };
  }

  if (entry.low < node.entry.low || (entry.low === node.entry.low && entry.high < node.entry.high)) {
    node.left = insertNode(node.left, entry);
  } else {
    node.right = insertNode(node.right, entry);
  }

  updateNode(node);
  const bf = balanceFactor(node);

  if (bf > 1 && node.left) {
    if (balanceFactor(node.left) < 0) {
      node.left = rotateLeft(node.left);
    }
    return rotateRight(node);
  }
  if (bf < -1 && node.right) {
    if (balanceFactor(node.right) > 0) {
      node.right = rotateRight(node.right);
    }
    return rotateLeft(node);
  }
  return node;
}

export class RangeIntervalTree<T = string> {
  private root: IntervalNode<T> | null = null;
  private count = 0;

  get size(): number {
    return this.count;
  }

  clear(): void {
    this.root = null;
    this.count = 0;
  }

  insert(r1: number, c1: number, r2: number, c2: number, value: T): void {
    const low = Math.min(r1, r2);
    const high = Math.max(r1, r2);
    const entry: RangeInterval<T> = {
      low,
      high,
      c1: Math.min(c1, c2),
      c2: Math.max(c1, c2),
      value,
    };
    this.root = insertNode(this.root, entry);
    this.count++;
  }

  /**
   * Returns all stored values whose 2D rectangle [low..high, c1..c2] contains (row, col).
   */
  queryPoint(row: number, col: number): T[] {
    const out: T[] = [];
    this.searchPoint(this.root, row, col, out);
    return out;
  }

  private searchPoint(node: IntervalNode<T> | null, row: number, col: number, out: T[]): void {
    if (!node || node.maxHigh < row) return;

    if (node.left && node.left.maxHigh >= row) {
      this.searchPoint(node.left, row, col, out);
    }

    if (node.entry.low <= row && row <= node.entry.high && node.entry.c1 <= col && col <= node.entry.c2) {
      out.push(node.entry.value);
    }

    if (node.entry.low <= row && node.right && node.right.maxHigh >= row) {
      this.searchPoint(node.right, row, col, out);
    }
  }

  /**
   * Returns all stored values whose 2D rectangle intersects [r1..r2, c1..c2].
   */
  queryRange(r1: number, c1: number, r2: number, c2: number): T[] {
    const qLow = Math.min(r1, r2);
    const qHigh = Math.max(r1, r2);
    const qC1 = Math.min(c1, c2);
    const qC2 = Math.max(c1, c2);
    const out: T[] = [];
    this.searchRange(this.root, qLow, qHigh, qC1, qC2, out);
    return out;
  }

  private searchRange(
    node: IntervalNode<T> | null,
    qLow: number,
    qHigh: number,
    qC1: number,
    qC2: number,
    out: T[],
  ): void {
    if (!node || node.maxHigh < qLow) return;

    if (node.left && node.left.maxHigh >= qLow) {
      this.searchRange(node.left, qLow, qHigh, qC1, qC2, out);
    }

    if (
      node.entry.low <= qHigh &&
      node.entry.high >= qLow &&
      node.entry.c1 <= qC2 &&
      node.entry.c2 >= qC1
    ) {
      out.push(node.entry.value);
    }

    if (node.entry.low <= qHigh && node.right && node.right.maxHigh >= qLow) {
      this.searchRange(node.right, qLow, qHigh, qC1, qC2, out);
    }
  }
}
