import type { MenuDefinition } from '../../components/EditorShell';
import type { CellAlign, CellStyle, DocMeta, NumberFormatKind, SheetMeta } from '../types';
import type { TranslationKey } from '../i18n';
import { exportSheetCsv, exportSheetHtml, exportSheetTsv, exportSheetXlsx } from '../export/exporters';
import type { SheetsDialogKind, SheetsViewSettings } from '../../components/sheets/SheetsMenuDialogs';

export interface BuildSheetsMenusInput {
  meta: DocMeta;
  sheets: SheetMeta[];
  activeSheet: SheetMeta;
  rawBySheetName: Record<string, Record<string, string>>;
  selectedRow: number;
  selectedCol: number;
  settings: SheetsViewSettings;
  canEdit: boolean;
  userName: string;
  t: (key: TranslationKey) => string;
  onNavigate: (path: string) => void;
  onUpdateSettings: (patch: Partial<SheetsViewSettings>) => void;
  onUpdateSheetMeta: (sheetId: string, patch: Partial<SheetMeta>) => void;
  onOpenDialog: (dialog: SheetsDialogKind) => void;
  onCreateNewSheetFile: () => void;
  onMakeCopy: () => void;
  onOpenImport: () => void;
  onOpenShare: () => void;
  onOpenMove: () => void;
  onOpenHistory: () => void;
  onOpenComments: () => void;
  onOpenCharts: () => void;
  onOpenChartModal: () => void;
  onJumpRename: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onCut: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onPasteValues: () => void;
  onPasteFormat: () => void;
  onPasteTranspose: () => void;
  onClearValues: () => void;
  onClearFormatting: () => void;
  onDeleteRow: (row: number) => void;
  onDeleteCol: (col: number) => void;
  onInsertRowAbove: () => void;
  onInsertRowBelow: () => void;
  onInsertColLeft: () => void;
  onInsertColRight: () => void;
  onAddSheetTab: () => void;
  onInsertPrebuiltTable: (kind: 'tracker' | 'budget' | 'roster') => void;
  onInsertFormula: (fn: string) => void;
  onInsertCheckbox: () => void;
  onInsertSmartChip: (val: string) => void;
  onApplyStyle: (patch: Partial<CellStyle>) => void;
  onSortColumn: (asc: boolean) => void;
  onRemoveDuplicates: () => void;
  onTrimWhitespace: () => void;
  onToggleAlternatingColors: () => void;
  onRunMacro: (macro: 'header' | 'sample' | 'cleanup') => void;
  onToggleFullscreen: () => void;
  onNotify: (msg: string) => void;
}

const QUICK_FUNCTIONS = ['SUM', 'AVERAGE', 'COUNT', 'MAX', 'MIN', 'IF', 'VLOOKUP', 'MEDIAN', 'COUNTIF', 'CONCAT'];

