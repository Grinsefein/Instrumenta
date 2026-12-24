import { ArrowDown, ArrowUp, Play, Plus, Square, Trash2, Sparkles } from 'lucide-react';
import type {
  SlideAnimationEffect,
  SlideAnimationTrigger,
  SlideElement,
  SlideObjectAnimation,
  SlideTransitionKind,
} from '../../lib/types';
import {
  SLIDE_ANIMATION_OPTIONS,
  SLIDE_TRANSITION_OPTIONS,
  SLIDE_TRIGGER_OPTIONS,
} from '../../lib/slides/animations';
import { ExpressiveSelect } from '../expressive/ExpressiveSelect';
import { ExpressiveSlider } from '../expressive/ExpressiveSlider';

interface MotionSidebarProps {
  transitionKind: SlideTransitionKind;
  transitionDurationMs: number;
  animations: SlideObjectAnimation[];
  elements: SlideElement[];
  selectedElementId: string | null;
  canEdit: boolean;
  isPreviewPlaying: boolean;
  previewStep: number;
  totalPreviewSteps: number;
  onSetTransition: (kind: SlideTransitionKind, durationMs: number) => void;
  onApplyTransitionAll: (kind: SlideTransitionKind, durationMs: number) => void;
  onAddAnimation: (elementId: string) => void;
  onUpdateAnimation: (animId: string, patch: Partial<SlideObjectAnimation>) => void;
  onDeleteAnimation: (animId: string) => void;
  onReorderAnimation: (fromIdx: number, toIdx: number) => void;
  onPlayPreview: () => void;
  onStopPreview: () => void;
  onSelectElement: (elementId: string) => void;
}

function getElementLabel(el: SlideElement | undefined): string {
  if (!el) return 'Deleted object';
  if (el.text && el.text.trim()) {
    const clean = el.text.trim().replace(/\s+/g, ' ');
    return clean.length > 26 ? `${clean.slice(0, 26)}…` : clean;
  }
  switch (el.type) {
    case 'image':
      return 'Image';
    case 'shape':
      return el.shape ? `Shape (${el.shape})` : 'Shape';
    case 'table':
      return 'Table';
    case 'chart':
      return el.chartData?.title || 'Chart';
    case 'connector':
      return 'Connector';
    case 'line':
      return 'Line';
    case 'wordart':
      return 'WordArt';
    default:
      return 'Text box';
  }
}

