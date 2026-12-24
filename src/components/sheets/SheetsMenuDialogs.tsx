import { useEffect, useState } from 'react';
import {
  Check,
  Filter,
  FunctionSquare,
  Hash,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { ConditionalRule, FilterView, NamedFunction } from '../../lib/types';
import { getLocaleConfig } from '../../lib/sheets/numberFormat';
import { colToLetter } from '../../lib/sheets/formulaEngine';
import { ModalFrame } from '../shared/ModalFrame';

export type SheetsDialogKind =
  | null
  | 'settings'
  | 'conditional'
  | 'validation'
  | 'namedRanges'
  | 'numberFormat'
  | 'filterViews'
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
  maxIterations: number;
  convergenceThreshold: number;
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
  namedFunctions: NamedFunction[];
  onAddNamedFunction: (fn: Omit<NamedFunction, 'id'>) => void;
  onDeleteNamedFunction: (id: string) => void;
  filterViews: FilterView[];
  activeFilterViewId: string | null;
  columnHeaders: string[];
  onCreateFilterView: (name: string, col: number, operator: FilterView['criteria'][number]['operator'], value: string) => void;
  onActivateFilterView: (id: string | null) => void;
  onDeleteFilterView: (id: string) => void;
  onApplyNumberFormatPattern: (pattern: string) => void;
  onJumpToRange: (range: string) => void;
  onSplitText: (delimiter: string) => void;
  onFindReplace: (find: string, replace: string, replaceAll: boolean) => number;
  canEdit: boolean;
  spellIssues: { addr: string; word: string; suggestion: string }[];
  onApplySpellFix: (addr: string, fromWord: string, toWord: string) => void;
}

