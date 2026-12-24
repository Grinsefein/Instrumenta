import type { MenuDefinition } from '../../components/EditorShell';
import type {
  DocMeta,
  ShapeVariant,
  SlideElement,
  SlideLayoutKind,
  SlidePage,
  SlideTheme,
  SlideTransitionKind,
} from '../types';
import type { TranslationKey } from '../i18n';
import { exportSlidesJson, exportSlidesPptx, exportSlideSvg, exportSlidesTxt } from '../export/exporters';
import { SLIDE_THEMES } from '../slides/themes';
import type { SlidesDialogKind, SlidesViewSettings } from '../../components/slides/SlidesMenuDialogs';

export interface BuildSlidesMenusInput {
  docId: string;
  meta: DocMeta;
  slides: SlidePage[];
  activeSlide: SlidePage | undefined;
  activeSlideIdx: number;
  selectedEl: SlideElement | null;
  theme: SlideTheme;
  themeId: string;
  settings: SlidesViewSettings;
  canEdit: boolean;
  t: (key: TranslationKey) => string;
  onNavigate: (path: string) => void;
  onUpdateSettings: (patch: Partial<SlidesViewSettings>) => void;
  onOpenDialog: (dialog: SlidesDialogKind) => void;
  onCreateNewDeck: () => void;
  onMakeCopy: () => void;
  onOpenShare: () => void;
  onOpenMove: () => void;
  onOpenHistory: () => void;
  onOpenComments: () => void;
  onOpenDesignTab: (tab: 'theme' | 'background' | 'transition' | 'format') => void;
  onOpenImageUpload: () => void;
  onJumpRename: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onCutElement: () => void;
  onCopyElement: () => void;
  onPasteElement: () => void;
  onDuplicate: () => void;
  onDeleteSelected: () => void;
  onAddSlide: (layout: SlideLayoutKind) => void;
  onDuplicateSlide: (idx: number) => void;
  onDeleteSlide: (idx: number) => void;
  onToggleSkipSlide: (idx: number) => void;
  onReorderSlide: (from: number, to: number) => void;
  onApplyLayout: (idx: number, layout: SlideLayoutKind) => void;
  onApplyTheme: (themeId: string) => void;
  onSetTransition: (kind: SlideTransitionKind, durationMs: number) => void;
  onAddTextBox: (variant?: 'body' | 'wordart') => void;
  onAddShape: (variant: ShapeVariant) => void;
  onAddLine: () => void;
  onUpdateElementStyle: (patch: Partial<SlideElement['style']>) => void;
  onTransformElementText: (mode: 'lower' | 'upper' | 'title') => void;
  onClearFormatting: () => void;
  onShiftZ: (dir: 'front' | 'back' | 'forward' | 'backward') => void;
  onAlignElement: (pos: 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom') => void;
  onRotateElement: (deltaDeg: number) => void;
  onToggleFullscreen: () => void;
  onNotify: (msg: string) => void;
}

const LANG_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'de', label: 'Deutsch' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
  { code: 'it', label: 'Italiano' },
];

