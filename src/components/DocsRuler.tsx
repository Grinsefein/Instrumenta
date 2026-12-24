import { useRef, useState } from 'react';
import { useI18n } from '../lib/i18n';

export type TabStopAlign = 'left' | 'center' | 'right';

export interface TabStop {
  px: number;
  align: TabStopAlign;
}

export interface DocsRulerState {
  leftIndentPx: number;
  rightIndentPx: number;
  firstLineIndentPx: number;
  /** Legacy entries may be plain numbers; normalize with normalizeTabStop. */
  tabStopsPx: Array<number | TabStop>;
}

export function normalizeTabStop(entry: number | TabStop): TabStop {
  if (typeof entry === 'number') return { px: entry, align: 'left' };
  const align = entry.align === 'center' || entry.align === 'right' ? entry.align : 'left';
  return { px: Number(entry.px) || 0, align };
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
  const [nextTabAlign, setNextTabAlign] = useState<TabStopAlign>('left');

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
        const clamped = Math.max(16, Math.min(pageWidthPx - state.rightIndentPx - 80, relX));
        onChange({ ...state, firstLineIndentPx: clamped - state.leftIndentPx });
        onGuideChange?.(clamped);
      } else if (target === 'left') {
        const clamped = Math.max(24, Math.min(pageWidthPx - state.rightIndentPx - 140, relX));
        // Independent hanging indent: the first-line marker keeps its
        // absolute position while the left indent moves.
        const absoluteFirst = state.leftIndentPx + state.firstLineIndentPx;
        onChange({ ...state, leftIndentPx: clamped, firstLineIndentPx: absoluteFirst - clamped });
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
    const normalized = state.tabStopsPx.map(normalizeTabStop);
    const nearIdx = normalized.findIndex((ts) => Math.abs(ts.px - x) <= 8);
    if (nearIdx >= 0) {
      onChange({
        ...state,
        tabStopsPx: normalized.filter((_, i) => i !== nearIdx),
      });
    } else {
      onChange({
        ...state,
        tabStopsPx: [...normalized, { px: x, align: nextTabAlign }].sort((a, b) => a.px - b.px),
      });
    }
  };

  const firstLineX = Math.max(16, Math.min(pageWidthPx - 16, state.leftIndentPx + state.firstLineIndentPx));
  const rightHandleX = pageWidthPx - state.rightIndentPx;

  return (
    <div className="no-print h-[26px] bg-[#F8FAFD] border-b border-[#E1E3E1] flex items-center justify-center overflow-hidden shrink-0 select-none">
      <div
        ref={rulerRef}
        data-testid="docs-ruler"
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

        {/* Next tab stop alignment picker */}
        <div className="absolute left-1 top-1/2 -translate-y-1/2 z-20 flex items-center gap-0.5 bg-white/90 rounded-full border border-[#DADCE0] px-1 py-0.5">
          {(['left', 'center', 'right'] as TabStopAlign[]).map((align) => (
            <button
              key={align}
              type="button"
              title={`${align} tab stop (click ruler to place)`}
              aria-label={`${align} tab stop`}
              onClick={(e) => { e.stopPropagation(); setNextTabAlign(align); }}
              onPointerDown={(e) => e.stopPropagation()}
              className={`w-4 h-4 rounded text-[9px] font-bold cursor-pointer ${nextTabAlign === align ? 'bg-[#0B57D0] text-white' : 'text-[#5F6368] hover:bg-[#EDF2FA]'}`}
            >
              {align === 'left' ? 'L' : align === 'center' ? 'C' : 'R'}
            </button>
          ))}
        </div>

        {/* User Tab Stop Markers (shape encodes alignment) */}
        {state.tabStopsPx.map(normalizeTabStop).map((ts, idx) => (
          <div
            key={`${ts.px}-${ts.align}-${idx}`}
            style={{ left: ts.px - 3 }}
            title={`${ts.align} tab stop at ${Math.round(ts.px)}px (click to remove)`}
            className={`absolute bottom-[3px] w-[7px] h-[7px] border-[#0B57D0] pointer-events-none ${
              ts.align === 'center'
                ? 'bg-[#0B57D0] rotate-45'
                : ts.align === 'right'
                  ? 'border-r-2 border-b-2'
                  : 'border-l-2 border-b-2'
            }`}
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
