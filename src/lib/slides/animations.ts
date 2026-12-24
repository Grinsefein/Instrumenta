import type {
  SlideAnimationEffect,
  SlideAnimationTrigger,
  SlideElement,
  SlideObjectAnimation,
  SlideTransitionKind,
} from '../types';

export interface TransitionOption {
  value: SlideTransitionKind;
  label: string;
}

export const SLIDE_TRANSITION_OPTIONS: TransitionOption[] = [
  { value: 'none', label: 'None' },
  { value: 'dissolve', label: 'Dissolve' },
  { value: 'fade', label: 'Fade' },
  { value: 'slide-right', label: 'Slide from right' },
  { value: 'slide-left', label: 'Slide from left' },
  { value: 'flip', label: 'Flip' },
  { value: 'cube', label: 'Cube' },
  { value: 'gallery', label: 'Gallery' },
];

export const SLIDE_ANIMATION_OPTIONS: { value: SlideAnimationEffect; label: string; category: 'entrance' | 'exit' | 'emphasis' }[] = [
  { value: 'appear', label: 'Appear', category: 'entrance' },
  { value: 'disappear', label: 'Disappear', category: 'exit' },
  { value: 'fade-in', label: 'Fade in', category: 'entrance' },
  { value: 'fade-out', label: 'Fade out', category: 'exit' },
  { value: 'fly-in', label: 'Fly in', category: 'entrance' },
  { value: 'fly-out', label: 'Fly out', category: 'exit' },
  { value: 'zoom-in', label: 'Zoom in', category: 'entrance' },
  { value: 'zoom-out', label: 'Zoom out', category: 'exit' },
  { value: 'spin', label: 'Spin', category: 'emphasis' },
];

export const SLIDE_TRIGGER_OPTIONS: { value: SlideAnimationTrigger; label: string }[] = [
  { value: 'on-click', label: 'On click' },
  { value: 'with-previous', label: 'With previous' },
  { value: 'after-previous', label: 'After previous' },
];

export function isExitAnimation(effect: SlideAnimationEffect): boolean {
  return effect === 'disappear' || effect === 'fade-out' || effect === 'fly-out' || effect === 'zoom-out';
}

export function isEntranceAnimation(effect: SlideAnimationEffect): boolean {
  return effect === 'appear' || effect === 'fade-in' || effect === 'fly-in' || effect === 'zoom-in';
}

export function getTransitionCssClass(kind: SlideTransitionKind | undefined): string {
  switch (kind) {
    case 'fade':
      return 'wd-tr-fade';
    case 'dissolve':
      return 'wd-tr-dissolve';
    case 'slide':
    case 'slide-right':
      return 'wd-tr-slide-right';
    case 'slide-left':
      return 'wd-tr-slide-left';
    case 'flip':
      return 'wd-tr-flip';
    case 'cube':
      return 'wd-tr-cube';
    case 'gallery':
      return 'wd-tr-gallery';
    case 'zoom':
      return 'wd-tr-zoom';
    default:
      return '';
  }
}

export function getAnimationCssClass(effect: SlideAnimationEffect): string {
  return `wd-anim-${effect}`;
}

export function getParagraphLines(text: string | undefined): string[] {
  if (!text) return [];
  const raw = text.split(/\r?\n/);
  const lines = raw.filter((line) => line.trim().length > 0);
  return lines.length > 0 ? lines : [raw[0] ?? ''];
}

export interface ExpandedAnimationStep {
  id: string;
  animationId: string;
  elementId: string;
  effect: SlideAnimationEffect;
  trigger: SlideAnimationTrigger;
  durationMs: number;
  /** 0-based paragraph index when expanded with byParagraph */
  paragraphIndex?: number;
  /** 1-based click step number (group) */
  clickStep: number;
  /** Delay within its click group in milliseconds */
  delayMs: number;
}

/**
 * Expands a slide's animation queue into ordered execution items grouped by click step.
 * - `on-click` starts a new click group.
 * - `with-previous` joins the current click group at the same delay as the previous item.
 * - `after-previous` joins the current click group delayed after the previous item completes.
 * - `byParagraph` expands multi-line text elements into individual paragraph sub-steps.
 */
