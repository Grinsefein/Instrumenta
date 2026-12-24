/**
 * Fenwick Tree (Binary Indexed Tree) for O(log N) prefix-sum offset queries,
 * index-from-pixel binary lifting, and point updates over variable row heights / column widths.
 */
export class FenwickAxis {
  readonly count: number;
  readonly defaultSize: number;
  private readonly sizes: Float64Array;
  private readonly tree: Float64Array;
  private total: number;

  constructor(count: number, defaultSize: number, overrides?: Record<number, number>) {
    this.count = Math.max(0, count);
    this.defaultSize = Math.max(1, defaultSize);
    this.sizes = new Float64Array(this.count);
    this.tree = new Float64Array(this.count + 1);

    let sum = 0;
    for (let i = 0; i < this.count; i++) {
      const ov = overrides?.[i];
      const sz = typeof ov === 'number' && Number.isFinite(ov) && ov >= 0 ? ov : this.defaultSize;
      this.sizes[i] = sz;
      this.tree[i + 1] = sz;
      sum += sz;
    }

    // O(N) linear-time Fenwick build
    for (let i = 1; i <= this.count; i++) {
      const parent = i + (i & -i);
      if (parent <= this.count) {
        this.tree[parent] += this.tree[i];
      }
    }
    this.total = sum;
  }

  get totalSize(): number {
    return this.total;
  }

  sizeAt(index: number): number {
    if (index < 0 || index >= this.count) return 0;
    return this.sizes[index];
  }

  /**
   * Returns pixel start offset of `index` (sum of sizes in [0, index)). O(log N).
   */
  offsetOf(index: number): number {
    if (index <= 0) return 0;
    let i = Math.min(index, this.count);
    let sum = 0;
    while (i > 0) {
      sum += this.tree[i];
      i -= i & -i;
    }
    return sum;
  }

  /**
   * Returns pixel end offset of `index` (sum of sizes in [0, index]). O(log N).
   */
  endOf(index: number): number {
    if (index < 0) return 0;
    if (index >= this.count) return this.total;
    return this.offsetOf(index + 1);
  }

  /**
   * Updates size of `index` in O(log N).
   */
  setSize(index: number, nextSize: number): void {
    if (index < 0 || index >= this.count) return;
    const clamped = Math.max(1, nextSize);
    const delta = clamped - this.sizes[index];
    if (delta === 0) return;
    this.sizes[index] = clamped;
    this.total += delta;
    let i = index + 1;
    while (i <= this.count) {
      this.tree[i] += delta;
      i += i & -i;
    }
  }

  /**
   * Finds the 0-based index whose span [offsetOf(i), endOf(i)) contains `offset`.
   * Uses Fenwick binary lifting in strict O(log N).
   */
  findIndexAt(offset: number): number {
    if (this.count === 0) return 0;
    if (offset <= 0) return 0;
    if (offset >= this.total) return this.count - 1;

    let idx = 0;
    let acc = 0;
    let bit = 1;
    while ((bit << 1) <= this.count) bit <<= 1;

    while (bit > 0) {
      const nextIdx = idx + bit;
      if (nextIdx <= this.count && acc + this.tree[nextIdx] <= offset) {
        acc += this.tree[nextIdx];
        idx = nextIdx;
      }
      bit >>= 1;
    }

    return Math.min(this.count - 1, idx);
  }

  /**
   * Computes visible [start, end] inclusive index range for a viewport slice. O(log N).
   */
  getVisibleRange(
    scrollStart: number,
    viewportSize: number,
    minIndex = 0,
    overscan = 1
  ): { start: number; end: number } {
    if (this.count === 0 || minIndex >= this.count) {
      return { start: 0, end: -1 };
    }
    const clampedMin = Math.max(0, minIndex);
    const startOffset = Math.max(this.offsetOf(clampedMin), scrollStart);
    const endOffset = startOffset + Math.max(0, viewportSize);

    const rawStart = this.findIndexAt(startOffset);
    const rawEnd = this.findIndexAt(endOffset);
    return {
      start: Math.max(clampedMin, rawStart - overscan),
      end: Math.min(this.count - 1, rawEnd + overscan),
    };
  }
}
