import type { SlideElement } from '../types.ts';
import { getElementAABB } from './geometry.ts';
import { uid } from './themes.ts';

export type AlignMode = 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom';
export type AlignTarget = 'slide' | 'selection';

function getSelectionBounds(els: SlideElement[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of els) {
    const b = getElementAABB(el);
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.w > maxX) maxX = b.x + b.w;
    if (b.y + b.h > maxY) maxY = b.y + b.h;
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/**
 * Expands a set of selected IDs to include every member of any group touched
 * (unless `ignoreGroups` is true, e.g. when editing inside a group).
 */
export function expandGroupSelection(elements: SlideElement[], selectedIds: string[], ignoreGroups = false): string[] {
  if (ignoreGroups) return selectedIds;
  const groupIds = new Set<string>();
  const idSet = new Set(selectedIds);
  for (const el of elements) {
    if (idSet.has(el.id) && el.groupId) groupIds.add(el.groupId);
  }
  if (groupIds.size === 0) return selectedIds;
  return elements.filter((el) => idSet.has(el.id) || (el.groupId && groupIds.has(el.groupId))).map((e) => e.id);
}

/**
 * Aligns selected elements relative to the slide canvas or the selection bounding box.
 */
export function alignElements(
  elements: SlideElement[],
  selectedIds: string[],
  mode: AlignMode,
  target: AlignTarget,
  slideW: number,
  slideH: number,
): SlideElement[] {
  const selSet = new Set(selectedIds);
  const selected = elements.filter((el) => selSet.has(el.id) && el.type !== 'connector');
  if (selected.length === 0) return elements;

  const effectiveTarget: AlignTarget = selected.length <= 1 ? 'slide' : target;
  const ref = effectiveTarget === 'selection'
    ? getSelectionBounds(selected)
    : { x: 0, y: 0, w: slideW, h: slideH };

  return elements.map((el) => {
    if (!selSet.has(el.id) || el.type === 'connector') return el;
    const b = getElementAABB(el);
    let dx = 0;
    let dy = 0;
    if (mode === 'left') dx = ref.x - b.x;
    else if (mode === 'center-h') dx = ref.x + ref.w / 2 - (b.x + b.w / 2);
    else if (mode === 'right') dx = ref.x + ref.w - (b.x + b.w);
    else if (mode === 'top') dy = ref.y - b.y;
    else if (mode === 'center-v') dy = ref.y + ref.h / 2 - (b.y + b.h / 2);
    else if (mode === 'bottom') dy = ref.y + ref.h - (b.y + b.h);
    return { ...el, x: Math.round(el.x + dx), y: Math.round(el.y + dy) };
  });
}

/**
 * Centers the entire selection as a cohesive block horizontally or vertically on the slide page.
 */
export function centerSelectionOnPage(
  elements: SlideElement[],
  selectedIds: string[],
  axis: 'h' | 'v' | 'both',
  slideW: number,
  slideH: number,
): SlideElement[] {
  const selSet = new Set(selectedIds);
  const selected = elements.filter((el) => selSet.has(el.id) && el.type !== 'connector');
  if (selected.length === 0) return elements;

  const ref = getSelectionBounds(selected);
  const dx = axis === 'h' || axis === 'both' ? (slideW - ref.w) / 2 - ref.x : 0;
  const dy = axis === 'v' || axis === 'both' ? (slideH - ref.h) / 2 - ref.y : 0;

  return elements.map((el) =>
    selSet.has(el.id) && el.type !== 'connector'
      ? { ...el, x: Math.round(el.x + dx), y: Math.round(el.y + dy) }
      : el,
  );
}

/**
 * Evenly distributes 3 or more selected elements horizontally or vertically by outer gaps.
 */
export function distributeElements(
  elements: SlideElement[],
  selectedIds: string[],
  axis: 'h' | 'v',
): SlideElement[] {
  const selSet = new Set(selectedIds);
  const selected = elements.filter((el) => selSet.has(el.id) && el.type !== 'connector');
  if (selected.length < 3) return elements;

  const items = selected
    .map((el) => ({ el, b: getElementAABB(el) }))
    .sort((a, b) => (axis === 'h' ? a.b.x - b.b.x : a.b.y - b.b.y));

  const first = items[0].b;
  const last = items[items.length - 1].b;
  const spanStart = axis === 'h' ? first.x : first.y;
  const spanEnd = axis === 'h' ? last.x + last.w : last.y + last.h;
  const totalSize = items.reduce((sum, it) => sum + (axis === 'h' ? it.b.w : it.b.h), 0);
  const gap = (spanEnd - spanStart - totalSize) / (items.length - 1);

  const shifts = new Map<string, { dx: number; dy: number }>();
  let cursor = spanStart;
  for (const it of items) {
    if (axis === 'h') {
      shifts.set(it.el.id, { dx: cursor - it.b.x, dy: 0 });
      cursor += it.b.w + gap;
    } else {
      shifts.set(it.el.id, { dx: 0, dy: cursor - it.b.y });
      cursor += it.b.h + gap;
    }
  }

  return elements.map((el) => {
    const s = shifts.get(el.id);
    if (!s) return el;
    return { ...el, x: Math.round(el.x + s.dx), y: Math.round(el.y + s.dy) };
  });
}

export function groupElements(elements: SlideElement[], selectedIds: string[]): { elements: SlideElement[]; groupId: string } {
  const selSet = new Set(selectedIds);
  const groupId = uid('grp');
  const next = elements.map((el) => (selSet.has(el.id) ? { ...el, groupId } : el));
  return { elements: next, groupId };
}

export function ungroupElements(elements: SlideElement[], selectedIds: string[]): SlideElement[] {
  const selSet = new Set(selectedIds);
  const targetGroups = new Set<string>();
  for (const el of elements) {
    if (selSet.has(el.id) && el.groupId) targetGroups.add(el.groupId);
  }
  return elements.map((el) => {
    if (selSet.has(el.id) || (el.groupId && targetGroups.has(el.groupId))) {
      const rest = { ...el };
      delete rest.groupId;
      return rest;
    }
    return el;
  });
}
