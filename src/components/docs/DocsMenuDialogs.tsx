import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  FileText,
  Link2,
  Sparkles,
} from 'lucide-react';
import type { Editor } from '@tiptap/core';
import type { DocMeta } from '../../lib/types';
import { PAGE_FORMATS, type PageSizeKey } from '../../lib/docs/pagination';
import {
  BUILDING_BLOCKS,
  MARGIN_PRESETS,
  runSpellAndGrammarScan,
  SYMBOL_CATEGORIES,
  type DocColumns,
  type DocCustomMargins,
  type DocLineSpacing,
  type DocMarginPreset,
  type DocOrientation,
  type DocPageNumberPos,
  type DocPagelessWidth,
} from '../../lib/docs/docMenuHelpers';
import type { SubstitutionPair } from '../../lib/docs/smartQuotes';
import { ModalFrame } from '../shared/ModalFrame';

export type DocsDialogKind =
  | null
  | 'pageSetup'
  | 'symbols'
  | 'tablePicker'
  | 'buildingBlocks'
  | 'spellcheck'
  | 'preferences'
  | 'addons'
  | 'linkedObjects';

export interface DocsLayoutSettings {
  pagedMode: boolean;
  pageSize: PageSizeKey;
  orientation: DocOrientation;
  marginPreset: DocMarginPreset;
  customMargins: DocCustomMargins | null;
  marginTopPx: number;
  marginBottomPx: number;
  marginLeftPx: number;
  marginRightPx: number;
  pageColor: string;
  pagelessWidth: DocPagelessWidth;
  pagelessBackground: string;
  differentFirstPage: boolean;
  differentOddEven: boolean;
  firstHeaderText: string;
  firstFooterText: string;
  evenHeaderText: string;
  evenFooterText: string;
  watermarkImageUrl: string;
  watermarkOpacity: number;
  smartQuotes: boolean;
  substitutions: SubstitutionPair[];
  translateEndpoint: string;
  pageNumberPos: DocPageNumberPos;
  headerText: string;
  footerText: string;
  watermarkText: string;
  columns: DocColumns;
  lineSpacing: DocLineSpacing;
  showNonPrinting: boolean;
  showLineNumbers: boolean;
  spellcheckEnabled: boolean;
  docLanguage: string;
  showRuler: boolean;
  showOutline: boolean;
  zenMode: boolean;
  showStatusBar: boolean;
}

interface DocsMenuDialogsProps {
  active: DocsDialogKind;
  onClose: () => void;
  onRestoreFocus?: () => void;
  editor: Editor | null;
  meta: DocMeta;
  settings: DocsLayoutSettings;
  onUpdateSettings: (patch: Partial<DocsLayoutSettings>) => void;
  onSavePageDefaults?: () => void;
  canEdit: boolean;
}

function SegButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
        active
          ? 'bg-[#D3E3FD] border-[#0B57D0]/40 text-[#0842A0]'
          : 'bg-white border-[#DADCE0] text-[#444746] hover:bg-[#F8FAFD]'
      }`}
    >
      {children}
    </button>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="w-full flex items-center justify-between gap-4 py-2.5 px-3 rounded-xl hover:bg-[#F8FAFD] transition-colors text-left cursor-pointer"
    >
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-[#1F1F1F]">{label}</div>
        {description && <div className="text-xs text-[#5F6368]">{description}</div>}
      </div>
      <span
        className={`w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
          checked ? 'bg-[#0B57D0] justify-end' : 'bg-[#DADCE0] justify-start'
        }`}
      >
        <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
      </span>
    </button>
  );
}

export function DocsMenuDialogs({
  active,
  onClose,
  onRestoreFocus,
  editor,
  settings,
  onUpdateSettings,
  onSavePageDefaults,
  canEdit,
}: DocsMenuDialogsProps) {
  const [pageSetupTab, setPageSetupTab] = useState<'pages' | 'pageless'>(settings.pagedMode ? 'pages' : 'pageless');
  useEffect(() => {
    if (active === 'pageSetup') {
      setPageSetupTab(settings.pagedMode ? 'pages' : 'pageless');
    }
  }, [active, settings.pagedMode]);
  const [symbolTab, setSymbolTab] = useState(0);
  const [tableHover, setTableHover] = useState<{ r: number; c: number }>({ r: 3, c: 3 });
  const [tableHeaderRow, setTableHeaderRow] = useState(true);
  const [ignoredWords, setIgnoredWords] = useState<Set<string>>(() => new Set());

  const spellIssues = useMemo(() => {
    if (active !== 'spellcheck' || !editor) return [];
    return runSpellAndGrammarScan(editor.getText(), ignoredWords);
  }, [active, editor, ignoredWords]);

  const linkedObjects = useMemo(() => {
    if (active !== 'linkedObjects' || !editor) {
      return { links: [] as { text: string; href: string; pos: number }[], charts: [] as { title: string; pos: number }[], tables: 0 };
    }
    const links: { text: string; href: string; pos: number }[] = [];
    const charts: { title: string; pos: number }[] = [];
    let tables = 0;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'table') tables += 1;
      if (node.type.name === 'docChart') charts.push({ title: String(node.attrs.title || 'Embedded chart'), pos });
      if (node.marks) {
        for (const mk of node.marks) {
          if (mk.type.name === 'link') {
            links.push({ text: node.textContent || String(mk.attrs.href), href: String(mk.attrs.href || ''), pos });
          }
        }
      }
    });
    return { links, charts, tables };
  }, [active, editor]);

  if (!active) return null;

  if (active === 'pageSetup') {
    const pxToCm = (px: number) => Math.round((px * 2.54) / 96 * 10) / 10;
    const cmToPx = (cm: number) => Math.round((cm * 96) / 2.54);
    const marginInput = (
      label: string,
      valuePx: number,
      apply: (px: number) => void,
    ) => (
      <label className="block">
        <span className="text-xs font-semibold text-[#444746] block mb-1.5">{label}</span>
        <input
          type="number"
          min={0}
          step={0.1}
          value={pxToCm(valuePx)}
          disabled={!canEdit}
          onChange={(e) => apply(cmToPx(Number(e.target.value) || 0))}
          className="w-full px-2.5 py-1.5 text-sm border border-[#DADCE0] rounded-lg outline-none focus:border-[#0B57D0] tabular-nums"
          aria-label={`${label} margin in cm`}
        />
      </label>
    );
    const applyCustomMargins = (patch: Partial<DocCustomMargins>) => {
      const current: DocCustomMargins = settings.customMargins ?? {
        topPx: settings.marginTopPx,
        bottomPx: settings.marginBottomPx,
        leftPx: settings.marginLeftPx,
        rightPx: settings.marginRightPx,
      };
      onUpdateSettings({ customMargins: { ...current, ...patch } });
    };
    const colorRow = (
      label: string,
      value: string,
      apply: (color: string) => void,
    ) => (
      <label className="block">
        <span className="text-xs font-semibold text-[#444746] block mb-1.5">{label}</span>
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={value}
            disabled={!canEdit}
            onChange={(e) => apply(e.target.value)}
            className="w-10 h-9 rounded-lg border border-[#DADCE0] bg-white cursor-pointer"
            aria-label={label}
          />
          <input
            type="text"
            value={value}
            disabled={!canEdit}
            onChange={(e) => apply(e.target.value)}
            className="flex-1 px-3 py-2 text-sm border border-[#DADCE0] rounded-lg outline-none focus:border-[#0B57D0] font-mono"
          />
        </div>
      </label>
    );

    return (
      <ModalFrame title="Page setup" subtitle="Configure page dimensions, orientation, margins, headers, footers & watermark" onClose={onClose} onRestoreFocus={onRestoreFocus} maxWidth="max-w-xl">
        <div className="space-y-5">
          <div className="flex gap-2 border-b border-[#E8EAED]" role="tablist" aria-label="Page setup mode">
            {([
              ['pages', 'Pages'],
              ['pageless', 'Pageless'],
            ] as const).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={pageSetupTab === tab}
                data-testid={`page-setup-tab-${tab}`}
                onClick={() => {
                  setPageSetupTab(tab);
                  onUpdateSettings({ pagedMode: tab === 'pages' });
                }}
                className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px cursor-pointer ${
                  pageSetupTab === tab
                    ? 'text-[#0B57D0] border-[#0B57D0]'
                    : 'text-[#5F6368] border-transparent hover:text-[#202124]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {pageSetupTab === 'pages' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="text-xs font-semibold text-[#444746] mb-2">Paper size</div>
                  <div className="flex flex-wrap gap-2">
                    {(Object.keys(PAGE_FORMATS) as PageSizeKey[]).map((key) => (
                      <SegButton
                        key={key}
                        active={settings.pageSize === key}
                        onClick={() => onUpdateSettings({ pagedMode: true, pageSize: key })}
                      >
                        {PAGE_FORMATS[key].label}
                      </SegButton>
                    ))}
                  </div>
                  <p className="text-[11px] text-[#80868B] mt-1.5">{PAGE_FORMATS[settings.pageSize].sublabel}</p>
                </div>
                <div>
                  <div className="text-xs font-semibold text-[#444746] mb-2">Orientation</div>
                  <div className="flex flex-wrap gap-2">
                    <SegButton active={settings.orientation === 'portrait'} onClick={() => onUpdateSettings({ pagedMode: true, orientation: 'portrait' })}>Portrait</SegButton>
                    <SegButton active={settings.orientation === 'landscape'} onClick={() => onUpdateSettings({ pagedMode: true, orientation: 'landscape' })}>Landscape</SegButton>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="text-xs font-semibold text-[#444746]">Margins</div>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(MARGIN_PRESETS) as DocMarginPreset[]).map((k) => (
                    <SegButton key={k} active={settings.marginPreset === k && !settings.customMargins} onClick={() => onUpdateSettings({ marginPreset: k, customMargins: null })}>
                      {MARGIN_PRESETS[k].label}
                    </SegButton>
                  ))}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {marginInput('Top', settings.marginTopPx, (px) => applyCustomMargins({ topPx: px }))}
                  {marginInput('Bottom', settings.marginBottomPx, (px) => applyCustomMargins({ bottomPx: px }))}
                  {marginInput('Left', settings.marginLeftPx, (px) => applyCustomMargins({ leftPx: px }))}
                  {marginInput('Right', settings.marginRightPx, (px) => applyCustomMargins({ rightPx: px }))}
                </div>
                <p className="text-[11px] text-[#80868B]">Custom values (cm) override the preset above.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {colorRow('Page color', settings.pageColor, (color) => onUpdateSettings({ pageColor: color }))}
                <div>
                  <div className="text-xs font-semibold text-[#444746] mb-2">Page numbers</div>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ['off', 'Off'],
                        ['bottom-right', 'Bottom right'],
                        ['bottom-center', 'Bottom center'],
                        ['top-right', 'Top right'],
                      ] as [DocPageNumberPos, string][]
                    ).map(([pos, label]) => (
                      <SegButton key={pos} active={settings.pageNumberPos === pos} onClick={() => onUpdateSettings({ pageNumberPos: pos })}>
                        {label}
                      </SegButton>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-[#E8EAED]">
                <label className="block">
                  <span className="text-xs font-semibold text-[#444746] block mb-1.5">Header text</span>
                  <input
                    value={settings.headerText}
                    onChange={(e) => onUpdateSettings({ headerText: e.target.value })}
                    placeholder="Optional running header..."
                    className="w-full px-3 py-2 text-sm border border-[#DADCE0] rounded-lg outline-none focus:border-[#0B57D0]"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-[#444746] block mb-1.5">Footer text</span>
                  <input
                    value={settings.footerText}
                    onChange={(e) => onUpdateSettings({ footerText: e.target.value })}
                    placeholder="Optional running footer..."
                    className="w-full px-3 py-2 text-sm border border-[#DADCE0] rounded-lg outline-none focus:border-[#0B57D0]"
                  />
                </label>
                <ToggleRow label="Different first page" description="Use separate header/footer on page 1" checked={settings.differentFirstPage} onChange={(v) => onUpdateSettings({ differentFirstPage: v })} />
                {settings.differentFirstPage && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block">
                      <span className="text-xs font-semibold text-[#444746] block mb-1.5">First page header</span>
                      <input value={settings.firstHeaderText} onChange={(e) => onUpdateSettings({ firstHeaderText: e.target.value })} placeholder="First page only…" className="w-full px-3 py-2 text-sm border border-[#DADCE0] rounded-lg outline-none focus:border-[#0B57D0]" />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-[#444746] block mb-1.5">First page footer</span>
                      <input value={settings.firstFooterText} onChange={(e) => onUpdateSettings({ firstFooterText: e.target.value })} placeholder="First page only…" className="w-full px-3 py-2 text-sm border border-[#DADCE0] rounded-lg outline-none focus:border-[#0B57D0]" />
                    </label>
                  </div>
                )}
                <ToggleRow label="Different odd & even pages" description="Use separate headers/footers on even pages" checked={settings.differentOddEven} onChange={(v) => onUpdateSettings({ differentOddEven: v })} />
                {settings.differentOddEven && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block">
                      <span className="text-xs font-semibold text-[#444746] block mb-1.5">Even page header</span>
                      <input value={settings.evenHeaderText} onChange={(e) => onUpdateSettings({ evenHeaderText: e.target.value })} placeholder="Even pages…" className="w-full px-3 py-2 text-sm border border-[#DADCE0] rounded-lg outline-none focus:border-[#0B57D0]" />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-[#444746] block mb-1.5">Even page footer</span>
                      <input value={settings.evenFooterText} onChange={(e) => onUpdateSettings({ evenFooterText: e.target.value })} placeholder="Even pages…" className="w-full px-3 py-2 text-sm border border-[#DADCE0] rounded-lg outline-none focus:border-[#0B57D0]" />
                    </label>
                  </div>
                )}
              </div>

              {onSavePageDefaults && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <p className="text-[11.5px] text-[#80868B]">New documents will open with this size, orientation, margins and page color.</p>
                  <button
                    type="button"
                    onClick={onSavePageDefaults}
                    data-testid="page-setup-set-default"
                    className="px-3.5 py-1.5 rounded-full border border-[#DADCE0] text-[#0B57D0] text-xs font-medium hover:bg-[#F0F4F9] cursor-pointer shrink-0"
                  >
                    Set as default
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div>
                <div className="text-xs font-semibold text-[#444746] mb-2">Text width</div>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ['narrow', 'Narrow'],
                      ['medium', 'Medium'],
                      ['wide', 'Wide'],
                    ] as [DocPagelessWidth, string][]
                  ).map(([width, label]) => (
                    <SegButton key={width} active={settings.pagelessWidth === width} onClick={() => onUpdateSettings({ pagedMode: false, pagelessWidth: width })}>
                      {label}
                    </SegButton>
                  ))}
                </div>
              </div>
              {colorRow('Background color', settings.pagelessBackground, (color) => onUpdateSettings({ pagelessBackground: color }))}
              <p className="text-[11.5px] text-[#80868B]">
                Pageless shows one continuous flow. Wide tables scroll horizontally instead of squeezing the text column.
              </p>
              {onSavePageDefaults && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <p className="text-[11.5px] text-[#80868B]">Save this pageless width and background as your default.</p>
                  <button
                    type="button"
                    onClick={onSavePageDefaults}
                    data-testid="page-setup-set-default-pageless"
                    className="px-3.5 py-1.5 rounded-full border border-[#DADCE0] text-[#0B57D0] text-xs font-medium hover:bg-[#F0F4F9] cursor-pointer shrink-0"
                  >
                    Set as default
                  </button>
                </div>
              )}
            </div>
          )}

          <label className="block">
            <span className="text-xs font-semibold text-[#444746] block mb-1.5">Page watermark</span>
            <div className="flex items-center gap-2">
              <input
                value={settings.watermarkText}
                onChange={(e) => onUpdateSettings({ watermarkText: e.target.value })}
                placeholder="e.g. DRAFT, CONFIDENTIAL (leave blank for none)"
                className="flex-1 px-3 py-2 text-sm border border-[#DADCE0] rounded-lg outline-none focus:border-[#0B57D0]"
              />
              {settings.watermarkText && (
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ watermarkText: '' })}
                  className="px-3 py-2 text-xs font-medium text-[#5F6368] hover:bg-[#F1F3F4] rounded-lg cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
            <label className="block">
              <span className="text-xs font-semibold text-[#444746] block mb-1.5">Watermark image URL (optional)</span>
              <input
                value={settings.watermarkImageUrl}
                onChange={(e) => onUpdateSettings({ watermarkImageUrl: e.target.value })}
                placeholder="https://…/logo.png"
                className="w-full px-3 py-2 text-sm border border-[#DADCE0] rounded-lg outline-none focus:border-[#0B57D0]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[#444746] block mb-1.5">Opacity</span>
              <input
                type="range"
                min={0.02}
                max={0.6}
                step={0.02}
                value={settings.watermarkOpacity}
                onChange={(e) => onUpdateSettings({ watermarkOpacity: Number(e.target.value) })}
                className="w-36 accent-[#0B57D0]"
                aria-label="Watermark opacity"
              />
            </label>
          </div>

          <div className="flex justify-end pt-2">
            <button type="button" onClick={onClose} className="px-5 py-2 rounded-full bg-[#0B57D0] text-white text-sm font-medium hover:bg-[#0842A0] cursor-pointer">
              Done
            </button>
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (active === 'tablePicker') {
    return (
      <ModalFrame title="Insert table" subtitle={`Select dimensions (${tableHover.r} × ${tableHover.c})`} onClose={onClose} onRestoreFocus={onRestoreFocus} maxWidth="max-w-xs">
        <div className="space-y-4">
          <div className="grid grid-cols-8 gap-1 justify-center mx-auto w-fit">
            {Array.from({ length: 8 }, (_, rIdx) =>
              Array.from({ length: 8 }, (_, cIdx) => {
                const r = rIdx + 1;
                const c = cIdx + 1;
                const highlighted = r <= tableHover.r && c <= tableHover.c;
                return (
                  <button
                    key={`${r}-${c}`}
                    type="button"
                    aria-label={`Insert ${r} by ${c} table`}
                    onMouseEnter={() => setTableHover({ r, c })}
                    onClick={() => {
                      editor?.chain().focus().insertTable({ rows: r, cols: c, withHeaderRow: tableHeaderRow }).run();
                      onClose();
                    }}
                    className={`w-6 h-6 rounded-[3px] border transition-colors cursor-pointer ${
                      highlighted ? 'bg-[#D3E3FD] border-[#0B57D0]' : 'bg-white border-[#DADCE0] hover:border-[#0B57D0]'
                    }`}
                  />
                );
              }),
            )}
          </div>
          <div className="text-center text-sm font-medium text-[#1F1F1F] tabular-nums">
            {tableHover.r} rows × {tableHover.c} columns
          </div>
          <ToggleRow label="Include header row" checked={tableHeaderRow} onChange={setTableHeaderRow} />
        </div>
      </ModalFrame>
    );
  }

  if (active === 'symbols') {
    const currentCat = SYMBOL_CATEGORIES[symbolTab] ?? SYMBOL_CATEGORIES[0];
    return (
      <ModalFrame title="Special characters & symbols" subtitle="Click any character to insert at cursor" onClose={onClose} onRestoreFocus={onRestoreFocus} maxWidth="max-w-md">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {SYMBOL_CATEGORIES.map((cat, idx) => (
              <SegButton key={cat.label} active={symbolTab === idx} onClick={() => setSymbolTab(idx)}>
                {cat.label}
              </SegButton>
            ))}
          </div>
          <div className="grid grid-cols-6 sm:grid-cols-9 gap-1.5">
            {currentCat.items.map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => {
                  editor?.chain().focus().insertContent(sym).run();
                  onClose();
                }}
                className="h-10 rounded-lg border border-[#E1E3E1] hover:border-[#0B57D0] hover:bg-[#EDF2FA] text-lg text-[#1F1F1F] flex items-center justify-center transition-colors cursor-pointer"
              >
                {sym}
              </button>
            ))}
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (active === 'buildingBlocks') {
    return (
      <ModalFrame title="Building blocks" subtitle="Insert structured templates directly into your document" onClose={onClose} onRestoreFocus={onRestoreFocus} maxWidth="max-w-lg">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {BUILDING_BLOCKS.map((block) => (
            <button
              key={block.id}
              type="button"
              onClick={() => {
                editor?.chain().focus().insertContent(block.html).run();
                onClose();
              }}
              className="text-left p-3.5 rounded-xl border border-[#E1E3E1] hover:border-[#0B57D0] hover:bg-[#F8FAFD] transition-colors space-y-1 cursor-pointer"
            >
              <div className="text-[13px] font-semibold text-[#1F1F1F] flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-[#0B57D0]" />
                {block.label}
              </div>
              <div className="text-xs text-[#5F6368]">{block.description}</div>
            </button>
          ))}
        </div>
      </ModalFrame>
    );
  }

  if (active === 'spellcheck') {
    const applyFix = (word: string, suggestion: string) => {
      if (!editor) return;
      const html = editor.getHTML();
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const next = html.replace(new RegExp(`\\b${escaped}\\b`), suggestion);
      if (next !== html) editor.commands.setContent(next);
    };

    return (
      <ModalFrame title="Spelling and grammar" subtitle="Client-side check for typos, repeated words, and spacing" onClose={onClose} onRestoreFocus={onRestoreFocus} maxWidth="max-w-lg">
        <div className="space-y-4">
          <ToggleRow
            label="Browser spellcheck underline"
            description="Show native red underlines while typing"
            checked={settings.spellcheckEnabled}
            onChange={(v) => onUpdateSettings({ spellcheckEnabled: v })}
          />
          <div className="border-t border-[#E8EAED] pt-3">
            {spellIssues.length === 0 ? (
              <div className="py-8 text-center text-sm text-[#5F6368] flex flex-col items-center gap-2">
                <Check className="w-6 h-6 text-[#137333]" />
                <span>No spelling or grammar issues found.</span>
              </div>
            ) : (
              <ul className="divide-y divide-[#F1F3F4]">
                {spellIssues.map((issue) => (
                  <li key={issue.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#1F1F1F]">{issue.message}</div>
                      <div className="text-xs text-[#5F6368] truncate mt-0.5">…{issue.context}…</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setIgnoredWords((prev) => new Set(prev).add(issue.word.toLowerCase()))}
                        className="px-2.5 py-1 text-xs font-medium text-[#5F6368] hover:bg-[#F1F3F4] rounded-md cursor-pointer"
                      >
                        Ignore
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => applyFix(issue.word, issue.suggestion)}
                          className="px-2.5 py-1 text-xs font-medium bg-[#D3E3FD] text-[#0842A0] hover:bg-[#C2D7FC] rounded-md cursor-pointer"
                        >
                          Use "{issue.suggestion}"
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (active === 'preferences') {
    return (
      <ModalFrame title="Preferences" subtitle="Workspace editor defaults and visual aids" onClose={onClose} onRestoreFocus={onRestoreFocus} maxWidth="max-w-md">
        <div className="space-y-1">
          <ToggleRow label="Show ruler" description="Display horizontal margin & indent ruler" checked={settings.showRuler} onChange={(v) => onUpdateSettings({ showRuler: v })} />
          <ToggleRow label="Show outline sidebar" description="Keep document headings visible on the left" checked={settings.showOutline} onChange={(v) => onUpdateSettings({ showOutline: v })} />
          <ToggleRow label="Show non-printing characters" description="Display paragraph marks (¶)" checked={settings.showNonPrinting} onChange={(v) => onUpdateSettings({ showNonPrinting: v })} />
          <ToggleRow label="Show line numbers" description="Display subtle left-margin line numbering" checked={settings.showLineNumbers} onChange={(v) => onUpdateSettings({ showLineNumbers: v })} />
          <ToggleRow label="Spellcheck underline" description="Use browser spelling suggestions" checked={settings.spellcheckEnabled} onChange={(v) => onUpdateSettings({ spellcheckEnabled: v })} />
          <ToggleRow label="Document status bar" description="Show page, word, and reading time bar" checked={settings.showStatusBar} onChange={(v) => onUpdateSettings({ showStatusBar: v })} />
          <ToggleRow label="Smart quotes" description="Replace straight quotes with typographic quotes while typing" checked={settings.smartQuotes} onChange={(v) => onUpdateSettings({ smartQuotes: v })} />
          <ToggleRow label="Text substitutions" description="Auto-replace --, ..., (c) and your pairs while typing" checked={settings.substitutions.length > 0} onChange={(v) => onUpdateSettings({ substitutions: v ? [{ from: '---', to: '\u2014' }, { from: '--', to: '\u2013' }, { from: '...', to: '\u2026' }, { from: '(c)', to: '\u00a9' }] : [] })} />
          {settings.substitutions.length > 0 && (
            <div className="px-3 pt-2 space-y-1.5">
              <div className="text-xs font-semibold text-[#444746]">Substitutions</div>
              {settings.substitutions.map((pair, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <input
                    value={pair.from}
                    onChange={(e) => onUpdateSettings({ substitutions: settings.substitutions.map((p, i) => (i === idx ? { ...p, from: e.target.value } : p)) })}
                    aria-label="Replace this"
                    className="w-24 h-8 px-2 rounded-lg border border-[#DADCE0] text-xs font-mono outline-none focus:border-[#0B57D0]"
                  />
                  <span className="text-[#80868B] text-xs">→</span>
                  <input
                    value={pair.to}
                    onChange={(e) => onUpdateSettings({ substitutions: settings.substitutions.map((p, i) => (i === idx ? { ...p, to: e.target.value } : p)) })}
                    aria-label="With this"
                    className="flex-1 h-8 px-2 rounded-lg border border-[#DADCE0] text-xs font-mono outline-none focus:border-[#0B57D0]"
                  />
                  <button
                    type="button"
                    aria-label="Remove substitution"
                    onClick={() => onUpdateSettings({ substitutions: settings.substitutions.filter((_, i) => i !== idx) })}
                    className="text-[#B3261E] text-xs font-medium hover:underline cursor-pointer shrink-0"
                  >
                    Remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => onUpdateSettings({ substitutions: [...settings.substitutions, { from: '', to: '' }] })}
                className="text-xs font-medium text-[#0B57D0] hover:underline cursor-pointer"
              >
                + Add substitution
              </button>
            </div>
          )}
          <div className="px-3 pt-3">
            <label className="block">
              <span className="text-xs font-semibold text-[#444746] block mb-1.5">Translation endpoint (LibreTranslate)</span>
              <input
                value={settings.translateEndpoint}
                onChange={(e) => onUpdateSettings({ translateEndpoint: e.target.value })}
                placeholder="https://libretranslate.com/translate"
                className="w-full px-3 py-2 text-sm border border-[#DADCE0] rounded-lg outline-none focus:border-[#0B57D0] font-mono"
              />
            </label>
          </div>
          <div className="pt-3 mt-2 border-t border-[#E8EAED] px-3">
            <div className="text-xs font-semibold text-[#444746] mb-2">Text columns</div>
            <div className="flex gap-2">
              {([1, 2, 3] as DocColumns[]).map((c) => (
                <SegButton key={c} active={settings.columns === c} onClick={() => onUpdateSettings({ columns: c })}>
                  {c} {c === 1 ? 'column' : 'columns'}
                </SegButton>
              ))}
            </div>
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (active === 'addons') {
    return (
      <ModalFrame title="Extensions & add-ons" subtitle="Toggle built-in writing enhancements for this workspace" onClose={onClose} onRestoreFocus={onRestoreFocus} maxWidth="max-w-md">
        <div className="space-y-1">
          <div className="flex items-center gap-2 px-3 pb-2 text-xs text-[#5F6368]">
            <Sparkles className="w-3.5 h-3.5 text-[#0B57D0]" />
            <span>All add-ons run locally in your browser.</span>
          </div>
          <ToggleRow label="Focus Zen Mode" description="Hide outline sidebar & ruler for distraction-free writing" checked={settings.zenMode} onChange={(v) => onUpdateSettings({ zenMode: v, showOutline: !v, showRuler: !v })} />
          <ToggleRow label="Paragraph Marks (¶)" description="Visualize hidden block & paragraph boundaries" checked={settings.showNonPrinting} onChange={(v) => onUpdateSettings({ showNonPrinting: v })} />
          <ToggleRow label="Margin Line Numbers" description="Number every paragraph, heading, and list item" checked={settings.showLineNumbers} onChange={(v) => onUpdateSettings({ showLineNumbers: v })} />
          <ToggleRow label="Word & Page Status Bar" description="Live page readout, word count, and reading time" checked={settings.showStatusBar} onChange={(v) => onUpdateSettings({ showStatusBar: v })} />
          <ToggleRow label="Spellcheck Underlines" description="Enable native language-aware spelling checks" checked={settings.spellcheckEnabled} onChange={(v) => onUpdateSettings({ spellcheckEnabled: v })} />
        </div>
      </ModalFrame>
    );
  }

  // linkedObjects
  return (
    <ModalFrame title="Linked objects" subtitle={`${linkedObjects.charts.length} charts · ${linkedObjects.tables} tables · ${linkedObjects.links.length} links`} onClose={onClose} onRestoreFocus={onRestoreFocus} maxWidth="max-w-md">
      <div className="space-y-4 text-sm">
        <div>
          <div className="text-xs font-semibold text-[#444746] mb-1.5">Embedded charts ({linkedObjects.charts.length})</div>
          {linkedObjects.charts.length === 0 ? (
            <p className="text-xs text-[#5F6368]">No charts inserted yet. Use Insert › Chart.</p>
          ) : (
            <ul className="space-y-1">
              {linkedObjects.charts.map((c, idx) => (
                <li key={`${c.pos}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => {
                      editor?.chain().focus().setTextSelection(Math.min(c.pos + 1, editor.state.doc.content.size)).scrollIntoView().run();
                      onClose();
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#EDF2FA] text-xs font-medium text-[#1F1F1F] cursor-pointer"
                  >
                    {c.title}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <div className="text-xs font-semibold text-[#444746] mb-1.5">Hyperlinks ({linkedObjects.links.length})</div>
          {linkedObjects.links.length === 0 ? (
            <p className="text-xs text-[#5F6368]">No hyperlinks in this document.</p>
          ) : (
            <ul className="space-y-1">
              {linkedObjects.links.map((l, idx) => (
                <li key={`${l.pos}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg hover:bg-[#F8FAFD]">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#1F1F1F] truncate">{l.text}</div>
                    <div className="text-[11px] text-[#5F6368] truncate">{l.href}</div>
                  </div>
                  <Link2 className="w-3.5 h-3.5 text-[#0B57D0] shrink-0" />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </ModalFrame>
  );
}
