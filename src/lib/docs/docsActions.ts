import type { Editor } from '@tiptap/core';
import type { ActionDefinition } from '../actions/actionRegistry';
import { getEditDisabledReason, getExportDisabledReason } from '../actions/actionRegistry';
import type { DocMeta } from '../types';
import type { TranslationKey } from '../i18n';
import {
  exportDocDocx,
  exportDocHtml,
  exportDocMarkdown,
  exportDocRtf,
  exportDocTxt,
} from '../export/exporters';
import { requestServerExport } from '../export/serverExport';
import { PAGE_FORMATS } from './pagination';
import {
  CODE_BLOCK_LANGUAGES,
  DOC_LANGUAGES,
  transformCase,
  type DocColumns,
  type DocLineSpacing,
} from './docMenuHelpers';
import type { DocsDialogKind, DocsLayoutSettings } from '../../components/docs/DocsMenuDialogs';

export interface BuildDocsActionsInput {
  editor: Editor | null;
  meta: DocMeta;
  settings: DocsLayoutSettings;
  suggestionMode: boolean;
  canEdit: boolean;
  userName: string;
  locale: string;
  t: (key: TranslationKey) => string;
  onNavigate: (path: string) => void;
  onUpdateSettings: (patch: Partial<DocsLayoutSettings>) => void;
  onToggleSuggestionMode: () => void;
  onOpenDialog: (dialog: DocsDialogKind) => void;
  onOpenImageUpload: () => void;
  onOpenLink: () => void;
  onOpenChart: () => void;
  onOpenWordCount: () => void;
  onOpenComments: () => void;
  onOpenReviewSuggestions?: () => void;
  onOpenCompareDocs?: () => void;
  onInsertFootnote?: () => void;
  onInsertEquation?: () => void;
  onInsertCitation?: () => void;
  onInsertBookmark?: () => void;
  onInsertDropdown?: () => void;
  onInsertSmartChip?: () => void;
  onInsertToc?: (style: 'plain' | 'dotted' | 'links') => void;
  onInsertBibliography?: () => void;
  onInsertSectionBreakNext?: () => void;
  onInsertSectionBreakContinuous?: (columns: number) => void;
  onOpenTranslate?: () => void;
  exportComments?: import('../export/exporters').DocxExportComment[];
  onSetMode?: (mode: 'editing' | 'suggesting' | 'viewing') => void;
  viewingPreview?: boolean;
  onNotify: (message: string) => void;
}

export const DOCS_SUBMENUS: Record<string, { label: string; order: number; dividerBefore?: boolean }> = {
  'file.language': { label: 'Language', order: 108 },
  'view.mode': { label: 'Mode', order: 10 },
  'insert.image': { label: 'Image', order: 10 },
  'insert.table': { label: 'Table', order: 20 },
  'insert.blocks': { label: 'Building blocks', order: 30 },
  'insert.pageElements': { label: 'Page elements', order: 70, dividerBefore: true },
  'insert.chips': { label: 'Smart chips', order: 80 },
  'format.text': { label: 'Text', order: 10 },
  'format.paragraph': { label: 'Paragraph styles', order: 20 },
  'format.align': { label: 'Align & indent', order: 30 },
  'format.spacing': { label: 'Line spacing', order: 40 },
  'format.columns': { label: 'Columns', order: 50 },
  'format.lists': { label: 'Bullets & numbering', order: 60 },
  'format.orientation': { label: 'Page orientation', order: 80 },
  'tools.spelling': { label: 'Spelling & grammar', order: 10 },
  'insert.toc': { label: 'Table of contents', order: 75 },
  'insert.sectionBreak': { label: 'Section break', order: 80 },
  'extensions.addons': { label: 'Add-ons', order: 10 },
};

function applySelectionCase(editor: Editor | null, mode: 'lower' | 'upper' | 'title'): void {
  if (!editor) return;
  const { from, to } = editor.state.selection;
  if (to <= from) return;
  const selected = editor.state.doc.textBetween(from, to, ' ');
  const transformed = transformCase(selected, mode);
  if (transformed !== selected) {
    editor.chain().focus().insertContentAt({ from, to }, transformed).run();
  }
}

