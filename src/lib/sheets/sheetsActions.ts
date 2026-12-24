import type { ActionDefinition } from '../actions/actionRegistry';
import { getEditDisabledReason, getExportDisabledReason } from '../actions/actionRegistry';
import type { CellAlign, CellStyle, DocMeta, NumberFormatKind, SheetMeta } from '../types';
import type { TranslationKey } from '../i18n';
import { exportSheetCsv, exportSheetHtml, exportSheetTsv, exportSheetXlsx } from '../export/exporters';
import { requestServerExport } from '../export/serverExport';
import type { SheetsDialogKind, SheetsViewSettings } from '../../components/sheets/SheetsMenuDialogs';

export type PasteSpecialMode =
  | 'values'
  | 'format'
  | 'formula'
  | 'conditional'
  | 'validation'
  | 'transpose'
  | 'colWidths'
  | 'exceptBorders';

export interface BuildSheetsActionsInput {
  meta: DocMeta;
  sheets: SheetMeta[];
  activeSheet: SheetMeta;
  rawBySheetName: Record<string, Record<string, string>>;
  selectedRow: number;
  selectedCol: number;
  settings: SheetsViewSettings;
  userName: string;
  t: (key: TranslationKey) => string;
  onNavigate: (path: string) => void;
  onUpdateSettings: (patch: Partial<SheetsViewSettings>) => void;
  onUpdateSheetMeta: (sheetId: string, patch: Partial<SheetMeta>) => void;
  onOpenDialog: (dialog: SheetsDialogKind) => void;
  onOpenComments: () => void;
  onOpenNote: () => void;
  onOpenCharts: () => void;
  onOpenChartModal: () => void;
  onOpenPivot: () => void;
  onOpenColumnStats: () => void;
  onOpenSlicers: () => void;
  onPasteSpecial: (mode: PasteSpecialMode) => void;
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
  onOpenAutomation?: (tab: 'script' | 'recorder' | 'addon') => void;
}

const QUICK_FUNCTIONS = [
  'SUM',
  'AVERAGE',
  'COUNT',
  'MAX',
  'MIN',
  'IF',
  'VLOOKUP',
  'XLOOKUP',
  'SUMPRODUCT',
  'UNIQUE',
  'SORT',
  'FILTER',
  'SPARKLINE',
  'QUERY',
];

export const SHEETS_SUBMENUS: Record<string, { label: string; order: number; dividerBefore?: boolean }> = {
  'edit.pasteSpecial': { label: 'Paste special', order: 65 },
  'edit.delete': { label: 'Delete', order: 75, dividerBefore: true },
  'view.show': { label: 'Show', order: 10 },
  'view.freeze': { label: 'Freeze', order: 20 },
  'view.zoom': { label: 'Zoom', order: 80, dividerBefore: true },
  'insert.rows': { label: 'Rows', order: 10 },
  'insert.cols': { label: 'Columns', order: 20 },
  'insert.tables': { label: 'Prebuilt tables', order: 40, dividerBefore: true },
  'insert.fn': { label: 'Function', order: 60, dividerBefore: true },
  'insert.chips': { label: 'Smart chips', order: 80 },
  'format.number': { label: 'Number', order: 10 },
  'format.text': { label: 'Text', order: 20 },
  'format.align': { label: 'Alignment', order: 30 },
  'format.wrap': { label: 'Wrapping', order: 40 },
  'format.fontSize': { label: 'Font size', order: 50 },
  'data.sort': { label: 'Sort sheet', order: 10 },
  'data.cleanup': { label: 'Data cleanup', order: 60, dividerBefore: true },
  'tools.suggestions': { label: 'Suggestion controls', order: 20 },
  'tools.accessibility': { label: 'Accessibility', order: 30, dividerBefore: true },
  'extensions.macros': { label: 'Macros', order: 20 },
};