export function buildAnimationSteps(
  animations: SlideObjectAnimation[] | undefined,
  elements: SlideElement[],
): { steps: ExpandedAnimationStep[]; totalClickSteps: number } {
  if (!animations || animations.length === 0) {
    return { steps: [], totalClickSteps: 0 };
  }
  const elMap = new Map(elements.map((el) => [el.id, el]));
  const steps: ExpandedAnimationStep[] = [];
  let clickStep = 0;
  let lastStartMs = 0;
  let lastEndMs = 0;

  for (const anim of animations) {
    const el = elMap.get(anim.elementId);
    if (!el) continue;

    const lines = anim.byParagraph && (el.type === 'text' || el.type === 'shape')
      ? getParagraphLines(el.text)
      : [];
    const expandParagraphs = lines.length > 1;
    const effectiveDur =
      anim.effect === 'appear' || anim.effect === 'disappear'
        ? Math.max(0, Math.min(80, anim.durationMs))
        : Math.max(120, Math.min(3000, anim.durationMs));

    if (expandParagraphs) {
      lines.forEach((_, pIdx) => {
        const trigger: SlideAnimationTrigger = pIdx === 0 ? anim.trigger : 'on-click';
        let delayMs = 0;
        if (steps.length === 0 || trigger === 'on-click') {
          clickStep += 1;
          delayMs = 0;
        } else if (trigger === 'with-previous') {
          delayMs = lastStartMs;
        } else {
          delayMs = lastEndMs;
        }
        lastStartMs = delayMs;
        lastEndMs = delayMs + effectiveDur;
        steps.push({
          id: `${anim.id}::p${pIdx}`,
          animationId: anim.id,
          elementId: anim.elementId,
          effect: anim.effect,
          trigger,
          durationMs: effectiveDur,
          paragraphIndex: pIdx,
          clickStep,
          delayMs,
        });
      });
    } else {
      let delayMs = 0;
      if (steps.length === 0) {
        if (anim.trigger === 'on-click') {
          clickStep = 1;
        } else {
          // Non-click first item auto-plays at step 0 (immediately on slide load)
          clickStep = 0;
        }
        delayMs = 0;
      } else if (anim.trigger === 'on-click') {
        clickStep += 1;
        delayMs = 0;
      } else if (anim.trigger === 'with-previous') {
        delayMs = lastStartMs;
      } else {
        delayMs = lastEndMs;
      }
      lastStartMs = delayMs;
      lastEndMs = delayMs + effectiveDur;
      steps.push({
        id: anim.id,
        animationId: anim.id,
        elementId: anim.elementId,
        effect: anim.effect,
        trigger: anim.trigger,
        durationMs: effectiveDur,
        clickStep,
        delayMs,
      });
    }
  }

  return { steps, totalClickSteps: clickStep };
}

export interface ElementRuntimeAnimState {
  visible: boolean;
  /** Currently playing animation class (only for steps matching `activeClickStep`) */
  activeClass: string;
  activeDurationMs: number;
  activeDelayMs: number;
  activeKey: string;
  /** Per-paragraph state map when `byParagraph` is used on this element */
  paragraphStates?: Record<
    number,
    {
      visible: boolean;
      activeClass: string;
      activeDurationMs: number;
      activeDelayMs: number;
    }
  >;
}

/**
 * Computes visibility and active CSS animation class for a single slide element
 * at `currentClickStep` (0 = initial slide state before first click; 1..N = after click k).
 */
export function getElementRuntimeState(
  elementId: string,
  steps: ExpandedAnimationStep[],
  currentClickStep: number,
  animateCurrentStep: boolean,
): ElementRuntimeAnimState | null {
  const elSteps = steps.filter((s) => s.elementId === elementId);
  if (elSteps.length === 0) return null;

  const hasParagraphSteps = elSteps.some((s) => s.paragraphIndex !== undefined);

  if (hasParagraphSteps) {
    const paragraphStates: NonNullable<ElementRuntimeAnimState['paragraphStates']> = {};
    const byPara = new Map<number, ExpandedAnimationStep[]>();
    for (const s of elSteps) {
      const idx = s.paragraphIndex ?? 0;
      const list = byPara.get(idx) ?? [];
      list.push(s);
      byPara.set(idx, list);
    }

    let anyVisible = false;
    for (const [pIdx, pSteps] of byPara.entries()) {
      const firstEntrance = pSteps.find((s) => isEntranceAnimation(s.effect));
      const firstStep = pSteps[0];
      let visible = firstEntrance && firstEntrance === firstStep ? false : true;
      let activeClass = '';
      let activeDurationMs = 450;
      let activeDelayMs = 0;

      for (const s of pSteps) {
        if (s.clickStep <= currentClickStep) {
          if (isEntranceAnimation(s.effect)) visible = true;
          else if (isExitAnimation(s.effect)) visible = false;
          if (s.clickStep === currentClickStep && animateCurrentStep) {
            activeClass = getAnimationCssClass(s.effect);
            activeDurationMs = s.durationMs;
            activeDelayMs = s.delayMs;
          }
        }
      }
      if (visible || activeClass) anyVisible = true;
      paragraphStates[pIdx] = { visible, activeClass, activeDurationMs, activeDelayMs };
    }

    return {
      visible: anyVisible,
      activeClass: '',
      activeDurationMs: 450,
      activeDelayMs: 0,
      activeKey: `p-${currentClickStep}`,
      paragraphStates,
    };
  }

  // Whole-element animation chain
  const firstStep = elSteps[0];
  let visible = isEntranceAnimation(firstStep.effect) ? false : true;
  let activeClass = '';
  let activeDurationMs = 450;
  let activeDelayMs = 0;
  let activeKey = '';

  for (const s of elSteps) {
    if (s.clickStep <= currentClickStep) {
      if (isEntranceAnimation(s.effect)) visible = true;
      else if (isExitAnimation(s.effect)) visible = false;
      if (s.clickStep === currentClickStep && animateCurrentStep) {
        activeClass = getAnimationCssClass(s.effect);
        activeDurationMs = s.durationMs;
        activeDelayMs = s.delayMs;
        activeKey = `${s.id}-${currentClickStep}`;
      }
    }
  }

  // Keep exit animations mounted while their exit transition plays
  const renderVisible = visible || Boolean(activeClass);
  return {
    visible: renderVisible,
    activeClass,
    activeDurationMs,
    activeDelayMs,
    activeKey,
  };
}
