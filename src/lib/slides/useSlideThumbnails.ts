import { useEffect, useRef, useState } from 'react';
import type { SlidePage, SlideThemeBundle } from '../types';
import { computeSlideSignature, renderSlideToSvgDataUrl } from './slideThumbnails';

const THUMB_DEBOUNCE_MS = 250;

type IdleHandle = number;

function scheduleIdle(cb: () => void): { kind: 'idle' | 'timeout'; id: IdleHandle } {
  const win = typeof window !== 'undefined' ? window : undefined;
  if (win && 'requestIdleCallback' in win && typeof win.requestIdleCallback === 'function') {
    const id = win.requestIdleCallback(cb, { timeout: 500 });
    return { kind: 'idle', id };
  }
  const id = setTimeout(cb, 16) as unknown as number;
  return { kind: 'timeout', id };
}

function cancelIdle(handle: { kind: 'idle' | 'timeout'; id: IdleHandle }): void {
  const win = typeof window !== 'undefined' ? window : undefined;
  if (handle.kind === 'idle' && win && 'cancelIdleCallback' in win && typeof win.cancelIdleCallback === 'function') {
    win.cancelIdleCallback(handle.id);
    return;
  }
  clearTimeout(handle.id);
}

/**
 * Caches crisp offscreen SVG thumbnail data URLs per slide.id.
 * Dirty slides are debounced by 250ms and rendered via requestIdleCallback
 * so filmstrip and Grid View never mount dozens of live React editors.
 */
export function useSlideThumbnails(
  slides: SlidePage[],
  themeBackground: string,
  showSlideNumbers = false,
  themeBundle?: SlideThemeBundle,
): Record<string, string> {
  const cacheRef = useRef<Map<string, { sig: string; url: string }>>(new Map());
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const idleRef = useRef<Map<string, { kind: 'idle' | 'timeout'; id: IdleHandle }>>(new Map());
  const [urls, setUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    const aliveIds = new Set(slides.map((s) => s.id));

    // Prune deleted slides
    for (const id of Array.from(cacheRef.current.keys())) {
      if (!aliveIds.has(id)) {
        cacheRef.current.delete(id);
        const timer = timersRef.current.get(id);
        if (timer !== undefined) {
          clearTimeout(timer);
          timersRef.current.delete(id);
        }
        const idle = idleRef.current.get(id);
        if (idle) {
          cancelIdle(idle);
          idleRef.current.delete(id);
        }
      }
    }

    const immediateUpdates: Record<string, string> = {};
    let hasImmediate = false;

    slides.forEach((slide, idx) => {
      const slideNumber = idx + 1;
      const sig = computeSlideSignature(slide, themeBackground, slideNumber, showSlideNumbers, themeBundle);
      const cached = cacheRef.current.get(slide.id);

      if (cached && cached.sig === sig) {
        return;
      }

      // First-time unseen slide: generate quickly in idle slot without waiting 250ms
      // so initial load / newly added slide feels crisp, while edits debounce 250ms per slide.
      const existingTimer = timersRef.current.get(slide.id);
      if (existingTimer !== undefined) {
        clearTimeout(existingTimer);
        timersRef.current.delete(slide.id);
      }
      const existingIdle = idleRef.current.get(slide.id);
      if (existingIdle) {
        cancelIdle(existingIdle);
        idleRef.current.delete(slide.id);
      }

      const enqueueRender = () => {
        const handle = scheduleIdle(() => {
          idleRef.current.delete(slide.id);
          const url = renderSlideToSvgDataUrl(slide, themeBackground, {
            slideNumber,
            showSlideNumber: showSlideNumbers,
            themeBundle,
          });
          cacheRef.current.set(slide.id, { sig, url });
          setUrls((prev) => (prev[slide.id] === url ? prev : { ...prev, [slide.id]: url }));
        });
        idleRef.current.set(slide.id, handle);
      };

      if (!cached) {
        // Queue immediate idle snapshot for newly appearing slides
        enqueueRender();
      } else {
        const timer = setTimeout(() => {
          timersRef.current.delete(slide.id);
          enqueueRender();
        }, THUMB_DEBOUNCE_MS);
        timersRef.current.set(slide.id, timer);
      }
    });

    // Sync state map if slides were pruned
    setUrls((prev) => {
      let changed = hasImmediate;
      const next: Record<string, string> = {};
      for (const [id, val] of Object.entries(prev)) {
        if (aliveIds.has(id)) next[id] = val;
        else changed = true;
      }
      if (hasImmediate) Object.assign(next, immediateUpdates);
      return changed ? next : prev;
    });
  }, [slides, themeBackground, showSlideNumbers, themeBundle]);

  useEffect(() => {
    const timers = timersRef.current;
    const idles = idleRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      for (const h of idles.values()) cancelIdle(h);
      idles.clear();
    };
  }, []);

  return urls;
}
