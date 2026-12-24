import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNextDuplicateOffset,
  DEFAULT_DUPLICATE_OFFSET,
  reconcileSmartDuplicateSelection,
  recordDuplicateCreated,
  recordPostDuplicateMove,
} from './powerDuplicate';

describe('smart power-duplicate (Ctrl+D)', () => {
  it('defaults to (+24, +24) then repeats the exact user-dragged step delta', () => {
    // Step 1: First Ctrl+D on element A
    const off1 = computeNextDuplicateOffset(null, 'A');
    assert.deepEqual(off1, { x: DEFAULT_DUPLICATE_OFFSET, y: DEFAULT_DUPLICATE_OFFSET });
    let state = recordDuplicateCreated(null, 'A', { x: 100, y: 100 }, 'B', off1);

    // Step 2: User drags clone B to (220, 140) -> delta relative to A is (+120, +40)
    state = recordPostDuplicateMove(state, 'B', { x: 220, y: 140 })!;
    assert.equal(state.stepReady, true);
    assert.equal(state.dx, 120);
    assert.equal(state.dy, 40);

    // Step 3: Next Ctrl+D on B uses (+120, +40)
    const off2 = computeNextDuplicateOffset(state, 'B');
    assert.deepEqual(off2, { x: 120, y: 40 });
    state = recordDuplicateCreated(state, 'B', { x: 220, y: 140 }, 'C', off2);

    // Step 4: Repeated Ctrl+D on C keeps stamping (+120, +40)
    const off3 = computeNextDuplicateOffset(state, 'C');
    assert.deepEqual(off3, { x: 120, y: 40 });
  });

  it('resets smart duplicate chain when selecting an unrelated element', () => {
    const state = recordDuplicateCreated(null, 'A', { x: 10, y: 10 }, 'B', { x: 24, y: 24 });
    assert.equal(reconcileSmartDuplicateSelection(state, 'B'), state);
    assert.equal(reconcileSmartDuplicateSelection(state, 'Z'), null);
    assert.equal(reconcileSmartDuplicateSelection(state, null), null);
  });
});
