import { useEffect, useState } from 'react';
import {
  Check,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { ConditionalRule } from '../../lib/types';
import { ModalFrame } from '../shared/ModalFrame';

export type SheetsDialogKind =
  | null
  | 'settings'
  | 'conditional'
  | 'validation'
  | 'namedRanges'
  | 'splitText'
  | 'findReplace'
  | 'spellcheck'
  | 'addons';

export interface SheetsNamedRange {
  id: string;
  name: string;
  range: string;
  sheetId: string;
}

export interface SheetsViewSettings {
  showFormulaBar: boolean;
  showGridlines: boolean;
  showFormulas: boolean;
  zoom: number;
  formulaAutocomplete: boolean;
  showStatusBar: boolean;
  locale: string;
  timezone: string;
  recalcMode: 'change' | 'minute' | 'hour';
  iterativeCalc: boolean;
}

interface SheetsMenuDialogsProps {
  active: SheetsDialogKind;
  onClose: () => void;
  onRestoreFocus?: () => void;
  activeSheetName: string;
  selectionAddr: string;
  settings: SheetsViewSettings;
  onUpdateSettings: (patch: Partial<SheetsViewSettings>) => void;
  conditionalRules: ConditionalRule[];
  onAddConditionalRule: (rule: Omit<ConditionalRule, 'id'>) => void;
  onDeleteConditionalRule: (id: string) => void;
  onApplyValidation: (options: string[]) => void;
  namedRanges: SheetsNamedRange[];
  onAddNamedRange: (name: string, range: string) => void;
  onDeleteNamedRange: (id: string) => void;
  onJumpToRange: (range: string) => void;
  onSplitText: (delimiter: string) => void;
  onFindReplace: (find: string, replace: string, replaceAll: boolean) => number;
  canEdit: boolean;
  spellIssues: { addr: string; word: string; suggestion: string }[];
  onApplySpellFix: (addr: string, fromWord: string, toWord: string) => void;
}

const SHEET_LOCALES = ['United States (en-US)', 'Germany (de-DE)', 'France (fr-FR)', 'Spain (es-ES)', 'United Kingdom (en-GB)'];
const SHEET_TIMEZONES = ['UTC', 'Europe/Berlin', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Asia/Tokyo'];
const CF_SWATCHES = [
  { label: 'Mint', bg: '#DCFCE7', color: '#14532D' },
  { label: 'Amber', bg: '#FEF3C7', color: '#92400E' },
  { label: 'Rose', bg: '#FEE2E2', color: '#991B1B' },
  { label: 'Sky', bg: '#E0F2FE', color: '#075985' },
  { label: 'Lavender', bg: '#EDE9FE', color: '#5B21B6' },
];

export function SheetsMenuDialogs(props: SheetsMenuDialogsProps) {
  const { active, onClose, onRestoreFocus, settings, onUpdateSettings, canEdit } = props;
  const [settingsTab, setSettingsTab] = useState<'general' | 'calc'>('general');
  const [cfRange, setCfRange] = useState(props.selectionAddr);
  const [cfOp, setCfOp] = useState<ConditionalRule['operator']>('gt');
  const [cfValue, setCfValue] = useState('100');
  const [cfSwatchIdx, setCfSwatchIdx] = useState(0);
  const [valDraft, setValDraft] = useState('Planned, In Progress, Done');
  const [rangeName, setRangeName] = useState('');
  const [rangeRef, setRangeRef] = useState(props.selectionAddr);
  const [delimiter, setDelimiter] = useState(',');
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [findStatus, setFindStatus] = useState('');

  useEffect(() => {
    if (!active) return;
    setCfRange(props.selectionAddr);
    setRangeRef(props.selectionAddr);
    setFindStatus('');
  }, [active, props.selectionAddr]);

  if (!active) return null;

  if (active === 'settings') {
    return (
      <ModalFrame
        title="Spreadsheet settings"
        icon={<Settings className="w-4 h-4 text-[#137333]" />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div className="flex gap-1.5 border-b border-[#E8EAED] pb-2">
            {(['general', 'calc'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setSettingsTab(tab)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors cursor-pointer ${
                  settingsTab === tab ? 'bg-[#E6F4EA] text-[#137333]' : 'text-[#5F6368] hover:bg-[#F1F3F4]'
                }`}
              >
                {tab === 'general' ? 'General' : 'Calculation'}
              </button>
            ))}
          </div>

          {settingsTab === 'general' ? (
            <div className="space-y-4">
              <div>
                <div className="text-xs font-medium text-[#5F6368] mb-1.5">Locale</div>
                <div className="flex flex-wrap gap-1.5">
                  {SHEET_LOCALES.map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => onUpdateSettings({ locale: loc })}
                      className={`px-3 py-1.5 rounded-full text-xs border transition-colors cursor-pointer ${
                        settings.locale === loc
                          ? 'border-[#137333] bg-[#E6F4EA] text-[#137333] font-medium'
                          : 'border-[#DADCE0] text-[#444746] hover:bg-[#F8FAFD]'
                      }`}
                    >
                      {loc}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium text-[#5F6368] mb-1.5">Time zone</div>
                <div className="flex flex-wrap gap-1.5">
                  {SHEET_TIMEZONES.map((tz) => (
                    <button
                      key={tz}
                      type="button"
                      onClick={() => onUpdateSettings({ timezone: tz })}
                      className={`px-3 py-1.5 rounded-full text-xs border transition-colors cursor-pointer ${
                        settings.timezone === tz
                          ? 'border-[#137333] bg-[#E6F4EA] text-[#137333] font-medium'
                          : 'border-[#DADCE0] text-[#444746] hover:bg-[#F8FAFD]'
                      }`}
                    >
                      {tz}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <div className="text-xs font-medium text-[#5F6368] mb-1.5">Recalculation</div>
                <div className="flex flex-wrap gap-1.5">
                  {([
                    ['change', 'On change'],
                    ['minute', 'On change & every minute'],
                    ['hour', 'On change & every hour'],
                  ] as const).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onUpdateSettings({ recalcMode: val })}
                      className={`px-3 py-1.5 rounded-full text-xs border transition-colors cursor-pointer ${
                        settings.recalcMode === val
                          ? 'border-[#137333] bg-[#E6F4EA] text-[#137333] font-medium'
                          : 'border-[#DADCE0] text-[#444746] hover:bg-[#F8FAFD]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center justify-between gap-3 py-2 px-3 rounded-xl border border-[#E8EAED] cursor-pointer">
                <div>
                  <div className="text-xs font-medium text-[#1F1F1F]">Iterative calculation</div>
                  <div className="text-[11px] text-[#5F6368]">Resolve circular formula references iteratively</div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.iterativeCalc}
                  onChange={(e) => onUpdateSettings({ iterativeCalc: e.target.checked })}
                  className="accent-[#137333] w-4 h-4"
                />
              </label>
            </div>
          )}
          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0D5524] cursor-pointer"
            >
              Save &amp; close
            </button>
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (active === 'conditional') {
    const sw = CF_SWATCHES[cfSwatchIdx] ?? CF_SWATCHES[0];
    return (
      <ModalFrame
        title="Conditional formatting"
        icon={<Sparkles className="w-4 h-4 text-[#137333]" />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div className="space-y-2.5 p-3 rounded-xl bg-[#F8FAFD] border border-[#E8EAED]">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Range</label>
                <input
                  value={cfRange}
                  onChange={(e) => setCfRange(e.target.value)}
                  placeholder="B2:B20"
                  className="w-full px-3 py-1.5 text-xs border border-[#DADCE0] rounded-lg bg-white font-mono outline-none focus:border-[#137333]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Value</label>
                <input
                  value={cfValue}
                  onChange={(e) => setCfValue(e.target.value)}
                  placeholder="100"
                  className="w-full px-3 py-1.5 text-xs border border-[#DADCE0] rounded-lg bg-white outline-none focus:border-[#137333]"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {([
                ['gt', '> greater than'],
                ['lt', '< less than'],
                ['eq', '= equals'],
                ['contains', 'contains'],
              ] as const).map(([op, label]) => (
                <button
                  key={op}
                  type="button"
                  onClick={() => setCfOp(op)}
                  className={`px-2.5 py-1 rounded-full text-[11px] border cursor-pointer ${
                    cfOp === op ? 'border-[#137333] bg-[#E6F4EA] text-[#137333] font-medium' : 'border-[#DADCE0] bg-white text-[#444746]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5">
                {CF_SWATCHES.map((s, idx) => (
                  <button
                    key={s.label}
                    type="button"
                    title={s.label}
                    onClick={() => setCfSwatchIdx(idx)}
                    style={{ backgroundColor: s.bg, color: s.color }}
                    className={`w-6 h-6 rounded-full text-[10px] font-semibold flex items-center justify-center border cursor-pointer ${
                      cfSwatchIdx === idx ? 'border-[#1F1F1F] ring-2 ring-[#137333]/30' : 'border-[#DADCE0]'
                    }`}
                  >
                    {cfSwatchIdx === idx ? <Check className="w-3 h-3" /> : 'A'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={!canEdit || !cfRange.trim()}
                onClick={() => {
                  props.onAddConditionalRule({
                    range: cfRange.trim().toUpperCase(),
                    operator: cfOp,
                    value: cfValue,
                    bg: sw.bg,
                    color: sw.color,
                  });
                }}
                className="px-3.5 py-1.5 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0D5524] disabled:opacity-40 cursor-pointer"
              >
                Add rule
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#5F6368]">Active rules ({props.conditionalRules.length})</div>
            {props.conditionalRules.length === 0 ? (
              <p className="text-xs text-[#5F6368] py-2">No conditional formatting rules on this sheet yet.</p>
            ) : (
              props.conditionalRules.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#E8EAED]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span style={{ backgroundColor: r.bg, color: r.color }} className="px-2 py-0.5 rounded text-[11px] font-mono">
                      {r.range}
                    </span>
                    <span className="text-xs text-[#444746] truncate">
                      {r.operator} {r.value}
                    </span>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => props.onDeleteConditionalRule(r.id)}
                      aria-label="Remove rule"
                      className="p-1 rounded-full text-[#5F6368] hover:text-[#B3261E] hover:bg-[#FCE8E6] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (active === 'validation') {
    return (
      <ModalFrame
        title="Data validation"
        icon={<Check className="w-4 h-4 text-[#137333]" />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          <p className="text-xs text-[#5F6368]">
            Attach dropdown options to <span className="font-mono font-semibold text-[#1F1F1F]">{props.selectionAddr}</span> (comma-separated). Leave empty to remove validation.
          </p>
          <input
            value={valDraft}
            onChange={(e) => setValDraft(e.target.value)}
            placeholder="Yes, No, Pending"
            className="w-full px-3 py-2 text-xs border border-[#DADCE0] rounded-xl outline-none focus:border-[#137333]"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                props.onApplyValidation([]);
                onClose();
              }}
              className="px-4 py-1.5 text-xs font-medium text-[#5F6368] hover:bg-[#F1F3F4] rounded-full cursor-pointer"
            >
              Remove
            </button>
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => {
                const opts = valDraft.split(',').map((s) => s.trim()).filter(Boolean);
                props.onApplyValidation(opts);
                onClose();
              }}
              className="px-4 py-1.5 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0D5524] disabled:opacity-40 cursor-pointer"
            >
              Apply to range
            </button>
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (active === 'namedRanges') {
    return (
      <ModalFrame
        title="Named ranges"
        icon={<Plus className="w-4 h-4 text-[#137333]" />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-[1fr_110px_auto] gap-2">
            <input
              value={rangeName}
              onChange={(e) => setRangeName(e.target.value)}
              placeholder="Revenue_Q1"
              className="px-3 py-1.5 text-xs border border-[#DADCE0] rounded-lg outline-none focus:border-[#137333]"
            />
            <input
              value={rangeRef}
              onChange={(e) => setRangeRef(e.target.value)}
              placeholder="B2:B10"
              className="px-3 py-1.5 text-xs border border-[#DADCE0] rounded-lg font-mono outline-none focus:border-[#137333]"
            />
            <button
              type="button"
              disabled={!canEdit || !rangeName.trim() || !rangeRef.trim()}
              onClick={() => {
                props.onAddNamedRange(rangeName.trim(), rangeRef.trim().toUpperCase());
                setRangeName('');
              }}
              className="px-3 py-1.5 text-xs font-medium bg-[#137333] text-white rounded-lg hover:bg-[#0D5524] disabled:opacity-40 cursor-pointer"
            >
              Save
            </button>
          </div>
          <div className="space-y-1.5">
            {props.namedRanges.length === 0 ? (
              <p className="text-xs text-[#5F6368]">No named ranges defined yet.</p>
            ) : (
              props.namedRanges.map((nr) => (
                <div key={nr.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#E8EAED]">
                  <button
                    type="button"
                    onClick={() => {
                      props.onJumpToRange(nr.range);
                      onClose();
                    }}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-[#1F1F1F] truncate">{nr.name}</div>
                    <div className="text-[11px] font-mono text-[#137333]">{nr.range}</div>
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => props.onDeleteNamedRange(nr.id)}
                      aria-label="Delete named range"
                      className="p-1 rounded-full text-[#5F6368] hover:text-[#B3261E] hover:bg-[#FCE8E6] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (active === 'splitText') {
    return (
      <ModalFrame
        title="Split text to columns"
        icon={<Settings className="w-4 h-4 text-[#137333]" />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-xs text-[#5F6368]">
            Split text in the selected column (<span className="font-mono font-semibold text-[#1F1F1F]">{props.selectionAddr}</span>) across adjacent columns.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {([
              [',', 'Comma ( , )'],
              [';', 'Semicolon ( ; )'],
              [' ', 'Space'],
              ['\t', 'Tab'],
              ['|', 'Pipe ( | )'],
            ] as const).map(([val, label]) => (
              <button
                key={label}
                type="button"
                onClick={() => setDelimiter(val)}
                className={`px-3 py-1.5 rounded-full text-xs border cursor-pointer ${
                  delimiter === val ? 'border-[#137333] bg-[#E6F4EA] text-[#137333] font-medium' : 'border-[#DADCE0] text-[#444746]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-1.5 text-xs text-[#5F6368] rounded-full hover:bg-[#F1F3F4] cursor-pointer">Cancel</button>
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => {
                props.onSplitText(delimiter);
                onClose();
              }}
              className="px-4 py-1.5 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0D5524] disabled:opacity-40 cursor-pointer"
            >
              Split
            </button>
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (active === 'findReplace') {
    return (
      <ModalFrame
        title="Find and replace"
        icon={<Search className="w-4 h-4 text-[#137333]" />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          <div>
            <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Find</label>
            <input
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              placeholder="Text or value…"
              className="w-full px-3 py-2 text-xs border border-[#DADCE0] rounded-xl outline-none focus:border-[#137333]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Replace with</label>
            <input
              value={replaceQuery}
              onChange={(e) => setReplaceQuery(e.target.value)}
              placeholder="Replacement…"
              className="w-full px-3 py-2 text-xs border border-[#DADCE0] rounded-xl outline-none focus:border-[#137333]"
            />
          </div>
          {findStatus && <p className="text-xs text-[#137333] font-medium">{findStatus}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={!findQuery}
              onClick={() => {
                const count = props.onFindReplace(findQuery, replaceQuery, false);
                setFindStatus(count > 0 ? `Highlighted ${count} match(es).` : 'No matching cells found.');
              }}
              className="px-4 py-1.5 text-xs font-medium border border-[#DADCE0] rounded-full hover:bg-[#F1F3F4] disabled:opacity-40 cursor-pointer"
            >
              Find
            </button>
            <button
              type="button"
              disabled={!canEdit || !findQuery}
              onClick={() => {
                const count = props.onFindReplace(findQuery, replaceQuery, true);
                setFindStatus(count > 0 ? `Replaced ${count} cell(s).` : 'No matching cells found.');
              }}
              className="px-4 py-1.5 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0D5524] disabled:opacity-40 cursor-pointer"
            >
              Replace all
            </button>
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (active === 'spellcheck') {
    return (
      <ModalFrame
        title="Spelling check"
        icon={<Check className="w-4 h-4 text-[#137333]" />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-md"
      >
        {props.spellIssues.length === 0 ? (
          <p className="text-xs text-[#137333] py-3">No common spelling issues found on {props.activeSheetName}.</p>
        ) : (
          <div className="space-y-2">
            {props.spellIssues.map((issue, idx) => (
              <div key={`${issue.addr}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#E8EAED]">
                <div className="min-w-0">
                  <span className="text-[11px] font-mono text-[#5F6368] mr-2">{issue.addr}</span>
                  <span className="text-xs line-through text-[#B3261E] mr-1.5">{issue.word}</span>
                  <span className="text-xs font-semibold text-[#137333]">{issue.suggestion}</span>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => props.onApplySpellFix(issue.addr, issue.word, issue.suggestion)}
                    className="px-2.5 py-1 text-[11px] font-medium bg-[#E6F4EA] text-[#137333] rounded-full hover:bg-[#CEEAD6] cursor-pointer"
                  >
                    Fix
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </ModalFrame>
    );
  }

  // addons
  return (
    <ModalFrame
      title="Workspace add-ons"
      icon={<Sparkles className="w-4 h-4 text-[#137333]" />}
      onClose={onClose}
      onRestoreFocus={onRestoreFocus}
      maxWidth="max-w-md"
    >
      <div className="space-y-2.5">
        {[
          { label: 'Formula autocomplete', desc: 'Show live function hints while typing =', checked: settings.formulaAutocomplete, key: 'formulaAutocomplete' as const },
          { label: 'Show formula bar', desc: 'Display the name box and fx formula editor', checked: settings.showFormulaBar, key: 'showFormulaBar' as const },
          { label: 'Status bar summary', desc: 'Show selection SUM / AVG / COUNT footer', checked: settings.showStatusBar, key: 'showStatusBar' as const },
          { label: 'Show formulas inline', desc: 'Display raw formulas instead of evaluated results', checked: settings.showFormulas, key: 'showFormulas' as const },
        ].map((addon) => (
          <label key={addon.key} className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[#E8EAED] cursor-pointer hover:bg-[#F8FAFD]">
            <div>
              <div className="text-xs font-semibold text-[#1F1F1F]">{addon.label}</div>
              <div className="text-[11px] text-[#5F6368]">{addon.desc}</div>
            </div>
            <input
              type="checkbox"
              checked={addon.checked}
              onChange={(e) => onUpdateSettings({ [addon.key]: e.target.checked })}
              className="accent-[#137333] w-4 h-4"
            />
          </label>
        ))}
      </div>
    </ModalFrame>
  );
}
