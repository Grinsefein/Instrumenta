import type { ActionDefinition } from '../actions/actionRegistry';
import { getEditDisabledReason, getExportDisabledReason } from '../actions/actionRegistry';
import type {
  ConnectorRoute,
  DocMeta,
  ShapeVariant,
  SlideElement,
  SlideLayoutKind,
  SlidePage,
  SlideTheme,
  SlideThemeBundle,
  SlideTransitionKind,
} from '../types';
import type { TranslationKey } from '../i18n';
import { exportSlidesJson, exportSlidesPptx, exportSlideSvg, exportSlidesTxt } from '../export/exporters';
import { requestServerExport } from '../export/serverExport';
import { SLIDE_THEMES } from './themes';
import type { AlignMode, AlignTarget } from './arrange';
import type { SlidesDialogKind, SlidesViewSettings } from '../../components/slides/SlidesMenuDialogs';

export interface BuildSlidesActionsInput {
  docId: string;
  meta: DocMeta;
  slides: SlidePage[];
  activeSlide: SlidePage | undefined;
  activeSlideIdx: number;
  selectedEl: SlideElement | null;
  selectedCount?: number;
  theme: SlideTheme;
  themeId: string;
  themeBundle?: SlideThemeBundle;
  settings: SlidesViewSettings;
  t: (key: TranslationKey) => string;
  onNavigate: (path: string) => void;
  onUpdateSettings: (patch: Partial<SlidesViewSettings>) => void;
  onOpenDialog: (dialog: SlidesDialogKind) => void;
  onOpenComments: () => void;
  onOpenDesignTab: (tab: 'theme' | 'background' | 'transition' | 'format') => void;
  onOpenImageUpload: () => void;
  onOpenThemeBuilder?: () => void;
  onOpenImportSlides?: () => void;
  onOpenSmartDiagram?: () => void;
  onOpenLinkedSheet?: () => void;
  onOpenPrintHandout?: () => void;
  onExportRaster?: (format: 'png' | 'jpg') => void;
  onDuplicate: () => void;
  onDeleteSelected: () => void;
  onAddSlide: (layout: SlideLayoutKind) => void;
  onDuplicateSlide: (idx: number) => void;
  onDeleteSlide: (idx: number) => void;
  onToggleSkipSlide: (idx: number) => void;
  onReorderSlide: (from: number, to: number) => void;
  onApplyLayout: (idx: number, layout: SlideLayoutKind) => void;
  onApplyLayoutById?: (idx: number, layoutId: string) => void;
  onApplyTheme: (themeId: string) => void;
  onSetTransition: (kind: SlideTransitionKind, durationMs: number) => void;
  onAddTextBox: (variant?: 'body' | 'wordart') => void;
  onAddShape: (variant: ShapeVariant) => void;
  onAddLine: () => void;
  onAddConnector?: (route: ConnectorRoute) => void;
  onUpdateElementStyle: (patch: Partial<SlideElement['style']>) => void;
  onTransformElementText: (mode: 'lower' | 'upper' | 'title') => void;
  onClearFormatting: () => void;
  onShiftZ: (dir: 'front' | 'back' | 'forward' | 'backward') => void;
  onAlignElement: (pos: AlignMode, target?: AlignTarget) => void;
  onDistributeElements?: (axis: 'h' | 'v') => void;
  onCenterOnPage?: (axis: 'h' | 'v') => void;
  onGroupSelected?: () => void;
  onUngroupSelected?: () => void;
  onRotateElement: (deltaDeg: number) => void;
}

const LANG_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'de', label: 'Deutsch' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
  { code: 'it', label: 'Italiano' },
];

export const SLIDES_SUBMENUS: Record<string, { label: string; order: number; dividerBefore?: boolean }> = {
  'file.language': { label: 'Language', order: 108 },
  'view.slideshow': { label: 'Slideshow', order: 10 },
  'view.guides': { label: 'Guides', order: 50, dividerBefore: true },
  'view.zoom': { label: 'Zoom', order: 80, dividerBefore: true },
  'insert.image': { label: 'Image', order: 10 },
  'insert.shape': { label: 'Shape', order: 30 },
  'insert.connector': { label: 'Connector', order: 52 },
  'format.text': { label: 'Text', order: 10 },
  'format.align': { label: 'Align & indent', order: 20 },
  'format.spacing': { label: 'Line spacing', order: 30 },
  'format.borders': { label: 'Borders & lines', order: 40 },
  'slide.move': { label: 'Move slide', order: 40, dividerBefore: true },
  'slide.layout': { label: 'Apply layout', order: 60 },
  'slide.transition': { label: 'Transition', order: 70 },
  'slide.theme': { label: 'Change theme', order: 80, dividerBefore: true },
  'arrange.order': { label: 'Order', order: 10 },
  'arrange.align': { label: 'Align to slide', order: 20 },
  'arrange.alignSelection': { label: 'Align to selection', order: 22 },
  'arrange.distribute': { label: 'Distribute', order: 24 },
  'arrange.center': { label: 'Center on page', order: 26 },
  'arrange.rotate': { label: 'Rotate', order: 30 },
  'extensions.addons': { label: 'Add-ons', order: 10 },
};

