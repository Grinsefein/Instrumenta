import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Info,
  Keyboard,
  Mail,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { MenuDefinition, MenuItem } from '../EditorShell';
import type { ConditionalRule, DocMeta, DocRole, SyncStatus } from '../../lib/types';

export type SheetsDialogKind =
  | null
  | 'settings'
  | 'details'
  | 'security'
  | 'conditional'
  | 'validation'
  | 'namedRanges'
  | 'splitText'
  | 'findReplace'
  | 'email'
  | 'spellcheck'
  | 'addons'
  | 'menuSearch'
  | 'shortcuts'
  | 'help'
  | 'confirmDelete';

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
  meta: DocMeta;
  role: DocRole;
  syncStatus: SyncStatus;
  activeSheetName: string;
  selectionAddr: string;
  sheetCount: number;
  chartCount: number;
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
  onConfirmDelete: () => Promise<void>;
  menus: MenuDefinition[];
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

const SHORTCUT_GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: 'Navigation & editing',
    items: [
      ['Enter / Tab', 'Commit edit & move down / right'],
      ['Ctrl + Z / Ctrl + Y', 'Undo / Redo'],
      ['Ctrl + C / Ctrl + X / Ctrl + V', 'Copy / Cut / Paste'],
      ['Ctrl + Shift + V', 'Paste values only'],
      ['Ctrl + H', 'Find and replace'],
    ],
  },
  {
    title: 'Formatting & structure',
    items: [
      ['Ctrl + B / Ctrl + I / Ctrl + U', 'Bold / Italic / Underline'],
      ['Ctrl + \\', 'Clear formatting'],
      ['Shift + F11', 'Insert new sheet'],
      ['Ctrl + Alt + M', 'Add comment'],
    ],
  },
  {
    title: 'Menus & help',
    items: [
      ['Alt + /', 'Search the menus'],
      ['Ctrl + /', 'Keyboard shortcuts'],
      ['Ctrl + P', 'Print / Save PDF'],
    ],
  },
];

function flattenMenuItems(menus: MenuDefinition[]): { path: string; item: MenuItem }[] {
  const out: { path: string; item: MenuItem }[] = [];
  for (const menu of menus) {
    for (const item of menu.items) {
      if (item.children && item.children.length > 0) {
        for (const sub of item.children) {
          if (sub.onClick) {
            out.push({ path: `${menu.label} › ${item.label}`, item: sub });
          }
        }
      } else if (item.onClick) {
        out.push({ path: menu.label, item });
      }
    }
  }
  return out;
}