export function buildSlidesMenus(ctx: BuildSlidesMenusInput): MenuDefinition[] {
  const { meta, slides, activeSlide, activeSlideIdx, selectedEl, theme, themeId, settings, canEdit, t } = ctx;
  const hasEl = Boolean(selectedEl);
  const blockExport =
    !canEdit &&
    Boolean(meta.securityRestrictions?.disableViewerDownloadPrintCopy ?? meta.disableDownloadCopyPrint);

  return [
    // 1. FILE
    {
      label: t('menuFile'),
      items: [
        {
          label: 'New',
          children: [
            { label: 'Presentation', onClick: ctx.onCreateNewDeck },
            { label: 'From template gallery', onClick: () => ctx.onNavigate('/slides') },
          ],
        },
        {
          label: 'Make a copy',
          disabled: blockExport,
          children: [
            { label: 'Entire presentation', onClick: ctx.onMakeCopy },
            { label: 'Selected slide', disabled: !canEdit || !activeSlide, onClick: () => ctx.onDuplicateSlide(activeSlideIdx) },
          ],
        },
        {
          label: 'Share',
          dividerBefore: true,
          children: [
            { label: 'Share with others', onClick: ctx.onOpenShare },
            {
              label: 'Copy share link',
              onClick: () => {
                navigator.clipboard?.writeText(`${window.location.origin}/slides/${meta.id}`).catch(() => {});
                ctx.onNotify('Share link copied to clipboard');
              },
            },
          ],
        },
        {
          label: 'Email',
          children: [{ label: 'Email this file', onClick: () => ctx.onOpenDialog('email') }],
        },
        {
          label: 'Download',
          disabled: blockExport,
          children: [
            { label: 'Microsoft PowerPoint (.pptx)', disabled: blockExport, onClick: () => void exportSlidesPptx(meta.title, slides, theme) },
            { label: 'PDF Document (.pdf)', disabled: blockExport, onClick: () => window.print() },
            { label: 'Plain Text (.txt)', disabled: blockExport, onClick: () => exportSlidesTxt(meta.title, slides) },
            { label: 'Current slide (.svg)', disabled: blockExport, onClick: () => activeSlide && exportSlideSvg(meta.title, activeSlide, theme, activeSlideIdx) },
            { label: 'Deck backup (.json)', disabled: blockExport, onClick: () => exportSlidesJson(meta.title, slides, themeId) },
          ],
        },
        { label: 'Rename', dividerBefore: true, onClick: ctx.onJumpRename, disabled: !canEdit },
        { label: 'Move', onClick: ctx.onOpenMove },
        { label: 'Move to trash', onClick: () => ctx.onOpenDialog('confirmDelete'), disabled: !canEdit },
        {
          label: t('versionHistory'),
          dividerBefore: true,
          children: [{ label: 'See version history', shortcut: 'Ctrl+Alt+Shift+H', onClick: ctx.onOpenHistory }],
        },
        { label: 'Details', dividerBefore: true, onClick: () => ctx.onOpenDialog('details') },
        { label: 'Security limitations', onClick: () => ctx.onOpenDialog('security') },
        {
          label: 'Language',
          children: LANG_OPTIONS.map((lang) => ({
            label: lang.label,
            checked: settings.docLanguage === lang.code,
            onClick: () => ctx.onUpdateSettings({ docLanguage: lang.code }),
          })),
        },
        { label: 'Page setup', dividerBefore: true, onClick: () => ctx.onOpenDialog('pageSetup') },
        { label: t('printPdf'), shortcut: 'Ctrl+P', disabled: blockExport, onClick: () => window.print() },
      ],
    },

    // 2. EDIT
    {
      label: t('menuEdit'),
      items: [
        { label: t('undo'), shortcut: 'Ctrl+Z', onClick: ctx.onUndo, disabled: !canEdit },
        { label: t('redo'), shortcut: 'Ctrl+Y', onClick: ctx.onRedo, disabled: !canEdit },
        { label: t('cut'), shortcut: 'Ctrl+X', dividerBefore: true, onClick: ctx.onCutElement, disabled: !canEdit || !hasEl },
        { label: t('copy'), shortcut: 'Ctrl+C', onClick: ctx.onCopyElement, disabled: !hasEl },
        { label: t('paste'), shortcut: 'Ctrl+V', onClick: ctx.onPasteElement, disabled: !canEdit },
        { label: 'Duplicate', shortcut: 'Ctrl+D', dividerBefore: true, onClick: ctx.onDuplicate, disabled: !canEdit },
        { label: 'Delete', onClick: () => (hasEl ? ctx.onDeleteSelected() : ctx.onDeleteSlide(activeSlideIdx)), disabled: !canEdit || (!hasEl && slides.length <= 1) },
        { label: 'Find and replace', shortcut: 'Ctrl+H', dividerBefore: true, onClick: () => ctx.onOpenDialog('findReplace') },
      ],
    },

    // 3. VIEW
    {
      label: t('menuView'),
      items: [
        {
          label: 'Slideshow',
          children: [
            { label: 'Start from beginning', shortcut: 'Ctrl+F5', onClick: () => ctx.onNavigate(`/present/${ctx.docId}`) },
            { label: 'Presenter view', onClick: () => ctx.onNavigate(`/present/${ctx.docId}/presenter`) },
          ],
        },
        {
          label: 'Grid view',
          shortcut: 'Ctrl+Alt+1',
          checked: settings.gridView,
          onClick: () => ctx.onUpdateSettings({ gridView: !settings.gridView }),
        },
        { label: 'Comments', dividerBefore: true, onClick: ctx.onOpenComments },
        {
          label: 'Guides',
          dividerBefore: true,
          children: [
            { label: 'Show center guides', checked: settings.showGuides, onClick: () => ctx.onUpdateSettings({ showGuides: !settings.showGuides }) },
            { label: 'Snap to center lines', checked: settings.snapToGrid, onClick: () => ctx.onUpdateSettings({ snapToGrid: !settings.snapToGrid }) },
          ],
        },
        { label: 'Show speaker notes', checked: settings.showNotes, onClick: () => ctx.onUpdateSettings({ showNotes: !settings.showNotes }) },
        { label: 'Show filmstrip', checked: settings.showFilmstrip, onClick: () => ctx.onUpdateSettings({ showFilmstrip: !settings.showFilmstrip }) },
        {
          label: 'Zoom',
          dividerBefore: true,
          children: [
            { label: 'Fit to window', checked: settings.zoom === 'fit', onClick: () => ctx.onUpdateSettings({ zoom: 'fit' }) },
            ...[50, 75, 100, 125, 150].map((pct) => ({
              label: `${pct}%`,
              checked: settings.zoom === pct,
              onClick: () => ctx.onUpdateSettings({ zoom: pct }),
            })),
          ],
        },
        { label: 'Full screen', dividerBefore: true, onClick: ctx.onToggleFullscreen },
      ],
    },

    // 4. INSERT
    {
      label: t('menuInsert'),
      items: [
        {
          label: 'Image',
          disabled: !canEdit,
          children: [{ label: 'Upload from computer', onClick: ctx.onOpenImageUpload }],
        },
        { label: 'Text box', disabled: !canEdit, onClick: () => ctx.onAddTextBox('body') },
        {
          label: 'Shape',
          disabled: !canEdit,
          children: (
            [
              ['rect', 'Rectangle'],
              ['rounded', 'Rounded rectangle'],
              ['ellipse', 'Circle / Oval'],
              ['triangle', 'Triangle'],
              ['diamond', 'Diamond'],
              ['arrow', 'Arrow'],
            ] as [ShapeVariant, string][]
          ).map(([variant, label]) => ({
            label,
            onClick: () => ctx.onAddShape(variant),
          })),
        },
        { label: 'Table…', disabled: !canEdit, onClick: () => ctx.onOpenDialog('tablePicker') },
        { label: 'Line', disabled: !canEdit, onClick: ctx.onAddLine },
        { label: 'Word art', disabled: !canEdit, onClick: () => ctx.onAddTextBox('wordart') },
        { label: t('addComment'), shortcut: 'Ctrl+Alt+M', dividerBefore: true, onClick: ctx.onOpenComments },
        { label: t('slidesNewSlide'), shortcut: 'Ctrl+M', disabled: !canEdit, onClick: () => ctx.onAddSlide('title-body') },
        {
          label: 'Slide numbers',
          checked: settings.showSlideNumbers,
          onClick: () => ctx.onUpdateSettings({ showSlideNumbers: !settings.showSlideNumbers }),
        },
      ],
    },

    // 5. FORMAT
    {
      label: t('menuFormat'),
      items: [
        {
          label: 'Text',
          disabled: !canEdit || !hasEl || selectedEl?.type !== 'text',
          children: [
            { label: 'Bold', shortcut: 'Ctrl+B', checked: selectedEl?.style.fontWeight === 'bold', onClick: () => ctx.onUpdateElementStyle({ fontWeight: selectedEl?.style.fontWeight === 'bold' ? 'normal' : 'bold' }) },
            { label: 'Italic', shortcut: 'Ctrl+I', checked: selectedEl?.style.fontStyle === 'italic', onClick: () => ctx.onUpdateElementStyle({ fontStyle: selectedEl?.style.fontStyle === 'italic' ? 'normal' : 'italic' }) },
            { label: 'Increase font size', dividerBefore: true, onClick: () => ctx.onUpdateElementStyle({ fontSize: Math.min(96, (selectedEl?.style.fontSize ?? 20) + 4) }) },
            { label: 'Decrease font size', onClick: () => ctx.onUpdateElementStyle({ fontSize: Math.max(10, (selectedEl?.style.fontSize ?? 20) - 4) }) },
            { label: 'lowercase', dividerBefore: true, onClick: () => ctx.onTransformElementText('lower') },
            { label: 'UPPERCASE', onClick: () => ctx.onTransformElementText('upper') },
            { label: 'Title Case', onClick: () => ctx.onTransformElementText('title') },
          ],
        },
        {
          label: 'Align & indent',
          disabled: !canEdit || !hasEl || selectedEl?.type !== 'text',
          children: [
            { label: 'Left', onClick: () => ctx.onUpdateElementStyle({ textAlign: 'left' }) },
            { label: 'Center', onClick: () => ctx.onUpdateElementStyle({ textAlign: 'center' }) },
            { label: 'Right', onClick: () => ctx.onUpdateElementStyle({ textAlign: 'right' }) },
          ],
        },
        {
          label: 'Line spacing',
          disabled: !canEdit || !hasEl || selectedEl?.type !== 'text',
          children: [1, 1.15, 1.35, 1.5, 2].map((lh) => ({
            label: String(lh),
            onClick: () => ctx.onUpdateElementStyle({ lineHeight: lh }),
          })),
        },
        {
          label: 'Borders & lines',
          disabled: !canEdit || !hasEl,
          children: [1, 2, 4, 6].map((w) => ({
            label: `Stroke weight: ${w}px`,
            onClick: () => ctx.onUpdateElementStyle({ strokeWidth: w, stroke: selectedEl?.style.stroke ?? theme.primary }),
          })),
        },
        { label: 'Format options', dividerBefore: true, onClick: () => ctx.onOpenDesignTab('format') },
        { label: 'Clear formatting', shortcut: 'Ctrl+\\', disabled: !canEdit || !hasEl, onClick: ctx.onClearFormatting },
      ],
    },

    // 6. SLIDE
    {
      label: t('menuSlide'),
      items: [
        { label: t('slidesNewSlide'), shortcut: 'Ctrl+M', disabled: !canEdit, onClick: () => ctx.onAddSlide('title-body') },
        { label: t('slidesDuplicateSlide'), disabled: !canEdit, onClick: () => ctx.onDuplicateSlide(activeSlideIdx) },
        { label: t('slidesDeleteSlide'), disabled: !canEdit || slides.length <= 1, onClick: () => ctx.onDeleteSlide(activeSlideIdx) },
        {
          label: activeSlide?.skipped ? t('slidesUnskipSlide') : t('slidesSkipSlide'),
          checked: Boolean(activeSlide?.skipped),
          disabled: !canEdit,
          onClick: () => ctx.onToggleSkipSlide(activeSlideIdx),
        },
        {
          label: 'Move slide',
          dividerBefore: true,
          disabled: !canEdit || slides.length <= 1,
          children: [
            { label: 'Move slide up', disabled: activeSlideIdx === 0, onClick: () => ctx.onReorderSlide(activeSlideIdx, activeSlideIdx - 1) },
            { label: 'Move slide down', disabled: activeSlideIdx >= slides.length - 1, onClick: () => ctx.onReorderSlide(activeSlideIdx, activeSlideIdx + 1) },
            { label: 'Move to beginning', disabled: activeSlideIdx === 0, onClick: () => ctx.onReorderSlide(activeSlideIdx, 0) },
            { label: 'Move to end', disabled: activeSlideIdx >= slides.length - 1, onClick: () => ctx.onReorderSlide(activeSlideIdx, slides.length - 1) },
          ],
        },
        { label: t('slidesTabBackground'), dividerBefore: true, onClick: () => ctx.onOpenDesignTab('background') },
        {
          label: 'Apply layout',
          disabled: !canEdit,
          children: (
            [
              ['title', 'Title slide'],
              ['title-body', 'Title & body'],
              ['two-col', 'Two columns'],
              ['section', 'Section header'],
              ['blank', 'Blank'],
            ] as [SlideLayoutKind, string][]
          ).map(([layout, label]) => ({
            label,
            onClick: () => ctx.onApplyLayout(activeSlideIdx, layout),
          })),
        },
        {
          label: t('slidesTabTransition'),
          disabled: !canEdit,
          children: (
            [
              ['none', 'None'],
              ['fade', 'Fade'],
              ['slide', 'Slide'],
              ['flip', 'Flip'],
              ['zoom', 'Zoom'],
              ['dissolve', 'Dissolve'],
            ] as [SlideTransitionKind, string][]
          ).map(([kind, label]) => ({
            label,
            checked: (activeSlide?.transition?.kind ?? 'none') === kind,
            onClick: () => ctx.onSetTransition(kind, activeSlide?.transition?.durationMs ?? 450),
          })),
        },
        {
          label: 'Change theme',
          dividerBefore: true,
          disabled: !canEdit,
          children: SLIDE_THEMES.map((th) => ({
            label: th.name,
            checked: themeId === th.id,
            onClick: () => ctx.onApplyTheme(th.id),
          })),
        },
      ],
    },

    // 7. ARRANGE
    {
      label: t('menuArrange'),
      items: [
        {
          label: 'Order',
          disabled: !canEdit || !hasEl,
          children: [
            { label: 'Bring to front', onClick: () => ctx.onShiftZ('front') },
            { label: 'Bring forward', onClick: () => ctx.onShiftZ('forward') },
            { label: 'Send backward', onClick: () => ctx.onShiftZ('backward') },
            { label: 'Send to back', onClick: () => ctx.onShiftZ('back') },
          ],
        },
        {
          label: 'Align on page',
          disabled: !canEdit || !hasEl,
          children: [
            { label: 'Left', onClick: () => ctx.onAlignElement('left') },
            { label: 'Center horizontally', onClick: () => ctx.onAlignElement('center-h') },
            { label: 'Right', onClick: () => ctx.onAlignElement('right') },
            { label: 'Top', dividerBefore: true, onClick: () => ctx.onAlignElement('top') },
            { label: 'Center vertically', onClick: () => ctx.onAlignElement('center-v') },
            { label: 'Bottom', onClick: () => ctx.onAlignElement('bottom') },
          ],
        },
        {
          label: 'Rotate',
          disabled: !canEdit || !hasEl,
          children: [
            { label: 'Rotate clockwise 90°', onClick: () => ctx.onRotateElement(90) },
            { label: 'Rotate counter-clockwise 90°', onClick: () => ctx.onRotateElement(-90) },
            { label: 'Reset rotation (0°)', onClick: () => ctx.onRotateElement(0) },
          ],
        },
      ],
    },

    // 8. TOOLS
    {
      label: t('menuTools'),
      items: [
        { label: 'Spelling check…', onClick: () => ctx.onOpenDialog('spellcheck') },
        { label: 'Linked objects', onClick: () => ctx.onOpenDialog('linkedObjects') },
        { label: 'Speaker notes', checked: settings.showNotes, onClick: () => ctx.onUpdateSettings({ showNotes: !settings.showNotes }) },
        { label: 'Preferences', dividerBefore: true, onClick: () => ctx.onOpenDialog('preferences') },
      ],
    },

    // 9. EXTENSIONS
    {
      label: t('menuExtensions'),
      items: [
        {
          label: 'Add-ons',
          children: [
            { label: 'Manage workspace add-ons…', onClick: () => ctx.onOpenDialog('addons') },
            {
              label: 'Focus Mode',
              checked: settings.focusMode,
              dividerBefore: true,
              onClick: () => {
                const next = !settings.focusMode;
                ctx.onUpdateSettings({ focusMode: next, showFilmstrip: !next, showNotes: !next });
              },
            },
            {
              label: 'Slide numbers',
              checked: settings.showSlideNumbers,
              onClick: () => ctx.onUpdateSettings({ showSlideNumbers: !settings.showSlideNumbers }),
            },
          ],
        },
      ],
    },

    // 10. HELP
    {
      label: t('menuHelp'),
      items: [
        { label: 'Search the menus', shortcut: 'Alt+/', onClick: () => ctx.onOpenDialog('menuSearch') },
        { label: 'Slides Help', dividerBefore: true, onClick: () => ctx.onOpenDialog('help') },
        { label: 'Keyboard shortcuts', shortcut: 'Ctrl+/', onClick: () => ctx.onOpenDialog('shortcuts') },
      ],
    },
  ];
}
