import { useState, useRef, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, RotateCcw, X } from 'lucide-react';

const RECENT_COLORS_KEY = 'workdesk_recent_colors_v1';

const M3_TONAL_SWATCHES = [
  '#0F172A', '#1F1F1F', '#444746', '#64748B', '#94A3B8', '#FFFFFF',
  '#0B57D0', '#1A73E8', '#4285F4', '#D3E3FD', '#EDF2FA', '#E8F0FE',
  '#137333', '#0F9D58', '#34A853', '#CEEAD6', '#EDF4EE', '#DCFCE7',
  '#C2591A', '#EA580C', '#F59E0B', '#FEEFC3', '#F6F2EC', '#FEF3C7',
  '#B3261E', '#DC2626', '#EC4899', '#F9DEDC', '#7C3AED', '#EDE9FE',
];

function isValidHex(raw: string) {
  return /^#[0-9a-fA-F]{6}$/.test(raw.trim());
}

function readRecentColors(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_COLORS_KEY) ?? '[]');
    if (Array.isArray(parsed)) return parsed.filter((c) => typeof c === 'string' && isValidHex(c)).slice(0, 6);
  } catch {
    // ignore
  }
  return [];
}

function saveRecentColor(hex: string) {
  if (!isValidHex(hex)) return;
  try {
    const normalized = hex.toUpperCase();
    const prev = readRecentColors().filter((c) => c.toUpperCase() !== normalized);
    localStorage.setItem(RECENT_COLORS_KEY, JSON.stringify([normalized, ...prev].slice(0, 6)));
  } catch {
    // ignore
  }
}

interface ExpressiveColorPickerProps {
  value: string;
  onChange: (hex: string) => void;
  label?: string;
  ariaLabel?: string;
  disabled?: boolean;
  defaultHex?: string;
  triggerIcon?: ReactNode;
  variant?: 'icon' | 'row' | 'pill';
  accent?: string;
  testId?: string;
}

