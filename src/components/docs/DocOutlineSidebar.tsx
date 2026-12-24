import { useEffect, useMemo, useState } from 'react';
import { ListTree, Search, X } from 'lucide-react';

export interface OutlineHeading {
  level: number;
  text: string;
  pos: number;
}

interface DocOutlineSidebarProps {
  open: boolean;
  title: string;
  emptyText: string;
  headings: OutlineHeading[];
  activePos: number | null;
  onJump: (pos: number) => void;
  onClose: () => void;
  headerSlot?: React.ReactNode;
}

export function DocOutlineSidebar({
  open,
  title,
  emptyText,
  headings,
  activePos,
  onJump,
  onClose,
  headerSlot,
}: DocOutlineSidebarProps) {
  const [filter, setFilter] = useState('');
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window === 'undefined' ? true : window.matchMedia('(min-width: 1024px)').matches
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = () => setIsDesktop(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return headings;
    return headings.filter((h) => h.text.toLowerCase().includes(q));
  }, [headings, filter]);

  if (!open) return null;

  const listContent = (
    <>
      <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-2.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <ListTree className="w-4 h-4 text-[#0B57D0] shrink-0" />
          <span className="text-[13px] font-semibold text-[#1F1F1F] truncate">{title}</span>
          <span className="text-[11px] font-medium text-[#5F6368] tabular-nums shrink-0">
            {headings.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close document outline"
          className="p-1.5 rounded-full text-[#5F6368] hover:bg-[#E8EEF6] hover:text-[#1F1F1F] transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {headerSlot}

      {headings.length >= 6 && (
        <div className="px-3 pb-2.5 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#5F6368] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter headings"
              aria-label="Filter headings"
              className="w-full h-8 pl-8 pr-7 rounded-full border border-[#DCE2EA] bg-white text-xs text-[#1F1F1F] outline-none focus:border-[#0B57D0] focus:ring-2 focus:ring-[#D3E3FD]"
            />
            {filter && (
              <button
                type="button"
                onClick={() => setFilter('')}
                aria-label="Clear filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#5F6368] hover:text-[#1F1F1F]"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto thin-scrollbar px-2.5 pb-4">
        {headings.length === 0 ? (
          <div className="px-2 py-4 space-y-1.5">
            <p className="text-xs font-medium text-[#444746]">{emptyText}</p>
            <p className="text-[11px] text-[#5F6368] leading-relaxed">
              Add Heading 1–3 from the toolbar or type <span className="font-mono text-[#1F1F1F]"># </span> to create jump links automatically.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <p className="px-2 py-4 text-xs text-[#5F6368]">No matching headings.</p>
        ) : (
          <nav aria-label="Document outline" className="space-y-0.5">
            {filtered.map((h, i) => {
              const isActive = activePos === h.pos;
              const indentPx = Math.max(0, Math.min(h.level - 1, 3)) * 12;
              return (
                <button
                  key={`${h.pos}-${i}`}
                  type="button"
                  data-testid="docs-outline-item"
                  aria-current={isActive ? 'location' : undefined}
                  onClick={() => onJump(h.pos)}
                  style={{ paddingLeft: `${10 + indentPx}px` }}
                  className={`group flex items-center gap-1.5 w-full text-left pr-2.5 py-2 lg:py-1.5 rounded-xl transition-colors ${
                    isActive
                      ? 'bg-[#D3E3FD] text-[#0B57D0] font-semibold'
                      : 'text-[#444746] hover:bg-[#EBF1FA] hover:text-[#1F1F1F]'
                  }`}
                >
                  <span
                    className={`truncate flex-1 ${
                      h.level === 1
                        ? 'text-[13px] font-medium'
                        : h.level === 2
                          ? 'text-[12.5px]'
                          : 'text-[12px]'
                    }`}
                  >
                    {h.text}
                  </span>
                  <span
                    className={`text-[10px] font-mono shrink-0 transition-opacity ${
                      isActive ? 'opacity-80 text-[#0B57D0]' : 'opacity-0 group-hover:opacity-60 text-[#5F6368]'
                    }`}
                  >
                    H{h.level}
                  </span>
                </button>
              );
            })}
          </nav>
        )}
      </div>
    </>
  );

  if (isDesktop) {
    return (
      <aside
        data-testid="docs-outline-sidebar"
        className="no-print flex flex-col w-60 shrink-0 bg-[#F8FAFD] border-r border-[#E1E3E1] overflow-hidden"
      >
        {listContent}
      </aside>
    );
  }

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end bg-[#1F1F1F]/35 backdrop-blur-[1px] animate-m3-scrim"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid="docs-outline-mobile-sheet"
        className="w-full max-h-[68vh] flex flex-col bg-[#F8FAFD] rounded-t-[28px] border-t border-[#DCE2EA] shadow-[0_-8px_32px_rgba(15,23,42,0.18)] overflow-hidden animate-m3-pop pb-[env(safe-area-inset-bottom)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-9 h-1 rounded-full bg-[#C4C7C5] mx-auto mt-2.5 shrink-0" />
        {listContent}
      </aside>
    </div>
  );
}
