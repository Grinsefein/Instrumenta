import { useRef, useState } from 'react';
import { Check, ImagePlus, Palette, Trash2, X } from 'lucide-react';
import type { FormBannerStyle, FormFontFamily, FormTheme, FormTypographyStyle } from '../../lib/forms/types';
import { FORM_THEME_PRESETS } from '../../lib/forms/engine';
import {
  deriveBackgroundTints,
  extractPaletteFromImage,
  sanitizeMediaSrc,
} from '../../lib/forms/themeUtils';
import { ExpressiveColorPicker } from '../expressive/ExpressiveColorPicker';
import { ExpressiveSelect } from '../expressive/ExpressiveSelect';

interface FormThemeDrawerProps {
  open: boolean;
  theme: FormTheme;
  onChange: (next: FormTheme) => void;
  onClose: () => void;
}

const BANNER_OPTIONS: { value: FormBannerStyle; label: string }[] = [
  { value: 'gradient', label: 'Soft gradient' },
  { value: 'geometric', label: 'Geometric shapes' },
  { value: 'solid', label: 'Solid color' },
  { value: 'minimal', label: 'Accent stripe only' },
  { value: 'image', label: 'Header image' },
];

const FONT_OPTIONS: { value: FormFontFamily; label: string }[] = [
  { value: 'sans', label: 'Clean Sans' },
  { value: 'display', label: 'Editorial Display' },
  { value: 'serif', label: 'Classic Serif' },
  { value: 'mono', label: 'Technical Mono' },
];

function sizeOptions(min: number, max: number, step = 1): { value: string; label: string }[] {
  const opts: { value: string; label: string }[] = [];
  for (let n = min; n <= max; n += step) {
    opts.push({ value: String(n), label: `${n}` });
  }
  return opts;
}

const HEADER_SIZES = sizeOptions(18, 36, 2);
const QUESTION_SIZES = sizeOptions(12, 22, 1);
const TEXT_SIZES = sizeOptions(11, 18, 1);

function TypographyRow({
  label,
  style,
  defaultFont,
  defaultSize,
  sizes,
  accent,
  accentTint,
  onChange,
}: {
  label: string;
  style: FormTypographyStyle | undefined;
  defaultFont: FormFontFamily;
  defaultSize: number;
  sizes: { value: string; label: string }[];
  accent: string;
  accentTint: string;
  onChange: (next: FormTypographyStyle) => void;
}) {
  const currentFont = style?.fontFamily ?? defaultFont;
  const currentSize = style?.fontSize ?? defaultSize;
  return (
    <div className="space-y-1.5">
      <div className="text-[12px] font-medium text-[#3C4043]">{label}</div>
      <div className="grid grid-cols-[1fr_72px] gap-2">
        <ExpressiveSelect<FormFontFamily>
          value={currentFont}
          options={FONT_OPTIONS}
          onChange={(fontFamily) => onChange({ fontFamily, fontSize: currentSize })}
          ariaLabel={`${label} font family`}
          fullWidth
          accent={accent}
          accentTint={accentTint}
        />
        <ExpressiveSelect<string>
          value={String(currentSize)}
          options={sizes}
          onChange={(v) => onChange({ fontFamily: currentFont, fontSize: Number(v) || defaultSize })}
          ariaLabel={`${label} font size`}
          fullWidth
          accent={accent}
          accentTint={accentTint}
        />
      </div>
    </div>
  );
}

