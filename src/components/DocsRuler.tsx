import { useRef, useState } from 'react';
import { useI18n } from '../lib/i18n';

export interface DocsRulerState {
  leftIndentPx: number;
  rightIndentPx: number;
  firstLineIndentPx: number;
  tabStopsPx: number[];
}

interface DocsRulerProps {
  pageWidthPx: number;
  state: DocsRulerState;
  editable: boolean;
  onChange: (next: DocsRulerState) => void;
  onGuideChange?: (guideX: number | null) => void;
}

type DragTarget = 'first' | 'left' | 'right' | null;

export function DocsRuler({ pageWidthPx, state, editable, onChange, onGuideChange }: DocsRulerProps) {
  const { t } = useI18n();
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState<DragTarget>(null);

  const cmPx = 37.8; // ~1 cm at 96 DPI
  const totalCm = Math.floor(pageWidthPx / cmPx);

  const startDrag = (target: Exclude<DragTarget, null>, e: React.PointerEvent) => {
    if (!editable) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = rulerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setDragging(target);

    const onMove = (ev: PointerEvent) => {
      const relX = Math.max(0, Math.min(pageWidthPx, Math.round(ev.clientX - rect.left)));
      if (target === 'first') {
        const clamped = Math.max(24, Math.min(pageWidthPx - state.rightIndentPx - 80, relX));
        onChange({ ...state, firstLineIndentPx: clamped - state.leftIndentPx });
        onGuideChange?.(clamped);
      } else if (target === 'left') {
        const clamped = Math.max(24, Math.min(pageWidthPx - state.rightIndentPx - 140, relX));
        onChange({ ...state, leftIndentPx: clamped });
        onGuideChange?.(clamped);
      } else if (target === 'right') {
        const rightEdge = Math.max(state.leftIndentPx + 140, Math.min(pageWidthPx - 24, relX));
        onChange({ ...state, rightIndentPx: pageWidthPx - rightEdge });
        onGuideChange?.(rightEdge);
      }
    };

    const onUp = () => {
      setDragging(null);
      onGuideChange?.(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleRulerClick = (e: React.MouseEvent) => {
    if (!editable || dragging) return;
    const rect = rulerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.round(e.clientX - rect.left);
    if (x < state.leftIndentPx + 12 || x > pageWidthPx - state.rightIndentPx - 12) return;
    // Toggle off if clicking close to existing tab stop
    const nearIdx = state.tabStopsPx.findIndex((ts) => Math.abs(ts - x) <= 8);
    if (nearIdx >= 0) {
      onChange({
        ...state,
        tabStopsPx: state.tabStopsPx.filter((_, i) => i !== nearIdx),
      });
    } else {
      onChange({
        ...state,
        tabStopsPx: [...state.tabStopsPx, x].sort((a, b) => a - b),
      });
    }
  };

  const firstLineX = Math.max(16, Math.min(pageWidthPx - 16, state.leftIndentPx + state.firstLineIndentPx));
  const rightHandleX = pageWidthPx - state.rightIndentPx;

  return (
    <div className="no-print h-[26px] bg-[#F8FAFD] border-b border-[#E1E3E1] flex items-center justify-center overflow-hidden shrink-0 select-none">
      <div
        ref={rulerRef}
        onClick={handleRulerClick}
        title={t('docsTabHint')}
        style={{ width: pageWidthPx }}
        className="relative h-full bg-white border-x border-[#E1E3E1] cursor-crosshair shrink-0"
      >
        {/* Shaded left/right margin zones */}
        <div
          style={{ width: state.leftIndentPx }}
          className="absolute left-0 top-0 bottom-0 bg-[#EDF2FA]/85 pointer-events-none"
        />
        <div
          style={{ width: state.rightIndentPx }}
          className="absolute right-0 top-0 bottom-0 bg-[#EDF2FA]/85 pointer-events-none"
        />

        {/* Centimeter tick marks */}
        {Array.from({ length: totalCm + 1 }, (_, cm) => {
          const x = cm * cmPx;
          return (
            <div key={cm} style={{ left: x }} className="absolute top-0 bottom-0 pointer-events-none">
              <div className="w-px h-2 bg-[#BDC1C6] absolute bottom-0 left-0" />
              {cm > 0 && cm < totalCm && (
                <span className="absolute top-[2px] -translate-x-1/2 text-[9px] font-mono text-[#5F6368] tabular-nums">
                  {cm}
                </span>
              )}
              {/* Half-cm minor tick */}
              {x + cmPx / 2 < pageWidthPx && (
                <div
                  style={{ left: cmPx / 2 }}
                  className="w-px h-1.5 bg-[#DADCE0] absolute bottom-0"
                />
              )}
            </div>
          );
        })}

        {/* User Tab Stop Markers */}
        {state.tabStopsPx.map((ts, idx) => (
          <div
            key={`${ts}-${idx}`}
            style={{ left: ts - 3 }}
            title={`Tab stop ${Math.round(ts)}px`}
            className="absolute bottom-[3px] w-[7px] h-[7px] border-l-2 border-b-2 border-[#0B57D0] pointer-events-none"
          />
        ))}

        {/* First-Line Indent Handle (top blue bar/triangle) */}
        <button
          type="button"
          aria-label={t('docsRulerFirst')}
          title={t('docsRulerFirst')}
          onPointerDown={(e) => startDrag('first', e)}
          onClick={(e) => e.stopPropagation()}
          style={{ left: firstLineX - 6 }}
          className={`absolute top-[1px] w-3 h-2.5 flex items-center justify-center cursor-ew-resize z-20 ${
            dragging === 'first' ? 'scale-125' : ''
          }`}
        >
          <span className="block w-3 h-1.5 bg-[#0B57D0] rounded-[1px]" />
        </button>

        {/* Left / Hanging Indent Handle (bottom inverted triangle + base) */}
        <button
          type="button"
          aria-label={t('docsRulerLeft')}
          title={t('docsRulerLeft')}
          onPointerDown={(e) => startDrag('left', e)}
          onClick={(e) => e.stopPropagation()}
          style={{ left: state.leftIndentPx - 6 }}
          className={`absolute bottom-[1px] w-3 h-3 flex flex-col items-center justify-end cursor-ew-resize z-20 ${
            dragging === 'left' ? 'scale-125' : ''
          }`}
        >
          <span className="block w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-b-[6px] border-b-[#0B57D0]" />
          <span className="block w-2.5 h-1 bg-[#0B57D0] rounded-[1px]" />
        </button>

        {/* Right Indent Handle */}
        <button
          type="button"
          aria-label={t('docsRulerRight')}
          title={t('docsRulerRight')}
          onPointerDown={(e) => startDrag('right', e)}
          onClick={(e) => e.stopPropagation()}
          style={{ left: rightHandleX - 6 }}
          className={`absolute bottom-[1px] w-3 h-3 flex flex-col items-center justify-end cursor-ew-resize z-20 ${
            dragging === 'right' ? 'scale-125' : ''
          }`}
        >
          <span className="block w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-b-[6px] border-b-[#0B57D0]" />
        </button>
      </div>
    </div>
  );
}
