import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Info,
  Keyboard,
  Link2,
  Mail,
  Maximize2,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { MenuDefinition, MenuItem } from '../EditorShell';
import type { DocMeta, DocRole, SlidePage, SyncStatus } from '../../lib/types';

export type SlidesDialogKind =
  | null
  | 'pageSetup'
  | 'details'
  | 'security'
  | 'tablePicker'
  | 'findReplace'
  | 'email'
  | 'spellcheck'
  | 'linkedObjects'
  | 'preferences'
  | 'addons'
  | 'menuSearch'
  | 'shortcuts'
  | 'help'
  | 'confirmDelete';

export type SlidesAspectRatio = '16:9' | '4:3' | '16:10';

export interface SlidesViewSettings {
  showGuides: boolean;
  snapToGrid: boolean;
  showNotes: boolean;
  showFilmstrip: boolean;
  gridView: boolean;
  zoom: 'fit' | number;
  showSlideNumbers: boolean;
  focusMode: boolean;
  aspectRatio: SlidesAspectRatio;
  docLanguage: string;
}

interface SlidesMenuDialogsProps {
  active: SlidesDialogKind;
  onClose: () => void;
  meta: DocMeta;
  role: DocRole;
  syncStatus: SyncStatus;
  slides: SlidePage[];
  activeSlideIdx: number;
  settings: SlidesViewSettings;
  onUpdateSettings: (patch: Partial<SlidesViewSettings>) => void;
  onInsertTable: (rows: number, cols: number) => void;
  onFindReplace: (find: string, replace: string, replaceAll: boolean) => number;
  onJumpToSlide: (idx: number) => void;
  onConfirmDelete: () => Promise<void>;
  menus: MenuDefinition[];
  canEdit: boolean;
  spellIssues: { slideIdx: number; word: string; suggestion: string }[];
  onApplySpellFix: (slideIdx: number, fromWord: string, toWord: string) => void;
}

const SLIDE_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'de', label: 'Deutsch' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
  { code: 'it', label: 'Italiano' },
];

