import type { Point } from './geometry';

export interface SmartDuplicateState {
  sourceId: string;
  lastCloneId: string;
  sourcePos: Point;
  dx: number;
  dy: number;
  /** True once user moved the cloned element (or repeated a custom step). */
  stepReady: boolean;
}

export const DEFAULT_DUPLICATE_OFFSET = 24;

/**
 * Computes the (dx, dy) offset to use when pressing Ctrl+D on `selectedId`.
 * If `selectedId` is the most recently duplicated clone, repeats the tracked step delta;
 * otherwise starts fresh with (+24, +24).
 */
export function computeNextDuplicateOffset(
  state: SmartDuplicateState | null,
  selectedId: string,
): Point {
  if (state && state.lastCloneId === selectedId) {
    return { x: state.dx, y: state.dy };
  }
  return { x: DEFAULT_DUPLICATE_OFFSET, y: DEFAULT_DUPLICATE_OFFSET };
}

/**
 * Creates the next SmartDuplicateState after cloning `sourceEl` into `cloneId`.
 */
export function recordDuplicateCreated(
  prevState: SmartDuplicateState | null,
  sourceId: string,
  sourcePos: Point,
  cloneId: string,
  usedOffset: Point,
): SmartDuplicateState {
  const continuingChain = Boolean(prevState && prevState.lastCloneId === sourceId);
  return {
    sourceId,
    lastCloneId: cloneId,
    sourcePos: { x: sourcePos.x, y: sourcePos.y },
    dx: usedOffset.x,
    dy: usedOffset.y,
    stepReady: continuingChain ? prevState!.stepReady : false,
  };
}

/**
 * Records a user move on an element. If the moved element is the latest clone,
 * updates the tracked (dx, dy) delta relative to its source element so the next
 * Ctrl+D repeats that exact step offset!
 */
export function recordPostDuplicateMove(
  state: SmartDuplicateState | null,
  movedId: string,
  newPos: Point,
): SmartDuplicateState | null {
  if (!state) return null;
  if (state.lastCloneId !== movedId) return state;
  return {
    ...state,
    dx: Math.round(newPos.x - state.sourcePos.x),
    dy: Math.round(newPos.y - state.sourcePos.y),
    stepReady: true,
  };
}

/**
 * Clears smart-duplicate state if the user selects an element outside the active clone chain.
 */
export function reconcileSmartDuplicateSelection(
  state: SmartDuplicateState | null,
  selectedId: string | null,
): SmartDuplicateState | null {
  if (!state || !selectedId) return null;
  if (selectedId === state.lastCloneId) return state;
  return null;
}
