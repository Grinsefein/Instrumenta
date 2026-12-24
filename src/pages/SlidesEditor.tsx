import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import * as Y from 'yjs';
import {
  Play,
  Plus,
  Copy,
  Trash2,
  Type,
  Square,
  Circle,
  Minus,
  Image as ImageIcon,
  Layers,
  Undo2,
  Redo2,
  Palette,
  MonitorPlay,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Bold,
  Italic,
  RotateCw,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Sparkles,
  ChevronDown,
  MessageSquarePlus,
  LayoutGrid,
  MessageSquare,
} from 'lucide-react';
import { useDocSession } from '../hooks/useDocSession';
import { EditorShell, type EditorCoreActions } from '../components/EditorShell';
import { CommentsPanel } from '../components/CommentsPanel';
import { SlideWatcherBadges } from '../components/SlideWatcherBadges';
import { VersionHistoryPanel } from '../components/VersionHistoryPanel';
import { ShareDialog } from '../components/ShareDialog';
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import type { CompanionTool } from '../components/CompanionRail';
import { useI18n } from '../lib/i18n';
import { ExpressiveSelect } from '../components/expressive/ExpressiveSelect';
import { ExpressiveColorPicker } from '../components/expressive/ExpressiveColorPicker';
import { ExpressiveSlider } from '../components/expressive/ExpressiveSlider';
import { useSnackbar } from '../components/expressive/SnackbarProvider';
import { MobileFloatingToolbar } from '../components/expressive/MobileFloatingToolbar';
import {
  SLIDE_HEIGHT,
  SLIDE_THEMES,
  SLIDE_WIDTH,
  createLayoutElements,
  getThemeById,
  uid,
} from '../lib/slides/themes';
import {
  buildArrowPoints,
  buildCalloutPath,
  computeMarqueeSelection,
  computeOBBResize,
  computeShapeParamFromLocalPoint,
  computeVectorRotation,
  constrainDragAxis,
  DEG_TO_RAD,
  getArrowHeadRatio,
  getCalloutTailPoint,
  getElementAABB,
  getShapeParamHandle,
  getShapeRadius,
  normalizeRect,
  worldToLocal,
  type ResizeHandle,
  type ShapeParamKind,
} from '../lib/slides/geometry';
import { computeSnap, type SnapGuideLine } from '../lib/slides/snapping';
import {
  computeNextDuplicateOffset,
  reconcileSmartDuplicateSelection,
  recordDuplicateCreated,
  recordPostDuplicateMove,
  type SmartDuplicateState,
} from '../lib/slides/powerDuplicate';
import { useSlideThumbnails } from '../lib/slides/useSlideThumbnails';
import { RULER_SIZE_PX, SlideRulerGuides } from '../components/slides/SlideRulerGuides';
import { apiFetch } from '../lib/auth';
import { buildSlidesActions, SLIDES_SUBMENUS } from '../lib/slides/slidesActions';
import {
  SlidesMenuDialogs,
  type SlidesDialogKind,
  type SlidesViewSettings,
} from '../components/slides/SlidesMenuDialogs';
import { sanitizeUrl } from '../lib/security/sanitize';
import type {
  DocMeta,
  DocRole,
  ShapeVariant,
  SlideElement,
  SlideGuides,
  SlideLayoutKind,
  SlidePage,
  SlideTransitionKind,
  SyncStatus,
  UserProfile,
  AwarenessUser,
  CommentAnchor,
  CommentThread,
} from '../lib/types';
import type { WorkspaceSession } from '../lib/crdt/workspaceDoc';

const SLIDES_PREFS_KEY = 'workdesk_slides_prefs_v1';

const DEFAULT_SLIDES_PREFS: SlidesViewSettings = {
  showGuides: false,
  snapToGrid: true,
  showNotes: true,
  showFilmstrip: true,
  gridView: false,
  zoom: 'fit',
  showSlideNumbers: false,
  focusMode: false,
  aspectRatio: '16:9',
  docLanguage: 'en',
};

const COMMON_SLIDE_TYPOS: Record<string, string> = {
  teh: 'the',
  adn: 'and',
  recieve: 'receive',
  occured: 'occurred',
  seperate: 'separate',
  definately: 'definitely',
  untill: 'until',
  wich: 'which',
  becuase: 'because',
  thier: 'their',
  langauge: 'language',
  presenation: 'presentation',
  sumary: 'summary',
  calender: 'calendar',
  managment: 'management',
  busines: 'business',
  enviroment: 'environment',
  goverment: 'government',
  acheive: 'achieve',
  beleive: 'believe',
  adress: 'address',
  tommorow: 'tomorrow',
  sucess: 'success',
  neccessary: 'necessary',
};

function loadSlidesPrefs(): SlidesViewSettings {
  try {
    const raw = localStorage.getItem(SLIDES_PREFS_KEY);
    if (!raw) return DEFAULT_SLIDES_PREFS;
    return { ...DEFAULT_SLIDES_PREFS, ...(JSON.parse(raw) as Partial<SlidesViewSettings>) };
  } catch {
    return DEFAULT_SLIDES_PREFS;
  }
}

interface SlidesEditorProps {
  docId: string;
  onNavigate: (path: string) => void;
}

export default function SlidesEditor({ docId, onNavigate }: SlidesEditorProps) {
  const state = useDocSession(docId);

  if (state.loading) {
    return (
      <div className="h-screen bg-[#F6F8FA] flex flex-col">
        <div className="h-24 bg-white border-b border-slate-200 animate-pulse" />
        <div className="flex-1 flex p-6 gap-6">
          <div className="w-48 bg-white rounded-lg border border-slate-200 animate-pulse" />
          <div className="flex-1 bg-white rounded-lg border border-slate-200 animate-pulse" />
        </div>
      </div>
    );
  }

  if (state.error || !state.meta || !state.session) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#F6F8FA] p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md text-center space-y-3">
          <h1 className="font-display text-lg font-semibold text-slate-900">Unable to open presentation</h1>
          <p className="text-sm text-slate-500">{state.error ?? 'The presentation may have been deleted.'}</p>
          <button
            type="button"
            onClick={() => onNavigate('/slides')}
            className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg"
          >
            Back to Slides
          </button>
        </div>
      </div>
    );
  }

  return (
    <SlidesEditorInner
      docId={docId}
      meta={state.meta}
      role={state.role}
      setRole={state.setRole}
      user={state.user}
      session={state.session}
      syncStatus={state.syncStatus}
      threads={state.threads}
      versions={state.versions}
      onNavigate={onNavigate}
      onRename={state.renameDoc}
      onToggleStar={state.toggleStar}
      onSavePermissions={state.savePermissions}
      onSaveShareSettings={state.saveShareSettings}
      onUpdateMeta={state.updateMetaLocal}
      onCreateComment={state.createComment}
      onReplyComment={state.replyComment}
      onToggleCommentStatus={state.toggleCommentStatus}
      onSaveNamedVersion={state.saveNamedVersion}
      onPreviewVersion={state.previewVersion}
      onRestoreVersion={state.restoreVersion}
      onToggleOffline={state.toggleOffline}
      onRetrySync={state.retrySync}
    />
  );
}

function renderSnapOverlay(container: HTMLDivElement | null, guides: SnapGuideLine[]) {
  if (!container) return;
  while (container.firstChild) container.removeChild(container.firstChild);
  for (const g of guides) {
    const line = document.createElement('div');
    line.style.position = 'absolute';
    line.style.pointerEvents = 'none';
    if (g.kind === 'spacing') {
      line.style.backgroundColor = '#EF4444';
      if (g.axis === 'x') {
        line.style.left = `${g.pos}px`;
        line.style.top = `${g.from ?? 0}px`;
        line.style.width = '1.5px';
        line.style.height = `${Math.max(12, (g.to ?? SLIDE_HEIGHT) - (g.from ?? 0))}px`;
      } else {
        line.style.top = `${g.pos}px`;
        line.style.left = `${g.from ?? 0}px`;
        line.style.height = '1.5px';
        line.style.width = `${Math.max(12, (g.to ?? SLIDE_WIDTH) - (g.from ?? 0))}px`;
      }
      if (typeof g.gap === 'number' && g.gap > 0) {
        const badge = document.createElement('div');
        badge.textContent = `${g.gap}`;
        badge.style.position = 'absolute';
        badge.style.background = '#EF4444';
        badge.style.color = '#FFFFFF';
        badge.style.fontSize = '10px';
        badge.style.fontFamily = 'JetBrains Mono, monospace';
        badge.style.padding = '1px 4px';
        badge.style.borderRadius = '4px';
        badge.style.lineHeight = '1.2';
        badge.style.whiteSpace = 'nowrap';
        if (g.axis === 'x') {
          badge.style.left = `${g.pos + 4}px`;
          badge.style.top = `${((g.from ?? 0) + (g.to ?? 0)) / 2 - 8}px`;
        } else {
          badge.style.left = `${((g.from ?? 0) + (g.to ?? 0)) / 2 - 10}px`;
          badge.style.top = `${g.pos + 4}px`;
        }
        container.appendChild(badge);
      }
    } else {
      line.style.backgroundColor = g.kind === 'ruler' ? '#0D9488' : '#EF4444';
      line.style.opacity = '0.9';
      if (g.axis === 'x') {
        line.style.left = `${g.pos}px`;
        line.style.top = '0';
        line.style.bottom = '0';
        line.style.width = '1px';
      } else {
        line.style.top = `${g.pos}px`;
        line.style.left = '0';
        line.style.right = '0';
        line.style.height = '1px';
      }
    }
    line.dataset.snapGuide = g.axis;
    line.dataset.snapKind = g.kind;
    container.appendChild(line);
  }
}

function applyShapeSvgGeometry(node: HTMLElement | null, el: SlideElement, w: number, h: number, styleOverride?: Partial<SlideElement['style']>) {
  if (!node || el.type !== 'shape') return;
  const svg = node.querySelector('svg[data-shape-svg]') as SVGSVGElement | null;
  if (!svg) return;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const mergedStyle = styleOverride ? { ...el.style, ...styleOverride } : el.style;
  const sw = mergedStyle.strokeWidth ?? 0;

  if (el.shape === 'ellipse') {
    const ell = svg.querySelector('ellipse');
    if (ell) {
      ell.setAttribute('cx', String(w / 2));
      ell.setAttribute('cy', String(h / 2));
      ell.setAttribute('rx', String(Math.max(1, w / 2 - sw)));
      ell.setAttribute('ry', String(Math.max(1, h / 2 - sw)));
    }
  } else if (el.shape === 'triangle') {
    const poly = svg.querySelector('polygon');
    if (poly) poly.setAttribute('points', `${w / 2},0 ${w},${h} 0,${h}`);
  } else if (el.shape === 'diamond') {
    const poly = svg.querySelector('polygon');
    if (poly) poly.setAttribute('points', `${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}`);
  } else if (el.shape === 'arrow') {
    const poly = svg.querySelector('polygon');
    if (poly) poly.setAttribute('points', buildArrowPoints(w, h, getArrowHeadRatio({ style: mergedStyle })));
  } else if (el.shape === 'callout') {
    const path = svg.querySelector('path');
    if (path) {
      const tail = getCalloutTailPoint({ w, h, style: mergedStyle });
      path.setAttribute(
        'd',
        buildCalloutPath(w, h, mergedStyle.radius ?? 12, w > 0 ? tail.x / w : 0.25, h > 0 ? tail.y / h : 1.28),
      );
    }
  } else {
    const rect = svg.querySelector('rect');
    if (rect) {
      rect.setAttribute('width', String(w));
      rect.setAttribute('height', String(h));
      rect.setAttribute('rx', String(getShapeRadius({ w, h, shape: el.shape, style: mergedStyle })));
    }
  }

  // Keep yellow diamond handle positioned correctly
  const diamond = node.querySelector('[data-shape-diamond]') as HTMLElement | null;
  if (diamond) {
    const nextHandle = getShapeParamHandle({ ...el, w, h, style: mergedStyle });
    if (nextHandle) {
      diamond.style.left = `${nextHandle.x}px`;
      diamond.style.top = `${nextHandle.y}px`;
    }
  }
}

