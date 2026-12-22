import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Check,
  ClipboardList,
  FileText,
  Loader2,
  Plus,
  Presentation,
  RotateCcw,
  Search,
  Table2,
  X,
} from 'lucide-react';
import type { DocKind, TemplateCategory, TemplateItem } from '../lib/types';
import { WORKSPACE_TEMPLATES } from '../lib/templates';
import { KindGlyph, kindLabel } from './AppIcons';
import { useI18n } from '../lib/i18n';

interface TemplateGalleryModalProps {
  isOpen: boolean;
  initialCategory?: TemplateCategory;
  initialKind?: 'all' | DocKind;
  busyId?: string | null;
  onClose: () => void;
  onSelect: (template: TemplateItem, customTitle?: string) => Promise<void> | void;
}

const APP_ACCENT: Record<DocKind, { main: string; soft: string; ink: string }> = {
  doc: { main: '#0B57D0', soft: '#D3E3FD', ink: '#0842A0' },
  sheet: { main: '#137333', soft: '#CEEAD6', ink: '#0D5524' },
  slide: { main: '#C2591A', soft: '#FEEFC3', ink: '#8F3E0D' },
  form: { main: '#673AB7', soft: '#F0EBF8', ink: '#4A148C' },
};

const KIND_FILTERS: { key: 'all' | DocKind; label: string; icon?: typeof FileText }[] = [
  { key: 'all', label: 'All apps' },
  { key: 'doc', label: 'Docs', icon: FileText },
  { key: 'sheet', label: 'Sheets', icon: Table2 },
  { key: 'slide', label: 'Slides', icon: Presentation },
  { key: 'form', label: 'Forms', icon: ClipboardList },
];

const CATEGORY_TABS: { key: TemplateCategory; label: string }[] = [
  { key: 'all', label: 'All templates' },
  { key: 'resume', label: 'Resumes & letters' },
  { key: 'finance', label: 'Financial budgets' },
  { key: 'deck', label: 'Pitch decks' },
  { key: 'form', label: 'Forms & quizzes' },
  { key: 'planning', label: 'Planning & ops' },
  { key: 'blank', label: 'Blank starters' },
];

function defaultTitleForTemplate(tpl: TemplateItem): string {
  if (tpl.name.startsWith('Blank')) {
    return tpl.kind === 'doc'
      ? 'Untitled document'
      : tpl.kind === 'sheet'
        ? 'Untitled spreadsheet'
        : tpl.kind === 'form'
          ? 'Untitled form'
          : 'Untitled presentation';
  }
  return tpl.name;
}

function createActionLabel(kind: DocKind): string {
  if (kind === 'doc') return 'Create document';
  if (kind === 'sheet') return 'Create spreadsheet';
  if (kind === 'form') return 'Create form';
  return 'Create presentation';
}

