import type {
  SlideElement,
  SlideElementStyle,
  SlideLayoutDef,
  SlideLayoutKind,
  SlideLayoutPlaceholder,
  SlideMaster,
  SlidePage,
  SlideTheme,
  SlideThemeBundle,
  ThemeColorPalette,
  ThemeColorToken,
} from '../types.ts';
import { SLIDE_HEIGHT, SLIDE_THEMES, SLIDE_WIDTH, getThemeById, uid } from './themes.ts';

export const THEME_COLOR_TOKENS: { token: ThemeColorToken; label: string; group: 'neutral' | 'accent' }[] = [
  { token: 'dark1', label: 'Dark 1', group: 'neutral' },
  { token: 'light1', label: 'Light 1', group: 'neutral' },
  { token: 'dark2', label: 'Dark 2', group: 'neutral' },
  { token: 'light2', label: 'Light 2', group: 'neutral' },
  { token: 'accent1', label: 'Accent 1', group: 'accent' },
  { token: 'accent2', label: 'Accent 2', group: 'accent' },
  { token: 'accent3', label: 'Accent 3', group: 'accent' },
  { token: 'accent4', label: 'Accent 4', group: 'accent' },
  { token: 'accent5', label: 'Accent 5', group: 'accent' },
  { token: 'accent6', label: 'Accent 6', group: 'accent' },
];

export const DEFAULT_FONT_CHOICES = [
  'Plus Jakarta Sans',
  'DM Sans',
  'Lora',
  'JetBrains Mono',
  'Georgia',
  'Arial',
];

const THEME_EXTRA_ACCENTS: Record<string, Pick<ThemeColorPalette, 'accent2' | 'accent3' | 'accent4' | 'accent5' | 'accent6'>> = {
  'editorial-light': {
    accent2: '#0F9D58',
    accent3: '#F4B400',
    accent4: '#EA4335',
    accent5: '#7C3AED',
    accent6: '#0D9488',
  },
  'slate-studio': {
    accent2: '#818CF8',
    accent3: '#34D399',
    accent4: '#FB7185',
    accent5: '#FBBF24',
    accent6: '#22D3EE',
  },
  'forest-brief': {
    accent2: '#D97706',
    accent3: '#2563EB',
    accent4: '#BE123C',
    accent5: '#0D9488',
    accent6: '#65A30D',
  },
  'cobalt-pitch': {
    accent2: '#38BDF8',
    accent3: '#10B981',
    accent4: '#F43F5E',
    accent5: '#A78BFA',
    accent6: '#FB923C',
  },
  'warm-paper': {
    accent2: '#2F6F4E',
    accent3: '#1D4ED8',
    accent4: '#B45309',
    accent5: '#6D28D9',
    accent6: '#0F766E',
  },
};

export function ensureThemeTokens(theme: SlideTheme): SlideTheme & { colors: ThemeColorPalette; fonts: { major: string; minor: string } } {
  const extras = THEME_EXTRA_ACCENTS[theme.id] ?? THEME_EXTRA_ACCENTS['editorial-light'];
  const colors: ThemeColorPalette = theme.colors ?? {
    dark1: theme.primary,
    light1: theme.background,
    dark2: theme.secondary,
    light2: theme.surface,
    accent1: theme.accent,
    accent2: extras.accent2,
    accent3: extras.accent3,
    accent4: extras.accent4,
    accent5: extras.accent5,
    accent6: extras.accent6,
  };
  const fonts = theme.fonts ?? {
    major: theme.headingFont,
    minor: theme.bodyFont,
  };
  return {
    ...theme,
    background: colors.light1,
    surface: colors.light2,
    primary: colors.dark1,
    secondary: colors.dark2,
    accent: colors.accent1,
    headingFont: fonts.major,
    bodyFont: fonts.minor,
    colors,
    fonts,
  };
}

export function isThemeColorToken(value: unknown): value is ThemeColorToken {
  return (
    typeof value === 'string' &&
    ['dark1', 'light1', 'dark2', 'light2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'].includes(value)
  );
}

