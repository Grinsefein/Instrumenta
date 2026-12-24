import type { FormBannerStyle, FormFontFamily } from '../../lib/forms/types';
import { sanitizeMediaSrc } from '../../lib/forms/themeUtils';

export function formFontClass(font: FormFontFamily): string {
  switch (font) {
    case 'serif':
      return 'font-serif';
    case 'display':
      return 'font-display';
    case 'mono':
      return 'font-mono';
    default:
      return 'font-sans';
  }
}

export function FormBanner({
  primaryColor,
  bannerStyle,
  imageUrl,
  cropY = 50,
  zoom = 1,
  heightClass = 'h-28 sm:h-40',
}: {
  primaryColor: string;
  bannerStyle: FormBannerStyle;
  imageUrl?: string | null;
  cropY?: number;
  zoom?: number;
  heightClass?: string;
}) {
  if (bannerStyle === 'minimal') return null;

  const safeImg = bannerStyle === 'image' ? sanitizeMediaSrc(imageUrl) : null;
  if (bannerStyle === 'image' && safeImg) {
    const safeCrop = Math.max(0, Math.min(100, Number.isFinite(cropY) ? cropY : 50));
    const safeZoom = Math.max(1, Math.min(2.5, Number.isFinite(zoom) ? zoom : 1));
    return (
      <div
        className={`w-full ${heightClass} rounded-t-[8px] relative overflow-hidden shrink-0 bg-[#F1F3F4]`}
        aria-hidden="true"
      >
        <img
          src={safeImg}
          alt=""
          className="w-full h-full object-cover select-none pointer-events-none transition-transform duration-150"
          style={{
            objectPosition: `50% ${safeCrop}%`,
            transform: safeZoom > 1 ? `scale(${safeZoom})` : undefined,
            transformOrigin: `50% ${safeCrop}%`,
          }}
        />
      </div>
    );
  }

  if (bannerStyle === 'solid') {
    return (
      <div
        className={`w-full ${heightClass} rounded-t-[8px] shrink-0`}
        style={{ backgroundColor: primaryColor }}
        aria-hidden="true"
      />
    );
  }

  if (bannerStyle === 'geometric') {
    return (
      <div
        className={`w-full ${heightClass} rounded-t-[8px] relative overflow-hidden shrink-0`}
        style={{ backgroundColor: primaryColor }}
        aria-hidden="true"
      >
        <svg className="absolute inset-0 w-full h-full opacity-25" viewBox="0 0 800 200" preserveAspectRatio="xMidYMid slice">
          <circle cx="110" cy="40" r="95" fill="#FFFFFF" />
          <circle cx="680" cy="175" r="120" fill="#FFFFFF" />
          <polygon points="360,200 470,20 580,200" fill="#FFFFFF" opacity="0.5" />
          <rect x="210" y="120" width="90" height="90" rx="14" transform="rotate(18 255 165)" fill="#FFFFFF" opacity="0.35" />
        </svg>
      </div>
    );
  }

  // gradient default
  return (
    <div
      className={`w-full ${heightClass} rounded-t-[8px] relative overflow-hidden shrink-0`}
      style={{
        background: `linear-gradient(125deg, ${primaryColor} 0%, ${primaryColor}CC 52%, ${primaryColor}88 100%)`,
      }}
      aria-hidden="true"
    >
      <div className="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-white/12" />
      <div className="absolute left-12 -bottom-16 w-48 h-48 rounded-full bg-black/10" />
    </div>
  );
}

/** Accessible pill switch matching Google Forms aesthetic */
export function FormSwitch({
  checked,
  onChange,
  label,
  accent = '#673AB7',
  testId,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  accent?: string;
  testId?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      data-testid={testId}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 cursor-pointer"
      style={{ backgroundColor: checked ? `${accent}66` : '#DADCE0' }}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full shadow-sm transition-transform ${
          checked ? 'translate-x-4.5' : 'translate-x-0.5'
        }`}
        style={{ backgroundColor: checked ? accent : '#FFFFFF' }}
      />
    </button>
  );
}