const SHEET_LOCALES = [
  'United States (en-US)',
  'Germany (de-DE)',
  'France (fr-FR)',
  'Spain (es-ES)',
  'United Kingdom (en-GB)',
];
const SHEET_TIMEZONES = ['UTC', 'Europe/Berlin', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Asia/Tokyo'];
const CF_SWATCHES = [
  { label: 'Mint', bg: '#DCFCE7', color: '#14532D' },
  { label: 'Amber', bg: '#FEF3C7', color: '#92400E' },
  { label: 'Rose', bg: '#FEE2E2', color: '#991B1B' },
  { label: 'Sky', bg: '#E0F2FE', color: '#075985' },
  { label: 'Lavender', bg: '#EDE9FE', color: '#5B21B6' },
];
const COLOR_SCALE_PRESETS = [
  { label: 'Red → White → Green', minColor: '#F87171', midColor: '#FFFFFF', maxColor: '#4ADE80' },
  { label: 'Red → Yellow → Green', minColor: '#FCA5A5', midColor: '#FEF08A', maxColor: '#86EFAC' },
  { label: 'White → Emerald', minColor: '#FFFFFF', midColor: undefined, maxColor: '#137333' },
  { label: 'White → Blue', minColor: '#FFFFFF', midColor: undefined, maxColor: '#1967D2' },
];
const NUMBER_PATTERN_PRESETS = [
  { label: 'Euro with red negatives', pattern: '#,##0.00 €;[Red]-#,##0.00 €' },
  { label: 'USD with red negatives', pattern: '$#,##0.00;[Red]-$#,##0.00' },
  { label: 'Accounting integer', pattern: '#,##0;(#,##0);"-"' },
  { label: 'Percent (2 decimals)', pattern: '0.00%' },
  { label: 'German date', pattern: 'dd.mm.yyyy' },
  { label: 'ISO date', pattern: 'yyyy-mm-dd' },
];

export function SheetsMenuDialogs(props: SheetsMenuDialogsProps) {
  const { active, onClose, onRestoreFocus, settings, onUpdateSettings, canEdit } = props;
  const [settingsTab, setSettingsTab] = useState<'general' | 'calc'>('general');
  const [cfTab, setCfTab] = useState<'single' | 'scale'>('single');
  const [cfRange, setCfRange] = useState(props.selectionAddr);
  const [cfOp, setCfOp] = useState<ConditionalRule['operator']>('gt');
  const [cfValue, setCfValue] = useState('100');
  const [cfSwatchIdx, setCfSwatchIdx] = useState(0);
  const [scalePresetIdx, setScalePresetIdx] = useState(0);

  const [valDraft, setValDraft] = useState('Planned, In Progress, Done');

  const [namedTab, setNamedTab] = useState<'ranges' | 'functions'>('ranges');
  const [rangeName, setRangeName] = useState('');
  const [rangeRef, setRangeRef] = useState(props.selectionAddr);
  const [fnName, setFnName] = useState('');
  const [fnParams, setFnParams] = useState('x');
  const [fnBody, setFnBody] = useState('x * 2');
  const [fnDesc, setFnDesc] = useState('');

  const [fvName, setFvName] = useState('');
  const [fvCol, setFvCol] = useState(0);
  const [fvOp, setFvOp] = useState<FilterView['criteria'][number]['operator']>('contains');
  const [fvVal, setFvVal] = useState('');

  const [patternDraft, setPatternDraft] = useState('#,##0.00 €;[Red]-#,##0.00 €');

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
    const locCfg = getLocaleConfig(settings.locale);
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
                <p className="text-[11px] text-[#5F6368] mt-2">
                  Active separators: decimal <span className="font-mono font-semibold text-[#1F1F1F]">{locCfg.decimalSep}</span>, thousands <span className="font-mono font-semibold text-[#1F1F1F]">{locCfg.thousandsSep === ' ' ? 'space' : locCfg.thousandsSep}</span>, formula arguments <span className="font-mono font-semibold text-[#1F1F1F]">{locCfg.argSep}</span>, currency <span className="font-mono font-semibold text-[#1F1F1F]">{locCfg.currencySymbol}</span>.
                </p>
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
                <div className="text-xs font-medium text-[#5F6368] mb-1.5">Recalculation (volatile NOW, TODAY, RAND)</div>
                <div className="flex flex-wrap gap-1.5">
                  {([
                    ['change', 'On change'],
                    ['minute', 'Every minute'],
                    ['hour', 'Every hour'],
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
              <div className="rounded-xl border border-[#E8EAED] p-3 space-y-3">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="text-xs font-medium text-[#1F1F1F]">Iterative calculation</div>
                    <div className="text-[11px] text-[#5F6368]">Resolve circular formula references until convergence</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.iterativeCalc}
                    onChange={(e) => onUpdateSettings({ iterativeCalc: e.target.checked })}
                    className="accent-[#137333] w-4 h-4"
                  />
                </label>
                {settings.iterativeCalc && (
                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#F1F3F4]">
                    <div>
                      <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Max iterations</label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={settings.maxIterations ?? 50}
                        onChange={(e) => onUpdateSettings({ maxIterations: Math.max(1, Math.min(500, Number(e.target.value) || 50)) })}
                        className="w-full px-3 py-1.5 text-xs border border-[#DADCE0] rounded-lg outline-none focus:border-[#137333]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Convergence threshold</label>
                      <input
                        type="number"
                        step="0.0001"
                        min={0.0000001}
                        value={settings.convergenceThreshold ?? 0.001}
                        onChange={(e) => onUpdateSettings({ convergenceThreshold: Math.max(1e-9, Number(e.target.value) || 0.001) })}
                        className="w-full px-3 py-1.5 text-xs border border-[#DADCE0] rounded-lg outline-none focus:border-[#137333]"
                      />
                    </div>
                  </div>
                )}
              </div>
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
    const preset = COLOR_SCALE_PRESETS[scalePresetIdx] ?? COLOR_SCALE_PRESETS[0];
    return (
      <ModalFrame
        title="Conditional formatting"
        icon={<Sparkles className="w-4 h-4 text-[#137333]" />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div className="flex gap-1.5 border-b border-[#E8EAED] pb-2">
            <button
              type="button"
              onClick={() => setCfTab('single')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-full cursor-pointer ${
                cfTab === 'single' ? 'bg-[#E6F4EA] text-[#137333]' : 'text-[#5F6368] hover:bg-[#F1F3F4]'
              }`}
            >
              Single color
            </button>
            <button
              type="button"
              onClick={() => setCfTab('scale')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-full cursor-pointer ${
                cfTab === 'scale' ? 'bg-[#E6F4EA] text-[#137333]' : 'text-[#5F6368] hover:bg-[#F1F3F4]'
              }`}
            >
              Color scale
            </button>
          </div>

          <div className="space-y-2.5 p-3 rounded-xl bg-[#F8FAFD] border border-[#E8EAED]">
            <div>
              <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Apply to range</label>
              <input
                value={cfRange}
                onChange={(e) => setCfRange(e.target.value)}
                placeholder="B2:B20"
                className="w-full px-3 py-1.5 text-xs border border-[#DADCE0] rounded-lg bg-white font-mono outline-none focus:border-[#137333]"
              />
            </div>

            {cfTab === 'single' ? (
              <>
                <div>
                  <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Condition &amp; value</label>
                  <div className="flex gap-2 mb-2">
                    <input
                      value={cfValue}
                      onChange={(e) => setCfValue(e.target.value)}
                      placeholder="100"
                      className="flex-1 px-3 py-1.5 text-xs border border-[#DADCE0] rounded-lg bg-white outline-none focus:border-[#137333]"
                    />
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
                        type: 'single',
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
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-[#5F6368]">Gradient scale</div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {COLOR_SCALE_PRESETS.map((p, idx) => {
                      const grad = p.midColor
                        ? `linear-gradient(90deg, ${p.minColor}, ${p.midColor}, ${p.maxColor})`
                        : `linear-gradient(90deg, ${p.minColor}, ${p.maxColor})`;
                      return (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => setScalePresetIdx(idx)}
                          className={`flex items-center justify-between gap-3 px-3 py-2 rounded-lg border text-left cursor-pointer ${
                            scalePresetIdx === idx ? 'border-[#137333] bg-[#E6F4EA]/60' : 'border-[#DADCE0] bg-white'
                          }`}
                        >
                          <span className="text-xs font-medium text-[#1F1F1F]">{p.label}</span>
                          <span className="w-28 h-3 rounded-full border border-black/10" style={{ background: grad }} />
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    disabled={!canEdit || !cfRange.trim()}
                    onClick={() => {
                      props.onAddConditionalRule({
                        range: cfRange.trim().toUpperCase(),
                        type: 'colorScale',
                        operator: 'gt',
                        value: '',
                        bg: preset.maxColor,
                        color: '#1F1F1F',
                        minColor: preset.minColor,
                        midColor: preset.midColor,
                        maxColor: preset.maxColor,
                      });
                    }}
                    className="px-3.5 py-1.5 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0D5524] disabled:opacity-40 cursor-pointer"
                  >
                    Add color scale
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#5F6368]">Active rules ({props.conditionalRules.length})</div>
            {props.conditionalRules.length === 0 ? (
              <p className="text-xs text-[#5F6368] py-2">No conditional formatting rules on this sheet yet.</p>
            ) : (
              props.conditionalRules.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#E8EAED]">
                  <div className="flex items-center gap-2 min-w-0">
                    {r.type === 'colorScale' ? (
                      <span
                        className="w-12 h-4 rounded border border-black/10 shrink-0"
                        style={{
                          background: r.midColor
                            ? `linear-gradient(90deg, ${r.minColor}, ${r.midColor}, ${r.maxColor})`
                            : `linear-gradient(90deg, ${r.minColor}, ${r.maxColor})`,
                        }}
                      />
                    ) : (
                      <span style={{ backgroundColor: r.bg, color: r.color }} className="px-2 py-0.5 rounded text-[11px] font-mono shrink-0">
                        {r.range}
                      </span>
                    )}
                    <span className="text-xs text-[#444746] truncate">
                      {r.type === 'colorScale' ? `${r.range} · Color scale` : `${r.operator} ${r.value}`}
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

  if (active === 'numberFormat') {
    return (
      <ModalFrame
        title="Custom number format"
        icon={<Hash className="w-4 h-4 text-[#137333]" />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          <p className="text-xs text-[#5F6368]">
            Apply an Excel-style format pattern to <span className="font-mono font-semibold text-[#1F1F1F]">{props.selectionAddr}</span>. Use sections <span className="font-mono">pos;neg;zero;text</span> and color tokens like <span className="font-mono">[Red]</span>.
          </p>
          <input
            value={patternDraft}
            onChange={(e) => setPatternDraft(e.target.value)}
            placeholder="#,##0.00 €;[Red]-#,##0.00 €"
            className="w-full px-3 py-2 text-xs font-mono border border-[#DADCE0] rounded-xl outline-none focus:border-[#137333]"
          />
          <div className="space-y-1">
            {NUMBER_PATTERN_PRESETS.map((p) => (
              <button
                key={p.pattern}
                type="button"
                onClick={() => setPatternDraft(p.pattern)}
                className="w-full flex items-center justify-between px-3 py-1.5 rounded-lg hover:bg-[#F8FAFD] border border-transparent hover:border-[#E8EAED] text-left cursor-pointer"
              >
                <span className="text-xs text-[#1F1F1F]">{p.label}</span>
                <span className="text-[11px] font-mono text-[#137333]">{p.pattern}</span>
              </button>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                props.onApplyNumberFormatPattern('');
                onClose();
              }}
              className="px-4 py-1.5 text-xs text-[#5F6368] hover:bg-[#F1F3F4] rounded-full cursor-pointer"
            >
              Reset
            </button>
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => {
                props.onApplyNumberFormatPattern(patternDraft.trim());
                onClose();
              }}
              className="px-4 py-1.5 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0D5524] disabled:opacity-40 cursor-pointer"
            >
              Apply format
            </button>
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
        title="Named ranges & functions"
        icon={<FunctionSquare className="w-4 h-4 text-[#137333]" />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div className="flex gap-1.5 border-b border-[#E8EAED] pb-2">
            <button
              type="button"
              onClick={() => setNamedTab('ranges')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-full cursor-pointer ${
                namedTab === 'ranges' ? 'bg-[#E6F4EA] text-[#137333]' : 'text-[#5F6368] hover:bg-[#F1F3F4]'
              }`}
            >
              Named ranges ({props.namedRanges.length})
            </button>
            <button
              type="button"
              onClick={() => setNamedTab('functions')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-full cursor-pointer ${
                namedTab === 'functions' ? 'bg-[#E6F4EA] text-[#137333]' : 'text-[#5F6368] hover:bg-[#F1F3F4]'
              }`}
            >
              Named functions ({props.namedFunctions.length})
            </button>
          </div>

          {namedTab === 'ranges' ? (
            <>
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
                  <p className="text-xs text-[#5F6368]">No named ranges defined yet. Use them in formulas like =SUM(Revenue_Q1).</p>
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
            </>
          ) : (
            <>
              <div className="space-y-2 p-3 rounded-xl bg-[#F8FAFD] border border-[#E8EAED]">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Function name</label>
                    <input
                      value={fnName}
                      onChange={(e) => setFnName(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''))}
                      placeholder="TAX_RATE"
                      className="w-full px-3 py-1.5 text-xs font-mono border border-[#DADCE0] rounded-lg bg-white outline-none focus:border-[#137333]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Parameters (comma-sep)</label>
                    <input
                      value={fnParams}
                      onChange={(e) => setFnParams(e.target.value)}
                      placeholder="amount, rate"
                      className="w-full px-3 py-1.5 text-xs font-mono border border-[#DADCE0] rounded-lg bg-white outline-none focus:border-[#137333]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Formula definition</label>
                  <input
                    value={fnBody}
                    onChange={(e) => setFnBody(e.target.value)}
                    placeholder="amount * (1 + rate)"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-[#DADCE0] rounded-lg bg-white outline-none focus:border-[#137333]"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <input
                    value={fnDesc}
                    onChange={(e) => setFnDesc(e.target.value)}
                    placeholder="Optional description"
                    className="flex-1 px-3 py-1.5 text-xs border border-[#DADCE0] rounded-lg bg-white outline-none focus:border-[#137333]"
                  />
                  <button
                    type="button"
                    disabled={!canEdit || !fnName.trim() || !fnBody.trim()}
                    onClick={() => {
                      props.onAddNamedFunction({
                        name: fnName.trim(),
                        params: fnParams.split(',').map((p) => p.trim()).filter(Boolean),
                        body: fnBody.trim(),
                        description: fnDesc.trim() || undefined,
                      });
                      setFnName('');
                      setFnDesc('');
                    }}
                    className="px-3.5 py-1.5 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0D5524] disabled:opacity-40 cursor-pointer"
                  >
                    Create
                  </button>
                </div>
              </div>
              <div className="space-y-1.5">
                {props.namedFunctions.length === 0 ? (
                  <p className="text-xs text-[#5F6368]">Create reusable custom formulas like DOUBLE(x) = x*2.</p>
                ) : (
                  props.namedFunctions.map((nf) => (
                    <div key={nf.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#E8EAED]">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold font-mono text-[#1F1F1F]">{nf.name}({nf.params.join(', ')})</div>
                        <div className="text-[11px] font-mono text-[#137333] truncate">= {nf.body}</div>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => props.onDeleteNamedFunction(nf.id)}
                          aria-label="Delete named function"
                          className="p-1 rounded-full text-[#5F6368] hover:text-[#B3261E] hover:bg-[#FCE8E6] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </ModalFrame>
    );
  }

  if (active === 'filterViews') {
    return (
      <ModalFrame
        title="Private filter views"
        icon={<Filter className="w-4 h-4 text-[#137333]" />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <p className="text-xs text-[#5F6368]">
            Filter views are private to your screen — sorting or filtering here will not change what other collaborators see.
          </p>
          <div className="space-y-2 p-3 rounded-xl bg-[#F8FAFD] border border-[#E8EAED]">
            <input
              value={fvName}
              onChange={(e) => setFvName(e.target.value)}
              placeholder="View name (e.g. Over Budget Only)"
              className="w-full px-3 py-1.5 text-xs border border-[#DADCE0] rounded-lg bg-white outline-none focus:border-[#137333]"
            />
            <div className="grid grid-cols-[1fr_110px_1fr] gap-2">
              <select
                value={fvCol}
                onChange={(e) => setFvCol(Number(e.target.value))}
                className="px-2.5 py-1.5 text-xs border border-[#DADCE0] rounded-lg bg-white outline-none focus:border-[#137333]"
              >
                {props.columnHeaders.map((h, i) => (
                  <option key={i} value={i}>{colToLetter(i)}: {h || `Column ${i + 1}`}</option>
                ))}
              </select>
              <select
                value={fvOp}
                onChange={(e) => setFvOp(e.target.value as FilterView['criteria'][number]['operator'])}
                className="px-2.5 py-1.5 text-xs border border-[#DADCE0] rounded-lg bg-white outline-none focus:border-[#137333]"
              >
                <option value="contains">Contains</option>
                <option value="eq">Equals</option>
                <option value="gt">&gt; Greater</option>
                <option value="lt">&lt; Less</option>
                <option value="nonEmpty">Not empty</option>
              </select>
              <input
                value={fvVal}
                disabled={fvOp === 'nonEmpty'}
                onChange={(e) => setFvVal(e.target.value)}
                placeholder="Value…"
                className="px-3 py-1.5 text-xs border border-[#DADCE0] rounded-lg bg-white outline-none focus:border-[#137333] disabled:opacity-40"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={!fvName.trim()}
                onClick={() => {
                  props.onCreateFilterView(fvName.trim(), fvCol, fvOp, fvVal);
                  setFvName('');
                  setFvVal('');
                }}
                className="px-3.5 py-1.5 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0D5524] disabled:opacity-40 cursor-pointer flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Save &amp; activate
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            {props.activeFilterViewId && (
              <button
                type="button"
                onClick={() => props.onActivateFilterView(null)}
                className="w-full px-3 py-2 text-xs font-medium text-[#5F6368] border border-dashed border-[#DADCE0] rounded-xl hover:bg-[#F8FAFD] cursor-pointer"
              >
                Exit active filter view (show all rows)
              </button>
            )}
            {props.filterViews.length === 0 ? (
              <p className="text-xs text-[#5F6368] py-1">No private filter views saved yet.</p>
            ) : (
              props.filterViews.map((fv) => {
                const isAct = fv.id === props.activeFilterViewId;
                return (
                  <div
                    key={fv.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border ${
                      isAct ? 'border-[#137333] bg-[#E6F4EA]/60' : 'border-[#E8EAED]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => props.onActivateFilterView(isAct ? null : fv.id)}
                      className="text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-[#1F1F1F] truncate">{fv.name}</div>
                      <div className="text-[11px] text-[#5F6368] truncate">
                        {fv.criteria.map((c) => `${colToLetter(c.col)} ${c.operator} ${c.value}`).join(', ')}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => props.onDeleteFilterView(fv.id)}
                      aria-label="Delete filter view"
                      className="p-1 rounded-full text-[#5F6368] hover:text-[#B3261E] hover:bg-[#FCE8E6] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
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
