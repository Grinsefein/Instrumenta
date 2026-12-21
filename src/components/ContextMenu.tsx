import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface ContextMenuItem {
  label: string;
  shortcut?: string;
  icon?: ReactNode;
  disabled?: boolean;
  danger?: boolean;
  dividerBefore?: boolean;
  onClick: () => void;
}

interface ContextMenuProps {
  open: boolean;
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}

export function ContextMenu({ open, x, y, items, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const onScroll = () => onClose();
    window.addEventListener('mousedown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('mousedown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [open, onClose]);

  useLayoutEffect(() => {
    if (!open || !menuRef.current) return;
    const el = menuRef.current;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const left = Math.max(pad, Math.min(x, window.innerWidth - rect.width - pad));
    const top = Math.max(pad, Math.min(y, window.innerHeight - rect.height - pad));
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [open, x, y, items.length]);

  if (!open) return null;

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      style={{ left: x, top: y }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[120] min-w-[228px] max-w-[300px] bg-white border border-[#E1E3E1] rounded-xl shadow-[0_8px_24px_rgba(31,31,31,0.14)] py-1.5 select-none animate-[fadeIn_90ms_ease-out]"
    >
      {items.map((item, idx) => (
        <div key={`${item.label}-${idx}`}>
          {item.dividerBefore && <div className="my-1 border-t border-[#E8EAED]" />}
          <button
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              if (item.disabled) return;
              onClose();
              item.onClick();
            }}
            className={`w-full flex items-center justify-between gap-4 px-3.5 py-1.5 text-left text-[13px] transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
              item.danger
                ? 'text-[#B3261E] hover:bg-[#FCE8E6]'
                : 'text-[#1F1F1F] hover:bg-[#EDF2FA]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              {item.icon && <span className="w-4 h-4 shrink-0 flex items-center justify-center opacity-80">{item.icon}</span>}
              <span className="truncate">{item.label}</span>
            </span>
            {item.shortcut && (
              <span className="text-[11px] font-mono text-[#5F6368] shrink-0">{item.shortcut}</span>
            )}
          </button>
        </div>
      ))}
    </div>,
    document.body
  );
}