export function MotionSidebar({
  transitionKind,
  transitionDurationMs,
  animations,
  elements,
  selectedElementId,
  canEdit,
  isPreviewPlaying,
  previewStep,
  totalPreviewSteps,
  onSetTransition,
  onApplyTransitionAll,
  onAddAnimation,
  onUpdateAnimation,
  onDeleteAnimation,
  onReorderAnimation,
  onPlayPreview,
  onStopPreview,
  onSelectElement,
}: MotionSidebarProps) {
  const elMap = new Map(elements.map((el) => [el.id, el]));
  const selectedEl = selectedElementId ? elMap.get(selectedElementId) ?? null : null;
  const normalizedKind: SlideTransitionKind =
    transitionKind === 'slide' ? 'slide-right' : transitionKind === 'zoom' ? 'zoom' : transitionKind;

  const transitionOptions =
    normalizedKind === 'zoom'
      ? [...SLIDE_TRANSITION_OPTIONS, { value: 'zoom' as SlideTransitionKind, label: 'Zoom' }]
      : SLIDE_TRANSITION_OPTIONS;

  return (
    <div className="space-y-5 text-xs">
      {/* Slide Transition Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-[#1F1F1F] text-[12px]">Slide transition</h3>
          <span className="text-[11px] text-[#5F6368] tabular-nums">
            {(transitionDurationMs / 1000).toFixed(1)}s
          </span>
        </div>

        <ExpressiveSelect<SlideTransitionKind>
          testId="slide-transition-select"
          fullWidth
          label="Transition"
          ariaLabel="Slide transition"
          accent="#C2591A"
          accentTint="#FEEFC3"
          disabled={!canEdit}
          value={normalizedKind}
          onChange={(val) => onSetTransition(val, transitionDurationMs)}
          options={transitionOptions}
        />

        <ExpressiveSlider
          testId="slide-transition-speed"
          label="Speed"
          min={200}
          max={1500}
          step={50}
          showStops
          disabled={!canEdit || normalizedKind === 'none'}
          value={transitionDurationMs}
          formatValue={(v) => `${(v / 1000).toFixed(1)}s`}
          accent="#C2591A"
          trackBg="#EFE4D7"
          onChange={(v) => onSetTransition(normalizedKind, v)}
        />

        <button
          type="button"
          disabled={!canEdit}
          onClick={() => onApplyTransitionAll(normalizedKind, transitionDurationMs)}
          className="w-full px-3 py-1.5 rounded-full border border-[#D7DBE0] hover:bg-[#F6F2EC] text-[#1F1F1F] text-[11px] font-medium transition-colors disabled:opacity-40 cursor-pointer"
        >
          Apply to all slides
        </button>
      </section>

      <div className="border-t border-[#E8EAED]" />

      {/* Object Animations Queue */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-[#1F1F1F] text-[12px] inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#C2591A]" />
            Object animations
          </h3>
          <span className="text-[11px] text-[#5F6368] tabular-nums">{animations.length}</span>
        </div>

        <button
          type="button"
          data-testid="add-animation-btn"
          disabled={!canEdit || !selectedEl}
          onClick={() => selectedEl && onAddAnimation(selectedEl.id)}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-full border border-dashed border-[#C2591A]/60 text-[#8F3E0D] bg-[#FFF8F1] hover:bg-[#FEEFC3]/60 text-[11px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{selectedEl ? `Add animation (${getElementLabel(selectedEl)})` : 'Select an object to animate'}</span>
        </button>

        {animations.length === 0 ? (
          <p className="text-[11px] text-[#5F6368] leading-relaxed bg-[#F8FAFD] rounded-xl p-3 border border-[#E8EAED]">
            No object animations yet. Select a text box, shape, image, or chart and click <strong>Add animation</strong>.
          </p>
        ) : (
          <div className="space-y-2.5">
            {animations.map((anim, idx) => {
              const target = elMap.get(anim.elementId);
              const isSelectedTarget = anim.elementId === selectedElementId;
              const supportsParagraph =
                target && (target.type === 'text' || target.type === 'shape') && (target.text ?? '').includes('\n');
              return (
                <div
                  key={anim.id}
                  data-testid={`animation-item-${idx}`}
                  className={`rounded-xl border p-2.5 space-y-2 transition-colors ${
                    isSelectedTarget
                      ? 'border-[#C2591A] bg-[#FFFBF6]'
                      : 'border-[#E1E3E1] bg-white hover:border-[#C4C7C5]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => target && onSelectElement(target.id)}
                      className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
                    >
                      <span className="w-4 h-4 rounded-full bg-[#FEEFC3] text-[#8F3E0D] text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                        {idx + 1}
                      </span>
                      <span className="truncate font-medium text-[#1F1F1F] text-[11px]">
                        {getElementLabel(target)}
                      </span>
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={!canEdit || idx === 0}
                        onClick={() => onReorderAnimation(idx, idx - 1)}
                        aria-label="Move animation up"
                        className="p-1 rounded hover:bg-[#F1F3F4] text-[#5F6368] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={!canEdit || idx >= animations.length - 1}
                        onClick={() => onReorderAnimation(idx, idx + 1)}
                        aria-label="Move animation down"
                        className="p-1 rounded hover:bg-[#F1F3F4] text-[#5F6368] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => onDeleteAnimation(anim.id)}
                        aria-label="Delete animation"
                        className="p-1 rounded hover:bg-red-50 text-[#5F6368] hover:text-red-600 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="Animation effect"
                      disabled={!canEdit}
                      value={anim.effect}
                      onChange={(e) =>
                        onUpdateAnimation(anim.id, { effect: e.target.value as SlideAnimationEffect })
                      }
                      className="px-2 py-1.5 text-[11px] rounded-lg border border-[#D7DBE0] bg-white text-[#1F1F1F] outline-none focus:border-[#C2591A]"
                    >
                      {SLIDE_ANIMATION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Animation trigger"
                      disabled={!canEdit}
                      value={anim.trigger}
                      onChange={(e) =>
                        onUpdateAnimation(anim.id, { trigger: e.target.value as SlideAnimationTrigger })
                      }
                      className="px-2 py-1.5 text-[11px] rounded-lg border border-[#D7DBE0] bg-white text-[#1F1F1F] outline-none focus:border-[#C2591A]"
                    >
                      {SLIDE_TRIGGER_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {anim.effect !== 'appear' && anim.effect !== 'disappear' && (
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-[#5F6368] shrink-0">Duration</span>
                      <input
                        type="range"
                        min={150}
                        max={2000}
                        step={50}
                        disabled={!canEdit}
                        value={anim.durationMs}
                        onChange={(e) => onUpdateAnimation(anim.id, { durationMs: Number(e.target.value) })}
                        className="flex-1 accent-[#C2591A] h-1"
                      />
                      <span className="text-[10px] font-mono tabular-nums text-[#444746] w-7 text-right">
                        {(anim.durationMs / 1000).toFixed(1)}s
                      </span>
                    </div>
                  )}

                  {(target?.type === 'text' || target?.type === 'shape') && (
                    <label className="flex items-center gap-2 text-[11px] text-[#444746] cursor-pointer pt-0.5">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={Boolean(anim.byParagraph)}
                        onChange={(e) => onUpdateAnimation(anim.id, { byParagraph: e.target.checked })}
                        className="accent-[#C2591A] w-3.5 h-3.5 rounded"
                      />
                      <span>By paragraph{supportsParagraph ? '' : ' (multi-line text)'}</span>
                    </label>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="border-t border-[#E8EAED] pt-3">
        {isPreviewPlaying ? (
          <button
            type="button"
            data-testid="slide-transition-stop"
            onClick={onStopPreview}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium transition-colors cursor-pointer"
          >
            <Square className="w-3 h-3 fill-current" />
            <span>
              Stop preview{totalPreviewSteps > 0 ? ` (${previewStep}/${totalPreviewSteps})` : ''}
            </span>
          </button>
        ) : (
          <button
            type="button"
            data-testid="slide-transition-play"
            onClick={onPlayPreview}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-[#C2591A] hover:bg-[#A14611] text-white text-xs font-medium transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Play</span>
          </button>
        )}
      </div>
    </div>
  );
}
