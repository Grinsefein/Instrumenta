import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Crop,
  FlipHorizontal2,
  FlipVertical2,
  Link2,
  Lock,
  RefreshCw,
  RotateCcw,
  Unlink,
  Unlock,
} from 'lucide-react';
import type {
  ConnectorArrow,
  ConnectorRoute,
  CropMaskShape,
  SlideElement,
  SlideThemeBundle,
  TextAutofitMode,
  ThemeColorToken,
} from '../../lib/types';
import { CROP_MASK_OPTIONS, normalizeCrop } from '../../lib/slides/cropMask';
import { DEFAULT_FONT_CHOICES, THEME_COLOR_TOKENS, resetElementToLayout } from '../../lib/slides/themeCascade';

interface FormatOptionsSidebarProps {
  element: SlideElement;
  resolvedElement: SlideElement;
  themeBundle: SlideThemeBundle;
  croppingElId: string | null;
  onUpdateElement: (patch: Partial<SlideElement>) => void;
  onUpdateStyle: (patch: Partial<SlideElement['style']>) => void;
  onReplaceElement: (next: SlideElement) => void;
  onToggleCropMode: (id: string | null) => void;
  onRefreshLinked?: (id: string) => void;
}

function AccordionSection({
  title,
  defaultOpen = false,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-3 py-2 flex items-center justify-between text-xs font-semibold text-slate-800 hover:bg-slate-50"
      >
        <span>{title}</span>
        {open ? <ChevronDown className="w-3.5 h-3.5 text-slate-400" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
      </button>
      {open && <div className="px-3 pb-3 pt-1 space-y-2.5 border-t border-slate-100">{children}</div>}
    </div>
  );
}

function ThemeTokenSwatches({
  bundle,
  selectedToken,
  rawHex,
  onPickToken,
  onPickRaw,
}: {
  bundle: SlideThemeBundle;
  selectedToken?: ThemeColorToken;
  rawHex?: string;
  onPickToken: (token: ThemeColorToken) => void;
  onPickRaw: (hex: string) => void;
}) {
  const colors = bundle.theme.colors;
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-5 gap-1">
        {THEME_COLOR_TOKENS.map(({ token, label }) => {
          const hex = colors?.[token] ?? '#94A3B8';
          const isSelected = !rawHex && selectedToken === token;
          return (
            <button
              key={token}
              type="button"
              title={`${label} (theme token)`}
              onClick={() => onPickToken(token)}
              className={`h-6 rounded border transition-transform ${
                isSelected ? 'ring-2 ring-[#C2591A] border-[#C2591A] scale-105' : 'border-slate-300'
              }`}
              style={{ backgroundColor: hex }}
            />
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] text-slate-500">Custom color</span>
        <input
          type="color"
          value={rawHex || (selectedToken ? colors?.[selectedToken] : undefined) || '#1E293B'}
          onChange={(e) => onPickRaw(e.target.value)}
          className="w-7 h-5 rounded border border-slate-200 cursor-pointer bg-white"
        />
      </div>
    </div>
  );
}

export function FormatOptionsSidebar({
  element,
  resolvedElement,
  themeBundle,
  croppingElId,
  onUpdateElement,
  onUpdateStyle,
  onReplaceElement,
  onToggleCropMode,
  onRefreshLinked,
}: FormatOptionsSidebarProps) {
  const st = resolvedElement.style;
  const rawSt = element.style;
  const ds = st.dropShadow ?? {
    enabled: Boolean(st.shadow),
    color: '#000000',
    opacity: 0.28,
    angle: 90,
    distance: 6,
    blur: 10,
  };
  const refl = st.reflection ?? {
    enabled: false,
    opacity: 0.32,
    distance: 4,
    size: 0.38,
  };
  const crop = normalizeCrop(element.crop);
  const lockAspect = Boolean(st.lockAspect);
  const ratio = resolvedElement.h > 0 ? resolvedElement.w / resolvedElement.h : 1;

  const updateW = (nextW: number) => {
    const w = Math.max(12, Math.round(nextW));
    if (lockAspect && ratio > 0) {
      onUpdateElement({ w, h: Math.max(12, Math.round(w / ratio)) });
    } else {
      onUpdateElement({ w });
    }
  };

  const updateH = (nextH: number) => {
    const h = Math.max(12, Math.round(nextH));
    if (lockAspect && ratio > 0) {
      onUpdateElement({ h, w: Math.max(12, Math.round(h * ratio)) });
    } else {
      onUpdateElement({ h });
    }
  };

  const overriddenCount = element.overriddenFields?.length ?? 0;

  return (
    <div className="space-y-2.5 text-xs">
      {/* Placeholder cascade indicator */}
      {element.placeholderId && (
        <div className="rounded-xl border border-amber-200 bg-[#FEEFC3]/45 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#8F3E0D] text-[11px]">Linked to layout</span>
            <span className="text-[10px] text-[#8F3E0D]/80 tabular-nums">
              {overriddenCount > 0 ? `${overriddenCount} override${overriddenCount === 1 ? '' : 's'}` : 'Inheriting all'}
            </span>
          </div>
          <p className="text-[10px] text-slate-600 leading-snug">
            Theme font and color changes flow into this placeholder automatically until overridden.
          </p>
          {overriddenCount > 0 && (
            <button
              type="button"
              onClick={() => onReplaceElement(resetElementToLayout(element))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-amber-300 text-[10px] font-semibold text-[#8F3E0D] hover:bg-amber-50"
            >
              <RotateCcw className="w-3 h-3" /> Reset to layout
            </button>
          )}
        </div>
      )}

      {/* Linked Sheets Object */}
      {element.linkedSource && (
        <AccordionSection title="Linked object" defaultOpen>
          <div className="space-y-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 font-medium text-slate-700 truncate">
                <Link2 className="w-3.5 h-3.5 text-[#0F9D58] shrink-0" />
                <span className="truncate">{element.linkedSource.docTitle}</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                  element.linkedSource.status === 'denied' || element.linkedSource.status === 'missing'
                    ? 'bg-red-100 text-red-700'
                    : element.linkedSource.status === 'outdated'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                {element.linkedSource.status ?? 'synced'}
              </span>
            </div>
            <div className="text-[10px] text-slate-500">
              {element.linkedSource.sheetName}
              {element.linkedSource.range ? ` · ${element.linkedSource.range}` : ''}
            </div>
            <div className="flex items-center gap-1.5">
              {onRefreshLinked && (
                <button
                  type="button"
                  onClick={() => onRefreshLinked(element.id)}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F6F2EC] hover:bg-[#FEEFC3] text-[#8F3E0D] text-[11px] font-medium"
                >
                  <RefreshCw className="w-3 h-3" /> Update / Check
                </button>
              )}
              <button
                type="button"
                onClick={() => onUpdateElement({ linkedSource: undefined })}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 text-[11px]"
              >
                <Unlink className="w-3 h-3" /> Unlink
              </button>
            </div>
          </div>
        </AccordionSection>
      )}

      {/* Size & Rotation */}
      <AccordionSection title="Size & Rotation" defaultOpen>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-[10px] text-slate-500 block mb-0.5">Width (px)</span>
            <input
              type="number"
              value={Math.round(resolvedElement.w)}
              onChange={(e) => updateW(Number(e.target.value))}
              className="w-full h-7 px-2 rounded-lg border border-slate-200 text-xs tabular-nums"
            />
          </label>
          <label className="block">
            <span className="text-[10px] text-slate-500 block mb-0.5">Height (px)</span>
            <input
              type="number"
              value={Math.round(resolvedElement.h)}
              onChange={(e) => updateH(Number(e.target.value))}
              className="w-full h-7 px-2 rounded-lg border border-slate-200 text-xs tabular-nums"
            />
          </label>
        </div>
        <button
          type="button"
          onClick={() => onUpdateStyle({ lockAspect: !lockAspect })}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] w-full justify-center ${
            lockAspect ? 'border-[#C2591A] bg-[#FEEFC3]/40 text-[#8F3E0D]' : 'border-slate-200 text-slate-600'
          }`}
        >
          {lockAspect ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
          {lockAspect ? 'Aspect ratio locked' : 'Lock aspect ratio'}
        </button>
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] text-slate-500">
            <span>Rotation</span>
            <span className="tabular-nums font-medium">{Math.round(resolvedElement.rotation)}°</span>
          </div>
          <input
            type="range"
            min={0}
            max={359}
            value={((Math.round(resolvedElement.rotation) % 360) + 360) % 360}
            onChange={(e) => onUpdateElement({ rotation: Number(e.target.value) })}
            className="w-full accent-[#C2591A]"
          />
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onUpdateStyle({ flipH: !st.flipH })}
            className={`inline-flex items-center justify-center gap-1 h-7 rounded-lg border text-[11px] ${
              st.flipH ? 'border-[#C2591A] bg-[#FEEFC3]/40 text-[#8F3E0D]' : 'border-slate-200 text-slate-600'
            }`}
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" /> Flip H
          </button>
          <button
            type="button"
            onClick={() => onUpdateStyle({ flipV: !st.flipV })}
            className={`inline-flex items-center justify-center gap-1 h-7 rounded-lg border text-[11px] ${
              st.flipV ? 'border-[#C2591A] bg-[#FEEFC3]/40 text-[#8F3E0D]' : 'border-slate-200 text-slate-600'
            }`}
          >
            <FlipVertical2 className="w-3.5 h-3.5" /> Flip V
          </button>
        </div>
      </AccordionSection>

      {/* Position */}
      <AccordionSection title="Position">
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-[10px] text-slate-500 block mb-0.5">X (px)</span>
            <input
              type="number"
              value={Math.round(resolvedElement.x)}
              onChange={(e) => onUpdateElement({ x: Number(e.target.value) })}
              className="w-full h-7 px-2 rounded-lg border border-slate-200 text-xs tabular-nums"
            />
          </label>
          <label className="block">
            <span className="text-[10px] text-slate-500 block mb-0.5">Y (px)</span>
            <input
              type="number"
              value={Math.round(resolvedElement.y)}
              onChange={(e) => onUpdateElement({ y: Number(e.target.value) })}
              className="w-full h-7 px-2 rounded-lg border border-slate-200 text-xs tabular-nums"
            />
          </label>
        </div>
      </AccordionSection>

      {/* Connector Options */}
      {element.type === 'connector' && element.connector && (
        <AccordionSection title="Connector" defaultOpen>
          <label className="block">
            <span className="text-[10px] text-slate-500 block mb-1">Routing style</span>
            <div className="grid grid-cols-3 gap-1">
              {(['straight', 'elbow', 'curved'] as ConnectorRoute[]).map((route) => (
                <button
                  key={route}
                  type="button"
                  onClick={() =>
                    onUpdateElement({
                      connector: { ...element.connector!, route },
                    })
                  }
                  className={`py-1 rounded-lg border text-[11px] capitalize ${
                    element.connector!.route === route
                      ? 'border-[#C2591A] bg-[#FEEFC3]/60 text-[#8F3E0D] font-semibold'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  {route}
                </button>
              ))}
            </div>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[10px] text-slate-500 block mb-0.5">Start marker</span>
              <select
                value={element.connector.startArrow ?? 'none'}
                onChange={(e) =>
                  onUpdateElement({
                    connector: { ...element.connector!, startArrow: e.target.value as ConnectorArrow },
                  })
                }
                className="w-full h-7 px-1.5 rounded-lg border border-slate-200 text-[11px] bg-white"
              >
                <option value="none">None</option>
                <option value="arrow">Arrow</option>
                <option value="dot">Dot</option>
              </select>
            </label>
            <label className="block">
              <span className="text-[10px] text-slate-500 block mb-0.5">End marker</span>
              <select
                value={element.connector.endArrow ?? 'arrow'}
                onChange={(e) =>
                  onUpdateElement({
                    connector: { ...element.connector!, endArrow: e.target.value as ConnectorArrow },
                  })
                }
                className="w-full h-7 px-1.5 rounded-lg border border-slate-200 text-[11px] bg-white"
              >
                <option value="none">None</option>
                <option value="arrow">Arrow</option>
                <option value="dot">Dot</option>
              </select>
            </label>
          </div>
          <div>
            <span className="text-[10px] text-slate-500 block mb-1">Line color</span>
            <ThemeTokenSwatches
              bundle={themeBundle}
              selectedToken={rawSt.strokeToken}
              rawHex={rawSt.stroke}
              onPickToken={(strokeToken) => onUpdateStyle({ strokeToken, stroke: undefined })}
              onPickRaw={(stroke) => onUpdateStyle({ stroke, strokeToken: undefined })}
            />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-500">
              <span>Line weight</span>
              <span className="tabular-nums">{st.strokeWidth ?? 2}px</span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              step={0.5}
              value={st.strokeWidth ?? 2}
              onChange={(e) => onUpdateStyle({ strokeWidth: Number(e.target.value) })}
              className="w-full accent-[#C2591A]"
            />
          </div>
        </AccordionSection>
      )}

      {/* Text Fitting */}
      {element.type === 'text' && (
        <AccordionSection title="Text fitting" defaultOpen>
          <div className="space-y-1">
            {(
              [
                ['none', 'Do not autofit'],
                ['shrink', 'Shrink text on overflow'],
                ['resize', 'Resize shape to fit text'],
              ] as [TextAutofitMode, string][]
            ).map(([mode, label]) => (
              <label key={mode} className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer py-0.5">
                <input
                  type="radio"
                  name="autofit-mode"
                  checked={(st.autofit ?? 'none') === mode}
                  onChange={() => onUpdateStyle({ autofit: mode })}
                  className="accent-[#C2591A]"
                />
                {label}
              </label>
            ))}
          </div>
          <div className="pt-1 border-t border-slate-100 space-y-1.5">
            <span className="text-[10px] text-slate-500 block">Text color</span>
            <ThemeTokenSwatches
              bundle={themeBundle}
              selectedToken={rawSt.colorToken}
              rawHex={rawSt.color}
              onPickToken={(colorToken) => onUpdateStyle({ colorToken, color: undefined })}
              onPickRaw={(color) => onUpdateStyle({ color, colorToken: undefined })}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[10px] text-slate-500 block mb-0.5">Font</span>
              <select
                value={rawSt.fontFamily ?? ''}
                onChange={(e) =>
                  onUpdateStyle(
                    e.target.value
                      ? { fontFamily: e.target.value }
                      : { fontFamily: undefined },
                  )
                }
                className="w-full h-7 px-1.5 rounded-lg border border-slate-200 text-[11px] bg-white"
              >
                <option value="">Theme ({st.fontSlot === 'major' ? 'Major' : 'Minor'})</option>
                {DEFAULT_FONT_CHOICES.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-[10px] text-slate-500 block mb-0.5">Size</span>
              <input
                type="number"
                min={8}
                max={120}
                value={Math.round(st.fontSize ?? 20)}
                onChange={(e) => onUpdateStyle({ fontSize: Number(e.target.value) })}
                className="w-full h-7 px-2 rounded-lg border border-slate-200 text-[11px] tabular-nums"
              />
            </label>
          </div>
        </AccordionSection>
      )}

      {/* WordArt Controls */}
      {element.type === 'wordart' && (
        <AccordionSection title="WordArt" defaultOpen>
          <label className="block">
            <span className="text-[10px] text-slate-500 block mb-0.5">Display text</span>
            <input
              type="text"
              value={element.text ?? ''}
              onChange={(e) => onUpdateElement({ text: e.target.value })}
              className="w-full h-8 px-2 rounded-lg border border-slate-200 text-xs"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[10px] text-slate-500 block mb-0.5">Gradient start</span>
              <input
                type="color"
                value={st.gradientFrom ?? themeBundle.theme.colors?.accent1 ?? '#C2591A'}
                onChange={(e) => onUpdateStyle({ gradientFrom: e.target.value })}
                className="w-full h-7 rounded border border-slate-200 cursor-pointer"
              />
            </label>
            <label className="block">
              <span className="text-[10px] text-slate-500 block mb-0.5">Gradient end</span>
              <input
                type="color"
                value={st.gradientTo ?? themeBundle.theme.colors?.accent2 ?? '#0F9D58'}
                onChange={(e) => onUpdateStyle({ gradientTo: e.target.value })}
                className="w-full h-7 rounded border border-slate-200 cursor-pointer"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[10px] text-slate-500 block mb-0.5">Outline color</span>
              <input
                type="color"
                value={st.textStroke ?? '#1E293B'}
                onChange={(e) => onUpdateStyle({ textStroke: e.target.value })}
                className="w-full h-7 rounded border border-slate-200 cursor-pointer"
              />
            </label>
            <label className="block">
              <span className="text-[10px] text-slate-500 block mb-0.5">Outline width</span>
              <input
                type="number"
                min={0}
                max={8}
                step={0.5}
                value={st.textStrokeWidth ?? 1.5}
                onChange={(e) => onUpdateStyle({ textStrokeWidth: Number(e.target.value) })}
                className="w-full h-7 px-2 rounded-lg border border-slate-200 text-[11px] tabular-nums"
              />
            </label>
          </div>
          <label className="block">
            <span className="text-[10px] text-slate-500 block mb-0.5">Font family</span>
            <select
              value={rawSt.fontFamily ?? st.fontFamily ?? 'Plus Jakarta Sans'}
              onChange={(e) => onUpdateStyle({ fontFamily: e.target.value })}
              className="w-full h-7 px-1.5 rounded-lg border border-slate-200 text-[11px] bg-white"
            >
              {DEFAULT_FONT_CHOICES.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
        </AccordionSection>
      )}

      {/* Crop & Mask (Images) */}
      {element.type === 'image' && (
        <AccordionSection title="Crop & Mask" defaultOpen>
          <button
            type="button"
            onClick={() => onToggleCropMode(croppingElId === element.id ? null : element.id)}
            className={`w-full inline-flex items-center justify-center gap-1.5 h-8 rounded-lg border text-xs font-medium ${
              croppingElId === element.id
                ? 'border-[#C2591A] bg-[#FEEFC3] text-[#8F3E0D]'
                : 'border-slate-200 hover:bg-slate-50 text-slate-700'
            }`}
          >
            <Crop className="w-3.5 h-3.5" />
            {croppingElId === element.id ? 'Done cropping' : 'Crop image'}
          </button>
          <label className="block">
            <span className="text-[10px] text-slate-500 block mb-1">Crop to shape mask</span>
            <select
              value={crop.shape}
              onChange={(e) =>
                onUpdateElement({
                  crop: { ...crop, shape: e.target.value as CropMaskShape },
                })
              }
              className="w-full h-7 px-2 rounded-lg border border-slate-200 bg-white text-[11px]"
            >
              {CROP_MASK_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          {(crop.top > 0 || crop.right > 0 || crop.bottom > 0 || crop.left > 0 || crop.shape !== 'none') && (
            <button
              type="button"
              onClick={() => onUpdateElement({ crop: { top: 0, right: 0, bottom: 0, left: 0, shape: 'none' } })}
              className="w-full h-7 rounded-lg border border-slate-200 text-[11px] text-slate-600 hover:bg-slate-50"
            >
              Reset crop & mask
            </button>
          )}
        </AccordionSection>
      )}

      {/* Fill & Stroke (Shapes, lines, tables) */}
      {(element.type === 'shape' || element.type === 'line') && (
        <AccordionSection title="Fill & Border" defaultOpen>
          {element.type === 'shape' && (
            <div>
              <span className="text-[10px] text-slate-500 block mb-1">Fill color</span>
              <ThemeTokenSwatches
                bundle={themeBundle}
                selectedToken={rawSt.fillToken}
                rawHex={rawSt.fill}
                onPickToken={(fillToken) => onUpdateStyle({ fillToken, fill: undefined })}
                onPickRaw={(fill) => onUpdateStyle({ fill, fillToken: undefined })}
              />
            </div>
          )}
          <div>
            <span className="text-[10px] text-slate-500 block mb-1">Border / Line color</span>
            <ThemeTokenSwatches
              bundle={themeBundle}
              selectedToken={rawSt.strokeToken}
              rawHex={rawSt.stroke}
              onPickToken={(strokeToken) => onUpdateStyle({ strokeToken, stroke: undefined })}
              onPickRaw={(stroke) => onUpdateStyle({ stroke, strokeToken: undefined })}
            />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-500">
              <span>Border width</span>
              <span className="tabular-nums">{st.strokeWidth ?? 0}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={12}
              value={st.strokeWidth ?? 0}
              onChange={(e) => onUpdateStyle({ strokeWidth: Number(e.target.value) })}
              className="w-full accent-[#C2591A]"
            />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-500">
              <span>Opacity</span>
              <span className="tabular-nums">{Math.round((st.opacity ?? 1) * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={st.opacity ?? 1}
              onChange={(e) => onUpdateStyle({ opacity: Number(e.target.value) })}
              className="w-full accent-[#C2591A]"
            />
          </div>
        </AccordionSection>
      )}

      {/* Drop Shadow */}
      <AccordionSection title="Drop shadow">
        <label className="flex items-center justify-between text-[11px] text-slate-700 cursor-pointer">
          <span>Enable drop shadow</span>
          <input
            type="checkbox"
            checked={ds.enabled}
            onChange={(e) =>
              onUpdateStyle({
                shadow: e.target.checked,
                dropShadow: { ...ds, enabled: e.target.checked },
              })
            }
            className="accent-[#C2591A]"
          />
        </label>
        {ds.enabled && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-slate-500">Shadow color</span>
              <input
                type="color"
                value={ds.color}
                onChange={(e) => onUpdateStyle({ dropShadow: { ...ds, color: e.target.value } })}
                className="w-7 h-5 rounded border border-slate-200 cursor-pointer"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] text-slate-500">
                <span>Transparency</span>
                <span className="tabular-nums">{Math.round(ds.opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={ds.opacity}
                onChange={(e) => onUpdateStyle({ dropShadow: { ...ds, opacity: Number(e.target.value) } })}
                className="w-full accent-[#C2591A]"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] text-slate-500">
                <span>Angle</span>
                <span className="tabular-nums">{Math.round(ds.angle)}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                value={ds.angle}
                onChange={(e) => onUpdateStyle({ dropShadow: { ...ds, angle: Number(e.target.value) } })}
                className="w-full accent-[#C2591A]"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] text-slate-500">
                <span>Distance</span>
                <span className="tabular-nums">{ds.distance}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={32}
                value={ds.distance}
                onChange={(e) => onUpdateStyle({ dropShadow: { ...ds, distance: Number(e.target.value) } })}
                className="w-full accent-[#C2591A]"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] text-slate-500">
                <span>Blur radius</span>
                <span className="tabular-nums">{ds.blur}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={36}
                value={ds.blur}
                onChange={(e) => onUpdateStyle({ dropShadow: { ...ds, blur: Number(e.target.value) } })}
                className="w-full accent-[#C2591A]"
              />
            </div>
          </div>
        )}
      </AccordionSection>

      {/* Reflection */}
      <AccordionSection title="Reflection">
        <label className="flex items-center justify-between text-[11px] text-slate-700 cursor-pointer">
          <span>Enable reflection</span>
          <input
            type="checkbox"
            checked={refl.enabled}
            onChange={(e) =>
              onUpdateStyle({
                reflection: { ...refl, enabled: e.target.checked },
              })
            }
            className="accent-[#C2591A]"
          />
        </label>
        {refl.enabled && (
          <div className="space-y-2 pt-1">
            <div>
              <div className="flex justify-between text-[10px] text-slate-500">
                <span>Opacity</span>
                <span className="tabular-nums">{Math.round(refl.opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.85}
                step={0.05}
                value={refl.opacity}
                onChange={(e) => onUpdateStyle({ reflection: { ...refl, opacity: Number(e.target.value) } })}
                className="w-full accent-[#C2591A]"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] text-slate-500">
                <span>Distance</span>
                <span className="tabular-nums">{refl.distance}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={24}
                value={refl.distance}
                onChange={(e) => onUpdateStyle({ reflection: { ...refl, distance: Number(e.target.value) } })}
                className="w-full accent-[#C2591A]"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] text-slate-500">
                <span>Size</span>
                <span className="tabular-nums">{Math.round(refl.size * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.15}
                max={0.85}
                step={0.05}
                value={refl.size}
                onChange={(e) => onUpdateStyle({ reflection: { ...refl, size: Number(e.target.value) } })}
                className="w-full accent-[#C2591A]"
              />
            </div>
          </div>
        )}
      </AccordionSection>
    </div>
  );
}
