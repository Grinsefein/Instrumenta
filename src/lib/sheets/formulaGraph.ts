import { RangeIntervalTree } from './intervalTree';

export interface CellCoord {
  sheetName: string;
  row: number;
  col: number;
}

export interface RangeDep {
  sheetName: string;
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export function nodeId(sheetName: string, row: number, col: number): string {
  return `${sheetName}!${row}:${col}`;
}

export function parseNodeId(id: string): CellCoord | null {
  const bang = id.lastIndexOf('!');
  if (bang === -1) return null;
  const sheetName = id.slice(0, bang);
  const parts = id.slice(bang + 1).split(':');
  if (parts.length !== 2) return null;
  const row = parseInt(parts[0], 10);
  const col = parseInt(parts[1], 10);
  if (Number.isNaN(row) || Number.isNaN(col)) return null;
  return { sheetName, row, col };
}

export interface FormulaGraphSnapshot {
  /** Formula node IDs in topological evaluation order (upstream before downstream). */
  topoOrder: string[];
  /** Strongly connected components that represent circular references (size > 1 or self-loop). */
  cycles: string[][];
  /** Set of node IDs belonging to any cycle. */
  cycleNodes: Set<string>;
}

/**
 * Dependency graph indexing single-cell refs in a Map and range refs in an Interval Tree.
 * Provides:
 *  - Tarjan's Strongly Connected Components (SCC) cycle detection
 *  - Kahn's topological sort over the full graph or a dirty subgraph (diamond deps evaluated once!)
 */
export class FormulaDependencyGraph {
  /** nodeId -> direct single-cell upstream dependencies */
  private cellDeps = new Map<string, Set<string>>();
  /** upstream nodeId -> downstream formula nodeIds that directly reference it */
  private cellDependents = new Map<string, Set<string>>();
  /** nodeId -> range dependencies */
  private rangeDeps = new Map<string, RangeDep[]>();
  /** sheetName -> IntervalTree mapping covered rects to dependent formula nodeIds */
  private rangeTrees = new Map<string, RangeIntervalTree<string>>();
  /** All known formula nodeIds */
  private formulaNodes = new Set<string>();

  clear(): void {
    this.cellDeps.clear();
    this.cellDependents.clear();
    this.rangeDeps.clear();
    this.rangeTrees.clear();
    this.formulaNodes.clear();
  }

  private getOrCreateTree(sheetName: string): RangeIntervalTree<string> {
    let tree = this.rangeTrees.get(sheetName);
    if (!tree) {
      tree = new RangeIntervalTree<string>();
      this.rangeTrees.set(sheetName, tree);
    }
    return tree;
  }

  setDependencies(
    formulaId: string,
    directCells: string[],
    ranges: RangeDep[],
  ): void {
    this.formulaNodes.add(formulaId);
    const depSet = new Set(directCells);
    this.cellDeps.set(formulaId, depSet);
    for (const upstream of depSet) {
      let s = this.cellDependents.get(upstream);
      if (!s) {
        s = new Set();
        this.cellDependents.set(upstream, s);
      }
      s.add(formulaId);
    }
    if (ranges.length > 0) {
      this.rangeDeps.set(formulaId, ranges);
      for (const rng of ranges) {
        this.getOrCreateTree(rng.sheetName).insert(rng.r1, rng.c1, rng.r2, rng.c2, formulaId);
      }
    }
  }

  /**
   * Returns direct downstream formula nodes that depend on the given cell via
   * single-cell reference OR Interval-Tree range lookup.
   */
  getDirectDependents(id: string): string[] {
    const out = new Set<string>();
    const direct = this.cellDependents.get(id);
    if (direct) {
      for (const d of direct) out.add(d);
    }
    const coord = parseNodeId(id);
    if (coord) {
      const tree = this.rangeTrees.get(coord.sheetName);
      if (tree) {
        const hits = tree.queryPoint(coord.row, coord.col);
        for (const h of hits) out.add(h);
      }
    }
    return Array.from(out);
  }

  /**
   * Returns all upstream formula nodes referenced directly or via range by `formulaId`.
   */
  getUpstreamFormulaNodes(formulaId: string, allFormulaNodes?: Set<string>): string[] {
    const filter = allFormulaNodes ?? this.formulaNodes;
    const out = new Set<string>();
    const direct = this.cellDeps.get(formulaId);
    if (direct) {
      for (const u of direct) {
        if (filter.has(u)) out.add(u);
      }
    }
    const ranges = this.rangeDeps.get(formulaId);
    if (ranges) {
      for (const f of filter) {
        if (f === formulaId && ranges.some((r) => {
          const c = parseNodeId(f);
          return c && c.sheetName === r.sheetName && c.row >= r.r1 && c.row <= r.r2 && c.col >= r.c1 && c.col <= r.c2;
        })) {
          out.add(f);
          continue;
        }
        const c = parseNodeId(f);
        if (!c) continue;
        if (ranges.some((r) => c.sheetName === r.sheetName && c.row >= r.r1 && c.row <= r.r2 && c.col >= r.c1 && c.col <= r.c2)) {
          out.add(f);
        }
      }
    }
    return Array.from(out);
  }