export function ExpressiveColorPicker({
  value,
  onChange,
  label,
  ariaLabel,
  disabled = false,
  defaultHex,
  triggerIcon,
  variant = 'icon',
  accent = '#0B57D0',
  testId,
}: ExpressiveColorPickerProps) {
  const [open, setOpen] = useState(false);
  const [hexDraft, setHexDraft] = useState(value);
  const [recent, setRecent] = useState<string[]>(() => readRecentColors());
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    setHexDraft(value);
  }, [value]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const openPicker = () => {
    if (disabled) return;
    setRecent(readRecentColors());
    const el = triggerRef.current;
    if (el) {
      const r = el.getBoundingClientRect();
      const w = 264;
      const h = 320;
      let top = r.bottom + 8;
      if (top + h > window.innerHeight - 12 && r.top - h > 12) top = r.top - h - 8;
      const left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12));
      setCoords({ top, left });
    }
    setOpen((o) => !o);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      if (
        panelRef.current &&
        !panelRef.current.contains(e.target as Node) &&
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

  const applyColor = (hex: string, closeAfter = false) => {
    const upper = hex.toUpperCase();
    onChange(upper);
    setHexDraft(upper);
    saveRecentColor(upper);
    setRecent(readRecentColors());
    if (closeAfter) setOpen(false);
  };

  const handleHexInput = (val: string) => {
    const normalized = val.startsWith('#') ? val : `#${val}`;
    setHexDraft(normalized.slice(0, 7));
    if (isValidHex(normalized)) {
      onChange(normalized.toUpperCase());
      saveRecentColor(normalized);
    }
  };

  const pickerBody = (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#1F1F1F]">{label ?? ariaLabel ?? 'Color'}</span>
        {defaultHex && (
          <button
            type="button"
            onClick={() => applyColor(defaultHex, true)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5F6368] hover:text-[#1F1F1F] px-2 py-1 rounded-full hover:bg-[#EAEFF7]"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {/* Live preview & validated hex input */}
      <div className="flex items-center gap-2">
        <div
          className="w-9 h-9 rounded-xl border border-black/10 shrink-0 shadow-inner"
          style={{ backgroundColor: isValidHex(hexDraft) ? hexDraft : value }}
        />
        <input
          type="text"
          value={hexDraft}
          onChange={(e) => handleHexInput(e.target.value)}
          aria-label="Hex color code"
          placeholder="#0B57D0"
          className="flex-1 min-w-0 font-mono text-xs px-3 py-2 rounded-xl bg-white border border-[#D4DBE4] text-[#1F1F1F] outline-none focus:border-[#0B57D0]"
        />
      </div>

      {/* Curated Material 3 tonal swatches */}
      <div className="grid grid-cols-6 gap-1.5">
        {M3_TONAL_SWATCHES.map((hex) => {
          const active = value.toUpperCase() === hex.toUpperCase();
          const isLight = ['#FFFFFF', '#EDF2FA', '#E8F0FE', '#EDF4EE', '#DCFCE7', '#F6F2EC', '#FEEFC3', '#FEF3C7', '#F9DEDC', '#EDE9FE', '#D3E3FD', '#CEEAD6'].includes(hex);
          return (
            <button
              key={hex}
              type="button"
              onClick={() => applyColor(hex, false)}
              aria-label={`Select color ${hex}`}
              title={hex}
              style={{ backgroundColor: hex }}
              className={`w-8 h-8 rounded-full border transition-transform hover:scale-110 flex items-center justify-center cursor-pointer ${
                active ? 'ring-2 ring-offset-2 border-black/20 scale-105' : 'border-black/15'
              }`}
            >
              {active && (
                <Check className={`w-3.5 h-3.5 ${isLight ? 'text-[#1F1F1F]' : 'text-white'}`} />
              )}
            </button>
          );
        })}
      </div>

      {recent.length > 0 && (
        <div className="pt-2 border-t border-[#E6EAF0]">
          <div className="text-[11px] font-medium text-[#5F6368] mb-1.5">Recent</div>
          <div className="flex items-center gap-1.5">
            {recent.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => applyColor(hex, false)}
                aria-label={`Recent color ${hex}`}
                style={{ backgroundColor: hex }}
                className="w-7 h-7 rounded-full border border-black/15 hover:scale-110 transition-transform cursor-pointer"
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        data-testid={testId}
        aria-label={ariaLabel ?? label ?? 'Pick color'}
        title={label ?? ariaLabel ?? 'Pick color'}
        onClick={openPicker}
        className={
          variant === 'row'
            ? 'inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#F0F4F9] hover:bg-[#E3E8F0] border border-[#DCE2EA] text-xs font-medium text-[#1F1F1F] transition-colors cursor-pointer disabled:opacity-40'
            : variant === 'pill'
              ? 'w-full inline-flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F0F4F9] hover:bg-[#E3E8F0] border border-[#DCE2EA] text-xs font-mono text-[#1F1F1F] transition-colors cursor-pointer disabled:opacity-40'
              : 'inline-flex flex-col items-center justify-center w-8 h-8 rounded-full hover:bg-[#DCE4F0]/80 transition-colors cursor-pointer shrink-0 disabled:opacity-35'
        }
      >
        {variant === 'icon' ? (
          <>
            {triggerIcon ?? <span className="text-xs font-semibold leading-none text-[#1F1F1F]">A</span>}
            <span
              className="w-4 h-1 rounded-full mt-0.5 border border-black/15"
              style={{ backgroundColor: value }}
            />
          </>
        ) : (
          <>
            <span className="font-mono uppercase">{value}</span>
            <span
              className="w-5 h-5 rounded-full border border-black/15 shrink-0"
              style={{ backgroundColor: value }}
            />
          </>
        )}
      </button>

      {open &&
        createPortal(
          isMobile ? (
            <div
              className="fixed inset-0 z-[105] flex items-end bg-black/40 backdrop-blur-[2px] animate-m3-scrim"
              onClick={() => setOpen(false)}
            >
              <div
                ref={panelRef}
                onClick={(e) => e.stopPropagation()}
                className="w-full bg-[#FCFDFE] rounded-t-[28px] shadow-2xl border-t border-[#E1E6EE] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] animate-m3-sheet-up"
              >
                <div className="w-10 h-1 rounded-full bg-[#C4C7C5] mx-auto mb-3" />
                <div className="flex justify-end -mt-2 mb-1">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close color picker"
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#EDF2FA]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {pickerBody}
              </div>
            </div>
          ) : (
            <div
              ref={panelRef}
              style={{ top: coords.top, left: coords.left, width: 264, ['--tw-ring-color' as string]: accent }}
              className="fixed z-[105] bg-[#F8FAFD] rounded-2xl shadow-[0_8px_28px_rgba(15,23,42,0.14),0_2px_6px_rgba(15,23,42,0.06)] border border-[#E1E6EE] p-3.5 animate-m3-pop"
            >
              {pickerBody}
            </div>
          ),
          document.body
        )}
    </>
  );
}
