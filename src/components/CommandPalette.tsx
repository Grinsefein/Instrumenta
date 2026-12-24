import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, CornerDownLeft, X, Check } from 'lucide-react';
import {
  formatShortcut,
  fuzzyScore,
  type ResolvedCommand,
} from '../lib/actions/actionRegistry';

interface CommandPaletteProps {
  open: boolean;
  commands: ResolvedCommand[];
  onClose: () => void;
  onRestoreFocus?: () => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function CommandPalette({
  open,
  commands,
  onClose,
  onRestoreFocus,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return commands.slice(0, 50);
    const scored: { cmd: ResolvedCommand; score: number }[] = [];
    for (const cmd of commands) {
      const labelScore = fuzzyScore(q, cmd.label);
      const pathScore = fuzzyScore(q, `${cmd.pathLabel} ${cmd.label}`);
      const shortcutScore = cmd.shortcut ? fuzzyScore(q, cmd.shortcut) : -1;
      const best = Math.max(
        labelScore >= 0 ? labelScore + 40 : -1,
        pathScore,
        shortcutScore >= 0 ? shortcutScore - 10 : -1,
      );
      if (best >= 0) scored.push({ cmd, score: best });
    }
    scored.sort((a, b) => {
      if (a.cmd.disabled !== b.cmd.disabled) return a.cmd.disabled ? 1 : -1;
      return b.score - a.score;
    });
    return scored.slice(0, 50).map((s) => s.cmd);
  }, [commands, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIdx(0);
    const raf = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const activeEl = listRef.current?.querySelector<HTMLElement>(`[data-cmd-idx="${activeIdx}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open]);

  if (!open) return null;

  const closeAndRestore = () => {
    onClose();
    window.requestAnimationFrame(() => onRestoreFocus?.());
  };

  const runEntry = (entry: ResolvedCommand | undefined) => {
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
      className="no-print fixed inset-0 z-[110] flex items-start justify-center pt-[12vh] bg-slate-900/35 backdrop-blur-[1px] px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeAndRestore();
      }}
    >
      <div
        ref={dialogRef}
        className="w-full max-w-xl bg-white rounded-[20px] border border-[#DCE2EA] shadow-[0_20px_60px_rgba(15,23,42,0.22)] overflow-hidden animate-m3-pop"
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
                e.stopPropagation();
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
            className="p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div ref={listRef} role="listbox" className="max-h-[380px] overflow-y-auto thin-scrollbar py-1.5">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-slate-500">
              No matching menu commands for “{query}”.
            </div>
          ) : (
            filtered.map((entry, idx) => {
              const isSelected = idx === activeIdx;
              const Icon = entry.icon;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={entry.disabled}
                  data-cmd-idx={idx}
                  disabled={entry.disabled}
                  title={entry.disabled ? entry.disabledReason : undefined}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => runEntry(entry)}
                  className={`w-full px-4 py-2 flex items-center justify-between gap-3 text-left transition-colors disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer ${
                    isSelected ? 'bg-[#EDF2FA] text-[#0B57D0]' : 'text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span className="w-4 h-4 shrink-0 flex items-center justify-center text-slate-400">
                      {entry.checked ? (
                        <Check className="w-3.5 h-3.5 text-[#0B57D0]" />
                      ) : Icon ? (
                        <Icon className="w-3.5 h-3.5" />
                      ) : null}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-medium truncate">{entry.label}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {entry.pathLabel}
                        {entry.disabled && entry.disabledReason ? ` · ${entry.disabledReason}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {entry.shortcut && (
                      <span className="text-[11px] font-mono text-slate-600 bg-slate-100 border border-slate-200/80 px-1.5 py-0.5 rounded">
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
          <span className="font-mono">
            {formatShortcut('Mod+K')} / {formatShortcut('Alt+/')}
          </span>
        </div>
      </div>
    </div>
  );
}