export function createDefaultLayouts(): SlideLayoutDef[] {
  return [
    {
      id: 'layout-title',
      kind: 'title',
      name: 'Title slide',
      placeholders: [
        {
          id: 'ph-title-accent',
          kind: 'caption',
          x: 72,
          y: 138,
          w: 72,
          h: 6,
          z: 3,
          style: { fillToken: 'accent1', radius: 3 },
        },
        {
          id: 'ph-title-main',
          kind: 'title',
          x: 72,
          y: 168,
          w: 816,
          h: 112,
          z: 1,
          defaultText: 'Presentation title',
          style: {
            fontSlot: 'major',
            fontSize: 54,
            fontWeight: 'bold',
            colorToken: 'dark1',
            textAlign: 'left',
            lineHeight: 1.12,
            padding: 8,
          },
        },
        {
          id: 'ph-title-sub',
          kind: 'subtitle',
          x: 72,
          y: 292,
          w: 620,
          h: 64,
          z: 2,
          defaultText: 'Subtitle, presenter name, and date',
          style: {
            fontSlot: 'minor',
            fontSize: 22,
            fontWeight: 'normal',
            colorToken: 'dark2',
            textAlign: 'left',
            lineHeight: 1.4,
            padding: 8,
          },
        },
      ],
    },
    {
      id: 'layout-title-body',
      kind: 'title-body',
      name: 'Title & body',
      placeholders: [
        {
          id: 'ph-tb-title',
          kind: 'title',
          x: 56,
          y: 44,
          w: 848,
          h: 64,
          z: 1,
          defaultText: 'Slide heading',
          style: {
            fontSlot: 'major',
            fontSize: 34,
            fontWeight: 'bold',
            colorToken: 'dark1',
            textAlign: 'left',
            padding: 6,
          },
        },
        {
          id: 'ph-tb-body',
          kind: 'body',
          x: 56,
          y: 140,
          w: 848,
          h: 340,
          z: 3,
          defaultText: '• Capture the core insight first\n• Support each point with concrete evidence\n• Close with clear owners and next steps',
          style: {
            fontSlot: 'minor',
            fontSize: 22,
            fontWeight: 'normal',
            colorToken: 'dark2',
            textAlign: 'left',
            lineHeight: 1.65,
            padding: 10,
          },
        },
      ],
      elements: [
        {
          id: 'le-tb-rule',
          type: 'line',
          x: 56,
          y: 114,
          w: 848,
          h: 4,
          rotation: 0,
          z: 2,
          style: { strokeToken: 'accent1', strokeWidth: 2, opacity: 0.35 },
        },
      ],
    },
    {
      id: 'layout-two-col',
      kind: 'two-col',
      name: 'Two columns',
      placeholders: [
        {
          id: 'ph-tc-title',
          kind: 'title',
          x: 56,
          y: 44,
          w: 848,
          h: 60,
          z: 1,
          defaultText: 'Comparison overview',
          style: {
            fontSlot: 'major',
            fontSize: 34,
            fontWeight: 'bold',
            colorToken: 'dark1',
            textAlign: 'left',
            padding: 6,
          },
        },
        {
          id: 'ph-tc-left',
          kind: 'body-left',
          x: 80,
          y: 158,
          w: 360,
          h: 292,
          z: 3,
          defaultText: 'Left column\n\nSummarize key requirements, baseline performance, or current state.',
          style: {
            fontSlot: 'minor',
            fontSize: 19,
            colorToken: 'dark2',
            textAlign: 'left',
            lineHeight: 1.55,
            padding: 8,
          },
        },
        {
          id: 'ph-tc-right',
          kind: 'body-right',
          x: 520,
          y: 158,
          w: 360,
          h: 292,
          z: 5,
          defaultText: 'Right column\n\nHighlight expected impact, milestone targets, and delivery plan.',
          style: {
            fontSlot: 'minor',
            fontSize: 19,
            colorToken: 'dark2',
            textAlign: 'left',
            lineHeight: 1.55,
            padding: 8,
          },
        },
      ],
      elements: [
        {
          id: 'le-tc-card-l',
          type: 'shape',
          shape: 'rounded',
          x: 56,
          y: 132,
          w: 408,
          h: 344,
          rotation: 0,
          z: 2,
          style: { fillToken: 'light2', radius: 12 },
        },
        {
          id: 'le-tc-card-r',
          type: 'shape',
          shape: 'rounded',
          x: 496,
          y: 132,
          w: 408,
          h: 344,
          rotation: 0,
          z: 4,
          style: { fillToken: 'light2', radius: 12 },
        },
      ],
    },
    {
      id: 'layout-section',
      kind: 'section',
      name: 'Section header',
      backgroundToken: 'accent1',
      placeholders: [
        {
          id: 'ph-sec-title',
          kind: 'section-title',
          x: 80,
          y: 205,
          w: 800,
          h: 120,
          z: 1,
          defaultText: 'Section divider',
          style: {
            fontSlot: 'major',
            fontSize: 48,
            fontWeight: 'bold',
            colorToken: 'light1',
            textAlign: 'left',
            lineHeight: 1.15,
            padding: 8,
          },
        },
      ],
    },
    {
      id: 'layout-title-only',
      kind: 'title-only',
      name: 'Title only',
      placeholders: [
        {
          id: 'ph-to-title',
          kind: 'title',
          x: 56,
          y: 44,
          w: 848,
          h: 64,
          z: 1,
          defaultText: 'Slide title',
          style: {
            fontSlot: 'major',
            fontSize: 34,
            fontWeight: 'bold',
            colorToken: 'dark1',
            textAlign: 'left',
            padding: 6,
          },
        },
      ],
    },
    {
      id: 'layout-blank',
      kind: 'blank',
      name: 'Blank',
      placeholders: [],
    },
  ];
}

