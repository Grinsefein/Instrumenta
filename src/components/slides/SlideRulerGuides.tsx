import React from 'react';
import type { SlideGuides } from '../../lib/types';

export const RULER_SIZE_PX = 20;

interface SlideRulerProps {
  slideWidth: number;
  slideHeight: number;
  scale: number;
  guides: SlideGuides;
  canEdit: boolean;
  onAddGuide: (axis: 'x' | 'y', pos: number) => void;
  onMoveGuide: (axis: 'x' | 'y', index: number, pos: number | null) => void;
}

/**
 * Top horizontal and left vertical ruler strips placed alongside the slide canvas.
 * Dragging from a ruler creates a new persistent guide; dragging an existing handle
 * moves it (or removes it when dragged outside 0..slideSize); double-clicking removes it.
 */
export function SlideRulerGuides({
  slideWidth,
  slideHeight,
  scale,
  guides,
  canEdit,
  onAddGuide,
  onMoveGuide,
}: SlideRulerProps) {
  const widthPx = slideWidth * scale;
  const heightPx = slideHeight * scale;
  const majorStep = 100;

  const hTicks: number[] = [];
  for (let x = 0; x <= slideWidth; x += majorStep) hTicks.push(x);

  const vTicks: number[] = [];
  for (let y = 0; y <= slideHeight; y += majorStep) vTicks.push(y);

  const startDragNewGuide = (axis: 'x' | 'y', e: React.PointerEvent<HTMLDivElement>) => {
    if (!canEdit) return;
    e.preventDefault();
    e.stopPropagation();
    const rulerRect = e.currentTarget.getBoundingClientRect();
    const initPos =
      axis === 'x'
        ? Math.round((e.clientX - rulerRect.left) / scale)
        : Math.round((e.clientY - rulerRect.top) / scale);
    const maxPos = axis === 'x' ? slideWidth : slideHeight;
    const clamped = Math.max(0, Math.min(maxPos, initPos));
    const targetIdx = guides[axis].length;
    onAddGuide(axis, clamped);

    const onMove = (ev: PointerEvent) => {
      const nextRaw =
        axis === 'x'
          ? Math.round((ev.clientX - rulerRect.left) / scale)
          : Math.round((ev.clientY - rulerRect.top) / scale);
      if (nextRaw < -12 || nextRaw > maxPos + 12) return;
      onMoveGuide(axis, targetIdx, Math.max(0, Math.min(maxPos, nextRaw)));
    };
    const onUp = (ev: PointerEvent) => {
      const finalRaw =
        axis === 'x'
          ? Math.round((ev.clientX - rulerRect.left) / scale)
          : Math.round((ev.clientY - rulerRect.top) / scale);
      if (finalRaw < -12 || finalRaw > maxPos + 12) {
        onMoveGuide(axis, targetIdx, null);
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startDragExistingGuide = (
    axis: 'x' | 'y',
    index: number,
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (!canEdit) return;
    e.preventDefault();
    e.stopPropagation();
    const parentRect = e.currentTarget.parentElement?.getBoundingClientRect();
    if (!parentRect) return;
    const maxPos = axis === 'x' ? slideWidth : slideHeight;

    const onMove = (ev: PointerEvent) => {
      const nextRaw =
        axis === 'x'
          ? Math.round((ev.clientX - parentRect.left) / scale)
          : Math.round((ev.clientY - parentRect.top) / scale);
      if (nextRaw < -12 || nextRaw > maxPos + 12) return;
      onMoveGuide(axis, index, Math.max(0, Math.min(maxPos, nextRaw)));
    };
    const onUp = (ev: PointerEvent) => {
      const finalRaw =
        axis === 'x'
          ? Math.round((ev.clientX - parentRect.left) / scale)
          : Math.round((ev.clientY - parentRect.top) / scale);
      if (finalRaw < -12 || finalRaw > maxPos + 12) {
        onMoveGuide(axis, index, null);
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      className="relative shrink-0 select-none"
      style={{ width: widthPx + RULER_SIZE_PX, height: heightPx + RULER_SIZE_PX }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Top-left corner cap */}
      <div
        style={{ width: RULER_SIZE_PX, height: RULER_SIZE_PX }}
        className="absolute top-0 left-0 bg-[#EFECE6] border-r border-b border-[#D7DBE0] flex items-center justify-center text-[8px] font-mono text-[#5F6368]"
        title="Drag from rulers to add persistent guides; double-click a guide marker to remove"
      >
        px
      </div>

      {/* Horizontal Top Ruler */}
      <div
        data-testid="slides-ruler-x"
        onPointerDown={(e) => startDragNewGuide('x', e)}
        style={{ left: RULER_SIZE_PX, top: 0, width: widthPx, height: RULER_SIZE_PX }}
        title="Click or drag to add a vertical guide"
        className="absolute bg-[#F8F6F2] border-b border-[#D7DBE0] overflow-visible cursor-col-resize"
      >
        {hTicks.map((x) => (
          <div
            key={x}
            style={{ left: x * scale }}
            className="absolute bottom-0 h-2 border-l border-[#B8BEC6] pointer-events-none"
          >
            <span className="absolute -top-2.5 left-1 text-[9px] font-mono tabular-nums text-[#5F6368] leading-none">
              {x}
            </span>
          </div>
        ))}
        {guides.x.map((gx, idx) => (
          <button
            key={`gx-${idx}`}
            type="button"
            data-testid={`ruler-guide-x-${idx}`}
            onPointerDown={(e) => startDragExistingGuide('x', idx, e)}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (canEdit) onMoveGuide('x', idx, null);
            }}
            title={`Vertical guide at ${gx}px (drag to move, double-click to remove)`}
            style={{ left: gx * scale - 5 }}
            className="absolute bottom-0 w-2.5 h-3.5 bg-teal-600/90 hover:bg-teal-700 rounded-t-[2px] cursor-ew-resize z-20"
          />
        ))}
      </div>

      {/* Vertical Left Ruler */}
      <div
        data-testid="slides-ruler-y"
        onPointerDown={(e) => startDragNewGuide('y', e)}
        style={{ left: 0, top: RULER_SIZE_PX, width: RULER_SIZE_PX, height: heightPx }}
        title="Click or drag to add a horizontal guide"
        className="absolute bg-[#F8F6F2] border-r border-[#D7DBE0] overflow-visible cursor-row-resize"
      >
        {vTicks.map((y) => (
          <div
            key={y}
            style={{ top: y * scale }}
            className="absolute right-0 w-2 border-t border-[#B8BEC6] pointer-events-none"
          >
            <span
              className="absolute right-2.5 top-1 text-[8px] font-mono tabular-nums text-[#5F6368] leading-none"
              style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
            >
              {y}
            </span>
          </div>
        ))}
        {guides.y.map((gy, idx) => (
          <button
            key={`gy-${idx}`}
            type="button"
            data-testid={`ruler-guide-y-${idx}`}
            onPointerDown={(e) => startDragExistingGuide('y', idx, e)}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (canEdit) onMoveGuide('y', idx, null);
            }}
            title={`Horizontal guide at ${gy}px (drag to move, double-click to remove)`}
            style={{ top: gy * scale - 5 }}
            className="absolute right-0 h-2.5 w-3.5 bg-teal-600/90 hover:bg-teal-700 rounded-l-[2px] cursor-ns-resize z-20"
          />
        ))}
      </div>
    </div>
  );
}