export function buildSheetsMenus(ctx: BuildSheetsMenusInput): MenuDefinition[] {
  const { meta, sheets, activeSheet, rawBySheetName, selectedRow, selectedCol, settings, canEdit, t } = ctx;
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
            { label: 'Spreadsheet', onClick: ctx.onCreateNewSheetFile },
            { label: 'From template gallery', onClick: () => ctx.onNavigate('/sheets') },
          ],
        },
        { label: 'Open / Import', shortcut: 'Ctrl+O', onClick: ctx.onOpenImport, disabled: !canEdit },
        { label: 'Make a copy', onClick: ctx.onMakeCopy, disabled: blockExport },
        {
          label: 'Share',
          dividerBefore: true,
          children: [
            { label: 'Share with others', onClick: ctx.onOpenShare },
            {
              label: 'Copy share link',
              onClick: () => {
                navigator.clipboard?.writeText(`${window.location.origin}/sheets/${meta.id}`).catch(() => {});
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
            { label: 'Microsoft Excel (.xlsx)', disabled: blockExport, onClick: () => void exportSheetXlsx(meta.title, sheets, rawBySheetName) },
            { label: 'PDF Document (.pdf)', disabled: blockExport, onClick: () => window.print() },
            { label: 'Web Page (.html)', disabled: blockExport, onClick: () => exportSheetHtml(meta.title, activeSheet, rawBySheetName) },
            { label: 'Comma Separated Values (.csv)', disabled: blockExport, onClick: () => exportSheetCsv(meta.title, activeSheet, rawBySheetName, sheets) },
            { label: 'Tab Separated Values (.tsv)', disabled: blockExport, onClick: () => exportSheetTsv(meta.title, activeSheet, rawBySheetName) },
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
        { label: 'Settings', onClick: () => ctx.onOpenDialog('settings') },
        { label: t('printPdf'), shortcut: 'Ctrl+P', dividerBefore: true, disabled: blockExport, onClick: () => window.print() },
      ],
    },

    // 2. EDIT
    {
      label: t('menuEdit'),
      items: [
        { label: t('undo'), shortcut: 'Ctrl+Z', onClick: ctx.onUndo, disabled: !canEdit },
        { label: t('redo'), shortcut: 'Ctrl+Y', onClick: ctx.onRedo, disabled: !canEdit },
        { label: t('cut'), shortcut: 'Ctrl+X', dividerBefore: true, onClick: ctx.onCut, disabled: !canEdit },
        { label: t('copy'), shortcut: 'Ctrl+C', onClick: ctx.onCopy },
        { label: t('paste'), shortcut: 'Ctrl+V', onClick: ctx.onPaste, disabled: !canEdit },
        {
          label: 'Paste special',
          disabled: !canEdit,
          children: [
            { label: 'Values only', shortcut: 'Ctrl+Shift+V', onClick: ctx.onPasteValues },
            { label: 'Format only', shortcut: 'Ctrl+Alt+V', onClick: ctx.onPasteFormat },
            { label: 'Transpose', dividerBefore: true, onClick: ctx.onPasteTranspose },
          ],
        },
        {
          label: 'Delete',
          dividerBefore: true,
          disabled: !canEdit,
          children: [
            { label: 'Values', onClick: ctx.onClearValues },
            { label: `Row ${selectedRow + 1}`, onClick: () => ctx.onDeleteRow(selectedRow) },
            { label: `Column ${String.fromCharCode(65 + (selectedCol % 26))}`, onClick: () => ctx.onDeleteCol(selectedCol) },
          ],
        },
        { label: 'Find and replace', shortcut: 'Ctrl+H', dividerBefore: true, onClick: () => ctx.onOpenDialog('findReplace') },
      ],
    },

    // 3. VIEW
    {
      label: t('menuView'),
      items: [
        {
          label: 'Show',
          children: [
            { label: 'Formula bar', checked: settings.showFormulaBar, onClick: () => ctx.onUpdateSettings({ showFormulaBar: !settings.showFormulaBar }) },
            { label: 'Gridlines', checked: settings.showGridlines, onClick: () => ctx.onUpdateSettings({ showGridlines: !settings.showGridlines }) },
            { label: 'Formulas', checked: settings.showFormulas, onClick: () => ctx.onUpdateSettings({ showFormulas: !settings.showFormulas }) },
            { label: 'Status bar', checked: settings.showStatusBar, onClick: () => ctx.onUpdateSettings({ showStatusBar: !settings.showStatusBar }) },
          ],
        },
        {
          label: 'Freeze',
          disabled: !canEdit,
          children: [
            { label: 'No rows', checked: activeSheet.frozenRows === 0, onClick: () => ctx.onUpdateSheetMeta(activeSheet.id, { frozenRows: 0 }) },
            { label: '1 row', checked: activeSheet.frozenRows === 1, onClick: () => ctx.onUpdateSheetMeta(activeSheet.id, { frozenRows: 1 }) },
            { label: '2 rows', checked: activeSheet.frozenRows === 2, onClick: () => ctx.onUpdateSheetMeta(activeSheet.id, { frozenRows: 2 }) },
            { label: `Up to row ${selectedRow + 1}`, checked: activeSheet.frozenRows === selectedRow + 1 && selectedRow > 1, onClick: () => ctx.onUpdateSheetMeta(activeSheet.id, { frozenRows: selectedRow + 1 }) },
            { label: 'No columns', dividerBefore: true, checked: activeSheet.frozenCols === 0, onClick: () => ctx.onUpdateSheetMeta(activeSheet.id, { frozenCols: 0 }) },
            { label: '1 column', checked: activeSheet.frozenCols === 1, onClick: () => ctx.onUpdateSheetMeta(activeSheet.id, { frozenCols: 1 }) },
            { label: '2 columns', checked: activeSheet.frozenCols === 2, onClick: () => ctx.onUpdateSheetMeta(activeSheet.id, { frozenCols: 2 }) },
          ],
        },
        { label: 'Comments', dividerBefore: true, onClick: ctx.onOpenComments },
        { label: t('sheetsCharts'), onClick: ctx.onOpenCharts },
        {
          label: 'Zoom',
          dividerBefore: true,
          children: [50, 75, 90, 100, 125, 150, 200].map((pct) => ({
            label: `${pct}%`,
            checked: settings.zoom === pct,
            onClick: () => ctx.onUpdateSettings({ zoom: pct }),
          })),
        },
        { label: 'Full screen', onClick: ctx.onToggleFullscreen },
      ],
    },

    // 4. INSERT
    {
      label: t('menuInsert'),
      items: [
        {
          label: 'Rows',
          disabled: !canEdit,
          children: [
            { label: 'Insert 1 row above', onClick: ctx.onInsertRowAbove },
            { label: 'Insert 1 row below', onClick: ctx.onInsertRowBelow },
          ],
        },
        {
          label: 'Columns',
          disabled: !canEdit,
          children: [
            { label: 'Insert 1 column left', onClick: ctx.onInsertColLeft },
            { label: 'Insert 1 column right', onClick: ctx.onInsertColRight },
          ],
        },
        { label: 'Sheet', shortcut: 'Shift+F11', disabled: !canEdit, onClick: ctx.onAddSheetTab },
        {
          label: 'Prebuilt tables',
          dividerBefore: true,
          disabled: !canEdit,
          children: [
            { label: 'Project tracker', onClick: () => ctx.onInsertPrebuiltTable('tracker') },
            { label: 'Budget planner', onClick: () => ctx.onInsertPrebuiltTable('budget') },
            { label: 'Team roster', onClick: () => ctx.onInsertPrebuiltTable('roster') },
          ],
        },
        { label: 'Chart', disabled: !canEdit, onClick: ctx.onOpenChartModal },
        {
          label: 'Function',
          dividerBefore: true,
          disabled: !canEdit,
          children: QUICK_FUNCTIONS.map((fn) => ({
            label: fn,
            onClick: () => ctx.onInsertFormula(fn),
          })),
        },
        { label: 'Checkbox', disabled: !canEdit, onClick: ctx.onInsertCheckbox },
        { label: 'Dropdown', disabled: !canEdit, onClick: () => ctx.onOpenDialog('validation') },
        {
          label: 'Smart chips',
          disabled: !canEdit,
          children: [
            { label: 'Today’s date', onClick: () => ctx.onInsertSmartChip(new Date().toLocaleDateString()) },
            { label: `Person: @${ctx.userName}`, onClick: () => ctx.onInsertSmartChip(`@${ctx.userName}`) },
          ],
        },
        { label: t('addComment'), shortcut: 'Ctrl+Alt+M', dividerBefore: true, onClick: ctx.onOpenComments },
      ],
    },

    // 5. FORMAT
    {
      label: t('menuFormat'),
      items: [
        {
          label: 'Number',
          disabled: !canEdit,
          children: (
            [
              ['general', 'Automatic'],
              ['number', 'Number (1,000.12)'],
              ['percent', 'Percent (10.12%)'],
              ['currency', 'Currency ($1,000.12)'],
              ['integer', 'Integer (1,000)'],
              ['date', 'Date'],
            ] as [NumberFormatKind, string][]
          ).map(([fmt, label]) => ({
            label,
            onClick: () => ctx.onApplyStyle({ format: fmt }),
          })),
        },
        {
          label: 'Text',
          disabled: !canEdit,
          children: [
            { label: 'Bold', shortcut: 'Ctrl+B', onClick: () => ctx.onApplyStyle({ bold: true }) },
            { label: 'Italic', shortcut: 'Ctrl+I', onClick: () => ctx.onApplyStyle({ italic: true }) },
            { label: 'Underline', shortcut: 'Ctrl+U', onClick: () => ctx.onApplyStyle({ underline: true }) },
            { label: 'Strikethrough', onClick: () => ctx.onApplyStyle({ strike: true }) },
          ],
        },
        {
          label: 'Alignment',
          disabled: !canEdit,
          children: (
            [
              ['left', 'Left'],
              ['center', 'Center'],
              ['right', 'Right'],
            ] as [CellAlign, string][]
          ).map(([align, label]) => ({
            label,
            onClick: () => ctx.onApplyStyle({ align }),
          })),
        },
        {
          label: 'Wrapping',
          disabled: !canEdit,
          children: [
            { label: 'Wrap text', onClick: () => ctx.onApplyStyle({ wrap: true }) },
            { label: 'Overflow / Clip', onClick: () => ctx.onApplyStyle({ wrap: false }) },
          ],
        },
        {
          label: 'Font size',
          disabled: !canEdit,
          children: [10, 12, 13, 14, 16, 18, 22].map((sz) => ({
            label: `${sz} px`,
            onClick: () => ctx.onApplyStyle({ fontSize: sz }),
          })),
        },
        { label: 'Conditional formatting', dividerBefore: true, onClick: () => ctx.onOpenDialog('conditional') },
        { label: 'Alternating colors', disabled: !canEdit, onClick: ctx.onToggleAlternatingColors },
        { label: 'Clear formatting', shortcut: 'Ctrl+\\', dividerBefore: true, disabled: !canEdit, onClick: ctx.onClearFormatting },
      ],
    },

    // 6. DATA
    {
      label: t('menuData'),
      items: [
        {
          label: 'Sort sheet',
          disabled: !canEdit,
          children: [
            { label: `Sort A → Z by column ${String.fromCharCode(65 + (selectedCol % 26))}`, onClick: () => ctx.onSortColumn(true) },
            { label: `Sort Z → A by column ${String.fromCharCode(65 + (selectedCol % 26))}`, onClick: () => ctx.onSortColumn(false) },
          ],
        },
        {
          label: activeSheet.filterEnabled ? 'Remove filter' : 'Create a filter',
          checked: Boolean(activeSheet.filterEnabled),
          disabled: !canEdit,
          onClick: () => ctx.onUpdateSheetMeta(activeSheet.id, { filterEnabled: !activeSheet.filterEnabled }),
        },
        { label: 'Named ranges', dividerBefore: true, onClick: () => ctx.onOpenDialog('namedRanges') },
        { label: 'Data validation', onClick: () => ctx.onOpenDialog('validation') },
        {
          label: 'Data cleanup',
          dividerBefore: true,
          disabled: !canEdit,
          children: [
            { label: 'Remove duplicates', onClick: ctx.onRemoveDuplicates },
            { label: 'Trim whitespace', onClick: ctx.onTrimWhitespace },
          ],
        },
        { label: 'Split text to columns', disabled: !canEdit, onClick: () => ctx.onOpenDialog('splitText') },
      ],
    },

    // 7. TOOLS
    {
      label: t('menuTools'),
      items: [
        { label: 'Spelling check…', onClick: () => ctx.onOpenDialog('spellcheck') },
        {
          label: 'Suggestion controls',
          children: [
            {
              label: 'Enable formula autocomplete',
              checked: settings.formulaAutocomplete,
              onClick: () => ctx.onUpdateSettings({ formulaAutocomplete: !settings.formulaAutocomplete }),
            },
          ],
        },
        {
          label: 'Accessibility',
          dividerBefore: true,
          children: [
            { label: 'Show status bar summary', checked: settings.showStatusBar, onClick: () => ctx.onUpdateSettings({ showStatusBar: !settings.showStatusBar }) },
            { label: 'Show gridlines', checked: settings.showGridlines, onClick: () => ctx.onUpdateSettings({ showGridlines: !settings.showGridlines }) },
          ],
        },
      ],
    },

    // 8. EXTENSIONS
    {
      label: t('menuExtensions'),
      items: [
        { label: 'Add-ons', onClick: () => ctx.onOpenDialog('addons') },
        {
          label: 'Macros',
          disabled: !canEdit,
          children: [
            { label: 'Format header row', onClick: () => ctx.onRunMacro('header') },
            { label: 'Fill sample sales data', onClick: () => ctx.onRunMacro('sample') },
            { label: 'Trim & normalize sheet', onClick: () => ctx.onRunMacro('cleanup') },
          ],
        },
      ],
    },

    // 9. HELP
    {
      label: t('menuHelp'),
      items: [
        { label: 'Search the menus', shortcut: 'Alt+/', onClick: () => ctx.onOpenDialog('menuSearch') },
        { label: 'Sheets Help & formulas', dividerBefore: true, onClick: () => ctx.onOpenDialog('help') },
        { label: 'Keyboard shortcuts', shortcut: 'Ctrl+/', onClick: () => ctx.onOpenDialog('shortcuts') },
      ],
    },
  ];
}