export function buildThemeBundle(themeIdOrTheme?: string | SlideTheme): SlideThemeBundle {
  const base =
    typeof themeIdOrTheme === 'object' && themeIdOrTheme
      ? themeIdOrTheme
      : getThemeById(themeIdOrTheme);
  const theme = ensureThemeTokens(base);
  const master: SlideMaster = {
    id: `master-${theme.id}`,
    name: `${theme.name} Master`,
    backgroundToken: 'light1',
    fontMajor: theme.fonts.major,
    fontMinor: theme.fonts.minor,
    logo: null,
    footerText: '',
    showSlideNumber: false,
    elements: [],
  };
  return {
    themeId: theme.id,
    theme,
    master,
    layouts: createDefaultLayouts(),
  };
}

/**
 * Ensures any persisted themeBundle (or legacy themeId) resolves cleanly to a full 3-tier bundle.
 */
export function normalizeThemeBundle(rawBundle: unknown, fallbackThemeId?: string): SlideThemeBundle {
  if (rawBundle && typeof rawBundle === 'object') {
    const b = rawBundle as Partial<SlideThemeBundle>;
    const baseTheme = b.theme ? ensureThemeTokens(b.theme) : ensureThemeTokens(getThemeById(b.themeId ?? fallbackThemeId));
    const defaults = buildThemeBundle(baseTheme);
    const master: SlideMaster = {
      ...defaults.master,
      ...(b.master ?? {}),
    };
    const layouts = Array.isArray(b.layouts) && b.layouts.length > 0 ? b.layouts : defaults.layouts;
    return {
      themeId: b.themeId ?? baseTheme.id,
      theme: baseTheme,
      master,
      layouts,
    };
  }
  return buildThemeBundle(fallbackThemeId ?? SLIDE_THEMES[0].id);
}

/**
 * Applies a preset theme ID onto an existing bundle while optionally keeping custom master logo/footer/layouts.
 */
export function switchBundlePreset(
  current: SlideThemeBundle,
  presetId: string,
  preserveMasterLogo = true,
): SlideThemeBundle {
  const presetTheme = ensureThemeTokens(getThemeById(presetId));
  return {
    themeId: presetTheme.id,
    theme: presetTheme,
    master: {
      ...current.master,
      id: `master-${presetTheme.id}`,
      name: `${presetTheme.name} Master`,
      background: undefined,
      backgroundToken: 'light1',
      fontMajor: presetTheme.fonts.major,
      fontMinor: presetTheme.fonts.minor,
      logo: preserveMasterLogo ? current.master.logo ?? null : null,
    },
    layouts: current.layouts.length > 0 ? current.layouts : createDefaultLayouts(),
  };
}

/**
 * Keeps legacy theme flat properties synced when color tokens or font pair change in the Theme Builder.
 */
export function recomputeBundleTheme(bundle: SlideThemeBundle): SlideThemeBundle {
  const colors = bundle.theme.colors ?? ensureThemeTokens(bundle.theme).colors;
  const fonts = {
    major: bundle.master.fontMajor || bundle.theme.fonts?.major || bundle.theme.headingFont,
    minor: bundle.master.fontMinor || bundle.theme.fonts?.minor || bundle.theme.bodyFont,
  };
  return {
    ...bundle,
    theme: {
      ...bundle.theme,
      background: colors.light1,
      surface: colors.light2,
      primary: colors.dark1,
      secondary: colors.dark2,
      accent: colors.accent1,
      text: colors.dark2,
      headingFont: fonts.major,
      bodyFont: fonts.minor,
      colors,
      fonts,
    },
  };
}

export function resolveThemeColor(
  token: ThemeColorToken | undefined,
  rawHex: string | undefined,
  bundle: SlideThemeBundle,
  fallbackHex: string,
): string {
  const colors = bundle.theme.colors ?? ensureThemeTokens(bundle.theme).colors;
  if (rawHex && rawHex.trim()) return rawHex;
  if (token && colors[token]) return colors[token];
  return fallbackHex;
}