export function TemplatePreview({ template, size = 'card' }: { template: TemplateItem; size?: 'card' | 'detail' }) {
  const isDetail = size === 'detail';
  const frameClass = isDetail
    ? 'w-full aspect-[16/10] rounded-2xl border border-[#DCE2EA] overflow-hidden'
    : 'w-full aspect-[16/10] rounded-xl border border-[#E1E6EE] overflow-hidden';

  switch (template.previewVariant) {
    case 'resume':
      return (
        <div className={`${frameClass} bg-[#F4F7FB] p-3 flex justify-center`}>
          <div className="w-[74%] h-full bg-white border border-[#E1E6EE] shadow-[0_1px_2px_rgba(15,23,42,0.04)] px-3 py-2.5 flex flex-col gap-1.5 overflow-hidden">
            <div className="border-b border-slate-200 pb-1.5">
              <div className="text-[8.5px] font-display font-bold tracking-tight text-slate-900 leading-none">
                {isDetail ? 'Paul Rheinert' : 'Executive Resume'}
              </div>
              <div className="text-[6px] text-slate-500 mt-0.5 leading-none">
                {isDetail ? 'Staff Software Engineer · San Francisco, CA' : 'Leadership · Engineering · Product'}
              </div>
            </div>
            <div className="space-y-1 pt-0.5">
              <div className="h-[3px] w-10 bg-[#0B57D0]/85 rounded-full" />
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
              <div className="h-2.5 rounded-[2px] bg-[#EDF2FA]" />
              <div className="h-2.5 rounded-[2px] bg-[#EDF2FA]" />
              <div className="h-2.5 rounded-[2px] bg-[#EDF2FA]" />
            </div>
          </div>
        </div>
      );

    case 'resume-modern':
      return (
        <div className={`${frameClass} bg-[#F4F7FB] p-3 flex justify-center`}>
          <div className="w-[74%] h-full bg-white border border-[#E1E6EE] flex overflow-hidden">
            <div className="w-[30%] bg-[#0F172A] p-2 flex flex-col gap-1.5">
              <div className="w-4 h-4 rounded-full bg-[#669DF6]" />
              <div className="h-[2.5px] w-full bg-white/80 rounded-full" />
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
                <div className="h-6 rounded-[2px] bg-[#F4F7FB] border border-slate-200/70 p-1">
                  <div className="h-[2px] w-6 bg-[#0B57D0]/75 rounded-full mb-1" />
                  <div className="h-[2px] w-full bg-slate-300 rounded-full" />
                </div>
                <div className="h-6 rounded-[2px] bg-[#F4F7FB] border border-slate-200/70 p-1">
                  <div className="h-[2px] w-6 bg-[#0B57D0]/75 rounded-full mb-1" />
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

    case 'cover-letter':
      return (
        <div className={`${frameClass} bg-[#F4F7FB] p-3 flex justify-center`}>
          <div className="w-[74%] h-full bg-white border border-[#E1E6EE] px-3 py-2.5 flex flex-col gap-1.5 overflow-hidden">
            <div className="flex items-start justify-between border-b border-slate-200 pb-1.5">
              <div>
                <div className="text-[8px] font-display font-bold text-slate-900 leading-none">Paul Rheinert</div>
                <div className="text-[5.5px] text-slate-500 mt-0.5 leading-none">San Francisco · Dec 2026</div>
              </div>
              <div className="w-4 h-1 rounded-full bg-[#0B57D0] mt-0.5" />
            </div>
            <div className="space-y-1 pt-0.5">
              <div className="h-[2.5px] w-12 bg-slate-700 rounded-full" />
              <div className="h-[2px] w-full bg-slate-200 rounded-full" />
              <div className="h-[2px] w-[94%] bg-slate-200 rounded-full" />
              <div className="h-[2px] w-[84%] bg-slate-200 rounded-full" />
            </div>
            <div className="space-y-1 pt-0.5">
              <div className="h-[2px] w-full bg-slate-200 rounded-full" />
              <div className="h-[2px] w-[90%] bg-slate-200 rounded-full" />
              <div className="h-[2px] w-[72%] bg-slate-200 rounded-full" />
            </div>
            <div className="mt-auto pt-1 flex flex-col gap-0.5">
              <div className="h-[2px] w-10 bg-slate-300 rounded-full" />
              <div className="text-[7px] font-serif italic text-[#0B57D0] leading-none">Paul Rheinert</div>
            </div>
          </div>
        </div>
      );

    case 'budget':
      return (
        <div className={`${frameClass} p-3 flex flex-col justify-between bg-white`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[7.5px] font-semibold text-[#137333]">Q4 Budget Variance</span>
            <span className="text-[6.5px] font-mono tabular-nums text-slate-500">Sum · Iferror</span>
          </div>
          <div className="border border-slate-200 rounded-md overflow-hidden text-[6px] font-mono tabular-nums">
            <div className="grid grid-cols-4 bg-[#EDF4EE] border-b border-slate-200 px-1.5 py-0.5 font-semibold text-[#0D5524]">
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
                  variance.startsWith('-') ? 'bg-red-50/75 text-red-800' : 'text-slate-700'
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
                className={`flex-1 rounded-t-[2px] ${i === 1 ? 'bg-[#C2591A]' : 'bg-[#137333]/85'}`}
              />
            ))}
          </div>
        </div>
      );

    case 'pnl':
      return (
        <div className={`${frameClass} p-3 flex flex-col justify-between bg-white`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[7.5px] font-semibold text-slate-800">Annual P&amp;L</span>
            <span className="text-[6.5px] font-mono tabular-nums text-[#137333] font-semibold">Margin 78%</span>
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
                  <div style={{ height: `${bar.rev}%` }} className="flex-1 rounded-t-[2px] bg-[#137333]" />
                  <div style={{ height: `${bar.noi}%` }} className="flex-1 rounded-t-[2px] bg-[#0F172A]" />
                </div>
                <span className="text-[6px] font-mono tabular-nums text-slate-500 text-center">{bar.q}</span>
              </div>
            ))}
          </div>
          <div className="border-t border-slate-200 pt-1 flex items-center justify-between text-[6px] font-mono tabular-nums text-slate-600">
            <span>FY Rev: $1.45M</span>
            <span className="text-[#137333] font-semibold">NOI: +$268k</span>
          </div>
        </div>
      );

    case 'personal':
      return (
        <div className={`${frameClass} p-3 flex items-center gap-3 bg-white`}>
          <svg viewBox="0 0 64 64" className="w-16 h-16 shrink-0" aria-hidden="true">
            <circle cx="32" cy="32" r="22" fill="none" stroke="#E2E8F0" strokeWidth="10" />
            <circle cx="32" cy="32" r="22" fill="none" stroke="#137333" strokeWidth="10" strokeDasharray="52 140" strokeDashoffset="0" />
            <circle cx="32" cy="32" r="22" fill="none" stroke="#0B57D0" strokeWidth="10" strokeDasharray="34 140" strokeDashoffset="-52" />
            <circle cx="32" cy="32" r="22" fill="none" stroke="#C2591A" strokeWidth="10" strokeDasharray="24 140" strokeDashoffset="-86" />
          </svg>
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="text-[7.5px] font-semibold text-slate-800">Monthly split</div>
            <div className="space-y-1 text-[6.5px] text-slate-600 tabular-nums">
              <div className="flex items-center justify-between">
                <span>Housing</span>
                <span className="font-mono">$2,200</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Savings</span>
                <span className="font-mono">$1,800</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Living</span>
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
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none"
          />
          <div className="absolute inset-0 bg-gradient-to-tr from-[#0F172A] via-[#0F172A]/82 to-[#0F172A]/40 pointer-events-none" />
          <div className="relative z-10 flex items-center justify-between">
            <div className="w-8 h-1 rounded-full bg-[#F59E0B]" />
            <span className="text-[6.5px] font-mono tabular-nums text-slate-300">7 slides</span>
          </div>
          <div className="relative z-10 space-y-1">
            <div className="text-[6.5px] font-medium text-[#FEEFC3]">Series A Deck</div>
            <div className={`${isDetail ? 'text-[15px]' : 'text-[11px]'} font-display font-bold text-white leading-tight`}>
              The local-first<br />office suite
            </div>
          </div>
          <div className="relative z-10 flex items-center justify-between text-[6.5px] text-slate-300">
            <span>Problem · Traction · Ask</span>
            <span className="font-mono tabular-nums text-white font-semibold">$18M</span>
          </div>
        </div>
      );

    case 'roadmap':
      return (
        <div className={`${frameClass} bg-[#0F172A] border-slate-800 relative flex overflow-hidden`}>
          <div className="w-[58%] p-3.5 flex flex-col justify-between relative z-10">
            <div className="w-7 h-1 rounded-full bg-[#EA580C]" />
            <div className="space-y-1">
              <div className="text-[6.5px] font-medium text-[#FED7AA]">2027 Release Plan</div>
              <div className={`${isDetail ? 'text-[14px]' : 'text-[10.5px]'} font-display font-bold text-white leading-tight`}>
                Product Launch<br />Roadmap
              </div>
            </div>
            <div className="flex items-center gap-1">
              <span className="h-1 flex-1 rounded-full bg-[#0B57D0]" />
              <span className="h-1 flex-1 rounded-full bg-[#137333]" />
              <span className="h-1 flex-1 rounded-full bg-[#EA580C]" />
              <span className="h-1 flex-1 rounded-full bg-slate-500" />
            </div>
          </div>
          <div className="relative w-[42%] h-full bg-[#1E293B]">
            <img
              src="/src/assets/images/slide_product_tablet_1797803908906.jpg"
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-80 pointer-events-none"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0F172A] via-[#0F172A]/25 to-transparent pointer-events-none" />
          </div>
        </div>
      );

    case 'overview':
      return (
        <div className={`${frameClass} bg-[#112240] border-slate-800 relative p-3.5 flex flex-col justify-between overflow-hidden`}>
          <img
            src="/src/assets/images/slide_cover_architecture_1797803909540.jpg"
            alt=""
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none"
          />
          <div className="absolute inset-0 bg-gradient-to-tr from-[#112240] via-[#112240]/80 to-[#112240]/35 pointer-events-none" />
          <div className="relative z-10 w-8 h-1 rounded-full bg-sky-400" />
          <div className="relative z-10">
            <div className={`${isDetail ? 'text-[14px]' : 'text-[10.5px]'} font-display font-bold text-white leading-tight`}>
              Workdesk Architecture
            </div>
            <div className="text-[6.5px] text-slate-300 mt-1">Docs, Sheets, Slides &amp; Forms</div>
          </div>
        </div>
      );

    case 'proposal':
      return (
        <div className={`${frameClass} bg-[#FAF8F5] border-stone-200 p-3.5 flex flex-col justify-between`}>
          <div className="flex items-center justify-between">
            <div className="w-7 h-1 rounded-full bg-[#C2591A]" />
            <span className="text-[6.5px] font-mono text-stone-500">Warm Paper</span>
          </div>
          <div className="space-y-1">
            <div className={`${isDetail ? 'text-[14px]' : 'text-[10.5px]'} font-serif font-bold text-stone-900 leading-tight`}>
              Client Workspace<br />Proposal
            </div>
            <div className="text-[6.5px] text-stone-500">Scope · Timeline · Investment</div>
          </div>
          <div className="grid grid-cols-3 gap-1">
            <div className="h-2 rounded-[2px] bg-[#EFE9DF]" />
            <div className="h-2 rounded-[2px] bg-[#EFE9DF]" />
            <div className="h-2 rounded-[2px] bg-[#C2591A]/85" />
          </div>
        </div>
      );

    case 'review':
      return (
        <div className={`${frameClass} bg-[#0F172A] border-slate-800 p-3.5 flex flex-col justify-between`}>
          <div className="flex items-center justify-between">
            <div className="w-7 h-1 rounded-full bg-sky-400" />
            <span className="text-[6.5px] font-mono text-slate-400">Quarterly review</span>
          </div>
          <div>
            <div className={`${isDetail ? 'text-[14px]' : 'text-[10.5px]'} font-display font-bold text-white leading-tight`}>
              Executive Business Review
            </div>
            <div className="grid grid-cols-2 gap-1.5 mt-2">
              <div className="h-6 rounded-[4px] bg-slate-800 border border-slate-700" />
              <div className="h-6 rounded-[4px] bg-slate-800 border border-slate-700" />
            </div>
          </div>
        </div>
      );

    case 'brief':
      return (
        <div className={`${frameClass} bg-[#F4F7FB] p-3 flex justify-center`}>
          <div className="w-[74%] h-full bg-white border border-[#E1E6EE] overflow-hidden flex flex-col">
            <img
              src="/src/assets/images/doc_banner_workspace_1797803909500.jpg"
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-8 object-cover"
            />
            <div className="p-2 space-y-1 flex-1">
              <div className="h-[3.5px] w-16 bg-slate-900 rounded-full" />
              <div className="h-[2px] w-full bg-slate-200 rounded-full" />
              <div className="h-[2px] w-4/5 bg-slate-200 rounded-full" />
              <div className="pt-1 space-y-1">
                <div className="flex items-center gap-1">
                  <div className="w-2 h-2 rounded-[2px] bg-[#0B57D0]" />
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
        <div className={`${frameClass} bg-[#F4F7FB] p-3 flex justify-center`}>
          <div className="w-[74%] h-full bg-white border border-[#E1E6EE] p-2.5 flex flex-col gap-1.5">
            <div className="h-[3.5px] w-14 bg-slate-900 rounded-full" />
            {template.previewVariant === 'spec' ? (
              <div className="rounded-[4px] bg-[#0F172A] p-1.5 space-y-1 my-0.5">
                <div className="h-[2px] w-4/5 bg-sky-300/80 rounded-full" />
                <div className="h-[2px] w-3/5 bg-slate-400 rounded-full" />
              </div>
            ) : (
              <div className="space-y-1 my-0.5">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <div className={`w-2 h-2 rounded-[2px] ${i === 0 ? 'bg-[#0B57D0]' : 'border border-slate-300'}`} />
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
          <div className="text-[7.5px] font-semibold text-slate-800">
            {template.previewVariant === 'pipeline' ? 'Weighted ARR pipeline' : 'Sprint schedule'}
          </div>
          <div className="space-y-1.5">
            {[
              { label: template.previewVariant === 'pipeline' ? 'Acme' : 'Sync', pct: 86, color: 'bg-[#137333]' },
              { label: template.previewVariant === 'pipeline' ? 'North' : 'Grid', pct: 62, color: 'bg-[#0B57D0]' },
              { label: template.previewVariant === 'pipeline' ? 'Helix' : 'Deck', pct: 40, color: 'bg-[#C2591A]' },
            ].map((row) => (
              <div key={row.label} className="flex items-center gap-1.5 text-[6px]">
                <span className="w-7 text-slate-500 truncate">{row.label}</span>
                <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div style={{ width: `${row.pct}%` }} className={`h-full ${row.color} rounded-full`} />
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-slate-100 pt-1 text-[6px] font-mono tabular-nums text-slate-500 flex justify-between">
            <span>{template.previewVariant === 'pipeline' ? 'Sumif segment' : 'Avg progress'}</span>
            <span className="text-slate-800 font-semibold">{template.previewVariant === 'pipeline' ? '$382k' : '65%'}</span>
          </div>
        </div>
      );

    case 'form-contact':
    case 'form-rsvp':
    case 'form-feedback':
    case 'form-quiz': {
      const bandColor =
        template.previewVariant === 'form-rsvp'
          ? 'bg-[#00796B]'
          : template.previewVariant === 'form-feedback'
            ? 'bg-[#1976D2]'
            : template.previewVariant === 'form-quiz'
              ? 'bg-[#4527A0]'
              : 'bg-[#673AB7]';
      return (
        <div className={`${frameClass} bg-[#F0EBF8] p-2.5 flex justify-center`}>
          <div className="w-[78%] h-full bg-white rounded-md border border-[#DADCE0] overflow-hidden flex flex-col">
            <div className={`h-2 w-full ${bandColor}`} />
            <div className="p-2 space-y-1.5 flex-1">
              <div className="text-[7px] font-semibold text-slate-900 truncate leading-none">
                {template.name}
              </div>
              <div className="h-[2px] w-4/5 bg-slate-200 rounded-full" />
              <div className="pt-1 space-y-1">
                {template.previewVariant === 'form-feedback' ? (
                  <div className="flex items-center gap-1 pt-0.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <span
                        key={n}
                        className={`w-3 h-3 rounded-full text-[5px] flex items-center justify-center border ${
                          n === 5 ? 'bg-[#1976D2] border-[#1976D2] text-white' : 'border-slate-300 text-slate-500'
                        }`}
                      >
                        {n}
                      </span>
                    ))}
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full border border-[#673AB7]" />
                      <span className="h-[2.5px] w-14 bg-slate-200 rounded-full" />
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full border border-slate-300" />
                      <span className="h-[2.5px] w-11 bg-slate-200 rounded-full" />
                    </div>
                  </>
                )}
              </div>
              {template.previewVariant === 'form-quiz' && (
                <div className="mt-auto pt-1 flex items-center justify-between text-[5.5px] font-medium text-[#4527A0]">
                  <span>Auto-graded</span>
                  <span>50 pts</span>
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    case 'doc-rich':
      return (
        <div className={`${frameClass} bg-[#F4F7FB] p-3 flex justify-center`}>
          <div className="w-[74%] h-full bg-white border border-[#E1E6EE] p-2.5 flex flex-col gap-1.5 overflow-hidden">
            <div className="h-1 w-6 rounded-full" style={{ backgroundColor: template.accent }} />
            <div className="text-[7.5px] font-display font-bold text-slate-900 leading-tight truncate">{template.name}</div>
            <div className="h-[2px] w-full bg-slate-200 rounded-full" />
            <div className="h-[2px] w-4/5 bg-slate-200 rounded-full" />
            <div className="grid grid-cols-3 gap-1 py-0.5">
              <div className="h-3 rounded-[2px] bg-slate-100 border border-slate-200" />
              <div className="h-3 rounded-[2px] bg-slate-100 border border-slate-200" />
              <div className="h-3 rounded-[2px] bg-slate-100 border border-slate-200" />
            </div>
            <div className="h-[2px] w-3/4 bg-slate-200 rounded-full mt-auto" />
          </div>
        </div>
      );

    case 'sheet-rich':
      return (
        <div className={`${frameClass} bg-white p-3 flex flex-col justify-between`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[7.5px] font-semibold text-slate-800 truncate">{template.name}</span>
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: template.accent }} />
          </div>
          <div className="grid grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-[3px] overflow-hidden my-1 flex-1">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-3" style={{ backgroundColor: `${template.accent}1F` }} />
            ))}
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={`r-${i}`} className="bg-white h-3" />
            ))}
          </div>
          <div className="flex items-end gap-1 h-4">
            {[45, 78, 56, 94, 68].map((pct, i) => (
              <div key={i} className="flex-1 rounded-t-[2px]" style={{ height: `${pct}%`, backgroundColor: i % 2 === 0 ? template.accent : `${template.accent}77` }} />
            ))}
          </div>
        </div>
      );

    case 'slide-dark':
    case 'slide-warm':
    case 'slide-rich': {
      const isWarm = template.previewVariant === 'slide-warm';
      const bg = template.previewVariant === 'slide-dark' ? '#0F172A' : isWarm ? '#FAF8F5' : '#112240';
      const ink = isWarm ? '#1C1917' : '#FFFFFF';
      const sub = isWarm ? '#78716C' : '#CBD5E1';
      return (
        <div className={`${frameClass} p-3.5 flex flex-col justify-between`} style={{ backgroundColor: bg }}>
          <div className="flex items-center justify-between">
            <div className="w-7 h-1 rounded-full" style={{ backgroundColor: isWarm ? template.accent : '#38BDF8' }} />
            <span className="text-[6px] font-mono" style={{ color: sub }}>5 slides</span>
          </div>
          <div className="space-y-1">
            <div className={`${isDetail ? 'text-[14px]' : 'text-[10px]'} font-display font-bold leading-tight`} style={{ color: ink }}>
              {template.name}
            </div>
            <div className="text-[6.5px] truncate" style={{ color: sub }}>{template.subtitle}</div>
          </div>
        </div>
      );
    }

    case 'form-rich':
    case 'form-quiz-rich': {
      const isQuiz = template.previewVariant === 'form-quiz-rich';
      return (
        <div className={`${frameClass} p-2.5 flex justify-center`} style={{ backgroundColor: `${template.accent}18` }}>
          <div className="w-[78%] h-full bg-white rounded-md border border-[#DADCE0] overflow-hidden flex flex-col">
            <div className="h-2 w-full" style={{ backgroundColor: template.accent }} />
            <div className="p-2 space-y-1.5 flex-1">
              <div className="text-[7px] font-semibold text-slate-900 truncate leading-none">{template.name}</div>
              <div className="h-[2px] w-4/5 bg-slate-200 rounded-full" />
              <div className="flex items-center gap-1 pt-0.5">
                <span className="w-2 h-2 rounded-full border" style={{ borderColor: template.accent }} />
                <span className="h-[2.5px] w-14 bg-slate-200 rounded-full" />
              </div>
              {isQuiz && (
                <div className="mt-auto pt-1 flex items-center justify-between text-[5.5px] font-medium" style={{ color: template.accent }}>
                  <span>Auto-graded</span>
                  <span>40 pts</span>
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    case 'blank':
    default:
      return (
        <div className={`${frameClass} bg-[#F4F7FB] flex flex-col items-center justify-center gap-1.5`}>
          <Plus className="w-6 h-6 text-[#5F6368]" />
          <span className="text-[11px] font-medium text-[#5F6368]">{kindLabel(template.kind)}</span>
        </div>
      );
  }
}

export function TemplateGalleryModal({
  isOpen,
  initialCategory = 'all',
  initialKind = 'all',
  busyId = null,
  onClose,
  onSelect,
}: TemplateGalleryModalProps) {
  const { t } = useI18n();
  const [category, setCategory] = useState<TemplateCategory>(initialCategory);
  const [kindFilter, setKindFilter] = useState<'all' | DocKind>(initialKind);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>('doc-resume');
  const [customTitle, setCustomTitle] = useState('');
  const [titleDirty, setTitleDirty] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setCategory(initialCategory);
    setKindFilter(initialKind);
    setSearch('');
    setTitleDirty(false);
    const fallback =
      initialKind === 'sheet' || initialCategory === 'finance'
        ? 'sheet-budget'
        : initialKind === 'slide' || initialCategory === 'deck'
          ? 'slide-series-a'
          : initialKind === 'form' || initialCategory === 'form'
            ? 'form-feedback'
            : initialCategory === 'planning'
              ? 'doc-brief'
              : initialCategory === 'blank'
                ? 'doc-blank'
                : 'doc-resume';
    setSelectedId(fallback);
    const tpl = WORKSPACE_TEMPLATES.find((item) => item.id === fallback);
    if (tpl) setCustomTitle(defaultTitleForTemplate(tpl));
    const timer = setTimeout(() => {
      if (window.innerWidth >= 768) searchRef.current?.focus();
    }, 60);
    return () => clearTimeout(timer);
  }, [isOpen, initialCategory, initialKind]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  const kindScopedTemplates = useMemo(() => {
    if (kindFilter === 'all') return WORKSPACE_TEMPLATES;
    return WORKSPACE_TEMPLATES.filter((tpl) => tpl.kind === kindFilter);
  }, [kindFilter]);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return kindScopedTemplates.filter((tpl) => {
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
  }, [kindScopedTemplates, category, search]);

  const featuredTemplates = useMemo(() => {
    if (category !== 'all' || kindFilter !== 'all' || search.trim().length > 0) return [];
    return WORKSPACE_TEMPLATES.filter((tpl) => tpl.featured);
  }, [category, kindFilter, search]);

  const selectedTemplate = useMemo(() => {
    return (
      filteredTemplates.find((tpl) => tpl.id === selectedId) ??
      filteredTemplates[0] ??
      null
    );
  }, [filteredTemplates, selectedId]);

  useEffect(() => {
    if (selectedTemplate && !titleDirty) {
      setCustomTitle(defaultTitleForTemplate(selectedTemplate));
    }
  }, [selectedTemplate, titleDirty]);

  const handleSelectCard = (tpl: TemplateItem) => {
    setSelectedId(tpl.id);
    if (!titleDirty) {
      setCustomTitle(defaultTitleForTemplate(tpl));
    }
  };

  const handleCreate = (tpl: TemplateItem) => {
    if (busyId) return;
    const trimmed = customTitle.trim();
    const resolvedTitle = trimmed.length > 0 ? trimmed : defaultTitleForTemplate(tpl);
    onSelect(tpl, resolvedTitle);
  };

  const handleGridKeyNav = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleSelectCard(filteredTemplates[idx]);
      return;
    }
    if (e.key === 'ArrowRight' && idx + 1 < filteredTemplates.length) {
      e.preventDefault();
      handleSelectCard(filteredTemplates[idx + 1]);
    } else if (e.key === 'ArrowLeft' && idx - 1 >= 0) {
      e.preventDefault();
      handleSelectCard(filteredTemplates[idx - 1]);
    }
  };

  if (!isOpen) return null;

  const selectedAccent = selectedTemplate ? APP_ACCENT[selectedTemplate.kind] : APP_ACCENT.doc;

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="template-gallery-title"
      data-testid="template-gallery-modal"
      onClick={onClose}
      className={`fixed inset-0 z-[100] flex bg-black/45 backdrop-blur-[2px] animate-m3-scrim ${
        isMobile ? 'items-end justify-center' : 'items-center justify-center p-4 lg:p-6'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={
          isMobile
            ? 'w-full h-[94vh] bg-[#FCFDFE] rounded-t-[28px] shadow-[0_-12px_40px_rgba(15,23,42,0.24)] border-t border-[#E1E6EE] flex flex-col overflow-hidden animate-m3-sheet-up'
            : 'w-full max-w-[1180px] h-[min(88vh,800px)] bg-[#FCFDFE] rounded-[28px] shadow-[0_24px_64px_rgba(15,23,42,0.26),0_4px_16px_rgba(15,23,42,0.08)] border border-[#E1E6EE] flex flex-col overflow-hidden animate-m3-pop'
        }
      >
        {isMobile && (
          <div className="pt-3 pb-1 flex justify-center shrink-0">
            <div className="w-10 h-1 rounded-full bg-[#C4C7C5]" />
          </div>
        )}

        {/* Header */}
        <div className={`px-5 sm:px-6 ${isMobile ? 'pt-2 pb-3' : 'pt-5 pb-4'} flex flex-wrap items-center justify-between gap-3 border-b border-[#E6EAF0] shrink-0`}>
          <div className="min-w-0">
            <h2
              id="template-gallery-title"
              className="font-display text-lg sm:text-xl font-semibold text-[#1F1F1F] tracking-tight leading-tight"
            >
              {t('templateGallery')}
            </h2>
            <p className="text-xs text-[#5F6368] mt-0.5">
              Start a new Doc, Sheet, Slide, or Form with real structure, formulas, layouts, and branching.
            </p>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-72">
              <Search className="w-4 h-4 text-[#5F6368] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchRef}
                type="search"
                data-testid="template-gallery-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search resumes, budgets, decks…"
                aria-label="Search templates"
                className="w-full h-10 pl-10 pr-4 text-sm bg-[#E9EEF6] border border-transparent focus:border-[#0B57D0] focus:bg-white rounded-full outline-none transition-all text-[#1F1F1F] placeholder:text-[#5F6368]"
              />
            </div>
            <button
              type="button"
              data-testid="template-gallery-close"
              onClick={onClose}
              aria-label="Close template gallery"
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#EDF2FA] hover:text-[#1F1F1F] transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        {/* Filter Bar: App-Type Segmented Control + Category Tabs */}
        <div className="px-5 sm:px-6 py-3 border-b border-[#E6EAF0] bg-[#F8FAFD] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 shrink-0">
          {/* App Type Segmented Filter */}
          <div
            role="tablist"
            aria-label="Filter by workspace app"
            className="inline-flex items-center p-1 rounded-full bg-[#E9EEF6] self-start overflow-x-auto max-w-full"
          >
            {KIND_FILTERS.map((kf) => {
              const Icon = kf.icon;
              const active = kindFilter === kf.key;
              const activeColor =
                kf.key === 'all' ? '#1F1F1F' : APP_ACCENT[kf.key].main;
              return (
                <button
                  key={kf.key}
                  type="button"
                  role="tab"
                  data-testid={`template-kind-${kf.key}`}
                  aria-selected={active}
                  onClick={() => setKindFilter(kf.key)}
                  style={active ? { backgroundColor: '#FFFFFF', color: activeColor } : undefined}
                  className={`inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    active
                      ? 'shadow-[0_1px_3px_rgba(15,23,42,0.12)]'
                      : 'text-[#444746] hover:text-[#1F1F1F]'
                  }`}
                >
                  {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
                  <span>{kf.label}</span>
                </button>
              );
            })}
          </div>

          {/* Category Filter Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto thin-scrollbar">
            {CATEGORY_TABS.filter((tab) => {
              if (tab.key === 'all' || category === tab.key) return true;
              return kindScopedTemplates.some((tpl) => tpl.category === tab.key);
            }).map((tab) => {
              const active = category === tab.key;
              const count =
                tab.key === 'all'
                  ? kindScopedTemplates.length
                  : kindScopedTemplates.filter((tpl) => tpl.category === tab.key).length;
              return (
                <button
                  key={tab.key}
                  type="button"
                  data-testid={`template-cat-${tab.key}`}
                  onClick={() => setCategory(tab.key)}
                  className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1F1F1F] text-white'
                      : 'text-[#444746] hover:bg-[#E9EEF6] hover:text-[#1F1F1F]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`tabular-nums text-[11px] ${active ? 'text-white/70' : 'text-[#5F6368]'}`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Body: Template Grid + Right Inspector */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <div className="flex-1 overflow-y-auto thin-scrollbar p-5 sm:p-6 bg-[#F4F7FB] space-y-6">
            {filteredTemplates.length === 0 ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center gap-3 px-4">
                <div className="w-12 h-12 rounded-2xl bg-[#E9EEF6] flex items-center justify-center text-[#5F6368]">
                  <Search className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#1F1F1F]">
                    No templates match {search.trim() ? `“${search.trim()}”` : 'the active filters'}.
                  </p>
                  <p className="text-xs text-[#5F6368]">
                    Try clearing your search or switching to All apps.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setCategory('all');
                    setKindFilter('all');
                  }}
                  className="px-4 h-9 rounded-full bg-[#1F1F1F] hover:bg-[#333333] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <>
                {/* Featured Starters Row */}
                {featuredTemplates.length > 0 && (
                  <section aria-label="Featured starters">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="font-display text-sm font-semibold text-[#1F1F1F]">
                        Featured starters
                      </h3>
                      <span className="text-xs text-[#5F6368]">
                        One for each editor
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      {featuredTemplates.map((tpl) => {
                        const selected = selectedTemplate?.id === tpl.id;
                        const accent = APP_ACCENT[tpl.kind];
                        return (
                          <button
                            key={`feat-${tpl.id}`}
                            type="button"
                            data-testid={`template-featured-${tpl.id}`}
                            onClick={() => handleSelectCard(tpl)}
                            onDoubleClick={() => handleCreate(tpl)}
                            style={
                              selected
                                ? {
                                    borderColor: accent.main,
                                    backgroundColor: `${accent.soft}40`,
                                  }
                                : undefined
                            }
                            className="group text-left bg-white rounded-2xl border border-[#DCE2EA] hover:border-[#9AA0A6] p-3 transition-all cursor-pointer flex flex-col gap-2.5"
                          >
                            <TemplatePreview template={tpl} size="card" />
                            <div className="flex items-start justify-between gap-2 min-w-0 px-0.5">
                              <div className="min-w-0">
                                <div className="text-[13.5px] font-semibold text-[#1F1F1F] truncate">
                                  {tpl.name}
                                </div>
                                <div className="text-[11.5px] text-[#5F6368] truncate mt-0.5">
                                  {kindLabel(tpl.kind)} · {tpl.subtitle}
                                </div>
                              </div>
                              <KindGlyph kind={tpl.kind} className="w-5 h-5 shrink-0 mt-0.5" />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* All Matching Templates Grid */}
                <section aria-label="Available templates">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-display text-sm font-semibold text-[#1F1F1F]">
                      {featuredTemplates.length > 0 ? 'All templates' : CATEGORY_TABS.find((c) => c.key === category)?.label}
                    </h3>
                    <span className="text-xs text-[#5F6368] tabular-nums">
                      {filteredTemplates.length} {filteredTemplates.length === 1 ? 'template' : 'templates'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
                    {filteredTemplates.map((tpl, idx) => {
                      const selected = selectedTemplate?.id === tpl.id;
                      const accent = APP_ACCENT[tpl.kind];
                      return (
                        <div
                          key={tpl.id}
                          role="button"
                          tabIndex={0}
                          data-testid={`template-card-${tpl.id}`}
                          aria-pressed={selected}
                          onClick={() => handleSelectCard(tpl)}
                          onDoubleClick={() => handleCreate(tpl)}
                          onKeyDown={(e) => handleGridKeyNav(e, idx)}
                          style={
                            selected
                              ? {
                                  borderColor: accent.main,
                                  boxShadow: `0 0 0 1px ${accent.main}`,
                                }
                              : undefined
                          }
                          className="group text-left bg-white rounded-2xl border border-[#DCE2EA] hover:border-[#9AA0A6] p-2.5 transition-all cursor-pointer flex flex-col gap-2.5 outline-none focus-visible:ring-2 focus-visible:ring-[#0B57D0]"
                        >
                          <TemplatePreview template={tpl} size="card" />
                          <div className="px-0.5 flex items-start justify-between gap-2 min-w-0">
                            <div className="min-w-0">
                              <div className="text-[13px] font-semibold text-[#1F1F1F] truncate">
                                {tpl.name}
                              </div>
                              <div className="text-[11px] text-[#5F6368] truncate mt-0.5">
                                {kindLabel(tpl.kind)} · {tpl.subtitle}
                              </div>
                            </div>
                            <KindGlyph kind={tpl.kind} className="w-5 h-5 shrink-0 mt-0.5" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </>
            )}
          </div>

          {/* Right Detail & Bootstrap Inspector Pane (Desktop) */}
          {selectedTemplate && (
            <aside className="hidden lg:flex flex-col w-[348px] shrink-0 bg-[#FCFDFE] border-l border-[#E6EAF0] p-6 overflow-y-auto thin-scrollbar">
              <TemplatePreview template={selectedTemplate} size="detail" />

              <div className="mt-4 flex items-center gap-2 text-xs text-[#5F6368] min-w-0">
                <KindGlyph kind={selectedTemplate.kind} className="w-4 h-4 shrink-0" />
                <span className="font-semibold text-[#1F1F1F] whitespace-nowrap shrink-0">
                  {kindLabel(selectedTemplate.kind)}
                </span>
                <span aria-hidden="true" className="shrink-0">·</span>
                <span className="truncate">{selectedTemplate.metaSummary}</span>
              </div>

              <h3 className="mt-2 font-display text-lg font-semibold text-[#1F1F1F] leading-snug text-balance">
                {selectedTemplate.name}
              </h3>

              <p className="mt-2 text-[13px] text-[#444746] leading-relaxed">
                {selectedTemplate.description}
              </p>

              <div className="mt-5 pt-4 border-t border-[#E6EAF0]">
                <div className="text-xs font-semibold text-[#1F1F1F] mb-2.5">
                  Included in this starter
                </div>
                <ul className="space-y-2">
                  {selectedTemplate.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-[12.5px] text-[#444746] leading-snug">
                      <Check
                        className="w-3.5 h-3.5 shrink-0 mt-0.5"
                        style={{ color: selectedAccent.main }}
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Custom Document Title + Primary Create Action */}
              <div className="mt-auto pt-6 space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="template-doc-title"
                      className="text-xs font-medium text-[#444746]"
                    >
                      Document title
                    </label>
                    {titleDirty && (
                      <button
                        type="button"
                        onClick={() => {
                          setTitleDirty(false);
                          setCustomTitle(defaultTitleForTemplate(selectedTemplate));
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5F6368] hover:text-[#1F1F1F] cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                  <input
                    id="template-doc-title"
                    data-testid="template-title-input"
                    type="text"
                    value={customTitle}
                    onChange={(e) => {
                      setTitleDirty(true);
                      setCustomTitle(e.target.value);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleCreate(selectedTemplate);
                      }
                    }}
                    placeholder={defaultTitleForTemplate(selectedTemplate)}
                    className="w-full h-10 px-3.5 text-sm bg-white border border-[#D4DBE4] rounded-xl text-[#1F1F1F] outline-none focus:border-[#0B57D0] transition-colors"
                  />
                </div>

                <button
                  type="button"
                  data-testid="template-use-button"
                  disabled={Boolean(busyId)}
                  onClick={() => handleCreate(selectedTemplate)}
                  style={{ backgroundColor: selectedAccent.main }}
                  className="w-full h-11 px-4 rounded-full hover:brightness-95 active:scale-[0.99] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer whitespace-nowrap"
                >
                  {busyId === selectedTemplate.id ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Creating…</span>
                    </>
                  ) : (
                    <>
                      <span>{createActionLabel(selectedTemplate.kind)}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <p className="text-[11px] text-[#5F6368] text-center">
                  Double-click any card or press Enter to start immediately
                </p>
              </div>
            </aside>
          )}
        </div>

        {/* Sticky Mobile/Tablet Bootstrap Footer */}
        {selectedTemplate && (
          <div className="lg:hidden border-t border-[#E6EAF0] bg-[#FCFDFE] px-4 pt-3 pb-[calc(0.875rem+env(safe-area-inset-bottom))] space-y-2.5 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <KindGlyph kind={selectedTemplate.kind} className="w-5 h-5 shrink-0" />
              <input
                type="text"
                aria-label="Document title"
                value={customTitle}
                onChange={(e) => {
                  setTitleDirty(true);
                  setCustomTitle(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreate(selectedTemplate);
                }}
                placeholder={defaultTitleForTemplate(selectedTemplate)}
                className="flex-1 min-w-0 h-11 px-3.5 text-sm bg-white border border-[#D4DBE4] rounded-xl text-[#1F1F1F] outline-none focus:border-[#0B57D0]"
              />
            </div>
            <button
              type="button"
              disabled={Boolean(busyId)}
              onClick={() => handleCreate(selectedTemplate)}
              style={{ backgroundColor: selectedAccent.main }}
              className="w-full h-11 px-4 rounded-full hover:brightness-95 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer whitespace-nowrap"
            >
              {busyId === selectedTemplate.id ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Creating…</span>
                </>
              ) : (
                <>
                  <span>{createActionLabel(selectedTemplate.kind)}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return createPortal(modalNode, document.body);
}
