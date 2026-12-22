import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FileText,
  Info,
  Keyboard,
  Link2,
  Mail,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Editor } from '@tiptap/core';
import type { MenuDefinition, MenuItem } from '../EditorShell';
import type { DocMeta, DocRole, SyncStatus } from '../../lib/types';
import { PAGE_FORMATS, type PageSizeKey } from '../../lib/docs/pagination';
import {
  BUILDING_BLOCKS,
  DOC_LANGUAGES,
  MARGIN_PRESETS,
  runSpellAndGrammarScan,
  SHORTCUT_GROUPS,
  SYMBOL_CATEGORIES,
  type DocColumns,
  type DocLineSpacing,
  type DocMarginPreset,
  type DocOrientation,
  type DocPageNumberPos,
} from '../../lib/docs/docMenuHelpers';

export type DocsDialogKind =
  | null
  | 'pageSetup'
  | 'details'
  | 'security'
  | 'symbols'
  | 'tablePicker'
  | 'buildingBlocks'
  | 'email'
  | 'spellcheck'
  | 'preferences'
  | 'addons'
  | 'linkedObjects'
  | 'menuSearch'
  | 'shortcuts'
  | 'help'
  | 'confirmDelete';

export interface DocsLayoutSettings {
  pagedMode: boolean;
  pageSize: PageSizeKey;
  orientation: DocOrientation;
  marginPreset: DocMarginPreset;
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
  editor: Editor | null;
  meta: DocMeta;
  role: DocRole;
  syncStatus: SyncStatus;
  pageCount: number;
  words: number;
  chars: number;
  headingsCount: number;
  chartsCount: number;
  settings: DocsLayoutSettings;
  onUpdateSettings: (patch: Partial<DocsLayoutSettings>) => void;
  onConfirmDelete: () => Promise<void>;
  menus: MenuDefinition[];
  canEdit: boolean;
}

