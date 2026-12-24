import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';

export interface TabletToolbarOverflowProps {
  children: ReactNode;
  accentBg: string;
  accentColor: string;
  /** True on tablet viewports (768px - 1024px) */
  isTablet: boolean;
  /** True on mobile viewports (< 768px) */
  isMobile: boolean;
  /** When true, hide the desktop/tablet toolbar pill on mobile (< 768px) because the accessory bar handles editing */
  hideOnMobile?: boolean;
}

/**
 * Pill formatting toolbar container that:
 * - Preserves full single-row desktop layout (> 1024px)
 * - On tablets (768px - 1024px), keeps the desktop-style single row and
 *   automatically shows a `⋯ More` overflow popover instead of clipping
 *   or wrapping into multiple rows
 * - Gracefully hides or scrolls horizontally on mobile (< 768px)
 */
export function TabletToolbarOverflow({
  children,
  accentBg,
  accentColor,
  isTablet,
  isMobile,
  hideOnMobile = false,
}: TabletToolbarOverflowProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);

  const [hasOverflow, setHasOverflow] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);

  const measure = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setHasOverflow(el.scrollWidth > el.clientWidth + 4);
  }, []);

  useEffect(() => {
    measure();
    const el = scrollerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      measure();
    });
    ro.observe(el);
    // Also watch first child in case toolbar buttons mount asynchronously
    if (el.firstElementChild) {
      ro.observe(el.firstElementChild);
    }
    return () => ro.disconnect();
  }, [measure, isTablet, isMobile, children]);

  useEffect(() => {
    if (!isTablet || !hasOverflow) {
      setPopoverOpen(false);
    }
  }, [isTablet, hasOverflow]);

  useEffect(() => {
    if (!popoverOpen) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        moreBtnRef.current?.contains(target)
      ) {
        return;
      }
      setPopoverOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setPopoverOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [popoverOpen]);

  if (hideOnMobile && isMobile) return null;

  const showTabletOverflow = isTablet && hasOverflow;

  return (
    <div ref={wrapperRef} className="relative z-10 mt-1.5 mb-1">
      <div
        style={{ backgroundColor: accentBg }}
        className="min-h-[38px] px-3 py-1 rounded-full flex items-center gap-1"
      >
        <div
          ref={scrollerRef}
          className={`flex-1 min-w-0 flex items-center gap-1 flex-nowrap ${
            showTabletOverflow
              ? 'overflow-hidden [mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent_100%)]'
              : 'overflow-x-auto thin-scrollbar'
          }`}
        >
          {children}
        </div>

        {showTabletOverflow && (
          <button
            ref={moreBtnRef}
            type="button"
            data-testid="tablet-toolbar-more"
            aria-label="More formatting tools"
            aria-expanded={popoverOpen}
            aria-haspopup="true"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setPopoverOpen((v) => !v)}
            style={
              popoverOpen
                ? { backgroundColor: `${accentColor}1A`, color: accentColor }
                : undefined
            }
            className="ml-1 w-8 h-7 rounded-full inline-flex items-center justify-center text-[#444746] hover:bg-black/5 active:bg-black/10 shrink-0 transition-colors cursor-pointer"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
        )}
      </div>

      {showTabletOverflow && popoverOpen && (
        <div
          ref={popoverRef}
          data-testid="tablet-toolbar-popover"
          role="toolbar"
          aria-label="All formatting tools"
          onMouseDown={(e) => e.preventDefault()}
          className="absolute right-0 top-[calc(100%+6px)] z-[65] max-w-[min(680px,calc(100vw-24px))] bg-white rounded-2xl border border-slate-200 shadow-[0_12px_32px_rgba(15,23,42,0.16)] p-2.5 flex flex-wrap items-center gap-1"
        >
          {children}
        </div>
      )}
    </div>
  );
}
