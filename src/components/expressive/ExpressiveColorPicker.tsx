import {
  useState,
  useRef,
  useEffect,
  useCallback,
  useMemo,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Droplet,
  Palette,
  Pipette,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  contrastRatio,
  formatContrastRatio,
  hexToRgb,
  hsvToRgb,
  normalizeHex,
  pickReadableInk,
  rgbToHex,
  rgbToHsv,
  wcagGrade,
  type HsvColor,
  type RgbColor,
} from '../../lib/color/colorUtils';

const RECENT_COLORS_KEY = 'workdesk_recent_colors_v1';
const MAX_RECENT = 8;

const M3_TONAL_SWATCHES = [
  // Neutrals
  '#0F172A', '#1F1F1F', '#444746', '#64748B', '#CBD5E1', '#FFFFFF',
  // Blues (Docs)
  '#0842A0', '#0B57D0', '#1A73E8', '#669DF6', '#D3E3FD', '#EDF2FA',
  // Greens (Sheets)
  '#0D5524', '#137333', '#0F9D58', '#5BB974', '#CEEAD6', '#EDF4EE',
  // Ambers & Oranges (Slides)
  '#8F3E0D', '#C2591A', '#EA580C', '#F59E0B', '#FEEFC3', '#FEF08A',
  // Reds & Roses
  '#8C1D18', '#B3261E', '#DC2626', '#F43F5E', '#FECDD3', '#F9DEDC',
  // Purples & Teals
  '#5B21B6', '#7C3AED', '#0F766E', '#06B6D4', '#CCFBF1', '#EDE9FE',
];

const CHECKERBOARD_BG =
  'repeating-conic-gradient(#E2E8F0 0% 25%, #FFFFFF 0% 50%) 50% / 10px 10px';

interface EyeDropperResult {
  sRGBHex: string;
}
interface EyeDropperInstance {
  open: () => Promise<EyeDropperResult>;
}
type EyeDropperCtor = new () => EyeDropperInstance;

function getEyeDropperCtor(): EyeDropperCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { EyeDropper?: EyeDropperCtor };
  return typeof w.EyeDropper === 'function' ? w.EyeDropper : null;
}