function ModalFrame({
  title,
  subtitle,
  onClose,
  maxWidth = 'max-w-lg',
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="no-print fixed inset-0 z-[70] bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={`w-full ${maxWidth} max-h-[86vh] flex flex-col bg-white rounded-2xl border border-[#E1E3E1] shadow-[0_18px_50px_rgba(15,23,42,0.2)] overflow-hidden animate-m3-pop`}
      >
        <div className="px-5 py-4 border-b border-[#E8EAED] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-[17px] font-semibold text-[#1F1F1F] leading-snug">{title}</h2>
            {subtitle && <p className="text-xs text-[#5F6368] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-full text-[#5F6368] hover:bg-[#EDF2FA] hover:text-[#1F1F1F] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto thin-scrollbar flex-1 min-h-0">{children}</div>
      </div>
    </div>
  );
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
      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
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
      className="w-full flex items-center justify-between gap-4 py-2.5 px-3 rounded-xl hover:bg-[#F8FAFD] transition-colors text-left"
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

function flattenMenus(menus: MenuDefinition[]): { group: string; label: string; shortcut?: string; disabled?: boolean; onClick: () => void }[] {
  const out: { group: string; label: string; shortcut?: string; disabled?: boolean; onClick: () => void }[] = [];
  const walk = (group: string, items: MenuItem[], prefix = '') => {
    for (const item of items) {
      const fullLabel = prefix ? `${prefix} › ${item.label}` : item.label;
      if (item.children && item.children.length > 0) {
        walk(group, item.children, fullLabel);
      } else if (item.onClick) {
        out.push({ group, label: fullLabel, shortcut: item.shortcut, disabled: item.disabled, onClick: item.onClick });
      }
    }
  };
  for (const menu of menus) walk(menu.label, menu.items);
  return out;
}

export function DocsMenuDialogs({
  active,
  onClose,
  editor,
  meta,
  role,
  syncStatus,
  pageCount,
  words,
  chars,
  headingsCount,
  chartsCount,
  settings,
  onUpdateSettings,
  onConfirmDelete,
  menus,
  canEdit,
}: DocsMenuDialogsProps) {
  const [symbolTab, setSymbolTab] = useState(0);
  const [tableHover, setTableHover] = useState<{ r: number; c: number }>({ r: 3, c: 3 });
  const [tableHeaderRow, setTableHeaderRow] = useState(true);
  const [menuQuery, setMenuQuery] = useState('');
  const [ignoredWords, setIgnoredWords] = useState<Set<string>>(() => new Set());
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [emailTo, setEmailTo] = useState('');
  const [emailNote, setEmailNote] = useState(`Here is the link to "${meta.title}".`);
  const [deleting, setDeleting] = useState(false);

  const flatCommands = useMemo(() => flattenMenus(menus), [menus]);
  const filteredCommands = useMemo(() => {
    const q = menuQuery.trim().toLowerCase();
    if (!q) return flatCommands.slice(0, 24);
    return flatCommands.filter(
      (c) => c.label.toLowerCase().includes(q) || c.group.toLowerCase().includes(q)
    );
  }, [flatCommands, menuQuery]);

  const spellIssues = useMemo(() => {
    if (active !== 'spellcheck' || !editor) return [];
    return runSpellAndGrammarScan(editor.getText(), ignoredWords);
  }, [active, editor, ignoredWords]);

  const linkedObjects = useMemo(() => {
    if (active !== 'linkedObjects' || !editor) return { links: [] as { text: string; href: string; pos: number }[], charts: [] as { title: string; pos: number }[], tables: 0 };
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
    return (
      <ModalFrame title="Page setup" subtitle="Configure page dimensions, orientation, margins, headers, footers & watermark" onClose={onClose} maxWidth="max-w-xl">
        <div className="space-y-5">
          <div>
            <div className="text-xs font-semibold text-[#444746] mb-2">Layout mode</div>
            <div className="flex flex-wrap gap-2">
              <SegButton active={settings.pagedMode} onClick={() => onUpdateSettings({ pagedMode: true })}>Paged</SegButton>
              <SegButton active={!settings.pagedMode} onClick={() => onUpdateSettings({ pagedMode: false })}>Pageless</SegButton>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="text-xs font-semibold text-[#444746] mb-2">Paper size</div>
              <div className="flex flex-wrap gap-2">
                <SegButton active={settings.pageSize === 'letter'} onClick={() => onUpdateSettings({ pagedMode: true, pageSize: 'letter' })}>
                  {PAGE_FORMATS.letter.label}
                </SegButton>
                <SegButton active={settings.pageSize === 'a4'} onClick={() => onUpdateSettings({ pagedMode: true, pageSize: 'a4' })}>
                  {PAGE_FORMATS.a4.label}
                </SegButton>
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold text-[#444746] mb-2">Orientation</div>
              <div className="flex flex-wrap gap-2">
                <SegButton active={settings.orientation === 'portrait'} onClick={() => onUpdateSettings({ pagedMode: true, orientation: 'portrait' })}>Portrait</SegButton>
                <SegButton active={settings.orientation === 'landscape'} onClick={() => onUpdateSettings({ pagedMode: true, orientation: 'landscape' })}>Landscape</SegButton>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="text-xs font-semibold text-[#444746] mb-2">Margins</div>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(MARGIN_PRESETS) as DocMarginPreset[]).map((k) => (
                  <SegButton key={k} active={settings.marginPreset === k} onClick={() => onUpdateSettings({ marginPreset: k })}>
                    {MARGIN_PRESETS[k].label}
                  </SegButton>
                ))}
              </div>
            </div>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E8EAED]">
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
          </div>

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
                  className="px-3 py-2 text-xs font-medium text-[#5F6368] hover:bg-[#F1F3F4] rounded-lg"
                >
                  Clear
                </button>
              )}
            </div>
          </label>

          <div className="flex justify-end pt-2">
            <button type="button" onClick={onClose} className="px-5 py-2 rounded-full bg-[#0B57D0] text-white text-sm font-medium hover:bg-[#0842A0]">
              Done
            </button>
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (active === 'details') {
    const langLabel = DOC_LANGUAGES.find((l) => l.code === settings.docLanguage)?.label ?? settings.docLanguage;
    return (
      <ModalFrame title="Document details" subtitle={meta.title} onClose={onClose} maxWidth="max-w-md">
        <dl className="divide-y divide-[#F1F3F4] text-sm">
          {[
            ['Owner', `${meta.ownerName} (${meta.ownerEmail})`],
            ['Your role', role],
            ['Document ID', meta.id],
            ['Created', new Date(meta.createdAt).toLocaleString()],
            ['Last modified', new Date(meta.updatedAt).toLocaleString()],
            ['Pages', settings.pagedMode ? `${pageCount} (${PAGE_FORMATS[settings.pageSize].label}, ${settings.orientation})` : 'Pageless'],
            ['Words / Characters', `${words.toLocaleString()} words · ${chars.toLocaleString()} chars`],
            ['Headings / Charts', `${headingsCount} headings · ${chartsCount} charts`],
            ['Language', langLabel],
            ['Sync state', syncStatus.offlineMode ? 'Offline mode' : syncStatus.connected ? 'Synced live' : 'Syncing'],
          ].map(([k, v]) => (
            <div key={k} className="py-2.5 flex items-start justify-between gap-4">
              <dt className="text-[#5F6368] shrink-0">{k}</dt>
              <dd className="text-[#1F1F1F] font-medium text-right break-all">{v}</dd>
            </div>
          ))}
        </dl>
      </ModalFrame>
    );
  }

  if (active === 'security') {
    return (
      <ModalFrame title="Security limitations" subtitle="Access control and storage protection for this document" onClose={onClose} maxWidth="max-w-md">
        <div className="space-y-4 text-sm text-[#444746]">
          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[#EDF2FA]">
            <ShieldCheck className="w-5 h-5 text-[#0B57D0] shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-[#0842A0]">Current access level: {role}</div>
              <p className="text-xs text-[#1F1F1F]/80 mt-0.5">
                {canEdit
                  ? 'You can edit, format, comment, export, and restore version history on this document.'
                  : role === 'commenter'
                    ? 'You can view and comment on this document; direct text editing is restricted.'
                    : 'This document is read-only for your account.'}
              </p>
            </div>
          </div>
          <div className="space-y-2 text-xs">
            <div className="font-semibold text-[#1F1F1F]">Collaborators with explicit access ({meta.sharedWith?.length ?? 0})</div>
            {(meta.sharedWith?.length ?? 0) === 0 ? (
              <p className="text-[#5F6368]">No additional collaborators listed. Owner: {meta.ownerName}.</p>
            ) : (
              <ul className="divide-y divide-[#F1F3F4]">
                {meta.sharedWith?.map((s) => (
                  <li key={s.email} className="py-1.5 flex items-center justify-between">
                    <span className="text-[#1F1F1F]">{s.email}</span>
                    <span className="text-[#5F6368] capitalize">{s.role}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (active === 'tablePicker') {
    return (
      <ModalFrame title="Insert table" subtitle={`Select dimensions (${tableHover.r} × ${tableHover.c})`} onClose={onClose} maxWidth="max-w-xs">
        <div className="space-y-4">
          <div className="grid grid-cols-8 gap-1 justify-center mx-auto w-fit" onMouseLeave={() => setTableHover({ r: tableHover.r, c: tableHover.c })}>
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
                    className={`w-6 h-6 rounded-[3px] border transition-colors ${
                      highlighted ? 'bg-[#D3E3FD] border-[#0B57D0]' : 'bg-white border-[#DADCE0] hover:border-[#0B57D0]'
                    }`}
                  />
                );
              })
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
      <ModalFrame title="Special characters & symbols" subtitle="Click any character to insert at cursor" onClose={onClose} maxWidth="max-w-md">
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
                className="h-10 rounded-lg border border-[#E1E3E1] hover:border-[#0B57D0] hover:bg-[#EDF2FA] text-lg text-[#1F1F1F] flex items-center justify-center transition-colors"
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
      <ModalFrame title="Building blocks" subtitle="Insert structured templates directly into your document" onClose={onClose} maxWidth="max-w-lg">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {BUILDING_BLOCKS.map((block) => (
            <button
              key={block.id}
              type="button"
              onClick={() => {
                editor?.chain().focus().insertContent(block.html).run();
                onClose();
              }}
              className="text-left p-3.5 rounded-xl border border-[#E1E3E1] hover:border-[#0B57D0] hover:bg-[#F8FAFD] transition-colors space-y-1"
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

  if (active === 'email') {
    const shareUrl = `${window.location.origin}/docs/${meta.id}`;
    const mailtoHref = `mailto:${encodeURIComponent(emailTo)}?subject=${encodeURIComponent(meta.title)}&body=${encodeURIComponent(`${emailNote}\n\n${shareUrl}`)}`;
    return (
      <ModalFrame title="Email this document" subtitle="Prepare a draft link to send via your mail client" onClose={onClose} maxWidth="max-w-md">
        <div className="space-y-3.5">
          <label className="block">
            <span className="text-xs font-semibold text-[#444746] block mb-1">To</span>
            <input
              value={emailTo}
              onChange={(e) => setEmailTo(e.target.value)}
              placeholder="colleague@example.com"
              className="w-full px-3 py-2 text-sm border border-[#DADCE0] rounded-lg outline-none focus:border-[#0B57D0]"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-[#444746] block mb-1">Message</span>
            <textarea
              rows={3}
              value={emailNote}
              onChange={(e) => setEmailNote(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#DADCE0] rounded-lg outline-none focus:border-[#0B57D0] resize-none"
            />
          </label>
          <div className="flex items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(`${emailNote}\n\n${shareUrl}`).catch(() => {});
                setCopiedEmail(true);
                setTimeout(() => setCopiedEmail(false), 1600);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#DADCE0] text-xs font-medium text-[#1F1F1F] hover:bg-[#F8FAFD]"
            >
              {copiedEmail ? <Check className="w-3.5 h-3.5 text-[#137333]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedEmail ? 'Copied' : 'Copy link & note'}
            </button>
            <a
              href={mailtoHref}
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0B57D0] text-white text-xs font-medium hover:bg-[#0842A0]"
            >
              <Mail className="w-3.5 h-3.5" />
              Open mail draft
            </a>
          </div>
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
      <ModalFrame title="Spelling and grammar" subtitle="Client-side check for typos, repeated words, and spacing" onClose={onClose} maxWidth="max-w-lg">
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
                        className="px-2.5 py-1 text-xs font-medium text-[#5F6368] hover:bg-[#F1F3F4] rounded-md"
                      >
                        Ignore
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => applyFix(issue.word, issue.suggestion)}
                          className="px-2.5 py-1 text-xs font-medium bg-[#D3E3FD] text-[#0842A0] hover:bg-[#C2D7FC] rounded-md"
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
      <ModalFrame title="Preferences" subtitle="Workspace editor defaults and visual aids" onClose={onClose} maxWidth="max-w-md">
        <div className="space-y-1">
          <ToggleRow label="Show ruler" description="Display horizontal margin & indent ruler" checked={settings.showRuler} onChange={(v) => onUpdateSettings({ showRuler: v })} />
          <ToggleRow label="Show outline sidebar" description="Keep document headings visible on the left" checked={settings.showOutline} onChange={(v) => onUpdateSettings({ showOutline: v })} />
          <ToggleRow label="Show non-printing characters" description="Display paragraph marks (¶)" checked={settings.showNonPrinting} onChange={(v) => onUpdateSettings({ showNonPrinting: v })} />
          <ToggleRow label="Show line numbers" description="Display subtle left-margin line numbering" checked={settings.showLineNumbers} onChange={(v) => onUpdateSettings({ showLineNumbers: v })} />
          <ToggleRow label="Spellcheck underline" description="Use browser spelling suggestions" checked={settings.spellcheckEnabled} onChange={(v) => onUpdateSettings({ spellcheckEnabled: v })} />
          <ToggleRow label="Document status bar" description="Show page, word, and reading time bar" checked={settings.showStatusBar} onChange={(v) => onUpdateSettings({ showStatusBar: v })} />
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
      <ModalFrame title="Extensions & add-ons" subtitle="Toggle built-in writing enhancements for this workspace" onClose={onClose} maxWidth="max-w-md">
        <div className="space-y-1">
          <div className="flex items-center gap-2 px-3 pb-2 text-xs text-[#5F6368]">
            <Sparkles className="w-3.5 h-3.5 text-[#0B57D0]" />
            <span>All add-ons run locally in your browser.</span>
          </div>
          <ToggleRow label="Focus Zen Mode" description="Hide outline sidebar & ruler for distraction-free writing" checked={settings.zenMode} onChange={(v) => onUpdateSettings({ zenMode: v, showOutline: v ? false : true, showRuler: v ? false : true })} />
          <ToggleRow label="Paragraph Marks (¶)" description="Visualize hidden block & paragraph boundaries" checked={settings.showNonPrinting} onChange={(v) => onUpdateSettings({ showNonPrinting: v })} />
          <ToggleRow label="Margin Line Numbers" description="Number every paragraph, heading, and list item" checked={settings.showLineNumbers} onChange={(v) => onUpdateSettings({ showLineNumbers: v })} />
          <ToggleRow label="Word & Page Status Bar" description="Live page readout, word count, and reading time" checked={settings.showStatusBar} onChange={(v) => onUpdateSettings({ showStatusBar: v })} />
          <ToggleRow label="Spellcheck Underlines" description="Enable native language-aware spelling checks" checked={settings.spellcheckEnabled} onChange={(v) => onUpdateSettings({ spellcheckEnabled: v })} />
        </div>
      </ModalFrame>
    );
  }

  if (active === 'linkedObjects') {
    return (
      <ModalFrame title="Linked objects" subtitle={`${linkedObjects.charts.length} charts · ${linkedObjects.tables} tables · ${linkedObjects.links.length} links`} onClose={onClose} maxWidth="max-w-md">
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
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#EDF2FA] text-xs font-medium text-[#1F1F1F]"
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

  if (active === 'menuSearch') {
    return (
      <ModalFrame title="Search the menus" subtitle="Find and execute any command across all 8 menus" onClose={onClose} maxWidth="max-w-lg">
        <div className="space-y-3">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[#DADCE0] focus-within:border-[#0B57D0]">
            <Search className="w-4 h-4 text-[#5F6368] shrink-0" />
            <input
              autoFocus
              value={menuQuery}
              onChange={(e) => setMenuQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && filteredCommands[0] && !filteredCommands[0].disabled) {
                  const cmd = filteredCommands[0];
                  onClose();
                  setMenuQuery('');
                  cmd.onClick();
                }
              }}
              placeholder="Type a command (e.g. Page setup, Table, Columns, Landscape, Export)..."
              className="w-full text-sm outline-none bg-transparent"
            />
          </div>
          <ul className="divide-y divide-[#F1F3F4] max-h-[340px] overflow-y-auto thin-scrollbar">
            {filteredCommands.length === 0 ? (
              <li className="py-6 text-center text-xs text-[#5F6368]">No matching commands found.</li>
            ) : (
              filteredCommands.map((cmd, idx) => (
                <li key={`${cmd.group}-${cmd.label}-${idx}`}>
                  <button
                    type="button"
                    disabled={cmd.disabled}
                    onClick={() => {
                      onClose();
                      setMenuQuery('');
                      cmd.onClick();
                    }}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left rounded-lg hover:bg-[#EDF2FA] disabled:opacity-40"
                  >
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold text-[#5F6368] mr-2">{cmd.group}</span>
                      <span className="text-[13px] text-[#1F1F1F]">{cmd.label}</span>
                    </div>
                    {cmd.shortcut && <span className="text-[11px] font-mono text-[#5F6368] shrink-0">{cmd.shortcut}</span>}
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      </ModalFrame>
    );
  }

  if (active === 'shortcuts') {
    return (
      <ModalFrame title="Keyboard shortcuts" subtitle="Quick keys for editing, formatting, and navigation" onClose={onClose} maxWidth="max-w-xl">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {SHORTCUT_GROUPS.map((grp) => (
            <div key={grp.title}>
              <h3 className="text-xs font-semibold text-[#0B57D0] mb-2 flex items-center gap-1.5">
                <Keyboard className="w-3.5 h-3.5" />
                {grp.title}
              </h3>
              <dl className="space-y-1.5 text-xs">
                {grp.items.map((it) => (
                  <div key={it.label} className="flex items-center justify-between gap-2 py-1 border-b border-[#F1F3F4]">
                    <dt className="text-[#444746]">{it.label}</dt>
                    <dd className="font-mono text-[11px] text-[#1F1F1F] bg-[#F1F3F4] px-1.5 py-0.5 rounded shrink-0">{it.keys}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </ModalFrame>
    );
  }

  if (active === 'help') {
    return (
      <ModalFrame title="Docs help" subtitle="Tips for writing, page layout, collaboration, and exports" onClose={onClose} maxWidth="max-w-md">
        <div className="space-y-3 text-sm text-[#444746]">
          <div className="flex items-start gap-2.5">
            <Info className="w-4 h-4 text-[#0B57D0] mt-0.5 shrink-0" />
            <p className="text-xs leading-relaxed">
              Use <strong>File › Page setup</strong> to switch between US Letter, A4, Portrait/Landscape, margins, running headers/footers, page numbers, and watermarks.
            </p>
          </div>
          <div className="flex items-start gap-2.5">
            <Info className="w-4 h-4 text-[#0B57D0] mt-0.5 shrink-0" />
            <p className="text-xs leading-relaxed">
              Press <span className="font-mono bg-[#F1F3F4] px-1 rounded">Alt+/</span> anytime to search every command across File, Edit, View, Insert, Format, Tools, Extensions, and Help.
            </p>
          </div>
          <div className="flex items-start gap-2.5">
            <Info className="w-4 h-4 text-[#0B57D0] mt-0.5 shrink-0" />
            <p className="text-xs leading-relaxed">
              Pages automatically break cleanly between whole list items, table rows, paragraphs, and lines without slicing words or leaving orphaned headings.
            </p>
          </div>
        </div>
      </ModalFrame>
    );
  }

  // confirmDelete
  return (
    <ModalFrame title="Move document to trash?" subtitle={`"${meta.title}" will be deleted from your workspace.`} onClose={onClose} maxWidth="max-w-sm">
      <div className="space-y-4">
        <p className="text-xs text-[#5F6368]">This permanently removes the document and returns you to the Docs hub.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-full border border-[#DADCE0] text-xs font-medium text-[#444746] hover:bg-[#F8FAFD]">
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={async () => {
              setDeleting(true);
              try {
                await onConfirmDelete();
              } finally {
                setDeleting(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#D93025] text-white text-xs font-medium hover:bg-[#B3261E] disabled:opacity-60"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {deleting ? 'Moving...' : 'Move to trash'}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}