export function buildDocsActions(ctx: BuildDocsActionsInput): ActionDefinition[] {
  const { editor, meta, settings, suggestionMode, canEdit, userName, locale, t } = ctx;
  const effectiveViewing = !canEdit || Boolean(ctx.viewingPreview);

  return [
    // File extras
    {
      id: 'docs.file.newTemplate',
      menuPath: ['file', 'new', 'template'],
      label: 'From template gallery',
      order: 20,
      run: () => ctx.onNavigate('/docs'),
    },
    {
      id: 'docs.file.dl.docx',
      menuPath: ['file', 'download', 'docx'],
      label: 'Microsoft Word (.docx)',
      order: 10,
      isEnabled: (c) => !c.blockExport,
      disabledReason: getExportDisabledReason,
      run: () => {
        if (editor) {
          exportDocDocx(meta.title, editor.getHTML(), {
            headerText: settings.headerText,
            footerText: settings.footerText,
            firstHeaderText: settings.firstHeaderText,
            firstFooterText: settings.firstFooterText,
            evenHeaderText: settings.evenHeaderText,
            evenFooterText: settings.evenFooterText,
            differentFirstPage: settings.differentFirstPage,
            differentOddEven: settings.differentOddEven,
            comments: ctx.exportComments,
          });
        }
      },
    },
    {
      id: 'docs.file.dl.serverPdf',
      menuPath: ['file', 'download', 'server-pdf'],
      label: 'PDF Document (.pdf — Server)',
      order: 20,
      isEnabled: (c) => !c.blockExport,
      disabledReason: getExportDisabledReason,
      run: () => { void requestServerExport(meta.id, 'pdf'); },
    },
    {
      id: 'docs.file.dl.rtf',
      menuPath: ['file', 'download', 'rtf'],
      label: 'Rich Text Format (.rtf)',
      order: 30,
      isEnabled: (c) => !c.blockExport,
      disabledReason: getExportDisabledReason,
      run: () => { if (editor) exportDocRtf(meta.title, editor.getHTML()); },
    },
    {
      id: 'docs.file.dl.txt',
      menuPath: ['file', 'download', 'txt'],
      label: 'Plain Text (.txt)',
      order: 40,
      isEnabled: (c) => !c.blockExport,
      disabledReason: getExportDisabledReason,
      run: () => { if (editor) exportDocTxt(meta.title, editor.getHTML()); },
    },
    {
      id: 'docs.file.dl.html',
      menuPath: ['file', 'download', 'html'],
      label: 'Web Page (.html)',
      order: 50,
      isEnabled: (c) => !c.blockExport,
      disabledReason: getExportDisabledReason,
      run: () => { if (editor) exportDocHtml(meta.title, editor.getHTML()); },
    },
    {
      id: 'docs.file.dl.md',
      menuPath: ['file', 'download', 'md'],
      label: 'Markdown (.md)',
      order: 60,
      isEnabled: (c) => !c.blockExport,
      disabledReason: getExportDisabledReason,
      run: () => { if (editor) exportDocMarkdown(meta.title, editor.getHTML()); },
    },
    ...DOC_LANGUAGES.map((lang, i): ActionDefinition => ({
      id: `docs.file.lang.${lang.code}`,
      menuPath: ['file', 'language', lang.code],
      label: lang.label,
      order: 10 + i,
      isChecked: () => settings.docLanguage === lang.code,
      run: () => {
        ctx.onUpdateSettings({ docLanguage: lang.code });
        ctx.onNotify(`Document language set to ${lang.label}`);
      },
    })),
    {
      id: 'docs.file.pageSetup',
      menuPath: ['file', 'pageSetup'],
      label: 'Page setup',
      order: 112,
      dividerBefore: true,
      run: () => ctx.onOpenDialog('pageSetup'),
    },

    // Edit extras
    {
      id: 'docs.edit.selectAll',
      menuPath: ['edit', 'selectAll'],
      label: 'Select all',
      shortcut: 'Mod+A',
      order: 70,
      dividerBefore: true,
      run: () => { editor?.chain().focus().selectAll().run(); },
    },
    {
      id: 'docs.edit.delete',
      menuPath: ['edit', 'delete'],
      label: 'Delete',
      order: 75,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => { editor?.chain().focus().deleteSelection().run(); },
    },

    // View extras
    {
      id: 'docs.view.mode.editing',
      menuPath: ['view', 'mode', 'editing'],
      label: 'Editing',
      order: 10,
      isChecked: () => !effectiveViewing && !suggestionMode,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => {
        if (ctx.onSetMode) ctx.onSetMode('editing');
        else {
          if (suggestionMode) ctx.onToggleSuggestionMode();
          editor?.setEditable(canEdit);
        }
      },
    },
    {
      id: 'docs.view.mode.suggesting',
      menuPath: ['view', 'mode', 'suggesting'],
      label: 'Suggesting',
      order: 20,
      isChecked: () => !effectiveViewing && suggestionMode,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => {
        if (ctx.onSetMode) ctx.onSetMode('suggesting');
        else if (!suggestionMode) ctx.onToggleSuggestionMode();
      },
    },
    {
      id: 'docs.view.mode.viewing',
      menuPath: ['view', 'mode', 'viewing'],
      label: 'Viewing',
      order: 30,
      isChecked: () => effectiveViewing,
      run: () => {
        if (ctx.onSetMode) ctx.onSetMode('viewing');
        else editor?.setEditable(false);
      },
    },
    {
      id: 'docs.view.outline',
      menuPath: ['view', 'outline'],
      labelKey: 'docsOutline',
      shortcut: 'Mod+Alt+A',
      order: 50,
      dividerBefore: true,
      isChecked: () => settings.showOutline,
      run: () => ctx.onUpdateSettings({ showOutline: !settings.showOutline }),
    },
    {
      id: 'docs.view.ruler',
      menuPath: ['view', 'ruler'],
      labelKey: 'docsRulerToggle',
      order: 52,
      isChecked: () => settings.showRuler,
      run: () => ctx.onUpdateSettings({ showRuler: !settings.showRuler }),
    },
    {
      id: 'docs.view.nonPrinting',
      menuPath: ['view', 'nonPrinting'],
      label: 'Show non-printing characters',
      shortcut: 'Mod+Shift+P',
      order: 54,
      isChecked: () => settings.showNonPrinting,
      run: () => ctx.onUpdateSettings({ showNonPrinting: !settings.showNonPrinting }),
    },
    {
      id: 'docs.view.lineNumbers',
      menuPath: ['view', 'lineNumbers'],
      label: 'Show line numbers',
      order: 56,
      isChecked: () => settings.showLineNumbers,
      run: () => ctx.onUpdateSettings({ showLineNumbers: !settings.showLineNumbers }),
    },
    {
      id: 'docs.view.printLayout',
      menuPath: ['view', 'printLayout'],
      label: 'Show print layout',
      order: 70,
      dividerBefore: true,
      isChecked: () => settings.pagedMode,
      run: () => ctx.onUpdateSettings({ pagedMode: !settings.pagedMode }),
    },
    {
      id: 'docs.view.letter',
      menuPath: ['view', 'letter'],
      label: `${PAGE_FORMATS.letter.label} (${PAGE_FORMATS.letter.sublabel})`,
      order: 72,
      isChecked: () => settings.pagedMode && settings.pageSize === 'letter',
      run: () => ctx.onUpdateSettings({ pagedMode: true, pageSize: 'letter' }),
    },
    {
      id: 'docs.view.a4',
      menuPath: ['view', 'a4'],
      label: `${PAGE_FORMATS.a4.label} (${PAGE_FORMATS.a4.sublabel})`,
      order: 74,
      isChecked: () => settings.pagedMode && settings.pageSize === 'a4',
      run: () => ctx.onUpdateSettings({ pagedMode: true, pageSize: 'a4' }),
    },

    // Insert
    {
      id: 'docs.insert.img.upload',
      menuPath: ['insert', 'image', 'upload'],
      label: 'Upload from computer',
      order: 10,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: ctx.onOpenImageUpload,
    },
    {
      id: 'docs.insert.img.url',
      menuPath: ['insert', 'image', 'url'],
      label: 'By URL (via Link)',
      order: 20,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: ctx.onOpenLink,
    },
    {
      id: 'docs.insert.table.picker',
      menuPath: ['insert', 'table', 'picker'],
      label: 'Choose table size…',
      order: 10,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => ctx.onOpenDialog('tablePicker'),
    },
    {
      id: 'docs.insert.table.3x3',
      menuPath: ['insert', 'table', '3x3'],
      label: 'Quick 3 × 3 table',
      order: 20,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => { editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); },
    },
    {
      id: 'docs.insert.table.4x4',
      menuPath: ['insert', 'table', '4x4'],
      label: 'Quick 4 × 4 table',
      order: 30,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => { editor?.chain().focus().insertTable({ rows: 4, cols: 4, withHeaderRow: true }).run(); },
    },
    {
      id: 'docs.insert.blocks.browse',
      menuPath: ['insert', 'blocks', 'browse'],
      label: 'Browse building blocks…',
      order: 10,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => ctx.onOpenDialog('buildingBlocks'),
    },
    ...CODE_BLOCK_LANGUAGES.map((lang, i): ActionDefinition => ({
      id: `docs.insert.code.${lang.label.toLowerCase().replace(/\W+/g, '')}`,
      menuPath: ['insert', 'blocks', `code-${i}`],
      label: `Code block: ${lang.label}`,
      order: 20 + i,
      dividerBefore: lang.label === 'Plain text',
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => {
        editor
          ?.chain()
          .focus()
          .insertContent(`<pre><code>${lang.sample.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</code></pre>`)
          .run();
      },
    })),
    {
      id: 'docs.insert.hr',
      menuPath: ['insert', 'hr'],
      label: 'Horizontal line',
      order: 40,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => { editor?.chain().focus().setHorizontalRule().run(); },
    },
    {
      id: 'docs.insert.symbols',
      menuPath: ['insert', 'symbols'],
      label: 'Symbols & special characters',
      order: 45,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => ctx.onOpenDialog('symbols'),
    },
    {
      id: 'docs.insert.link',
      menuPath: ['insert', 'link'],
      label: t('insertLink'),
      order: 55,
      dividerBefore: true,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: ctx.onOpenLink,
    },
    {
      id: 'docs.insert.chart',
      menuPath: ['insert', 'chart'],
      label: 'Chart',
      order: 60,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: ctx.onOpenChart,
    },
    {
      id: 'docs.insert.pageBreak',
      menuPath: ['insert', 'pageElements', 'break'],
      label: t('pageBreak'),
      shortcut: 'Mod+Enter',
      order: 10,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => { editor?.chain().focus().setPageBreak().run(); },
    },
    {
      id: 'docs.insert.headerFooter',
      menuPath: ['insert', 'pageElements', 'headerFooter'],
      label: 'Header & footer…',
      order: 20,
      run: () => ctx.onOpenDialog('pageSetup'),
    },
    {
      id: 'docs.insert.pageNumbers',
      menuPath: ['insert', 'pageElements', 'numbers'],
      label: 'Page numbers…',
      order: 30,
      run: () => ctx.onOpenDialog('pageSetup'),
    },
    {
      id: 'docs.insert.chip.date',
      menuPath: ['insert', 'chips', 'date'],
      label: `Date: ${new Date().toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })}`,
      order: 10,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => {
        editor
          ?.chain()
          .focus()
          .insertContent(
            `<span class="workdesk-chip">${new Date().toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })}</span> `,
          )
          .run();
      },
    },
    {
      id: 'docs.insert.chip.person',
      menuPath: ['insert', 'chips', 'person'],
      label: `Person: @${userName}`,
      order: 20,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => {
        const safeName = userName.replace(/</g, '&lt;').replace(/>/g, '&gt;');
        editor?.chain().focus().insertContent(`<span class="workdesk-chip">@${safeName}</span> `).run();
      },
    },
    {
      id: 'docs.insert.watermark',
      menuPath: ['insert', 'watermark'],
      label: 'Watermark…',
      order: 85,
      run: () => ctx.onOpenDialog('pageSetup'),
    },
    {
      id: 'docs.insert.footnote',
      menuPath: ['insert', 'footnote'],
      label: 'Footnote',
      shortcut: 'Ctrl+Alt+F',
      order: 60,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => ctx.onInsertFootnote?.(),
    },
    {
      id: 'docs.insert.equation',
      menuPath: ['insert', 'equation'],
      label: 'Equation…',
      order: 65,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => ctx.onInsertEquation?.(),
    },
    {
      id: 'docs.insert.citation',
      menuPath: ['insert', 'citation'],
      label: 'Citation (BibTeX)…',
      order: 70,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => ctx.onInsertCitation?.(),
    },
    {
      id: 'docs.insert.dropdown',
      menuPath: ['insert', 'dropdown'],
      label: 'Dropdown…',
      order: 72,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => ctx.onInsertDropdown?.(),
    },
    {
      id: 'docs.insert.smartChip',
      menuPath: ['insert', 'chips', 'smart'],
      label: 'Smart chip (type @)…',
      order: 30,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => ctx.onInsertSmartChip?.(),
    },
    {
      id: 'docs.insert.bookmark',
      menuPath: ['insert', 'bookmark'],
      label: 'Bookmark…',
      order: 74,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => ctx.onInsertBookmark?.(),
    },
    ...(['plain', 'dotted', 'links'] as const).map((style, i) => ({
      id: `docs.insert.toc.${style}`,
      menuPath: ['insert', 'toc', style],
      label: style === 'plain' ? 'Plain text' : style === 'dotted' ? 'With leader dots' : 'Blue links',
      order: 10 + i * 10,
      isEnabled: (c: { canEdit: boolean }) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => ctx.onInsertToc?.(style),
    })),
    {
      id: 'docs.insert.bibliography',
      menuPath: ['insert', 'bibliography'],
      label: 'Bibliography',
      order: 76,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => ctx.onInsertBibliography?.(),
    },
    {
      id: 'docs.insert.sectionBreak.next',
      menuPath: ['insert', 'sectionBreak', 'nextPage'],
      label: 'Next page',
      order: 10,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => ctx.onInsertSectionBreakNext?.(),
    },
    ...([1, 2, 3] as const).map((cols) => ({
      id: `docs.insert.sectionBreak.cont${cols}`,
      menuPath: ['insert', 'sectionBreak', `continuous${cols}`],
      label: `${cols} column${cols === 1 ? '' : 's'}`,
      order: 20 + cols * 10,
      isEnabled: (c: { canEdit: boolean }) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => ctx.onInsertSectionBreakContinuous?.(cols),
    })),
    {
      id: 'docs.insert.comment',
      menuPath: ['insert', 'comment'],
      label: t('addComment'),
      shortcut: 'Mod+Alt+M',
      order: 95,
      dividerBefore: true,
      run: ctx.onOpenComments,
    },

    // Format
    { id: 'docs.fmt.bold', menuPath: ['format', 'text', 'bold'], label: 'Bold', shortcut: 'Mod+B', order: 10, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, isChecked: () => Boolean(editor?.isActive('bold')), run: () => { editor?.chain().focus().toggleBold().run(); } },
    { id: 'docs.fmt.italic', menuPath: ['format', 'text', 'italic'], label: 'Italic', shortcut: 'Mod+I', order: 20, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, isChecked: () => Boolean(editor?.isActive('italic')), run: () => { editor?.chain().focus().toggleItalic().run(); } },
    { id: 'docs.fmt.underline', menuPath: ['format', 'text', 'underline'], label: 'Underline', shortcut: 'Mod+U', order: 30, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, isChecked: () => Boolean(editor?.isActive('underline')), run: () => { editor?.chain().focus().toggleUnderline().run(); } },
    { id: 'docs.fmt.strike', menuPath: ['format', 'text', 'strike'], label: 'Strikethrough', shortcut: 'Alt+Shift+5', order: 40, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, isChecked: () => Boolean(editor?.isActive('strike')), run: () => { editor?.chain().focus().toggleStrike().run(); } },
    { id: 'docs.fmt.sup', menuPath: ['format', 'text', 'sup'], label: 'Superscript', order: 50, dividerBefore: true, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, isChecked: () => Boolean(editor?.isActive('superscript')), run: () => { editor?.chain().focus().toggleSuperscript().run(); } },
    { id: 'docs.fmt.sub', menuPath: ['format', 'text', 'sub'], label: 'Subscript', order: 60, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, isChecked: () => Boolean(editor?.isActive('subscript')), run: () => { editor?.chain().focus().toggleSubscript().run(); } },
    { id: 'docs.fmt.lower', menuPath: ['format', 'text', 'lower'], label: 'lowercase', order: 70, dividerBefore: true, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => applySelectionCase(editor, 'lower') },
    { id: 'docs.fmt.upper', menuPath: ['format', 'text', 'upper'], label: 'UPPERCASE', order: 80, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => applySelectionCase(editor, 'upper') },
    { id: 'docs.fmt.title', menuPath: ['format', 'text', 'title'], label: 'Title Case', order: 90, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => applySelectionCase(editor, 'title') },

    { id: 'docs.fmt.p', menuPath: ['format', 'paragraph', 'p'], label: 'Normal text', order: 10, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, isChecked: () => Boolean(editor?.isActive('paragraph')), run: () => { editor?.chain().focus().setParagraph().run(); } },
    ...([1, 2, 3, 4] as const).map((lvl): ActionDefinition => ({
      id: `docs.fmt.h${lvl}`,
      menuPath: ['format', 'paragraph', `h${lvl}`],
      label: `Heading ${lvl}`,
      order: 10 + lvl * 10,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      isChecked: () => Boolean(editor?.isActive('heading', { level: lvl })),
      run: () => { editor?.chain().focus().toggleHeading({ level: lvl }).run(); },
    })),
    { id: 'docs.fmt.quote', menuPath: ['format', 'paragraph', 'quote'], label: 'Quote', order: 60, dividerBefore: true, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, isChecked: () => Boolean(editor?.isActive('blockquote')), run: () => { editor?.chain().focus().toggleBlockquote().run(); } },

    ...(['left', 'center', 'right', 'justify'] as const).map((align, i): ActionDefinition => ({
      id: `docs.fmt.align.${align}`,
      menuPath: ['format', 'align', align],
      label: align === 'left' ? 'Align left' : align === 'right' ? 'Align right' : align === 'center' ? 'Center' : 'Justify',
      order: 10 + i * 10,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => { editor?.chain().focus().setTextAlign(align).run(); },
    })),
    { id: 'docs.fmt.indent.inc', menuPath: ['format', 'align', 'inc'], label: 'Increase indent', order: 60, dividerBefore: true, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => { editor?.chain().focus().sinkListItem('listItem').run(); } },
    { id: 'docs.fmt.indent.dec', menuPath: ['format', 'align', 'dec'], label: 'Decrease indent', order: 70, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => { editor?.chain().focus().liftListItem('listItem').run(); } },

    ...(([['1', 'Single (1.0)'], ['1.15', '1.15'], ['1.5', '1.5'], ['2', 'Double (2.0)']] as [DocLineSpacing, string][]).map(([val, label], i): ActionDefinition => ({
      id: `docs.fmt.spacing.${val}`,
      menuPath: ['format', 'spacing', val],
      label,
      order: 10 + i * 10,
      isChecked: () => settings.lineSpacing === val,
      run: () => ctx.onUpdateSettings({ lineSpacing: val }),
    }))),
    ...(([1, 2, 3] as DocColumns[]).map((c): ActionDefinition => ({
      id: `docs.fmt.col.${c}`,
      menuPath: ['format', 'columns', String(c)],
      label: `${c} ${c === 1 ? 'column' : 'columns'}`,
      order: c * 10,
      isChecked: () => settings.columns === c,
      run: () => ctx.onUpdateSettings({ columns: c }),
    }))),

    { id: 'docs.fmt.list.bullet', menuPath: ['format', 'lists', 'bullet'], label: 'Bulleted list', order: 10, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, isChecked: () => Boolean(editor?.isActive('bulletList')), run: () => { editor?.chain().focus().toggleBulletList().run(); } },
    { id: 'docs.fmt.list.ordered', menuPath: ['format', 'lists', 'ordered'], label: 'Numbered list', order: 20, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, isChecked: () => Boolean(editor?.isActive('orderedList')), run: () => { editor?.chain().focus().toggleOrderedList().run(); } },
    { id: 'docs.fmt.list.task', menuPath: ['format', 'lists', 'task'], label: 'Checklist', order: 30, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, isChecked: () => Boolean(editor?.isActive('taskList')), run: () => { editor?.chain().focus().toggleTaskList().run(); } },

    { id: 'docs.fmt.headersFooters', menuPath: ['format', 'headersFooters'], label: 'Headers & footers…', order: 70, dividerBefore: true, run: () => ctx.onOpenDialog('pageSetup') },
    { id: 'docs.fmt.orient.portrait', menuPath: ['format', 'orientation', 'portrait'], label: 'Portrait', order: 10, isChecked: () => settings.orientation === 'portrait', run: () => ctx.onUpdateSettings({ pagedMode: true, orientation: 'portrait' }) },
    { id: 'docs.fmt.orient.landscape', menuPath: ['format', 'orientation', 'landscape'], label: 'Landscape', order: 20, isChecked: () => settings.orientation === 'landscape', run: () => ctx.onUpdateSettings({ pagedMode: true, orientation: 'landscape' }) },
    {
      id: 'docs.fmt.clear',
      menuPath: ['format', 'clear'],
      label: t('clearFormatting'),
      shortcut: 'Mod+\\',
      order: 95,
      dividerBefore: true,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => { editor?.chain().focus().unsetAllMarks().clearNodes().run(); },
    },

    // Tools
    { id: 'docs.tools.spell.check', menuPath: ['tools', 'spelling', 'check'], label: 'Spelling & grammar check…', order: 10, run: () => ctx.onOpenDialog('spellcheck') },
    { id: 'docs.tools.spell.underlines', menuPath: ['tools', 'spelling', 'underlines'], label: 'Show spelling underlines', order: 20, isChecked: () => settings.spellcheckEnabled, run: () => ctx.onUpdateSettings({ spellcheckEnabled: !settings.spellcheckEnabled }) },
    { id: 'docs.tools.wordCount', menuPath: ['tools', 'wordCount'], label: 'Word count', shortcut: 'Mod+Shift+C', order: 20, run: ctx.onOpenWordCount },
    { id: 'docs.tools.review', menuPath: ['tools', 'review'], label: 'Review suggested edits', order: 30, run: () => (ctx.onOpenReviewSuggestions ? ctx.onOpenReviewSuggestions() : ctx.onOpenComments()) },
    { id: 'docs.tools.compare', menuPath: ['tools', 'compare'], label: 'Compare documents…', order: 35, run: () => ctx.onOpenCompareDocs?.() },
    { id: 'docs.tools.translate', menuPath: ['tools', 'translate'], label: 'Translate document…', order: 36, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onOpenTranslate?.() },
    { id: 'docs.tools.bookmarks', menuPath: ['tools', 'bookmarks'], label: 'Bookmarks…', order: 37, run: () => ctx.onInsertBookmark?.() },
    { id: 'docs.tools.linkedObjects', menuPath: ['tools', 'linkedObjects'], label: 'Linked objects', order: 50, dividerBefore: true, run: () => ctx.onOpenDialog('linkedObjects') },
    { id: 'docs.tools.prefs', menuPath: ['tools', 'prefs'], label: 'Preferences', order: 60, dividerBefore: true, run: () => ctx.onOpenDialog('preferences') },

    // Extensions
    { id: 'docs.ext.manage', menuPath: ['extensions', 'addons', 'manage'], label: 'Manage workspace add-ons…', order: 10, run: () => ctx.onOpenDialog('addons') },
    {
      id: 'docs.ext.zen',
      menuPath: ['extensions', 'addons', 'zen'],
      label: 'Focus Zen Mode',
      order: 20,
      dividerBefore: true,
      isChecked: () => settings.zenMode,
      run: () =>
        ctx.onUpdateSettings({
          zenMode: !settings.zenMode,
          showOutline: settings.zenMode,
          showRuler: settings.zenMode,
        }),
    },
    {
      id: 'docs.ext.statusBar',
      menuPath: ['extensions', 'addons', 'statusBar'],
      label: 'Document Statistics Bar',
      order: 30,
      isChecked: () => settings.showStatusBar,
      run: () => ctx.onUpdateSettings({ showStatusBar: !settings.showStatusBar }),
    },
  ];
}
