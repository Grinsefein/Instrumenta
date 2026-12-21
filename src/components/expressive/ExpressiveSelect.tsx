import { useState, useRef, useEffect, useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check, X } from 'lucide-react';

export interface ExpressiveSelectOption<T extends string = string> {
  value: T;
  label: string;
  shortLabel?: string;
  description?: string;
  leading?: ReactNode;
  stylePreview?: React.CSSProperties;
}

interface ExpressiveSelectProps<T extends string = string> {
  value: T;
  options: ExpressiveSelectOption<T>[];
  onChange: (value: T) => void;
  label?: string;
  ariaLabel?: string;
  compact?: boolean;
  fullWidth?: boolean;
  disabled?: boolean;
  accent?: string;
  accentTint?: string;
  leadingIcon?: ReactNode;
  triggerClassName?: string;
  placement?: 'bottom-start' | 'bottom-end';
  testId?: string;
}

function useIsMobile(breakpoint = 768) {
  const [mobile, setMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < breakpoint : false
  );
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
    const update = () => setMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [breakpoint]);
  return mobile;
}

export function ExpressiveSelect<T extends string = string>({
  value,
  options,
  onChange,
  label,
  ariaLabel,
  compact = false,
  fullWidth = false,
  disabled = false,
  accent = '#0B57D0',
  accentTint = '#D3E3FD',
  leadingIcon,
  triggerClassName = '',
  placement = 'bottom-start',
  testId,
}: ExpressiveSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; minWidth: number }>({
    top: 0,
    left: 0,
    minWidth: 180,
  });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const isMobile = useIsMobile();
  const listId = useId();

  const activeOpt = options.find((o) => o.value === value) ?? options[0];

  const computePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const minWidth = Math.max(rect.width, 196);
    const estHeight = Math.min(options.length * 46 + 16, 320);
    let top = rect.bottom + 6;
    if (top + estHeight > window.innerHeight - 12 && rect.top - estHeight > 12) {
      top = rect.top - estHeight - 6;
    }
    let left = placement === 'bottom-end' ? rect.right - minWidth : rect.left;
    left = Math.max(12, Math.min(left, window.innerWidth - minWidth - 12));
    setCoords({ top, left, minWidth });
  };

  const toggleOpen = () => {
    if (disabled) return;
    if (!open) computePosition();
    setOpen((prev) => !prev);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(e.target as Node) &&
        triggerRef.current &&
        !triggerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  const handleSelect = (val: T) => {
    onChange(val);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        data-testid={testId}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel ?? label}
        onClick={toggleOpen}
        className={`inline-flex items-center justify-between gap-1.5 rounded-full font-medium transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B57D0] ${
          fullWidth ? 'w-full px-3.5 py-2.5 text-sm bg-[#F0F4F9] hover:bg-[#E4EAF3] text-[#1F1F1F] border border-[#DCE2EA]' : compact ? 'px-2.5 py-1 text-[11px] bg-[#F0F4F9] hover:bg-[#E1E7F0] text-[#444746]' : 'px-3 py-1.5 text-xs bg-[#F0F4F9] hover:bg-[#E1E7F0] text-[#1F1F1F]'
        } ${triggerClassName}`}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
          {leadingIcon}
          {activeOpt?.leading}
          <span className="truncate" style={activeOpt?.stylePreview}>
            {compact && activeOpt?.shortLabel ? activeOpt.shortLabel : activeOpt?.label}
          </span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 text-[#5F6368] transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open &&
        createPortal(
          isMobile ? (
            <div
              className="fixed inset-0 z-[100] flex items-end bg-black/40 backdrop-blur-[2px] animate-m3-scrim"
              onClick={() => setOpen(false)}
            >
              <div
                ref={menuRef}
                role="listbox"
                id={listId}
                aria-label={ariaLabel ?? label}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-h-[75vh] bg-[#FCFDFE] rounded-t-[28px] shadow-2xl border-t border-[#E1E6EE] flex flex-col animate-m3-sheet-up pb-[env(safe-area-inset-bottom)]"
              >
                <div className="pt-3 pb-2 px-5 flex flex-col items-center shrink-0">
                  <div className="w-10 h-1 rounded-full bg-[#C4C7C5] mb-3" />
                  <div className="w-full flex items-center justify-between">
                    <span className="font-display text-base font-semibold text-[#1F1F1F]">
                      {label ?? ariaLabel ?? 'Select option'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      aria-label="Close menu"
                      className="w-10 h-10 -mr-2 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#EDF2FA]"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>
                <div className="overflow-y-auto px-3 pb-4 space-y-1 thin-scrollbar">
                  {options.map((opt) => {
                    const selected = opt.value === value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => handleSelect(opt.value)}
                        style={selected ? { backgroundColor: accentTint, color: accent } : undefined}
                        className={`w-full min-h-[48px] px-4 py-2.5 rounded-2xl flex items-center justify-between gap-3 text-left transition-colors ${
                          selected ? 'font-semibold' : 'text-[#1F1F1F] hover:bg-[#F0F4F9]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {opt.leading}
                          <div className="min-w-0">
                            <div className="text-sm truncate" style={opt.stylePreview}>
                              {opt.label}
                            </div>
                            {opt.description && (
                              <div className="text-xs text-[#5F6368] font-normal truncate">{opt.description}</div>
                            )}
                          </div>
                        </div>
                        {selected && <Check className="w-4 h-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div
              ref={menuRef}
              role="listbox"
              id={listId}
              aria-label={ariaLabel ?? label}
              style={{ top: coords.top, left: coords.left, minWidth: coords.minWidth }}
              className="fixed z-[100] max-h-[320px] overflow-y-auto bg-[#F8FAFD] rounded-2xl shadow-[0_8px_28px_rgba(15,23,42,0.14),0_2px_6px_rgba(15,23,42,0.06)] border border-[#E1E6EE] p-1.5 thin-scrollbar animate-m3-pop"
            >
              {options.map((opt) => {
                const selected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => handleSelect(opt.value)}
                    style={selected ? { backgroundColor: accentTint, color: accent } : undefined}
                    className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                      selected ? 'font-semibold' : 'text-[#1F1F1F] hover:bg-[#EAEFF7]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {opt.leading}
                      <div className="min-w-0">
                        <div className="text-xs truncate" style={opt.stylePreview}>
                          {opt.label}
                        </div>
                        {opt.description && (
                          <div className="text-[11px] text-[#5F6368] font-normal truncate">{opt.description}</div>
                        )}
                      </div>
                    </div>
                    {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          ),
          document.body
        )}
    </>
  );
}
