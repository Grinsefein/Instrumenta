import { useCallback, useEffect, useRef } from 'react';
import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';

export const DEFAULT_LONG_PRESS_DELAY = 500;
export const DEFAULT_LONG_PRESS_MOVE_THRESHOLD = 8;

export interface LongPressPoint {
  x: number;
  y: number;
}

/**
 * Pure helper checking whether a pointer has exceeded the movement threshold
 * (strictly `< threshold` stays valid; `>= threshold` cancels the long press).
 */
export function isWithinMoveThreshold(
  start: LongPressPoint,
  current: LongPressPoint,
  threshold: number = DEFAULT_LONG_PRESS_MOVE_THRESHOLD,
): boolean {
  const dx = current.x - start.x;
  const dy = current.y - start.y;
  return dx * dx + dy * dy < threshold * threshold;
}

export interface LongPressEvent {
  clientX: number;
  clientY: number;
  pointerType: string;
  target: EventTarget | null;
}

export interface UseLongPressOptions {
  /** Invoked when a touch/pen/mouse pointer stays down past `delay` without drifting. */
  onLongPress: (event: LongPressEvent) => void;
  /** Hold duration in milliseconds. Defaults to 500ms. */
  delay?: number;
  /** Maximum Euclidean drift in pixels before cancelling. Defaults to 8px. */
  moveThreshold?: number;
  /** Disable gesture handling. */
  disabled?: boolean;
  /** Only trigger for touch/pen pointers (ignore desktop mouse holds). Defaults to false. */
  touchOnly?: boolean;
}

export interface LongPressHandlers<T extends HTMLElement = HTMLElement> {
  onPointerDown: (e: ReactPointerEvent<T>) => void;
  onPointerMove: (e: ReactPointerEvent<T>) => void;
  onPointerUp: (e: ReactPointerEvent<T>) => void;
  onPointerCancel: (e: ReactPointerEvent<T>) => void;
  onPointerLeave: (e: ReactPointerEvent<T>) => void;
  onClickCapture: (e: ReactMouseEvent<T>) => void;
  onContextMenu: (e: ReactMouseEvent<T>) => void;
}

/**
 * Unified long-press helper (500ms hold, < 8px movement threshold) for opening
 * contextual bottom sheets or menus on touch devices without breaking scrolling
 * or trailing click handlers.
 */
export function useLongPress<T extends HTMLElement = HTMLElement>({
  onLongPress,
  delay = DEFAULT_LONG_PRESS_DELAY,
  moveThreshold = DEFAULT_LONG_PRESS_MOVE_THRESHOLD,
  disabled = false,
  touchOnly = false,
}: UseLongPressOptions): LongPressHandlers<T> {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPointRef = useRef<LongPressPoint | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const firedRef = useRef(false);
  const callbackRef = useRef(onLongPress);

  useEffect(() => {
    callbackRef.current = onLongPress;
  }, [onLongPress]);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startPointRef.current = null;
    activePointerIdRef.current = null;
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<T>) => {
      if (disabled) return;
      if (touchOnly && e.pointerType === 'mouse') return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      clearTimer();
      firedRef.current = false;
      activePointerIdRef.current = e.pointerId;
      startPointRef.current = { x: e.clientX, y: e.clientY };

      const snapshot: LongPressEvent = {
        clientX: e.clientX,
        clientY: e.clientY,
        pointerType: e.pointerType,
        target: e.currentTarget,
      };

      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        startPointRef.current = null;
        firedRef.current = true;
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try {
            navigator.vibrate(10);
          } catch {
            // Ignore vibration permission failures
          }
        }
        callbackRef.current(snapshot);
      }, delay);
    },
    [clearTimer, delay, disabled, touchOnly],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<T>) => {
      if (activePointerIdRef.current !== e.pointerId || !startPointRef.current) return;
      if (
        !isWithinMoveThreshold(
          startPointRef.current,
          { x: e.clientX, y: e.clientY },
          moveThreshold,
        )
      ) {
        clearTimer();
      }
    },
    [clearTimer, moveThreshold],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<T>) => {
      if (activePointerIdRef.current === e.pointerId) {
        clearTimer();
      }
    },
    [clearTimer],
  );

  const onPointerCancel = useCallback(() => {
    clearTimer();
  }, [clearTimer]);

  const onPointerLeave = useCallback(
    (e: ReactPointerEvent<T>) => {
      if (activePointerIdRef.current === e.pointerId) {
        clearTimer();
      }
    },
    [clearTimer],
  );

  const onClickCapture = useCallback((e: ReactMouseEvent<T>) => {
    if (firedRef.current) {
      e.preventDefault();
      e.stopPropagation();
      firedRef.current = false;
    }
  }, []);

  const onContextMenu = useCallback(
    (e: ReactMouseEvent<T>) => {
      if (firedRef.current) {
        e.preventDefault();
        return;
      }
      if (!disabled && !touchOnly && e.buttons === 0) {
        // Allow native right-click on desktop mouse, suppress only after touch long-press
      }
    },
    [disabled, touchOnly],
  );

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onPointerLeave,
    onClickCapture,
    onContextMenu,
  };
}
