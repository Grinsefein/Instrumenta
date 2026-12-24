import test from 'node:test';
import assert from 'node:assert/strict';
import { FormulaDependencyGraph, nodeId } from './formulaGraph';

test('Kahn topological sort orders diamond dependencies so each node evaluates once', () => {
  const g = new FormulaDependencyGraph();
  const A = nodeId('S', 0, 0);
  const B = nodeId('S', 1, 0);
  const C = nodeId('S', 1, 1);
  const D = nodeId('S', 2, 0);
  g.setDependencies(A, [], []);
  g.setDependencies(B, [A], []);
  g.setDependencies(C, [A], []);
  g.setDependencies(D, [B, C], []);

  const plan = g.planEvaluation();
  assert.equal(plan.cycles.length, 0);
  assert.equal(plan.topoOrder.length, 4);
  assert.equal(new Set(plan.topoOrder).size, 4);
  assert.ok(plan.topoOrder.indexOf(A) < plan.topoOrder.indexOf(B));
  assert.ok(plan.topoOrder.indexOf(A) < plan.topoOrder.indexOf(C));
  assert.ok(plan.topoOrder.indexOf(B) < plan.topoOrder.indexOf(D));
  assert.ok(plan.topoOrder.indexOf(C) < plan.topoOrder.indexOf(D));
});

test('Tarjan SCC detects self-loops and multi-node cycles', () => {
  const g = new FormulaDependencyGraph();
  const selfNode = nodeId('S', 0, 0);
  const c1 = nodeId('S', 1, 0);
  const c2 = nodeId('S', 1, 1);
  const c3 = nodeId('S', 1, 2);
  const ok = nodeId('S', 2, 0);

  g.setDependencies(selfNode, [selfNode], []);
  g.setDependencies(c1, [c3], []);
  g.setDependencies(c2, [c1], []);
  g.setDependencies(c3, [c2], []);
  g.setDependencies(ok, [nodeId('S', 9, 9)], []);

  const { cycles, cycleNodes } = g.detectCycles();
  assert.equal(cycles.length, 2);
  assert.ok(cycleNodes.has(selfNode));
  assert.ok(cycleNodes.has(c1));
  assert.ok(cycleNodes.has(c2));
  assert.ok(cycleNodes.has(c3));
  assert.ok(!cycleNodes.has(ok));
});

test('dirty subgraph pruning uses Interval Tree range dependencies', () => {
  const g = new FormulaDependencyGraph();
  const sumCell = nodeId('S', 10, 0);
  const pctCell = nodeId('S', 11, 0);
  const unrelated = nodeId('S', 20, 5);

  g.setDependencies(sumCell, [], [{ sheetName: 'S', r1: 0, c1: 0, r2: 9, c2: 0 }]);
  g.setDependencies(pctCell, [sumCell], []);
  g.setDependencies(unrelated, [nodeId('S', 50, 5)], []);

  const plan = g.planEvaluation([nodeId('S', 4, 0)]);
  assert.deepEqual(plan.topoOrder, [sumCell, pctCell]);
});
