import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Search,
  X,
} from 'lucide-react';
import type { ResolvedMenu, ResolvedMenuItem } from '../../lib/actions/actionRegistry';

interface MenuLevel {
  title: string;
  items: ResolvedMenuItem[];
}

export interface MobileMenuSheetProps {
  open: boolean;
  onClose: () => void;
  menus: ResolvedMenu[];
  accentColor: string;
  title?: string;
  onOpenCommandPalette?: () => void;
  onRestoreEditorFocus?: () => void;
}

const DISMISS_DRAG_THRESHOLD = 80;

function toMenuItemsFromRoots(menus: ResolvedMenu[]): ResolvedMenuItem[] {
  return menus.map((menu) => ({
    id: `root:${menu.id}`,
    label: menu.label,
    disabled: menu.items.length === 0,
    children: menu.items,
  }));
}

/**
 * Swipe-to-dismiss mobile drill-down menu bottom sheet (< 768px).
 * Eliminates hover-dependent desktop menus by turning `ActionRegistry`
 * hierarchies into >= 48px touch rows with slide-in submenus.
 */
export function MobileMenuSheet({
  open,
  onClose,
  menus,
  accentColor,
  title = 'Menu',
  onOpenCommandPalette,
  onRestoreEditorFocus,
}: MobileMenuSheetProps) {
  const [stack, setStack] = useState<MenuLevel[]>([]);
  const [slideDir, setSlideDir] = useState<'forward' | 'back'>('forward');
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const dragStartYRef = useRef<number | null>(null);
  const dragPointerIdRef = useRef<number | null>(null);

  const resetAndClose = useCallback(
    (restoreFocus = false) => {
      setStack([]);
      setDragOffset(0);
      setIsDragging(false);
      dragStartYRef.current = null;
      dragPointerIdRef.current = null;
      onClose();
      if (restoreFocus) {
        window.requestAnimationFrame(() => onRestoreEditorFocus?.());
      }
    },
    [onClose, onRestoreEditorFocus],
  );

  // Reset navigation stack whenever the sheet opens
  useEffect(() => {
    if (open) {
      setStack([]);
      setSlideDir('forward');
      setDragOffset(0);
      setIsDragging(false);
    }
  }, [open]);

  // Escape pops one level or closes the sheet
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (stack.length > 0) {
          setSlideDir('back');
          setStack((prev) => prev.slice(0, -1));
        } else {
          resetAndClose(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, stack.length, resetAndClose]);

  const handleBack = () => {
    setSlideDir('back');
    setStack((prev) => prev.slice(0, -1));
  };

  const handleItemTap = (item: ResolvedMenuItem) => {
    if (item.disabled) return;
    if (item.children && item.children.length > 0) {
      setSlideDir('forward');
      setStack((prev) => [...prev, { title: item.label, items: item.children ?? [] }]);
      return;
    }
    if (item.onClick) {
      resetAndClose(true);
      item.onClick();
    }
  };

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartYRef.current = e.clientY;
    dragPointerIdRef.current = e.pointerId;
    setIsDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId || dragStartYRef.current === null) return;
    const delta = Math.max(0, e.clientY - dragStartYRef.current);
    setDragOffset(delta);
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId) return;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    const shouldDismiss = dragOffset > DISMISS_DRAG_THRESHOLD;
    dragStartYRef.current = null;
    dragPointerIdRef.current = null;
    setIsDragging(false);
    if (shouldDismiss) {
      setDragOffset(0);
      resetAndClose(false);
    } else {
      setDragOffset(0);
    }
  };

  if (!open) return null;

  const isRoot = stack.length === 0;
  const activeLevel: MenuLevel = isRoot
    ? { title, items: toMenuItemsFromRoots(menus) }
    : stack[stack.length - 1];
  const animationKey = `${stack.length}:${activeLevel.title}`;

  return (
    <div
      className="no-print md:hidden fixed inset-0 z-[80] flex items-end justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={activeLevel.title}
      data-testid="mobile-menu-sheet"
    >
      {/* Backdrop scrim */}
      <div
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-[1px] transition-opacity"
        style={{ opacity: Math.max(0.15, 1 - dragOffset / 320) }}
        onClick={() => resetAndClose(false)}
      />

      {/* Bottom sheet */}
      <div
        style={{
          transform: dragOffset > 0 ? `translateY(${dragOffset}px)` : undefined,
          transition: isDragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
        className="relative w-full max-h-[82vh] flex flex-col bg-white rounded-t-[24px] shadow-[0_-8px_36px_rgba(15,23,42,0.18)] border-t border-slate-200/80 overflow-hidden wd-sheet-enter"
      >
        {/* Drag handle zone */}
        <div
          onPointerDown={handleDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragEnd}
          className="pt-2.5 pb-1.5 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing shrink-0"
          aria-hidden="true"
        >
          <span className="w-10 h-1 rounded-full bg-slate-300" />
        </div>

        {/* Sheet Header */}
        <div className="flex items-center justify-between gap-2 px-3 pb-2.5 border-b border-slate-100 shrink-0 min-h-[48px]">
          <div className="flex items-center gap-1.5 min-w-0">
            {!isRoot ? (
              <button
                type="button"
                data-testid="mobile-menu-back"
                onClick={handleBack}
                aria-label="Back"
                className="w-10 h-10 -ml-1 rounded-full flex items-center justify-center text-[#1F1F1F] hover:bg-slate-100 active:bg-slate-200 transition-colors shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            ) : null}
            <h2
              data-testid="mobile-menu-title"
              className="font-display text-[17px] font-semibold text-[#1F1F1F] truncate px-1"
            >
              {activeLevel.title}
            </h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isRoot && onOpenCommandPalette && (
              <button
                type="button"
                onClick={() => {
                  resetAndClose(false);
                  onOpenCommandPalette();
                }}
                aria-label="Search menus"
                className="w-10 h-10 rounded-full flex items-center justify-center text-[#444746] hover:bg-slate-100 active:bg-slate-200 transition-colors cursor-pointer"
              >
                <Search className="w-5 h-5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => resetAndClose(false)}
              aria-label="Close menu"
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#444746] hover:bg-slate-100 active:bg-slate-200 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Drill-down scrollable list */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          <div
            key={animationKey}
            className={
              slideDir === 'forward' ? 'wd-submenu-slide-in-right py-1.5' : 'wd-submenu-slide-in-left py-1.5'
            }
          >
            {activeLevel.items.map((item) => {
              const Icon = item.icon;
              const hasChildren = Boolean(item.children && item.children.length > 0);
              return (
                <div key={item.id}>
                  {item.dividerBefore && (
                    <div className="my-1.5 border-t border-slate-100 mx-4" role="separator" />
                  )}
                  <button
                    type="button"
                    data-testid={`mobile-menu-item-${item.id}`}
                    disabled={item.disabled}
                    onClick={() => handleItemTap(item)}
                    className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left text-[15px] text-[#1F1F1F] hover:bg-slate-50 active:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-3.5 min-w-0 flex-1">
                      {Icon ? (
                        <Icon className="w-5 h-5 text-[#5F6368] shrink-0" />
                      ) : item.checked !== undefined ? (
                        <span className="w-5 h-5 flex items-center justify-center shrink-0">
                          {item.checked ? (
                            <Check className="w-4 h-4" style={{ color: accentColor }} />
                          ) : null}
                        </span>
                      ) : !isRoot ? (
                        <span className="w-5 h-5 shrink-0" aria-hidden="true" />
                      ) : null}

                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium leading-snug">{item.label}</span>
                        {(item.sublabel || (item.disabled && item.disabledReason)) && (
                          <span className="block truncate text-xs text-[#5F6368] leading-snug mt-0.5">
                            {item.disabled && item.disabledReason
                              ? item.disabledReason
                              : item.sublabel}
                          </span>
                        )}
                      </span>
                    </span>

                    <span className="flex items-center gap-2 shrink-0">
                      {item.checked && Icon ? (
                        <Check className="w-4 h-4" style={{ color: accentColor }} />
                      ) : null}
                      {hasChildren && (
                        <ChevronRight className="w-5 h-5 text-[#80868B]" />
                      )}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
