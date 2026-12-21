import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, Plus, Search, X } from 'lucide-react';
import type { TemplateCategory, TemplateItem } from '../lib/types';
import { WORKSPACE_TEMPLATES } from '../lib/templates';
import { KindGlyph, kindLabel } from './AppIcons';

interface TemplateGalleryModalProps {
  isOpen: boolean;
  initialCategory?: TemplateCategory;
  busyId?: string | null;
  onClose: () => void;
  onSelect: (template: TemplateItem) => Promise<void> | void;
}

const CATEGORY_TABS: { key: TemplateCategory; label: string }[] = [
  { key: 'all', label: 'All templates' },
  { key: 'resume', label: 'Resumes' },
  { key: 'finance', label: 'Financial budgets' },
  { key: 'deck', label: 'Pitch decks' },
  { key: 'planning', label: 'Planning & ops' },
  { key: 'blank', label: 'Blank starters' },
];

export function TemplatePreview({ template, size = 'card' }: { template: TemplateItem; size?: 'card' | 'detail' }) {
  const isDetail = size === 'detail';
  const frameClass = isDetail
    ? 'w-full aspect-[16/10] rounded-lg border border-slate-200 overflow-hidden'
    : 'w-full aspect-[16/10] rounded-md border border-slate-200/80 overflow-hidden';

  switch (template.previewVariant) {
    case 'resume':
      return (
        <div className={`${frameClass} bg-[#F8FAFC] p-3 flex justify-center`}>
          <div className="w-[74%] h-full bg-white border border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)] px-3 py-2.5 flex flex-col gap-1.5 overflow-hidden">
            <div className="border-b border-slate-200 pb-1.5">
              <div className="text-[8px] font-bold tracking-tight text-slate-900 leading-none">
                {isDetail ? 'PAUL RHEINERT' : 'EXECUTIVE RESUME'}
              </div>
              <div className="text-[6px] text-slate-500 mt-0.5 leading-none">
                {isDetail ? 'Staff Software Engineer · San Francisco, CA' : 'Leadership · Engineering · Product'}
              </div>
            </div>
            <div className="space-y-1 pt-0.5">
              <div className="h-[3px] w-10 bg-blue-600/80 rounded-full" />
              <div className="h-[2.5px] w-full bg-slate-200 rounded-full" />
              <div className="h-[2.5px] w-[88%] bg-slate-200 rounded-full" />
            </div>
            <div className="space-y-1 pt-1">
              <div className="h-[3px] w-12 bg-slate-800 rounded-full" />
              <div className="flex items-center justify-between gap-2">
                <div className="h-[2.5px] w-[58%] bg-slate-300 rounded-full" />
                <div className="h-[2px] w-8 bg-slate-200 rounded-full" />
              </div>
              <div className="h-[2px] w-[92%] bg-slate-200 rounded-full" />
              <div className="h-[2px] w-[78%] bg-slate-200 rounded-full" />
            </div>
            <div className="mt-auto grid grid-cols-3 gap-1 pt-1 border-t border-slate-100">
              <div className="h-2.5 rounded-[2px] bg-slate-100" />
              <div className="h-2.5 rounded-[2px] bg-slate-100" />
              <div className="h-2.5 rounded-[2px] bg-slate-100" />
            </div>
          </div>
        </div>
      );

    case 'resume-modern':
      return (
        <div className={`${frameClass} bg-[#F8FAFC] p-3 flex justify-center`}>
          <div className="w-[74%] h-full bg-white border border-slate-200 flex overflow-hidden">
            <div className="w-[30%] bg-slate-900 p-2 flex flex-col gap-1.5">
              <div className="w-4 h-4 rounded-full bg-blue-400/90" />
              <div className="h-[2.5px] w-full bg-white/75 rounded-full" />
              <div className="h-[2px] w-3/4 bg-white/35 rounded-full" />
              <div className="mt-auto space-y-1">
                <div className="h-[2px] w-full bg-white/25 rounded-full" />
                <div className="h-[2px] w-4/5 bg-white/25 rounded-full" />
                <div className="h-[2px] w-2/3 bg-white/25 rounded-full" />
              </div>
            </div>
            <div className="flex-1 p-2.5 flex flex-col gap-1.5">
              <div className="h-[3.5px] w-14 bg-slate-900 rounded-full" />
              <div className="h-[2px] w-full bg-slate-200 rounded-full" />
              <div className="h-[2px] w-5/6 bg-slate-200 rounded-full" />
              <div className="grid grid-cols-2 gap-1 mt-1">
                <div className="h-6 rounded-[2px] bg-slate-100 border border-slate-200/70 p-1">
                  <div className="h-[2px] w-6 bg-blue-600/70 rounded-full mb-1" />
                  <div className="h-[2px] w-full bg-slate-300 rounded-full" />
                </div>
                <div className="h-6 rounded-[2px] bg-slate-100 border border-slate-200/70 p-1">
                  <div className="h-[2px] w-6 bg-blue-600/70 rounded-full mb-1" />
                  <div className="h-[2px] w-full bg-slate-300 rounded-full" />
                </div>
              </div>
              <div className="mt-auto space-y-1">
                <div className="h-[2px] w-full bg-slate-200 rounded-full" />
                <div className="h-[2px] w-4/5 bg-slate-200 rounded-full" />
              </div>
            </div>
          </div>
        </div>
      );

    case 'budget':
      return (
        <div className={`${frameClass} p-3 flex flex-col justify-between bg-white`}>
          <div className="flex items-center justify-between">
            <span className="text-[7px] font-semibold text-emerald-700 tracking-wide uppercase">Q4 Budget Variance</span>
            <span className="text-[6.5px] font-mono text-slate-500">SUM · IFERROR</span>
          </div>
          <div className="border border-slate-200 rounded-[3px] overflow-hidden text-[6px] font-mono">
            <div className="grid grid-cols-4 bg-slate-100 border-b border-slate-200 px-1.5 py-0.5 font-semibold text-slate-700">
              <span>Dept</span>
              <span className="text-right">Plan</span>
              <span className="text-right">Actual</span>
              <span className="text-right">Var</span>
            </div>
            {[
              ['Eng', '$185k', '$172k', '+$13k'],
              ['Cloud', '$42k', '$47k', '-$5k'],
              ['Design', '$58k', '$51k', '+$7k'],
            ].map(([name, plan, act, variance], idx) => (
              <div
                key={name}
                className={`grid grid-cols-4 px-1.5 py-0.5 ${idx < 2 ? 'border-b border-slate-100' : ''} ${
                  variance.startsWith('-') ? 'bg-red-50/70 text-red-800' : 'text-slate-700'
                }`}
              >
                <span className="font-sans">{name}</span>
                <span className="text-right">{plan}</span>
                <span className="text-right">{act}</span>
                <span className="text-right font-semibold">{variance}</span>
              </div>
            ))}
          </div>
          <div className="flex items-end gap-1 h-6 pt-1">
            {[78, 36, 48, 28, 32, 42].map((h, i) => (
              <div
                key={i}
                style={{ height: `${h}%` }}
                className={`flex-1 rounded-t-[2px] ${i === 1 ? 'bg-amber-500' : 'bg-emerald-600/85'}`}
              />
            ))}
          </div>
        </div>
      );

    case 'pnl':
      return (
        <div className={`${frameClass} p-3 flex flex-col justify-between bg-white`}>
          <div className="flex items-center justify-between">
            <span className="text-[7px] font-semibold text-slate-800 tracking-wide uppercase">Annual P&amp;L</span>
            <span className="text-[6.5px] font-mono text-emerald-700 font-semibold">Margin 78%</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5 items-end flex-1 py-1.5">
            {[
              { q: 'Q1', rev: 46, noi: 18 },
              { q: 'Q2', rev: 60, noi: 26 },
              { q: 'Q3', rev: 74, noi: 38 },
              { q: 'Q4', rev: 94, noi: 52 },
            ].map((bar) => (
              <div key={bar.q} className="h-full flex flex-col justify-end gap-0.5">
                <div className="w-full flex items-end gap-0.5 flex-1">
                  <div style={{ height: `${bar.rev}%` }} className="flex-1 rounded-t-[2px] bg-emerald-600" />
                  <div style={{ height: `${bar.noi}%` }} className="flex-1 rounded-t-[2px] bg-slate-800" />
                </div>
                <span className="text-[6px] font-mono text-slate-500 text-center">{bar.q}</span>
              </div>
            ))}
          </div>
          <div className="border-t border-slate-200 pt-1 flex items-center justify-between text-[6px] font-mono text-slate-600">
            <span>FY Rev: $1.45M</span>
            <span className="text-emerald-700 font-semibold">NOI: +$268k</span>
          </div>
        </div>
      );

    case 'personal':
      return (
        <div className={`${frameClass} p-3 flex items-center gap-3 bg-white`}>
          <svg viewBox="0 0 64 64" className="w-16 h-16 shrink-0" aria-hidden="true">
            <circle cx="32" cy="32" r="22" fill="none" stroke="#E2E8F0" strokeWidth="10" />
            <circle cx="32" cy="32" r="22" fill="none" stroke="#0F9D58" strokeWidth="10" strokeDasharray="52 140" strokeDashoffset="0" />
            <circle cx="32" cy="32" r="22" fill="none" stroke="#1A73E8" strokeWidth="10" strokeDasharray="34 140" strokeDashoffset="-52" />
            <circle cx="32" cy="32" r="22" fill="none" stroke="#E37400" strokeWidth="10" strokeDasharray="24 140" strokeDashoffset="-86" />
          </svg>
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="text-[7px] font-semibold uppercase tracking-wide text-slate-700">Monthly Split</div>
            <div className="space-y-1 text-[6.5px] text-slate-600">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />Housing</span>
                <span className="font-mono">$2,200</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-blue-600" />Savings</span>
                <span className="font-mono">$1,800</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-amber-600" />Living</span>
                <span className="font-mono">$1,295</span>
              </div>
            </div>
          </div>
        </div>
      );

    case 'series-a':
      return (
        <div className={`${frameClass} bg-[#0F172A] border-slate-800 relative p-3.5 flex flex-col justify-between overflow-hidden`}>
          <img
            src="/src/assets/images/slide_cover_architecture_1797803909540.jpg"
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none"
          />
          <div className="absolute inset-0 bg-gradient-to-tr from-[#0F172A] via-[#0F172A]/80 to-[#0F172A]/40 pointer-events-none" />
          <div className="relative z-10 flex items-center justify-between">
            <div className="w-8 h-1 rounded-full bg-amber-400" />
            <span className="text-[6px] font-mono text-slate-300 tracking-wider uppercase">6 slides</span>
          </div>
          <div className="relative z-10 space-y-1">
            <div className="text-[6px] font-semibold tracking-widest text-amber-300 uppercase">Series A Deck</div>
            <div className={`${isDetail ? 'text-[15px]' : 'text-[11px]'} font-display font-bold text-white leading-tight`}>
              The local-first<br />office suite
            </div>
          </div>
          <div className="relative z-10 flex items-center justify-between text-[6px] text-slate-300">
            <span>Problem · Traction · Ask</span>
            <span className="font-mono text-white font-semibold">$18M</span>
          </div>
        </div>
      );

    case 'overview':
      return (
        <div className={`${frameClass} bg-[#112240] border-slate-800 relative p-3.5 flex flex-col justify-between overflow-hidden`}>
          <img
            src="/src/assets/images/slide_cover_architecture_1797803909540.jpg"
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none"
          />
          <div className="absolute inset-0 bg-gradient-to-tr from-[#112240] via-[#112240]/80 to-[#112240]/35 pointer-events-none" />
          <div className="relative z-10 w-8 h-1 rounded-full bg-sky-400" />
          <div className="relative z-10">
            <div className={`${isDetail ? 'text-[14px]' : 'text-[10.5px]'} font-display font-bold text-white leading-tight`}>
              Workdesk Architecture
            </div>
            <div className="text-[6.5px] text-slate-300 mt-1">Docs, Sheets &amp; Slides</div>
          </div>
        </div>
      );

    case 'proposal':
      return (
        <div className={`${frameClass} bg-[#FAF8F5] border-stone-200 p-3.5 flex flex-col justify-between`}>
          <div className="flex items-center justify-between">
            <div className="w-7 h-1 rounded-full bg-[#C2591A]" />
            <span className="text-[6px] font-mono text-stone-500">Warm Paper</span>
          </div>
          <div className="space-y-1">
            <div className={`${isDetail ? 'text-[14px]' : 'text-[10.5px]'} font-serif font-bold text-stone-900 leading-tight`}>
              Client Workspace<br />Proposal
            </div>
            <div className="text-[6px] text-stone-500">Scope · Timeline · Investment</div>
          </div>
          <div className="grid grid-cols-3 gap-1">
            <div className="h-2 rounded-[2px] bg-[#EFE9DF]" />
            <div className="h-2 rounded-[2px] bg-[#EFE9DF]" />
            <div className="h-2 rounded-[2px] bg-[#C2591A]/80" />
          </div>
        </div>
      );

    case 'review':
      return (
        <div className={`${frameClass} bg-[#0F172A] border-slate-800 p-3.5 flex flex-col justify-between`}>
          <div className="flex items-center justify-between">
            <div className="w-7 h-1 rounded-full bg-sky-400" />
            <span className="text-[6px] font-mono text-slate-400">QBR</span>
          </div>
          <div>
            <div className={`${isDetail ? 'text-[14px]' : 'text-[10.5px]'} font-display font-bold text-white leading-tight`}>
              Quarterly Review
            </div>
            <div className="grid grid-cols-2 gap-1.5 mt-2">
              <div className="h-6 rounded-[3px] bg-slate-800 border border-slate-700" />
              <div className="h-6 rounded-[3px] bg-slate-800 border border-slate-700" />
            </div>
          </div>
        </div>
      );

    case 'brief':
      return (
        <div className={`${frameClass} bg-[#F8FAFC] p-3 flex justify-center`}>
          <div className="w-[74%] h-full bg-white border border-slate-200 overflow-hidden flex flex-col">
            <img
              src="/src/assets/images/doc_banner_workspace_1797803909500.jpg"
              alt=""
              className="w-full h-8 object-cover"
            />
            <div className="p-2 space-y-1 flex-1">
              <div className="h-[3.5px] w-16 bg-slate-900 rounded-full" />
              <div className="h-[2px] w-full bg-slate-200 rounded-full" />
              <div className="h-[2px] w-4/5 bg-slate-200 rounded-full" />
              <div className="pt-1 space-y-1">
                <div className="flex items-center gap-1">
                  <div className="w-2 h-2 rounded-[2px] bg-blue-600" />
                  <div className="h-[2px] w-14 bg-slate-300 rounded-full" />
                </div>
                <div className="flex items-center gap-1">
                  <div className="w-2 h-2 rounded-[2px] border border-slate-300" />
                  <div className="h-[2px] w-12 bg-slate-300 rounded-full" />
                </div>
              </div>
            </div>
          </div>
        </div>
      );

    case 'notes':
    case 'spec':
      return (
        <div className={`${frameClass} bg-[#F8FAFC] p-3 flex justify-center`}>
          <div className="w-[74%] h-full bg-white border border-slate-200 p-2.5 flex flex-col gap-1.5">
            <div className="h-[3.5px] w-14 bg-slate-900 rounded-full" />
            {template.previewVariant === 'spec' ? (
              <div className="rounded-[2px] bg-slate-900 p-1.5 space-y-1 my-0.5">
                <div className="h-[2px] w-4/5 bg-sky-300/80 rounded-full" />
                <div className="h-[2px] w-3/5 bg-slate-400 rounded-full" />
              </div>
            ) : (
              <div className="space-y-1 my-0.5">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <div className={`w-2 h-2 rounded-[2px] ${i === 0 ? 'bg-blue-600' : 'border border-slate-300'}`} />
                    <div className="h-[2px] flex-1 bg-slate-200 rounded-full" />
                  </div>
                ))}
              </div>
            )}
            <div className="h-[2px] w-full bg-slate-200 rounded-full mt-auto" />
            <div className="h-[2px] w-2/3 bg-slate-200 rounded-full" />
          </div>
        </div>
      );

    case 'pipeline':
    case 'schedule':
      return (
        <div className={`${frameClass} bg-white p-3 flex flex-col justify-between`}>
          <div className="text-[7px] font-semibold uppercase tracking-wide text-slate-700">
            {template.previewVariant === 'pipeline' ? 'Weighted ARR Pipeline' : 'Sprint Schedule'}
          </div>
          <div className="space-y-1.5">
            {[
              { label: template.previewVariant === 'pipeline' ? 'Acme' : 'Sync', pct: 86, color: 'bg-emerald-600' },
              { label: template.previewVariant === 'pipeline' ? 'North' : 'Grid', pct: 62, color: 'bg-blue-600' },
              { label: template.previewVariant === 'pipeline' ? 'Helix' : 'Deck', pct: 40, color: 'bg-amber-500' },
            ].map((row) => (
              <div key={row.label} className="flex items-center gap-1.5 text-[6px]">
                <span className="w-7 text-slate-500 truncate">{row.label}</span>
                <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div style={{ width: `${row.pct}%` }} className={`h-full ${row.color} rounded-full`} />
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-slate-100 pt-1 text-[6px] font-mono text-slate-500 flex justify-between">
            <span>{template.previewVariant === 'pipeline' ? 'SUMIF segment' : 'AVG progress'}</span>
            <span className="text-slate-800 font-semibold">{template.previewVariant === 'pipeline' ? '$382k' : '65%'}</span>
          </div>
        </div>
      );

    case 'blank':
    default:
      return (
        <div className={`${frameClass} bg-[#F6F8FA] flex flex-col items-center justify-center gap-1.5`}>
          <Plus className="w-6 h-6 text-slate-400" />
          <span className="text-[10px] font-medium text-slate-500">{kindLabel(template.kind)}</span>
        </div>
      );
  }
}

export function TemplateGalleryModal({
  isOpen,
  initialCategory = 'all',
  busyId = null,
  onClose,
  onSelect,
}: TemplateGalleryModalProps) {
  const [category, setCategory] = useState<TemplateCategory>(initialCategory);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>('doc-resume');
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setCategory(initialCategory);
    setSearch('');
    const fallback =
      initialCategory === 'finance'
        ? 'sheet-budget'
        : initialCategory === 'deck'
          ? 'slide-series-a'
          : initialCategory === 'planning'
            ? 'doc-brief'
            : initialCategory === 'blank'
              ? 'doc-blank'
              : 'doc-resume';
    setSelectedId(fallback);
    const t = setTimeout(() => searchRef.current?.focus(), 40);
    return () => clearTimeout(t);
  }, [isOpen, initialCategory]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return WORKSPACE_TEMPLATES.filter((tpl) => {
      if (category !== 'all' && tpl.category !== category) return false;
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.subtitle.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q) ||
        tpl.highlights.some((h) => h.toLowerCase().includes(q)) ||
        kindLabel(tpl.kind).toLowerCase().includes(q)
      );
    });
  }, [category, search]);

  const selectedTemplate = useMemo(() => {
    return (
      filteredTemplates.find((t) => t.id === selectedId) ??
      filteredTemplates[0] ??
      null
    );
  }, [filteredTemplates, selectedId]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="template-gallery-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl h-[min(86vh,780px)] bg-white rounded-xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0 bg-white">
          <div className="min-w-0">
            <h2 id="template-gallery-title" className="font-display text-lg font-semibold text-slate-900 leading-tight">
              Template gallery
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Start with a professionally structured resume, financial budget, or pitch deck.
            </p>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchRef}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search resumes, budgets, decks..."
                aria-label="Search templates"
                className="w-full h-9 pl-9 pr-3 text-sm bg-slate-100/80 border border-transparent focus:border-blue-500 focus:bg-white rounded-lg outline-none transition-colors"
              />
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close template gallery"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="px-5 py-2.5 border-b border-slate-200 bg-[#F8FAFC] flex items-center gap-1.5 overflow-x-auto thin-scrollbar shrink-0">
          {CATEGORY_TABS.map((tab) => {
            const active = category === tab.key;
            const count =
              tab.key === 'all'
                ? WORKSPACE_TEMPLATES.length
                : WORKSPACE_TEMPLATES.filter((t) => t.category === tab.key).length;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setCategory(tab.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900 border border-transparent hover:border-slate-200'
                }`}
              >
                <span>{tab.label}</span>
                <span className={`tabular-nums text-[11px] ${active ? 'text-slate-300' : 'text-slate-400'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Body: Grid + Right Preview Pane */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <div className="flex-1 overflow-y-auto thin-scrollbar p-5 bg-[#F6F8FA]">
            {filteredTemplates.length === 0 ? (
              <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center gap-2">
                <p className="text-sm font-medium text-slate-800">No templates match “{search}”.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setCategory('all');
                  }}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredTemplates.map((tpl) => {
                  const selected = selectedTemplate?.id === tpl.id;
                  const isBusy = busyId === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedId(tpl.id)}
                      onDoubleClick={() => {
                        if (!busyId) onSelect(tpl);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedId(tpl.id);
                        }
                      }}
                      className={`group text-left bg-white rounded-lg border p-2.5 transition-colors cursor-pointer flex flex-col gap-2.5 ${
                        selected
                          ? 'border-slate-900 ring-1 ring-slate-900'
                          : 'border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      <TemplatePreview template={tpl} size="card" />

                      <div className="px-0.5 flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-slate-900 truncate">{tpl.name}</div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">{tpl.subtitle}</div>
                        </div>
                        <KindGlyph kind={tpl.kind} className="w-5 h-5 shrink-0 mt-0.5" />
                      </div>

                      {/* Mobile/tablet quick create button */}
                      <div className="lg:hidden px-0.5 pt-1 border-t border-slate-100">
                        <button
                          type="button"
                          disabled={Boolean(busyId)}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelect(tpl);
                          }}
                          className="w-full py-1.5 rounded-md text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
                        >
                          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                          <span>{isBusy ? 'Creating…' : 'Use template'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Detail Pane */}
          {selectedTemplate && (
            <aside className="hidden lg:flex flex-col w-[332px] shrink-0 bg-white border-l border-slate-200 p-5 overflow-y-auto thin-scrollbar">
              <TemplatePreview template={selectedTemplate} size="detail" />

              <div className="mt-4 flex items-center gap-2 text-xs text-slate-500 min-w-0">
                <KindGlyph kind={selectedTemplate.kind} className="w-4 h-4 shrink-0" />
                <span className="font-medium text-slate-700 whitespace-nowrap shrink-0">{kindLabel(selectedTemplate.kind)}</span>
                <span aria-hidden="true" className="shrink-0">·</span>
                <span className="truncate">{selectedTemplate.metaSummary}</span>
              </div>

              <h3 className="mt-2 font-display text-lg font-semibold text-slate-900 leading-snug">
                {selectedTemplate.name}
              </h3>

              <p className="mt-2 text-[13px] text-slate-600 leading-relaxed">
                {selectedTemplate.description}
              </p>

              <div className="mt-5 pt-4 border-t border-slate-100">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-2.5">
                  What&apos;s included
                </div>
                <ul className="space-y-2">
                  {selectedTemplate.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-[13px] text-slate-700 leading-snug">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-auto pt-6 space-y-2">
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={() => onSelect(selectedTemplate)}
                  className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {busyId === selectedTemplate.id ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Creating file…</span>
                    </>
                  ) : (
                    <span>Use template</span>
                  )}
                </button>
                <p className="text-[11px] text-slate-400 text-center">
                  Double-click any card to create immediately
                </p>
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