export function resolveThemeFont(
  fontSlot: 'major' | 'minor' | undefined,
  rawFont: string | undefined,
  bundle: SlideThemeBundle,
  fallbackSlot: 'major' | 'minor' = 'minor',
): string {
  if (rawFont && rawFont.trim()) return rawFont;
  const effectiveSlot = fontSlot ?? fallbackSlot;
  if (effectiveSlot === 'major') {
    return bundle.master.fontMajor || bundle.theme.fonts?.major || bundle.theme.headingFont || 'Plus Jakarta Sans';
  }
  return bundle.master.fontMinor || bundle.theme.fonts?.minor || bundle.theme.bodyFont || 'DM Sans';
}

export function findLayout(bundle: SlideThemeBundle, layoutIdOrKind?: string): SlideLayoutDef | undefined {
  if (!layoutIdOrKind) return undefined;
  return bundle.layouts.find((l) => l.id === layoutIdOrKind || l.kind === layoutIdOrKind);
}

/**
 * 3-tier cascading background resolution: Slide -> Layout -> Master -> Theme light1.
 */
export function resolveSlideBackground(slide: SlidePage, bundle: SlideThemeBundle): string {
  const colors = bundle.theme.colors ?? ensureThemeTokens(bundle.theme).colors;
  if (slide.background) return slide.background;
  if (slide.backgroundToken && colors[slide.backgroundToken]) return colors[slide.backgroundToken];

  const layout = findLayout(bundle, slide.layoutId);
  if (layout?.background) return layout.background;
  if (layout?.backgroundToken && colors[layout.backgroundToken]) return colors[layout.backgroundToken];

  if (bundle.master.background) return bundle.master.background;
  if (bundle.master.backgroundToken && colors[bundle.master.backgroundToken]) {
    return colors[bundle.master.backgroundToken];
  }
  return colors.light1 || bundle.theme.background || '#FFFFFF';
}

export function resolvePlaceholderById(
  bundle: SlideThemeBundle,
  layoutId: string | undefined,
  placeholderId: string | undefined,
): SlideLayoutPlaceholder | undefined {
  if (!placeholderId) return undefined;
  const layout = findLayout(bundle, layoutId);
  return layout?.placeholders.find((p) => p.id === placeholderId);
}

/**
 * Resolves a single element through Theme -> Master -> Layout placeholder -> Slide element overrides.
 * Returns a fully concrete SlideElement (with real hex colors & font names) for rendering/export.
 */
export function resolveElement(
  el: SlideElement,
  slide: SlidePage,
  bundle: SlideThemeBundle,
): SlideElement {
  const ph = resolvePlaceholderById(bundle, slide.layoutId, el.placeholderId);
  const overridden = new Set(el.overriddenFields ?? []);
  const colors = bundle.theme.colors ?? ensureThemeTokens(bundle.theme).colors;

  const x = ph && !overridden.has('x') && (el.overriddenFields ? true : false) ? ph.x : el.x;
  const y = ph && !overridden.has('y') && (el.overriddenFields ? true : false) ? ph.y : el.y;
  const w = ph && !overridden.has('w') && (el.overriddenFields ? true : false) ? ph.w : el.w;
  const h = ph && !overridden.has('h') && (el.overriddenFields ? true : false) ? ph.h : el.h;
  const rotation = ph && !overridden.has('rotation') && (el.overriddenFields ? true : false) ? (ph.rotation ?? 0) : el.rotation;

  const mergedStyle: SlideElementStyle = {
    ...(ph?.style ?? {}),
    ...(el.style ?? {}),
  };

  // Resolve themed colors unless explicitly overridden with a raw hex
  const fill = mergedStyle.fill
    ? mergedStyle.fill
    : mergedStyle.fillToken
      ? colors[mergedStyle.fillToken]
      : undefined;

  const stroke = mergedStyle.stroke
    ? mergedStyle.stroke
    : mergedStyle.strokeToken
      ? colors[mergedStyle.strokeToken]
      : undefined;

  const color = mergedStyle.color
    ? mergedStyle.color
    : mergedStyle.colorToken
      ? colors[mergedStyle.colorToken]
      : undefined;

  // If element explicitly has fontFamily, use it; otherwise cascade fontSlot -> Master -> Theme
  const hasExplicitFont = Boolean(el.style?.fontFamily && (!el.overriddenFields || overridden.has('style.fontFamily')));
  const fontSlot = mergedStyle.fontSlot ?? (ph?.kind === 'title' || ph?.kind === 'section-title' ? 'major' : 'minor');
  const fontFamily = hasExplicitFont
    ? el.style.fontFamily
    : resolveThemeFont(fontSlot, ph?.style.fontFamily, bundle, fontSlot);

  // Also ensure dropShadow/color fallback cleanly
  return {
    ...el,
    x,
    y,
    w,
    h,
    rotation,
    style: {
      ...mergedStyle,
      fill,
      stroke,
      color,
      fontFamily,
    },
  };
}

