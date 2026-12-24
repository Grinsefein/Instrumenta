import { useRef, useState } from 'react';
import {
  Check,
  Copy,
  ImagePlus,
  Layers,
  Palette,
  Plus,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import type {
  SlideLayoutDef,
  SlideLayoutPlaceholder,
  SlideThemeBundle,
  ThemeColorToken,
} from '../../lib/types';
import { SLIDE_HEIGHT, SLIDE_THEMES, SLIDE_WIDTH, uid } from '../../lib/slides/themes';
import {
  DEFAULT_FONT_CHOICES,
  THEME_COLOR_TOKENS,
  ensureThemeTokens,
  recomputeBundleTheme,
  resolveSlideBackground,
  switchBundlePreset,
} from '../../lib/slides/themeCascade';

interface ThemeBuilderModalProps {
  open: boolean;
  bundle: SlideThemeBundle;
  onApply: (nextBundle: SlideThemeBundle) => void;
  onClose: () => void;
}

export function ThemeBuilderModal({ open, bundle, onApply, onClose }: ThemeBuilderModalProps) {
  const [draft, setDraft] = useState<SlideThemeBundle>(() => structuredClone(bundle));
  const [selectedTarget, setSelectedTarget] = useState<'master' | string>('master');
  const [selectedPhId, setSelectedPhId] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const colors = draft.theme.colors ?? ensureThemeTokens(draft.theme).colors;
  const activeLayout: SlideLayoutDef | undefined =
    selectedTarget === 'master' ? undefined : draft.layouts.find((l) => l.id === selectedTarget);
  const activePh: SlideLayoutPlaceholder | undefined =
    activeLayout && selectedPhId
      ? activeLayout.placeholders.find((p) => p.id === selectedPhId)
      : undefined;

  const updateColorToken = (token: ThemeColorToken, hex: string) => {
    setDraft((prev) => {
      const nextColors = { ...(prev.theme.colors ?? ensureThemeTokens(prev.theme).colors), [token]: hex };
      return recomputeBundleTheme({
        ...prev,
        theme: { ...prev.theme, colors: nextColors },
      });
    });
  };

  const updateMaster = (patch: Partial<SlideThemeBundle['master']>) => {
    setDraft((prev) =>
      recomputeBundleTheme({
        ...prev,
        master: { ...prev.master, ...patch },
      }),
    );
  };

  const updateLayout = (layoutId: string, updater: (l: SlideLayoutDef) => SlideLayoutDef) => {
    setDraft((prev) => ({
      ...prev,
      layouts: prev.layouts.map((l) => (l.id === layoutId ? updater(l) : l)),
    }));
  };

  const handleAddLayout = () => {
    const newLayout: SlideLayoutDef = {
      id: uid('layout'),
      kind: 'custom',
      name: `Custom layout ${draft.layouts.length + 1}`,
      placeholders: [
        {
          id: uid('ph'),
          kind: 'title',
          x: 56,
          y: 44,
          w: 848,
          h: 64,
          z: 1,
          defaultText: 'Custom heading',
          style: { fontSlot: 'major', fontSize: 34, fontWeight: 'bold', colorToken: 'dark1', padding: 6 },
        },
        {
          id: uid('ph'),
          kind: 'body',
          x: 56,
          y: 136,
          w: 848,
          h: 340,
          z: 2,
          defaultText: 'Body placeholder',
          style: { fontSlot: 'minor', fontSize: 20, colorToken: 'dark2', padding: 8 },
        },
      ],
    };
    setDraft((prev) => ({ ...prev, layouts: [...prev.layouts, newLayout] }));
    setSelectedTarget(newLayout.id);
    setSelectedPhId(null);
  };

  const handleDuplicateLayout = (layout: SlideLayoutDef) => {
    const copy: SlideLayoutDef = {
      ...structuredClone(layout),
      id: uid('layout'),
      name: `${layout.name} copy`,
      placeholders: layout.placeholders.map((p) => ({ ...structuredClone(p), id: uid('ph') })),
    };
    setDraft((prev) => ({ ...prev, layouts: [...prev.layouts, copy] }));
    setSelectedTarget(copy.id);
  };

  const handleDeleteLayout = (layoutId: string) => {
    if (draft.layouts.length <= 1) return;
    setDraft((prev) => ({
      ...prev,
      layouts: prev.layouts.filter((l) => l.id !== layoutId),
    }));
    setSelectedTarget('master');
    setSelectedPhId(null);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 600 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateMaster({
          logo: {
            src: reader.result,
            x: SLIDE_WIDTH - 136,
            y: 20,
            w: 100,
            h: 40,
            opacity: 0.9,
          },
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const previewBg = resolveSlideBackground(
    {
      id: 'preview',
      layoutId: activeLayout?.id,
      notes: '',
      elements: [],
    },
    draft,
  );

  const previewScale = 0.56;

  return (
    <div
      className="fixed inset-0 z-[100] bg-[#202124]/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Theme builder"
    >
      <input
        ref={logoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        onChange={handleLogoUpload}
        className="hidden"
      />
      <div className="w-full max-w-[1220px] h-[86vh] bg-[#F8FAFD] rounded-2xl shadow-2xl border border-[#DADCE0] flex flex-col overflow-hidden">
        {/* Top bar */}
        <div className="h-14 px-5 bg-[#1F1F1F] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <Layers className="w-4 h-4 text-[#FBBF24]" />
            <div>
              <h2 className="font-display text-sm font-semibold leading-tight">Theme builder</h2>
              <p className="text-[11px] text-white/65 leading-tight">
                Edit Theme tokens, Master &amp; Layouts — non-overridden slides update live
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium text-white/85 hover:bg-white/10 rounded-full cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="theme-builder-apply"
              onClick={() => {
                onApply(recomputeBundleTheme(draft));
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium bg-[#C2591A] hover:bg-[#A14611] text-white rounded-full cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Apply to deck
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close theme builder"
              className="p-1.5 rounded-full hover:bg-white/10 text-white/75 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3-pane Builder body */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left: Master + Layout hierarchy */}
          <aside className="w-[220px] shrink-0 bg-white border-r border-[#E1E3E1] flex flex-col overflow-hidden">
            <div className="px-3 py-2.5 border-b border-[#E8EAED] flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5F6368]">Hierarchy</span>
              <button
                type="button"
                onClick={handleAddLayout}
                title="Add custom layout"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C2591A] hover:bg-[#FEF0E6] px-2 py-0.5 rounded-full cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Layout
              </button>
            </div>
            <div className="flex-1 overflow-y-auto thin-scrollbar p-2.5 space-y-3">
              {/* Master card */}
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5F6368] px-1 mb-1">
                  Master slide
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTarget('master');
                    setSelectedPhId(null);
                  }}
                  className={`w-full rounded-lg border-2 p-1.5 text-left transition-colors cursor-pointer ${
                    selectedTarget === 'master' ? 'border-[#C2591A] bg-[#FEF0E6]/40' : 'border-[#DADCE0] hover:border-[#9AA0A6]'
                  }`}
                >
                  <div
                    style={{
                      backgroundColor: resolveSlideBackground({ id: 'm', notes: '', elements: [] }, draft),
                    }}
                    className="h-20 rounded border border-black/10 p-2 flex flex-col justify-between relative overflow-hidden"
                  >
                    <div
                      style={{ color: colors.dark1, fontFamily: draft.master.fontMajor || draft.theme.headingFont }}
                      className="text-[11px] font-bold leading-tight"
                    >
                      Master title
                    </div>
                    <div
                      style={{ color: colors.dark2, fontFamily: draft.master.fontMinor || draft.theme.bodyFont }}
                      className="text-[8px] opacity-80"
                    >
                      Body text · {draft.master.fontMinor || draft.theme.bodyFont}
                    </div>
                    {draft.master.logo && (
                      <img
                        src={draft.master.logo.src}
                        alt=""
                        className="absolute top-1.5 right-1.5 h-4 w-auto object-contain"
                      />
                    )}
                    <div
                      style={{ backgroundColor: colors.accent1 }}
                      className="absolute left-0 right-0 bottom-0 h-1"
                    />
                  </div>
                  <div className="text-[11px] font-medium text-[#1F1F1F] mt-1 px-0.5 truncate">
                    {draft.master.name}
                  </div>
                </button>
              </div>

              {/* Layouts */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5F6368] px-1">
                  Layouts ({draft.layouts.length})
                </div>
                {draft.layouts.map((layout) => {
                  const isActive = selectedTarget === layout.id;
                  const lBg = resolveSlideBackground({ id: 'l', layoutId: layout.id, notes: '', elements: [] }, draft);
                  return (
                    <div key={layout.id} className="group relative pl-3">
                      <div className="absolute left-1 top-0 bottom-0 w-px bg-[#DADCE0]" />
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTarget(layout.id);
                          setSelectedPhId(null);
                        }}
                        className={`w-full rounded-lg border-2 p-1 text-left transition-colors cursor-pointer ${
                          isActive ? 'border-[#C2591A] bg-[#FEF0E6]/40' : 'border-[#E1E3E1] hover:border-[#9AA0A6]'
                        }`}
                      >
                        <div
                          style={{ backgroundColor: lBg }}
                          className="h-14 rounded border border-black/10 relative overflow-hidden"
                        >
                          {layout.placeholders.map((ph) => (
                            <div
                              key={ph.id}
                              style={{
                                left: `${(ph.x / SLIDE_WIDTH) * 100}%`,
                                top: `${(ph.y / SLIDE_HEIGHT) * 100}%`,
                                width: `${(ph.w / SLIDE_WIDTH) * 100}%`,
                                height: `${(ph.h / SLIDE_HEIGHT) * 100}%`,
                                borderColor: ph.style.colorToken ? colors[ph.style.colorToken] : colors.accent1,
                              }}
                              className="absolute border border-dashed rounded-[1px] opacity-60"
                            />
                          ))}
                        </div>
                        <div className="flex items-center justify-between mt-1 px-0.5">
                          <span className="text-[11px] font-medium text-[#1F1F1F] truncate">{layout.name}</span>
                        </div>
                      </button>
                      <div className="absolute top-2 right-1.5 hidden group-hover:flex gap-0.5 bg-white/95 rounded border border-[#E1E3E1] p-0.5">
                        <button
                          type="button"
                          onClick={() => handleDuplicateLayout(layout)}
                          aria-label={`Duplicate ${layout.name}`}
                          className="p-0.5 text-[#5F6368] hover:text-[#1F1F1F] cursor-pointer"
                        >
                          <Copy className="w-2.5 h-2.5" />
                        </button>
                        {draft.layouts.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteLayout(layout.id)}
                            aria-label={`Delete ${layout.name}`}
                            className="p-0.5 text-[#5F6368] hover:text-[#B3261E] cursor-pointer"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>

          {/* Center: Live preview canvas */}
          <main className="flex-1 min-w-0 bg-[#E8EAED] flex flex-col items-center justify-center p-6 overflow-auto">
            <div className="text-[11px] font-medium text-[#444746] mb-3 flex items-center gap-2">
              <span>{selectedTarget === 'master' ? `Editing Master: ${draft.master.name}` : `Editing Layout: ${activeLayout?.name ?? ''}`}</span>
              {activeLayout && (
                <input
                  value={activeLayout.name}
                  onChange={(e) => updateLayout(activeLayout.id, (l) => ({ ...l, name: e.target.value }))}
                  aria-label="Layout name"
                  className="px-2 py-0.5 text-xs bg-white border border-[#DADCE0] rounded-md outline-none focus:border-[#C2591A]"
                />
              )}
            </div>
            <div
              style={{
                width: SLIDE_WIDTH * previewScale,
                height: SLIDE_HEIGHT * previewScale,
              }}
              className="rounded-lg shadow-xl overflow-hidden bg-white border border-black/10 relative shrink-0"
            >
              <div
                style={{
                  width: SLIDE_WIDTH,
                  height: SLIDE_HEIGHT,
                  backgroundColor: previewBg,
                  transform: `scale(${previewScale})`,
                  transformOrigin: 'top left',
                }}
                className="relative overflow-hidden"
                onClick={() => setSelectedPhId(null)}
              >
                {/* Master logo */}
                {draft.master.logo && (
                  <img
                    src={draft.master.logo.src}
                    alt="Master logo"
                    style={{
                      position: 'absolute',
                      left: draft.master.logo.x,
                      top: draft.master.logo.y,
                      width: draft.master.logo.w,
                      height: draft.master.logo.h,
                      opacity: draft.master.logo.opacity ?? 1,
                      objectFit: 'contain',
                    }}
                  />
                )}

                {/* Master footer */}
                {draft.master.footerText && (
                  <div
                    style={{
                      position: 'absolute',
                      left: 40,
                      bottom: 12,
                      fontSize: 12,
                      color: colors.dark2,
                      fontFamily: draft.master.fontMinor || draft.theme.bodyFont,
                      opacity: 0.75,
                    }}
                  >
                    {draft.master.footerText}
                  </div>
                )}

                {/* Slide number preview */}
                {draft.master.showSlideNumber && (
                  <div
                    style={{ position: 'absolute', right: 16, bottom: 12, fontSize: 14, color: colors.dark2 }}
                    className="font-mono"
                  >
                    #
                  </div>
                )}

                {selectedTarget === 'master' ? (
                  <>
                    <div
                      style={{
                        position: 'absolute',
                        left: 64,
                        top: 90,
                        right: 64,
                        fontFamily: draft.master.fontMajor || draft.theme.headingFont,
                        fontSize: 48,
                        fontWeight: 700,
                        color: colors.dark1,
                      }}
                    >
                      Master Title Style
                    </div>
                    <div
                      style={{
                        position: 'absolute',
                        left: 64,
                        top: 170,
                        width: 96,
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: colors.accent1,
                      }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        left: 64,
                        top: 210,
                        right: 64,
                        fontFamily: draft.master.fontMinor || draft.theme.bodyFont,
                        fontSize: 22,
                        color: colors.dark2,
                        lineHeight: 1.7,
                      }}
                    >
                      <div>• Level 1 body text ({draft.master.fontMinor || draft.theme.bodyFont})</div>
                      <div className="pl-6">– Level 2 supporting insight</div>
                      <div className="pl-12">· Level 3 detail token</div>
                    </div>
                    {/* Accent palette bar */}
                    <div style={{ position: 'absolute', left: 64, bottom: 56, display: 'flex', gap: 10 }}>
                      {(['accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'] as ThemeColorToken[]).map((tok) => (
                        <div
                          key={tok}
                          style={{ backgroundColor: colors[tok], width: 42, height: 14, borderRadius: 4 }}
                          title={tok}
                        />
                      ))}
                    </div>
                  </>
                ) : (
                  activeLayout?.placeholders.map((ph) => {
                    const isSel = selectedPhId === ph.id;
                    const phColor = ph.style.color || (ph.style.colorToken ? colors[ph.style.colorToken] : colors.dark1);
                    const phFill = ph.style.fill || (ph.style.fillToken ? colors[ph.style.fillToken] : 'transparent');
                    const phFont = ph.style.fontSlot === 'major'
                      ? (draft.master.fontMajor || draft.theme.headingFont)
                      : (draft.master.fontMinor || draft.theme.bodyFont);
                    return (
                      <div
                        key={ph.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPhId(ph.id);
                        }}
                        style={{
                          position: 'absolute',
                          left: ph.x,
                          top: ph.y,
                          width: ph.w,
                          height: ph.h,
                          backgroundColor: phFill,
                          border: isSel ? '2px solid #C2591A' : '1.5px dashed rgba(100,116,139,0.55)',
                          fontFamily: phFont,
                          fontSize: ph.style.fontSize ?? 22,
                          fontWeight: ph.style.fontWeight === 'bold' ? 700 : 400,
                          color: phColor,
                          textAlign: ph.style.textAlign ?? 'left',
                          padding: ph.style.padding ?? 8,
                        }}
                        className="cursor-pointer rounded"
                      >
                        {ph.defaultText || `[${ph.kind}]`}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
            <p className="text-[11px] text-[#5F6368] mt-3">
              {selectedTarget === 'master'
                ? 'Changes to the Master background, fonts, footer, or logo cascade to every slide without explicit overrides.'
                : 'Click any dashed placeholder to edit its position, size, font slot, or color token.'}
            </p>
          </main>

          {/* Right: Tokens, Fonts, Logo, Placeholder inspector */}
          <aside className="w-[290px] shrink-0 bg-white border-l border-[#E1E3E1] overflow-y-auto thin-scrollbar p-4 space-y-5 text-xs">
            {/* Theme presets */}
            <section className="space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-[#1F1F1F]">
                <Palette className="w-3.5 h-3.5 text-[#C2591A]" />
                <span>Theme presets</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {SLIDE_THEMES.map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => setDraft((prev) => switchBundlePreset(prev, th.id, true))}
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-left cursor-pointer ${
                      draft.themeId === th.id ? 'border-[#C2591A] bg-[#FEF0E6]/60' : 'border-[#E1E3E1] hover:bg-[#F8FAFD]'
                    }`}
                  >
                    <span style={{ backgroundColor: th.accent }} className="w-3 h-3 rounded-full shrink-0 border border-black/10" />
                    <span className="truncate text-[11px] font-medium">{th.name}</span>
                  </button>
                ))}
              </div>
            </section>

            {/* Color tokens */}
            <section className="space-y-2 pt-3 border-t border-[#E8EAED]">
              <div className="font-semibold text-[#1F1F1F]">Theme color tokens</div>
              <div className="grid grid-cols-2 gap-2">
                {THEME_COLOR_TOKENS.map(({ token, label }) => (
                  <label key={token} className="flex items-center gap-2 p-1.5 rounded-lg border border-[#E8EAED] hover:bg-[#F8FAFD] cursor-pointer">
                    <input
                      type="color"
                      value={colors[token] || '#000000'}
                      onChange={(e) => updateColorToken(token, e.target.value)}
                      className="w-6 h-6 rounded border-0 p-0 bg-transparent cursor-pointer"
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-[#1F1F1F] leading-tight">{label}</div>
                      <div className="text-[10px] font-mono text-[#5F6368] leading-tight">{token}</div>
                    </div>
                  </label>
                ))}
              </div>
            </section>

            {/* Font pair */}
            <section className="space-y-2 pt-3 border-t border-[#E8EAED]">
              <div className="flex items-center gap-1.5 font-semibold text-[#1F1F1F]">
                <Type className="w-3.5 h-3.5 text-[#C2591A]" />
                <span>Font pair (major / minor)</span>
              </div>
              <div className="space-y-2">
                <label className="block">
                  <span className="text-[11px] text-[#5F6368]">Major (Headings)</span>
                  <select
                    value={draft.master.fontMajor || draft.theme.headingFont}
                    onChange={(e) => updateMaster({ fontMajor: e.target.value })}
                    className="mt-1 w-full px-2.5 py-1.5 border border-[#DADCE0] rounded-lg bg-[#F8FAFD] text-xs outline-none focus:border-[#C2591A]"
                  >
                    {DEFAULT_FONT_CHOICES.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-[11px] text-[#5F6368]">Minor (Body)</span>
                  <select
                    value={draft.master.fontMinor || draft.theme.bodyFont}
                    onChange={(e) => updateMaster({ fontMinor: e.target.value })}
                    className="mt-1 w-full px-2.5 py-1.5 border border-[#DADCE0] rounded-lg bg-[#F8FAFD] text-xs outline-none focus:border-[#C2591A]"
                  >
                    {DEFAULT_FONT_CHOICES.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </label>
              </div>
            </section>

            {/* Master Logo & Footer */}
            {selectedTarget === 'master' && (
              <section className="space-y-2.5 pt-3 border-t border-[#E8EAED]">
                <div className="font-semibold text-[#1F1F1F]">Master background &amp; brand</div>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-[11px] text-[#5F6368]">
                    BG:
                    <input
                      type="color"
                      value={draft.master.background || colors[draft.master.backgroundToken ?? 'light1']}
                      onChange={(e) => updateMaster({ background: e.target.value })}
                      className="w-7 h-6 rounded border border-[#DADCE0] cursor-pointer"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => updateMaster({ background: undefined, backgroundToken: 'light1' })}
                    className="text-[11px] text-[#C2591A] hover:underline cursor-pointer"
                  >
                    Use light1
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full border border-[#DADCE0] hover:bg-[#F8FAFD] text-[11px] font-medium cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    {draft.master.logo ? 'Replace logo' : 'Upload logo'}
                  </button>
                  {draft.master.logo && (
                    <button
                      type="button"
                      onClick={() => updateMaster({ logo: null })}
                      aria-label="Remove logo"
                      className="p-1.5 rounded-full border border-[#DADCE0] text-[#B3261E] hover:bg-[#FCE8E6] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <label className="block">
                  <span className="text-[11px] text-[#5F6368]">Master footer text</span>
                  <input
                    value={draft.master.footerText ?? ''}
                    onChange={(e) => updateMaster({ footerText: e.target.value })}
                    placeholder="e.g. Acme Corp · Confidential"
                    className="mt-1 w-full px-2.5 py-1.5 border border-[#DADCE0] rounded-lg text-xs outline-none focus:border-[#C2591A]"
                  />
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.master.showSlideNumber)}
                    onChange={(e) => updateMaster({ showSlideNumber: e.target.checked })}
                    className="accent-[#C2591A]"
                  />
                  <span className="text-[11px] text-[#444746]">Show slide numbers on master</span>
                </label>
              </section>
            )}

            {/* Active Layout Background & Placeholder inspector */}
            {activeLayout && (
              <section className="space-y-2.5 pt-3 border-t border-[#E8EAED]">
                <div className="font-semibold text-[#1F1F1F]">Layout background</div>
                <select
                  value={activeLayout.backgroundToken ?? ''}
                  onChange={(e) =>
                    updateLayout(activeLayout.id, (l) => ({
                      ...l,
                      background: undefined,
                      backgroundToken: e.target.value ? (e.target.value as ThemeColorToken) : undefined,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 border border-[#DADCE0] rounded-lg bg-[#F8FAFD] text-xs outline-none focus:border-[#C2591A]"
                >
                  <option value="">Inherit from Master</option>
                  {THEME_COLOR_TOKENS.map((t) => (
                    <option key={t.token} value={t.token}>{t.label} ({t.token})</option>
                  ))}
                </select>
              </section>
            )}

            {activeLayout && activePh && (
              <section className="space-y-2 pt-3 border-t border-[#E8EAED]">
                <div className="font-semibold text-[#1F1F1F]">Placeholder: {activePh.kind}</div>
                <div className="grid grid-cols-2 gap-2">
                  {(['x', 'y', 'w', 'h'] as const).map((k) => (
                    <label key={k} className="block">
                      <span className="text-[10px] uppercase text-[#5F6368]">{k}</span>
                      <input
                        type="number"
                        value={Math.round(activePh[k])}
                        onChange={(e) =>
                          updateLayout(activeLayout.id, (l) => ({
                            ...l,
                            placeholders: l.placeholders.map((p) =>
                              p.id === activePh.id ? { ...p, [k]: Number(e.target.value) } : p,
                            ),
                          }))
                        }
                        className="w-full px-2 py-1 border border-[#DADCE0] rounded-md font-mono text-xs"
                      />
                    </label>
                  ))}
                </div>
                <label className="block">
                  <span className="text-[10px] uppercase text-[#5F6368]">Font slot</span>
                  <select
                    value={activePh.style.fontSlot ?? 'minor'}
                    onChange={(e) =>
                      updateLayout(activeLayout.id, (l) => ({
                        ...l,
                        placeholders: l.placeholders.map((p) =>
                          p.id === activePh.id
                            ? { ...p, style: { ...p.style, fontSlot: e.target.value as 'major' | 'minor' } }
                            : p,
                        ),
                      }))
                    }
                    className="w-full px-2 py-1 border border-[#DADCE0] rounded-md bg-[#F8FAFD] text-xs"
                  >
                    <option value="major">Major (Heading)</option>
                    <option value="minor">Minor (Body)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-[10px] uppercase text-[#5F6368]">Text color token</span>
                  <select
                    value={activePh.style.colorToken ?? 'dark1'}
                    onChange={(e) =>
                      updateLayout(activeLayout.id, (l) => ({
                        ...l,
                        placeholders: l.placeholders.map((p) =>
                          p.id === activePh.id
                            ? { ...p, style: { ...p.style, color: undefined, colorToken: e.target.value as ThemeColorToken } }
                            : p,
                        ),
                      }))
                    }
                    className="w-full px-2 py-1 border border-[#DADCE0] rounded-md bg-[#F8FAFD] text-xs"
                  >
                    {THEME_COLOR_TOKENS.map((t) => (
                      <option key={t.token} value={t.token}>{t.label}</option>
                    ))}
                  </select>
                </label>
              </section>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
