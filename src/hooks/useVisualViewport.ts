import { useEffect, useState } from 'react';

export interface ViewportMetrics {
  /** Current visual viewport height in px */
  height: number;
  /** Current visual viewport width in px */
  width: number;
  /** Vertical offset of the visual viewport relative to the layout viewport */
  offsetTop: number;
  /** Estimated height obscured by an on-screen virtual keyboard in px */
  keyboardHeight: number;
  /** True when the virtual keyboard is likely open (> 120px height delta) */
  isKeyboardOpen: boolean;
  /** True for phone-sized viewports (< 768px) */
  isMobile: boolean;
  /** True for tablet-sized viewports (768px - 1024px inclusive) */
  isTablet: boolean;
  /** True when primary input device reports pointer: coarse */
  isCoarsePointer: boolean;
}

export const KEYBOARD_HEIGHT_THRESHOLD = 120;
export const MOBILE_BREAKPOINT = 768;
export const TABLET_MAX_BREAKPOINT = 1024;

/**
 * Pure helper computing visual viewport metrics and breakpoint flags.
 * Exported separately so it can be unit-tested without a DOM.
 */
export function computeViewportMetrics(params: {
  layoutHeight: number;
  visualHeight: number;
  visualWidth: number;
  offsetTop: number;
  isCoarsePointer: boolean;
}): ViewportMetrics {
  const height = Math.max(0, Math.round(params.visualHeight));
  const width = Math.max(0, Math.round(params.visualWidth));
  const offsetTop = Math.max(0, Math.round(params.offsetTop));
  const rawKeyboard = Math.round(params.layoutHeight - params.visualHeight - params.offsetTop);
  const keyboardHeight = Math.max(0, rawKeyboard);
  const isKeyboardOpen = keyboardHeight > KEYBOARD_HEIGHT_THRESHOLD;
  const isMobile = width < MOBILE_BREAKPOINT;
  const isTablet = width >= MOBILE_BREAKPOINT && width <= TABLET_MAX_BREAKPOINT;

  return {
    height,
    width,
    offsetTop,
    keyboardHeight,
    isKeyboardOpen,
    isMobile,
    isTablet,
    isCoarsePointer: params.isCoarsePointer,
  };
}

function readCurrentMetrics(): ViewportMetrics {
  if (typeof window === 'undefined') {
    return {
      height: 900,
      width: 1440,
      offsetTop: 0,
      keyboardHeight: 0,
      isKeyboardOpen: false,
      isMobile: false,
      isTablet: false,
      isCoarsePointer: false,
    };
  }

  const vv = window.visualViewport;
  const layoutHeight = window.innerHeight;
  const visualHeight = vv ? vv.height : window.innerHeight;
  const visualWidth = vv ? vv.width : window.innerWidth;
  const offsetTop = vv ? vv.offsetTop : 0;
  const isCoarsePointer =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;

  return computeViewportMetrics({
    layoutHeight,
    visualHeight,
    visualWidth,
    offsetTop,
    isCoarsePointer,
  });
}

function applyCssVars(metrics: ViewportMetrics): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.setProperty('--vvh', `${metrics.height}px`);
  root.style.setProperty('--keyboard-height', `${metrics.keyboardHeight}px`);
  root.dataset.keyboardOpen = metrics.isKeyboardOpen ? 'true' : 'false';
}

/**
 * Tracks `window.visualViewport` (height, width, offsetTop) via rAF-throttled
 * resize/scroll listeners and writes `--vvh` and `--keyboard-height` onto
 * `document.documentElement` without layout thrashing.
 */
export function useVisualViewport(): ViewportMetrics {
  const [metrics, setMetrics] = useState<ViewportMetrics>(() => {
    const initial = readCurrentMetrics();
    applyCssVars(initial);
    return initial;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let rafId: number | null = null;
    const coarseMq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)')
        : null;

    const flush = () => {
      rafId = null;
      const next = readCurrentMetrics();
      applyCssVars(next);
      setMetrics((prev) => {
        if (
          prev.height === next.height &&
          prev.width === next.width &&
          prev.offsetTop === next.offsetTop &&
          prev.keyboardHeight === next.keyboardHeight &&
          prev.isKeyboardOpen === next.isKeyboardOpen &&
          prev.isMobile === next.isMobile &&
          prev.isTablet === next.isTablet &&
          prev.isCoarsePointer === next.isCoarsePointer
        ) {
          return prev;
        }
        return next;
      });
    };

    const schedule = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(flush);
    };

    flush();

    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', schedule, { passive: true });
      vv.addEventListener('scroll', schedule, { passive: true });
    }
    window.addEventListener('resize', schedule, { passive: true });
    window.addEventListener('orientationchange', schedule, { passive: true });
    coarseMq?.addEventListener?.('change', schedule);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (vv) {
        vv.removeEventListener('resize', schedule);
        vv.removeEventListener('scroll', schedule);
      }
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      coarseMq?.removeEventListener?.('change', schedule);
    };
  }, []);

  return metrics;
}