export function SheetsMenuDialogs(props: SheetsMenuDialogsProps) {
  const { active, onClose, settings, onUpdateSettings, canEdit } = props;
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
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState(props.meta.title);
  const [emailCopied, setEmailCopied] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!active) return;
    setCfRange(props.selectionAddr);
    setRangeRef(props.selectionAddr);
    setEmailSubject(props.meta.title);
    setFindStatus('');
    setSearchQuery('');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, props.selectionAddr, props.meta.title, onClose]);

  const flatItems = useMemo(() => flattenMenuItems(props.menus), [props.menus]);
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return flatItems.slice(0, 14);
    return flatItems
      .filter(({ path, item }) => item.label.toLowerCase().includes(q) || path.toLowerCase().includes(q))
      .slice(0, 18);
  }, [flatItems, searchQuery]);

  if (!active) return null;

  const dialogCard = (title: string, icon: React.ReactNode, body: React.ReactNode, wide = false) => (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1F1F]/40 backdrop-blur-[2px] p-4 animate-m3-scrim"
      onClick={onClose}
    >
      <div
        className={`bg-white rounded-[24px] border border-[#E1E3E1] shadow-[0_12px_40px_rgba(15,23,42,0.22)] w-full ${
          wide ? 'max-w-lg' : 'max-w-md'
        } max-h-[85vh] flex flex-col overflow-hidden animate-m3-pop`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-3 border-b border-[#EDF0F4] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-[#137333] shrink-0">{icon}</span>
            <h2 className="font-display text-base font-semibold text-[#1F1F1F] truncate">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-full text-[#444746] hover:bg-[#EDF2FA]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 py-4 overflow-y-auto thin-scrollbar text-sm text-[#1F1F1F]">{body}</div>
      </div>
    </div>
  );

  if (active === 'settings') {
    return dialogCard(
      'Spreadsheet settings',
      <Settings className="w-4 h-4" />,
      <div className="space-y-4">
        <div className="flex gap-1.5 border-b border-[#E8EAED] pb-2">
          {(['general', 'calc'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setSettingsTab(tab)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors ${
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
                    className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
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
                    className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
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
                    className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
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
            className="px-5 py-2 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0D5524]"
          >
            Save &amp; close
          </button>
        </div>
      </div>,
      true
    );
  }

  if (active === 'details') {
    return dialogCard(
      'Spreadsheet details',
      <Info className="w-4 h-4" />,
      <dl className="divide-y divide-[#EDF0F4] text-sm">
        <div className="py-2 flex justify-between gap-3"><dt className="text-[#5F6368]">Title</dt><dd className="font-medium truncate">{props.meta.title}</dd></div>
        <div className="py-2 flex justify-between gap-3"><dt className="text-[#5F6368]">Owner</dt><dd>{props.meta.ownerName}</dd></div>
        <div className="py-2 flex justify-between gap-3"><dt className="text-[#5F6368]">Active sheet</dt><dd>{props.activeSheetName}</dd></div>
        <div className="py-2 flex justify-between gap-3"><dt className="text-[#5F6368]">Sheets</dt><dd className="tabular-nums">{props.sheetCount}</dd></div>
        <div className="py-2 flex justify-between gap-3"><dt className="text-[#5F6368]">Charts</dt><dd className="tabular-nums">{props.chartCount}</dd></div>
        <div className="py-2 flex justify-between gap-3"><dt className="text-[#5F6368]">Your access</dt><dd className="capitalize">{props.role}</dd></div>
        <div className="py-2 flex justify-between gap-3"><dt className="text-[#5F6368]">Sync status</dt><dd>{props.syncStatus.offlineMode ? 'Offline mode' : props.syncStatus.connected ? 'Synced' : 'Syncing'}</dd></div>
        <div className="py-2 flex justify-between gap-3"><dt className="text-[#5F6368]">Locale</dt><dd>{settings.locale}</dd></div>
      </dl>
    );
  }

  if (active === 'security') {
    return dialogCard(
      'Security limitations',
      <ShieldCheck className="w-4 h-4" />,
      <div className="space-y-3 text-xs text-[#444746] leading-relaxed">
        <p>Your effective role on this spreadsheet is <strong className="text-[#1F1F1F] capitalize">{props.role}</strong>.</p>
        <p>CSV exports automatically sanitize formula injection payloads. All collaborative edits sync through the encrypted workspace WebSocket and are stored locally for offline resilience.</p>
        <p>{canEdit ? 'You can edit cell contents, formulas, charts, and sharing permissions.' : 'This file is read-only for your current access level.'}</p>
      </div>
    );
  }

  if (active === 'conditional') {
    const sw = CF_SWATCHES[cfSwatchIdx] ?? CF_SWATCHES[0];
    return dialogCard(
      'Conditional formatting',
      <Sparkles className="w-4 h-4" />,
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
                className={`px-2.5 py-1 rounded-full text-[11px] border ${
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
                  className={`w-6 h-6 rounded-full text-[10px] font-semibold flex items-center justify-center border ${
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
              className="px-3.5 py-1.5 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0D5524] disabled:opacity-40"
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
                    className="p-1 rounded-full text-[#5F6368] hover:text-[#B3261E] hover:bg-[#FCE8E6]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>,
      true
    );
  }

  if (active === 'validation') {
    return dialogCard(
      'Data validation',
      <Check className="w-4 h-4" />,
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
            className="px-4 py-1.5 text-xs font-medium text-[#5F6368] hover:bg-[#F1F3F4] rounded-full"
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
            className="px-4 py-1.5 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0D5524] disabled:opacity-40"
          >
            Apply to range
          </button>
        </div>
      </div>
    );
  }

  if (active === 'namedRanges') {
    return dialogCard(
      'Named ranges',
      <Plus className="w-4 h-4" />,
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
            className="px-3 py-1.5 text-xs font-medium bg-[#137333] text-white rounded-lg hover:bg-[#0D5524] disabled:opacity-40"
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
                  className="text-left min-w-0 flex-1"
                >
                  <div className="text-xs font-semibold text-[#1F1F1F] truncate">{nr.name}</div>
                  <div className="text-[11px] font-mono text-[#137333]">{nr.range}</div>
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => props.onDeleteNamedRange(nr.id)}
                    aria-label="Delete named range"
                    className="p-1 rounded-full text-[#5F6368] hover:text-[#B3261E] hover:bg-[#FCE8E6]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (active === 'splitText') {
    return dialogCard(
      'Split text to columns',
      <Settings className="w-4 h-4" />,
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
              className={`px-3 py-1.5 rounded-full text-xs border ${
                delimiter === val ? 'border-[#137333] bg-[#E6F4EA] text-[#137333] font-medium' : 'border-[#DADCE0] text-[#444746]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-1.5 text-xs text-[#5F6368] rounded-full hover:bg-[#F1F3F4]">Cancel</button>
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => {
              props.onSplitText(delimiter);
              onClose();
            }}
            className="px-4 py-1.5 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0D5524] disabled:opacity-40"
          >
            Split
          </button>
        </div>
      </div>
    );
  }

  if (active === 'findReplace') {
    return dialogCard(
      'Find and replace',
      <Search className="w-4 h-4" />,
      <div className="space-y-3">
        <div>
          <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Find</label>
          <input
            autoFocus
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
            className="px-4 py-1.5 text-xs font-medium border border-[#DADCE0] rounded-full hover:bg-[#F1F3F4] disabled:opacity-40"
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
            className="px-4 py-1.5 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0D5524] disabled:opacity-40"
          >
            Replace all
          </button>
        </div>
      </div>
    );
  }

  if (active === 'email') {
    const shareUrl = `${window.location.origin}/sheets/${props.meta.id}`;
    const body = `Hi,\n\nSharing spreadsheet "${props.meta.title}":\n${shareUrl}\n`;
    return dialogCard(
      'Email this spreadsheet',
      <Mail className="w-4 h-4" />,
      <div className="space-y-3">
        <input
          value={emailTo}
          onChange={(e) => setEmailTo(e.target.value)}
          placeholder="Recipient email"
          className="w-full px-3 py-2 text-xs border border-[#DADCE0] rounded-xl outline-none focus:border-[#137333]"
        />
        <input
          value={emailSubject}
          onChange={(e) => setEmailSubject(e.target.value)}
          placeholder="Subject"
          className="w-full px-3 py-2 text-xs border border-[#DADCE0] rounded-xl outline-none focus:border-[#137333]"
        />
        <textarea
          readOnly
          rows={4}
          value={body}
          className="w-full px-3 py-2 text-xs border border-[#E8EAED] rounded-xl bg-[#F8FAFD] font-mono resize-none"
        />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(`To: ${emailTo}\nSubject: ${emailSubject}\n\n${body}`).catch(() => {});
              setEmailCopied(true);
              setTimeout(() => setEmailCopied(false), 1800);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0D5524]"
          >
            {emailCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {emailCopied ? 'Copied draft' : 'Copy email draft'}
          </button>
        </div>
      </div>
    );
  }

  if (active === 'spellcheck') {
    return dialogCard(
      'Spelling check',
      <Check className="w-4 h-4" />,
      props.spellIssues.length === 0 ? (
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
                  className="px-2.5 py-1 text-[11px] font-medium bg-[#E6F4EA] text-[#137333] rounded-full hover:bg-[#CEEAD6]"
                >
                  Fix
                </button>
              )}
            </div>
          ))}
        </div>
      )
    );
  }

  if (active === 'addons') {
    return dialogCard(
      'Workspace add-ons',
      <Sparkles className="w-4 h-4" />,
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
    );
  }

  if (active === 'menuSearch') {
    return dialogCard(
      'Search the menus',
      <Search className="w-4 h-4" />,
      <div className="space-y-3">
        <input
          autoFocus
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Type a command (e.g. Freeze, CSV, Sort, Chart)…"
          className="w-full px-3.5 py-2 text-xs border border-[#DADCE0] rounded-full outline-none focus:border-[#137333]"
        />
        <div className="space-y-0.5 max-h-[300px] overflow-y-auto thin-scrollbar">
          {filteredItems.map(({ path, item }, idx) => (
            <button
              key={`${path}-${item.label}-${idx}`}
              type="button"
              disabled={item.disabled}
              onClick={() => {
                onClose();
                item.onClick?.();
              }}
              className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl hover:bg-[#EDF2FA] text-left disabled:opacity-40"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#1F1F1F] truncate">{item.label}</div>
                <div className="text-[10px] text-[#5F6368] truncate">{path}</div>
              </div>
              {item.shortcut && <span className="text-[11px] font-mono text-[#5F6368] shrink-0">{item.shortcut}</span>}
            </button>
          ))}
        </div>
      </div>,
      true
    );
  }

  if (active === 'shortcuts') {
    return dialogCard(
      'Keyboard shortcuts',
      <Keyboard className="w-4 h-4" />,
      <div className="space-y-4">
        {SHORTCUT_GROUPS.map((grp) => (
          <div key={grp.title}>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#5F6368] mb-1.5">{grp.title}</div>
            <div className="divide-y divide-[#EDF0F4]">
              {grp.items.map(([keys, desc]) => (
                <div key={keys} className="flex items-center justify-between gap-3 py-1.5 text-xs">
                  <span className="text-[#444746]">{desc}</span>
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#F1F3F4] text-[#1F1F1F] shrink-0">{keys}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>,
      true
    );
  }

  if (active === 'help') {
    return dialogCard(
      'Sheets Help & Formula Reference',
      <Info className="w-4 h-4" />,
      <div className="space-y-3 text-xs text-[#444746] leading-relaxed">
        <p>Start any cell with <span className="font-mono font-semibold text-[#1F1F1F]">=</span> to evaluate live formulas such as <span className="font-mono">SUM</span>, <span className="font-mono">AVERAGE</span>, <span className="font-mono">COUNT</span>, <span className="font-mono">IF</span>, <span className="font-mono">VLOOKUP</span>, <span className="font-mono">MIN</span>, and <span className="font-mono">MAX</span>.</p>
        <p>Use <strong className="text-[#1F1F1F]">Alt + /</strong> to search every menu command or open <strong className="text-[#1F1F1F]">Data</strong> to sort, filter, clean duplicates, split columns, and validate entries.</p>
      </div>
    );
  }

  return dialogCard(
    'Move spreadsheet to trash?',
    <Trash2 className="w-4 h-4 text-[#B3261E]" />,
    <div className="space-y-4">
      <p className="text-xs text-[#444746]">
        “{props.meta.title}” will be moved to Trash. You can restore it anytime from your workspace.
      </p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="px-4 py-1.5 text-xs font-medium text-[#5F6368] rounded-full hover:bg-[#F1F3F4]">
          Cancel
        </button>
        <button
          type="button"
          disabled={deleting}
          onClick={async () => {
            setDeleting(true);
            await props.onConfirmDelete();
            setDeleting(false);
          }}
          className="px-4 py-1.5 text-xs font-medium bg-[#B3261E] text-white rounded-full hover:bg-[#8C1D18] disabled:opacity-50"
        >
          {deleting ? 'Moving…' : 'Move to trash'}
        </button>
      </div>
    </div>
  );
}