function readRecentColors(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_COLORS_KEY) ?? '[]');
    if (Array.isArray(parsed)) {
      return parsed
        .map((c) => (typeof c === 'string' ? normalizeHex(c) : null))
        .filter((c): c is string => Boolean(c))
        .slice(0, MAX_RECENT);
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function saveRecentColor(hex: string) {
  const normalized = normalizeHex(hex);
  if (!normalized) return;
  try {
    const prev = readRecentColors().filter((c) => c !== normalized);
    localStorage.setItem(RECENT_COLORS_KEY, JSON.stringify([normalized, ...prev].slice(0, MAX_RECENT)));
  } catch {
    // ignore storage errors
  }
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function safeInitialHex(value: string, fallback = '#0B57D0'): string {
  return normalizeHex(value) ?? normalizeHex(fallback) ?? '#0B57D0';
}

export interface ExpressiveColorPickerProps {
  value: string;
  onChange: (hex: string) => void;
  onClear?: () => void;
  clearLabel?: string;
  label?: string;
  ariaLabel?: string;
  disabled?: boolean;
  defaultHex?: string;
  triggerIcon?: ReactNode;
  variant?: 'icon' | 'row' | 'pill';
  accent?: string;
  contrastAgainst?: string;
  previewText?: string;
  previewMode?: 'foreground' | 'background';
  defaultTab?: 'palette' | 'custom';
  isEmpty?: boolean;
  testId?: string;
}

export function ExpressiveColorPicker({
  value,
  onChange,
  onClear,
  clearLabel = 'Clear',
  label,
  ariaLabel,
  disabled = false,
  defaultHex,
  triggerIcon,
  variant = 'icon',
  accent = '#0B57D0',
  contrastAgainst,
  previewText = 'Aa',
  previewMode = 'foreground',
  defaultTab = 'palette',
  isEmpty = false,
  testId,
}: ExpressiveColorPickerProps) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'palette' | 'custom'>(defaultTab);
  const [draftHex, setDraftHex] = useState(() => safeInitialHex(value, defaultHex ?? accent));
  const [hexInput, setHexInput] = useState(() => safeInitialHex(value, defaultHex ?? accent));
  const [hsv, setHsv] = useState<HsvColor>(() => {
    const rgb = hexToRgb(safeInitialHex(value, defaultHex ?? accent)) ?? { r: 11, g: 87, b: 208 };
    return rgbToHsv(rgb);
  });
  const [recent, setRecent] = useState<string[]>(() => readRecentColors());
  const [draggingSv, setDraggingSv] = useState(false);
  const [draggingHue, setDraggingHue] = useState(false);
  const [hexError, setHexError] = useState(false);

  const svPadRef = useRef<HTMLDivElement | null>(null);
  const hueBarRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  const eyeDropperSupported = useMemo(() => Boolean(getEyeDropperCtor()), []);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const syncFromHex = useCallback((nextHex: string, updateHsv = true) => {
    const normalized = normalizeHex(nextHex);
    if (!normalized) return;
    setDraftHex(normalized);
    setHexInput(normalized);
    setHexError(false);
    if (updateHsv) {
      const rgb = hexToRgb(normalized);
      if (rgb) setHsv(rgbToHsv(rgb));
    }
  }, []);

  const syncFromHsv = useCallback((nextHsv: HsvColor) => {
    const clamped: HsvColor = {
      h: ((nextHsv.h % 360) + 360) % 360,
      s: clamp(nextHsv.s, 0, 1),
      v: clamp(nextHsv.v, 0, 1),
    };
    const hex = rgbToHex(hsvToRgb(clamped));
    setHsv(clamped);
    setDraftHex(hex);
    setHexInput(hex);
    setHexError(false);
  }, []);

  const openPicker = () => {
    if (disabled) return;
    const initial = safeInitialHex(value, defaultHex ?? accent);
    setRecent(readRecentColors());
    setTab(defaultTab);
    syncFromHex(initial, true);
    setOpen(true);
  };

  const closeAndDiscard = useCallback(() => {
    setOpen(false);
    setHexError(false);
  }, []);

  const commitApply = useCallback(() => {
    const normalized = normalizeHex(hexInput) ?? draftHex;
    saveRecentColor(normalized);
    setRecent(readRecentColors());
    onChange(normalized);
    setOpen(false);
  }, [draftHex, hexInput, onChange]);

  const handleClear = useCallback(() => {
    if (!onClear) return;
    onClear();
    setOpen(false);
  }, [onClear]);

  const handleReset = useCallback(() => {
    if (!defaultHex) return;
    const normalized = safeInitialHex(defaultHex, accent);
    syncFromHex(normalized, true);
  }, [defaultHex, accent, syncFromHex]);

  // Lock Escape & restore focus on close
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    if (isMobile) {
      document.body.style.overflow = 'hidden';
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeAndDiscard();
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, isMobile, closeAndDiscard]);

  // Pointer helpers for 2D SV gradient pad
  const updateSvFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const el = svPadRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const s = clamp((clientX - rect.left) / rect.width, 0, 1);
      const v = clamp(1 - (clientY - rect.top) / rect.height, 0, 1);
      syncFromHsv({ h: hsv.h, s, v });
    },
    [hsv.h, syncFromHsv]
  );

  const onSvPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingSv(true);
    updateSvFromClient(e.clientX, e.clientY);
  };

  const onSvPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingSv) return;
    updateSvFromClient(e.clientX, e.clientY);
  };

  const onSvPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingSv) return;
    setDraggingSv(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const onSvKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 0.1 : 0.02;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      syncFromHsv({ ...hsv, s: hsv.s - step });
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      syncFromHsv({ ...hsv, s: hsv.s + step });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      syncFromHsv({ ...hsv, v: hsv.v + step });
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      syncFromHsv({ ...hsv, v: hsv.v - step });
    }
  };

  // Pointer helpers for Hue slider bar
  const updateHueFromClient = useCallback(
    (clientX: number) => {
      const el = hueBarRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
      syncFromHsv({ h: ratio * 360, s: hsv.s, v: hsv.v });
    },
    [hsv.s, hsv.v, syncFromHsv]
  );

  const onHuePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingHue(true);
    updateHueFromClient(e.clientX);
  };

  const onHuePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingHue) return;
    updateHueFromClient(e.clientX);
  };

  const onHuePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingHue) return;
    setDraggingHue(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const onHueKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 15 : 3;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      syncFromHsv({ ...hsv, h: hsv.h - step });
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      syncFromHsv({ ...hsv, h: hsv.h + step });
    }
  };

  const handleHexChange = (raw: string) => {
    const cleaned = raw.replace(/[^#0-9a-fA-F]/g, '');
    const withHash = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
    const trimmed = withHash.slice(0, 7);
    setHexInput(trimmed);
    const normalized = normalizeHex(trimmed);
    if (normalized) {
      setDraftHex(normalized);
      setHexError(false);
      const rgb = hexToRgb(normalized);
      if (rgb) setHsv(rgbToHsv(rgb));
    } else {
      setHexError(trimmed.length > 1);
    }
  };

  const currentRgb: RgbColor = hexToRgb(draftHex) ?? { r: 11, g: 87, b: 208 };
  const handleRgbChannel = (channel: keyof RgbColor, raw: string) => {
    const digits = raw.replace(/\D/g, '');
    const parsed = digits === '' ? 0 : clamp(parseInt(digits, 10), 0, 255);
    const next: RgbColor = { ...currentRgb, [channel]: parsed };
    const hex = rgbToHex(next);
    syncFromHex(hex, true);
  };

  const handleEyeDropper = async () => {
    const Ctor = getEyeDropperCtor();
    if (!Ctor) return;
    try {
      const result = await new Ctor().open();
      const picked = normalizeHex(result.sRGBHex);
      if (picked) syncFromHex(picked, true);
    } catch {
      // user cancelled eyedropper
    }
  };

  const currentNormalized = safeInitialHex(value, defaultHex ?? accent);
  const pureHueHex = rgbToHex(hsvToRgb({ h: hsv.h, s: 1, v: 1 }));
  const pairedBg = normalizeHex(contrastAgainst ?? '') ?? '#FFFFFF';
  const ratio = contrastRatio(draftHex, pairedBg);
  const grade = wcagGrade(ratio);
  const ratioOk = grade === 'AAA' || grade === 'AA';
  const triggerDisplayColor = isEmpty ? 'transparent' : currentNormalized;
  const accentInk = pickReadableInk(accent);

  const modalTitle = label ?? ariaLabel ?? 'Color';
  const svThumbColor = draftHex;
  const svThumbInk = pickReadableInk(svThumbColor);

  const sheetContent = (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
      data-testid="m3-color-sheet"
      onClick={(e) => e.stopPropagation()}
      className={
        isMobile
          ? 'w-full max-h-[92vh] flex flex-col bg-[#FCFDFE] rounded-t-[28px] shadow-[0_-12px_40px_rgba(15,23,42,0.22)] border-t border-[#E1E6EE] pb-[env(safe-area-inset-bottom)] animate-m3-sheet-up'
          : 'w-full max-w-[392px] max-h-[90vh] flex flex-col bg-[#FCFDFE] rounded-[28px] shadow-[0_24px_64px_rgba(15,23,42,0.24),0_4px_16px_rgba(15,23,42,0.08)] border border-[#E1E6EE] animate-m3-pop'
      }
    >
      {/* Mobile drag handle */}
      {isMobile && (
        <div className="pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-[#C4C7C5]" />
        </div>
      )}

      {/* Header */}
      <div className={`flex items-center justify-between gap-3 px-5 ${isMobile ? 'pt-2 pb-3' : 'pt-5 pb-3'} shrink-0`}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            style={{ backgroundColor: `${accent}18`, color: accent }}
            className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
          >
            <Palette className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-[#1F1F1F] leading-tight truncate">
              {modalTitle}
            </h2>
            <p className="text-[11px] text-[#5F6368] font-mono tabular-nums mt-0.5">
              {draftHex} · RGB({currentRgb.r}, {currentRgb.g}, {currentRgb.b})
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={closeAndDiscard}
          aria-label="Close color picker"
          className="w-10 h-10 md:w-9 md:h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#EDF2FA] transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="px-5 pb-3 space-y-4 overflow-y-auto thin-scrollbar">
        {/* Live Preview: Current vs New + WCAG contrast */}
        <div className="flex items-stretch gap-2.5">
          <div className="flex-1 flex overflow-hidden rounded-2xl border border-[#DCE2EA] h-12 shrink-0">
            <div
              title={`Current: ${isEmpty ? 'None' : currentNormalized}`}
              style={{
                background: isEmpty ? CHECKERBOARD_BG : currentNormalized,
              }}
              className="flex-1 relative flex items-end justify-start p-1.5"
            >
              <span
                className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-white/85 text-[#1F1F1F] backdrop-blur-[2px] leading-none"
              >
                Current
              </span>
            </div>
            <div
              data-testid="m3-color-preview-new"
              title={`New: ${draftHex}`}
              style={{ backgroundColor: draftHex }}
              className="flex-1 relative flex items-end justify-end p-1.5 border-l border-black/10"
            >
              <span
                className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-white/85 text-[#1F1F1F] backdrop-blur-[2px] leading-none"
              >
                New
              </span>
            </div>
          </div>

          <div
            style={{
              backgroundColor: previewMode === 'background' ? draftHex : pairedBg,
            }}
            className="min-w-[134px] shrink-0 rounded-2xl border border-[#DCE2EA] px-2.5 py-1.5 flex items-center justify-between gap-2"
            title={`Contrast between ${draftHex} and ${pairedBg}: ${formatContrastRatio(ratio)} (${grade})`}
          >
            <span
              style={{
                color: previewMode === 'background' ? pairedBg : draftHex,
              }}
              className="text-base font-bold leading-none select-none shrink-0"
            >
              {previewText}
            </span>
            <div className="flex flex-col items-end gap-1 min-w-0">
              <span
                className={`inline-flex items-center gap-0.5 text-[10px] font-semibold leading-none whitespace-nowrap ${
                  ratioOk ? 'text-[#0D5524]' : 'text-[#8C1D18]'
                } bg-white/95 px-1.5 py-0.5 rounded-full shadow-[0_1px_2px_rgba(15,23,42,0.08)]`}
              >
                {ratioOk ? (
                  <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                ) : (
                  <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                )}
                <span>{grade}</span>
              </span>
              <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-full bg-white/90 text-[#444746] leading-none">
                {formatContrastRatio(ratio)}
              </span>
            </div>
          </div>
        </div>

        {/* Expressive Segmented Control: Palette | Custom */}
        <div
          role="tablist"
          aria-label="Color picker mode"
          className="grid grid-cols-2 p-1 rounded-full bg-[#EDF2FA] border border-[#DFE5EE]"
        >
          <button
            type="button"
            role="tab"
            data-testid="m3-color-tab-palette"
            aria-selected={tab === 'palette'}
            onClick={() => setTab('palette')}
            style={tab === 'palette' ? { backgroundColor: '#FFFFFF', color: accent } : undefined}
            className={`inline-flex items-center justify-center gap-1.5 h-9 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              tab === 'palette'
                ? 'shadow-[0_1px_4px_rgba(15,23,42,0.12)]'
                : 'text-[#444746] hover:text-[#1F1F1F]'
            }`}
          >
            <Droplet className="w-3.5 h-3.5" />
            <span>Palette</span>
          </button>
          <button
            type="button"
            role="tab"
            data-testid="m3-color-tab-custom"
            aria-selected={tab === 'custom'}
            onClick={() => setTab('custom')}
            style={tab === 'custom' ? { backgroundColor: '#FFFFFF', color: accent } : undefined}
            className={`inline-flex items-center justify-center gap-1.5 h-9 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              tab === 'custom'
                ? 'shadow-[0_1px_4px_rgba(15,23,42,0.12)]'
                : 'text-[#444746] hover:text-[#1F1F1F]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Custom</span>
          </button>
        </div>

        {tab === 'palette' ? (
          <div className="space-y-3.5">
            {/* Curated M3 Tonal Swatch Grid */}
            <div className="grid grid-cols-6 gap-2 justify-items-center">
              {M3_TONAL_SWATCHES.map((hex) => {
                const selected = draftHex === hex;
                const ink = pickReadableInk(hex);
                return (
                  <button
                    key={hex}
                    type="button"
                    data-testid={`m3-swatch-${hex.slice(1)}`}
                    onClick={() => syncFromHex(hex, true)}
                    aria-label={`Select color ${hex}`}
                    aria-pressed={selected}
                    title={hex}
                    style={{
                      backgroundColor: hex,
                      boxShadow: selected ? `0 0 0 2px #FCFDFE, 0 0 0 4px ${accent}` : undefined,
                    }}
                    className={`w-11 h-11 md:w-10 md:h-10 rounded-full border transition-transform hover:scale-105 active:scale-95 flex items-center justify-center cursor-pointer ${
                      selected ? 'border-black/20 scale-105' : 'border-black/15'
                    }`}
                  >
                    {selected && <Check className="w-4 h-4" style={{ color: ink }} />}
                  </button>
                );
              })}
            </div>

            {/* Quick hex row on Palette tab too for rapid pasting */}
            <div className="flex items-center gap-2 pt-1">
              <div
                style={{ backgroundColor: draftHex }}
                className="w-9 h-9 rounded-xl border border-black/15 shrink-0"
              />
              <input
                type="text"
                value={hexInput}
                onChange={(e) => handleHexChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && normalizeHex(hexInput)) commitApply();
                }}
                aria-label="Hex color code"
                placeholder="#0B57D0"
                className={`flex-1 min-w-0 font-mono text-xs px-3 h-9 rounded-xl bg-white border text-[#1F1F1F] outline-none transition-colors ${
                  hexError ? 'border-[#B3261E]' : 'border-[#D4DBE4] focus:border-[#0B57D0]'
                }`}
              />
              <button
                type="button"
                onClick={() => setTab('custom')}
                className="h-9 px-3 rounded-xl border border-[#DCE2EA] bg-[#F4F7FB] hover:bg-[#E7EEF7] text-xs font-medium text-[#1F1F1F] transition-colors cursor-pointer whitespace-nowrap"
              >
                Tune
              </button>
            </div>

            {/* Recent colors */}
            {recent.length > 0 && (
              <div className="pt-2.5 border-t border-[#E6EAF0]">
                <div className="text-[11px] font-medium text-[#5F6368] mb-2">Recent colors</div>
                <div className="flex flex-wrap items-center gap-2">
                  {recent.map((hex) => {
                    const selected = draftHex === hex;
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => syncFromHex(hex, true)}
                        aria-label={`Recent color ${hex}`}
                        title={hex}
                        style={{
                          backgroundColor: hex,
                          boxShadow: selected ? `0 0 0 2px #FCFDFE, 0 0 0 3.5px ${accent}` : undefined,
                        }}
                        className="w-8 h-8 rounded-full border border-black/15 hover:scale-110 transition-transform flex items-center justify-center cursor-pointer"
                      >
                        {selected && <Check className="w-3.5 h-3.5" style={{ color: pickReadableInk(hex) }} />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Interactive 2D Saturation / Value Gradient Pad */}
            <div
              ref={svPadRef}
              role="slider"
              tabIndex={0}
              data-testid="m3-color-sv-pad"
              aria-label="Saturation and brightness"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(hsv.s * 100)}
              aria-valuetext={`Saturation ${Math.round(hsv.s * 100)}%, Brightness ${Math.round(hsv.v * 100)}%`}
              onPointerDown={onSvPointerDown}
              onPointerMove={onSvPointerMove}
              onPointerUp={onSvPointerUp}
              onPointerCancel={onSvPointerUp}
              onKeyDown={onSvKeyDown}
              style={{
                backgroundColor: pureHueHex,
                backgroundImage:
                  'linear-gradient(to top, #000000, transparent), linear-gradient(to right, #FFFFFF, transparent)',
                touchAction: 'none',
              }}
              className="relative w-full h-[176px] rounded-2xl border border-black/10 cursor-crosshair select-none outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0B57D0]"
            >
              <div
                style={{
                  left: `${hsv.s * 100}%`,
                  top: `${(1 - hsv.v) * 100}%`,
                  backgroundColor: svThumbColor,
                  borderColor: svThumbInk,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px] shadow-[0_2px_8px_rgba(15,23,42,0.35)] pointer-events-none transition-[width,height] duration-100 ${
                  draggingSv ? 'w-7 h-7' : 'w-5 h-5'
                }`}
              />
            </div>

            {/* Interactive Hue Spectrum Slider (no native range input) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#5F6368]">
                <span>Hue</span>
                <span className="font-mono tabular-nums">{Math.round(hsv.h)}°</span>
              </div>
              <div
                ref={hueBarRef}
                role="slider"
                tabIndex={0}
                data-testid="m3-color-hue-bar"
                aria-label="Hue"
                aria-valuemin={0}
                aria-valuemax={360}
                aria-valuenow={Math.round(hsv.h)}
                onPointerDown={onHuePointerDown}
                onPointerMove={onHuePointerMove}
                onPointerUp={onHuePointerUp}
                onPointerCancel={onHuePointerUp}
                onKeyDown={onHueKeyDown}
                style={{
                  backgroundImage:
                    'linear-gradient(to right, #FF0000, #FFFF00, #00FF00, #00FFFF, #0000FF, #FF00FF, #FF0000)',
                  touchAction: 'none',
                }}
                className="relative w-full h-5 rounded-full border border-black/10 cursor-ew-resize select-none outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0B57D0]"
              >
                <div
                  style={{
                    left: `${(hsv.h / 360) * 100}%`,
                    backgroundColor: pureHueHex,
                  }}
                  className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white shadow-[0_1px_6px_rgba(15,23,42,0.4)] pointer-events-none transition-[width,height] duration-100 ${
                    draggingHue ? 'w-7 h-7' : 'w-6 h-6'
                  }`}
                />
              </div>
            </div>

            {/* Hex + EyeDropper */}
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Hex</label>
                <input
                  type="text"
                  data-testid="m3-color-hex-input"
                  value={hexInput}
                  onChange={(e) => handleHexChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && normalizeHex(hexInput)) commitApply();
                  }}
                  aria-label="Hex color code"
                  placeholder="#0B57D0"
                  className={`w-full font-mono text-xs px-3 h-10 rounded-xl bg-white border text-[#1F1F1F] outline-none uppercase transition-colors ${
                    hexError ? 'border-[#B3261E]' : 'border-[#D4DBE4] focus:border-[#0B57D0]'
                  }`}
                />
              </div>
              {eyeDropperSupported && (
                <div className="shrink-0">
                  <span className="block text-[11px] font-medium text-transparent mb-1 select-none" aria-hidden="true">
                    Pick
                  </span>
                  <button
                    type="button"
                    onClick={handleEyeDropper}
                    aria-label="Sample color from screen"
                    title="Sample color from screen"
                    className="w-10 h-10 rounded-xl border border-[#D4DBE4] bg-[#F4F7FB] hover:bg-[#E7EEF7] flex items-center justify-center text-[#1F1F1F] transition-colors cursor-pointer"
                  >
                    <Pipette className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* Numeric RGB Inputs */}
            <div className="grid grid-cols-3 gap-2">
              {(['r', 'g', 'b'] as const).map((ch) => (
                <div key={ch}>
                  <label className="block text-[11px] font-medium text-[#5F6368] mb-1 uppercase">
                    {ch}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={255}
                    inputMode="numeric"
                    data-testid={`m3-color-rgb-${ch}`}
                    value={currentRgb[ch]}
                    onChange={(e) => handleRgbChannel(ch, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitApply();
                    }}
                    aria-label={`${ch.toUpperCase()} channel`}
                    className="w-full font-mono tabular-nums text-xs px-3 h-10 rounded-xl bg-white border border-[#D4DBE4] text-[#1F1F1F] outline-none focus:border-[#0B57D0]"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer Actions: Clear / Reset · Cancel · Apply */}
      <div
        className={`flex items-center justify-between gap-2 px-5 py-4 border-t border-[#E6EAF0] bg-[#F8FAFD] shrink-0 ${
          isMobile ? '' : 'rounded-b-[28px]'
        }`}
      >
        <div className="flex items-center gap-1">
          {onClear && (
            <button
              type="button"
              data-testid="m3-color-clear"
              onClick={handleClear}
              className="inline-flex items-center gap-1 px-2.5 h-10 md:h-9 rounded-full text-xs font-medium text-[#5F6368] hover:text-[#1F1F1F] hover:bg-[#EAEFF7] transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              <span>{clearLabel}</span>
            </button>
          )}
          {defaultHex && (
            <button
              type="button"
              data-testid="m3-color-reset"
              onClick={handleReset}
              className="inline-flex items-center gap-1 px-2.5 h-10 md:h-9 rounded-full text-xs font-medium text-[#5F6368] hover:text-[#1F1F1F] hover:bg-[#EAEFF7] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="m3-color-cancel"
            onClick={closeAndDiscard}
            className="px-3.5 h-10 md:h-9 rounded-full text-xs font-semibold text-[#444746] hover:bg-[#E7EEF7] transition-colors cursor-pointer whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="m3-color-apply"
            onClick={commitApply}
            style={{ backgroundColor: accent, color: accentInk }}
            className="inline-flex items-center gap-1.5 px-4 h-10 md:h-9 rounded-full text-xs font-semibold shadow-sm hover:brightness-95 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Apply</span>
          </button>
        </div>
      </div>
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
        aria-haspopup="dialog"
        aria-expanded={open}
        title={label ?? ariaLabel ?? 'Pick color'}
        onClick={openPicker}
        className={
          variant === 'row'
            ? 'inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#F0F4F9] hover:bg-[#E3E8F0] border border-[#DCE2EA] text-xs font-medium text-[#1F1F1F] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap'
            : variant === 'pill'
              ? 'w-full inline-flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F0F4F9] hover:bg-[#E3E8F0] border border-[#DCE2EA] text-xs font-mono text-[#1F1F1F] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap'
              : 'inline-flex flex-col items-center justify-center w-8 h-8 rounded-full hover:bg-[#DCE4F0]/80 transition-colors cursor-pointer shrink-0 disabled:opacity-35'
        }
      >
        {variant === 'icon' ? (
          <>
            {triggerIcon ?? <span className="text-xs font-semibold leading-none text-[#1F1F1F]">A</span>}
            <span
              className="w-4 h-1 rounded-full mt-0.5 border border-black/15"
              style={{
                background: isEmpty ? CHECKERBOARD_BG : triggerDisplayColor,
              }}
            />
          </>
        ) : (
          <>
            <span className="font-mono uppercase tabular-nums">
              {isEmpty ? 'None' : currentNormalized}
            </span>
            <span
              className="w-5 h-5 rounded-full border border-black/15 shrink-0"
              style={{
                background: isEmpty ? CHECKERBOARD_BG : triggerDisplayColor,
              }}
            />
          </>
        )}
      </button>

      {open &&
        createPortal(
          <div
            data-testid="m3-color-scrim"
            onClick={closeAndDiscard}
            className={`fixed inset-0 z-[110] flex bg-black/40 backdrop-blur-[2px] animate-m3-scrim ${
              isMobile ? 'items-end justify-center' : 'items-center justify-center p-4'
            }`}
          >
            {sheetContent}
          </div>,
          document.body
        )}
    </>
  );
}