export function FormThemeDrawer({ open, theme, onChange, onClose }: FormThemeDrawerProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);

  if (!open) return null;

  const bgShades = deriveBackgroundTints(theme.primaryColor);
  const softTint = bgShades[1].value;
  const safeHeaderImg = sanitizeMediaSrc(theme.headerImageUrl);

  const applyPrimary = (hex: string) => {
    const shades = deriveBackgroundTints(hex);
    onChange({
      ...theme,
      primaryColor: hex,
      backgroundColor: shades[1].value,
    });
  };

  const handleImageUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type)) {
      setUploadError('Please choose a PNG, JPG, WebP, or GIF image.');
      return;
    }
    if (file.size > 1_800_000) {
      setUploadError('Image must be smaller than 1.8 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? sanitizeMediaSrc(reader.result) : null;
      if (!dataUrl) {
        setUploadError('Unsupported image format.');
        return;
      }
      setExtracting(true);
      const palette = await extractPaletteFromImage(dataUrl);
      setExtracting(false);
      const nextPrimary = palette[0] ?? theme.primaryColor;
      const nextShades = deriveBackgroundTints(nextPrimary);
      onChange({
        ...theme,
        bannerStyle: 'image',
        headerImageUrl: dataUrl,
        headerImageCropY: 50,
        headerImageZoom: 1,
        suggestedPalette: palette,
        primaryColor: nextPrimary,
        backgroundColor: nextShades[1].value,
      });
    };
    reader.readAsDataURL(file);
  };

  const removeHeaderImage = () => {
    onChange({
      ...theme,
      bannerStyle: theme.bannerStyle === 'image' ? 'gradient' : theme.bannerStyle,
      headerImageUrl: null,
      headerImageCropY: 50,
      headerImageZoom: 1,
      suggestedPalette: undefined,
    });
  };

  return (
    <aside
      data-testid="form-theme-drawer"
      aria-label="Theme customization"
      className="fixed right-0 top-[56px] bottom-0 w-full max-w-[310px] bg-white border-l border-[#E0E0E0] shadow-[-8px_0_24px_rgba(32,33,36,0.08)] z-40 flex flex-col animate-m3-pop"
    >
      <div className="px-5 py-3.5 border-b border-[#E0E0E0] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Palette className="w-4.5 h-4.5" style={{ color: theme.primaryColor }} />
          <h2 className="text-[15px] font-medium text-[#202124]">Theme</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close theme panel"
          className="w-8 h-8 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto thin-scrollbar p-4 space-y-6">
        {/* Independent Typography: Header, Question, Text */}
        <section className="space-y-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#5F6368]">
            Text style
          </h3>
          <TypographyRow
            label="Header"
            style={theme.headerStyle}
            defaultFont={theme.fontFamily}
            defaultSize={28}
            sizes={HEADER_SIZES}
            accent={theme.primaryColor}
            accentTint={softTint}
            onChange={(headerStyle) => onChange({ ...theme, headerStyle, fontFamily: headerStyle.fontFamily })}
          />
          <TypographyRow
            label="Question"
            style={theme.questionStyle}
            defaultFont={theme.fontFamily}
            defaultSize={16}
            sizes={QUESTION_SIZES}
            accent={theme.primaryColor}
            accentTint={softTint}
            onChange={(questionStyle) => onChange({ ...theme, questionStyle })}
          />
          <TypographyRow
            label="Text"
            style={theme.textStyle}
            defaultFont={theme.fontFamily}
            defaultSize={14}
            sizes={TEXT_SIZES}
            accent={theme.primaryColor}
            accentTint={softTint}
            onChange={(textStyle) => onChange({ ...theme, textStyle })}
          />
        </section>

        {/* Header image + banner style + crop/zoom */}
        <section className="space-y-2.5 pt-4 border-t border-[#ECEEF1]">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#5F6368]">
            Header
          </h3>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              void handleImageUpload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {safeHeaderImg ? (
            <div className="space-y-2.5">
              <div className="relative h-20 rounded-lg overflow-hidden border border-[#DADCE0] bg-[#F8F9FA]">
                <img
                  src={safeHeaderImg}
                  alt="Header preview"
                  className="w-full h-full object-cover"
                  style={{
                    objectPosition: `50% ${theme.headerImageCropY ?? 50}%`,
                    transform: (theme.headerImageZoom ?? 1) > 1 ? `scale(${theme.headerImageZoom})` : undefined,
                    transformOrigin: `50% ${theme.headerImageCropY ?? 50}%`,
                  }}
                />
                <button
                  type="button"
                  onClick={removeHeaderImage}
                  aria-label="Remove header image"
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <label className="block space-y-1">
                <span className="flex items-center justify-between text-[11.5px] text-[#5F6368]">
                  <span>Vertical crop</span>
                  <span>{theme.headerImageCropY ?? 50}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={theme.headerImageCropY ?? 50}
                  onChange={(e) => onChange({ ...theme, headerImageCropY: Number(e.target.value) })}
                  className="w-full accent-[#673AB7] cursor-pointer"
                  style={{ accentColor: theme.primaryColor }}
                />
              </label>
              <label className="block space-y-1">
                <span className="flex items-center justify-between text-[11.5px] text-[#5F6368]">
                  <span>Zoom</span>
                  <span>{(theme.headerImageZoom ?? 1).toFixed(1)}×</span>
                </span>
                <input
                  type="range"
                  min={1}
                  max={2.2}
                  step={0.1}
                  value={theme.headerImageZoom ?? 1}
                  onChange={(e) => onChange({ ...theme, headerImageZoom: Number(e.target.value) })}
                  className="w-full cursor-pointer"
                  style={{ accentColor: theme.primaryColor }}
                />
              </label>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full h-8 rounded-lg border border-[#DADCE0] text-[12.5px] text-[#3C4043] hover:bg-[#F8F9FA] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                Replace image
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full h-9 rounded-lg border border-[#DADCE0] text-[13px] font-medium text-[#3C4043] hover:bg-[#F8F9FA] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <ImagePlus className="w-4 h-4" />
              {extracting ? 'Extracting colors…' : 'Choose image'}
            </button>
          )}
          {uploadError && <p className="text-[11.5px] text-[#D93025]">{uploadError}</p>}

          <div className="pt-1">
            <ExpressiveSelect<FormBannerStyle>
              value={theme.bannerStyle}
              options={BANNER_OPTIONS}
              onChange={(bannerStyle) => onChange({ ...theme, bannerStyle })}
              ariaLabel="Header banner style"
              fullWidth
              accent={theme.primaryColor}
              accentTint={softTint}
            />
          </div>
        </section>

        {/* Extracted palette suggestions (from header image) */}
        {theme.suggestedPalette && theme.suggestedPalette.length > 0 && (
          <section className="space-y-2.5 pt-4 border-t border-[#ECEEF1]">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#5F6368]">
              Suggested from image
            </h3>
            <div className="flex flex-wrap gap-2 items-center">
              {theme.suggestedPalette.map((hex) => {
                const active = theme.primaryColor.toLowerCase() === hex.toLowerCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    title={`Use ${hex}`}
                    aria-label={`Suggested accent ${hex}`}
                    onClick={() => applyPrimary(hex)}
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${
                      active ? 'ring-2 ring-offset-2 ring-[#202124]/40' : ''
                    }`}
                    style={{ backgroundColor: hex }}
                  >
                    {active && <Check className="w-3.5 h-3.5 text-white" />}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Theme color presets + custom picker */}
        <section className="space-y-3 pt-4 border-t border-[#ECEEF1]">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#5F6368]">
            Color
          </h3>
          <div className="flex flex-wrap gap-2 items-center">
            {FORM_THEME_PRESETS.map((preset) => {
              const active = theme.primaryColor.toLowerCase() === preset.primaryColor.toLowerCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.name}
                  aria-label={preset.name}
                  onClick={() => applyPrimary(preset.primaryColor)}
                  className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${
                    active ? 'ring-2 ring-offset-2 ring-[#202124]/40' : ''
                  }`}
                  style={{ backgroundColor: preset.primaryColor }}
                >
                  {active && <Check className="w-3.5 h-3.5 text-white" />}
                </button>
              );
            })}
          </div>
          <ExpressiveColorPicker
            value={theme.primaryColor}
            onChange={applyPrimary}
            variant="row"
            label="Custom color"
            accent={theme.primaryColor}
            defaultHex="#673AB7"
          />
        </section>

        {/* 4 auto-computed Background Tint shades */}
        <section className="space-y-2.5 pt-4 border-t border-[#ECEEF1]">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#5F6368]">
            Background
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {bgShades.map((opt) => {
              const active = theme.backgroundColor.toLowerCase() === opt.value.toLowerCase();
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => onChange({ ...theme, backgroundColor: opt.value })}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-[12.5px] transition-colors cursor-pointer ${
                    active
                      ? 'border-[#202124]/45 font-medium text-[#202124]'
                      : 'border-[#E0E0E0] text-[#5F6368] hover:bg-[#F8F9FA]'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-full border border-[#DADCE0] shrink-0"
                    style={{ backgroundColor: opt.value }}
                  />
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </aside>
  );
}
