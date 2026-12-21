import { Check, Palette, X } from 'lucide-react';
import type { FormBannerStyle, FormFontFamily, FormTheme } from '../../lib/forms/types';
import { FORM_THEME_PRESETS, deriveSoftTint } from '../../lib/forms/engine';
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
];

const FONT_OPTIONS: { value: FormFontFamily; label: string; description: string }[] = [
  { value: 'sans', label: 'Clean Sans', description: 'Balanced modern readability' },
  { value: 'display', label: 'Editorial Display', description: 'Bold expressive headings' },
  { value: 'serif', label: 'Classic Serif', description: 'Formal academic tone' },
  { value: 'mono', label: 'Technical Mono', description: 'Crisp fixed-width look' },
];

export function FormThemeDrawer({ open, theme, onChange, onClose }: FormThemeDrawerProps) {
  if (!open) return null;

  const softTint = deriveSoftTint(theme.primaryColor);
  const bgOptions = [
    { label: 'Soft tint', value: softTint },
    { label: 'Pure gray', value: '#F5F5F7' },
    { label: 'Warm white', value: '#FAF8F5' },
    { label: 'Crisp white', value: '#FFFFFF' },
  ];

  const applyPrimary = (hex: string) => {
    onChange({
      ...theme,
      primaryColor: hex,
      backgroundColor: deriveSoftTint(hex),
    });
  };

  return (
    <aside
      data-testid="form-theme-drawer"
      aria-label="Theme customization"
      className="fixed right-0 top-16 bottom-0 w-full max-w-[300px] bg-white border-l border-[#E0E0E0] shadow-[-8px_0_24px_rgba(32,33,36,0.08)] z-40 flex flex-col animate-m3-pop"
    >
      <div className="px-5 py-4 border-b border-[#E0E0E0] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Palette className="w-4.5 h-4.5" style={{ color: theme.primaryColor }} />
          <h2 className="text-[15px] font-medium text-[#202124]">Theme</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close theme panel"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto thin-scrollbar p-5 space-y-6">
        {/* Banner style */}
        <section className="space-y-2.5">
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[#5F6368]">
            Header banner
          </h3>
          <ExpressiveSelect<FormBannerStyle>
            value={theme.bannerStyle}
            options={BANNER_OPTIONS}
            onChange={(bannerStyle) => onChange({ ...theme, bannerStyle })}
            ariaLabel="Header banner style"
            fullWidth
            accent={theme.primaryColor}
            accentTint={softTint}
          />
        </section>

        {/* Theme color presets + custom picker */}
        <section className="space-y-3">
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[#5F6368]">
            Theme color
          </h3>
          <div className="flex flex-wrap gap-2.5 items-center">
            {FORM_THEME_PRESETS.map((preset) => {
              const active = theme.primaryColor.toLowerCase() === preset.primaryColor.toLowerCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.name}
                  aria-label={preset.name}
                  onClick={() => applyPrimary(preset.primaryColor)}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${
                    active ? 'ring-2 ring-offset-2 ring-[#202124]/40' : ''
                  }`}
                  style={{ backgroundColor: preset.primaryColor }}
                >
                  {active && <Check className="w-4 h-4 text-white" />}
                </button>
              );
            })}
          </div>
          <ExpressiveColorPicker
            value={theme.primaryColor}
            onChange={applyPrimary}
            variant="row"
            label="Custom accent color"
            accent={theme.primaryColor}
            defaultHex="#673AB7"
          />
        </section>

        {/* Background tint */}
        <section className="space-y-2.5">
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[#5F6368]">
            Background
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {bgOptions.map((opt) => {
              const active = theme.backgroundColor.toLowerCase() === opt.value.toLowerCase();
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => onChange({ ...theme, backgroundColor: opt.value })}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-[12.5px] transition-colors cursor-pointer ${
                    active
                      ? 'border-[#202124]/40 font-medium text-[#202124]'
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

        {/* Font family */}
        <section className="space-y-2.5">
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[#5F6368]">
            Text style
          </h3>
          <ExpressiveSelect<FormFontFamily>
            value={theme.fontFamily}
            options={FONT_OPTIONS}
            onChange={(fontFamily) => onChange({ ...theme, fontFamily })}
            ariaLabel="Form font style"
            fullWidth
            accent={theme.primaryColor}
            accentTint={softTint}
          />
        </section>
      </div>
    </aside>
  );
}