/**
 * Returns all effective visual elements for a slide including Master decorative elements,
 * Master logo, Layout non-placeholder elements, and resolved Slide elements.
 */
export function resolveSlideElements(
  slide: SlidePage,
  bundle: SlideThemeBundle,
  options?: { slideNumber?: number; showSlideNumber?: boolean; includeMaster?: boolean },
): {
  background: string;
  masterElements: SlideElement[];
  layoutElements: SlideElement[];
  slideElements: SlideElement[];
  allElements: SlideElement[];
} {
  const background = resolveSlideBackground(slide, bundle);
  const includeMaster = options?.includeMaster !== false;
  const masterElements: SlideElement[] = [];

  if (includeMaster) {
    if (bundle.master.elements) {
      for (const me of bundle.master.elements) {
        masterElements.push({
          ...resolveElement(me, slide, bundle),
          z: -100 + (me.z ?? 0),
        });
      }
    }
    if (bundle.master.logo && bundle.master.logo.src) {
      masterElements.push({
        id: '__master_logo__',
        type: 'image',
        isMasterLogo: true,
        x: bundle.master.logo.x,
        y: bundle.master.logo.y,
        w: bundle.master.logo.w,
        h: bundle.master.logo.h,
        rotation: 0,
        z: -90,
        src: bundle.master.logo.src,
        style: { opacity: bundle.master.logo.opacity ?? 1 },
      });
    }
    if (bundle.master.footerText && bundle.master.footerText.trim()) {
      masterElements.push({
        id: '__master_footer__',
        type: 'text',
        x: 40,
        y: SLIDE_HEIGHT - 30,
        w: 520,
        h: 22,
        rotation: 0,
        z: -85,
        text: bundle.master.footerText,
        style: {
          fontSlot: 'minor',
          fontFamily: resolveThemeFont('minor', undefined, bundle),
          fontSize: 11,
          color: resolveThemeColor('dark2', undefined, bundle, '#64748B'),
          opacity: 0.75,
          padding: 0,
        },
      });
    }
  }

  const layout = findLayout(bundle, slide.layoutId);
  const layoutElements: SlideElement[] = (layout?.elements ?? []).map((le) => ({
    ...resolveElement(le, slide, bundle),
    z: -50 + (le.z ?? 0),
  }));

  const slideElements = slide.elements.map((el) => resolveElement(el, slide, bundle));

  return {
    background,
    masterElements,
    layoutElements,
    slideElements,
    allElements: [...masterElements, ...layoutElements, ...slideElements],
  };
}

/**
 * Creates a SlidePage linked to a layout where placeholder elements store ONLY placeholderId + content
 * (and an empty overriddenFields array so changing the Master/Layout updates them live!).
 */
export function createSlideFromLayout(layoutIdOrKind: SlideLayoutKind | string, bundle: SlideThemeBundle): SlidePage {
  const layout = findLayout(bundle, layoutIdOrKind) ?? findLayout(bundle, 'blank') ?? bundle.layouts[0];
  const elements: SlideElement[] = (layout?.placeholders ?? []).map((ph) => {
    const isShapePlaceholder = ph.kind === 'caption' && !ph.defaultText;
    return {
      id: uid('el'),
      type: isShapePlaceholder ? 'shape' : 'text',
      shape: isShapePlaceholder ? 'rect' : undefined,
      placeholderId: ph.id,
      overriddenFields: [],
      x: ph.x,
      y: ph.y,
      w: ph.w,
      h: ph.h,
      rotation: ph.rotation ?? 0,
      z: ph.z,
      text: ph.defaultText,
      // Store empty style so everything cascades from Layout placeholder -> Master -> Theme
      style: {},
    };
  });
  return {
    id: uid('slide'),
    layoutId: layout?.id,
    notes: '',
    elements,
  };
}

/**
 * Applies a layout to an existing slide, mapping existing title/body text into matching placeholders
 * so content is preserved when switching layouts!
 */