export function buildSlidesActions(ctx: BuildSlidesActionsInput): ActionDefinition[] {
  const { meta, slides, activeSlide, activeSlideIdx, selectedEl, theme, themeId, themeBundle, settings, t } = ctx;
  const selectedCount = ctx.selectedCount ?? (selectedEl ? 1 : 0);
  const hasEl = Boolean(selectedEl) || selectedCount > 0;
  const isTextEl = selectedEl?.type === 'text' || selectedEl?.type === 'wordart';

  const layoutEntries: ActionDefinition[] = themeBundle?.layouts?.length
    ? themeBundle.layouts.map((layout, i): ActionDefinition => ({
        id: `slides.slide.layout.${layout.id}`,
        menuPath: ['slide', 'layout', layout.id],
        label: layout.name,
        order: 10 + i,
        isChecked: () => activeSlide?.layoutId === layout.id,
        isEnabled: (c) => c.canEdit,
        disabledReason: getEditDisabledReason,
        run: () =>
          ctx.onApplyLayoutById
            ? ctx.onApplyLayoutById(activeSlideIdx, layout.id)
            : ctx.onApplyLayout(activeSlideIdx, (layout.kind as SlideLayoutKind) || 'blank'),
      }))
    : (([['title', 'Title slide'], ['title-body', 'Title & body'], ['two-col', 'Two columns'], ['section', 'Section header'], ['title-only', 'Title only'], ['blank', 'Blank']] as [SlideLayoutKind, string][]).map(([layout, label], i): ActionDefinition => ({
        id: `slides.slide.layout.${layout}`,
        menuPath: ['slide', 'layout', layout],
        label,
        order: 10 + i,
        isEnabled: (c) => c.canEdit,
        disabledReason: getEditDisabledReason,
        run: () => ctx.onApplyLayout(activeSlideIdx, layout),
      })));

  return [
    // File extras
    {
      id: 'slides.file.newTemplate',
      menuPath: ['file', 'new', 'template'],
      label: 'From template gallery',
      order: 20,
      run: () => ctx.onNavigate('/slides'),
    },
    ...(ctx.onOpenImportSlides
      ? [{
          id: 'slides.file.importSlides',
          menuPath: ['file', 'importSlides'],
          label: 'Import slides…',
          order: 45,
          isEnabled: (c) => c.canEdit,
          disabledReason: getEditDisabledReason,
          run: ctx.onOpenImportSlides,
        } as ActionDefinition]
      : []),
    {
      id: 'slides.file.dl.pptx',
      menuPath: ['file', 'download', 'pptx'],
      label: 'Microsoft PowerPoint (.pptx)',
      order: 10,
      isEnabled: (c) => !c.blockExport,
      disabledReason: getExportDisabledReason,
      run: () => { void exportSlidesPptx(meta.title, slides, theme, themeBundle); },
    },
    {
      id: 'slides.file.dl.serverPdf',
      menuPath: ['file', 'download', 'server-pdf'],
      label: 'PDF Document (.pdf — Server)',
      order: 20,
      isEnabled: (c) => !c.blockExport,
      disabledReason: getExportDisabledReason,
      run: () => { void requestServerExport(meta.id, 'pdf'); },
    },
    {
      id: 'slides.file.dl.txt',
      menuPath: ['file', 'download', 'txt'],
      label: 'Plain Text (.txt)',
      order: 30,
      isEnabled: (c) => !c.blockExport,
      disabledReason: getExportDisabledReason,
      run: () => exportSlidesTxt(meta.title, slides),
    },
    {
      id: 'slides.file.dl.svg',
      menuPath: ['file', 'download', 'svg'],
      label: 'Current slide (.svg)',
      order: 40,
      isEnabled: (c) => !c.blockExport && Boolean(activeSlide),
      disabledReason: getExportDisabledReason,
      run: () => { if (activeSlide) exportSlideSvg(meta.title, activeSlide, theme, activeSlideIdx, themeBundle); },
    },
    ...(ctx.onExportRaster
      ? [
          {
            id: 'slides.file.dl.png',
            menuPath: ['file', 'download', 'png'],
            label: 'Current slide (.png)',
            order: 42,
            isEnabled: (c) => !c.blockExport && Boolean(activeSlide),
            disabledReason: getExportDisabledReason,
            run: () => ctx.onExportRaster?.('png'),
          } as ActionDefinition,
          {
            id: 'slides.file.dl.jpg',
            menuPath: ['file', 'download', 'jpg'],
            label: 'Current slide (.jpg)',
            order: 44,
            isEnabled: (c) => !c.blockExport && Boolean(activeSlide),
            disabledReason: getExportDisabledReason,
            run: () => ctx.onExportRaster?.('jpg'),
          } as ActionDefinition,
        ]
      : []),
    {
      id: 'slides.file.dl.json',
      menuPath: ['file', 'download', 'json'],
      label: 'Deck backup (.json)',
      order: 50,
      isEnabled: (c) => !c.blockExport,
      disabledReason: getExportDisabledReason,
      run: () => exportSlidesJson(meta.title, slides, themeId, themeBundle),
    },
    ...(ctx.onOpenPrintHandout
      ? [{
          id: 'slides.file.printHandout',
          menuPath: ['file', 'printHandout'],
          label: 'Print handouts…',
          order: 110,
          isEnabled: (c) => !c.blockExport,
          disabledReason: getExportDisabledReason,
          run: ctx.onOpenPrintHandout,
        } as ActionDefinition]
      : []),
    ...LANG_OPTIONS.map((lang, i): ActionDefinition => ({
      id: `slides.file.lang.${lang.code}`,
      menuPath: ['file', 'language', lang.code],
      label: lang.label,
      order: 10 + i,
      isChecked: () => settings.docLanguage === lang.code,
      run: () => ctx.onUpdateSettings({ docLanguage: lang.code }),
    })),
    {
      id: 'slides.file.pageSetup',
      menuPath: ['file', 'pageSetup'],
      label: 'Page setup',
      order: 112,
      dividerBefore: true,
      run: () => ctx.onOpenDialog('pageSetup'),
    },

    // Edit extras
    {
      id: 'slides.edit.duplicate',
      menuPath: ['edit', 'duplicate'],
      label: 'Duplicate',
      shortcut: 'Mod+D',
      order: 70,
      dividerBefore: true,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: ctx.onDuplicate,
    },
    {
      id: 'slides.edit.delete',
      menuPath: ['edit', 'delete'],
      label: 'Delete',
      order: 75,
      isEnabled: (c) => c.canEdit && (hasEl || slides.length > 1),
      disabledReason: getEditDisabledReason,
      run: () => (hasEl ? ctx.onDeleteSelected() : ctx.onDeleteSlide(activeSlideIdx)),
    },

    // View extras
    { id: 'slides.view.present', menuPath: ['view', 'slideshow', 'start'], label: 'Start from beginning', shortcut: 'Mod+F5', order: 10, run: () => ctx.onNavigate(`/present/${ctx.docId}`) },
    { id: 'slides.view.presenter', menuPath: ['view', 'slideshow', 'presenter'], label: 'Presenter view', order: 20, run: () => ctx.onNavigate(`/present/${ctx.docId}/presenter`) },
    { id: 'slides.view.grid', menuPath: ['view', 'grid'], label: 'Grid view', shortcut: 'Mod+Alt+1', order: 20, isChecked: () => settings.gridView, run: () => ctx.onUpdateSettings({ gridView: !settings.gridView }) },
    ...(ctx.onOpenThemeBuilder
      ? [{
          id: 'slides.view.themeBuilder',
          menuPath: ['view', 'themeBuilder'],
          label: 'Theme builder',
          order: 35,
          dividerBefore: true,
          run: ctx.onOpenThemeBuilder,
        } as ActionDefinition]
      : []),
    { id: 'slides.view.guides.center', menuPath: ['view', 'guides', 'center'], label: 'Show center guides', order: 10, isChecked: () => settings.showGuides, run: () => ctx.onUpdateSettings({ showGuides: !settings.showGuides }) },
    { id: 'slides.view.guides.snap', menuPath: ['view', 'guides', 'snap'], label: 'Snap to center lines', order: 20, isChecked: () => settings.snapToGrid, run: () => ctx.onUpdateSettings({ snapToGrid: !settings.snapToGrid }) },
    { id: 'slides.view.notes', menuPath: ['view', 'notes'], label: 'Show speaker notes', order: 60, isChecked: () => settings.showNotes, run: () => ctx.onUpdateSettings({ showNotes: !settings.showNotes }) },
    { id: 'slides.view.filmstrip', menuPath: ['view', 'filmstrip'], label: 'Show filmstrip', order: 65, isChecked: () => settings.showFilmstrip, run: () => ctx.onUpdateSettings({ showFilmstrip: !settings.showFilmstrip }) },
    { id: 'slides.view.livePointers', menuPath: ['view', 'livePointers'], label: 'Live pointers', order: 68, isChecked: () => settings.livePointers !== false, run: () => ctx.onUpdateSettings({ livePointers: settings.livePointers === false }) },
    { id: 'slides.view.motion', menuPath: ['view', 'motion'], label: 'Motion', order: 70, run: () => ctx.onOpenDesignTab('transition') },
    { id: 'slides.view.zoom.fit', menuPath: ['view', 'zoom', 'fit'], label: 'Fit to window', order: 10, isChecked: () => settings.zoom === 'fit', run: () => ctx.onUpdateSettings({ zoom: 'fit' }) },
    ...[50, 75, 100, 125, 150].map((pct): ActionDefinition => ({
      id: `slides.view.zoom.${pct}`,
      menuPath: ['view', 'zoom', String(pct)],
      label: `${pct}%`,
      order: pct,
      isChecked: () => settings.zoom === pct,
      run: () => ctx.onUpdateSettings({ zoom: pct }),
    })),

    // Insert
    { id: 'slides.ins.img.upload', menuPath: ['insert', 'image', 'upload'], label: 'Upload from computer', order: 10, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: ctx.onOpenImageUpload },
    { id: 'slides.ins.text', menuPath: ['insert', 'text'], label: 'Text box', order: 20, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onAddTextBox('body') },
    ...(([['rect', 'Rectangle'], ['rounded', 'Rounded rectangle'], ['ellipse', 'Circle / Oval'], ['triangle', 'Triangle'], ['diamond', 'Diamond'], ['arrow', 'Arrow'], ['callout', 'Callout']] as [ShapeVariant, string][]).map(([variant, label], i): ActionDefinition => ({
      id: `slides.ins.shape.${variant}`,
      menuPath: ['insert', 'shape', variant],
      label,
      order: 10 + i,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => ctx.onAddShape(variant),
    }))),
    { id: 'slides.ins.table', menuPath: ['insert', 'table'], label: 'Table…', order: 40, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onOpenDialog('tablePicker') },
    { id: 'slides.ins.line', menuPath: ['insert', 'line'], label: 'Line', order: 50, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: ctx.onAddLine },
    ...(ctx.onAddConnector
      ? (([['straight', 'Straight connector'], ['elbow', 'Elbow connector'], ['curved', 'Curved connector']] as [ConnectorRoute, string][]).map(([route, label], i): ActionDefinition => ({
          id: `slides.ins.connector.${route}`,
          menuPath: ['insert', 'connector', route],
          label,
          order: 10 + i,
          isEnabled: (c) => c.canEdit,
          disabledReason: getEditDisabledReason,
          run: () => ctx.onAddConnector?.(route),
        })))
      : []),
    ...(ctx.onOpenSmartDiagram
      ? [{
          id: 'slides.ins.diagram',
          menuPath: ['insert', 'diagram'],
          label: 'Diagram…',
          order: 56,
          isEnabled: (c) => c.canEdit,
          disabledReason: getEditDisabledReason,
          run: ctx.onOpenSmartDiagram,
        } as ActionDefinition]
      : []),
    ...(ctx.onOpenLinkedSheet
      ? [{
          id: 'slides.ins.linkedSheet',
          menuPath: ['insert', 'linkedSheet'],
          label: 'Chart / Table from Sheets…',
          order: 58,
          isEnabled: (c) => c.canEdit,
          disabledReason: getEditDisabledReason,
          run: ctx.onOpenLinkedSheet,
        } as ActionDefinition]
      : []),
    { id: 'slides.ins.wordart', menuPath: ['insert', 'wordart'], label: 'Word art', order: 60, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onAddTextBox('wordart') },
    { id: 'slides.ins.comment', menuPath: ['insert', 'comment'], label: t('addComment'), shortcut: 'Mod+Alt+M', order: 70, dividerBefore: true, run: ctx.onOpenComments },
    { id: 'slides.ins.newSlide', menuPath: ['insert', 'newSlide'], label: t('slidesNewSlide'), shortcut: 'Mod+M', order: 80, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onAddSlide('title-body') },
    { id: 'slides.ins.numbers', menuPath: ['insert', 'numbers'], label: 'Slide numbers', order: 90, isChecked: () => settings.showSlideNumbers, run: () => ctx.onUpdateSettings({ showSlideNumbers: !settings.showSlideNumbers }) },

    // Format
    { id: 'slides.fmt.bold', menuPath: ['format', 'text', 'bold'], label: 'Bold', shortcut: 'Mod+B', order: 10, isEnabled: (c) => c.canEdit && isTextEl, disabledReason: (c) => getEditDisabledReason(c) ?? (!isTextEl ? c.t('reasonNoSelection') : undefined), isChecked: () => selectedEl?.style.fontWeight === 'bold', run: () => ctx.onUpdateElementStyle({ fontWeight: selectedEl?.style.fontWeight === 'bold' ? 'normal' : 'bold' }) },
    { id: 'slides.fmt.italic', menuPath: ['format', 'text', 'italic'], label: 'Italic', shortcut: 'Mod+I', order: 20, isEnabled: (c) => c.canEdit && isTextEl, disabledReason: (c) => getEditDisabledReason(c) ?? (!isTextEl ? c.t('reasonNoSelection') : undefined), isChecked: () => selectedEl?.style.fontStyle === 'italic', run: () => ctx.onUpdateElementStyle({ fontStyle: selectedEl?.style.fontStyle === 'italic' ? 'normal' : 'italic' }) },
    { id: 'slides.fmt.sizeUp', menuPath: ['format', 'text', 'up'], label: 'Increase font size', order: 30, dividerBefore: true, isEnabled: (c) => c.canEdit && isTextEl, disabledReason: (c) => getEditDisabledReason(c) ?? (!isTextEl ? c.t('reasonNoSelection') : undefined), run: () => ctx.onUpdateElementStyle({ fontSize: Math.min(96, (selectedEl?.style.fontSize ?? 20) + 4) }) },
    { id: 'slides.fmt.sizeDown', menuPath: ['format', 'text', 'down'], label: 'Decrease font size', order: 40, isEnabled: (c) => c.canEdit && isTextEl, disabledReason: (c) => getEditDisabledReason(c) ?? (!isTextEl ? c.t('reasonNoSelection') : undefined), run: () => ctx.onUpdateElementStyle({ fontSize: Math.max(10, (selectedEl?.style.fontSize ?? 20) - 4) }) },
    { id: 'slides.fmt.lower', menuPath: ['format', 'text', 'lower'], label: 'lowercase', order: 50, dividerBefore: true, isEnabled: (c) => c.canEdit && isTextEl, disabledReason: (c) => getEditDisabledReason(c) ?? (!isTextEl ? c.t('reasonNoSelection') : undefined), run: () => ctx.onTransformElementText('lower') },
    { id: 'slides.fmt.upper', menuPath: ['format', 'text', 'upper'], label: 'UPPERCASE', order: 60, isEnabled: (c) => c.canEdit && isTextEl, disabledReason: (c) => getEditDisabledReason(c) ?? (!isTextEl ? c.t('reasonNoSelection') : undefined), run: () => ctx.onTransformElementText('upper') },
    { id: 'slides.fmt.title', menuPath: ['format', 'text', 'title'], label: 'Title Case', order: 70, isEnabled: (c) => c.canEdit && isTextEl, disabledReason: (c) => getEditDisabledReason(c) ?? (!isTextEl ? c.t('reasonNoSelection') : undefined), run: () => ctx.onTransformElementText('title') },

    ...(['left', 'center', 'right'] as const).map((align, i): ActionDefinition => ({
      id: `slides.fmt.align.${align}`,
      menuPath: ['format', 'align', align],
      label: align[0].toUpperCase() + align.slice(1),
      order: 10 + i,
      isEnabled: (c) => c.canEdit && isTextEl,
      disabledReason: (c) => getEditDisabledReason(c) ?? (!isTextEl ? c.t('reasonNoSelection') : undefined),
      run: () => ctx.onUpdateElementStyle({ textAlign: align }),
    })),
    ...[1, 1.15, 1.35, 1.5, 2].map((lh, i): ActionDefinition => ({
      id: `slides.fmt.lh.${lh}`,
      menuPath: ['format', 'spacing', String(lh)],
      label: String(lh),
      order: 10 + i,
      isEnabled: (c) => c.canEdit && isTextEl,
      disabledReason: (c) => getEditDisabledReason(c) ?? (!isTextEl ? c.t('reasonNoSelection') : undefined),
      run: () => ctx.onUpdateElementStyle({ lineHeight: lh }),
    })),
    ...[1, 2, 4, 6].map((w): ActionDefinition => ({
      id: `slides.fmt.stroke.${w}`,
      menuPath: ['format', 'borders', String(w)],
      label: `Stroke weight: ${w}px`,
      order: w,
      isEnabled: (c) => c.canEdit && hasEl,
      disabledReason: (c) => getEditDisabledReason(c) ?? (!hasEl ? c.t('reasonNoSelection') : undefined),
      run: () => ctx.onUpdateElementStyle({ strokeWidth: w, stroke: selectedEl?.style.stroke ?? theme.primary }),
    })),
    { id: 'slides.fmt.options', menuPath: ['format', 'options'], label: 'Format options', order: 70, dividerBefore: true, run: () => ctx.onOpenDesignTab('format') },
    { id: 'slides.fmt.clear', menuPath: ['format', 'clear'], label: 'Clear formatting', shortcut: 'Mod+\\', order: 80, isEnabled: (c) => c.canEdit && hasEl, disabledReason: (c) => getEditDisabledReason(c) ?? (!hasEl ? c.t('reasonNoSelection') : undefined), run: ctx.onClearFormatting },

    // Slide
    { id: 'slides.slide.new', menuPath: ['slide', 'new'], label: t('slidesNewSlide'), shortcut: 'Mod+M', order: 10, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onAddSlide('title-body') },
    { id: 'slides.slide.dup', menuPath: ['slide', 'dup'], label: t('slidesDuplicateSlide'), order: 20, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onDuplicateSlide(activeSlideIdx) },
    { id: 'slides.slide.del', menuPath: ['slide', 'del'], label: t('slidesDeleteSlide'), order: 30, isEnabled: (c) => c.canEdit && slides.length > 1, disabledReason: getEditDisabledReason, run: () => ctx.onDeleteSlide(activeSlideIdx) },
    { id: 'slides.slide.skip', menuPath: ['slide', 'skip'], label: activeSlide?.skipped ? t('slidesUnskipSlide') : t('slidesSkipSlide'), order: 35, isChecked: () => Boolean(activeSlide?.skipped), isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onToggleSkipSlide(activeSlideIdx) },
    { id: 'slides.slide.moveUp', menuPath: ['slide', 'move', 'up'], label: 'Move slide up', order: 10, isEnabled: (c) => c.canEdit && activeSlideIdx > 0, disabledReason: getEditDisabledReason, run: () => ctx.onReorderSlide(activeSlideIdx, activeSlideIdx - 1) },
    { id: 'slides.slide.moveDown', menuPath: ['slide', 'move', 'down'], label: 'Move slide down', order: 20, isEnabled: (c) => c.canEdit && activeSlideIdx < slides.length - 1, disabledReason: getEditDisabledReason, run: () => ctx.onReorderSlide(activeSlideIdx, activeSlideIdx + 1) },
    { id: 'slides.slide.moveStart', menuPath: ['slide', 'move', 'start'], label: 'Move to beginning', order: 30, isEnabled: (c) => c.canEdit && activeSlideIdx > 0, disabledReason: getEditDisabledReason, run: () => ctx.onReorderSlide(activeSlideIdx, 0) },
    { id: 'slides.slide.moveEnd', menuPath: ['slide', 'move', 'end'], label: 'Move to end', order: 40, isEnabled: (c) => c.canEdit && activeSlideIdx < slides.length - 1, disabledReason: getEditDisabledReason, run: () => ctx.onReorderSlide(activeSlideIdx, slides.length - 1) },
    { id: 'slides.slide.bg', menuPath: ['slide', 'bg'], label: t('slidesTabBackground'), order: 50, dividerBefore: true, run: () => ctx.onOpenDesignTab('background') },
    ...layoutEntries,
    ...(([['none', 'None'], ['dissolve', 'Dissolve'], ['fade', 'Fade'], ['slide-right', 'Slide from right'], ['slide-left', 'Slide from left'], ['flip', 'Flip'], ['cube', 'Cube'], ['gallery', 'Gallery']] as [SlideTransitionKind, string][]).map(([kind, label], i): ActionDefinition => ({
      id: `slides.slide.trans.${kind}`,
      menuPath: ['slide', 'transition', kind],
      label,
      order: 10 + i,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      isChecked: () => (activeSlide?.transition?.kind ?? 'none') === kind,
      run: () => ctx.onSetTransition(kind, activeSlide?.transition?.durationMs ?? 450),
    }))),
    ...(ctx.onOpenThemeBuilder
      ? [{
          id: 'slides.slide.editTheme',
          menuPath: ['slide', 'editTheme'],
          label: 'Edit theme',
          order: 75,
          dividerBefore: true,
          isEnabled: (c) => c.canEdit,
          disabledReason: getEditDisabledReason,
          run: ctx.onOpenThemeBuilder,
        } as ActionDefinition]
      : []),
    ...SLIDE_THEMES.map((th, i): ActionDefinition => ({
      id: `slides.slide.theme.${th.id}`,
      menuPath: ['slide', 'theme', th.id],
      label: th.name,
      order: 10 + i,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      isChecked: () => themeId === th.id,
      run: () => ctx.onApplyTheme(th.id),
    })),

    // Arrange
    ...(([['front', 'Bring to front'], ['forward', 'Bring forward'], ['backward', 'Send backward'], ['back', 'Send to back']] as const).map(([dir, label], i): ActionDefinition => ({
      id: `slides.arr.z.${dir}`,
      menuPath: ['arrange', 'order', dir],
      label,
      order: 10 + i,
      isEnabled: (c) => c.canEdit && hasEl,
      disabledReason: (c) => getEditDisabledReason(c) ?? (!hasEl ? c.t('reasonNoSelection') : undefined),
      run: () => ctx.onShiftZ(dir),
    }))),
    ...(([['left', 'Left'], ['center-h', 'Center horizontally'], ['right', 'Right'], ['top', 'Top'], ['center-v', 'Center vertically'], ['bottom', 'Bottom']] as const).map(([pos, label], i): ActionDefinition => ({
      id: `slides.arr.align.${pos}`,
      menuPath: ['arrange', 'align', pos],
      label,
      order: 10 + i,
      dividerBefore: pos === 'top',
      isEnabled: (c) => c.canEdit && hasEl,
      disabledReason: (c) => getEditDisabledReason(c) ?? (!hasEl ? c.t('reasonNoSelection') : undefined),
      run: () => ctx.onAlignElement(pos, 'slide'),
    }))),
    ...(([['left', 'Left'], ['center-h', 'Center horizontally'], ['right', 'Right'], ['top', 'Top'], ['center-v', 'Center vertically'], ['bottom', 'Bottom']] as const).map(([pos, label], i): ActionDefinition => ({
      id: `slides.arr.alignSel.${pos}`,
      menuPath: ['arrange', 'alignSelection', pos],
      label,
      order: 10 + i,
      dividerBefore: pos === 'top',
      isEnabled: (c) => c.canEdit && selectedCount >= 2,
      disabledReason: (c) => getEditDisabledReason(c) ?? (selectedCount < 2 ? 'Select 2 or more elements' : undefined),
      run: () => ctx.onAlignElement(pos, 'selection'),
    }))),
    ...(ctx.onDistributeElements
      ? [
          {
            id: 'slides.arr.dist.h',
            menuPath: ['arrange', 'distribute', 'h'],
            label: 'Horizontally',
            order: 10,
            isEnabled: (c) => c.canEdit && selectedCount >= 3,
            disabledReason: (c) => getEditDisabledReason(c) ?? (selectedCount < 3 ? 'Select 3 or more elements' : undefined),
            run: () => ctx.onDistributeElements?.('h'),
          } as ActionDefinition,
          {
            id: 'slides.arr.dist.v',
            menuPath: ['arrange', 'distribute', 'v'],
            label: 'Vertically',
            order: 20,
            isEnabled: (c) => c.canEdit && selectedCount >= 3,
            disabledReason: (c) => getEditDisabledReason(c) ?? (selectedCount < 3 ? 'Select 3 or more elements' : undefined),
            run: () => ctx.onDistributeElements?.('v'),
          } as ActionDefinition,
        ]
      : []),
    ...(ctx.onCenterOnPage
      ? [
          {
            id: 'slides.arr.center.h',
            menuPath: ['arrange', 'center', 'h'],
            label: 'Horizontally',
            order: 10,
            isEnabled: (c) => c.canEdit && hasEl,
            disabledReason: (c) => getEditDisabledReason(c) ?? (!hasEl ? c.t('reasonNoSelection') : undefined),
            run: () => ctx.onCenterOnPage?.('h'),
          } as ActionDefinition,
          {
            id: 'slides.arr.center.v',
            menuPath: ['arrange', 'center', 'v'],
            label: 'Vertically',
            order: 20,
            isEnabled: (c) => c.canEdit && hasEl,
            disabledReason: (c) => getEditDisabledReason(c) ?? (!hasEl ? c.t('reasonNoSelection') : undefined),
            run: () => ctx.onCenterOnPage?.('v'),
          } as ActionDefinition,
        ]
      : []),
    { id: 'slides.arr.rot.cw', menuPath: ['arrange', 'rotate', 'cw'], label: 'Rotate clockwise 90°', order: 10, isEnabled: (c) => c.canEdit && hasEl, disabledReason: (c) => getEditDisabledReason(c) ?? (!hasEl ? c.t('reasonNoSelection') : undefined), run: () => ctx.onRotateElement(90) },
    { id: 'slides.arr.rot.ccw', menuPath: ['arrange', 'rotate', 'ccw'], label: 'Rotate counter-clockwise 90°', order: 20, isEnabled: (c) => c.canEdit && hasEl, disabledReason: (c) => getEditDisabledReason(c) ?? (!hasEl ? c.t('reasonNoSelection') : undefined), run: () => ctx.onRotateElement(-90) },
    { id: 'slides.arr.rot.reset', menuPath: ['arrange', 'rotate', 'reset'], label: 'Reset rotation (0°)', order: 30, isEnabled: (c) => c.canEdit && hasEl, disabledReason: (c) => getEditDisabledReason(c) ?? (!hasEl ? c.t('reasonNoSelection') : undefined), run: () => ctx.onRotateElement(0) },
    ...(ctx.onGroupSelected
      ? [{
          id: 'slides.arr.group',
          menuPath: ['arrange', 'group'],
          label: 'Group',
          shortcut: 'Mod+Alt+G',
          order: 40,
          dividerBefore: true,
          isEnabled: (c) => c.canEdit && selectedCount >= 2,
          disabledReason: (c) => getEditDisabledReason(c) ?? (selectedCount < 2 ? 'Select 2 or more elements' : undefined),
          run: ctx.onGroupSelected,
        } as ActionDefinition]
      : []),
    ...(ctx.onUngroupSelected
      ? [{
          id: 'slides.arr.ungroup',
          menuPath: ['arrange', 'ungroup'],
          label: 'Ungroup',
          shortcut: 'Mod+Alt+Shift+G',
          order: 42,
          isEnabled: (c) => c.canEdit && Boolean(selectedEl?.groupId),
          disabledReason: (c) => getEditDisabledReason(c) ?? (!selectedEl?.groupId ? 'Element is not grouped' : undefined),
          run: ctx.onUngroupSelected,
        } as ActionDefinition]
      : []),

    // Tools
    { id: 'slides.tools.spell', menuPath: ['tools', 'spell'], label: 'Spelling check…', order: 10, run: () => ctx.onOpenDialog('spellcheck') },
    { id: 'slides.tools.linked', menuPath: ['tools', 'linked'], label: 'Linked objects', order: 20, run: () => ctx.onOpenDialog('linkedObjects') },
    { id: 'slides.tools.notes', menuPath: ['tools', 'notes'], label: 'Speaker notes', order: 30, isChecked: () => settings.showNotes, run: () => ctx.onUpdateSettings({ showNotes: !settings.showNotes }) },
    { id: 'slides.tools.prefs', menuPath: ['tools', 'prefs'], label: 'Preferences', order: 40, dividerBefore: true, run: () => ctx.onOpenDialog('preferences') },

    // Extensions
    { id: 'slides.ext.manage', menuPath: ['extensions', 'addons', 'manage'], label: 'Manage workspace add-ons…', order: 10, run: () => ctx.onOpenDialog('addons') },
    {
      id: 'slides.ext.focus',
      menuPath: ['extensions', 'addons', 'focus'],
      label: 'Focus Mode',
      order: 20,
      dividerBefore: true,
      isChecked: () => settings.focusMode,
      run: () => {
        const next = !settings.focusMode;
        ctx.onUpdateSettings({ focusMode: next, showFilmstrip: !next, showNotes: !next });
      },
    },
    { id: 'slides.ext.nums', menuPath: ['extensions', 'addons', 'nums'], label: 'Slide numbers', order: 30, isChecked: () => settings.showSlideNumbers, run: () => ctx.onUpdateSettings({ showSlideNumbers: !settings.showSlideNumbers }) },
  ];
}