export function buildSheetsActions(ctx: BuildSheetsActionsInput): ActionDefinition[] {
  const { meta, sheets, activeSheet, rawBySheetName, selectedRow, selectedCol, settings, t } = ctx;
  const colLetter = String.fromCharCode(65 + (selectedCol % 26));

  return [
    // File extras
    {
      id: 'sheets.file.newTemplate',
      menuPath: ['file', 'new', 'template'],
      label: 'From template gallery',
      order: 20,
      run: () => ctx.onNavigate('/sheets'),
    },
    {
      id: 'sheets.file.dl.xlsx',
      menuPath: ['file', 'download', 'xlsx'],
      label: 'Microsoft Excel (.xlsx)',
      order: 10,
      isEnabled: (c) => !c.blockExport,
      disabledReason: getExportDisabledReason,
      run: () => { void exportSheetXlsx(meta.title, sheets, rawBySheetName); },
    },
    {
      id: 'sheets.file.dl.serverPdf',
      menuPath: ['file', 'download', 'server-pdf'],
      label: 'PDF Document (.pdf — Server)',
      order: 20,
      isEnabled: (c) => !c.blockExport,
      disabledReason: getExportDisabledReason,
      run: () => { void requestServerExport(meta.id, 'pdf'); },
    },
    {
      id: 'sheets.file.dl.html',
      menuPath: ['file', 'download', 'html'],
      label: 'Web Page (.html)',
      order: 30,
      isEnabled: (c) => !c.blockExport,
      disabledReason: getExportDisabledReason,
      run: () => exportSheetHtml(meta.title, activeSheet, rawBySheetName),
    },
    {
      id: 'sheets.file.dl.csv',
      menuPath: ['file', 'download', 'csv'],
      label: 'Comma Separated Values (.csv)',
      order: 40,
      isEnabled: (c) => !c.blockExport,
      disabledReason: getExportDisabledReason,
      run: () => exportSheetCsv(meta.title, activeSheet, rawBySheetName, sheets),
    },
    {
      id: 'sheets.file.dl.tsv',
      menuPath: ['file', 'download', 'tsv'],
      label: 'Tab Separated Values (.tsv)',
      order: 50,
      isEnabled: (c) => !c.blockExport,
      disabledReason: getExportDisabledReason,
      run: () => exportSheetTsv(meta.title, activeSheet, rawBySheetName),
    },
    {
      id: 'sheets.file.settings',
      menuPath: ['file', 'settings'],
      label: 'Settings',
      order: 112,
      run: () => ctx.onOpenDialog('settings'),
    },

    // Edit — All 8 Paste Special sub-modes
    { id: 'sheets.edit.pasteValues', menuPath: ['edit', 'pasteSpecial', 'values'], label: 'Values only', shortcut: 'Mod+Shift+V', order: 10, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onPasteSpecial('values') },
    { id: 'sheets.edit.pasteFormat', menuPath: ['edit', 'pasteSpecial', 'format'], label: 'Format only', shortcut: 'Mod+Alt+V', order: 20, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onPasteSpecial('format') },
    { id: 'sheets.edit.pasteFormula', menuPath: ['edit', 'pasteSpecial', 'formula'], label: 'Formula only', order: 30, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onPasteSpecial('formula') },
    { id: 'sheets.edit.pasteCond', menuPath: ['edit', 'pasteSpecial', 'conditional'], label: 'Conditional formatting only', order: 40, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onPasteSpecial('conditional') },
    { id: 'sheets.edit.pasteVal', menuPath: ['edit', 'pasteSpecial', 'validation'], label: 'Data validation only', order: 50, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onPasteSpecial('validation') },
    { id: 'sheets.edit.pasteTranspose', menuPath: ['edit', 'pasteSpecial', 'transpose'], label: 'Transpose', order: 60, dividerBefore: true, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onPasteSpecial('transpose') },
    { id: 'sheets.edit.pasteColW', menuPath: ['edit', 'pasteSpecial', 'colWidths'], label: 'Column width only', order: 70, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onPasteSpecial('colWidths') },
    { id: 'sheets.edit.pasteNoBorder', menuPath: ['edit', 'pasteSpecial', 'exceptBorders'], label: 'All except borders', order: 80, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onPasteSpecial('exceptBorders') },

    { id: 'sheets.edit.delValues', menuPath: ['edit', 'delete', 'values'], label: 'Values', order: 10, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: ctx.onClearValues },
    { id: 'sheets.edit.delRow', menuPath: ['edit', 'delete', 'row'], label: `Row ${selectedRow + 1}`, order: 20, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onDeleteRow(selectedRow) },
    { id: 'sheets.edit.delCol', menuPath: ['edit', 'delete', 'col'], label: `Column ${colLetter}`, order: 30, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onDeleteCol(selectedCol) },

    // View extras
    { id: 'sheets.view.formulaBar', menuPath: ['view', 'show', 'formulaBar'], label: 'Formula bar', order: 10, isChecked: () => settings.showFormulaBar, run: () => ctx.onUpdateSettings({ showFormulaBar: !settings.showFormulaBar }) },
    { id: 'sheets.view.gridlines', menuPath: ['view', 'show', 'gridlines'], label: 'Gridlines', order: 20, isChecked: () => settings.showGridlines, run: () => ctx.onUpdateSettings({ showGridlines: !settings.showGridlines }) },
    { id: 'sheets.view.formulas', menuPath: ['view', 'show', 'formulas'], label: 'Formulas', order: 30, isChecked: () => settings.showFormulas, run: () => ctx.onUpdateSettings({ showFormulas: !settings.showFormulas }) },
    { id: 'sheets.view.statusBar', menuPath: ['view', 'show', 'statusBar'], label: 'Status bar', order: 40, isChecked: () => settings.showStatusBar, run: () => ctx.onUpdateSettings({ showStatusBar: !settings.showStatusBar }) },

    { id: 'sheets.view.freeze.r0', menuPath: ['view', 'freeze', 'r0'], label: 'No rows', order: 10, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, isChecked: () => activeSheet.frozenRows === 0, run: () => ctx.onUpdateSheetMeta(activeSheet.id, { frozenRows: 0 }) },
    { id: 'sheets.view.freeze.r1', menuPath: ['view', 'freeze', 'r1'], label: '1 row', order: 20, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, isChecked: () => activeSheet.frozenRows === 1, run: () => ctx.onUpdateSheetMeta(activeSheet.id, { frozenRows: 1 }) },
    { id: 'sheets.view.freeze.r2', menuPath: ['view', 'freeze', 'r2'], label: '2 rows', order: 30, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, isChecked: () => activeSheet.frozenRows === 2, run: () => ctx.onUpdateSheetMeta(activeSheet.id, { frozenRows: 2 }) },
    { id: 'sheets.view.freeze.rc', menuPath: ['view', 'freeze', 'rc'], label: `Up to row ${selectedRow + 1}`, order: 40, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, isChecked: () => activeSheet.frozenRows === selectedRow + 1 && selectedRow > 1, run: () => ctx.onUpdateSheetMeta(activeSheet.id, { frozenRows: selectedRow + 1 }) },
    { id: 'sheets.view.freeze.c0', menuPath: ['view', 'freeze', 'c0'], label: 'No columns', order: 50, dividerBefore: true, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, isChecked: () => activeSheet.frozenCols === 0, run: () => ctx.onUpdateSheetMeta(activeSheet.id, { frozenCols: 0 }) },
    { id: 'sheets.view.freeze.c1', menuPath: ['view', 'freeze', 'c1'], label: '1 column', order: 60, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, isChecked: () => activeSheet.frozenCols === 1, run: () => ctx.onUpdateSheetMeta(activeSheet.id, { frozenCols: 1 }) },
    { id: 'sheets.view.freeze.c2', menuPath: ['view', 'freeze', 'c2'], label: '2 columns', order: 70, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, isChecked: () => activeSheet.frozenCols === 2, run: () => ctx.onUpdateSheetMeta(activeSheet.id, { frozenCols: 2 }) },

    { id: 'sheets.view.charts', menuPath: ['view', 'charts'], label: t('sheetsCharts'), order: 50, run: ctx.onOpenCharts },
    ...[50, 75, 90, 100, 125, 150, 200].map((pct): ActionDefinition => ({
      id: `sheets.view.zoom.${pct}`,
      menuPath: ['view', 'zoom', String(pct)],
      label: `${pct}%`,
      order: pct,
      isChecked: () => settings.zoom === pct,
      run: () => ctx.onUpdateSettings({ zoom: pct }),
    })),

    // Insert
    { id: 'sheets.ins.rAbove', menuPath: ['insert', 'rows', 'above'], label: 'Insert 1 row above', order: 10, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: ctx.onInsertRowAbove },
    { id: 'sheets.ins.rBelow', menuPath: ['insert', 'rows', 'below'], label: 'Insert 1 row below', order: 20, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: ctx.onInsertRowBelow },
    { id: 'sheets.ins.cLeft', menuPath: ['insert', 'cols', 'left'], label: 'Insert 1 column left', order: 10, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: ctx.onInsertColLeft },
    { id: 'sheets.ins.cRight', menuPath: ['insert', 'cols', 'right'], label: 'Insert 1 column right', order: 20, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: ctx.onInsertColRight },
    { id: 'sheets.ins.sheet', menuPath: ['insert', 'sheet'], label: 'Sheet', shortcut: 'Shift+F11', order: 30, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: ctx.onAddSheetTab },
    { id: 'sheets.ins.pivot', menuPath: ['insert', 'pivot'], label: 'Pivot table', order: 35, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: ctx.onOpenPivot },
    { id: 'sheets.ins.tbl.tracker', menuPath: ['insert', 'tables', 'tracker'], label: 'Project tracker', order: 10, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onInsertPrebuiltTable('tracker') },
    { id: 'sheets.ins.tbl.budget', menuPath: ['insert', 'tables', 'budget'], label: 'Budget planner', order: 20, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onInsertPrebuiltTable('budget') },
    { id: 'sheets.ins.tbl.roster', menuPath: ['insert', 'tables', 'roster'], label: 'Team roster', order: 30, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onInsertPrebuiltTable('roster') },
    { id: 'sheets.ins.chart', menuPath: ['insert', 'chart'], label: 'Chart', order: 50, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: ctx.onOpenChartModal },
    ...QUICK_FUNCTIONS.map((fn, i): ActionDefinition => ({
      id: `sheets.ins.fn.${fn}`,
      menuPath: ['insert', 'fn', fn],
      label: fn,
      order: 10 + i,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => ctx.onInsertFormula(fn),
    })),
    { id: 'sheets.ins.checkbox', menuPath: ['insert', 'checkbox'], label: 'Checkbox', order: 70, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: ctx.onInsertCheckbox },
    { id: 'sheets.ins.dropdown', menuPath: ['insert', 'dropdown'], label: 'Dropdown', order: 72, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onOpenDialog('validation') },
    { id: 'sheets.ins.chip.date', menuPath: ['insert', 'chips', 'date'], label: 'Today’s date', order: 10, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onInsertSmartChip(new Date().toLocaleDateString()) },
    { id: 'sheets.ins.chip.person', menuPath: ['insert', 'chips', 'person'], label: `Person: @${ctx.userName}`, order: 20, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onInsertSmartChip(`@${ctx.userName}`) },
    { id: 'sheets.ins.comment', menuPath: ['insert', 'comment'], label: t('addComment'), shortcut: 'Mod+Alt+M', order: 95, dividerBefore: true, run: ctx.onOpenComments },
    { id: 'sheets.ins.note', menuPath: ['insert', 'note'], label: 'Note (cell annotation)', shortcut: 'Shift+F2', order: 96, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: ctx.onOpenNote },

    // Format
    ...(([['general', 'Automatic'], ['number', 'Number (1,000.12)'], ['percent', 'Percent (10.12%)'], ['currency', 'Currency ($1,000.12)'], ['integer', 'Integer (1,000)'], ['date', 'Date']] as [NumberFormatKind, string][]).map(([fmt, label], i): ActionDefinition => ({
      id: `sheets.fmt.num.${fmt}`,
      menuPath: ['format', 'number', fmt],
      label,
      order: 10 + i,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => ctx.onApplyStyle({ format: fmt, numberFormatPattern: undefined }),
    }))),
    { id: 'sheets.fmt.num.custom', menuPath: ['format', 'number', 'custom'], label: 'Custom number format…', order: 90, dividerBefore: true, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onOpenDialog('numberFormat') },
    { id: 'sheets.fmt.bold', menuPath: ['format', 'text', 'bold'], label: 'Bold', shortcut: 'Mod+B', order: 10, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onApplyStyle({ bold: true }) },
    { id: 'sheets.fmt.italic', menuPath: ['format', 'text', 'italic'], label: 'Italic', shortcut: 'Mod+I', order: 20, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onApplyStyle({ italic: true }) },
    { id: 'sheets.fmt.underline', menuPath: ['format', 'text', 'underline'], label: 'Underline', shortcut: 'Mod+U', order: 30, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onApplyStyle({ underline: true }) },
    { id: 'sheets.fmt.strike', menuPath: ['format', 'text', 'strike'], label: 'Strikethrough', order: 40, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onApplyStyle({ strike: true }) },
    ...(([['left', 'Left'], ['center', 'Center'], ['right', 'Right']] as [CellAlign, string][]).map(([align, label], i): ActionDefinition => ({
      id: `sheets.fmt.align.${align}`,
      menuPath: ['format', 'align', align],
      label,
      order: 10 + i,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => ctx.onApplyStyle({ align }),
    }))),
    { id: 'sheets.fmt.wrap.on', menuPath: ['format', 'wrap', 'on'], label: 'Wrap text', order: 10, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onApplyStyle({ wrap: true }) },
    { id: 'sheets.fmt.wrap.off', menuPath: ['format', 'wrap', 'off'], label: 'Overflow / Clip', order: 20, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onApplyStyle({ wrap: false }) },
    ...[10, 12, 13, 14, 16, 18, 22].map((sz): ActionDefinition => ({
      id: `sheets.fmt.sz.${sz}`,
      menuPath: ['format', 'fontSize', String(sz)],
      label: `${sz} px`,
      order: sz,
      isEnabled: (c) => c.canEdit,
      disabledReason: getEditDisabledReason,
      run: () => ctx.onApplyStyle({ fontSize: sz }),
    })),
    { id: 'sheets.fmt.cond', menuPath: ['format', 'conditional'], label: 'Conditional formatting', order: 60, dividerBefore: true, run: () => ctx.onOpenDialog('conditional') },
    { id: 'sheets.fmt.alt', menuPath: ['format', 'alternating'], label: 'Alternating colors', order: 65, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: ctx.onToggleAlternatingColors },
    { id: 'sheets.fmt.clear', menuPath: ['format', 'clear'], label: 'Clear formatting', shortcut: 'Mod+\\', order: 90, dividerBefore: true, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: ctx.onClearFormatting },

    // Data
    { id: 'sheets.data.sortAsc', menuPath: ['data', 'sort', 'asc'], label: `Sort A → Z by column ${colLetter}`, order: 10, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onSortColumn(true) },
    { id: 'sheets.data.sortDesc', menuPath: ['data', 'sort', 'desc'], label: `Sort Z → A by column ${colLetter}`, order: 20, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onSortColumn(false) },
    { id: 'sheets.data.filter', menuPath: ['data', 'filter'], label: activeSheet.filterEnabled ? 'Remove filter' : 'Create a filter', order: 20, isChecked: () => Boolean(activeSheet.filterEnabled), isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onUpdateSheetMeta(activeSheet.id, { filterEnabled: !activeSheet.filterEnabled }) },
    { id: 'sheets.data.filterViews', menuPath: ['data', 'filterViews'], label: 'Filter views (private)…', order: 22, run: () => ctx.onOpenDialog('filterViews') },
    { id: 'sheets.data.slicers', menuPath: ['data', 'slicers'], label: 'Add a slicer', order: 24, run: ctx.onOpenSlicers },
    { id: 'sheets.data.namedRanges', menuPath: ['data', 'namedRanges'], label: 'Named ranges & functions', order: 30, dividerBefore: true, run: () => ctx.onOpenDialog('namedRanges') },
    { id: 'sheets.data.validation', menuPath: ['data', 'validation'], label: 'Data validation', order: 40, run: () => ctx.onOpenDialog('validation') },
    { id: 'sheets.data.colStats', menuPath: ['data', 'colStats'], label: 'Column stats', order: 45, run: ctx.onOpenColumnStats },
    { id: 'sheets.data.dedupe', menuPath: ['data', 'cleanup', 'dedupe'], label: 'Remove duplicates', order: 10, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: ctx.onRemoveDuplicates },
    { id: 'sheets.data.trim', menuPath: ['data', 'cleanup', 'trim'], label: 'Trim whitespace', order: 20, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: ctx.onTrimWhitespace },
    { id: 'sheets.data.split', menuPath: ['data', 'split'], label: 'Split text to columns', order: 70, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onOpenDialog('splitText') },

    // Tools
    { id: 'sheets.tools.spell', menuPath: ['tools', 'spell'], label: 'Spelling check…', order: 10, run: () => ctx.onOpenDialog('spellcheck') },
    { id: 'sheets.tools.autocomplete', menuPath: ['tools', 'suggestions', 'autocomplete'], label: 'Enable formula autocomplete', order: 10, isChecked: () => settings.formulaAutocomplete, run: () => ctx.onUpdateSettings({ formulaAutocomplete: !settings.formulaAutocomplete }) },
    { id: 'sheets.tools.a11y.status', menuPath: ['tools', 'accessibility', 'status'], label: 'Show status bar summary', order: 10, isChecked: () => settings.showStatusBar, run: () => ctx.onUpdateSettings({ showStatusBar: !settings.showStatusBar }) },
    { id: 'sheets.tools.a11y.grid', menuPath: ['tools', 'accessibility', 'grid'], label: 'Show gridlines', order: 20, isChecked: () => settings.showGridlines, run: () => ctx.onUpdateSettings({ showGridlines: !settings.showGridlines }) },

    // Extensions
    { id: 'sheets.ext.addons', menuPath: ['extensions', 'addons'], label: 'Add-ons', order: 10, run: () => ctx.onOpenDialog('addons') },
    { id: 'sheets.ext.appsScript', menuPath: ['extensions', 'appsScript'], label: 'Apps Script (QuickJS Sandbox)…', order: 15, run: () => ctx.onOpenAutomation?.('script') },
    { id: 'sheets.ext.sandboxedAddon', menuPath: ['extensions', 'sandboxedAddon'], label: 'Sandboxed Add-on Panel…', order: 16, run: () => ctx.onOpenAutomation?.('addon') },
    { id: 'sheets.ext.macro.record', menuPath: ['extensions', 'macros', 'record'], label: 'Record macro…', order: 5, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onOpenAutomation?.('recorder') },
    { id: 'sheets.ext.macro.header', menuPath: ['extensions', 'macros', 'header'], label: 'Format header row', order: 10, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onRunMacro('header') },
    { id: 'sheets.ext.macro.sample', menuPath: ['extensions', 'macros', 'sample'], label: 'Fill sample sales data', order: 20, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onRunMacro('sample') },
    { id: 'sheets.ext.macro.cleanup', menuPath: ['extensions', 'macros', 'cleanup'], label: 'Trim & normalize sheet', order: 30, isEnabled: (c) => c.canEdit, disabledReason: getEditDisabledReason, run: () => ctx.onRunMacro('cleanup') },
  ];
}