export function applyLayoutPreservingContent(
  slide: SlidePage,
  layoutIdOrKind: SlideLayoutKind | string,
  bundle: SlideThemeBundle,
): SlidePage {
  const layout = findLayout(bundle, layoutIdOrKind) ?? findLayout(bundle, 'blank');
  if (!layout) return slide;

  const prevTitle = slide.elements.find((e) => e.type === 'text' && (e.placeholderId?.includes('title') || e.y < 140))?.text;
  const prevBodies = slide.elements
    .filter((e) => e.type === 'text' && !(e.placeholderId?.includes('title') || e.y < 140) && e.text)
    .map((e) => e.text as string);

  let bodyCursor = 0;
  const nextEls: SlideElement[] = layout.placeholders.map((ph) => {
    const isShapePlaceholder = ph.kind === 'caption' && !ph.defaultText;
    let text = ph.defaultText;
    if (ph.kind === 'title' || ph.kind === 'section-title') {
      if (prevTitle) text = prevTitle;
    } else if (!isShapePlaceholder && prevBodies[bodyCursor]) {
      text = prevBodies[bodyCursor++];
    }
    return {
      id: uid('el'),
      type: isShapePlaceholder ? 'shape' : 'text',
      shape: isShapePlaceholder ? 'rect' : undefined,
      placeholderId: ph.id,
      overriddenFields: [],
      x: ph.x,
      y: ph.y,
      w: ph.w,
      h: ph.h,
      rotation: ph.rotation ?? 0,
      z: ph.z,
      text,
      style: {},
    };
  });

  // Preserve non-placeholder user objects (images, shapes, charts, connectors, tables, wordart)
  const preservedExtras = slide.elements.filter((e) => !e.placeholderId && e.type !== 'text');
  return {
    ...slide,
    layoutId: layout.id,
    elements: [...nextEls, ...preservedExtras],
  };
}

/**
 * Resets a placeholder-linked element so all position/size/style properties cascade cleanly from its Layout again.
 */
export function resetElementToLayout(el: SlideElement): SlideElement {
  if (!el.placeholderId) return el;
  return {
    ...el,
    overriddenFields: [],
    style: {},
  };
}

/**
 * Updates an element patch and records which fields are explicitly overridden on placeholder elements.
 */
export function applyElementOverridePatch(el: SlideElement, patch: Partial<SlideElement>): SlideElement {
  if (!el.placeholderId) {
    return { ...el, ...patch };
  }
  const overridden = new Set(el.overriddenFields ?? []);
  (['x', 'y', 'w', 'h', 'rotation'] as const).forEach((k) => {
    if (k in patch && patch[k] !== undefined) overridden.add(k);
  });
  if (patch.style) {
    for (const k of Object.keys(patch.style)) {
      overridden.add(`style.${k}`);
    }
  }
  return {
    ...el,
    ...patch,
    overriddenFields: Array.from(overridden),
  };
}

// --- Smart Diagrams Generator (Timeline, Hierarchy, Process, Cycle) ---

export type SmartDiagramKind = 'timeline' | 'hierarchy' | 'process' | 'cycle';

export interface SmartDiagramItem {
  id: string;
  title: string;
  subtitle?: string;
}

