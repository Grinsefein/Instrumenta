import { useRef, useState, useCallback } from 'react';

interface ExpressiveSliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  label: string;
  formatValue?: (v: number) => string;
  accent?: string;
  trackBg?: string;
  disabled?: boolean;
  showStops?: boolean;
  testId?: string;
}

export function ExpressiveSlider({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
  formatValue = (v) => String(v),
  accent = '#C2591A',
  trackBg = '#EAE2D9',
  disabled = false,
  showStops = false,
  testId,
}: ExpressiveSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const clamped = Math.max(min, Math.min(max, value));
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0;

  const updateFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el || disabled) return;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const raw = min + ratio * (max - min);
      const snapped = Math.round(raw / step) * step;
      const fixed = Number(snapped.toFixed(4));
      onChange(Math.max(min, Math.min(max, fixed)));
    },
    [disabled, max, min, onChange, step]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = () => setDragging(false);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    let delta = 0;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') delta = step;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') delta = -step;
    else if (e.key === 'Home') {
      onChange(min);
      e.preventDefault();
      return;
    } else if (e.key === 'End') {
      onChange(max);
      e.preventDefault();
      return;
    }
    if (delta !== 0) {
      e.preventDefault();
      const next = Number((clamped + delta).toFixed(4));
      onChange(Math.max(min, Math.min(max, next)));
    }
  };

  return (
    <div className="space-y-1.5 select-none">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[#444746] font-medium">{label}</span>
        <span className="font-mono tabular-nums text-[#1F1F1F]">{formatValue(clamped)}</span>
      </div>
      <div
        ref={trackRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        data-testid={testId}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={clamped}
        aria-valuetext={formatValue(clamped)}
        aria-disabled={disabled}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        className={`relative h-9 flex items-center touch-none outline-none focus-visible:ring-2 focus-visible:ring-offset-2 rounded-full ${
          disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
        }`}
      >
        {/* Thick Expressive inactive pill track */}
        <div
          className="relative w-full h-3 rounded-full overflow-hidden"
          style={{ backgroundColor: trackBg }}
        >
          <div
            className="h-full rounded-full transition-[width] duration-75"
            style={{ width: `${pct}%`, backgroundColor: accent }}
          />
          {showStops && (
            <div className="absolute inset-0 flex items-center justify-between px-2 pointer-events-none">
              {[0, 25, 50, 75, 100].map((mark) => (
                <span
                  key={mark}
                  className={`w-1 h-1 rounded-full ${mark <= pct ? 'bg-white/75' : 'bg-black/25'}`}
                />
              ))}
            </div>
          )}
        </div>

        {/* Expressive tall vertical pill thumb + floating value bubble */}
        <div
          style={{ left: `${pct}%` }}
          className="absolute -translate-x-1/2 pointer-events-none flex flex-col items-center"
        >
          {dragging && (
            <div
              style={{ backgroundColor: accent }}
              className="absolute -top-9 px-2 py-1 rounded-full text-[11px] font-mono tabular-nums text-white shadow-md whitespace-nowrap animate-m3-pop"
            >
              {formatValue(clamped)}
            </div>
          )}
          <div
            style={{ backgroundColor: accent }}
            className={`rounded-full border-2 border-white shadow-md transition-transform duration-150 ${
              dragging ? 'w-2.5 h-7 scale-105' : 'w-2 h-6'
            }`}
          />
        </div>
      </div>
    </div>
  );
}
