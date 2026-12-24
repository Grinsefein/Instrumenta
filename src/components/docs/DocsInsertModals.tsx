import { useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { ModalFrame } from '../shared/ModalFrame';
import { bibtexEntryToCsl, formatCitation, parseBibtex, type CslItem } from '../../lib/docs/bibtex';

const EQUATION_SYMBOLS = ['α', 'β', 'γ', 'δ', 'θ', 'λ', 'μ', 'π', 'Σ', '∫', '√', '∞', '≤', '≥', '≠', '·', '÷', '×', '→', '²', '³', '−'];

export function EquationModal({
  open,
  initialLatex,
  onClose,
  onSave,
}: {
  open: boolean;
  initialLatex: string;
  onClose: () => void;
  onSave: (latex: string) => void;
}) {
  const [latex, setLatex] = useState(initialLatex);
  const [preview, setPreview] = useState(initialLatex);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (open) {
      setLatex(initialLatex);
      setPreview(initialLatex);
    }
  }, [open, initialLatex]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      try {
        const dynamicImport = new Function('s', 'return import(s)') as (s: string) => Promise<unknown>;
        const mod = (await dynamicImport('katex')) as { default?: { render: (tex: string, el: Element, opts: object) => void } } | null;
        const katex = mod?.default;
        const el = document.getElementById('wd-equation-preview');
        if (!cancelled && el && katex) {
          katex.render(latex, el, { throwOnError: false, displayMode: true });
          setPreview('');
          return;
        }
      } catch {
        // fall back to plain text preview
      }
      if (!cancelled) setPreview(latex);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, latex]);

  if (!open) return null;

  const insertSymbol = (symbol: string) => {
    const el = inputRef.current;
    if (!el) {
      setLatex((v) => v + symbol);
      return;
    }
    const start = el.selectionStart ?? latex.length;
    const end = el.selectionEnd ?? latex.length;
    const next = latex.slice(0, start) + symbol + latex.slice(end);
    setLatex(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + symbol.length, start + symbol.length);
    });
  };

  return (
    <ModalFrame title="Equation" subtitle="LaTeX equation (rendered with KaTeX when available)" onClose={onClose} maxWidth="max-w-lg">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1">
          {EQUATION_SYMBOLS.map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() => insertSymbol(sym)}
              className="min-w-8 h-8 px-1.5 rounded-lg border border-[#DADCE0] text-sm hover:bg-[#F0F4F9] cursor-pointer"
            >
              {sym}
            </button>
          ))}
          <button
            type="button"
            onClick={() => insertSymbol('\\frac{a}{b}')}
            className="h-8 px-2 rounded-lg border border-[#DADCE0] text-xs font-mono hover:bg-[#F0F4F9] cursor-pointer"
          >
            a/b fraction
          </button>
        </div>
        <textarea
          ref={inputRef}
          value={latex}
          onChange={(e) => setLatex(e.target.value)}
          rows={3}
          aria-label="LaTeX"
          placeholder="x^2 + y^2 = z^2"
          className="w-full px-3 py-2 rounded-lg border border-[#DADCE0] text-sm font-mono outline-none focus:border-[#0B57D0]"
        />
        <div className="rounded-xl bg-[#F8FAFD] border border-[#E8EAED] p-4 min-h-16 flex items-center justify-center">
          <div id="wd-equation-preview" className="text-center" />
          {preview && <span className="font-serif italic text-lg text-[#202124]">{preview}</span>}
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 h-9 rounded-full border border-[#DADCE0] text-[13px] font-medium cursor-pointer">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave(latex.trim())}
            disabled={!latex.trim()}
            className="px-4 h-9 rounded-full bg-[#0B57D0] text-white text-[13px] font-medium disabled:opacity-40 cursor-pointer"
          >
            Insert equation
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

export function CitationModal({
  open,
  onClose,
  onInsert,
}: {
  open: boolean;
  onClose: () => void;
  onInsert: (item: CslItem, rendered: string) => void;
}) {
  const [bibtex, setBibtex] = useState('');
  const [entries, setEntries] = useState<CslItem[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const parse = () => {
    setError(null);
    const parsed = parseBibtex(bibtex).map(bibtexEntryToCsl);
    if (parsed.length === 0) {
      setError('No BibTeX entries found. Paste an @article{...} entry.');
      setEntries([]);
      return;
    }
    setEntries(parsed);
    setSelectedId(parsed[0].id);
  };

  const selected = entries.find((e) => e.id === selectedId);

  return (
    <ModalFrame title="Insert citation" subtitle="Paste BibTeX; a CSL-style author-year citation is inserted and listed in the bibliography" onClose={onClose} maxWidth="max-w-lg">
      <div className="space-y-3">
        <textarea
          value={bibtex}
          onChange={(e) => setBibtex(e.target.value)}
          rows={6}
          aria-label="BibTeX"
          placeholder={'@article{doe2020,\n  author = {Doe, Jane},\n  title = {On Widgets},\n  year = {2020}\n}'}
          className="w-full px-3 py-2 rounded-lg border border-[#DADCE0] text-xs font-mono outline-none focus:border-[#0B57D0]"
        />
        <div className="flex items-center gap-2">
          <button type="button" onClick={parse} className="px-3.5 h-8 rounded-full border border-[#DADCE0] text-[12px] font-medium text-[#0B57D0] hover:bg-[#F0F4F9] cursor-pointer">
            Parse BibTeX
          </button>
          {entries.length > 0 && <span className="text-[11px] text-[#5F6368]">{entries.length} entr{entries.length === 1 ? 'y' : 'ies'}</span>}
        </div>
        {error && <p className="text-[12px] text-[#B3261E]">{error}</p>}
        {entries.length > 0 && (
          <div className="space-y-1.5 max-h-44 overflow-y-auto thin-scrollbar">
            {entries.map((entry) => (
              <label key={entry.id} className="flex items-start gap-2 px-3 py-2 rounded-lg border border-[#E8EAED] hover:bg-[#F8F9FA] cursor-pointer">
                <input type="radio" name="citation-entry" checked={selectedId === entry.id} onChange={() => setSelectedId(entry.id)} className="mt-0.5 accent-[#0B57D0]" />
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium text-[#202124] truncate">{entry.title ?? entry.id}</span>
                  <span className="block text-[11px] text-[#5F6368]">{formatCitation(entry)}</span>
                </span>
              </label>
            ))}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 h-9 rounded-full border border-[#DADCE0] text-[13px] font-medium cursor-pointer">
            Cancel
          </button>
          <button
            type="button"
            disabled={!selected}
            onClick={() => selected && onInsert(selected, formatCitation(selected))}
            className="px-4 h-9 rounded-full bg-[#0B57D0] text-white text-[13px] font-medium disabled:opacity-40 cursor-pointer"
          >
            Insert citation
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

export interface BookmarkEntry {
  name: string;
  pos: number;
}

export function BookmarkModal({
  open,
  bookmarks,
  onClose,
  onInsert,
  onJump,
  onDelete,
}: {
  open: boolean;
  bookmarks: BookmarkEntry[];
  onClose: () => void;
  onInsert: (name: string) => void;
  onJump: (pos: number) => void;
  onDelete: (pos: number) => void;
}) {
  const [name, setName] = useState('');
  if (!open) return null;
  return (
    <ModalFrame title="Bookmarks" subtitle="Named anchors you can jump to from the outline of linked objects" onClose={onClose} maxWidth="max-w-md">
      <div className="space-y-3">
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = name.trim();
            if (!trimmed) return;
            onInsert(trimmed);
            setName('');
          }}
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Bookmark name"
            aria-label="Bookmark name"
            className="flex-1 h-9 px-3 rounded-lg border border-[#DADCE0] text-[13px] outline-none focus:border-[#0B57D0]"
          />
          <button type="submit" disabled={!name.trim()} className="px-3.5 h-9 rounded-full bg-[#0B57D0] text-white text-[13px] font-medium disabled:opacity-40 cursor-pointer shrink-0">
            Insert at caret
          </button>
        </form>
        {bookmarks.length === 0 ? (
          <p className="text-[13px] text-[#5F6368]">No bookmarks yet. Place the caret and insert one above.</p>
        ) : (
          <div className="space-y-1 max-h-56 overflow-y-auto thin-scrollbar">
            {bookmarks.map((b) => (
              <div key={`${b.name}-${b.pos}`} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-[#F1F3F4]">
                <button type="button" onClick={() => onJump(b.pos)} className="flex-1 text-left text-[13px] font-medium text-[#202124] cursor-pointer truncate">
                  ⚑ {b.name}
                </button>
                <button type="button" onClick={() => onDelete(b.pos)} aria-label={`Delete bookmark ${b.name}`} className="text-[11px] font-medium text-[#B3261E] hover:underline cursor-pointer shrink-0">
                  Delete
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </ModalFrame>
  );
}

export function DropdownPillModal({
  open,
  onClose,
  onInsert,
}: {
  open: boolean;
  onClose: () => void;
  onInsert: (options: string[]) => void;
}) {
  const [value, setValue] = useState('Yes, No, Maybe');
  if (!open) return null;
  const options = value.split(',').map((o) => o.trim()).filter(Boolean);
  return (
    <ModalFrame title="Insert dropdown" subtitle="Comma-separated choices; click the pill in the document to cycle values" onClose={onClose} maxWidth="max-w-md">
      <div className="space-y-3">
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label="Dropdown options"
          placeholder="Yes, No, Maybe"
          className="w-full h-10 px-3 rounded-lg border border-[#DADCE0] text-sm outline-none focus:border-[#0B57D0]"
        />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 h-9 rounded-full border border-[#DADCE0] text-[13px] font-medium cursor-pointer">
            Cancel
          </button>
          <button
            type="button"
            disabled={options.length === 0}
            onClick={() => onInsert(options)}
            className="px-4 h-9 rounded-full bg-[#0B57D0] text-white text-[13px] font-medium disabled:opacity-40 cursor-pointer"
          >
            Insert dropdown
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

const TRANSLATE_LANGUAGES = [
  ['de', 'Deutsch'],
  ['en', 'English'],
  ['es', 'Español'],
  ['fr', 'Français'],
  ['it', 'Italiano'],
  ['pt', 'Português'],
  ['nl', 'Nederlands'],
] as const;

export function TranslateModal({
  open,
  endpoint,
  onClose,
  onRun,
  onOpenResult,
}: {
  open: boolean;
  endpoint: string;
  onClose: () => void;
  onRun: (targetLang: string) => Promise<{ id: string; title: string } | null>;
  onOpenResult: (id: string) => void;
}) {
  const [lang, setLang] = useState('de');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ id: string; title: string } | null>(null);

  if (!open) return null;

  const run = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const created = await onRun(lang);
      if (created) setResult(created);
      else setError('Translation failed. Check the translation endpoint in Preferences.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Translation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame title="Translate document" subtitle="Creates a translated copy via your LibreTranslate endpoint (Preferences)" onClose={onClose} maxWidth="max-w-md">
      <div className="space-y-3">
        <p className="text-[12px] text-[#5F6368]">
          Endpoint: <span className="font-mono break-all">{endpoint}</span>
        </p>
        <label className="block">
          <span className="text-xs font-semibold text-[#444746] block mb-1.5">Target language</span>
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            disabled={busy}
            className="w-full h-10 px-3 rounded-lg border border-[#DADCE0] text-sm bg-white outline-none focus:border-[#0B57D0]"
          >
            {TRANSLATE_LANGUAGES.map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {error && <p className="text-[13px] text-[#B3261E]">{error}</p>}
        {result && (
          <div className="rounded-xl border border-[#CEEAD6] bg-[#E6F4EA] p-3 flex items-center justify-between gap-3">
            <span className="text-[13px] text-[#0D5524] font-medium truncate">Created “{result.title}”</span>
            <button type="button" onClick={() => onOpenResult(result.id)} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#137333] hover:underline cursor-pointer shrink-0">
              <ExternalLink className="w-4 h-4" />
              <span>Open</span>
            </button>
          </div>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 h-9 rounded-full border border-[#DADCE0] text-[13px] font-medium cursor-pointer">
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run()}
            data-testid="translate-run-btn"
            className="px-4 h-9 rounded-full bg-[#0B57D0] text-white text-[13px] font-medium disabled:opacity-40 cursor-pointer"
          >
            {busy ? 'Translating…' : 'Create translated copy'}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}
