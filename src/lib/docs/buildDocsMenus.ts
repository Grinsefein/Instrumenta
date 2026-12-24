import type { Editor } from '@tiptap/core';
import type { MenuDefinition } from '../../components/EditorShell';
import type { DocMeta } from '../types';
import type { TranslationKey } from '../i18n';
import {
  exportDocDocx,
  exportDocHtml,
  exportDocMarkdown,
  exportDocRtf,
  exportDocTxt,
} from '../export/exporters';
import { PAGE_FORMATS } from './pagination';
import {
  CODE_BLOCK_LANGUAGES,
  DOC_LANGUAGES,
  transformCase,
  type DocColumns,
  type DocLineSpacing,
} from './docMenuHelpers';
import type { DocsDialogKind, DocsLayoutSettings } from '../../components/docs/DocsMenuDialogs';

export interface BuildDocsMenusInput {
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
  onOpenImport: () => void;
  onOpenImageUpload: () => void;
  onOpenLink: () => void;
  onOpenChart: () => void;
  onOpenFind: () => void;
  onOpenWordCount: () => void;
  onOpenComments: () => void;
  onOpenHistory: () => void;
  onOpenShare: () => void;
  onOpenMove: () => void;
  onSetMode?: (mode: 'editing' | 'suggesting' | 'viewing') => void;
  viewingPreview?: boolean;
  onMakeCopy: () => void;
  onCreateNewDoc: () => void;
  onPastePlain: () => void;
  onToggleFullscreen: () => void;
  onJumpRename: () => void;
  onNotify: (message: string) => void;
}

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