export function SlideSurface({
  slide,
  themeBackground,
  interactive = false,
  selectedId,
  selectedIds,
  editingId,
  onSelect,
  onStartEdit,
  onTextChange,
  onTableCellChange,
  onPointerDownEl,
  onResizeStart,
  onRotateStart,
  onShapeParamStart,
  onContextMenuEl,
  onCanvasPointerDown,
  elNodeRefs,
  snapOverlayRef,
  marqueeRef,
  rulerGuides,
  snapGuides,
  showGuides = false,
  slideNumber,
  showSlideNumber = false,
}: {
  slide: SlidePage;
  themeBackground: string;
  interactive?: boolean;
  selectedId?: string | null;
  selectedIds?: string[];
  editingId?: string | null;
  onSelect?: (id: string, additive?: boolean) => void;
  onStartEdit?: (id: string) => void;
  onTextChange?: (id: string, text: string) => void;
  onTableCellChange?: (id: string, row: number, col: number, value: string) => void;
  onPointerDownEl?: (e: React.PointerEvent, el: SlideElement) => void;
  onResizeStart?: (e: React.PointerEvent, el: SlideElement, handle: ResizeHandle) => void;
  onRotateStart?: (e: React.PointerEvent, el: SlideElement) => void;
  onShapeParamStart?: (e: React.PointerEvent, el: SlideElement, kind: ShapeParamKind) => void;
  onContextMenuEl?: (e: React.MouseEvent, el: SlideElement) => void;
  onCanvasPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  elNodeRefs?: React.MutableRefObject<Map<string, HTMLDivElement>>;
  snapOverlayRef?: React.RefObject<HTMLDivElement | null>;
  marqueeRef?: React.RefObject<HTMLDivElement | null>;
  rulerGuides?: SlideGuides;
  snapGuides?: { x?: number; y?: number };
  showGuides?: boolean;
  slideNumber?: number;
  showSlideNumber?: boolean;
}) {
  const sorted = [...slide.elements].sort((a, b) => a.z - b.z);
  const bg = slide.background ?? themeBackground;
  const selSet = new Set(selectedIds ?? (selectedId ? [selectedId] : []));
  const primaryId = selectedId ?? (selectedIds && selectedIds.length > 0 ? selectedIds[selectedIds.length - 1] : null);

  return (
    <div
      style={{ width: SLIDE_WIDTH, height: SLIDE_HEIGHT, backgroundColor: bg }}
      className="relative overflow-hidden select-none"
      onPointerDown={(e) => {
        if (!interactive) return;
        onCanvasPointerDown?.(e);
      }}
    >
      {sorted.map((el) => {
        const isSel = interactive && selSet.has(el.id);
        const isPrimarySel = interactive && primaryId === el.id;
        const isEditing = interactive && editingId === el.id;
        const style: React.CSSProperties = {
          position: 'absolute',
          left: el.x,
          top: el.y,
          width: el.w,
          height: el.h,
          transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
          transformOrigin: 'center center',
          opacity: el.style.opacity ?? 1,
          zIndex: el.z,
          cursor: interactive ? (isEditing ? 'text' : 'move') : 'default',
        };
        const paramHandle = isPrimarySel && !isEditing ? getShapeParamHandle(el) : null;

        return (
          <div
            key={el.id}
            data-el-id={el.id}
            ref={(node) => {
              if (!elNodeRefs) return;
              if (node) elNodeRefs.current.set(el.id, node);
              else elNodeRefs.current.delete(el.id);
            }}
            style={style}
            onPointerDown={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              onSelect?.(el.id, e.shiftKey);
              if (!isEditing) onPointerDownEl?.(e, el);
            }}
            onDoubleClick={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              if (el.type === 'text') onStartEdit?.(el.id);
            }}
            onContextMenu={(e) => {
              if (!interactive) return;
              e.preventDefault();
              e.stopPropagation();
              if (!selSet.has(el.id)) onSelect?.(el.id, false);
              onContextMenuEl?.(e, el);
            }}
            className={isSel ? (isPrimarySel ? 'ring-2 ring-[#C2591A] ring-offset-0' : 'ring-2 ring-[#C2591A]/75 ring-offset-0') : ''}
          >
            {el.type === 'shape' && (
              <svg data-shape-svg="1" viewBox={`0 0 ${el.w} ${el.h}`} className="w-full h-full overflow-visible">
                {el.shape === 'ellipse' ? (
                  <ellipse
                    cx={el.w / 2}
                    cy={el.h / 2}
                    rx={Math.max(1, el.w / 2 - (el.style.strokeWidth ?? 0))}
                    ry={Math.max(1, el.h / 2 - (el.style.strokeWidth ?? 0))}
                    fill={el.style.fill ?? '#E2E8F0'}
                    stroke={el.style.stroke}
                    strokeWidth={el.style.strokeWidth ?? 0}
                  />
                ) : el.shape === 'triangle' ? (
                  <polygon
                    points={`${el.w / 2},0 ${el.w},${el.h} 0,${el.h}`}
                    fill={el.style.fill ?? '#E2E8F0'}
                    stroke={el.style.stroke}
                    strokeWidth={el.style.strokeWidth ?? 0}
                  />
                ) : el.shape === 'diamond' ? (
                  <polygon
                    points={`${el.w / 2},0 ${el.w},${el.h / 2} ${el.w / 2},${el.h} 0,${el.h / 2}`}
                    fill={el.style.fill ?? '#E2E8F0'}
                    stroke={el.style.stroke}
                    strokeWidth={el.style.strokeWidth ?? 0}
                  />
                ) : el.shape === 'arrow' ? (
                  <polygon
                    points={buildArrowPoints(el.w, el.h, getArrowHeadRatio(el))}
                    fill={el.style.fill ?? '#E2E8F0'}
                    stroke={el.style.stroke}
                    strokeWidth={el.style.strokeWidth ?? 0}
                  />
                ) : el.shape === 'callout' ? (
                  (() => {
                    const tail = getCalloutTailPoint(el);
                    return (
                      <path
                        d={buildCalloutPath(
                          el.w,
                          el.h,
                          el.style.radius ?? 12,
                          el.w > 0 ? tail.x / el.w : 0.25,
                          el.h > 0 ? tail.y / el.h : 1.28,
                        )}
                        fill={el.style.fill ?? '#E2E8F0'}
                        stroke={el.style.stroke}
                        strokeWidth={el.style.strokeWidth ?? 0}
                      />
                    );
                  })()
                ) : (
                  <rect
                    x={0}
                    y={0}
                    width={el.w}
                    height={el.h}
                    rx={getShapeRadius(el)}
                    fill={el.style.fill ?? '#E2E8F0'}
                    stroke={el.style.stroke}
                    strokeWidth={el.style.strokeWidth ?? 0}
                  />
                )}
              </svg>
            )}

            {el.type === 'line' && (
              <svg viewBox={`0 0 ${el.w} ${Math.max(4, el.h)}`} className="w-full h-full overflow-visible">
                <line
                  x1={0}
                  y1={Math.max(2, el.h / 2)}
                  x2={el.w}
                  y2={Math.max(2, el.h / 2)}
                  stroke={el.style.stroke ?? '#1A73E8'}
                  strokeWidth={el.style.strokeWidth ?? 2}
                />
              </svg>
            )}

            {el.type === 'image' && el.src && (
              <img
                src={sanitizeUrl(el.src)}
                alt=""
                draggable={false}
                referrerPolicy="no-referrer"
                style={{ borderRadius: el.style.radius ?? 0 }}
                className="w-full h-full object-cover pointer-events-none"
              />
            )}

            {el.type === 'table' && el.tableData && (
              <table className="w-full h-full border-collapse table-fixed bg-white">
                <tbody>
                  {el.tableData.map((row, ri) => (
                    <tr key={ri} className={ri === 0 ? 'bg-[#F8FAFD] font-semibold' : ''}>
                      {row.map((cellVal, ci) => (
                        <td
                          key={ci}
                          style={{
                            border: `${el.style.strokeWidth ?? 1}px solid ${el.style.stroke ?? '#CBD5E1'}`,
                            fontSize: el.style.fontSize ?? 14,
                            color: el.style.color ?? '#0F172A',
                          }}
                          className="p-0 align-middle overflow-hidden"
                        >
                          {interactive && isPrimarySel ? (
                            <input
                              type="text"
                              value={cellVal}
                              aria-label={`Table row ${ri + 1} column ${ci + 1}`}
                              onPointerDown={(e) => e.stopPropagation()}
                              onChange={(e) => onTableCellChange?.(el.id, ri, ci, e.target.value)}
                              className="w-full h-full px-2 py-1 bg-transparent outline-none focus:bg-[#FEF0E6]/40"
                            />
                          ) : (
                            <div className="px-2 py-1 truncate">{cellVal}</div>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {el.type === 'text' && (
              isEditing ? (
                <textarea
                  autoFocus
                  aria-label="Edit slide text"
                  value={el.text ?? ''}
                  onChange={(e) => onTextChange?.(el.id, e.target.value)}
                  onPointerDown={(e) => e.stopPropagation()}
                  style={{
                    fontFamily: el.style.fontFamily ?? 'DM Sans',
                    fontSize: el.style.fontSize ?? 20,
                    fontWeight: el.style.fontWeight === 'bold' ? 700 : el.style.fontWeight === 'semibold' ? 600 : 400,
                    fontStyle: el.style.fontStyle ?? 'normal',
                    color: el.style.color ?? '#0F172A',
                    textAlign: el.style.textAlign ?? 'left',
                    lineHeight: el.style.lineHeight ?? 1.4,
                    padding: el.style.padding ?? 4,
                  }}
                  className="w-full h-full bg-transparent outline-none resize-none overflow-hidden"
                />
              ) : (
                <div
                  style={{
                    fontFamily: el.style.fontFamily ?? 'DM Sans',
                    fontSize: el.style.fontSize ?? 20,
                    fontWeight: el.style.fontWeight === 'bold' ? 700 : el.style.fontWeight === 'semibold' ? 600 : 400,
                    fontStyle: el.style.fontStyle ?? 'normal',
                    color: el.style.color ?? '#0F172A',
                    textAlign: el.style.textAlign ?? 'left',
                    lineHeight: el.style.lineHeight ?? 1.4,
                    padding: el.style.padding ?? 4,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                  className="w-full h-full overflow-hidden"
                >
                  {el.text}
                </div>
              )
            )}

            {/* Selection resize + rotate + yellow diamond shape-parameter handles */}
            {isPrimarySel && !isEditing && (
              <>
                {(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as ResizeHandle[]).map((h) => {
                  const pos: Record<ResizeHandle, string> = {
                    nw: '-top-1.5 -left-1.5 cursor-nwse-resize',
                    n: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize',
                    ne: '-top-1.5 -right-1.5 cursor-nesw-resize',
                    e: 'top-1/2 -translate-y-1/2 -right-1.5 cursor-ew-resize',
                    se: '-bottom-1.5 -right-1.5 cursor-nwse-resize',
                    s: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize',
                    sw: '-bottom-1.5 -left-1.5 cursor-nesw-resize',
                    w: 'top-1/2 -translate-y-1/2 -left-1.5 cursor-ew-resize',
                  };
                  return (
                    <div
                      key={h}
                      data-resize-handle={h}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onResizeStart?.(e, el, h);
                      }}
                      className={`absolute w-3 h-3 rounded-full bg-white border-2 border-blue-600 z-30 ${pos[h]}`}
                    />
                  );
                })}
                <div
                  title="Rotate (hold Shift for 15° snap)"
                  data-rotate-handle="1"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onRotateStart?.(e, el);
                  }}
                  className="absolute -top-7 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-white border border-blue-600 flex items-center justify-center text-blue-600 cursor-grab z-30 shadow-xs"
                >
                  <RotateCw className="w-3 h-3" />
                </div>
                {paramHandle && (
                  <div
                    title={paramHandle.label}
                    data-shape-diamond={paramHandle.kind}
                    data-testid="shape-param-diamond"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onShapeParamStart?.(e, el, paramHandle.kind);
                    }}
                    style={{
                      left: paramHandle.x,
                      top: paramHandle.y,
                      transform: 'translate(-50%, -50%) rotate(45deg)',
                    }}
                    className="absolute w-3 h-3 bg-[#FACC15] border-2 border-[#A16207] cursor-pointer z-40 shadow-xs hover:scale-110 transition-transform"
                  />
                )}
              </>
            )}
          </div>
        );
      })}

      {/* Optional persistent center guides & user ruler guides */}
      {showGuides && (
        <>
          <div className="absolute top-0 bottom-0 left-1/2 -translate-x-px w-px border-l border-dashed border-[#C2591A]/45 pointer-events-none z-30" />
          <div className="absolute left-0 right-0 top-1/2 -translate-y-px h-px border-t border-dashed border-[#C2591A]/45 pointer-events-none z-30" />
          {rulerGuides?.x.map((gx, i) => (
            <div
              key={`rgx-${i}`}
              style={{ left: gx }}
              className="absolute top-0 bottom-0 w-px border-l border-dashed border-teal-600/80 pointer-events-none z-30"
            />
          ))}
          {rulerGuides?.y.map((gy, i) => (
            <div
              key={`rgy-${i}`}
              style={{ top: gy }}
              className="absolute left-0 right-0 h-px border-t border-dashed border-teal-600/80 pointer-events-none z-30"
            />
          ))}
        </>
      )}

      {/* Legacy prop snap guide lines */}
      {snapGuides?.x !== undefined && (
        <div
          style={{ left: snapGuides.x }}
          className="absolute top-0 bottom-0 w-px bg-red-500/85 pointer-events-none z-40"
        />
      )}
      {snapGuides?.y !== undefined && (
        <div
          style={{ top: snapGuides.y }}
          className="absolute left-0 right-0 h-px bg-red-500/85 pointer-events-none z-40"
        />
      )}

      {/* Imperative 60fps red snap guides & equal-spacing overlay */}
      <div ref={snapOverlayRef} className="pointer-events-none absolute inset-0 z-50" />

      {/* Imperative marquee multi-select box */}
      <div
        ref={marqueeRef}
        className="hidden pointer-events-none absolute border border-[#C2591A] bg-[#C2591A]/12 z-50"
      />

      {/* Optional slide number badge */}
      {showSlideNumber && typeof slideNumber === 'number' && (
        <div className="absolute bottom-3 right-4 text-[14px] font-mono tabular-nums text-[#5F6368]/80 pointer-events-none z-20">
          {slideNumber}
        </div>
      )}
    </div>
  );
}

interface InnerProps {
  docId: string;
  meta: DocMeta;
  role: DocRole;
  setRole: (r: DocRole) => void;
  user: UserProfile;
  session: WorkspaceSession;
  syncStatus: SyncStatus;
  threads: ReturnType<typeof useDocSession>['threads'];
  versions: ReturnType<typeof useDocSession>['versions'];
  onNavigate: (path: string) => void;
  onRename: (t: string) => Promise<void>;
  onToggleStar: () => Promise<void>;
  onSavePermissions: ReturnType<typeof useDocSession>['savePermissions'];
  onSaveShareSettings: ReturnType<typeof useDocSession>['saveShareSettings'];
  onUpdateMeta: ReturnType<typeof useDocSession>['updateMetaLocal'];
  onCreateComment: ReturnType<typeof useDocSession>['createComment'];
  onReplyComment: ReturnType<typeof useDocSession>['replyComment'];
  onToggleCommentStatus: ReturnType<typeof useDocSession>['toggleCommentStatus'];
  onSaveNamedVersion: ReturnType<typeof useDocSession>['saveNamedVersion'];
  onPreviewVersion: ReturnType<typeof useDocSession>['previewVersion'];
  onRestoreVersion: ReturnType<typeof useDocSession>['restoreVersion'];
  onToggleOffline: () => void;
  onRetrySync: () => void;
}

function SlidesEditorInner({
  docId,
  meta,
  role,
  setRole,
  user,
  session,
  syncStatus,
  threads,
  versions,
  onNavigate,
  onRename,
  onToggleStar,
  onSavePermissions,
  onSaveShareSettings,
  onUpdateMeta,
  onCreateComment,
  onReplyComment,
  onToggleCommentStatus,
  onSaveNamedVersion,
  onPreviewVersion,
  onRestoreVersion,
  onToggleOffline,
  onRetrySync,
}: InnerProps) {
  const { t } = useI18n();
  const { showSnackbar } = useSnackbar();
  const canEdit = (role === 'owner' || role === 'editor') && !meta.trashed;
  const ydoc = session.doc;
  const undoManagerRef = useRef<Y.UndoManager | null>(null);

  const [slides, setSlides] = useState<SlidePage[]>([]);
  const [themeId, setThemeId] = useState<string>(SLIDE_THEMES[0].id);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [selectedElIds, setSelectedElIds] = useState<string[]>([]);
  const selectedElId = selectedElIds.length > 0 ? selectedElIds[selectedElIds.length - 1] : null;
  const setSelectedElId = useCallback((id: string | null) => {
    setSelectedElIds(id ? [id] : []);
  }, []);
  const [editingElId, setEditingElId] = useState<string | null>(null);
  const [rightPanel, setRightPanel] = useState<'design' | 'comments' | 'history' | 'none'>('design');
  const [designTab, setDesignTab] = useState<'theme' | 'background' | 'transition' | 'format'>('theme');
  const [companionTool, setCompanionTool] = useState<CompanionTool | null>(null);
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
  const [presentMenuOpen, setPresentMenuOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [dragSlideIdx, setDragSlideIdx] = useState<number | null>(null);
  const [dropSlideIdx, setDropSlideIdx] = useState<number | null>(null);
  const [transitionPreviewKey, setTransitionPreviewKey] = useState(0);
  const [canvasScale, setCanvasScale] = useState(0.8);
  const [rulerGuides, setRulerGuides] = useState<SlideGuides>({ x: [], y: [] });
  const [filmCtxMenu, setFilmCtxMenu] = useState<{ open: boolean; x: number; y: number; slideIdx: number }>({
    open: false,
    x: 0,
    y: 0,
    slideIdx: 0,
  });
  const [elCtxMenu, setElCtxMenu] = useState<{ open: boolean; x: number; y: number }>({ open: false, x: 0, y: 0 });
  const [activeDialog, setActiveDialog] = useState<SlidesDialogKind>(null);
  const [copiedEl, setCopiedEl] = useState<SlideElement | null>(null);
  const [viewSettings, setViewSettings] = useState<SlidesViewSettings>(loadSlidesPrefs);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const presentMenuRef = useRef<HTMLDivElement | null>(null);
  const elNodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const snapOverlayRef = useRef<HTMLDivElement | null>(null);
  const marqueeRef = useRef<HTMLDivElement | null>(null);
  const smartDupRef = useRef<SmartDuplicateState | null>(null);
  const lastAwarenessEmitRef = useRef<number>(0);
  const marqueeSkipClearRef = useRef<boolean>(false);

  useEffect(() => {
    try {
      localStorage.setItem(SLIDES_PREFS_KEY, JSON.stringify(viewSettings));
    } catch {
      // ignore storage errors
    }
  }, [viewSettings]);

  const updateViewSettings = useCallback((patch: Partial<SlidesViewSettings>) => {
    setViewSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleRightPanel = (next: 'design' | 'comments' | 'history') => {
    setRightPanel((prev) => {
      const target = prev === next ? 'none' : next;
      if (target !== 'none') setCompanionTool(null);
      return target;
    });
  };

  const openDesignTab = (tab: 'theme' | 'background' | 'transition' | 'format') => {
    setDesignTab(tab);
    setRightPanel('design');
    setCompanionTool(null);
  };

  const handleCompanionChange = (tool: CompanionTool | null) => {
    setCompanionTool(tool);
    if (tool !== null) setRightPanel('none');
  };

  useEffect(() => {
    if (!presentMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (presentMenuRef.current && !presentMenuRef.current.contains(e.target as Node)) {
        setPresentMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [presentMenuOpen]);

  const syncFromYDoc = useCallback(() => {
    const arr = ydoc.getArray<SlidePage>('slides').toArray();
    const metaMap = ydoc.getMap<unknown>('meta');
    const tid = metaMap.get('themeId');
    const rawGuides = metaMap.get('guides') as Partial<SlideGuides> | undefined;
    setSlides(arr);
    if (typeof tid === 'string') setThemeId(tid);
    if (rawGuides && Array.isArray(rawGuides.x) && Array.isArray(rawGuides.y)) {
      setRulerGuides({
        x: rawGuides.x.filter((n): n is number => typeof n === 'number' && Number.isFinite(n)),
        y: rawGuides.y.filter((n): n is number => typeof n === 'number' && Number.isFinite(n)),
      });
    }
    if (arr.length > 0 && activeSlideIdx >= arr.length) {
      setActiveSlideIdx(arr.length - 1);
    }
  }, [ydoc, activeSlideIdx]);

  useEffect(() => {
    const slidesArr = ydoc.getArray<SlidePage>('slides');
    const metaMap = ydoc.getMap<unknown>('meta');
    undoManagerRef.current = new Y.UndoManager([slidesArr, metaMap]);
    slidesArr.observe(syncFromYDoc);
    metaMap.observe(syncFromYDoc);
    syncFromYDoc();
    return () => {
      slidesArr.unobserve(syncFromYDoc);
      metaMap.unobserve(syncFromYDoc);
      undoManagerRef.current?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ydoc]);

  // Fit 16:9 canvas cleanly into available stage
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const recalc = () => {
      const w = el.clientWidth - 48;
      const h = el.clientHeight - 40;
      const scale = Math.max(0.28, Math.min(1.15, Math.min(w / SLIDE_WIDTH, h / SLIDE_HEIGHT)));
      setCanvasScale(scale);
    };
    recalc();
    const ro = new ResizeObserver(recalc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [rightPanel]);

  const theme = getThemeById(themeId);
  const activeSlide = slides[activeSlideIdx] ?? slides[0];
  const selectedEl = activeSlide?.elements.find((el) => el.id === selectedElId) ?? null;
  const thumbUrls = useSlideThumbnails(slides, theme.background, viewSettings.showSlideNumbers);

  const emitThrottledPointer = useCallback(
    (x: number, y: number, activeElId?: string) => {
      const now = performance.now();
      if (now - lastAwarenessEmitRef.current < 33) return; // 30fps cap
      lastAwarenessEmitRef.current = now;
      session.provider.awareness.setLocalStateField('cursor', {
        slideId: activeSlide?.id,
        x: Math.round(x),
        y: Math.round(y),
        elId: activeElId,
      });
    },
    [session, activeSlide?.id],
  );

  const handleAddRulerGuide = useCallback(
    (axis: 'x' | 'y', pos: number) => {
      if (!canEdit) return;
      const metaMap = ydoc.getMap<unknown>('meta');
      const cur = (metaMap.get('guides') as SlideGuides | undefined) ?? { x: [], y: [] };
      const next: SlideGuides = {
        x: axis === 'x' ? [...(cur.x ?? []), pos] : [...(cur.x ?? [])],
        y: axis === 'y' ? [...(cur.y ?? []), pos] : [...(cur.y ?? [])],
      };
      metaMap.set('guides', next);
      setRulerGuides(next);
    },
    [canEdit, ydoc],
  );

  const handleMoveRulerGuide = useCallback(
    (axis: 'x' | 'y', index: number, pos: number | null) => {
      if (!canEdit) return;
      const metaMap = ydoc.getMap<unknown>('meta');
      const cur = (metaMap.get('guides') as SlideGuides | undefined) ?? { x: [], y: [] };
      const list = [...(cur[axis] ?? [])];
      if (index < 0 || index >= list.length) return;
      if (pos === null) list.splice(index, 1);
      else list[index] = pos;
      const next: SlideGuides = { ...cur, [axis]: list };
      metaMap.set('guides', next);
      setRulerGuides(next);
    },
    [canEdit, ydoc],
  );

  useEffect(() => {
    if (activeSlide) {
      session.updateSelection({ slideId: activeSlide.id, slideIndex: activeSlideIdx });
    }
  }, [session, activeSlide, activeSlideIdx]);

  const handleJumpToUser = useCallback(
    (target: AwarenessUser) => {
      const sel = target.selection;
      if (sel?.slideId) {
        const idx = slides.findIndex((s) => s.id === sel.slideId);
        if (idx >= 0) {
          setActiveSlideIdx(idx);
          return;
        }
      }
      if (typeof sel?.slideIndex === 'number' && sel.slideIndex >= 0 && sel.slideIndex < slides.length) {
        setActiveSlideIdx(sel.slideIndex);
      }
    },
    [slides]
  );

  const handleJumpToAnchor = useCallback(
    (thread: CommentThread) => {
      const anchor = thread.anchor;
      if (anchor?.kind === 'slide') {
        const idx = slides.findIndex((s) => s.id === anchor.slideId);
        if (idx >= 0) {
          setActiveSlideIdx(idx);
          if (anchor.elementId) {
            const exists = slides[idx].elements.some((el) => el.id === anchor.elementId);
            setSelectedElId(exists ? anchor.elementId : null);
          }
          return;
        }
      }
      if (thread.anchorRef) {
        const match = /Slide\s+(\d+)/i.exec(thread.anchorRef);
        if (match) {
          const idx = Number(match[1]) - 1;
          if (idx >= 0 && idx < slides.length) setActiveSlideIdx(idx);
        }
      }
    },
    [slides]
  );

  const activeSlideAnchorObject: CommentAnchor | undefined = useMemo(() => {
    if (!activeSlide) return undefined;
    return {
      kind: 'slide',
      slideId: activeSlide.id,
      elementId: selectedEl?.id,
    };
  }, [activeSlide, selectedEl?.id]);

  const updateSlideAt = (idx: number, updater: (prev: SlidePage) => SlidePage) => {
    if (!canEdit) return;
    const arr = ydoc.getArray<SlidePage>('slides');
    if (idx < 0 || idx >= arr.length) return;
    ydoc.transact(() => {
      const cur = arr.get(idx);
      const next = updater(cur);
      arr.delete(idx, 1);
      arr.insert(idx, [next]);
    });
  };

  const updateElement = (elId: string, patch: Partial<SlideElement>) => {
    updateSlideAt(activeSlideIdx, (slide) => ({
      ...slide,
      elements: slide.elements.map((el) => (el.id === elId ? { ...el, ...patch } : el)),
    }));
  };

  const updateElementStyle = (elId: string, stylePatch: Partial<SlideElement['style']>) => {
    updateSlideAt(activeSlideIdx, (slide) => ({
      ...slide,
      elements: slide.elements.map((el) =>
        el.id === elId ? { ...el, style: { ...el.style, ...stylePatch } } : el
      ),
    }));
  };

  const addSlide = (layout: SlideLayoutKind) => {
    if (!canEdit) return;
    setLayoutMenuOpen(false);
    const arr = ydoc.getArray<SlidePage>('slides');
    const newSlide: SlidePage = {
      id: uid('slide'),
      notes: '',
      elements: createLayoutElements(layout, theme),
    };
    const insertIdx = Math.min(arr.length, activeSlideIdx + 1);
    arr.insert(insertIdx, [newSlide]);
    setActiveSlideIdx(insertIdx);
    setSelectedElId(null);
  };

  const duplicateSlide = (idx: number) => {
    if (!canEdit || !slides[idx]) return;
    const copy: SlidePage = {
      ...slides[idx],
      id: uid('slide'),
      elements: slides[idx].elements.map((e) => ({ ...e, id: uid('el') })),
    };
    const arr = ydoc.getArray<SlidePage>('slides');
    arr.insert(idx + 1, [copy]);
    setActiveSlideIdx(idx + 1);
  };

  const deleteSlide = (idx: number) => {
    if (!canEdit || slides.length <= 1) return;
    const arr = ydoc.getArray<SlidePage>('slides');
    arr.delete(idx, 1);
    setActiveSlideIdx(Math.max(0, idx - 1));
    setSelectedElId(null);
  };

  const reorderSlide = (from: number, to: number) => {
    if (!canEdit || from === to) return;
    const arr = ydoc.getArray<SlidePage>('slides');
    ydoc.transact(() => {
      const moved = arr.get(from);
      arr.delete(from, 1);
      arr.insert(to, [moved]);
    });
    setActiveSlideIdx(to);
  };

  const addElement = (el: SlideElement) => {
    if (!canEdit || !activeSlide) return;
    const maxZ = activeSlide.elements.reduce((m, e) => Math.max(m, e.z), 0);
    updateSlideAt(activeSlideIdx, (s) => ({
      ...s,
      elements: [...s.elements, { ...el, z: maxZ + 1 }],
    }));
    setSelectedElId(el.id);
  };

  const deleteSelectedElement = () => {
    if (!canEdit || selectedElIds.length === 0) return;
    const toRemove = new Set(selectedElIds);
    updateSlideAt(activeSlideIdx, (s) => ({
      ...s,
      elements: s.elements.filter((el) => !toRemove.has(el.id)),
    }));
    smartDupRef.current = null;
    setSelectedElIds([]);
  };

  const shiftZOrder = (dir: 'front' | 'back' | 'forward' | 'backward') => {
    if (!selectedEl || !activeSlide) return;
    const zs = activeSlide.elements.map((e) => e.z);
    let nextZ = selectedEl.z;
    if (dir === 'front') nextZ = Math.max(...zs, 1) + 1;
    else if (dir === 'back') nextZ = Math.min(...zs, 0) - 1;
    else if (dir === 'forward') nextZ = selectedEl.z + 1;
    else if (dir === 'backward') nextZ = selectedEl.z - 1;
    updateElement(selectedEl.id, { z: nextZ });
  };

  const handleAlignElement = (pos: 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom') => {
    if (!canEdit || !selectedEl) return;
    const pad = 32;
    if (pos === 'left') updateElement(selectedEl.id, { x: pad });
    else if (pos === 'center-h') updateElement(selectedEl.id, { x: Math.round((SLIDE_WIDTH - selectedEl.w) / 2) });
    else if (pos === 'right') updateElement(selectedEl.id, { x: Math.round(SLIDE_WIDTH - selectedEl.w - pad) });
    else if (pos === 'top') updateElement(selectedEl.id, { y: pad });
    else if (pos === 'center-v') updateElement(selectedEl.id, { y: Math.round((SLIDE_HEIGHT - selectedEl.h) / 2) });
    else if (pos === 'bottom') updateElement(selectedEl.id, { y: Math.round(SLIDE_HEIGHT - selectedEl.h - pad) });
  };

  const handleRotateElement = (deltaDeg: number) => {
    if (!canEdit || !selectedEl) return;
    if (deltaDeg === 0) {
      updateElement(selectedEl.id, { rotation: 0 });
    } else {
      updateElement(selectedEl.id, { rotation: ((selectedEl.rotation || 0) + deltaDeg) % 360 });
    }
  };

  const handleAddTextBox = (variant: 'body' | 'wordart' = 'body') => {
    if (!canEdit) return;
    if (variant === 'wordart') {
      addElement({
        id: uid('el'),
        type: 'text',
        x: 200,
        y: 190,
        w: 560,
        h: 110,
        rotation: 0,
        z: 10,
        text: 'Word Art',
        style: {
          fontFamily: theme.headingFont,
          fontSize: 64,
          fontWeight: 'bold',
          color: theme.accent,
          textAlign: 'center',
          padding: 8,
        },
      });
    } else {
      addElement({
        id: uid('el'),
        type: 'text',
        x: 120,
        y: 120,
        w: 360,
        h: 84,
        rotation: 0,
        z: 10,
        text: 'Double-click to edit text',
        style: { fontFamily: theme.bodyFont, fontSize: 22, color: theme.primary, padding: 8 },
      });
    }
  };

  const handleAddShape = (variant: ShapeVariant) => {
    if (!canEdit) return;
    const isCircle = variant === 'ellipse';
    addElement({
      id: uid('el'),
      type: 'shape',
      shape: variant,
      x: isCircle ? 320 : 240,
      y: 160,
      w: isCircle ? 140 : variant === 'arrow' ? 220 : variant === 'callout' ? 220 : 200,
      h: isCircle ? 140 : variant === 'arrow' ? 84 : variant === 'callout' ? 110 : 120,
      rotation: 0,
      z: 10,
      style: isCircle
        ? { fill: theme.surface, stroke: theme.accent, strokeWidth: 2 }
        : variant === 'arrow'
          ? { fill: theme.accent, arrowHeadRatio: 0.35 }
          : variant === 'callout'
            ? { fill: '#FEEFC3', stroke: theme.accent, strokeWidth: 2, radius: 12, calloutTailX: 0.25, calloutTailY: 1.28 }
            : { fill: theme.accent, radius: variant === 'rounded' ? 10 : 0 },
    });
  };

  const handleAddLine = () => {
    if (!canEdit) return;
    addElement({
      id: uid('el'),
      type: 'line',
      x: 160,
      y: 260,
      w: 320,
      h: 4,
      rotation: 0,
      z: 10,
      style: { stroke: theme.accent, strokeWidth: 3 },
    });
  };

  const handleInsertTable = (rows: number, cols: number) => {
    if (!canEdit) return;
    const tableData = Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => (r === 0 ? `Header ${c + 1}` : ''))
    );
    addElement({
      id: uid('el'),
      type: 'table',
      x: 140,
      y: 140,
      w: Math.min(720, cols * 140),
      h: Math.min(340, rows * 44),
      rotation: 0,
      z: 10,
      tableData,
      style: { stroke: '#CBD5E1', strokeWidth: 1, fontSize: 14, color: theme.text },
    });
  };

  const handleTableCellChange = (elId: string, row: number, col: number, value: string) => {
    if (!canEdit) return;
    updateSlideAt(activeSlideIdx, (s) => ({
      ...s,
      elements: s.elements.map((el) => {
        if (el.id !== elId || !el.tableData) return el;
        const nextData = el.tableData.map((r, ri) =>
          ri === row ? r.map((cell, ci) => (ci === col ? value : cell)) : r
        );
        return { ...el, tableData: nextData };
      }),
    }));
  };

  const handleTransformElementText = (mode: 'lower' | 'upper' | 'title') => {
    if (!canEdit || !selectedEl || selectedEl.type !== 'text') return;
    const raw = selectedEl.text ?? '';
    const next =
      mode === 'lower'
        ? raw.toLowerCase()
        : mode === 'upper'
          ? raw.toUpperCase()
          : raw.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
    updateElement(selectedEl.id, { text: next });
  };

  const handleClearFormatting = () => {
    if (!canEdit || !selectedEl) return;
    if (selectedEl.type === 'text') {
      updateElement(selectedEl.id, {
        rotation: 0,
        style: { fontFamily: theme.bodyFont, fontSize: 20, color: theme.text, textAlign: 'left', padding: 4 },
      });
    } else {
      updateElement(selectedEl.id, {
        rotation: 0,
        style: { ...selectedEl.style, opacity: 1, strokeWidth: 0, stroke: undefined },
      });
    }
  };

  const handleCopyElement = () => {
    if (!selectedEl) return;
    setCopiedEl({ ...selectedEl, style: { ...selectedEl.style } });
    showSnackbar({ message: 'Element copied.', tone: 'info' });
  };

  const handleCutElement = () => {
    if (!canEdit || !selectedEl) return;
    setCopiedEl({ ...selectedEl, style: { ...selectedEl.style } });
    deleteSelectedElement();
  };

  const handlePasteElement = () => {
    if (!canEdit || !copiedEl) return;
    addElement({
      ...copiedEl,
      id: uid('el'),
      x: Math.min(SLIDE_WIDTH - 40, copiedEl.x + 24),
      y: Math.min(SLIDE_HEIGHT - 40, copiedEl.y + 24),
      style: { ...copiedEl.style },
    });
  };

  const handleCreateNewDeck = useCallback(async () => {
    try {
      const res = await apiFetch('/api/docs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'slide', title: 'Untitled presentation', ownerName: user.name, ownerEmail: user.email }),
      });
      if (res.ok) {
        const data = (await res.json()) as { doc: DocMeta };
        onNavigate(`/slides/${data.doc.id}`);
      }
    } catch {
      showSnackbar({ message: 'Could not create presentation.', tone: 'error' });
    }
  }, [user.name, user.email, onNavigate, showSnackbar]);

  const handleConfirmDeckDelete = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/docs/${encodeURIComponent(meta.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      });
      if (res.ok) {
        showSnackbar({ message: `Moved “${meta.title}” to Trash.`, tone: 'info' });
        onNavigate('/slides');
      }
    } catch {
      showSnackbar({ message: 'Could not move presentation to Trash.', tone: 'error' });
    }
  }, [meta.id, meta.title, onNavigate, showSnackbar]);

  const handleFindReplace = (find: string, replace: string, replaceAll: boolean): number => {
    if (!find) return 0;
    const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'gi');
    let count = 0;
    let firstMatchSlideIdx: number | null = null;

    if (!replaceAll) {
      slides.forEach((s, idx) => {
        const notesMatches = s.notes.match(regex)?.length ?? 0;
        if (notesMatches > 0 && firstMatchSlideIdx === null) firstMatchSlideIdx = idx;
        count += notesMatches;
        for (const el of s.elements) {
          if (el.type === 'text' && el.text) {
            const m = el.text.match(regex)?.length ?? 0;
            if (m > 0 && firstMatchSlideIdx === null) firstMatchSlideIdx = idx;
            count += m;
          }
        }
      });
      if (firstMatchSlideIdx !== null) setActiveSlideIdx(firstMatchSlideIdx);
      return count;
    }

    if (!canEdit) return 0;
    const arr = ydoc.getArray<SlidePage>('slides');
    ydoc.transact(() => {
      for (let i = 0; i < arr.length; i++) {
        const cur = arr.get(i);
        let changed = false;
        let nextNotes = cur.notes;
        if (regex.test(cur.notes)) {
          regex.lastIndex = 0;
          count += cur.notes.match(regex)?.length ?? 0;
          nextNotes = cur.notes.replace(regex, replace);
          changed = true;
        }
        const nextEls = cur.elements.map((el) => {
          if (el.type === 'text' && el.text && regex.test(el.text)) {
            regex.lastIndex = 0;
            count += el.text.match(regex)?.length ?? 0;
            changed = true;
            return { ...el, text: el.text.replace(regex, replace) };
          }
          return el;
        });
        if (changed) {
          arr.delete(i, 1);
          arr.insert(i, [{ ...cur, notes: nextNotes, elements: nextEls }]);
        }
      }
    });
    return count;
  };

  const spellIssues = useMemo(() => {
    const out: { slideIdx: number; word: string; suggestion: string }[] = [];
    slides.forEach((s, slideIdx) => {
      const texts = [s.notes, ...s.elements.filter((el) => el.type === 'text').map((el) => el.text ?? '')];
      for (const txt of texts) {
        for (const token of txt.split(/\s+/)) {
          const clean = token.replace(/[^a-zA-Z]/g, '').toLowerCase();
          if (COMMON_SLIDE_TYPOS[clean]) {
            out.push({ slideIdx, word: clean, suggestion: COMMON_SLIDE_TYPOS[clean] });
          }
        }
      }
    });
    return out.slice(0, 20);
  }, [slides]);

  const handleApplySpellFix = (slideIdx: number, fromWord: string, toWord: string) => {
    if (!canEdit) return;
    const re = new RegExp(`\\b${fromWord}\\b`, 'gi');
    updateSlideAt(slideIdx, (s) => ({
      ...s,
      notes: s.notes.replace(re, toWord),
      elements: s.elements.map((el) =>
        el.type === 'text' && el.text ? { ...el, text: el.text.replace(re, toWord) } : el
      ),
    }));
  };

  const toggleSkipSlide = (idx: number) => {
    if (!canEdit || !slides[idx]) return;
    updateSlideAt(idx, (s) => ({ ...s, skipped: !s.skipped }));
  };

  const applyLayoutToSlide = (idx: number, layout: SlideLayoutKind) => {
    if (!canEdit || !slides[idx]) return;
    updateSlideAt(idx, (s) => ({
      ...s,
      elements: createLayoutElements(layout, theme),
    }));
    setSelectedElId(null);
  };

  const applyTheme = (nextThemeId: string) => {
    if (!canEdit) return;
    ydoc.getMap<unknown>('meta').set('themeId', nextThemeId);
    setThemeId(nextThemeId);
  };

  const setSlideTransition = (kind: SlideTransitionKind, durationMs: number) => {
    if (!canEdit || !activeSlide) return;
    updateSlideAt(activeSlideIdx, (s) => ({ ...s, transition: { kind, durationMs } }));
  };

  const applyTransitionToAll = (kind: SlideTransitionKind, durationMs: number) => {
    if (!canEdit) return;
    const arr = ydoc.getArray<SlidePage>('slides');
    ydoc.transact(() => {
      for (let i = 0; i < arr.length; i++) {
        const cur = arr.get(i);
        arr.delete(i, 1);
        arr.insert(i, [{ ...cur, transition: { kind, durationMs } }]);
      }
    });
  };

  const duplicateSelectedElement = () => {
    if (!canEdit || !selectedEl || !activeSlide) return;
    const offset = computeNextDuplicateOffset(smartDupRef.current, selectedEl.id);
    if (selectedElIds.length > 1) {
      const clones = activeSlide.elements
        .filter((el) => selectedElIds.includes(el.id))
        .map((el, i) => ({
          ...el,
          id: uid('el'),
          x: el.x + offset.x,
          y: el.y + offset.y,
          z: activeSlide.elements.reduce((m, e) => Math.max(m, e.z), 0) + 1 + i,
          style: { ...el.style },
        }));
      updateSlideAt(activeSlideIdx, (s) => ({ ...s, elements: [...s.elements, ...clones] }));
      setSelectedElIds(clones.map((c) => c.id));
      return;
    }
    const cloneId = uid('el');
    const clone: SlideElement = {
      ...selectedEl,
      id: cloneId,
      x: selectedEl.x + offset.x,
      y: selectedEl.y + offset.y,
      style: { ...selectedEl.style },
    };
    smartDupRef.current = recordDuplicateCreated(
      smartDupRef.current,
      selectedEl.id,
      { x: selectedEl.x, y: selectedEl.y },
      cloneId,
      offset,
    );
    addElement(clone);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      showSnackbar({ message: 'Please choose an image smaller than 1.5 MB.', tone: 'error' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        addElement({
          id: uid('el'),
          type: 'image',
          x: 200,
          y: 120,
          w: 360,
          h: 240,
          rotation: 0,
          z: 5,
          src: reader.result,
          style: { radius: 8 },
        });
      }
    };
    reader.readAsDataURL(file);
  };

  // Zero-lag imperative 60fps Drag / OBB Resize / Vector Rotate / Shape-Param / Marquee handlers
  const handleSelectElement = useCallback(
    (id: string, additive = false) => {
      setEditingElId((cur) => (cur && cur !== id ? null : cur));
      if (additive) {
        setSelectedElIds((prev) =>
          prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
        );
        smartDupRef.current = null;
      } else {
        setSelectedElIds((prev) => (prev.length > 1 && prev.includes(id) ? prev : [id]));
        smartDupRef.current = reconcileSmartDuplicateSelection(smartDupRef.current, id);
      }
    },
    [],
  );

  const handleDragEl = (e: React.PointerEvent, el: SlideElement) => {
    if (!canEdit || !activeSlide) return;
    const scale = viewSettings.zoom === 'fit' ? canvasScale : viewSettings.zoom / 100;
    const startX = e.clientX;
    const startY = e.clientY;

    const movingIds = selectedElIds.includes(el.id) ? selectedElIds : [el.id];
    const movingSet = new Set(movingIds);
    const movingEls = activeSlide.elements.filter((item) => movingSet.has(item.id));
    const siblings = activeSlide.elements.filter((item) => !movingSet.has(item.id));
    const origins = new Map<string, { x: number; y: number }>();
    for (const item of movingEls) origins.set(item.id, { x: item.x, y: item.y });

    let lastDx = 0;
    let lastDy = 0;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const rawDx = (ev.clientX - startX) / scale;
      const rawDy = (ev.clientY - startY) / scale;
      const constrained = constrainDragAxis(rawDx, rawDy, ev.shiftKey);
      let dx = constrained.x;
      let dy = constrained.y;

      const primaryBox = getElementAABB({
        ...el,
        x: el.x + dx,
        y: el.y + dy,
      });

      const snap = computeSnap({
        movingBox: primaryBox,
        siblings,
        slideWidth: SLIDE_WIDTH,
        slideHeight: SLIDE_HEIGHT,
        scale,
        rulerGuides: viewSettings.showGuides ? rulerGuides : undefined,
        enabled: viewSettings.snapToGrid,
      });

      dx += snap.dx;
      dy += snap.dy;
      lastDx = dx;
      lastDy = dy;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) moved = true;

      for (const item of movingEls) {
        const node = elNodeRefs.current.get(item.id);
        const orig = origins.get(item.id);
        if (node && orig) {
          node.style.left = `${orig.x + dx}px`;
          node.style.top = `${orig.y + dy}px`;
        }
      }

      renderSnapOverlay(snapOverlayRef.current, snap.guides);
      emitThrottledPointer(el.x + dx + el.w / 2, el.y + dy + el.h / 2, el.id);
    };

    const onUp = () => {
      renderSnapOverlay(snapOverlayRef.current, []);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);

      if (!moved) return;

      const roundedDx = Math.round(lastDx);
      const roundedDy = Math.round(lastDy);
      updateSlideAt(activeSlideIdx, (s) => ({
        ...s,
        elements: s.elements.map((item) => {
          const orig = origins.get(item.id);
          if (!orig) return item;
          return { ...item, x: orig.x + roundedDx, y: orig.y + roundedDy };
        }),
      }));

      if (movingEls.length === 1) {
        smartDupRef.current = recordPostDuplicateMove(smartDupRef.current, el.id, {
          x: el.x + roundedDx,
          y: el.y + roundedDy,
        });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleResizeEl = (e: React.PointerEvent, el: SlideElement, handle: ResizeHandle) => {
    if (!canEdit || !activeSlide) return;
    const scale = viewSettings.zoom === 'fit' ? canvasScale : viewSettings.zoom / 100;
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = { x: el.x, y: el.y, w: el.w, h: el.h };
    const node = elNodeRefs.current.get(el.id) ?? null;
    const siblings = activeSlide.elements.filter((item) => item.id !== el.id);
    let latestRect = orig;

    const onMove = (ev: PointerEvent) => {
      const worldDx = (ev.clientX - startX) / scale;
      const worldDy = (ev.clientY - startY) / scale;
      let next = computeOBBResize({
        orig,
        rotationDeg: el.rotation || 0,
        handle,
        worldDx,
        worldDy,
        lockAspect: ev.shiftKey,
        minW: 24,
        minH: el.type === 'line' ? 4 : 16,
      });

      // Apply 5px screen-space edge snapping on unrotated elements
      if (!el.rotation && viewSettings.snapToGrid && !ev.shiftKey) {
        const snap = computeSnap({
          movingBox: next,
          siblings,
          slideWidth: SLIDE_WIDTH,
          slideHeight: SLIDE_HEIGHT,
          scale,
          rulerGuides: viewSettings.showGuides ? rulerGuides : undefined,
          enabled: true,
        });
        renderSnapOverlay(snapOverlayRef.current, snap.guides);
        if (snap.dx !== 0) {
          if (handle.includes('e')) next = { ...next, w: Math.max(24, next.w + snap.dx) };
          else if (handle.includes('w')) next = { ...next, x: next.x + snap.dx, w: Math.max(24, next.w - snap.dx) };
        }
        if (snap.dy !== 0) {
          if (handle.includes('s')) next = { ...next, h: Math.max(16, next.h + snap.dy) };
          else if (handle.includes('n')) next = { ...next, y: next.y + snap.dy, h: Math.max(16, next.h - snap.dy) };
        }
      } else {
        renderSnapOverlay(snapOverlayRef.current, []);
      }

      latestRect = next;
      if (node) {
        node.style.left = `${next.x}px`;
        node.style.top = `${next.y}px`;
        node.style.width = `${next.w}px`;
        node.style.height = `${next.h}px`;
        applyShapeSvgGeometry(node, el, next.w, next.h);
      }
      emitThrottledPointer(next.x + next.w, next.y + next.h, el.id);
    };

    const onUp = () => {
      renderSnapOverlay(snapOverlayRef.current, []);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (
        Math.abs(latestRect.x - orig.x) > 0.1 ||
        Math.abs(latestRect.y - orig.y) > 0.1 ||
        Math.abs(latestRect.w - orig.w) > 0.1 ||
        Math.abs(latestRect.h - orig.h) > 0.1
      ) {
        updateElement(el.id, {
          x: Math.round(latestRect.x * 10) / 10,
          y: Math.round(latestRect.y * 10) / 10,
          w: Math.round(latestRect.w * 10) / 10,
          h: Math.round(latestRect.h * 10) / 10,
        });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleRotateEl = (e: React.PointerEvent, el: SlideElement) => {
    if (!canEdit) return;
    const node = elNodeRefs.current.get(el.id) ?? null;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const centerClientX = rect.left + rect.width / 2;
    const centerClientY = rect.top + rect.height / 2;
    const startPointerAngleRad = Math.atan2(e.clientY - centerClientY, e.clientX - centerClientX);
    const origRot = el.rotation || 0;
    let latestRot = origRot;

    const onMove = (ev: PointerEvent) => {
      latestRot = computeVectorRotation({
        origRotationDeg: origRot,
        startPointerAngleRad,
        centerClientX,
        centerClientY,
        pointerClientX: ev.clientX,
        pointerClientY: ev.clientY,
        snap15: ev.shiftKey,
      });
      node.style.transform = `rotate(${latestRot}deg)`;
      emitThrottledPointer(el.x + el.w / 2, el.y + el.h / 2, el.id);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (Math.abs(latestRot - origRot) > 0.05) {
        updateElement(el.id, { rotation: latestRot });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleShapeParamStart = (e: React.PointerEvent, el: SlideElement, kind: ShapeParamKind) => {
    if (!canEdit) return;
    const node = elNodeRefs.current.get(el.id) ?? null;
    const handle = getShapeParamHandle(el);
    if (!node || !handle) return;
    const scale = viewSettings.zoom === 'fit' ? canvasScale : viewSettings.zoom / 100;
    const startX = e.clientX;
    const startY = e.clientY;
    const rad = (el.rotation || 0) * DEG_TO_RAD;
    let latestPatch: Partial<SlideElement['style']> | null = null;

    const onMove = (ev: PointerEvent) => {
      const worldDx = (ev.clientX - startX) / scale;
      const worldDy = (ev.clientY - startY) / scale;
      const localDelta = worldToLocal(worldDx, worldDy, rad);
      const localX = handle.x + localDelta.x;
      const localY = handle.y + localDelta.y;
      latestPatch = computeShapeParamFromLocalPoint(el, kind, localX, localY);
      applyShapeSvgGeometry(node, el, el.w, el.h, latestPatch);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (latestPatch) {
        updateElementStyle(el.id, latestPatch);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleCanvasMarqueeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canEdit || !activeSlide || e.button !== 0) return;
    const scale = viewSettings.zoom === 'fit' ? canvasScale : viewSettings.zoom / 100;
    const rect = e.currentTarget.getBoundingClientRect();
    const startPt = {
      x: (e.clientX - rect.left) / scale,
      y: (e.clientY - rect.top) / scale,
    };
    const marqueeEl = marqueeRef.current;
    let didDrag = false;

    const onMove = (ev: PointerEvent) => {
      const curPt = {
        x: Math.max(0, Math.min(SLIDE_WIDTH, (ev.clientX - rect.left) / scale)),
        y: Math.max(0, Math.min(SLIDE_HEIGHT, (ev.clientY - rect.top) / scale)),
      };
      const box = normalizeRect(startPt, curPt);
      if (box.w > 4 || box.h > 4) {
        didDrag = true;
        if (marqueeEl) {
          marqueeEl.classList.remove('hidden');
          marqueeEl.style.left = `${box.x}px`;
          marqueeEl.style.top = `${box.y}px`;
          marqueeEl.style.width = `${box.w}px`;
          marqueeEl.style.height = `${box.h}px`;
        }
      }
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (marqueeEl) marqueeEl.classList.add('hidden');
      if (!didDrag) return;
      marqueeSkipClearRef.current = true;
      const endPt = {
        x: Math.max(0, Math.min(SLIDE_WIDTH, (ev.clientX - rect.left) / scale)),
        y: Math.max(0, Math.min(SLIDE_HEIGHT, (ev.clientY - rect.top) / scale)),
      };
      const box = normalizeRect(startPt, endPt);
      const hits = computeMarqueeSelection(activeSlide.elements, box);
      setSelectedElIds(hits);
      setEditingElId(null);
      smartDupRef.current = null;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Global editor & arrow-key shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const inInput = document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA';

      if (mod && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        setActiveDialog('findReplace');
        return;
      }
      if (mod && e.key === 'F5') {
        e.preventDefault();
        onNavigate(`/present/${docId}`);
        return;
      }
      if (mod && e.altKey && e.key === '1') {
        e.preventDefault();
        updateViewSettings({ gridView: !viewSettings.gridView });
        return;
      }
      if (mod && e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleRightPanel('comments');
        return;
      }
      if (mod && e.key === '\\' && canEdit && selectedEl) {
        e.preventDefault();
        handleClearFormatting();
        return;
      }
      if (mod && !inInput && e.key.toLowerCase() === 'm' && canEdit) {
        e.preventDefault();
        addSlide('title-body');
        return;
      }
      if (mod && !inInput && e.key.toLowerCase() === 'd' && canEdit) {
        e.preventDefault();
        if (selectedEl) duplicateSelectedElement();
        else duplicateSlide(activeSlideIdx);
        return;
      }
      if (mod && !inInput && !editingElId && selectedEl?.type === 'text' && canEdit) {
        if (e.key.toLowerCase() === 'b') {
          e.preventDefault();
          updateElementStyle(selectedEl.id, { fontWeight: selectedEl.style.fontWeight === 'bold' ? 'normal' : 'bold' });
          return;
        }
        if (e.key.toLowerCase() === 'i') {
          e.preventDefault();
          updateElementStyle(selectedEl.id, { fontStyle: selectedEl.style.fontStyle === 'italic' ? 'normal' : 'italic' });
          return;
        }
      }

      if (editingElId || selectedElIds.length === 0 || !canEdit || inInput) return;
      const step = e.shiftKey ? 10 : 2;
      const nudge = (dx: number, dy: number) => {
        const moveSet = new Set(selectedElIds);
        updateSlideAt(activeSlideIdx, (s) => ({
          ...s,
          elements: s.elements.map((item) =>
            moveSet.has(item.id) ? { ...item, x: item.x + dx, y: item.y + dy } : item,
          ),
        }));
      };
      if (e.key === 'ArrowRight') { e.preventDefault(); nudge(step, 0); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); nudge(-step, 0); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); nudge(0, step); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); nudge(0, -step); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelectedElement(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingElId, selectedEl, selectedElIds, canEdit, activeSlideIdx, docId, viewSettings.gridView]);

  const effectiveScale = viewSettings.zoom === 'fit' ? canvasScale : viewSettings.zoom / 100;

  const coreActions = useMemo<EditorCoreActions>(
    () => ({
      onNewFile: () => void handleCreateNewDeck(),
      onUndo: () => undoManagerRef.current?.undo(),
      onRedo: () => undoManagerRef.current?.redo(),
      onCut: handleCutElement,
      onCopy: handleCopyElement,
      onPaste: handlePasteElement,
      onFindReplace: () => setActiveDialog('findReplace'),
      hasSelection: Boolean(selectedEl),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [handleCreateNewDeck, selectedEl, copiedEl, activeSlideIdx, canEdit]
  );

  const actions = useMemo(
    () =>
      buildSlidesActions({
        docId,
        meta,
        slides,
        activeSlide,
        activeSlideIdx,
        selectedEl,
        theme,
        themeId,
        settings: viewSettings,
        t,
        onNavigate,
        onUpdateSettings: updateViewSettings,
        onOpenDialog: setActiveDialog,
        onOpenComments: () => toggleRightPanel('comments'),
        onOpenDesignTab: openDesignTab,
        onOpenImageUpload: () => imageInputRef.current?.click(),
        onDuplicate: () => (selectedEl ? duplicateSelectedElement() : duplicateSlide(activeSlideIdx)),
        onDeleteSelected: deleteSelectedElement,
        onAddSlide: addSlide,
        onDuplicateSlide: duplicateSlide,
        onDeleteSlide: deleteSlide,
        onToggleSkipSlide: toggleSkipSlide,
        onReorderSlide: reorderSlide,
        onApplyLayout: applyLayoutToSlide,
        onApplyTheme: applyTheme,
        onSetTransition: setSlideTransition,
        onAddTextBox: handleAddTextBox,
        onAddShape: handleAddShape,
        onAddLine: handleAddLine,
        onUpdateElementStyle: (patch) => selectedEl && updateElementStyle(selectedEl.id, patch),
        onTransformElementText: handleTransformElementText,
        onClearFormatting: handleClearFormatting,
        onShiftZ: shiftZOrder,
        onAlignElement: handleAlignElement,
        onRotateElement: handleRotateElement,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      docId,
      meta,
      slides,
      activeSlide,
      activeSlideIdx,
      selectedEl,
      theme,
      themeId,
      viewSettings,
      canEdit,
      t,
      copiedEl,
    ]
  );

  const filmContextItems = useMemo<ContextMenuItem[]>(() => {
    const idx = filmCtxMenu.slideIdx;
    const target = slides[idx];
    return [
      { label: t('slidesNewSlide'), icon: <Plus className="w-4 h-4" />, disabled: !canEdit, onClick: () => addSlide('title-body') },
      { label: t('slidesDuplicateSlide'), icon: <Copy className="w-4 h-4" />, disabled: !canEdit, onClick: () => duplicateSlide(idx) },
      {
        label: target?.skipped ? t('slidesUnskipSlide') : t('slidesSkipSlide'),
        icon: target?.skipped ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />,
        disabled: !canEdit,
        onClick: () => toggleSkipSlide(idx),
      },
      {
        label: `${t('slidesChangeLayout')} · Title`,
        icon: <LayoutGrid className="w-4 h-4" />,
        disabled: !canEdit,
        dividerBefore: true,
        onClick: () => applyLayoutToSlide(idx, 'title'),
      },
      {
        label: `${t('slidesChangeLayout')} · Content`,
        icon: <LayoutGrid className="w-4 h-4" />,
        disabled: !canEdit,
        onClick: () => applyLayoutToSlide(idx, 'title-body'),
      },
      {
        label: `${t('slidesChangeLayout')} · Two column`,
        icon: <LayoutGrid className="w-4 h-4" />,
        disabled: !canEdit,
        onClick: () => applyLayoutToSlide(idx, 'two-col'),
      },
      {
        label: t('slidesTabTransition'),
        icon: <Sparkles className="w-4 h-4" />,
        dividerBefore: true,
        onClick: () => {
          setActiveSlideIdx(idx);
          openDesignTab('transition');
        },
      },
      {
        label: t('slidesDeleteSlide'),
        icon: <Trash2 className="w-4 h-4" />,
        danger: true,
        dividerBefore: true,
        disabled: !canEdit || slides.length <= 1,
        onClick: () => deleteSlide(idx),
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filmCtxMenu.slideIdx, slides, canEdit, t]);

  const elementContextItems = useMemo<ContextMenuItem[]>(
    () => [
      { label: t('duplicate'), icon: <Copy className="w-4 h-4" />, disabled: !canEdit || !selectedEl, onClick: duplicateSelectedElement },
      { label: t('slidesBringFront'), icon: <ArrowUp className="w-4 h-4" />, disabled: !canEdit || !selectedEl, dividerBefore: true, onClick: () => shiftZOrder('front') },
      { label: t('slidesSendBack'), icon: <ArrowDown className="w-4 h-4" />, disabled: !canEdit || !selectedEl, onClick: () => shiftZOrder('back') },
      { label: t('addComment'), icon: <MessageSquarePlus className="w-4 h-4" />, dividerBefore: true, onClick: () => toggleRightPanel('comments') },
      { label: t('delete'), icon: <Trash2 className="w-4 h-4" />, danger: true, dividerBefore: true, disabled: !canEdit || !selectedEl, onClick: deleteSelectedElement },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, canEdit, selectedEl]
  );

  const toolbar = (
    <div className="flex items-center gap-0.5">
      <button type="button" onClick={() => undoManagerRef.current?.undo()} disabled={!canEdit} aria-label={t('undo')} title={t('undo')} className="p-1.5 rounded-full text-[#444746] hover:bg-[#EAE1D4] disabled:opacity-35"><Undo2 className="w-4 h-4" /></button>
      <button type="button" onClick={() => undoManagerRef.current?.redo()} disabled={!canEdit} aria-label={t('redo')} title={t('redo')} className="p-1.5 rounded-full text-[#444746] hover:bg-[#EAE1D4] disabled:opacity-35"><Redo2 className="w-4 h-4" /></button>
      <div className="w-px h-5 bg-[#DDD4C7] mx-1 shrink-0" />

      <div className="relative">
        <button
          type="button"
          onClick={() => setLayoutMenuOpen((v) => !v)}
          disabled={!canEdit}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#444746] hover:bg-[#EAE1D4] rounded-full whitespace-nowrap disabled:opacity-35"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t('slidesNewSlide')}</span>
        </button>
        {layoutMenuOpen && (
          <div className="absolute left-0 top-full mt-1 w-48 bg-white border border-[#E1E3E1] rounded-xl shadow-[0_8px_24px_rgba(31,31,31,0.14)] py-1.5 z-50">
            {([
              ['title', 'Title slide'],
              ['title-body', 'Title & body'],
              ['two-col', 'Two column'],
              ['section', 'Section divider'],
              ['blank', 'Blank'],
            ] as [SlideLayoutKind, string][]).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => addSlide(k)}
                className="w-full text-left px-3.5 py-1.5 text-xs text-[#1F1F1F] hover:bg-[#F6F2EC]"
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="w-px h-5 bg-[#DDD4C7] mx-1 shrink-0" />
      <button
        type="button"
        disabled={!canEdit}
        onClick={() =>
          addElement({
            id: uid('el'),
            type: 'text',
            x: 120,
            y: 120,
            w: 360,
            h: 84,
            rotation: 0,
            z: 10,
            text: 'Double-click to edit text',
            style: { fontFamily: theme.bodyFont, fontSize: 22, color: theme.primary, padding: 8 },
          })
        }
        aria-label="Add text box"
        title="Add text box"
        className="p-1.5 rounded-full text-[#444746] hover:bg-[#EAE1D4] disabled:opacity-35"
      >
        <Type className="w-4 h-4" />
      </button>
      <button
        type="button"
        disabled={!canEdit}
        onClick={() =>
          addElement({
            id: uid('el'),
            type: 'shape',
            shape: 'rounded',
            x: 240,
            y: 160,
            w: 200,
            h: 120,
            rotation: 0,
            z: 10,
            style: { fill: theme.accent, radius: 10 },
          })
        }
        aria-label="Add rectangle"
        title="Rectangle"
        className="p-1.5 rounded-full text-[#444746] hover:bg-[#EAE1D4] disabled:opacity-35"
      >
        <Square className="w-4 h-4" />
      </button>
      <button
        type="button"
        disabled={!canEdit}
        onClick={() =>
          addElement({
            id: uid('el'),
            type: 'shape',
            shape: 'ellipse',
            x: 320,
            y: 160,
            w: 140,
            h: 140,
            rotation: 0,
            z: 10,
            style: { fill: theme.surface, stroke: theme.accent, strokeWidth: 2 },
          })
        }
        aria-label="Add circle"
        title="Circle"
        className="p-1.5 rounded-full text-[#444746] hover:bg-[#EAE1D4] disabled:opacity-35"
      >
        <Circle className="w-4 h-4" />
      </button>
      <button
        type="button"
        disabled={!canEdit}
        onClick={() => handleAddShape('callout')}
        aria-label="Add callout"
        title="Callout"
        className="p-1.5 rounded-full text-[#444746] hover:bg-[#EAE1D4] disabled:opacity-35"
      >
        <MessageSquare className="w-4 h-4" />
      </button>
      <button
        type="button"
        disabled={!canEdit}
        onClick={() =>
          addElement({
            id: uid('el'),
            type: 'line',
            x: 160,
            y: 260,
            w: 320,
            h: 4,
            rotation: 0,
            z: 10,
            style: { stroke: theme.accent, strokeWidth: 3 },
          })
        }
        aria-label="Add line"
        title="Line"
        className="p-1.5 rounded-full text-[#444746] hover:bg-[#EAE1D4] disabled:opacity-35"
      >
        <Minus className="w-4 h-4" />
      </button>
      <button
        type="button"
        disabled={!canEdit}
        onClick={() => imageInputRef.current?.click()}
        aria-label={t('insertImage')}
        title={t('insertImage')}
        className="p-1.5 rounded-full text-[#444746] hover:bg-[#EAE1D4] disabled:opacity-35"
      >
        <ImageIcon className="w-4 h-4" />
      </button>

      <div className="w-px h-5 bg-[#DDD4C7] mx-1 shrink-0" />
      <button
        type="button"
        onClick={() => openDesignTab('theme')}
        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-full whitespace-nowrap ${
          rightPanel === 'design' && designTab === 'theme' ? 'bg-[#FEEFC3] text-[#8F3E0D]' : 'text-[#444746] hover:bg-[#EAE1D4]'
        }`}
      >
        <Palette className="w-3.5 h-3.5" />
        <span>{t('slidesTabTheme')}</span>
      </button>
      <button
        type="button"
        onClick={() => openDesignTab('transition')}
        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-full whitespace-nowrap ${
          rightPanel === 'design' && designTab === 'transition' ? 'bg-[#FEEFC3] text-[#8F3E0D]' : 'text-[#444746] hover:bg-[#EAE1D4]'
        }`}
      >
        <Sparkles className="w-3.5 h-3.5" />
        <span>{t('slidesTabTransition')}</span>
      </button>
      <button
        type="button"
        onClick={() => openDesignTab('format')}
        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-full whitespace-nowrap ${
          rightPanel === 'design' && designTab === 'format' ? 'bg-[#FEEFC3] text-[#8F3E0D]' : 'text-[#444746] hover:bg-[#EAE1D4]'
        }`}
      >
        <Layers className="w-3.5 h-3.5" />
        <span>{t('slidesTabFormat')}</span>
      </button>

      {selectedEl && canEdit && (
        <>
          <div className="w-px h-5 bg-[#DDD4C7] mx-1 shrink-0" />
          <button type="button" onClick={() => shiftZOrder('front')} aria-label={t('slidesBringFront')} title={t('slidesBringFront')} className="p-1.5 rounded-full text-[#444746] hover:bg-[#EAE1D4]"><ArrowUp className="w-4 h-4" /></button>
          <button type="button" onClick={() => shiftZOrder('back')} aria-label={t('slidesSendBack')} title={t('slidesSendBack')} className="p-1.5 rounded-full text-[#444746] hover:bg-[#EAE1D4]"><ArrowDown className="w-4 h-4" /></button>
          <button type="button" onClick={deleteSelectedElement} aria-label={t('delete')} title={t('delete')} className="p-1.5 rounded-full text-[#B3261E] hover:bg-[#FCE8E6]"><Trash2 className="w-4 h-4" /></button>
        </>
      )}
    </div>
  );

  const openCommentsCount = threads.filter((th) => th.status === 'open').length;
  const activeTransition = activeSlide?.transition ?? { kind: 'none' as SlideTransitionKind, durationMs: 450 };
  const transitionClass =
    transitionPreviewKey > 0 && activeTransition.kind !== 'none'
      ? `wd-tr-${activeTransition.kind}`
      : '';

  return (
    <EditorShell
      meta={meta}
      role={role}
      syncStatus={syncStatus}
      awarenessStore={session.awarenessStore}
      onJumpToUser={handleJumpToUser}
      onRetrySync={onRetrySync}
      openCommentsCount={openCommentsCount}
      actions={actions}
      submenus={SLIDES_SUBMENUS}
      coreActions={coreActions}
      toolbar={toolbar}
      currentUser={user}
      companionTool={companionTool}
      onCompanionChange={handleCompanionChange}
      onUpdateMeta={onUpdateMeta}
      onNavigateDoc={onNavigate}
      onSaveNamedVersion={onSaveNamedVersion}
      onTrashConfirmed={handleConfirmDeckDelete}
      moveOpen={moveOpen}
      onOpenMove={() => setMoveOpen(true)}
      onCloseMove={() => setMoveOpen(false)}
      onRestoreEditorFocus={() => stageRef.current?.focus()}
      rightActions={
        <div ref={presentMenuRef} className="relative flex items-center shrink-0">
          <div className="inline-flex items-center rounded-full border border-[#DDD4C7] bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => onNavigate(`/present/${docId}`)}
              className="inline-flex items-center gap-1.5 pl-3 pr-2.5 py-1.5 hover:bg-[#F6F2EC] text-[#1F1F1F] text-[13px] font-medium transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 fill-current text-[#C2591A]" />
              <span className="hidden sm:inline">{t('slidesPresent')}</span>
            </button>
            <button
              type="button"
              onClick={() => setPresentMenuOpen((v) => !v)}
              aria-label="Presentation options"
              className="px-1.5 py-1.5 border-l border-[#E1E3E1] hover:bg-[#F6F2EC] text-[#444746]"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>
          {presentMenuOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-52 bg-white border border-[#E1E3E1] rounded-xl shadow-[0_8px_24px_rgba(31,31,31,0.14)] py-1.5 z-50">
              <button
                type="button"
                onClick={() => {
                  setPresentMenuOpen(false);
                  onNavigate(`/present/${docId}`);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-1.5 text-left text-[13px] text-[#1F1F1F] hover:bg-[#F6F2EC]"
              >
                <Play className="w-4 h-4 text-[#C2591A]" />
                <span>{t('slidesPresent')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPresentMenuOpen(false);
                  onNavigate(`/present/${docId}/presenter`);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-1.5 text-left text-[13px] text-[#1F1F1F] hover:bg-[#F6F2EC]"
              >
                <MonitorPlay className="w-4 h-4 text-[#444746]" />
                <span>{t('slidesPresenterView')}</span>
              </button>
            </div>
          )}
        </div>
      }
      onBack={() => onNavigate('/slides')}
      onRename={onRename}
      onToggleStar={onToggleStar}
      onOpenComments={() => toggleRightPanel('comments')}
      onOpenHistory={() => toggleRightPanel('history')}
      onOpenShare={() => setShareOpen(true)}
      onToggleOffline={onToggleOffline}
    >
      <input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handleImageUpload} className="hidden" />

      {/* Left Slide Sorter Filmstrip with Drag-Drop Drop Indicator */}
      {viewSettings.showFilmstrip && !viewSettings.gridView && (
        <aside aria-label="Slide sorter" className="no-print hidden md:flex flex-col w-[206px] shrink-0 bg-[#F8FAFD] border-r border-[#E1E3E1] overflow-y-auto thin-scrollbar p-3 gap-2.5">
        {slides.map((s, idx) => {
          const active = idx === activeSlideIdx;
          const isDropTarget = dropSlideIdx === idx && dragSlideIdx !== null && dragSlideIdx !== idx;
          return (
            <div
              key={s.id}
              data-testid={`slide-thumb-${idx}`}
              draggable={canEdit}
              onDragStart={(e) => {
                setDragSlideIdx(idx);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(idx));
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dropSlideIdx !== idx) setDropSlideIdx(idx);
              }}
              onDragLeave={() => {
                if (dropSlideIdx === idx) setDropSlideIdx(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragSlideIdx !== null && dragSlideIdx !== idx) {
                  reorderSlide(dragSlideIdx, idx);
                }
                setDragSlideIdx(null);
                setDropSlideIdx(null);
              }}
              onDragEnd={() => {
                setDragSlideIdx(null);
                setDropSlideIdx(null);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                setActiveSlideIdx(idx);
                setFilmCtxMenu({ open: true, x: e.clientX, y: e.clientY, slideIdx: idx });
              }}
              onClick={() => {
                setActiveSlideIdx(idx);
                setSelectedElId(null);
                setEditingElId(null);
              }}
              title={t('slidesDragHint')}
              className={`group relative flex items-start gap-2 cursor-pointer pt-1 ${
                dragSlideIdx === idx ? 'opacity-50' : ''
              }`}
            >
              {isDropTarget && (
                <div className="absolute -top-1 left-5 right-0 h-[3px] rounded-full bg-[#C2591A] z-20" />
              )}
              <span className={`text-[11px] font-mono tabular-nums w-4 pt-1 shrink-0 text-right ${active ? 'text-[#C2591A] font-semibold' : 'text-[#5F6368]'}`}>
                {idx + 1}
              </span>
              <div
                className={`relative rounded-lg overflow-hidden border-2 transition-all ${
                  active ? 'border-[#C2591A] shadow-sm' : 'border-[#D7DBE0] hover:border-[#9AA0A6]'
                } ${s.skipped ? 'opacity-55 grayscale-[40%]' : ''}`}
                style={{ width: 150, height: 84 }}
              >
                {thumbUrls[s.id] ? (
                  <img
                    src={thumbUrls[s.id]}
                    alt={`Slide ${idx + 1} preview`}
                    draggable={false}
                    className="w-full h-full object-cover pointer-events-none select-none"
                  />
                ) : (
                  <div
                    style={{ backgroundColor: s.background ?? theme.background }}
                    className="w-full h-full pointer-events-none"
                  />
                )}
                {s.skipped && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/25 pointer-events-none">
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900/80 text-white text-[10px] font-medium">
                      <EyeOff className="w-3 h-3" />
                      {t('slidesSkippedLabel')}
                    </span>
                  </div>
                )}
                {s.transition?.kind && s.transition.kind !== 'none' && (
                  <span
                    title={`${t('slidesTabTransition')}: ${s.transition.kind}`}
                    className="absolute bottom-1 left-1 w-4 h-4 rounded-full bg-white/90 text-[#C2591A] flex items-center justify-center shadow-xs"
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                  </span>
                )}
                <SlideWatcherBadges
                  slideId={s.id}
                  awarenessStore={session.awarenessStore}
                  currentUserId={user.id}
                />
              </div>
              {canEdit && (
                <div className="absolute top-2 right-1 hidden group-hover:flex gap-0.5 bg-white/95 border border-[#E1E3E1] rounded-md p-0.5 shadow-xs">
                  <button type="button" onClick={(e) => { e.stopPropagation(); duplicateSlide(idx); }} aria-label={`Duplicate slide ${idx + 1}`} className="p-0.5 text-[#444746] hover:text-[#1F1F1F]">
                    <Copy className="w-3 h-3" />
                  </button>
                  {slides.length > 1 && (
                    <button type="button" onClick={(e) => { e.stopPropagation(); deleteSlide(idx); }} aria-label={`Delete slide ${idx + 1}`} className="p-0.5 text-[#444746] hover:text-[#B3261E]">
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </aside>

      )}

      {/* Center Stage + Speaker Notes */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#F1F3F4] overflow-hidden">
        <div
          ref={stageRef}
          onPointerDown={() => {
            if (marqueeSkipClearRef.current) {
              marqueeSkipClearRef.current = false;
              return;
            }
            setSelectedElIds([]);
            setEditingElId(null);
            smartDupRef.current = null;
          }}
          data-testid="slides-canvas"
          className={`flex-1 min-h-0 overflow-auto p-5 ${viewSettings.gridView ? '' : 'flex items-center justify-center'}`}
        >
          {viewSettings.gridView ? (
            <div className="max-w-5xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 py-2">
              {slides.map((s, idx) => {
                const isActive = idx === activeSlideIdx;
                return (
                  <button
                    key={s.id}
                    type="button"
                    data-testid={`grid-slide-${idx}`}
                    onClick={() => {
                      setActiveSlideIdx(idx);
                      updateViewSettings({ gridView: false });
                    }}
                    className={`group text-left rounded-xl p-2 bg-white border-2 transition-all shadow-xs ${
                      isActive ? 'border-[#C2591A] ring-2 ring-[#FEEFC3]' : 'border-[#D7DBE0] hover:border-[#9AA0A6]'
                    } ${s.skipped ? 'opacity-60 grayscale-[30%]' : ''}`}
                  >
                    <div className="relative w-full aspect-video rounded-md overflow-hidden border border-black/10 bg-white">
                      {thumbUrls[s.id] ? (
                        <img
                          src={thumbUrls[s.id]}
                          alt={`Slide ${idx + 1}`}
                          draggable={false}
                          className="w-full h-full object-cover pointer-events-none select-none"
                        />
                      ) : (
                        <div
                          style={{ backgroundColor: s.background ?? theme.background }}
                          className="w-full h-full pointer-events-none"
                        />
                      )}
                      {s.skipped && (
                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-slate-900/80 text-white text-[10px] font-medium">
                          {t('slidesSkippedLabel')}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between mt-2 px-1 text-xs">
                      <span className="font-mono text-[#5F6368] tabular-nums">Slide {idx + 1}</span>
                      {s.transition?.kind && s.transition.kind !== 'none' && (
                        <span className="text-[11px] text-[#C2591A] capitalize">{s.transition.kind}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            activeSlide && (
              <div className="relative shrink-0">
                {viewSettings.showGuides && (
                  <SlideRulerGuides
                    slideWidth={SLIDE_WIDTH}
                    slideHeight={SLIDE_HEIGHT}
                    scale={effectiveScale}
                    guides={rulerGuides}
                    canEdit={canEdit}
                    onAddGuide={handleAddRulerGuide}
                    onMoveGuide={handleMoveRulerGuide}
                  />
                )}
                <div
                  key={`${activeSlide.id}-${transitionPreviewKey}`}
                  style={{
                    width: SLIDE_WIDTH * effectiveScale,
                    height: SLIDE_HEIGHT * effectiveScale,
                    ['--wd-tr-dur' as string]: `${activeTransition.durationMs}ms`,
                    ...(viewSettings.showGuides
                      ? { position: 'absolute', left: RULER_SIZE_PX, top: RULER_SIZE_PX }
                      : {}),
                  }}
                  className={`relative shadow-[0_2px_14px_rgba(31,31,31,0.12)] rounded-md overflow-hidden bg-white shrink-0 ${transitionClass}`}
                >
                  <div style={{ transform: `scale(${effectiveScale})`, transformOrigin: 'top left' }}>
                    <SlideSurface
                      slide={activeSlide}
                      themeBackground={theme.background}
                      interactive={canEdit}
                      selectedId={selectedElId}
                      selectedIds={selectedElIds}
                      editingId={editingElId}
                      onSelect={handleSelectElement}
                      onStartEdit={(id) => setEditingElId(id)}
                      onTextChange={(id, text) => updateElement(id, { text })}
                      onTableCellChange={handleTableCellChange}
                      onPointerDownEl={handleDragEl}
                      onResizeStart={handleResizeEl}
                      onRotateStart={handleRotateEl}
                      onShapeParamStart={handleShapeParamStart}
                      onCanvasPointerDown={handleCanvasMarqueeStart}
                      onContextMenuEl={(e) => setElCtxMenu({ open: true, x: e.clientX, y: e.clientY })}
                      elNodeRefs={elNodeRefs}
                      snapOverlayRef={snapOverlayRef}
                      marqueeRef={marqueeRef}
                      rulerGuides={rulerGuides}
                      showGuides={viewSettings.showGuides}
                      slideNumber={activeSlideIdx + 1}
                      showSlideNumber={viewSettings.showSlideNumbers}
                    />
                  </div>
                </div>
              </div>
            )
          )}
        </div>

        {/* Speaker notes dock */}
        {activeSlide && viewSettings.showNotes && !viewSettings.gridView && (
          <div className="no-print h-24 bg-white border-t border-[#E1E3E1] px-4 py-2 shrink-0 flex flex-col">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#5F6368] mb-1">
              <span>{t('slidesSpeakerNotes')} · {activeSlideIdx + 1} / {slides.length}</span>
              <div className="flex md:hidden items-center gap-2">
                <button type="button" onClick={() => setActiveSlideIdx(Math.max(0, activeSlideIdx - 1))} disabled={activeSlideIdx === 0} className="px-2 py-0.5 border border-[#E1E3E1] rounded disabled:opacity-35">Prev</button>
                <button type="button" onClick={() => setActiveSlideIdx(Math.min(slides.length - 1, activeSlideIdx + 1))} disabled={activeSlideIdx >= slides.length - 1} className="px-2 py-0.5 border border-[#E1E3E1] rounded disabled:opacity-35">Next</button>
              </div>
            </div>
            <textarea
              aria-label={t('slidesSpeakerNotes')}
              disabled={!canEdit}
              value={activeSlide.notes}
              onChange={(e) => updateSlideAt(activeSlideIdx, (s) => ({ ...s, notes: e.target.value }))}
              placeholder={t('slidesNotesPh')}
              className="flex-1 w-full text-xs text-[#1F1F1F] resize-none outline-none bg-transparent"
            />
          </div>
        )}
      </div>

      {/* Hidden print-only full deck view for PDF export */}
      <div className="hidden print:block fixed inset-0 bg-white z-50">
        {slides.map((s, idx) => (
          <div key={s.id} className="print-slide-page">
            {thumbUrls[s.id] ? (
              <img
                src={thumbUrls[s.id]}
                alt={`Slide ${idx + 1}`}
                style={{ width: SLIDE_WIDTH, height: SLIDE_HEIGHT }}
              />
            ) : (
              <SlideSurface slide={s} themeBackground={theme.background} />
            )}
          </div>
        ))}
      </div>

      {/* Bundled Material 3 Right Design Drawer */}
      {rightPanel === 'design' && activeSlide && (
        <aside aria-label={t('slidesDesignPanel')} className="no-print hidden lg:flex flex-col w-[320px] shrink-0 bg-white border-l border-[#E1E3E1] overflow-hidden">
          <div className="px-3 pt-3 pb-2 border-b border-[#E1E3E1]">
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-display text-sm font-semibold text-[#1F1F1F]">{t('slidesDesignPanel')}</h2>
              <button
                type="button"
                onClick={() => setRightPanel('none')}
                aria-label={t('closePanel')}
                className="p-1 rounded-full hover:bg-[#F1F3F4] text-[#444746]"
              >
                <ChevronDown className="w-4 h-4 -rotate-90" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-0.5 bg-[#F6F2EC] p-1 rounded-full overflow-x-auto thin-scrollbar">
              {(
                [
                  ['theme', t('slidesTabTheme')],
                  ['background', t('slidesTabBackground')],
                  ['transition', t('slidesTabTransition')],
                  ['format', t('slidesTabFormat')],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setDesignTab(tab)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-full transition-colors whitespace-nowrap shrink-0 ${
                    designTab === tab ? 'bg-white text-[#8F3E0D] shadow-xs' : 'text-[#444746] hover:text-[#1F1F1F]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto thin-scrollbar p-4 space-y-4">
            {designTab === 'theme' && (
              <div className="space-y-2.5">
                {SLIDE_THEMES.map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => applyTheme(th.id)}
                    className={`w-full text-left rounded-xl border p-2.5 transition-all ${
                      themeId === th.id ? 'border-[#C2591A] ring-2 ring-[#FEEFC3]' : 'border-[#E1E3E1] hover:border-[#9AA0A6]'
                    }`}
                  >
                    <div
                      style={{ backgroundColor: th.background }}
                      className="h-14 rounded-md border border-black/10 p-2.5 flex flex-col justify-between mb-2"
                    >
                      <div style={{ backgroundColor: th.accent }} className="w-8 h-1 rounded-full" />
                      <div style={{ color: th.primary, fontFamily: th.headingFont }} className="text-xs font-bold leading-none">
                        Aa Bb Cc
                      </div>
                    </div>
                    <div className="text-xs font-medium text-[#1F1F1F]">{th.name}</div>
                  </button>
                ))}
              </div>
            )}

            {designTab === 'background' && (
              <div className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <span className="block text-[#444746] font-medium">{t('slidesTabBackground')}</span>
                  <ExpressiveColorPicker
                    testId="slides-bg-color"
                    variant="pill"
                    label={t('slidesTabBackground')}
                    ariaLabel={t('slidesTabBackground')}
                    disabled={!canEdit}
                    value={activeSlide.background ?? theme.background}
                    defaultHex={theme.background}
                    accent="#C2591A"
                    contrastAgainst={theme.text}
                    previewText="Aa"
                    previewMode="background"
                    onChange={(hex) => updateSlideAt(activeSlideIdx, (s) => ({ ...s, background: hex }))}
                  />
                </div>
                <div className="grid grid-cols-6 gap-2">
                  {['#FFFFFF', '#F8FAFD', '#F6F2EC', '#EDF4EE', '#0F172A', '#1E293B'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => updateSlideAt(activeSlideIdx, (s) => ({ ...s, background: hex }))}
                      style={{ backgroundColor: hex }}
                      aria-label={`Set background ${hex}`}
                      className="w-8 h-8 rounded-full border border-black/15 hover:scale-105 transition-transform"
                    />
                  ))}
                </div>
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => updateSlideAt(activeSlideIdx, (s) => ({ ...s, background: undefined }))}
                  className="w-full px-3 py-2 rounded-full border border-[#E1E3E1] text-xs font-medium text-[#444746] hover:bg-[#F6F2EC] disabled:opacity-40"
                >
                  Reset to theme background
                </button>
              </div>
            )}

            {designTab === 'transition' && (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="block text-[#444746] font-medium mb-1.5">{t('slidesTabTransition')}</label>
                  <ExpressiveSelect<SlideTransitionKind>
                    testId="slide-transition-select"
                    fullWidth
                    label={t('slidesTabTransition')}
                    ariaLabel={t('slidesTabTransition')}
                    accent="#C2591A"
                    accentTint="#FEEFC3"
                    disabled={!canEdit}
                    value={activeTransition.kind}
                    onChange={(val) => setSlideTransition(val, activeTransition.durationMs)}
                    options={[
                      { value: 'none', label: t('slidesTransitionNone') },
                      { value: 'fade', label: t('slidesTransitionFade') },
                      { value: 'slide', label: t('slidesTransitionSlide') },
                      { value: 'flip', label: t('slidesTransitionFlip') },
                      { value: 'zoom', label: t('slidesTransitionZoom') },
                      { value: 'dissolve', label: t('slidesTransitionDissolve') },
                    ]}
                  />
                </div>

                <ExpressiveSlider
                  testId="slide-transition-speed"
                  label={t('slidesSpeed')}
                  min={200}
                  max={1200}
                  step={50}
                  showStops
                  disabled={!canEdit}
                  value={activeTransition.durationMs}
                  formatValue={(v) => `${(v / 1000).toFixed(1)}s`}
                  accent="#C2591A"
                  trackBg="#EFE4D7"
                  onChange={(v) => setSlideTransition(activeTransition.kind, v)}
                />

                <button
                  type="button"
                  data-testid="slide-transition-play"
                  onClick={() => setTransitionPreviewKey((k) => k + 1)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-[#C2591A] hover:bg-[#A14611] text-white text-xs font-medium transition-colors"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{t('slidesPlayPreview')}</span>
                </button>

                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => applyTransitionToAll(activeTransition.kind, activeTransition.durationMs)}
                  className="w-full px-4 py-2 rounded-full border border-[#D7DBE0] hover:bg-[#F6F2EC] text-[#1F1F1F] text-xs font-medium transition-colors disabled:opacity-40"
                >
                  {t('slidesApplyAll')}
                </button>
              </div>
            )}

            {designTab === 'format' && (
              !selectedEl ? (
                <p className="text-xs text-[#5F6368] leading-relaxed">
                  Click any text box, shape, or image on the slide to adjust position, size, opacity, rotation, and typography.
                </p>
              ) : (
                <div className="space-y-3.5 text-xs">
                  {selectedEl.type === 'shape' && (
                    <>
                      <div>
                        <label className="block text-[#444746] mb-1">Shape</label>
                        <ExpressiveSelect<ShapeVariant>
                          fullWidth
                          label="Shape variant"
                          ariaLabel="Shape variant"
                          accent="#C2591A"
                          accentTint="#FEEFC3"
                          disabled={!canEdit}
                          value={selectedEl.shape ?? 'rect'}
                          onChange={(val) => updateElement(selectedEl.id, { shape: val })}
                          options={[
                            { value: 'rect', label: 'Rectangle' },
                            { value: 'rounded', label: 'Rounded rectangle' },
                            { value: 'ellipse', label: 'Ellipse' },
                            { value: 'triangle', label: 'Triangle' },
                            { value: 'diamond', label: 'Diamond' },
                            { value: 'arrow', label: 'Arrow' },
                            { value: 'callout', label: 'Callout' },
                          ]}
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="block text-[#444746]">Fill color</span>
                        <ExpressiveColorPicker
                          testId="slides-shape-fill"
                          variant="pill"
                          label="Shape fill color"
                          ariaLabel="Fill color"
                          disabled={!canEdit}
                          value={
                            selectedEl.style.fill && selectedEl.style.fill !== 'transparent'
                              ? selectedEl.style.fill
                              : '#E2E8F0'
                          }
                          defaultHex="#E2E8F0"
                          accent="#C2591A"
                          contrastAgainst={selectedEl.style.stroke ?? activeSlide.background ?? theme.background}
                          previewText="Aa"
                          previewMode="background"
                          isEmpty={selectedEl.style.fill === 'transparent'}
                          onChange={(hex) => updateElementStyle(selectedEl.id, { fill: hex })}
                          onClear={() => updateElementStyle(selectedEl.id, { fill: 'transparent' })}
                          clearLabel="Transparent"
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="block text-[#444746]">Border color</span>
                        <ExpressiveColorPicker
                          testId="slides-shape-stroke"
                          variant="pill"
                          label="Shape border color"
                          ariaLabel="Border color"
                          disabled={!canEdit}
                          value={selectedEl.style.stroke ?? theme.accent}
                          defaultHex={theme.accent}
                          accent="#C2591A"
                          contrastAgainst={
                            selectedEl.style.fill && selectedEl.style.fill !== 'transparent'
                              ? selectedEl.style.fill
                              : activeSlide.background ?? theme.background
                          }
                          previewText="Aa"
                          isEmpty={!selectedEl.style.stroke || (selectedEl.style.strokeWidth ?? 0) === 0}
                          onChange={(hex) =>
                            updateElementStyle(selectedEl.id, {
                              stroke: hex,
                              strokeWidth: Math.max(2, selectedEl.style.strokeWidth ?? 2),
                            })
                          }
                          onClear={() => updateElementStyle(selectedEl.id, { stroke: undefined, strokeWidth: 0 })}
                          clearLabel="No border"
                        />
                      </div>
                      {selectedEl.style.stroke && (selectedEl.style.strokeWidth ?? 0) > 0 && (
                        <ExpressiveSlider
                          label="Border width"
                          min={1}
                          max={12}
                          step={1}
                          disabled={!canEdit}
                          value={selectedEl.style.strokeWidth ?? 2}
                          formatValue={(v) => `${v}px`}
                          accent="#C2591A"
                          trackBg="#EFE4D7"
                          onChange={(v) => updateElementStyle(selectedEl.id, { strokeWidth: v })}
                        />
                      )}
                    </>
                  )}

                  {selectedEl.type === 'line' && (
                    <>
                      <div className="space-y-1">
                        <span className="block text-[#444746]">Line color</span>
                        <ExpressiveColorPicker
                          testId="slides-line-color"
                          variant="pill"
                          label="Line color"
                          ariaLabel="Line color"
                          disabled={!canEdit}
                          value={selectedEl.style.stroke ?? '#1A73E8'}
                          defaultHex="#1A73E8"
                          accent="#C2591A"
                          contrastAgainst={activeSlide.background ?? theme.background}
                          previewText="—"
                          onChange={(hex) => updateElementStyle(selectedEl.id, { stroke: hex })}
                        />
                      </div>
                      <ExpressiveSlider
                        label="Line weight"
                        min={1}
                        max={12}
                        step={1}
                        disabled={!canEdit}
                        value={selectedEl.style.strokeWidth ?? 2}
                        formatValue={(v) => `${v}px`}
                        accent="#C2591A"
                        trackBg="#EFE4D7"
                        onChange={(v) => updateElementStyle(selectedEl.id, { strokeWidth: v })}
                      />
                    </>
                  )}

                  {selectedEl.type === 'text' && (
                    <>
                      <div>
                        <label className="block text-[#444746] mb-1">Font</label>
                        <ExpressiveSelect
                          fullWidth
                          label="Font"
                          ariaLabel="Font"
                          accent="#C2591A"
                          accentTint="#FEEFC3"
                          disabled={!canEdit}
                          value={selectedEl.style.fontFamily ?? 'DM Sans'}
                          onChange={(val) => updateElementStyle(selectedEl.id, { fontFamily: val })}
                          options={[
                            { value: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans', stylePreview: { fontFamily: 'Plus Jakarta Sans' } },
                            { value: 'DM Sans', label: 'DM Sans', stylePreview: { fontFamily: 'DM Sans' } },
                            { value: 'Lora', label: 'Lora', stylePreview: { fontFamily: 'Lora' } },
                            { value: 'JetBrains Mono', label: 'JetBrains Mono', stylePreview: { fontFamily: 'JetBrains Mono' } },
                          ]}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[#444746] mb-1">Size</label>
                          <input
                            type="number"
                            min={10}
                            max={96}
                            disabled={!canEdit}
                            value={selectedEl.style.fontSize ?? 20}
                            onChange={(e) => updateElementStyle(selectedEl.id, { fontSize: Number(e.target.value) })}
                            className="w-full px-2.5 py-2 border border-[#DCE2EA] bg-[#F0F4F9] rounded-xl font-mono tabular-nums"
                          />
                        </div>
                        <div>
                          <span className="block text-[#444746] mb-1">Color</span>
                          <ExpressiveColorPicker
                            testId="slides-text-color"
                            variant="pill"
                            label="Text color"
                            ariaLabel="Text color"
                            disabled={!canEdit}
                            value={selectedEl.style.color ?? '#0F172A'}
                            defaultHex="#0F172A"
                            accent="#C2591A"
                            contrastAgainst={activeSlide.background ?? theme.background}
                            previewText="Aa"
                            onChange={(hex) => updateElementStyle(selectedEl.id, { color: hex })}
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button type="button" disabled={!canEdit} onClick={() => updateElementStyle(selectedEl.id, { fontWeight: selectedEl.style.fontWeight === 'bold' ? 'normal' : 'bold' })} aria-label="Toggle bold" className={`p-1.5 rounded-md border border-[#D7DBE0] ${selectedEl.style.fontWeight === 'bold' ? 'bg-[#FEEFC3] text-[#8F3E0D]' : 'text-[#444746]'}`}><Bold className="w-3.5 h-3.5" /></button>
                        <button type="button" disabled={!canEdit} onClick={() => updateElementStyle(selectedEl.id, { fontStyle: selectedEl.style.fontStyle === 'italic' ? 'normal' : 'italic' })} aria-label="Toggle italic" className={`p-1.5 rounded-md border border-[#D7DBE0] ${selectedEl.style.fontStyle === 'italic' ? 'bg-[#FEEFC3] text-[#8F3E0D]' : 'text-[#444746]'}`}><Italic className="w-3.5 h-3.5" /></button>
                        <button type="button" disabled={!canEdit} onClick={() => updateElementStyle(selectedEl.id, { textAlign: 'left' })} aria-label="Align left" className="p-1.5 rounded-md border border-[#D7DBE0] text-[#444746]"><AlignLeft className="w-3.5 h-3.5" /></button>
                        <button type="button" disabled={!canEdit} onClick={() => updateElementStyle(selectedEl.id, { textAlign: 'center' })} aria-label="Align center" className="p-1.5 rounded-md border border-[#D7DBE0] text-[#444746]"><AlignCenter className="w-3.5 h-3.5" /></button>
                        <button type="button" disabled={!canEdit} onClick={() => updateElementStyle(selectedEl.id, { textAlign: 'right' })} aria-label="Align right" className="p-1.5 rounded-md border border-[#D7DBE0] text-[#444746]"><AlignRight className="w-3.5 h-3.5" /></button>
                      </div>
                    </>
                  )}

                  <ExpressiveSlider
                    label="Opacity"
                    min={0.1}
                    max={1}
                    step={0.05}
                    disabled={!canEdit}
                    value={selectedEl.style.opacity ?? 1}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    accent="#C2591A"
                    trackBg="#EFE4D7"
                    onChange={(v) => updateElementStyle(selectedEl.id, { opacity: v })}
                  />

                  <ExpressiveSlider
                    label="Rotation"
                    min={-180}
                    max={180}
                    step={1}
                    disabled={!canEdit}
                    value={selectedEl.rotation ?? 0}
                    formatValue={(v) => `${v}°`}
                    accent="#C2591A"
                    trackBg="#EFE4D7"
                    onChange={(v) => updateElement(selectedEl.id, { rotation: v })}
                  />

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E8EAED]">
                    <div>
                      <span className="block text-[#5F6368] mb-0.5">X</span>
                      <input type="number" disabled={!canEdit} value={selectedEl.x} onChange={(e) => updateElement(selectedEl.id, { x: Number(e.target.value) })} className="w-full px-2 py-1 border border-[#D7DBE0] rounded-lg font-mono tabular-nums" />
                    </div>
                    <div>
                      <span className="block text-[#5F6368] mb-0.5">Y</span>
                      <input type="number" disabled={!canEdit} value={selectedEl.y} onChange={(e) => updateElement(selectedEl.id, { y: Number(e.target.value) })} className="w-full px-2 py-1 border border-[#D7DBE0] rounded-lg font-mono tabular-nums" />
                    </div>
                    <div>
                      <span className="block text-[#5F6368] mb-0.5">Width</span>
                      <input type="number" disabled={!canEdit} value={selectedEl.w} onChange={(e) => updateElement(selectedEl.id, { w: Math.max(16, Number(e.target.value)) })} className="w-full px-2 py-1 border border-[#D7DBE0] rounded-lg font-mono tabular-nums" />
                    </div>
                    <div>
                      <span className="block text-[#5F6368] mb-0.5">Height</span>
                      <input type="number" disabled={!canEdit} value={selectedEl.h} onChange={(e) => updateElement(selectedEl.id, { h: Math.max(12, Number(e.target.value)) })} className="w-full px-2 py-1 border border-[#D7DBE0] rounded-lg font-mono tabular-nums" />
                    </div>
                  </div>
                </div>
              )
            )}
          </div>
        </aside>
      )}

      {rightPanel === 'comments' && (
        <CommentsPanel
          threads={threads}
          role={role}
          user={user}
          draftAnchor={activeSlide ? `Slide ${activeSlideIdx + 1}` : ''}
          draftAnchorRef={
            activeSlide
              ? selectedEl
                ? `Slide ${activeSlideIdx + 1} · ${selectedEl.type}`
                : `Slide ${activeSlideIdx + 1}`
              : undefined
          }
          draftAnchorObject={activeSlideAnchorObject}
          onClose={() => setRightPanel('none')}
          onCreate={onCreateComment}
          onReply={onReplyComment}
          onToggleStatus={onToggleCommentStatus}
          onJumpToAnchor={handleJumpToAnchor}
        />
      )}
      {rightPanel === 'history' && (
        <VersionHistoryPanel
          versions={versions}
          role={role}
          onClose={() => setRightPanel('none')}
          onSaveNamed={onSaveNamedVersion}
          onRestore={onRestoreVersion}
          onPreview={onPreviewVersion}
        />
      )}

      <ContextMenu
        open={filmCtxMenu.open}
        x={filmCtxMenu.x}
        y={filmCtxMenu.y}
        items={filmContextItems}
        onClose={() => setFilmCtxMenu((prev) => ({ ...prev, open: false }))}
      />

      <ContextMenu
        open={elCtxMenu.open}
        x={elCtxMenu.x}
        y={elCtxMenu.y}
        items={elementContextItems}
        onClose={() => setElCtxMenu((prev) => ({ ...prev, open: false }))}
      />

      {shareOpen && (
        <ShareDialog
          meta={meta}
          currentRole={role}
          onClose={() => setShareOpen(false)}
          onSavePermissions={onSavePermissions}
          onSaveShareSettings={onSaveShareSettings}
          onUpdateMeta={onUpdateMeta}
          onSwitchPreviewRole={setRole}
        />
      )}

      <MobileFloatingToolbar
        accent="#C2591A"
        accentTint="#FEEFC3"
        actions={[
          { id: 'text', label: 'Add text', icon: <Type className="w-4 h-4" />, disabled: !canEdit, onClick: () => addElement({ id: uid('el'), type: 'text', x: 120, y: 120, w: 360, h: 72, rotation: 0, z: 10, text: 'Tap to edit text', style: { fontSize: 24, color: theme.text, fontFamily: theme.bodyFont } }) },
          { id: 'shape', label: 'Add shape', icon: <Square className="w-4 h-4" />, disabled: !canEdit, onClick: () => addElement({ id: uid('el'), type: 'shape', shape: 'rounded', x: 200, y: 140, w: 200, h: 120, rotation: 0, z: 8, style: { fill: theme.accent, opacity: 0.9 } }) },
          { id: 'transition', label: t('slidesTabTransition'), icon: <Sparkles className="w-4 h-4" />, active: rightPanel === 'design' && designTab === 'transition', onClick: () => { setCompanionTool(null); setRightPanel('design'); setDesignTab('transition'); } },
          { id: 'new-slide', label: t('slidesNewSlide'), icon: <Plus className="w-4 h-4" />, disabled: !canEdit, onClick: () => addSlide('title-body') },
        ]}
        primaryAction={{
          id: 'present',
          label: t('slidesPresent'),
          icon: <Play className="w-5 h-5 fill-current" />,
          onClick: () => onNavigate(`/present/${encodeURIComponent(docId)}`),
        }}
      />
      <SlidesMenuDialogs
        active={activeDialog}
        onClose={() => setActiveDialog(null)}
        onRestoreFocus={() => stageRef.current?.focus()}
        slides={slides}
        settings={viewSettings}
        onUpdateSettings={updateViewSettings}
        onInsertTable={handleInsertTable}
        onFindReplace={handleFindReplace}
        onJumpToSlide={(idx) => setActiveSlideIdx(idx)}
        canEdit={canEdit}
        spellIssues={spellIssues}
        onApplySpellFix={handleApplySpellFix}
      />
    </EditorShell>
  );
}