  /**
   * Collects the transitive dirty subgraph starting from `dirtySeeds`.
   */
  collectDirtySubgraph(dirtySeeds: string[]): Set<string> {
    const visited = new Set<string>();
    const queue: string[] = [];
    for (const seed of dirtySeeds) {
      if (this.formulaNodes.has(seed) && !visited.has(seed)) {
        visited.add(seed);
        queue.push(seed);
      } else {
        // Seed might be a plain value cell; enqueue its formula dependents
        for (const dep of this.getDirectDependents(seed)) {
          if (!visited.has(dep)) {
            visited.add(dep);
            queue.push(dep);
          }
        }
      }
    }
    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      for (const dep of this.getDirectDependents(cur)) {
        if (!visited.has(dep)) {
          visited.add(dep);
          queue.push(dep);
        }
      }
    }
    return visited;
  }

  /**
   * Tarjan's Strongly Connected Components (SCC) algorithm on `nodes`.
   * Returns all SCCs that form cycles (size > 1 OR single node with a self-edge).
   */
  detectCycles(nodes?: Set<string>): { cycles: string[][]; cycleNodes: Set<string> } {
    const active = nodes ?? this.formulaNodes;
    let index = 0;
    const indices = new Map<string, number>();
    const lowlink = new Map<string, number>();
    const onStack = new Set<string>();
    const stack: string[] = [];
    const cycles: string[][] = [];
    const cycleNodes = new Set<string>();

    // Iterative Tarjan avoids stack overflow on very deep formula chains
    const strongConnect = (root: string) => {
      interface Frame {
        v: string;
        neighbors: string[];
        ni: number;
      }
      const callStack: Frame[] = [];
      const push = (v: string) => {
        indices.set(v, index);
        lowlink.set(v, index);
        index++;
        stack.push(v);
        onStack.add(v);
        const neighbors = this.getDirectDependents(v).filter((n) => active.has(n));
        callStack.push({ v, neighbors, ni: 0 });
      };

      push(root);

      while (callStack.length > 0) {
        const frame = callStack[callStack.length - 1];
        if (frame.ni < frame.neighbors.length) {
          const w = frame.neighbors[frame.ni++];
          if (!indices.has(w)) {
            push(w);
          } else if (onStack.has(w)) {
            lowlink.set(frame.v, Math.min(lowlink.get(frame.v)!, indices.get(w)!));
          }
        } else {
          callStack.pop();
          if (callStack.length > 0) {
            const parent = callStack[callStack.length - 1];
            lowlink.set(parent.v, Math.min(lowlink.get(parent.v)!, lowlink.get(frame.v)!));
          }
          if (lowlink.get(frame.v) === indices.get(frame.v)) {
            const scc: string[] = [];
            while (true) {
              const w = stack.pop()!;
              onStack.delete(w);
              scc.push(w);
              if (w === frame.v) break;
            }
            const isSelfLoop =
              scc.length === 1 && this.getDirectDependents(scc[0]).includes(scc[0]);
            if (scc.length > 1 || isSelfLoop) {
              cycles.push(scc);
              for (const n of scc) cycleNodes.add(n);
            }
          }
        }
      }
    };

    for (const v of active) {
      if (!indices.has(v)) {
        strongConnect(v);
      }
    }

    return { cycles, cycleNodes };
  }

  /**
   * Kahn's topological sort over `subset` (or all formula nodes).
   * Upstream nodes always appear before downstream dependents, guaranteeing diamond
   * dependencies evaluate exactly once. Cyclic nodes are detected via Tarjan's SCC.
   */
  planEvaluation(dirtySeeds?: string[]): FormulaGraphSnapshot {
    const active = dirtySeeds && dirtySeeds.length > 0
      ? this.collectDirtySubgraph(dirtySeeds)
      : new Set(this.formulaNodes);

    const { cycles, cycleNodes } = this.detectCycles(active);

    // Build in-degree & adjacency over non-cyclic edges inside `active`
    const inDegree = new Map<string, number>();
    const outgoing = new Map<string, string[]>();
    for (const v of active) {
      inDegree.set(v, 0);
      outgoing.set(v, []);
    }

    for (const v of active) {
      const deps = this.getDirectDependents(v);
      for (const w of deps) {
        if (!active.has(w)) continue;
        // Skip internal cycle edges for Kahn ordering so acyclic dependents remain sorted
        if (cycleNodes.has(v) && cycleNodes.has(w)) continue;
        outgoing.get(v)!.push(w);
        inDegree.set(w, (inDegree.get(w) ?? 0) + 1);
      }
    }

    const queue: string[] = [];
    for (const [v, deg] of inDegree.entries()) {
      if (deg === 0) queue.push(v);
    }

    const topoOrder: string[] = [];
    let head = 0;
    while (head < queue.length) {
      const u = queue[head++];
      topoOrder.push(u);
      for (const w of outgoing.get(u) ?? []) {
        const nextDeg = (inDegree.get(w) ?? 1) - 1;
        inDegree.set(w, nextDeg);
        if (nextDeg === 0) queue.push(w);
      }
    }

    // Append any remaining nodes (should only happen if a partial edge slipped through)
    if (topoOrder.length < active.size) {
      const seen = new Set(topoOrder);
      for (const v of active) {
        if (!seen.has(v)) topoOrder.push(v);
      }
    }

    return { topoOrder, cycles, cycleNodes };
  }
}
