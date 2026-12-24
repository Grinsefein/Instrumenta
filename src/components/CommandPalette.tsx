import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, CornerDownLeft, X } from 'lucide-react';
import type { MenuDefinition, MenuItem } from './EditorShell';

export interface CommandEntry {
  id: string;
  group: string;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  disabledReason?: string;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  menus: MenuDefinition[];
  sharedActions: CommandEntry[];
  onClose: () => void;
  onRestoreFocus?: () => void;
}

function flattenMenus(menus: MenuDefinition[]): CommandEntry[] {
  const out: CommandEntry[] = [];
  const walk = (group: string, items: MenuItem[], prefix = '') => {
    items.forEach((item, idx) => {
      const fullLabel = prefix ? `${prefix} › ${item.label}` : item.label;
      if (item.children && item.children.length > 0) {
        walk(group, item.children, item.label);
      } else if (item.onClick) {
        out.push({
          id: `menu:${group}:${fullLabel}:${idx}`,
          group,
          label: fullLabel,
          shortcut: item.shortcut,
          disabled: item.disabled,
          disabledReason: item.disabled ? 'Unavailable in current mode or selection' : undefined,
          run: item.onClick,
        });
      }
    });
  };
  for (const menu of menus) {
    walk(menu.label, menu.items);
  }
  return out;
}

export function CommandPalette({
  open,
  menus,
  sharedActions,
  onClose,
  onRestoreFocus,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const allEntries = useMemo(() => {
    return [...sharedActions, ...flattenMenus(menus)];
  }, [sharedActions, menus]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allEntries.slice(0, 40);
    const terms = q.split(/\s+/);
    return allEntries
      .filter((entry) => {
        const hay = `${entry.group} ${entry.label} ${entry.shortcut ?? ''}`.toLowerCase();
        return terms.every((t) => hay.includes(t));
      })
      .slice(0, 40);
  }, [allEntries, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIdx(0);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const activeEl = listRef.current?.querySelector<HTMLElement>(`[data-cmd-idx="${activeIdx}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx, open]);

  if (!open) return null;

  const closeAndRestore = () => {
    onClose();
    requestAnimationFrame(() => onRestoreFocus?.());
  };

  const runEntry = (entry: CommandEntry | undefined) => {
    if (!entry || entry.disabled) return;
    onClose();
    entry.run();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search menus and commands"
      data-testid="universal-command-palette"
      className="fixed inset-0 z-[110] flex items-start justify-center pt-[12vh] bg-slate-900/35 backdrop-blur-[1px] px-4"
      onClick={closeAndRestore}
    >
      <div
        className="w-full max-w-xl bg-white rounded-[20px] border border-[#DCE2EA] shadow-[0_20px_60px_rgba(15,23,42,0.22)] overflow-hidden animate-m3-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-100">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            data-testid="command-palette-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                closeAndRestore();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((prev) => (filtered.length === 0 ? 0 : (prev + 1) % filtered.length));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((prev) =>
                  filtered.length === 0 ? 0 : (prev - 1 + filtered.length) % filtered.length,
                );
              } else if (e.key === 'Enter') {
                e.preventDefault();
                runEntry(filtered[activeIdx]);
              }
            }}
            placeholder="Search menus, actions, and shortcuts…"
            aria-label="Search menus and commands"
            className="flex-1 text-sm text-slate-900 placeholder:text-slate-400 outline-none bg-transparent"
          />
          <button
            type="button"
            onClick={closeAndRestore}
            aria-label="Close command palette"
            className="p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div ref={listRef} role="listbox" className="max-h-[360px] overflow-y-auto thin-scrollbar py-1.5">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-slate-500">
              No matching menu commands for “{query}”.
            </div>
          ) : (
            filtered.map((entry, idx) => {
              const isSelected = idx === activeIdx;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-cmd-idx={idx}
                  disabled={entry.disabled}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => runEntry(entry)}
                  className={`w-full px-4 py-2 flex items-center justify-between gap-3 text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                    isSelected ? 'bg-[#EDF2FA] text-[#0B57D0]' : 'text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-medium truncate">{entry.label}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {entry.group}
                      {entry.disabled && entry.disabledReason ? ` · ${entry.disabledReason}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {entry.shortcut && (
                      <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                        {entry.shortcut}
                      </span>
                    )}
                    {isSelected && !entry.disabled && (
                      <CornerDownLeft className="w-3.5 h-3.5 text-[#0B57D0]" />
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
          <span>Use ↑/↓ to navigate, Enter to run, Esc to close</span>
          <span className="font-mono">Ctrl+K / Alt+/</span>
        </div>
      </div>
    </div>
  );
}
