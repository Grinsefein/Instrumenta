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
  GitBranch,
  Workflow,
  Link2,
  Printer,
  Brush,
  Crop,
  RefreshCw,
  AlertCircle,
  MousePointer2,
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
import { ExpressiveColorPicker } from '../components/expressive/ExpressiveColorPicker';
import { useSnackbar } from '../components/expressive/SnackbarProvider';
import {
  MobileAccessoryBar,
  MobileFormatSheet,
  type MobileFormatTab,
} from '../components/expressive/MobileFormatSheet';
import {
  SLIDE_HEIGHT,
  SLIDE_THEMES,
  SLIDE_WIDTH,
  getThemeById,
  uid,
} from '../lib/slides/themes';
import {
  applyElementOverridePatch,
  applyLayoutPreservingContent,
  buildThemeBundle,
  createSlideFromLayout,
  normalizeThemeBundle,
  resolveElement,
  resolveSlideElements,
  switchBundlePreset,
} from '../lib/slides/themeCascade';
import {
  buildArrowheadPoints,
  detachConnectorsFromDeleted,
  findNearestPort,
  getElementPorts,
  resolveConnector,
} from '../lib/slides/connectors';
import {
  alignElements,
  centerSelectionOnPage,
  distributeElements,
  expandGroupSelection,
  groupElements,
  ungroupElements,
  type AlignMode,
  type AlignTarget,
} from '../lib/slides/arrange';
import {
  CROP_MASK_OPTIONS,
  buildCssMaskClipPath,
  getCroppedImageCss,
  normalizeCrop,
} from '../lib/slides/cropMask';
import { computeFittedFontSize, estimateWrappedTextHeight } from '../lib/slides/textFit';
import { exportSlideRaster, extractChartSeries } from '../lib/export/exporters';
import { FormulaEngine, formatCellValue, parseRange } from '../lib/sheets/formulaEngine';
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
import { ThemeBuilderModal } from '../components/slides/ThemeBuilderModal';
import { ImportSlidesModal } from '../components/slides/ImportSlidesModal';
import { SmartDiagramModal } from '../components/slides/SmartDiagramModal';
import { LinkedSheetModal } from '../components/slides/LinkedSheetModal';
import { PrintHandoutModal } from '../components/slides/PrintHandoutModal';
import { FormatOptionsSidebar } from '../components/slides/FormatOptionsSidebar';
import { MotionSidebar } from '../components/slides/MotionSidebar';
import {
  buildAnimationSteps,
  getElementRuntimeState,
  getParagraphLines,
  getTransitionCssClass,
  type ElementRuntimeAnimState,
} from '../lib/slides/animations';
import { apiFetch } from '../lib/auth';
import { buildSlidesActions, SLIDES_SUBMENUS } from '../lib/slides/slidesActions';
import {
  SlidesMenuDialogs,
  type SlidesDialogKind,
  type SlidesViewSettings,
} from '../components/slides/SlidesMenuDialogs';
import { sanitizeUrl } from '../lib/security/sanitize';
import type {
  ChartType,
  ConnectorRoute,
  CropMaskShape,
  DocMeta,
  DocRole,
  ImageCropConfig,
  PortSide,
  ShapeVariant,
  SheetChart,
  SlideChartData,
  SlideElement,
  SlideGuides,
  SlideLayoutKind,
  SlideObjectAnimation,
  SlidePage,
  SlideThemeBundle,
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
  livePointers: true,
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

function computeDropShadowFilter(el: SlideElement): string | undefined {
  const ds = el.style.dropShadow;
  if (ds?.enabled) {
    const rad = (ds.angle * Math.PI) / 180;
    const ox = Math.cos(rad) * ds.distance;
    const oy = Math.sin(rad) * ds.distance;
    const hex = ds.color || '#000000';
    const clean = hex.replace('#', '');
    let r = 0, g = 0, b = 0;
    if (clean.length === 6) {
      r = parseInt(clean.slice(0, 2), 16) || 0;
      g = parseInt(clean.slice(2, 4), 16) || 0;
      b = parseInt(clean.slice(4, 6), 16) || 0;
    }
    return `drop-shadow(${ox.toFixed(1)}px ${oy.toFixed(1)}px ${ds.blur}px rgba(${r},${g},${b},${ds.opacity}))`;
  }
  if (el.style.shadow) {
    return 'drop-shadow(0px 6px 12px rgba(0,0,0,0.22))';
  }
  return undefined;
}

function SlideInlineChart({ data, w, h }: { data: SlideChartData; w: number; h: number }) {
  const padL = 36;
  const padR = 16;
  const padT = 34;
  const padB = 34;
  const plotW = Math.max(40, w - padL - padR);
  const plotH = Math.max(40, h - padT - padB);
  const series = data.series ?? [];
  const baseColor = data.color || '#C2591A';
  const maxVal = Math.max(1, ...series.map((s) => Math.abs(s.value)));
  const palette = [baseColor, '#0F9D58', '#2563EB', '#F4B400', '#7C3AED', '#0D9488'];

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full bg-white rounded-lg border border-slate-200">
      <text x={w / 2} y={20} textAnchor="middle" fontSize={14} fontWeight={700} fill="#1E293B">
        {data.title || 'Chart'}
      </text>
      {data.type === 'pie' ? (
        (() => {
          const total = Math.max(1e-6, series.reduce((s, p) => s + Math.max(0, p.value), 0));
          const cx = w * 0.42;
          const cy = padT + plotH / 2;
          const r = Math.min(plotW * 0.34, plotH * 0.46);
          let acc = -Math.PI / 2;
          return (
            <>
              {series.map((pt, i) => {
                const frac = Math.max(0, pt.value) / total;
                const a1 = acc;
                const a2 = acc + frac * Math.PI * 2;
                acc = a2;
                const x1 = cx + Math.cos(a1) * r;
                const y1 = cy + Math.sin(a1) * r;
                const x2 = cx + Math.cos(a2) * r;
                const y2 = cy + Math.sin(a2) * r;
                const large = frac > 0.5 ? 1 : 0;
                const d =
                  series.length === 1
                    ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`
                    : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
                return <path key={i} d={d} fill={palette[i % palette.length]} stroke="#FFFFFF" strokeWidth={1.5} />;
              })}
              {series.slice(0, 6).map((pt, i) => (
                <g key={`lg-${i}`} transform={`translate(${w * 0.72}, ${padT + 14 + i * 20})`}>
                  <rect width={10} height={10} rx={2} fill={palette[i % palette.length]} />
                  <text x={15} y={9} fontSize={11} fill="#475569">
                    {pt.label.slice(0, 14)}
                  </text>
                </g>
              ))}
            </>
          );
        })()
      ) : (
        <>
          <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#CBD5E1" strokeWidth={1} />
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#CBD5E1" strokeWidth={1} />
          {(data.type === 'line' || data.type === 'area') && series.length > 0 && (() => {
            const pts = series.map((pt, i) => {
              const x = padL + (series.length === 1 ? plotW / 2 : (i / (series.length - 1)) * plotW);
              const y = padT + plotH - (Math.max(0, pt.value) / maxVal) * plotH;
              return { x, y, pt };
            });
            const poly = pts.map((p) => `${p.x},${p.y}`).join(' ');
            const areaD = `M ${pts[0].x} ${padT + plotH} L ${pts.map((p) => `${p.x} ${p.y}`).join(' L ')} L ${pts[pts.length - 1].x} ${padT + plotH} Z`;
            return (
              <>
                {data.type === 'area' && <path d={areaD} fill={baseColor} opacity={0.18} />}
                <polyline points={poly} fill="none" stroke={baseColor} strokeWidth={2.5} strokeLinejoin="round" />
                {pts.map((p, i) => (
                  <g key={i}>
                    <circle cx={p.x} cy={p.y} r={3.5} fill={baseColor} />
                    <text x={p.x} y={padT + plotH + 16} textAnchor="middle" fontSize={10} fill="#64748B">
                      {p.pt.label.slice(0, 10)}
                    </text>
                  </g>
                ))}
              </>
            );
          })()}
          {data.type === 'scatter' && series.map((pt, i) => {
            const x = padL + (series.length === 1 ? plotW / 2 : (i / (series.length - 1)) * plotW);
            const y = padT + plotH - (Math.max(0, pt.value) / maxVal) * plotH;
            return (
              <g key={i}>
                <circle cx={x} cy={y} r={5} fill={baseColor} opacity={0.85} />
                <text x={x} y={padT + plotH + 16} textAnchor="middle" fontSize={10} fill="#64748B">
                  {pt.label.slice(0, 10)}
                </text>
              </g>
            );
          })}
          {data.type === 'bar' && series.map((pt, i) => {
            const step = plotW / Math.max(1, series.length);
            const bw = Math.max(8, step * 0.6);
            const bh = (Math.max(0, pt.value) / maxVal) * plotH;
            const bx = padL + i * step + (step - bw) / 2;
            const by = padT + plotH - bh;
            return (
              <g key={i}>
                <rect x={bx} y={by} width={bw} height={bh} rx={3} fill={baseColor} />
                <text x={bx + bw / 2} y={padT + plotH + 16} textAnchor="middle" fontSize={10} fill="#64748B">
                  {pt.label.slice(0, 10)}
                </text>
              </g>
            );
          })}
        </>
      )}
    </svg>
  );
}

export function SlideSurface({
  slide,
  themeBackground,
  themeBundle,
  interactive = false,
  selectedId,
  selectedIds,
  editingId,
  editingGroupId,
  croppingElId,
  showPorts = false,
  activePortSnap,
  onSelect,
  onStartEdit,
  onDoubleClickEl,
  onTextChange,
  onTableCellChange,
  onCropChange,
  onCropDone,
  onPointerDownEl,
  onResizeStart,
  onRotateStart,
  onShapeParamStart,
  onConnectorHandleStart,
  onRefreshLinked,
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
  animationStep,
  animateCurrentStep = false,
  onCanvasPointerMove,
  onCanvasPointerLeave,
  livePointers,
}: {
  slide: SlidePage;
  themeBackground: string;
  themeBundle?: SlideThemeBundle;
  interactive?: boolean;
  selectedId?: string | null;
  selectedIds?: string[];
  editingId?: string | null;
  editingGroupId?: string | null;
  croppingElId?: string | null;
  showPorts?: boolean;
  activePortSnap?: { elementId: string; port: PortSide } | null;
  onSelect?: (id: string, additive?: boolean) => void;
  onStartEdit?: (id: string) => void;
  onDoubleClickEl?: (el: SlideElement) => void;
  onTextChange?: (id: string, text: string) => void;
  onTableCellChange?: (id: string, row: number, col: number, value: string) => void;
  onCropChange?: (id: string, crop: ImageCropConfig) => void;
  onCropDone?: () => void;
  onPointerDownEl?: (e: React.PointerEvent, el: SlideElement) => void;
  onResizeStart?: (e: React.PointerEvent, el: SlideElement, handle: ResizeHandle) => void;
  onRotateStart?: (e: React.PointerEvent, el: SlideElement) => void;
  onShapeParamStart?: (e: React.PointerEvent, el: SlideElement, kind: ShapeParamKind) => void;
  onConnectorHandleStart?: (e: React.PointerEvent, el: SlideElement, end: 'start' | 'end') => void;
  onRefreshLinked?: (id: string) => void;
  onContextMenuEl?: (e: React.MouseEvent, el: SlideElement) => void;
  onCanvasPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onCanvasPointerMove?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onCanvasPointerLeave?: () => void;
  elNodeRefs?: React.MutableRefObject<Map<string, HTMLDivElement>>;
  snapOverlayRef?: React.RefObject<HTMLDivElement | null>;
  marqueeRef?: React.RefObject<HTMLDivElement | null>;
  rulerGuides?: SlideGuides;
  snapGuides?: { x?: number; y?: number };
  showGuides?: boolean;
  slideNumber?: number;
  showSlideNumber?: boolean;
  /** When defined, applies runtime animation queue visibility & CSS animations for this click step (0..N) */
  animationStep?: number;
  animateCurrentStep?: boolean;
  /** Fading remote collaborator pointers to render in slide coordinates */
  livePointers?: { id: string; name: string; color: string; x: number; y: number; opacity: number }[];
}) {
  const cascade = themeBundle
    ? resolveSlideElements(slide, themeBundle, {
        slideNumber,
        showSlideNumber,
        includeMaster: true,
      })
    : null;

  const bg = cascade ? cascade.background : slide.background ?? themeBackground;
  const chromeEls = cascade ? [...cascade.masterElements, ...cascade.layoutElements].sort((a, b) => a.z - b.z) : [];
  const resolvedSlideEls = cascade ? cascade.slideElements : slide.elements;
  const sorted = [...resolvedSlideEls].sort((a, b) => a.z - b.z);
  const connectors = sorted.filter((e) => e.type === 'connector');
  const nonConnectors = sorted.filter((e) => e.type !== 'connector');
  const allForConnectors = cascade ? cascade.allElements : slide.elements;

  const expandedAnims =
    typeof animationStep === 'number' && slide.animations && slide.animations.length > 0
      ? buildAnimationSteps(slide.animations, allForConnectors).steps
      : null;

  const selSet = new Set(selectedIds ?? (selectedId ? [selectedId] : []));
  const primaryId = selectedId ?? (selectedIds && selectedIds.length > 0 ? selectedIds[selectedIds.length - 1] : null);
  const effectiveShowNum = showSlideNumber || Boolean(themeBundle?.master.showSlideNumber);

  const renderElementVisual = (
    el: SlideElement,
    isInteractiveItem: boolean,
    animState?: ElementRuntimeAnimState | null,
  ) => {
    const isEditing = isInteractiveItem && editingId === el.id;
    const isCropping = isInteractiveItem && croppingElId === el.id && el.type === 'image';
    const isPrimarySel = isInteractiveItem && primaryId === el.id;

    if (el.type === 'shape') {
      return (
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
      );
    }

    if (el.type === 'line') {
      return (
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
      );
    }

    if (el.type === 'image' && el.src) {
      const crop = normalizeCrop(el.crop);
      const cropCss = getCroppedImageCss(crop);
      const clipPath = buildCssMaskClipPath(crop.shape, el.style.radius ?? 12);
      const safeSrc = sanitizeUrl(el.src);

      if (isCropping) {
        return (
          <div className="relative w-full h-full">
            <img
              src={safeSrc}
              alt=""
              draggable={false}
              referrerPolicy="no-referrer"
              style={{
                position: 'absolute',
                width: cropCss.width,
                height: cropCss.height,
                left: cropCss.left,
                top: cropCss.top,
              }}
              className="object-cover pointer-events-none opacity-35"
            />
            <div
              className="absolute inset-0 overflow-hidden ring-2 ring-[#1F1F1F]"
              style={{ clipPath, borderRadius: clipPath ? 0 : el.style.radius ?? 0 }}
            >
              <img
                src={safeSrc}
                alt=""
                draggable={false}
                referrerPolicy="no-referrer"
                style={{
                  position: 'absolute',
                  width: cropCss.width,
                  height: cropCss.height,
                  left: cropCss.left,
                  top: cropCss.top,
                }}
                className="object-cover pointer-events-none"
              />
            </div>
            {/* Crop floating controls */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute -bottom-10 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-slate-900 text-white rounded-full px-2.5 py-1 shadow-lg z-50 whitespace-nowrap"
            >
              <Crop className="w-3 h-3 text-amber-300" />
              <select
                value={crop.shape}
                onChange={(e) =>
                  onCropChange?.(el.id, { ...crop, shape: e.target.value as CropMaskShape })
                }
                className="bg-slate-800 text-white text-[10px] rounded px-1.5 py-0.5 outline-none"
              >
                {CROP_MASK_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onCropChange?.(el.id, { top: 0, right: 0, bottom: 0, left: 0, shape: 'none' })}
                className="text-[10px] px-1.5 py-0.5 hover:bg-white/15 rounded"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => onCropDone?.()}
                className="text-[10px] font-semibold px-2 py-0.5 bg-[#C2591A] rounded-full hover:bg-[#a64a14]"
              >
                Done
              </button>
            </div>
            {/* 4 draggable black crop bars */}
            {(['top', 'right', 'bottom', 'left'] as const).map((side) => {
              const barCls =
                side === 'top'
                  ? 'top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-1.5 cursor-ns-resize'
                  : side === 'bottom'
                    ? 'bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 w-8 h-1.5 cursor-ns-resize'
                    : side === 'left'
                      ? 'left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-8 cursor-ew-resize'
                      : 'right-0 top-1/2 translate-x-1/2 -translate-y-1/2 w-1.5 h-8 cursor-ew-resize';
              return (
                <div
                  key={side}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const sx = e.clientX;
                    const sy = e.clientY;
                    const base = { ...crop };
                    const onMove = (ev: PointerEvent) => {
                      const dVal =
                        side === 'top'
                          ? (ev.clientY - sy) / Math.max(40, el.h)
                          : side === 'bottom'
                            ? (sy - ev.clientY) / Math.max(40, el.h)
                            : side === 'left'
                              ? (ev.clientX - sx) / Math.max(40, el.w)
                              : (sx - ev.clientX) / Math.max(40, el.w);
                      const clamped = Math.max(0, Math.min(0.45, base[side] + dVal));
                      onCropChange?.(el.id, { ...base, [side]: Number(clamped.toFixed(3)) });
                    };
                    const onUp = () => {
                      window.removeEventListener('pointermove', onMove);
                      window.removeEventListener('pointerup', onUp);
                    };
                    window.addEventListener('pointermove', onMove);
                    window.addEventListener('pointerup', onUp);
                  }}
                  className={`absolute bg-slate-900 border border-white rounded-xs z-50 ${barCls}`}
                />
              );
            })}
          </div>
        );
      }

      return (
        <div
          className="relative w-full h-full overflow-hidden pointer-events-none"
          style={{
            borderRadius: clipPath ? 0 : el.style.radius ?? 0,
            clipPath,
          }}
        >
          <img
            src={safeSrc}
            alt=""
            draggable={false}
            referrerPolicy="no-referrer"
            style={{
              position: 'absolute',
              width: cropCss.width,
              height: cropCss.height,
              left: cropCss.left,
              top: cropCss.top,
            }}
            className="object-cover pointer-events-none"
          />
        </div>
      );
    }

    if (el.type === 'chart' && el.chartData) {
      return <SlideInlineChart data={el.chartData} w={el.w} h={el.h} />;
    }

    if (el.type === 'wordart') {
      const gradId = `wa-grad-${el.id}`;
      const from = el.style.gradientFrom ?? themeBundle?.theme.colors?.accent1 ?? '#C2591A';
      const to = el.style.gradientTo ?? themeBundle?.theme.colors?.accent2 ?? '#0F9D58';
      const stroke = el.style.textStroke ?? '#1E293B';
      const strokeW = el.style.textStrokeWidth ?? 1.5;
      const fs = el.style.fontSize ?? Math.min(72, Math.max(24, el.h * 0.62));
      return (
        <svg viewBox={`0 0 ${el.w} ${el.h}`} className="w-full h-full overflow-visible">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={from} />
              <stop offset="100%" stopColor={to} />
            </linearGradient>
          </defs>
          <text
            x={el.w / 2}
            y={el.h / 2}
            textAnchor="middle"
            dominantBaseline="central"
            fontFamily={el.style.fontFamily ?? 'Plus Jakarta Sans'}
            fontSize={fs}
            fontWeight={800}
            fill={`url(#${gradId})`}
            stroke={stroke}
            strokeWidth={strokeW}
            paintOrder="stroke fill"
          >
            {el.text || 'WordArt'}
          </text>
        </svg>
      );
    }

    if (el.type === 'table' && el.tableData) {
      return (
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
                    {isInteractiveItem && isPrimarySel && !el.linkedSource ? (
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
      );
    }

    if (el.type === 'text') {
      const baseFs = el.style.fontSize ?? 20;
      const effectiveFs =
        el.style.autofit === 'shrink' && !isEditing
          ? computeFittedFontSize({
              text: el.text ?? '',
              boxWidth: el.w,
              boxHeight: el.h,
              baseFontSize: baseFs,
              lineHeight: el.style.lineHeight ?? 1.4,
              padding: el.style.padding ?? 4,
            })
          : baseFs;

      if (isEditing) {
        return (
          <textarea
            autoFocus
            aria-label="Edit slide text"
            value={el.text ?? ''}
            onChange={(e) => onTextChange?.(el.id, e.target.value)}
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              fontFamily: el.style.fontFamily ?? 'DM Sans',
              fontSize: baseFs,
              fontWeight: el.style.fontWeight === 'bold' ? 700 : el.style.fontWeight === 'semibold' ? 600 : 400,
              fontStyle: el.style.fontStyle ?? 'normal',
              color: el.style.color ?? '#0F172A',
              textAlign: el.style.textAlign ?? 'left',
              lineHeight: el.style.lineHeight ?? 1.4,
              padding: el.style.padding ?? 4,
            }}
            className="w-full h-full bg-transparent outline-none resize-none overflow-hidden"
          />
        );
      }
      const paraStates = animState?.paragraphStates;
      const paraLines = paraStates ? getParagraphLines(el.text) : null;
      return (
        <div
          style={{
            fontFamily: el.style.fontFamily ?? 'DM Sans',
            fontSize: effectiveFs,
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
          {paraLines && paraStates
            ? paraLines.map((line, pIdx) => {
                const ps = paraStates[pIdx];
                const isVis = ps ? ps.visible || Boolean(ps.activeClass) : true;
                return (
                  <div
                    key={`${el.id}-p-${pIdx}-${ps?.activeClass ? animationStep : 's'}`}
                    className={ps?.activeClass || undefined}
                    style={{
                      visibility: isVis ? 'visible' : 'hidden',
                      ...(ps?.activeClass
                        ? {
                            ['--wd-anim-dur' as string]: `${ps.activeDurationMs}ms`,
                            ['--wd-anim-delay' as string]: `${ps.activeDelayMs}ms`,
                          }
                        : {}),
                    }}
                  >
                    {line}
                  </div>
                );
              })
            : el.text}
        </div>
      );
    }

    return null;
  };

  return (
    <div
      style={{ width: SLIDE_WIDTH, height: SLIDE_HEIGHT, backgroundColor: bg }}
      className="relative overflow-hidden select-none"
      onPointerDown={(e) => {
        if (!interactive) return;
        onCanvasPointerDown?.(e);
      }}
      onPointerMove={onCanvasPointerMove}
      onPointerLeave={onCanvasPointerLeave}
    >
      {/* Layer 1: Master & Layout non-editable chrome elements */}
      {chromeEls.map((el) => (
        <div
          key={el.id}
          style={{
            position: 'absolute',
            left: el.x,
            top: el.y,
            width: el.w,
            height: el.h,
            transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
            transformOrigin: 'center center',
            opacity: el.style.opacity ?? 1,
            zIndex: 0,
            pointerEvents: 'none',
          }}
        >
          {renderElementVisual(el, false)}
        </div>
      ))}

      {/* Layer 2: Interactive Slide Elements (non-connectors) */}
      {nonConnectors.map((el) => {
        const animState =
          expandedAnims && typeof animationStep === 'number'
            ? getElementRuntimeState(el.id, expandedAnims, animationStep, animateCurrentStep)
            : null;
        if (animState && !animState.visible && !animState.paragraphStates) {
          return null;
        }
        const isSel = interactive && selSet.has(el.id);
        const isPrimarySel = interactive && primaryId === el.id;
        const isEditing = interactive && editingId === el.id;
        const isCropping = interactive && croppingElId === el.id && el.type === 'image';
        const inEditingGroup = Boolean(editingGroupId && el.groupId === editingGroupId);
        const filterStr = computeDropShadowFilter(el);
        const flipScale = [el.style.flipH ? 'scaleX(-1)' : '', el.style.flipV ? 'scaleY(-1)' : '']
          .filter(Boolean)
          .join(' ');
        const transformStr = [el.rotation ? `rotate(${el.rotation}deg)` : '', flipScale]
          .filter(Boolean)
          .join(' ');

        const style: React.CSSProperties = {
          position: 'absolute',
          left: el.x,
          top: el.y,
          width: el.w,
          height: el.h,
          transform: transformStr || undefined,
          transformOrigin: 'center center',
          opacity: el.style.opacity ?? 1,
          zIndex: Math.max(1, el.z),
          cursor: interactive ? (isEditing ? 'text' : isCropping ? 'default' : 'move') : 'default',
          filter: filterStr,
          ...(animState?.activeClass
            ? {
                ['--wd-anim-dur' as string]: `${animState.activeDurationMs}ms`,
                ['--wd-anim-delay' as string]: `${animState.activeDelayMs}ms`,
              }
            : {}),
        };
        const paramHandle = isPrimarySel && !isEditing && !isCropping ? getShapeParamHandle(el) : null;
        const refl = el.style.reflection;

        return (
          <div
            key={animState?.activeKey ? `${el.id}-${animState.activeKey}` : el.id}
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
              if (!isEditing && !isCropping) onPointerDownEl?.(e, el);
            }}
            onDoubleClick={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              if (el.type === 'text') onStartEdit?.(el.id);
              else onDoubleClickEl?.(el);
            }}
            onContextMenu={(e) => {
              if (!interactive) return;
              e.preventDefault();
              e.stopPropagation();
              if (!selSet.has(el.id)) onSelect?.(el.id, false);
              onContextMenuEl?.(e, el);
            }}
            className={[
              animState?.activeClass ?? '',
              isSel
                ? isPrimarySel
                  ? 'ring-2 ring-[#C2591A] ring-offset-0'
                  : 'ring-2 ring-[#C2591A]/75 ring-offset-0'
                : inEditingGroup
                  ? 'outline outline-1 outline-dashed outline-amber-500/70'
                  : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {renderElementVisual(el, interactive, animState)}

            {/* Reflection effect */}
            {refl?.enabled && (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: el.h + refl.distance,
                  left: 0,
                  width: el.w,
                  height: el.h,
                  transform: 'scaleY(-1)',
                  transformOrigin: 'center center',
                  opacity: refl.opacity,
                  pointerEvents: 'none',
                  WebkitMaskImage: `linear-gradient(to top, rgba(0,0,0,0.9) 0%, transparent ${Math.round(refl.size * 100)}%)`,
                  maskImage: `linear-gradient(to top, rgba(0,0,0,0.9) 0%, transparent ${Math.round(refl.size * 100)}%)`,
                  overflow: 'hidden',
                }}
              >
                {renderElementVisual(el, false)}
              </div>
            )}

            {/* Linked Sheet Object badge */}
            {interactive && el.linkedSource && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onRefreshLinked?.(el.id);
                }}
                title={`Linked to ${el.linkedSource.docTitle} — click to check & update`}
                className={`absolute -top-3.5 right-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shadow-xs border z-40 cursor-pointer ${
                  el.linkedSource.status === 'denied' || el.linkedSource.status === 'missing'
                    ? 'bg-red-50 border-red-300 text-red-700'
                    : el.linkedSource.status === 'outdated'
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'bg-white border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                }`}
              >
                {el.linkedSource.status === 'denied' || el.linkedSource.status === 'missing' ? (
                  <><AlertCircle className="w-2.5 h-2.5" /> No access</>
                ) : el.linkedSource.status === 'outdated' ? (
                  <><RefreshCw className="w-2.5 h-2.5" /> Update</>
                ) : (
                  <><RefreshCw className="w-2.5 h-2.5" /> Linked</>
                )}
              </button>
            )}

            {/* Selection resize + rotate + yellow diamond shape-parameter handles */}
            {isPrimarySel && !isEditing && !isCropping && (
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

      {/* Layer 3: Dynamic Smart Magnetic Connectors SVG Overlay */}
      {connectors.length > 0 && (
        <svg
          viewBox={`0 0 ${SLIDE_WIDTH} ${SLIDE_HEIGHT}`}
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{ zIndex: 25 }}
        >
          {connectors.map((el) => {
            const res = resolveConnector(el, allForConnectors);
            const isSel = interactive && selSet.has(el.id);
            const stroke = el.style.stroke ?? themeBundle?.theme.colors?.dark2 ?? '#334155';
            const strokeW = el.style.strokeWidth ?? 2;
            const cfg = el.connector;
            const pts = res.points;
            const startPrev = pts.length > 1 ? pts[1] : res.end;
            const endPrev = pts.length > 1 ? pts[pts.length - 2] : res.start;
            return (
              <g key={el.id} style={{ opacity: el.style.opacity ?? 1, filter: computeDropShadowFilter(el) }}>
                {/* Wide transparent hit target */}
                {interactive && (
                  <path
                    d={res.path}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={Math.max(12, strokeW + 10)}
                    className="pointer-events-auto cursor-pointer"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelect?.(el.id, e.shiftKey);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (!selSet.has(el.id)) onSelect?.(el.id, false);
                      onContextMenuEl?.(e, el);
                    }}
                  />
                )}
                <path
                  d={res.path}
                  fill="none"
                  stroke={isSel ? '#C2591A' : stroke}
                  strokeWidth={isSel ? Math.max(strokeW, 2.5) : strokeW}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {cfg?.startArrow === 'arrow' && (
                  <polygon points={buildArrowheadPoints(startPrev, res.start, 8 + strokeW)} fill={isSel ? '#C2591A' : stroke} />
                )}
                {cfg?.startArrow === 'dot' && (
                  <circle cx={res.start.x} cy={res.start.y} r={3 + strokeW * 0.6} fill={isSel ? '#C2591A' : stroke} />
                )}
                {(cfg?.endArrow ?? 'arrow') === 'arrow' && (
                  <polygon points={buildArrowheadPoints(endPrev, res.end, 8 + strokeW)} fill={isSel ? '#C2591A' : stroke} />
                )}
                {cfg?.endArrow === 'dot' && (
                  <circle cx={res.end.x} cy={res.end.y} r={3 + strokeW * 0.6} fill={isSel ? '#C2591A' : stroke} />
                )}
                {/* Draggable start/end connector handles when selected */}
                {interactive && isSel && (
                  <>
                    <circle
                      cx={res.start.x}
                      cy={res.start.y}
                      r={6}
                      fill="#FFFFFF"
                      stroke="#2563EB"
                      strokeWidth={2}
                      className="pointer-events-auto cursor-grab"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onConnectorHandleStart?.(e, el, 'start');
                      }}
                    />
                    <circle
                      cx={res.end.x}
                      cy={res.end.y}
                      r={6}
                      fill="#FFFFFF"
                      stroke="#2563EB"
                      strokeWidth={2}
                      className="pointer-events-auto cursor-grab"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onConnectorHandleStart?.(e, el, 'end');
                      }}
                    />
                  </>
                )}
              </g>
            );
          })}
        </svg>
      )}

      {/* Layer 4: Magnetic Connection Ports shown when dragging a connector endpoint */}
      {interactive && showPorts && (
        <svg viewBox={`0 0 ${SLIDE_WIDTH} ${SLIDE_HEIGHT}`} className="absolute inset-0 w-full h-full pointer-events-none" style={{ zIndex: 45 }}>
          {nonConnectors.flatMap((el) =>
            getElementPorts(el).map((pt) => {
              const isSnapped = activePortSnap?.elementId === pt.elementId && activePortSnap?.port === pt.port;
              return (
                <circle
                  key={`${pt.elementId}-${pt.port}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={isSnapped ? 7 : 4.5}
                  fill={isSnapped ? '#C2591A' : '#3B82F6'}
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                />
              );
            }),
          )}
        </svg>
      )}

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

      {/* Collaborative fading live pointers overlay */}
      {livePointers && livePointers.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-[60] overflow-hidden">
          {livePointers.map((lp) => (
            <div
              key={lp.id}
              style={{
                transform: `translate(${lp.x}px, ${lp.y}px)`,
                opacity: lp.opacity,
                transition: 'opacity 300ms ease-out',
              }}
              className="absolute top-0 left-0 flex flex-col items-start will-change-transform"
            >
              <svg width="20" height="20" viewBox="0 0 20 20" className="drop-shadow-sm -ml-0.5 -mt-0.5">
                <path
                  d="M2 2 L16 8 L9.5 10.5 L7 17 Z"
                  fill={lp.color}
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </svg>
              <span
                style={{ backgroundColor: lp.color }}
                className="ml-3 -mt-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold text-white shadow-sm whitespace-nowrap"
              >
                {lp.name}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Optional slide number badge */}
      {effectiveShowNum && typeof slideNumber === 'number' && (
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
  const [themeBundle, setThemeBundle] = useState<SlideThemeBundle>(() => buildThemeBundle(SLIDE_THEMES[0].id));
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [selectedElIds, setSelectedElIds] = useState<string[]>([]);
  const selectedElId = selectedElIds.length > 0 ? selectedElIds[selectedElIds.length - 1] : null;
  const setSelectedElId = useCallback((id: string | null) => {
    setSelectedElIds(id ? [id] : []);
  }, []);
  const [editingElId, setEditingElId] = useState<string | null>(null);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [croppingElId, setCroppingElId] = useState<string | null>(null);
  const [isDraggingConnector, setIsDraggingConnector] = useState(false);
  const [activePortSnap, setActivePortSnap] = useState<{ elementId: string; port: PortSide } | null>(null);
  const [rightPanel, setRightPanel] = useState<'design' | 'comments' | 'history' | 'none'>('design');
  const [designTab, setDesignTab] = useState<'theme' | 'background' | 'transition' | 'format'>('theme');
  const [companionTool, setCompanionTool] = useState<CompanionTool | null>(null);
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
  const [connectorMenuOpen, setConnectorMenuOpen] = useState(false);
  const [presentMenuOpen, setPresentMenuOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [mobileEditing, setMobileEditing] = useState(false);
  const [mobileFormatOpen, setMobileFormatOpen] = useState(false);
  const [mobileFormatTab, setMobileFormatTab] = useState<MobileFormatTab>('text');
  const [shareOpen, setShareOpen] = useState(false);
  const [themeBuilderOpen, setThemeBuilderOpen] = useState(false);
  const [importSlidesOpen, setImportSlidesOpen] = useState(false);
  const [smartDiagramOpen, setSmartDiagramOpen] = useState(false);
  const [linkedSheetOpen, setLinkedSheetOpen] = useState(false);
  const [printHandoutOpen, setPrintHandoutOpen] = useState(false);
  const [dragSlideIdx, setDragSlideIdx] = useState<number | null>(null);
  const [dropSlideIdx, setDropSlideIdx] = useState<number | null>(null);
  const [transitionPreviewKey, setTransitionPreviewKey] = useState(0);
  const [motionPreviewActive, setMotionPreviewActive] = useState(false);
  const [motionPreviewStep, setMotionPreviewStep] = useState(0);
  const [motionPreviewTotal, setMotionPreviewTotal] = useState(0);
  const motionPreviewTimersRef = useRef<number[]>([]);
  const [remotePointers, setRemotePointers] = useState<
    { id: string; name: string; color: string; x: number; y: number; ts: number }[]
  >([]);
  const [pointerTick, setPointerTick] = useState(0);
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
    const rawBundle = metaMap.get('themeBundle');
    const rawGuides = metaMap.get('guides') as Partial<SlideGuides> | undefined;
    setSlides(arr);
    const resolvedTid = typeof tid === 'string' ? tid : SLIDE_THEMES[0].id;
    if (typeof tid === 'string') setThemeId(tid);
    setThemeBundle(normalizeThemeBundle(rawBundle, resolvedTid));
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

  const theme = themeBundle.theme ?? getThemeById(themeId);
  const activeSlide = slides[activeSlideIdx] ?? slides[0];
  const selectedEl = activeSlide?.elements.find((el) => el.id === selectedElId) ?? null;
  const resolvedSelectedEl = useMemo(
    () => (selectedEl && activeSlide ? resolveElement(selectedEl, activeSlide, themeBundle) : null),
    [selectedEl, activeSlide, themeBundle],
  );
  const thumbUrls = useSlideThumbnails(slides, theme.background, viewSettings.showSlideNumbers, themeBundle);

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
        ts: Date.now(),
      });
    },
    [session, activeSlide?.id],
  );

  // Subscribe to remote collaborator cursor pointers for Live Pointers overlay
  useEffect(() => {
    const aw = session.provider.awareness;
    const syncPointers = () => {
      const now = Date.now();
      const list: { id: string; name: string; color: string; x: number; y: number; ts: number }[] = [];
      aw.getStates().forEach((st, clientId) => {
        if (clientId === aw.clientID) return;
        const cur = (st as { cursor?: { slideId?: string; x?: number; y?: number; ts?: number }; user?: { name?: string; color?: string } })?.cursor;
        const usr = (st as { user?: { name?: string; color?: string } })?.user;
        if (!cur || !activeSlide || cur.slideId !== activeSlide.id) return;
        if (typeof cur.x !== 'number' || typeof cur.y !== 'number') return;
        const ts = typeof cur.ts === 'number' ? cur.ts : now;
        if (now - ts > 4200) return;
        list.push({
          id: String(clientId),
          name: usr?.name || 'Collaborator',
          color: usr?.color || '#0B57D0',
          x: cur.x,
          y: cur.y,
          ts,
        });
      });
      setRemotePointers(list);
    };
    aw.on('change', syncPointers);
    syncPointers();
    return () => {
      aw.off('change', syncPointers);
    };
  }, [session, activeSlide?.id]);

  // Smooth fade tick when live pointers are present
  useEffect(() => {
    if (remotePointers.length === 0 || viewSettings.livePointers === false) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setRemotePointers((prev) => prev.filter((p) => now - p.ts < 4200));
      setPointerTick((t) => t + 1);
    }, 350);
    return () => window.clearInterval(id);
  }, [remotePointers.length, viewSettings.livePointers]);

  const stopMotionPreview = useCallback(() => {
    for (const tid of motionPreviewTimersRef.current) window.clearTimeout(tid);
    motionPreviewTimersRef.current = [];
    setMotionPreviewActive(false);
    setMotionPreviewStep(0);
    setMotionPreviewTotal(0);
  }, []);

  useEffect(() => stopMotionPreview, [activeSlide?.id, stopMotionPreview]);

  const handleCanvasLivePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (viewSettings.livePointers === false) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const x = ((e.clientX - rect.left) / rect.width) * SLIDE_WIDTH;
      const y = ((e.clientY - rect.top) / rect.height) * SLIDE_HEIGHT;
      emitThrottledPointer(x, y);
    },
    [viewSettings.livePointers, emitThrottledPointer],
  );

  const handleCanvasLivePointerLeave = useCallback(() => {
    session.provider.awareness.setLocalStateField('cursor', null);
  }, [session]);

  const visibleLivePointers = useMemo(() => {
    if (viewSettings.livePointers === false || remotePointers.length === 0) return undefined;
    const now = Date.now();
    void pointerTick;
    return remotePointers
      .map((p) => {
        const age = now - p.ts;
        const opacity = age < 1800 ? 1 : Math.max(0, 1 - (age - 1800) / 2200);
        return { id: p.id, name: p.name, color: p.color, x: p.x, y: p.y, opacity };
      })
      .filter((p) => p.opacity > 0.03);
  }, [viewSettings.livePointers, remotePointers, pointerTick]);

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

  const persistThemeBundle = useCallback(
    (next: SlideThemeBundle) => {
      if (!canEdit) return;
      const metaMap = ydoc.getMap<unknown>('meta');
      ydoc.transact(() => {
        metaMap.set('themeBundle', next);
        metaMap.set('themeId', next.themeId);
      });
      setThemeBundle(next);
      setThemeId(next.themeId);
    },
    [canEdit, ydoc],
  );

  const updateElement = (elId: string, patch: Partial<SlideElement>) => {
    updateSlideAt(activeSlideIdx, (slide) => ({
      ...slide,
      elements: slide.elements.map((el) => (el.id === elId ? applyElementOverridePatch(el, patch) : el)),
    }));
  };

  const replaceElement = (elId: string, nextEl: SlideElement) => {
    updateSlideAt(activeSlideIdx, (slide) => ({
      ...slide,
      elements: slide.elements.map((el) => (el.id === elId ? nextEl : el)),
    }));
  };

  const updateElementStyle = (elId: string, stylePatch: Partial<SlideElement['style']>) => {
    updateSlideAt(activeSlideIdx, (slide) => ({
      ...slide,
      elements: slide.elements.map((el) =>
        el.id === elId
          ? applyElementOverridePatch(el, { style: { ...el.style, ...stylePatch } })
          : el,
      ),
    }));
  };

  const addSlide = (layout: SlideLayoutKind) => {
    if (!canEdit) return;
    setLayoutMenuOpen(false);
    const arr = ydoc.getArray<SlidePage>('slides');
    const newSlide = createSlideFromLayout(layout, themeBundle);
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
      elements: detachConnectorsFromDeleted(s.elements, toRemove),
    }));
    smartDupRef.current = null;
    setSelectedElIds([]);
    setCroppingElId(null);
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

  const handleAlignElement = (pos: AlignMode, target: AlignTarget = 'slide') => {
    if (!canEdit || !activeSlide || selectedElIds.length === 0) return;
    updateSlideAt(activeSlideIdx, (s) => ({
      ...s,
      elements: alignElements(s.elements, selectedElIds, pos, target, SLIDE_WIDTH, SLIDE_HEIGHT),
    }));
  };

  const handleDistributeElements = (axis: 'h' | 'v') => {
    if (!canEdit || !activeSlide || selectedElIds.length < 3) return;
    updateSlideAt(activeSlideIdx, (s) => ({
      ...s,
      elements: distributeElements(s.elements, selectedElIds, axis),
    }));
  };

  const handleCenterOnPage = (axis: 'h' | 'v') => {
    if (!canEdit || !activeSlide || selectedElIds.length === 0) return;
    updateSlideAt(activeSlideIdx, (s) => ({
      ...s,
      elements: centerSelectionOnPage(s.elements, selectedElIds, axis, SLIDE_WIDTH, SLIDE_HEIGHT),
    }));
  };

  const handleGroupSelected = () => {
    if (!canEdit || !activeSlide || selectedElIds.length < 2) return;
    const result = groupElements(activeSlide.elements, selectedElIds);
    updateSlideAt(activeSlideIdx, (s) => ({ ...s, elements: result.elements }));
    setEditingGroupId(null);
    showSnackbar({ message: 'Objects grouped. Double-click to edit inside.', tone: 'info' });
  };

  const handleUngroupSelected = () => {
    if (!canEdit || !activeSlide || selectedElIds.length === 0) return;
    updateSlideAt(activeSlideIdx, (s) => ({
      ...s,
      elements: ungroupElements(s.elements, selectedElIds),
    }));
    setEditingGroupId(null);
  };

  const handleRotateElement = (deltaDeg: number) => {
    if (!canEdit || !selectedEl) return;
    if (deltaDeg === 0) {
      updateElement(selectedEl.id, { rotation: 0 });
    } else {
      updateElement(selectedEl.id, { rotation: ((selectedEl.rotation || 0) + deltaDeg) % 360 });
    }
  };

  const handleAddConnector = (route: ConnectorRoute) => {
    if (!canEdit) return;
    setConnectorMenuOpen(false);
    addElement({
      id: uid('el'),
      type: 'connector',
      x: 240,
      y: 250,
      w: 280,
      h: 40,
      rotation: 0,
      z: 20,
      connector: {
        route,
        start: { x: 260, y: 270 },
        end: { x: 520, y: 270 },
        startArrow: 'none',
        endArrow: 'arrow',
      },
      style: { strokeToken: 'dark2', strokeWidth: 2.5 },
    });
  };

  const handleRefreshLinked = async (elId: string) => {
    if (!activeSlide) return;
    const target = activeSlide.elements.find((e) => e.id === elId);
    if (!target?.linkedSource) return;
    const src = target.linkedSource;
    try {
      const res = await apiFetch(`/api/docs/${encodeURIComponent(src.docId)}/sheet-content`);
      if (res.status === 403) {
        updateElement(elId, { linkedSource: { ...src, status: 'denied' } });
        showSnackbar({ message: `No access to “${src.docTitle}”.`, tone: 'error' });
        return;
      }
      if (!res.ok) {
        updateElement(elId, { linkedSource: { ...src, status: 'missing' } });
        showSnackbar({ message: `Source “${src.docTitle}” could not be found.`, tone: 'error' });
        return;
      }
      const data = (await res.json()) as {
        title: string;
        updatedAt: number;
        sheets: { id: string; name: string }[];
        charts: SheetChart[];
        cellsBySheet: Record<string, Record<string, string>>;
      };
      if (src.kind === 'chart' && src.chartId) {
        const chart = data.charts.find((c) => c.id === src.chartId);
        if (!chart) {
          updateElement(elId, { linkedSource: { ...src, status: 'missing' } });
          showSnackbar({ message: 'Source chart was removed.', tone: 'error' });
          return;
        }
        const sheetName = data.sheets.find((s) => s.id === chart.sheetId)?.name ?? src.sheetName;
        const series = extractChartSeries(chart, sheetName, data.cellsBySheet);
        const nextChart: SlideChartData = {
          title: chart.title,
          type: (chart.type as ChartType) || 'bar',
          series,
          color: chart.color || target.chartData?.color,
        };
        updateElement(elId, {
          chartData: nextChart,
          linkedSource: {
            ...src,
            docTitle: data.title,
            lastSyncedAt: Date.now(),
            sourceUpdatedAt: data.updatedAt,
            status: 'synced',
          },
        });
        showSnackbar({ message: 'Linked chart updated.', tone: 'info' });
        return;
      }
      if (src.kind === 'table' && src.range) {
        const parsed = parseRange(src.range);
        if (!parsed) return;
        const sheetName = data.sheets.find((s) => s.id === src.sheetId)?.name ?? src.sheetName;
        const engine = new FormulaEngine({ sheets: data.cellsBySheet, defaultSheetName: sheetName });
        const rows: string[][] = [];
        for (let r = parsed.r1; r <= Math.min(parsed.r1 + 11, parsed.r2); r++) {
          const row: string[] = [];
          for (let c = parsed.c1; c <= Math.min(parsed.c1 + 7, parsed.c2); c++) {
            row.push(formatCellValue(engine.evaluateCell(sheetName, r, c), 'general'));
          }
          rows.push(row);
        }
        updateElement(elId, {
          tableData: rows,
          linkedSource: {
            ...src,
            docTitle: data.title,
            lastSyncedAt: Date.now(),
            sourceUpdatedAt: data.updatedAt,
            status: 'synced',
          },
        });
        showSnackbar({ message: 'Linked table updated.', tone: 'info' });
      }
    } catch {
      updateElement(elId, { linkedSource: { ...src, status: 'missing' } });
      showSnackbar({ message: 'Failed to refresh linked object.', tone: 'error' });
    }
  };

  const handleExportRaster = async (format: 'png' | 'jpg') => {
    if (!activeSlide) return;
    try {
      await exportSlideRaster(meta.title, activeSlide, theme, activeSlideIdx, format, themeBundle);
    } catch {
      showSnackbar({ message: `Could not export slide as .${format}.`, tone: 'error' });
    }
  };

  const handleAddTextBox = (variant: 'body' | 'wordart' = 'body') => {
    if (!canEdit) return;
    if (variant === 'wordart') {
      addElement({
        id: uid('el'),
        type: 'wordart',
        x: 200,
        y: 190,
        w: 560,
        h: 110,
        rotation: 0,
        z: 10,
        text: 'WordArt',
        style: {
          fontSlot: 'major',
          fontSize: 64,
          fontWeight: 'bold',
          gradientFrom: themeBundle.theme.colors?.accent1 ?? theme.accent,
          gradientTo: themeBundle.theme.colors?.accent2 ?? '#0F9D58',
          textStroke: themeBundle.theme.colors?.dark1 ?? '#1E293B',
          textStrokeWidth: 2,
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
        style: { fontSlot: 'minor', fontSize: 22, colorToken: 'dark1', padding: 8 },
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
    updateSlideAt(idx, (s) => applyLayoutPreservingContent(s, layout, themeBundle));
    setSelectedElId(null);
  };

  const applyLayoutById = (idx: number, layoutId: string) => {
    if (!canEdit || !slides[idx]) return;
    updateSlideAt(idx, (s) => applyLayoutPreservingContent(s, layoutId, themeBundle));
    setSelectedElId(null);
  };

  const applyTheme = (nextThemeId: string) => {
    if (!canEdit) return;
    const next = switchBundlePreset(themeBundle, nextThemeId, true);
    persistThemeBundle(next);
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

  const handleAddAnimation = (elementId: string) => {
    if (!canEdit || !activeSlide) return;
    const nextAnim: SlideObjectAnimation = {
      id: uid('anim'),
      elementId,
      effect: 'fade-in',
      trigger: (activeSlide.animations?.length ?? 0) === 0 ? 'on-click' : 'after-previous',
      durationMs: 500,
    };
    updateSlideAt(activeSlideIdx, (s) => ({
      ...s,
      animations: [...(s.animations ?? []), nextAnim],
    }));
  };

  const handleUpdateAnimation = (animId: string, patch: Partial<SlideObjectAnimation>) => {
    if (!canEdit || !activeSlide) return;
    updateSlideAt(activeSlideIdx, (s) => ({
      ...s,
      animations: (s.animations ?? []).map((a) => (a.id === animId ? { ...a, ...patch } : a)),
    }));
  };

  const handleDeleteAnimation = (animId: string) => {
    if (!canEdit || !activeSlide) return;
    updateSlideAt(activeSlideIdx, (s) => ({
      ...s,
      animations: (s.animations ?? []).filter((a) => a.id !== animId),
    }));
  };

  const handleReorderAnimation = (fromIdx: number, toIdx: number) => {
    if (!canEdit || !activeSlide) return;
    updateSlideAt(activeSlideIdx, (s) => {
      const list = [...(s.animations ?? [])];
      if (toIdx < 0 || toIdx >= list.length) return s;
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      return { ...s, animations: list };
    });
  };

  const handlePlayMotionPreview = () => {
    if (!activeSlide) return;
    stopMotionPreview();
    setTransitionPreviewKey((k) => k + 1);
    const { steps, totalClickSteps } = buildAnimationSteps(activeSlide.animations, activeSlide.elements);
    if (steps.length === 0) return;

    setMotionPreviewActive(true);
    setMotionPreviewStep(0);
    setMotionPreviewTotal(totalClickSteps);

    const trDelay = (activeSlide.transition?.kind ?? 'none') !== 'none'
      ? Math.min(900, activeSlide.transition?.durationMs ?? 450)
      : 120;
    let cursorMs = trDelay;

    for (let step = 1; step <= totalClickSteps; step++) {
      const groupItems = steps.filter((s) => s.clickStep === step);
      const groupEnd = groupItems.reduce((acc, s) => Math.max(acc, s.delayMs + s.durationMs), 350);
      const fireAt = cursorMs;
      const tid = window.setTimeout(() => {
        setMotionPreviewStep(step);
      }, fireAt);
      motionPreviewTimersRef.current.push(tid);
      cursorMs += groupEnd + 320;
    }

    const doneTid = window.setTimeout(() => {
      setMotionPreviewActive(false);
    }, cursorMs + 450);
    motionPreviewTimersRef.current.push(doneTid);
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
      setCroppingElId((cur) => (cur && cur !== id ? null : cur));
      const slideEls = activeSlide?.elements ?? [];
      if (editingGroupId) {
        const clicked = slideEls.find((e) => e.id === id);
        if (!clicked || clicked.groupId !== editingGroupId) {
          setEditingGroupId(null);
        }
      }
      if (additive) {
        setSelectedElIds((prev) =>
          prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
        );
        smartDupRef.current = null;
      } else {
        const expanded = expandGroupSelection(slideEls, [id], Boolean(editingGroupId));
        setSelectedElIds((prev) =>
          prev.length > 1 && expanded.every((x) => prev.includes(x)) && prev.includes(id) ? prev : expanded,
        );
        smartDupRef.current = reconcileSmartDuplicateSelection(smartDupRef.current, id);
      }
    },
    [activeSlide?.elements, editingGroupId],
  );

  const handleDoubleClickEl = useCallback(
    (el: SlideElement) => {
      if (!canEdit) return;
      if (el.type === 'image') {
        setCroppingElId(el.id);
        setEditingGroupId(null);
        return;
      }
      if (el.groupId) {
        setEditingGroupId(el.groupId);
        setSelectedElIds([el.id]);
      }
    },
    [canEdit],
  );

  const handleTextChange = (id: string, text: string) => {
    if (!activeSlide) return;
    const raw = activeSlide.elements.find((e) => e.id === id);
    if (!raw) return;
    const resolved = resolveElement(raw, activeSlide, themeBundle);
    if (resolved.style.autofit === 'resize') {
      const nextH = Math.max(
        36,
        Math.round(
          estimateWrappedTextHeight(
            text,
            resolved.w,
            resolved.style.fontSize ?? 20,
            resolved.style.lineHeight ?? 1.4,
            resolved.style.padding ?? 4,
          ),
        ),
      );
      updateElement(id, { text, h: nextH });
    } else {
      updateElement(id, { text });
    }
  };

  const handleConnectorHandleStart = (e: React.PointerEvent, el: SlideElement, end: 'start' | 'end') => {
    if (!canEdit || !activeSlide || !el.connector) return;
    const scale = viewSettings.zoom === 'fit' ? canvasScale : viewSettings.zoom / 100;
    const stageEl = e.currentTarget.closest('[data-testid="slides-canvas"]')?.querySelector('.relative.overflow-hidden.select-none') as HTMLElement | null;
    const rect = stageEl?.getBoundingClientRect();
    if (!rect) return;

    setIsDraggingConnector(true);
    const exclude = new Set([el.id]);

    const onMove = (ev: PointerEvent) => {
      const pt = {
        x: Math.max(0, Math.min(SLIDE_WIDTH, (ev.clientX - rect.left) / scale)),
        y: Math.max(0, Math.min(SLIDE_HEIGHT, (ev.clientY - rect.top) / scale)),
      };
      const snap = findNearestPort(pt, activeSlide.elements, exclude, 26);
      setActivePortSnap(snap ? { elementId: snap.elementId, port: snap.port } : null);
      const nextEp = snap
        ? { elementId: snap.elementId, port: snap.port }
        : { x: Math.round(pt.x), y: Math.round(pt.y) };
      updateElement(el.id, {
        connector: {
          ...el.connector!,
          [end]: nextEp,
        },
      });
    };

    const onUp = () => {
      setIsDraggingConnector(false);
      setActivePortSnap(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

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
      if (e.key === 'Escape') {
        if (croppingElId) { setCroppingElId(null); return; }
        if (editingGroupId) { setEditingGroupId(null); return; }
        if (editingElId) { setEditingElId(null); return; }
      }
      if (mod && e.altKey && e.key.toLowerCase() === 'g' && canEdit && !inInput) {
        e.preventDefault();
        if (e.shiftKey) handleUngroupSelected();
        else handleGroupSelected();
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
        selectedCount: selectedElIds.length,
        theme,
        themeId,
        themeBundle,
        settings: viewSettings,
        t,
        onNavigate,
        onUpdateSettings: updateViewSettings,
        onOpenDialog: setActiveDialog,
        onOpenComments: () => toggleRightPanel('comments'),
        onOpenDesignTab: openDesignTab,
        onOpenImageUpload: () => imageInputRef.current?.click(),
        onOpenThemeBuilder: () => setThemeBuilderOpen(true),
        onOpenImportSlides: () => setImportSlidesOpen(true),
        onOpenSmartDiagram: () => setSmartDiagramOpen(true),
        onOpenLinkedSheet: () => setLinkedSheetOpen(true),
        onOpenPrintHandout: () => setPrintHandoutOpen(true),
        onExportRaster: handleExportRaster,
        onDuplicate: () => (selectedEl ? duplicateSelectedElement() : duplicateSlide(activeSlideIdx)),
        onDeleteSelected: deleteSelectedElement,
        onAddSlide: addSlide,
        onDuplicateSlide: duplicateSlide,
        onDeleteSlide: deleteSlide,
        onToggleSkipSlide: toggleSkipSlide,
        onReorderSlide: reorderSlide,
        onApplyLayout: applyLayoutToSlide,
        onApplyLayoutById: applyLayoutById,
        onApplyTheme: applyTheme,
        onSetTransition: setSlideTransition,
        onAddTextBox: handleAddTextBox,
        onAddShape: handleAddShape,
        onAddLine: handleAddLine,
        onAddConnector: handleAddConnector,
        onUpdateElementStyle: (patch) => selectedEl && updateElementStyle(selectedEl.id, patch),
        onTransformElementText: handleTransformElementText,
        onClearFormatting: handleClearFormatting,
        onShiftZ: shiftZOrder,
        onAlignElement: handleAlignElement,
        onDistributeElements: handleDistributeElements,
        onCenterOnPage: handleCenterOnPage,
        onGroupSelected: handleGroupSelected,
        onUngroupSelected: handleUngroupSelected,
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
      selectedElIds,
      theme,
      themeId,
      themeBundle,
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

      <div className="relative">
        <button
          type="button"
          disabled={!canEdit}
          onClick={() => setConnectorMenuOpen((v) => !v)}
          aria-label="Insert connector"
          title="Magnetic connector"
          className="p-1.5 rounded-full text-[#444746] hover:bg-[#EAE1D4] disabled:opacity-35"
        >
          <GitBranch className="w-4 h-4" />
        </button>
        {connectorMenuOpen && (
          <div className="absolute left-0 top-full mt-1 w-44 bg-white border border-[#E1E3E1] rounded-xl shadow-[0_8px_24px_rgba(31,31,31,0.14)] py-1.5 z-50">
            {([['straight', 'Straight connector'], ['elbow', 'Elbow connector'], ['curved', 'Curved connector']] as [ConnectorRoute, string][]).map(([route, label]) => (
              <button
                key={route}
                type="button"
                onClick={() => handleAddConnector(route)}
                className="w-full text-left px-3.5 py-1.5 text-xs text-[#1F1F1F] hover:bg-[#F6F2EC]"
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <button
        type="button"
        disabled={!canEdit}
        onClick={() => setSmartDiagramOpen(true)}
        aria-label="Insert smart diagram"
        title="Smart diagram (Timeline, Hierarchy, Process, Cycle)"
        className="p-1.5 rounded-full text-[#444746] hover:bg-[#EAE1D4] disabled:opacity-35"
      >
        <Workflow className="w-4 h-4" />
      </button>
      <button
        type="button"
        disabled={!canEdit}
        onClick={() => setLinkedSheetOpen(true)}
        aria-label="Link chart or table from Sheets"
        title="Link chart / table from Sheets"
        className="p-1.5 rounded-full text-[#444746] hover:bg-[#EAE1D4] disabled:opacity-35"
      >
        <Link2 className="w-4 h-4" />
      </button>

      <div className="w-px h-5 bg-[#DDD4C7] mx-1 shrink-0" />
      <button
        type="button"
        onClick={() => setThemeBuilderOpen(true)}
        aria-label="Theme builder"
        title="Theme builder (Master & Layouts)"
        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-full text-[#444746] hover:bg-[#EAE1D4] whitespace-nowrap"
      >
        <Brush className="w-3.5 h-3.5" />
        <span className="hidden xl:inline">Builder</span>
      </button>
      <button
        type="button"
        onClick={() => setPrintHandoutOpen(true)}
        aria-label="Print handouts"
        title="Print handouts preview"
        className="p-1.5 rounded-full text-[#444746] hover:bg-[#EAE1D4]"
      >
        <Printer className="w-4 h-4" />
      </button>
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
        <span>Motion</span>
      </button>
      <button
        type="button"
        onClick={() => updateViewSettings({ livePointers: viewSettings.livePointers === false })}
        title={viewSettings.livePointers === false ? 'Show collaborator live pointers' : 'Hide collaborator live pointers'}
        aria-label="Toggle live pointers"
        className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-full whitespace-nowrap ${
          viewSettings.livePointers !== false ? 'bg-[#E8F0FE] text-[#0B57D0]' : 'text-[#444746] hover:bg-[#EAE1D4]'
        }`}
      >
        <MousePointer2 className="w-3.5 h-3.5" />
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
      ? getTransitionCssClass(activeTransition.kind)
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
      mobileEditing={mobileEditing}
      onMobileEditingChange={(editing) => {
        setMobileEditing(editing);
        if (!editing) setMobileFormatOpen(false);
      }}
      hideDesktopToolbarOnMobile
      mobileAccessoryBar={
        <MobileAccessoryBar
          accentColor="#C2591A"
          onDone={() => {
            setMobileFormatOpen(false);
            setMobileEditing(false);
            (document.activeElement as HTMLElement | null)?.blur?.();
          }}
          onUndo={() => undoManagerRef.current?.undo()}
          onRedo={() => undoManagerRef.current?.redo()}
          isBold={selectedEl?.style.fontWeight === 'bold'}
          isItalic={selectedEl?.style.fontStyle === 'italic'}
          onBold={() => {
            if (!selectedEl) return;
            updateElementStyle(selectedEl.id, {
              fontWeight: selectedEl.style.fontWeight === 'bold' ? 'normal' : 'bold',
            });
          }}
          onItalic={() => {
            if (!selectedEl) return;
            updateElementStyle(selectedEl.id, {
              fontStyle: selectedEl.style.fontStyle === 'italic' ? 'normal' : 'italic',
            });
          }}
          onColor={() => {
            setMobileFormatTab(selectedEl?.type === 'text' ? 'text' : 'secondary');
            setMobileFormatOpen(true);
          }}
          onAlign={() => {
            if (!selectedEl) return;
            const next =
              selectedEl.style.textAlign === 'center'
                ? 'right'
                : selectedEl.style.textAlign === 'right'
                  ? 'left'
                  : 'center';
            updateElementStyle(selectedEl.id, { textAlign: next });
          }}
          onInsert={() => {
            setMobileFormatTab('secondary');
            setMobileFormatOpen(true);
          }}
          onOpenFormatSheet={() => setMobileFormatOpen((v) => !v)}
          formatSheetOpen={mobileFormatOpen}
          extraActions={[
            {
              id: 'new-slide',
              label: t('slidesNewSlide'),
              icon: <Plus className="w-[18px] h-[18px]" />,
              disabled: !canEdit,
              onClick: () => addSlide('title-body'),
            },
          ]}
        />
      }
      mobileFormatSheet={
        <MobileFormatSheet
          open={mobileFormatOpen}
          onClose={() => setMobileFormatOpen(false)}
          accentColor="#C2591A"
          textTabLabel="Text"
          secondaryTabLabel="Shape"
          activeTab={mobileFormatTab}
          onTabChange={setMobileFormatTab}
          textContent={
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={!selectedEl}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => selectedEl && updateElementStyle(selectedEl.id, { fontWeight: selectedEl.style.fontWeight === 'bold' ? 'normal' : 'bold' })}
                  className={`h-11 rounded-xl border text-sm font-bold disabled:opacity-40 cursor-pointer ${
                    selectedEl?.style.fontWeight === 'bold'
                      ? 'bg-[#FEEFC3] border-[#C2591A]/30 text-[#C2591A]'
                      : 'bg-slate-50 border-slate-200 text-[#1F1F1F]'
                  }`}
                >
                  B
                </button>
                <button
                  type="button"
                  disabled={!selectedEl}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => selectedEl && updateElementStyle(selectedEl.id, { fontStyle: selectedEl.style.fontStyle === 'italic' ? 'normal' : 'italic' })}
                  className={`h-11 rounded-xl border text-sm italic disabled:opacity-40 cursor-pointer ${
                    selectedEl?.style.fontStyle === 'italic'
                      ? 'bg-[#FEEFC3] border-[#C2591A]/30 text-[#C2591A]'
                      : 'bg-slate-50 border-slate-200 text-[#1F1F1F]'
                  }`}
                >
                  I
                </button>
                <button
                  type="button"
                  disabled={!selectedEl}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => selectedEl && updateElementStyle(selectedEl.id, { textAlign: selectedEl.style.textAlign === 'center' ? 'left' : 'center' })}
                  className="h-11 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium disabled:opacity-40 cursor-pointer"
                >
                  Center
                </button>
              </div>
              <div>
                <p className="text-xs font-medium text-[#5F6368] mb-2">Text color</p>
                <div className="flex flex-wrap gap-2">
                  {['#1F1F1F', '#FFFFFF', '#C2591A', '#0B57D0', '#137333', '#C5221F'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      disabled={!selectedEl}
                      aria-label={`Color ${c}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => selectedEl && updateElementStyle(selectedEl.id, { color: c })}
                      style={{ backgroundColor: c }}
                      className="w-9 h-9 rounded-full border border-slate-300 shadow-sm disabled:opacity-40 cursor-pointer"
                    />
                  ))}
                </div>
              </div>
            </div>
          }
          secondaryContent={
            <div className="space-y-4">
              <div>
                <p className="text-xs font-medium text-[#5F6368] mb-2">Insert on slide</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!canEdit}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => addElement({ id: uid('el'), type: 'text', x: 120, y: 120, w: 360, h: 72, rotation: 0, z: 10, text: 'Tap to edit text', style: { fontSize: 24, color: theme.text, fontFamily: theme.bodyFont } })}
                    className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Type className="w-4 h-4" /> Text box
                  </button>
                  <button
                    type="button"
                    disabled={!canEdit}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => addElement({ id: uid('el'), type: 'shape', shape: 'rounded', x: 200, y: 140, w: 200, h: 120, rotation: 0, z: 8, style: { fill: theme.accent, opacity: 0.9 } })}
                    className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Square className="w-4 h-4" /> Shape
                  </button>
                  <button
                    type="button"
                    disabled={!canEdit}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => addSlide('title-body')}
                    className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" /> New slide
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => { setMobileFormatOpen(false); setCompanionTool(null); setRightPanel('design'); setDesignTab('transition'); }}
                    className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" /> Transition
                  </button>
                </div>
              </div>
              {selectedEl && (
                <div>
                  <p className="text-xs font-medium text-[#5F6368] mb-2">Shape fill</p>
                  <div className="flex flex-wrap gap-2">
                    {[theme.accent, '#0B57D0', '#137333', '#C5221F', '#FEF7E0', '#1F1F1F', '#FFFFFF'].map((fill) => (
                      <button
                        key={fill}
                        type="button"
                        aria-label={`Fill ${fill}`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => updateElementStyle(selectedEl.id, { fill })}
                        style={{ backgroundColor: fill }}
                        className="w-9 h-9 rounded-full border border-slate-300 shadow-sm cursor-pointer"
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          }
        />
      }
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
            setEditingGroupId(null);
            setCroppingElId(null);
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
                      themeBundle={themeBundle}
                      interactive={canEdit}
                      selectedId={selectedElId}
                      selectedIds={selectedElIds}
                      editingId={editingElId}
                      editingGroupId={editingGroupId}
                      croppingElId={croppingElId}
                      showPorts={isDraggingConnector}
                      activePortSnap={activePortSnap}
                      onSelect={handleSelectElement}
                      onStartEdit={(id) => setEditingElId(id)}
                      onDoubleClickEl={handleDoubleClickEl}
                      onTextChange={handleTextChange}
                      onTableCellChange={handleTableCellChange}
                      onCropChange={(id, crop) => updateElement(id, { crop })}
                      onCropDone={() => setCroppingElId(null)}
                      onPointerDownEl={handleDragEl}
                      onResizeStart={handleResizeEl}
                      onRotateStart={handleRotateEl}
                      onShapeParamStart={handleShapeParamStart}
                      onConnectorHandleStart={handleConnectorHandleStart}
                      onRefreshLinked={(id) => void handleRefreshLinked(id)}
                      onCanvasPointerDown={handleCanvasMarqueeStart}
                      onCanvasPointerMove={handleCanvasLivePointerMove}
                      onCanvasPointerLeave={handleCanvasLivePointerLeave}
                      onContextMenuEl={(e) => setElCtxMenu({ open: true, x: e.clientX, y: e.clientY })}
                      elNodeRefs={elNodeRefs}
                      snapOverlayRef={snapOverlayRef}
                      marqueeRef={marqueeRef}
                      rulerGuides={rulerGuides}
                      showGuides={viewSettings.showGuides}
                      slideNumber={activeSlideIdx + 1}
                      showSlideNumber={viewSettings.showSlideNumbers}
                      animationStep={motionPreviewActive ? motionPreviewStep : undefined}
                      animateCurrentStep={motionPreviewActive}
                      livePointers={visibleLivePointers}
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

      {/* Hidden print-only full deck view for PDF export (skipped when PrintHandoutModal is open) */}
      {!printHandoutOpen && (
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
                <SlideSurface slide={s} themeBackground={theme.background} themeBundle={themeBundle} />
              )}
            </div>
          ))}
        </div>
      )}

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
              <MotionSidebar
                transitionKind={activeTransition.kind}
                transitionDurationMs={activeTransition.durationMs}
                animations={activeSlide.animations ?? []}
                elements={activeSlide.elements}
                selectedElementId={selectedElId}
                canEdit={canEdit}
                isPreviewPlaying={motionPreviewActive}
                previewStep={motionPreviewStep}
                totalPreviewSteps={motionPreviewTotal}
                onSetTransition={setSlideTransition}
                onApplyTransitionAll={applyTransitionToAll}
                onAddAnimation={handleAddAnimation}
                onUpdateAnimation={handleUpdateAnimation}
                onDeleteAnimation={handleDeleteAnimation}
                onReorderAnimation={handleReorderAnimation}
                onPlayPreview={handlePlayMotionPreview}
                onStopPreview={stopMotionPreview}
                onSelectElement={(id) => {
                  setSelectedElId(id);
                  setSelectedElIds([id]);
                }}
              />
            )}

            {designTab === 'format' && (
              !selectedEl || !resolvedSelectedEl ? (
                <p className="text-xs text-[#5F6368] leading-relaxed">
                  Click any text box, shape, connector, image, chart, or table on the slide to adjust size, rotation, position, text fitting, drop shadow, reflection, crop, and theme tokens.
                </p>
              ) : (
                <FormatOptionsSidebar
                  element={selectedEl}
                  resolvedElement={resolvedSelectedEl}
                  themeBundle={themeBundle}
                  croppingElId={croppingElId}
                  onUpdateElement={(patch) => updateElement(selectedEl.id, patch)}
                  onUpdateStyle={(patch) => updateElementStyle(selectedEl.id, patch)}
                  onReplaceElement={(nextEl) => replaceElement(selectedEl.id, nextEl)}
                  onToggleCropMode={setCroppingElId}
                  onRefreshLinked={(id) => void handleRefreshLinked(id)}
                />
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

      <ThemeBuilderModal
        open={themeBuilderOpen}
        bundle={themeBundle}
        onApply={(next) => persistThemeBundle(next)}
        onClose={() => setThemeBuilderOpen(false)}
      />

      <ImportSlidesModal
        open={importSlidesOpen}
        currentDocId={docId}
        currentBundle={themeBundle}
        onImport={(importedSlides) => {
          if (!canEdit || importedSlides.length === 0) return;
          const arr = ydoc.getArray<SlidePage>('slides');
          const insertIdx = Math.min(arr.length, activeSlideIdx + 1);
          arr.insert(insertIdx, importedSlides);
          setActiveSlideIdx(insertIdx);
          showSnackbar({ message: `Imported ${importedSlides.length} slide${importedSlides.length === 1 ? '' : 's'}.`, tone: 'info' });
        }}
        onClose={() => setImportSlidesOpen(false)}
      />

      <SmartDiagramModal
        open={smartDiagramOpen}
        bundle={themeBundle}
        onInsert={(els) => {
          if (!canEdit || els.length === 0) return;
          updateSlideAt(activeSlideIdx, (s) => {
            const topZ = Math.max(...s.elements.map((e) => e.z), 0) + 1;
            const shifted = els.map((el, i) => ({ ...el, z: topZ + i }));
            return { ...s, elements: [...s.elements, ...shifted] };
          });
          setSelectedElIds(els.map((e) => e.id));
          showSnackbar({ message: 'Inserted smart diagram.', tone: 'info' });
        }}
        onClose={() => setSmartDiagramOpen(false)}
      />

      <LinkedSheetModal
        open={linkedSheetOpen}
        bundle={themeBundle}
        nextZ={activeSlide ? Math.max(...activeSlide.elements.map((e) => e.z), 0) + 1 : 10}
        onInsert={(el) => {
          addElement(el);
          showSnackbar({ message: `Inserted linked ${el.linkedSource?.kind ?? 'object'}.`, tone: 'info' });
        }}
        onClose={() => setLinkedSheetOpen(false)}
      />

      <PrintHandoutModal
        open={printHandoutOpen}
        title={meta.title}
        slides={slides}
        theme={theme}
        themeBundle={themeBundle}
        onClose={() => setPrintHandoutOpen(false)}
      />
    </EditorShell>
  );
}