export function generateSmartDiagramElements(options: {
  kind: SmartDiagramKind;
  items: SmartDiagramItem[];
  accentToken: ThemeColorToken;
  bundle: SlideThemeBundle;
  baseZ?: number;
}): SlideElement[] {
  const { kind, items, accentToken, baseZ = 10 } = options;
  const count = Math.max(2, Math.min(6, items.length));
  const safeItems = items.slice(0, count);
  const groupId = uid('grp');
  const els: SlideElement[] = [];
  let z = baseZ;

  const accentTokens: ThemeColorToken[] = [accentToken, 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'];
  const getToken = (i: number): ThemeColorToken => accentTokens[i % accentTokens.length];

  if (kind === 'timeline') {
    const startX = 72;
    const totalW = SLIDE_WIDTH - 144;
    const midY = 270;
    // Horizontal timeline spine
    els.push({
      id: uid('el'),
      type: 'line',
      groupId,
      x: startX,
      y: midY - 2,
      w: totalW,
      h: 4,
      rotation: 0,
      z: z++,
      style: { strokeToken: accentToken, strokeWidth: 4 },
    });
    const step = totalW / Math.max(1, count - 1);
    safeItems.forEach((item, i) => {
      const cx = count === 1 ? SLIDE_WIDTH / 2 : startX + i * step;
      const above = i % 2 === 0;
      const nodeR = 14;
      els.push({
        id: uid('el'),
        type: 'shape',
        shape: 'ellipse',
        groupId,
        x: cx - nodeR,
        y: midY - nodeR,
        w: nodeR * 2,
        h: nodeR * 2,
        rotation: 0,
        z: z++,
        style: { fillToken: getToken(i), strokeToken: 'light1', strokeWidth: 3 },
      });
      const boxW = Math.min(180, Math.max(120, totalW / count - 12));
      const boxH = 86;
      const bx = Math.max(24, Math.min(SLIDE_WIDTH - boxW - 24, cx - boxW / 2));
      const by = above ? midY - nodeR - boxH - 20 : midY + nodeR + 20;
      els.push({
        id: uid('el'),
        type: 'shape',
        shape: 'rounded',
        groupId,
        x: bx,
        y: by,
        w: boxW,
        h: boxH,
        rotation: 0,
        z: z++,
        style: { fillToken: 'light2', strokeToken: getToken(i), strokeWidth: 1.5, radius: 10 },
      });
      els.push({
        id: uid('el'),
        type: 'text',
        groupId,
        x: bx + 8,
        y: by + 8,
        w: boxW - 16,
        h: boxH - 16,
        rotation: 0,
        z: z++,
        text: item.subtitle ? `${item.title}\n${item.subtitle}` : item.title,
        style: {
          fontSlot: 'minor',
          fontSize: 13,
          fontWeight: 'semibold',
          colorToken: 'dark1',
          textAlign: 'center',
          lineHeight: 1.35,
          padding: 4,
          autofit: 'shrink',
        },
      });
    });
    return els;
  }

  if (kind === 'process') {
    const padX = 56;
    const gap = 36;
    const totalW = SLIDE_WIDTH - padX * 2;
    const cardW = (totalW - gap * (count - 1)) / count;
    const cardH = 150;
    const cy = (SLIDE_HEIGHT - cardH) / 2;
    const nodeIds: string[] = [];

    safeItems.forEach((item, i) => {
      const id = uid('el');
      nodeIds.push(id);
      const x = padX + i * (cardW + gap);
      els.push({
        id,
        type: 'shape',
        shape: 'rounded',
        groupId,
        x,
        y: cy,
        w: cardW,
        h: cardH,
        rotation: 0,
        z: z++,
        style: { fillToken: getToken(i), radius: 12 },
      });
      els.push({
        id: uid('el'),
        type: 'text',
        groupId,
        x: x + 12,
        y: cy + 20,
        w: cardW - 24,
        h: cardH - 36,
        rotation: 0,
        z: z++,
        text: item.subtitle ? `${i + 1}. ${item.title}\n\n${item.subtitle}` : `${i + 1}. ${item.title}`,
        style: {
          fontSlot: 'minor',
          fontSize: 15,
          fontWeight: 'semibold',
          colorToken: 'light1',
          textAlign: 'center',
          lineHeight: 1.35,
          padding: 4,
          autofit: 'shrink',
        },
      });
    });
    for (let i = 0; i < nodeIds.length - 1; i++) {
      els.push({
        id: uid('el'),
        type: 'connector',
        groupId,
        x: 0,
        y: 0,
        w: 40,
        h: 40,
        rotation: 0,
        z: z++,
        connector: {
          route: 'straight',
          start: { elementId: nodeIds[i], port: 'e' },
          end: { elementId: nodeIds[i + 1], port: 'w' },
          startArrow: 'none',
          endArrow: 'arrow',
        },
        style: { strokeToken: 'dark2', strokeWidth: 2.5 },
      });
    }
    return els;
  }

  if (kind === 'hierarchy') {
    const rootId = uid('el');
    const rootW = 240;
    const rootH = 74;
    const rootX = (SLIDE_WIDTH - rootW) / 2;
    const rootY = 124;
    els.push({
      id: rootId,
      type: 'shape',
      shape: 'rounded',
      groupId,
      x: rootX,
      y: rootY,
      w: rootW,
      h: rootH,
      rotation: 0,
      z: z++,
      style: { fillToken: accentToken, radius: 10 },
    });
    els.push({
      id: uid('el'),
      type: 'text',
      groupId,
      x: rootX + 10,
      y: rootY + 10,
      w: rootW - 20,
      h: rootH - 20,
      rotation: 0,
      z: z++,
      text: safeItems[0].subtitle ? `${safeItems[0].title}\n${safeItems[0].subtitle}` : safeItems[0].title,
      style: {
        fontSlot: 'major',
        fontSize: 16,
        fontWeight: 'bold',
        colorToken: 'light1',
        textAlign: 'center',
        lineHeight: 1.3,
        padding: 4,
        autofit: 'shrink',
      },
    });
    const children = safeItems.slice(1);
    const padX = 56;
    const gap = 24;
    const cw = Math.min(200, (SLIDE_WIDTH - padX * 2 - gap * Math.max(0, children.length - 1)) / Math.max(1, children.length));
    const totalCW = children.length * cw + Math.max(0, children.length - 1) * gap;
    const startX = (SLIDE_WIDTH - totalCW) / 2;
    const cy = 296;
    const ch = 88;
    children.forEach((child, idx) => {
      const cid = uid('el');
      const cx = startX + idx * (cw + gap);
      els.push({
        id: cid,
        type: 'shape',
        shape: 'rounded',
        groupId,
        x: cx,
        y: cy,
        w: cw,
        h: ch,
        rotation: 0,
        z: z++,
        style: { fillToken: 'light2', strokeToken: getToken(idx + 1), strokeWidth: 2, radius: 10 },
      });
      els.push({
        id: uid('el'),
        type: 'text',
        groupId,
        x: cx + 8,
        y: cy + 10,
        w: cw - 16,
        h: ch - 20,
        rotation: 0,
        z: z++,
        text: child.subtitle ? `${child.title}\n${child.subtitle}` : child.title,
        style: {
          fontSlot: 'minor',
          fontSize: 14,
          fontWeight: 'semibold',
          colorToken: 'dark1',
          textAlign: 'center',
          lineHeight: 1.3,
          padding: 4,
          autofit: 'shrink',
        },
      });
      els.push({
        id: uid('el'),
        type: 'connector',
        groupId,
        x: 0,
        y: 0,
        w: 40,
        h: 40,
        rotation: 0,
        z: z++,
        connector: {
          route: 'elbow',
          start: { elementId: rootId, port: 's' },
          end: { elementId: cid, port: 'n' },
          endArrow: 'arrow',
        },
        style: { strokeToken: 'dark2', strokeWidth: 2 },
      });
    });
    return els;
  }

  // cycle
  const cx = SLIDE_WIDTH / 2;
  const cy = SLIDE_HEIGHT / 2;
  const radius = 152;
  const nw = 160;
  const nh = 74;
  const nodeIds: { id: string; angle: number }[] = [];

  safeItems.forEach((item, i) => {
    const angle = -Math.PI / 2 + (i * Math.PI * 2) / count;
    const x = cx + Math.cos(angle) * radius - nw / 2;
    const y = cy + Math.sin(angle) * radius - nh / 2;
    const id = uid('el');
    nodeIds.push({ id, angle });
    els.push({
      id,
      type: 'shape',
      shape: 'rounded',
      groupId,
      x: Math.round(x),
      y: Math.round(y),
      w: nw,
      h: nh,
      rotation: 0,
      z: z++,
      style: { fillToken: getToken(i), radius: 14 },
    });
    els.push({
      id: uid('el'),
      type: 'text',
      groupId,
      x: Math.round(x) + 10,
      y: Math.round(y) + 10,
      w: nw - 20,
      h: nh - 20,
      rotation: 0,
      z: z++,
      text: item.subtitle ? `${item.title}\n${item.subtitle}` : item.title,
      style: {
        fontSlot: 'minor',
        fontSize: 14,
        fontWeight: 'semibold',
        colorToken: 'light1',
        textAlign: 'center',
        lineHeight: 1.3,
        padding: 4,
        autofit: 'shrink',
      },
    });
  });

  const bestPortForAngle = (ang: number): 'n' | 'e' | 's' | 'w' => {
    const norm = ((ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    if (norm < Math.PI * 0.25 || norm >= Math.PI * 1.75) return 'e';
    if (norm < Math.PI * 0.75) return 's';
    if (norm < Math.PI * 1.25) return 'w';
    return 'n';
  };

  for (let i = 0; i < nodeIds.length; i++) {
    const a = nodeIds[i];
    const b = nodeIds[(i + 1) % nodeIds.length];
    const angleAB = Math.atan2(Math.sin(b.angle) - Math.sin(a.angle), Math.cos(b.angle) - Math.cos(a.angle));
    els.push({
      id: uid('el'),
      type: 'connector',
      groupId,
      x: 0,
      y: 0,
      w: 40,
      h: 40,
      rotation: 0,
      z: z++,
      connector: {
        route: 'curved',
        start: { elementId: a.id, port: bestPortForAngle(angleAB) },
        end: { elementId: b.id, port: bestPortForAngle(angleAB + Math.PI) },
        endArrow: 'arrow',
      },
      style: { strokeToken: 'dark2', strokeWidth: 2 },
    });
  }

  return els;
}