const SHORTCUT_GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: 'Slides & presentation',
    items: [
      ['Ctrl + M', 'New slide'],
      ['Ctrl + D', 'Duplicate slide or element'],
      ['Ctrl + F5', 'Start slideshow'],
      ['Ctrl + Alt + 1', 'Toggle grid view'],
    ],
  },
  {
    title: 'Editing & canvas',
    items: [
      ['Ctrl + Z / Ctrl + Y', 'Undo / Redo'],
      ['Arrow keys / Shift+Arrow', 'Nudge selected element'],
      ['Delete / Backspace', 'Delete selected element'],
      ['Ctrl + H', 'Find and replace'],
      ['Ctrl + \\', 'Clear formatting'],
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

export function SlidesMenuDialogs(props: SlidesMenuDialogsProps) {
  const { active, onClose, settings, onUpdateSettings, canEdit } = props;
  const [hoverTable, setHoverTable] = useState<{ r: number; c: number }>({ r: 3, c: 3 });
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
    setEmailSubject(props.meta.title);
    setFindStatus('');
    setSearchQuery('');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, props.meta.title, onClose]);

  const flatItems = useMemo(() => flattenMenuItems(props.menus), [props.menus]);
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return flatItems.slice(0, 14);
    return flatItems
      .filter(({ path, item }) => item.label.toLowerCase().includes(q) || path.toLowerCase().includes(q))
      .slice(0, 18);
  }, [flatItems, searchQuery]);

  const linkedObjects = useMemo(() => {
    const list: { slideIdx: number; type: string; summary: string }[] = [];
    props.slides.forEach((s, idx) => {
      s.elements.forEach((el) => {
        if (el.type === 'table') {
          const r = el.tableData?.length ?? 0;
          const c = el.tableData?.[0]?.length ?? 0;
          list.push({ slideIdx: idx, type: 'Table', summary: `${r}×${c} table` });
        } else if (el.type === 'image') {
          list.push({ slideIdx: idx, type: 'Image', summary: 'Embedded slide image' });
        }
      });
    });
    return list;
  }, [props.slides]);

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
            <span className="text-[#C2591A] shrink-0">{icon}</span>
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

  if (active === 'pageSetup') {
    return dialogCard(
      'Page setup',
      <Maximize2 className="w-4 h-4" />,
      <div className="space-y-4">
        <div>
          <div className="text-xs font-medium text-[#5F6368] mb-2">Slide aspect ratio</div>
          <div className="flex flex-wrap gap-2">
            {([
              ['16:9', 'Widescreen 16:9'],
              ['16:10', 'Widescreen 16:10'],
              ['4:3', 'Standard 4:3'],
            ] as [SlidesAspectRatio, string][]).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => onUpdateSettings({ aspectRatio: val })}
                className={`px-3.5 py-2 rounded-full text-xs border transition-colors ${
                  settings.aspectRatio === val
                    ? 'border-[#C2591A] bg-[#FEF0E6] text-[#C2591A] font-medium'
                    : 'border-[#DADCE0] text-[#444746] hover:bg-[#F8FAFD]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="text-xs font-medium text-[#5F6368] mb-2">Presentation language</div>
          <div className="flex flex-wrap gap-1.5">
            {SLIDE_LANGUAGES.map((lang) => (
              <button
                key={lang.code}
                type="button"
                onClick={() => onUpdateSettings({ docLanguage: lang.code })}
                className={`px-3 py-1.5 rounded-full text-xs border ${
                  settings.docLanguage === lang.code
                    ? 'border-[#C2591A] bg-[#FEF0E6] text-[#C2591A] font-medium'
                    : 'border-[#DADCE0] text-[#444746]'
                }`}
              >
                {lang.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs font-medium bg-[#C2591A] text-white rounded-full hover:bg-[#A04712]"
          >
            Apply
          </button>
        </div>
      </div>
    );
  }

  if (active === 'details') {
    const totalElements = props.slides.reduce((sum, s) => sum + s.elements.length, 0);
    const skippedCount = props.slides.filter((s) => s.skipped).length;
    return dialogCard(
      'Presentation details',
      <Info className="w-4 h-4" />,
      <dl className="divide-y divide-[#EDF0F4] text-sm">
        <div className="py-2 flex justify-between gap-3"><dt className="text-[#5F6368]">Title</dt><dd className="font-medium truncate">{props.meta.title}</dd></div>
        <div className="py-2 flex justify-between gap-3"><dt className="text-[#5F6368]">Owner</dt><dd>{props.meta.ownerName}</dd></div>
        <div className="py-2 flex justify-between gap-3"><dt className="text-[#5F6368]">Slides</dt><dd className="tabular-nums">{props.slides.length}{skippedCount ? ` (${skippedCount} skipped)` : ''}</dd></div>
        <div className="py-2 flex justify-between gap-3"><dt className="text-[#5F6368]">Elements</dt><dd className="tabular-nums">{totalElements}</dd></div>
        <div className="py-2 flex justify-between gap-3"><dt className="text-[#5F6368]">Aspect ratio</dt><dd>{settings.aspectRatio}</dd></div>
        <div className="py-2 flex justify-between gap-3"><dt className="text-[#5F6368]">Your access</dt><dd className="capitalize">{props.role}</dd></div>
        <div className="py-2 flex justify-between gap-3"><dt className="text-[#5F6368]">Sync status</dt><dd>{props.syncStatus.offlineMode ? 'Offline mode' : props.syncStatus.connected ? 'Synced' : 'Syncing'}</dd></div>
      </dl>
    );
  }

  if (active === 'security') {
    return dialogCard(
      'Security limitations',
      <ShieldCheck className="w-4 h-4" />,
      <div className="space-y-3 text-xs text-[#444746] leading-relaxed">
        <p>Your effective role on this deck is <strong className="text-[#1F1F1F] capitalize">{props.role}</strong>.</p>
        <p>Uploaded images stay embedded locally inside the collaborative workspace document and are never sent to external third-party hosts.</p>
        <p>{canEdit ? 'You can edit slides, elements, transitions, and sharing permissions.' : 'This presentation is read-only for your current access level.'}</p>
      </div>
    );
  }

  if (active === 'tablePicker') {
    return dialogCard(
      'Insert table',
      <Settings className="w-4 h-4" />,
      <div className="space-y-3 flex flex-col items-center">
        <div className="text-xs font-medium text-[#444746] tabular-nums">
          {hoverTable.r} × {hoverTable.c} table
        </div>
        <div className="grid grid-cols-6 gap-1.5 p-2 rounded-xl bg-[#F8FAFD] border border-[#E8EAED]">
          {Array.from({ length: 6 }, (_, r) =>
            Array.from({ length: 6 }, (_, c) => {
              const activeCell = r < hoverTable.r && c < hoverTable.c;
              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  onMouseEnter={() => setHoverTable({ r: r + 1, c: c + 1 })}
                  onClick={() => {
                    props.onInsertTable(r + 1, c + 1);
                    onClose();
                  }}
                  aria-label={`Insert ${r + 1} by ${c + 1} table`}
                  className={`w-7 h-7 rounded border transition-colors ${
                    activeCell ? 'bg-[#FEF0E6] border-[#C2591A]' : 'bg-white border-[#DADCE0]'
                  }`}
                />
              );
            })
          )}
        </div>
      </div>
    );
  }

  if (active === 'findReplace') {
    return dialogCard(
      'Find and replace',
      <Search className="w-4 h-4" />,
      <div className="space-y-3">
        <input
          autoFocus
          value={findQuery}
          onChange={(e) => setFindQuery(e.target.value)}
          placeholder="Find text across slides & notes…"
          className="w-full px-3 py-2 text-xs border border-[#DADCE0] rounded-xl outline-none focus:border-[#C2591A]"
        />
        <input
          value={replaceQuery}
          onChange={(e) => setReplaceQuery(e.target.value)}
          placeholder="Replace with…"
          className="w-full px-3 py-2 text-xs border border-[#DADCE0] rounded-xl outline-none focus:border-[#C2591A]"
        />
        {findStatus && <p className="text-xs text-[#C2591A] font-medium">{findStatus}</p>}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={!findQuery}
            onClick={() => {
              const count = props.onFindReplace(findQuery, replaceQuery, false);
              setFindStatus(count > 0 ? `Found on ${count} slide element(s).` : 'No matches found.');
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
              setFindStatus(count > 0 ? `Replaced in ${count} element(s).` : 'No matches found.');
            }}
            className="px-4 py-1.5 text-xs font-medium bg-[#C2591A] text-white rounded-full hover:bg-[#A04712] disabled:opacity-40"
          >
            Replace all
          </button>
        </div>
      </div>
    );
  }

  if (active === 'email') {
    const shareUrl = `${window.location.origin}/slides/${props.meta.id}`;
    const body = `Hi,\n\nSharing presentation "${props.meta.title}":\n${shareUrl}\n`;
    return dialogCard(
      'Email this presentation',
      <Mail className="w-4 h-4" />,
      <div className="space-y-3">
        <input value={emailTo} onChange={(e) => setEmailTo(e.target.value)} placeholder="Recipient email" className="w-full px-3 py-2 text-xs border border-[#DADCE0] rounded-xl outline-none focus:border-[#C2591A]" />
        <input value={emailSubject} onChange={(e) => setEmailSubject(e.target.value)} placeholder="Subject" className="w-full px-3 py-2 text-xs border border-[#DADCE0] rounded-xl outline-none focus:border-[#C2591A]" />
        <textarea readOnly rows={4} value={body} className="w-full px-3 py-2 text-xs border border-[#E8EAED] rounded-xl bg-[#F8FAFD] font-mono resize-none" />
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(`To: ${emailTo}\nSubject: ${emailSubject}\n\n${body}`).catch(() => {});
              setEmailCopied(true);
              setTimeout(() => setEmailCopied(false), 1800);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium bg-[#C2591A] text-white rounded-full hover:bg-[#A04712]"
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
        <p className="text-xs text-[#137333] py-3">No common spelling issues found in this presentation.</p>
      ) : (
        <div className="space-y-2">
          {props.spellIssues.map((issue, idx) => (
            <div key={`${issue.slideIdx}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#E8EAED]">
              <div className="min-w-0">
                <span className="text-[11px] font-mono text-[#5F6368] mr-2">Slide {issue.slideIdx + 1}</span>
                <span className="text-xs line-through text-[#B3261E] mr-1.5">{issue.word}</span>
                <span className="text-xs font-semibold text-[#137333]">{issue.suggestion}</span>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => props.onApplySpellFix(issue.slideIdx, issue.word, issue.suggestion)}
                  className="px-2.5 py-1 text-[11px] font-medium bg-[#FEF0E6] text-[#C2591A] rounded-full hover:bg-[#FADEC9]"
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

  if (active === 'linkedObjects') {
    return dialogCard(
      'Embedded & linked objects',
      <Link2 className="w-4 h-4" />,
      linkedObjects.length === 0 ? (
        <p className="text-xs text-[#5F6368] py-2">No tables or images embedded in this deck yet.</p>
      ) : (
        <div className="space-y-1.5">
          {linkedObjects.map((obj, idx) => (
            <button
              key={`${obj.slideIdx}-${idx}`}
              type="button"
              onClick={() => {
                props.onJumpToSlide(obj.slideIdx);
                onClose();
              }}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#E8EAED] hover:bg-[#F8FAFD] text-left"
            >
              <div>
                <div className="text-xs font-semibold text-[#1F1F1F]">{obj.type}</div>
                <div className="text-[11px] text-[#5F6368]">{obj.summary}</div>
              </div>
              <span className="text-[11px] font-mono text-[#C2591A]">Slide {obj.slideIdx + 1}</span>
            </button>
          ))}
        </div>
      )
    );
  }

  if (active === 'preferences' || active === 'addons') {
    return dialogCard(
      active === 'preferences' ? 'Preferences' : 'Workspace add-ons',
      <Sparkles className="w-4 h-4" />,
      <div className="space-y-2.5">
        {[
          { label: 'Center guides', desc: 'Show alignment crosshairs on the slide canvas', checked: settings.showGuides, key: 'showGuides' as const },
          { label: 'Snap to center lines', desc: 'Magnetically snap elements while dragging', checked: settings.snapToGrid, key: 'snapToGrid' as const },
          { label: 'Show slide numbers', desc: 'Display subtle page index badges on slides', checked: settings.showSlideNumbers, key: 'showSlideNumbers' as const },
          { label: 'Show speaker notes', desc: 'Dock presenter notes below the canvas', checked: settings.showNotes, key: 'showNotes' as const },
          { label: 'Show filmstrip sorter', desc: 'Display thumbnail list along the left edge', checked: settings.showFilmstrip, key: 'showFilmstrip' as const },
          { label: 'Focus mode', desc: 'Hide filmstrip & notes for distraction-free editing', checked: settings.focusMode, key: 'focusMode' as const },
        ].map((item) => (
          <label key={item.key} className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[#E8EAED] cursor-pointer hover:bg-[#F8FAFD]">
            <div>
              <div className="text-xs font-semibold text-[#1F1F1F]">{item.label}</div>
              <div className="text-[11px] text-[#5F6368]">{item.desc}</div>
            </div>
            <input
              type="checkbox"
              checked={item.checked}
              onChange={(e) => {
                if (item.key === 'focusMode') {
                  const next = e.target.checked;
                  onUpdateSettings({ focusMode: next, showFilmstrip: !next, showNotes: !next });
                } else {
                  onUpdateSettings({ [item.key]: e.target.checked });
                }
              }}
              className="accent-[#C2591A] w-4 h-4"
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
          placeholder="Type a command (e.g. Transition, Shape, PPTX, Grid)…"
          className="w-full px-3.5 py-2 text-xs border border-[#DADCE0] rounded-full outline-none focus:border-[#C2591A]"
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
      'Slides Help',
      <Info className="w-4 h-4" />,
      <div className="space-y-3 text-xs text-[#444746] leading-relaxed">
        <p>Drag thumbnails in the left filmstrip to reorder slides, double-click text elements to edit inline, and drag handles to resize or rotate any element.</p>
        <p>Press <strong className="text-[#1F1F1F]">Alt + /</strong> to search every menu command or <strong className="text-[#1F1F1F]">Ctrl + F5</strong> to launch fullscreen slideshow mode.</p>
      </div>
    );
  }

  return dialogCard(
    'Move presentation to trash?',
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