export function buildDocsMenus(ctx: BuildDocsMenusInput): MenuDefinition[] {
  const {
    editor,
    meta,
    settings,
    suggestionMode,
    canEdit,
    userName,
    locale,
    t,
  } = ctx;

  const currentLineSpacing = settings.lineSpacing;
  const blockExport =
    !canEdit &&
    Boolean(meta.securityRestrictions?.disableViewerDownloadPrintCopy ?? meta.disableDownloadCopyPrint);
  const effectiveViewing = !canEdit || Boolean(ctx.viewingPreview);

  return [
    // 1. FILE
    {
      label: t('menuFile'),
      items: [
        {
          label: 'New',
          children: [
            { label: 'Document', onClick: ctx.onCreateNewDoc },
            { label: 'From template gallery', onClick: () => ctx.onNavigate('/docs') },
          ],
        },
        { label: 'Open', shortcut: 'Ctrl+O', onClick: ctx.onOpenImport, disabled: !canEdit },
        { label: 'Make a copy', onClick: ctx.onMakeCopy, disabled: blockExport },
        {
          label: 'Share',
          dividerBefore: true,
          children: [
            { label: 'Share with others', onClick: ctx.onOpenShare },
            {
              label: 'Copy share link',
              onClick: () => {
                const url = `${window.location.origin}/docs/${meta.id}`;
                navigator.clipboard?.writeText(url).catch(() => {});
                ctx.onNotify('Share link copied to clipboard');
              },
            },
          ],
        },
        {
          label: 'Email',
          children: [
            { label: 'Email this file', onClick: () => ctx.onOpenDialog('email') },
            { label: 'Email draft block', onClick: () => ctx.onOpenDialog('buildingBlocks'), disabled: !canEdit },
          ],
        },
        {
          label: 'Download',
          disabled: blockExport,
          children: [
            { label: 'Microsoft Word (.docx)', disabled: blockExport, onClick: () => editor && exportDocDocx(meta.title, editor.getHTML()) },
            { label: 'PDF Document (.pdf)', disabled: blockExport, onClick: () => window.print() },
            { label: 'Rich Text Format (.rtf)', disabled: blockExport, onClick: () => editor && exportDocRtf(meta.title, editor.getHTML()) },
            { label: 'Plain Text (.txt)', disabled: blockExport, onClick: () => editor && exportDocTxt(meta.title, editor.getHTML()) },
            { label: 'Web Page (.html)', disabled: blockExport, onClick: () => editor && exportDocHtml(meta.title, editor.getHTML()) },
            { label: 'Markdown (.md)', disabled: blockExport, onClick: () => editor && exportDocMarkdown(meta.title, editor.getHTML()) },
          ],
        },
        { label: 'Rename', dividerBefore: true, onClick: ctx.onJumpRename, disabled: !canEdit },
        { label: 'Move', onClick: ctx.onOpenMove },
        { label: 'Move to trash', onClick: () => ctx.onOpenDialog('confirmDelete'), disabled: !canEdit },
        {
          label: t('versionHistory'),
          dividerBefore: true,
          children: [
            { label: 'See version history', shortcut: 'Ctrl+Alt+Shift+H', onClick: ctx.onOpenHistory },
          ],
        },
        { label: 'Details', dividerBefore: true, onClick: () => ctx.onOpenDialog('details') },
        { label: 'Security limitations', onClick: () => ctx.onOpenDialog('security') },
        {
          label: 'Language',
          children: DOC_LANGUAGES.map((lang) => ({
            label: lang.label,
            checked: settings.docLanguage === lang.code,
            onClick: () => {
              ctx.onUpdateSettings({ docLanguage: lang.code });
              ctx.onNotify(`Document language set to ${lang.label}`);
            },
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
        { label: t('undo'), shortcut: 'Ctrl+Z', onClick: () => editor?.chain().focus().undo().run(), disabled: !canEdit },
        { label: t('redo'), shortcut: 'Ctrl+Y', onClick: () => editor?.chain().focus().redo().run(), disabled: !canEdit },
        { label: t('cut'), shortcut: 'Ctrl+X', dividerBefore: true, onClick: () => document.execCommand('cut'), disabled: !canEdit },
        { label: t('copy'), shortcut: 'Ctrl+C', onClick: () => document.execCommand('copy') },
        {
          label: t('paste'),
          shortcut: 'Ctrl+V',
          disabled: !canEdit,
          onClick: () => {
            navigator.clipboard?.readText().then((txt) => {
              if (txt) editor?.chain().focus().insertContent(txt).run();
            }).catch(() => document.execCommand('paste'));
          },
        },
        {
          label: 'Paste without formatting',
          shortcut: 'Ctrl+Shift+V',
          disabled: !canEdit,
          onClick: ctx.onPastePlain,
        },
        { label: 'Select all', shortcut: 'Ctrl+A', dividerBefore: true, onClick: () => editor?.chain().focus().selectAll().run() },
        { label: 'Delete', onClick: () => editor?.chain().focus().deleteSelection().run(), disabled: !canEdit },
        { label: t('findReplace'), shortcut: 'Ctrl+H', dividerBefore: true, onClick: ctx.onOpenFind },
      ],
    },

    // 3. VIEW
    {
      label: t('menuView'),
      items: [
        {
          label: 'Mode',
          children: [
            {
              label: 'Editing',
              checked: !effectiveViewing && !suggestionMode,
              disabled: !canEdit,
              onClick: () => {
                if (ctx.onSetMode) {
                  ctx.onSetMode('editing');
                } else {
                  if (suggestionMode) ctx.onToggleSuggestionMode();
                  editor?.setEditable(canEdit);
                }
              },
            },
            {
              label: 'Suggesting',
              checked: !effectiveViewing && suggestionMode,
              disabled: !canEdit,
              onClick: () => {
                if (ctx.onSetMode) {
                  ctx.onSetMode('suggesting');
                } else if (!suggestionMode) {
                  ctx.onToggleSuggestionMode();
                }
              },
            },
            {
              label: 'Viewing',
              checked: effectiveViewing,
              onClick: () => {
                if (ctx.onSetMode) {
                  ctx.onSetMode('viewing');
                } else {
                  editor?.setEditable(false);
                }
              },
            },
          ],
        },
        { label: 'Comments', onClick: ctx.onOpenComments, dividerBefore: true },
        {
          label: t('docsOutline'),
          shortcut: 'Ctrl+Alt+A',
          checked: settings.showOutline,
          dividerBefore: true,
          onClick: () => ctx.onUpdateSettings({ showOutline: !settings.showOutline }),
        },
        {
          label: t('docsRulerToggle'),
          checked: settings.showRuler,
          onClick: () => ctx.onUpdateSettings({ showRuler: !settings.showRuler }),
        },
        {
          label: 'Show non-printing characters',
          shortcut: 'Ctrl+Shift+P',
          checked: settings.showNonPrinting,
          onClick: () => ctx.onUpdateSettings({ showNonPrinting: !settings.showNonPrinting }),
        },
        {
          label: 'Show line numbers',
          checked: settings.showLineNumbers,
          onClick: () => ctx.onUpdateSettings({ showLineNumbers: !settings.showLineNumbers }),
        },
        {
          label: 'Show print layout',
          checked: settings.pagedMode,
          dividerBefore: true,
          onClick: () => ctx.onUpdateSettings({ pagedMode: !settings.pagedMode }),
        },
        {
          label: `${PAGE_FORMATS.letter.label} (${PAGE_FORMATS.letter.sublabel})`,
          checked: settings.pagedMode && settings.pageSize === 'letter',
          onClick: () => ctx.onUpdateSettings({ pagedMode: true, pageSize: 'letter' }),
        },
        {
          label: `${PAGE_FORMATS.a4.label} (${PAGE_FORMATS.a4.sublabel})`,
          checked: settings.pagedMode && settings.pageSize === 'a4',
          onClick: () => ctx.onUpdateSettings({ pagedMode: true, pageSize: 'a4' }),
        },
        { label: 'Full screen', dividerBefore: true, onClick: ctx.onToggleFullscreen },
      ],
    },

    // 4. INSERT
    {
      label: t('menuInsert'),
      items: [
        {
          label: t('insertImage'),
          disabled: !canEdit,
          children: [
            { label: 'Upload from computer', onClick: ctx.onOpenImageUpload },
            { label: 'By URL (via Link)', onClick: ctx.onOpenLink },
          ],
        },
        {
          label: t('insertTable'),
          disabled: !canEdit,
          children: [
            { label: 'Choose table size…', onClick: () => ctx.onOpenDialog('tablePicker') },
            { label: 'Quick 3 × 3 table', onClick: () => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
            { label: 'Quick 4 × 4 table', onClick: () => editor?.chain().focus().insertTable({ rows: 4, cols: 4, withHeaderRow: true }).run() },
          ],
        },
        {
          label: 'Building blocks',
          disabled: !canEdit,
          children: [
            { label: 'Browse building blocks…', onClick: () => ctx.onOpenDialog('buildingBlocks') },
            ...CODE_BLOCK_LANGUAGES.map((lang) => ({
              label: `Code block: ${lang.label}`,
              dividerBefore: lang.label === 'Plain text',
              onClick: () =>
                editor
                  ?.chain()
                  .focus()
                  .insertContent(`<pre><code>${lang.sample.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</code></pre>`)
                  .run(),
            })),
          ],
        },
        {
          label: 'Horizontal line',
          disabled: !canEdit,
          onClick: () => editor?.chain().focus().setHorizontalRule().run(),
        },
        {
          label: 'Symbols & special characters',
          disabled: !canEdit,
          onClick: () => ctx.onOpenDialog('symbols'),
        },
        { label: t('insertLink'), dividerBefore: true, onClick: ctx.onOpenLink, disabled: !canEdit },
        {
          label: 'Chart (Recharts)',
          disabled: !canEdit,
          onClick: ctx.onOpenChart,
        },
        {
          label: 'Page elements',
          dividerBefore: true,
          children: [
            { label: t('pageBreak'), shortcut: 'Ctrl+Enter', disabled: !canEdit, onClick: () => editor?.chain().focus().setPageBreak().run() },
            { label: 'Header & footer…', onClick: () => ctx.onOpenDialog('pageSetup') },
            { label: 'Page numbers…', onClick: () => ctx.onOpenDialog('pageSetup') },
          ],
        },
        {
          label: 'Smart chips',
          disabled: !canEdit,
          children: [
            {
              label: `Date: ${new Date().toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })}`,
              onClick: () =>
                editor
                  ?.chain()
                  .focus()
                  .insertContent(`<span class="workdesk-chip">${new Date().toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })}</span> `)
                  .run(),
            },
            {
              label: `Person: @${userName}`,
              onClick: () => editor?.chain().focus().insertContent(`<span class="workdesk-chip">@${userName}</span> `).run(),
            },
          ],
        },
        {
          label: 'Bookmark',
          disabled: !canEdit,
          onClick: () => {
            editor?.chain().focus().insertContent('<span class="workdesk-chip">⚑ Bookmark</span> ').run();
            ctx.onNotify('Bookmark marker inserted');
          },
        },
        {
          label: 'Footnote',
          disabled: !canEdit,
          onClick: () => {
            editor?.chain().focus().insertContent('<sup>[1]</sup>').run();
            ctx.onNotify('Footnote reference inserted');
          },
        },
        { label: 'Watermark…', onClick: () => ctx.onOpenDialog('pageSetup') },
        { label: t('addComment'), shortcut: 'Ctrl+Alt+M', dividerBefore: true, onClick: ctx.onOpenComments },
      ],
    },

    // 5. FORMAT
    {
      label: t('menuFormat'),
      items: [
        {
          label: 'Text',
          disabled: !canEdit,
          children: [
            { label: 'Bold', shortcut: 'Ctrl+B', checked: Boolean(editor?.isActive('bold')), onClick: () => editor?.chain().focus().toggleBold().run() },
            { label: 'Italic', shortcut: 'Ctrl+I', checked: Boolean(editor?.isActive('italic')), onClick: () => editor?.chain().focus().toggleItalic().run() },
            { label: 'Underline', shortcut: 'Ctrl+U', checked: Boolean(editor?.isActive('underline')), onClick: () => editor?.chain().focus().toggleUnderline().run() },
            { label: 'Strikethrough', shortcut: 'Alt+Shift+5', checked: Boolean(editor?.isActive('strike')), onClick: () => editor?.chain().focus().toggleStrike().run() },
            { label: 'Superscript', checked: Boolean(editor?.isActive('superscript')), dividerBefore: true, onClick: () => editor?.chain().focus().toggleSuperscript().run() },
            { label: 'Subscript', checked: Boolean(editor?.isActive('subscript')), onClick: () => editor?.chain().focus().toggleSubscript().run() },
            { label: 'lowercase', dividerBefore: true, onClick: () => applySelectionCase(editor, 'lower') },
            { label: 'UPPERCASE', onClick: () => applySelectionCase(editor, 'upper') },
            { label: 'Title Case', onClick: () => applySelectionCase(editor, 'title') },
          ],
        },
        {
          label: 'Paragraph styles',
          disabled: !canEdit,
          children: [
            { label: 'Normal text', checked: Boolean(editor?.isActive('paragraph')), onClick: () => editor?.chain().focus().setParagraph().run() },
            { label: 'Heading 1', checked: Boolean(editor?.isActive('heading', { level: 1 })), onClick: () => editor?.chain().focus().toggleHeading({ level: 1 }).run() },
            { label: 'Heading 2', checked: Boolean(editor?.isActive('heading', { level: 2 })), onClick: () => editor?.chain().focus().toggleHeading({ level: 2 }).run() },
            { label: 'Heading 3', checked: Boolean(editor?.isActive('heading', { level: 3 })), onClick: () => editor?.chain().focus().toggleHeading({ level: 3 }).run() },
            { label: 'Heading 4', checked: Boolean(editor?.isActive('heading', { level: 4 })), onClick: () => editor?.chain().focus().toggleHeading({ level: 4 }).run() },
            { label: 'Quote', dividerBefore: true, checked: Boolean(editor?.isActive('blockquote')), onClick: () => editor?.chain().focus().toggleBlockquote().run() },
          ],
        },
        {
          label: 'Align & indent',
          disabled: !canEdit,
          children: [
            { label: 'Align left', onClick: () => editor?.chain().focus().setTextAlign('left').run() },
            { label: 'Center', onClick: () => editor?.chain().focus().setTextAlign('center').run() },
            { label: 'Align right', onClick: () => editor?.chain().focus().setTextAlign('right').run() },
            { label: 'Justify', onClick: () => editor?.chain().focus().setTextAlign('justify').run() },
            { label: 'Increase indent', dividerBefore: true, onClick: () => editor?.chain().focus().sinkListItem('listItem').run() },
            { label: 'Decrease indent', onClick: () => editor?.chain().focus().liftListItem('listItem').run() },
          ],
        },
        {
          label: 'Line & paragraph spacing',
          children: (
            [
              ['1', 'Single (1.0)'],
              ['1.15', '1.15'],
              ['1.5', '1.5'],
              ['2', 'Double (2.0)'],
            ] as [DocLineSpacing, string][]
          ).map(([val, label]) => ({
            label,
            checked: currentLineSpacing === val,
            onClick: () => ctx.onUpdateSettings({ lineSpacing: val }),
          })),
        },
        {
          label: 'Columns',
          children: ([1, 2, 3] as DocColumns[]).map((c) => ({
            label: `${c} ${c === 1 ? 'column' : 'columns'}`,
            checked: settings.columns === c,
            onClick: () => ctx.onUpdateSettings({ columns: c }),
          })),
        },
        {
          label: 'Bullets & numbering',
          disabled: !canEdit,
          children: [
            { label: 'Bulleted list', checked: Boolean(editor?.isActive('bulletList')), onClick: () => editor?.chain().focus().toggleBulletList().run() },
            { label: 'Numbered list', checked: Boolean(editor?.isActive('orderedList')), onClick: () => editor?.chain().focus().toggleOrderedList().run() },
            { label: 'Checklist', checked: Boolean(editor?.isActive('taskList')), onClick: () => editor?.chain().focus().toggleTaskList().run() },
          ],
        },
        { label: 'Headers & footers…', dividerBefore: true, onClick: () => ctx.onOpenDialog('pageSetup') },
        { label: 'Page numbers…', onClick: () => ctx.onOpenDialog('pageSetup') },
        {
          label: 'Page orientation',
          children: [
            { label: 'Portrait', checked: settings.orientation === 'portrait', onClick: () => ctx.onUpdateSettings({ pagedMode: true, orientation: 'portrait' }) },
            { label: 'Landscape', checked: settings.orientation === 'landscape', onClick: () => ctx.onUpdateSettings({ pagedMode: true, orientation: 'landscape' }) },
          ],
        },
        {
          label: t('clearFormatting'),
          shortcut: 'Ctrl+\\',
          dividerBefore: true,
          disabled: !canEdit,
          onClick: () => editor?.chain().focus().unsetAllMarks().clearNodes().run(),
        },
      ],
    },

    // 6. TOOLS
    {
      label: t('menuTools'),
      items: [
        {
          label: 'Spelling and grammar',
          children: [
            { label: 'Spelling & grammar check…', onClick: () => ctx.onOpenDialog('spellcheck') },
            {
              label: 'Show spelling underlines',
              checked: settings.spellcheckEnabled,
              onClick: () => ctx.onUpdateSettings({ spellcheckEnabled: !settings.spellcheckEnabled }),
            },
          ],
        },
        { label: 'Word count', shortcut: 'Ctrl+Shift+C', onClick: ctx.onOpenWordCount },
        { label: 'Review suggested edits', onClick: ctx.onOpenComments },
        { label: 'Document outline', checked: settings.showOutline, onClick: () => ctx.onUpdateSettings({ showOutline: !settings.showOutline }) },
        { label: 'Line numbers', checked: settings.showLineNumbers, onClick: () => ctx.onUpdateSettings({ showLineNumbers: !settings.showLineNumbers }) },
        { label: 'Linked objects', dividerBefore: true, onClick: () => ctx.onOpenDialog('linkedObjects') },
        { label: 'Preferences', dividerBefore: true, onClick: () => ctx.onOpenDialog('preferences') },
      ],
    },

    // 7. EXTENSIONS
    {
      label: t('menuExtensions'),
      items: [
        {
          label: 'Add-ons',
          children: [
            { label: 'Manage workspace add-ons…', onClick: () => ctx.onOpenDialog('addons') },
            {
              label: 'Focus Zen Mode',
              checked: settings.zenMode,
              dividerBefore: true,
              onClick: () =>
                ctx.onUpdateSettings({
                  zenMode: !settings.zenMode,
                  showOutline: settings.zenMode ? true : false,
                  showRuler: settings.zenMode ? true : false,
                }),
            },
            {
              label: 'Document Statistics Bar',
              checked: settings.showStatusBar,
              onClick: () => ctx.onUpdateSettings({ showStatusBar: !settings.showStatusBar }),
            },
          ],
        },
      ],
    },

    // 8. HELP
    {
      label: t('menuHelp'),
      items: [
        { label: 'Search the menus', shortcut: 'Alt+/', onClick: () => ctx.onOpenDialog('menuSearch') },
        { label: 'Docs Help', dividerBefore: true, onClick: () => ctx.onOpenDialog('help') },
        { label: 'Keyboard shortcuts', shortcut: 'Ctrl+/', onClick: () => ctx.onOpenDialog('shortcuts') },
      ],
    },
  ];
}
