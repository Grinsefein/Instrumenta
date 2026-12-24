import { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import type { ResolvedMenu } from '../lib/actions/actionRegistry';

interface MenuBarProps {
  menus: ResolvedMenu[];
  accentColor: string;
  onRestoreEditorFocus?: () => void;
}

interface Pt {
  x: number;
  y: number;
}

function pointInTriangle(p: Pt, a: Pt, b: Pt, c: Pt): boolean {
  const sign = (p1: Pt, p2: Pt, p3: Pt) =>
    (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
  const d1 = sign(p, a, b);
  const d2 = sign(p, b, c);
  const d3 = sign(p, c, a);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

/**
 * Google Workspace parity MenuBar:
 * - Triangular safe-zone hover-intent (~150ms delay) so diagonal pointer travel into a submenu never closes it early.
 * - Full keyboard navigation: Alt+<mnemonic>, Arrow Up/Down/Left/Right, Enter/Space, Escape.
 * - Restores focus to the active editor surface when closed via Escape or item execution.
 */
export function MenuBar({ menus, accentColor, onRestoreEditorFocus }: MenuBarProps) {
  const [openMenuIdx, setOpenMenuIdx] = useState<number | null>(null);
  const [openSubPath, setOpenSubPath] = useState<string | null>(null);
  const [activeItemIdx, setActiveItemIdx] = useState<number>(-1);
  const [activeSubIdx, setActiveSubIdx] = useState<number>(-1);

  const barRef = useRef<HTMLDivElement | null>(null);
  const submenuRef = useRef<HTMLDivElement | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const lastMouseRef = useRef<Pt>({ x: 0, y: 0 });
  const prevMouseRef = useRef<Pt>({ x: 0, y: 0 });

  const clearHoverTimer = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  const closeMenus = (restoreFocus = false) => {
    clearHoverTimer();
    setOpenMenuIdx(null);
    setOpenSubPath(null);
    setActiveItemIdx(-1);
    setActiveSubIdx(-1);
    if (restoreFocus) {
      window.requestAnimationFrame(() => onRestoreEditorFocus?.());
    }
  };

  const focusTopButton = (idx: number) => {
    const btn = barRef.current?.querySelectorAll<HTMLButtonElement>('[data-menubar-btn="true"]')[idx];
    btn?.focus();
  };

  useEffect(() => {
    return () => clearHoverTimer();
  }, []);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        closeMenus(false);
      }
    };
    const onMouseMove = (e: MouseEvent) => {
      prevMouseRef.current = lastMouseRef.current;
      lastMouseRef.current = { x: e.clientX, y: e.clientY };
    };
    const onGlobalKey = (e: KeyboardEvent) => {
      // Alt+<mnemonic> shortcut to jump straight into a menu (e.g. Alt+F, Alt+E, Alt+V, Alt+H)
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key.length === 1) {
        const key = e.key.toLowerCase();
        const matchIdx = menus.findIndex((m) => m.mnemonic === key);
        if (matchIdx >= 0) {
          // Do not intercept if user is composing or if another modal dialog is open
          if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
          e.preventDefault();
          e.stopPropagation();
          clearHoverTimer();
          setOpenMenuIdx(matchIdx);
          setOpenSubPath(null);
          setActiveItemIdx(0);
          setActiveSubIdx(-1);
          focusTopButton(matchIdx);
          return;
        }
      }
      if (e.key === 'Escape' && openMenuIdx !== null) {
        e.preventDefault();
        e.stopPropagation();
        if (openSubPath) {
          setOpenSubPath(null);
          setActiveSubIdx(-1);
        } else {
          closeMenus(true);
        }
      }
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('keydown', onGlobalKey, true);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('keydown', onGlobalKey, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menus, openMenuIdx, openSubPath]);

  const isAimingAtOpenSubmenu = (): boolean => {
    if (!openSubPath || !submenuRef.current) return false;
    const rect = submenuRef.current.getBoundingClientRect();
    const prev = prevMouseRef.current;
    const curr = lastMouseRef.current;
    // Moving right toward the submenu's outer top-left / bottom-left edge triangle
    if (curr.x <= prev.x) return false;
    const topEdge: Pt = { x: rect.left, y: Math.max(0, rect.top - 12) };
    const botEdge: Pt = { x: rect.left, y: Math.min(window.innerHeight, rect.bottom + 12) };
    return pointInTriangle(curr, prev, topEdge, botEdge);
  };

  const scheduleItemHover = (menuIdx: number, itemIdx: number, hasChildren: boolean) => {
    const pathKey = `${menuIdx}:${itemIdx}`;
    const delay = isAimingAtOpenSubmenu() ? 220 : 150;
    clearHoverTimer();
    if (!openSubPath || openSubPath === pathKey) {
      setActiveItemIdx(itemIdx);
      hoverTimerRef.current = window.setTimeout(() => {
        setOpenSubPath(hasChildren ? pathKey : null);
        setActiveSubIdx(-1);
      }, 150);
      return;
    }
    hoverTimerRef.current = window.setTimeout(() => {
      setActiveItemIdx(itemIdx);
      setOpenSubPath(hasChildren ? pathKey : null);
      setActiveSubIdx(-1);
    }, delay);
  };

  const handleBarKeyDown = (e: React.KeyboardEvent, idx: number) => {
    const menu = menus[idx];
    if (!menu) return;
    const isOpen = openMenuIdx === idx;

    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpenMenuIdx(idx);
        setOpenSubPath(null);
        setActiveItemIdx(0);
        setActiveSubIdx(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        focusTopButton((idx + 1) % menus.length);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        focusTopButton((idx - 1 + menus.length) % menus.length);
      }
      return;
    }

    const items = menu.items;
    const openSubItem = openSubPath?.startsWith(`${idx}:`)
      ? items[Number(openSubPath.split(':')[1])]
      : undefined;
    const subChildren = openSubItem?.children ?? [];

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (openSubPath) {
        setOpenSubPath(null);
        setActiveSubIdx(-1);
      } else {
        closeMenus(true);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (openSubPath && subChildren.length > 0) {
        setActiveSubIdx((prev) => (prev + 1) % subChildren.length);
      } else {
        setActiveItemIdx((prev) => (prev + 1) % items.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (openSubPath && subChildren.length > 0) {
        setActiveSubIdx((prev) => (prev - 1 + subChildren.length) % subChildren.length);
      } else {
        setActiveItemIdx((prev) => (prev - 1 + items.length) % items.length);
      }
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      const active = items[activeItemIdx];
      if (!openSubPath && active?.children && active.children.length > 0) {
        setOpenSubPath(`${idx}:${activeItemIdx}`);
        setActiveSubIdx(0);
      } else {
        const nextIdx = (idx + 1) % menus.length;
        setOpenMenuIdx(nextIdx);
        setOpenSubPath(null);
        setActiveItemIdx(0);
        setActiveSubIdx(-1);
        focusTopButton(nextIdx);
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (openSubPath) {
        setOpenSubPath(null);
        setActiveSubIdx(-1);
      } else {
        const prevIdx = (idx - 1 + menus.length) % menus.length;
        setOpenMenuIdx(prevIdx);
        setOpenSubPath(null);
        setActiveItemIdx(0);
        setActiveSubIdx(-1);
        focusTopButton(prevIdx);
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (openSubPath && activeSubIdx >= 0) {
        const sub = subChildren[activeSubIdx];
        if (sub && !sub.disabled) {
          e.preventDefault();
          closeMenus(false);
          sub.onClick?.();
        }
      } else if (activeItemIdx >= 0) {
        const item = items[activeItemIdx];
        if (item && !item.disabled) {
          e.preventDefault();
          if (item.children && item.children.length > 0) {
            setOpenSubPath(`${idx}:${activeItemIdx}`);
            setActiveSubIdx(0);
          } else {
            closeMenus(false);
            item.onClick?.();
          }
        }
      }
    }
  };

  return (
    <div
      ref={barRef}
      role="menubar"
      className="hidden md:flex items-center gap-0.5 mt-0.5 h-[24px] col-span-2 lg:col-span-1 col-start-1 row-start-2 lg:pl-[76px]"
    >
      {menus.map((menu, idx) => {
        const isOpen = openMenuIdx === idx;
        return (
          <div key={menu.id} className="relative">
            <button
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={isOpen}
              data-menubar-btn="true"
              data-testid={`menubar-${menu.id}`}
              onClick={() => {
                clearHoverTimer();
                const next = isOpen ? null : idx;
                setOpenMenuIdx(next);
                setOpenSubPath(null);
                setActiveItemIdx(next !== null ? 0 : -1);
                setActiveSubIdx(-1);
              }}
              onKeyDown={(e) => handleBarKeyDown(e, idx)}
              onMouseEnter={() => {
                if (openMenuIdx !== null && openMenuIdx !== idx) {
                  clearHoverTimer();
                  setOpenMenuIdx(idx);
                  setOpenSubPath(null);
                  setActiveItemIdx(-1);
                  setActiveSubIdx(-1);
                }
              }}
              className={`px-1 lg:px-2 py-0.5 text-[11px] lg:text-[13px] rounded-md transition-colors whitespace-nowrap leading-5 cursor-pointer ${
                isOpen
                  ? 'bg-[#E1E7F0] text-[#1F1F1F] font-medium'
                  : 'text-[#444746] hover:bg-[#E8EDF5] hover:text-[#1F1F1F]'
              }`}
            >
              {menu.label}
            </button>

            {isOpen && (
              <div
                role="menu"
                className="absolute left-0 top-full mt-1 min-w-[260px] bg-white border border-[#E1E3E1] rounded-xl shadow-[0_8px_24px_rgba(31,31,31,0.14)] py-1.5 z-50 overflow-visible"
              >
                {menu.items.map((item, i) => {
                  const hasChildren = Boolean(item.children && item.children.length > 0);
                  const pathKey = `${idx}:${i}`;
                  const isSubOpen = hasChildren && openSubPath === pathKey;
                  const isActiveRow = activeItemIdx === i && !openSubPath;
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.id}
                      className="relative"
                      onMouseEnter={() => scheduleItemHover(idx, i, hasChildren)}
                    >
                      {item.dividerBefore && <div className="my-1 border-t border-[#E8EAED]" />}
                      <button
                        type="button"
                        role="menuitem"
                        aria-haspopup={hasChildren ? 'menu' : undefined}
                        aria-expanded={hasChildren ? isSubOpen : undefined}
                        aria-disabled={item.disabled}
                        disabled={item.disabled}
                        title={item.disabled ? item.disabledReason : undefined}
                        onClick={() => {
                          clearHoverTimer();
                          if (hasChildren) {
                            setOpenSubPath(isSubOpen ? null : pathKey);
                            setActiveSubIdx(0);
                            return;
                          }
                          closeMenus(false);
                          item.onClick?.();
                        }}
                        className={`w-full flex items-center justify-between gap-3 px-3 py-1.5 text-left text-[13px] text-[#1F1F1F] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                          isSubOpen || isActiveRow ? 'bg-[#EDF2FA]' : 'hover:bg-[#EDF2FA]'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-4 h-4 shrink-0 flex items-center justify-center"
                            style={{ color: item.checked ? accentColor : '#5F6368' }}
                          >
                            {item.checked ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : Icon ? (
                              <Icon className="w-3.5 h-3.5" />
                            ) : null}
                          </span>
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          {item.shortcut && (
                            <span className="text-[11px] text-[#5F6368] font-mono">
                              {item.shortcut}
                            </span>
                          )}
                          {hasChildren && <ChevronRight className="w-3.5 h-3.5 text-[#5F6368]" />}
                        </span>
                      </button>

                      {isSubOpen && item.children && (
                        <div
                          ref={submenuRef}
                          role="menu"
                          onMouseEnter={clearHoverTimer}
                          className="absolute left-full top-[-6px] ml-0.5 min-w-[244px] max-h-[400px] overflow-y-auto thin-scrollbar bg-white border border-[#E1E3E1] rounded-xl shadow-[0_8px_24px_rgba(31,31,31,0.14)] py-1.5 z-[60]"
                        >
                          {item.children.map((sub, j) => {
                            const SubIcon = sub.icon;
                            return (
                              <div key={sub.id}>
                                {sub.dividerBefore && <div className="my-1 border-t border-[#E8EAED]" />}
                                <button
                                  type="button"
                                  role="menuitem"
                                  aria-disabled={sub.disabled}
                                  disabled={sub.disabled}
                                  title={sub.disabled ? sub.disabledReason : undefined}
                                  onMouseEnter={() => setActiveSubIdx(j)}
                                  onClick={() => {
                                    closeMenus(false);
                                    sub.onClick?.();
                                  }}
                                  className={`w-full flex items-center justify-between gap-3 px-3 py-1.5 text-left text-[13px] text-[#1F1F1F] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                                    activeSubIdx === j ? 'bg-[#EDF2FA]' : 'hover:bg-[#EDF2FA]'
                                  }`}
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    <span
                                      className="w-4 h-4 shrink-0 flex items-center justify-center"
                                      style={{ color: sub.checked ? accentColor : '#5F6368' }}
                                    >
                                      {sub.checked ? (
                                        <Check className="w-3.5 h-3.5" />
                                      ) : SubIcon ? (
                                        <SubIcon className="w-3.5 h-3.5" />
                                      ) : null}
                                    </span>
                                    <span className="truncate">
                                      {sub.label}
                                      {sub.sublabel ? (
                                        <span className="ml-1.5 text-[11px] text-[#5F6368]">
                                          {sub.sublabel}
                                        </span>
                                      ) : null}
                                    </span>
                                  </span>
                                  {sub.shortcut && (
                                    <span className="text-[11px] text-[#5F6368] font-mono shrink-0">
                                      {sub.shortcut}
                                    </span>
                                  )}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
