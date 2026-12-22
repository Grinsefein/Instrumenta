import type { DocKind, TemplateItem } from '../../lib/types';
import { FourColorPlus } from '../AppIcons';
import { useI18n } from '../../lib/i18n';

interface HomeTemplateCardProps {
  template: TemplateItem;
  aspect: 'portrait' | 'sheet' | 'slide';
  selected?: boolean;
  disabled?: boolean;
  onClick: () => void;
  testId?: string;
}

function getHoverBorder(kind: DocKind): string {
  if (kind === 'doc') return 'hover:border-[#1A73E8] focus-visible:border-[#1A73E8]';
  if (kind === 'sheet') return 'hover:border-[#0F9D58] focus-visible:border-[#0F9D58]';
  if (kind === 'form') return 'hover:border-[#673AB7] focus-visible:border-[#673AB7]';
  return 'hover:border-[#F4B400] focus-visible:border-[#E37400]';
}

function getSelectedBorder(kind: DocKind): string {
  if (kind === 'doc') return 'border-[#1A73E8] ring-1 ring-[#1A73E8]';
  if (kind === 'sheet') return 'border-[#0F9D58] ring-1 ring-[#0F9D58]';
  if (kind === 'form') return 'border-[#673AB7] ring-1 ring-[#673AB7]';
  return 'border-[#E37400] ring-1 ring-[#E37400]';
}

function MiniPreviewArt({ template, aspect }: { template: TemplateItem; aspect: 'portrait' | 'sheet' | 'slide' }) {
  if (template.previewVariant === 'blank') {
    return (
      <div className="w-full h-full bg-white flex items-center justify-center">
        <FourColorPlus className={aspect === 'portrait' ? 'w-12 h-12' : 'w-11 h-11'} />
      </div>
    );
  }

  switch (template.previewVariant) {
    case 'resume':
      return (
        <div className="w-full h-full bg-white p-3.5 flex flex-col gap-2 text-left overflow-hidden">
          <div className="space-y-0.5">
            <div className="text-[11px] font-serif font-bold text-[#202124] leading-none">Your Name</div>
            <div className="text-[5.5px] text-[#5F6368] leading-tight">123 Your Street · (555) 123-4567</div>
          </div>
          <div className="h-px bg-[#E0E0E0]" />
          <div className="space-y-1">
            <div className="text-[5px] font-bold tracking-wide text-[#1A73E8] uppercase">Skills</div>
            <div className="h-[2.5px] w-full bg-[#DADCE0] rounded-full" />
            <div className="h-[2.5px] w-[85%] bg-[#E8EAED] rounded-full" />
          </div>
          <div className="space-y-1">
            <div className="text-[5px] font-bold tracking-wide text-[#1A73E8] uppercase">Experience</div>
            <div className="h-[3px] w-[70%] bg-[#5F6368]/70 rounded-full" />
            <div className="h-[2px] w-full bg-[#E8EAED] rounded-full" />
            <div className="h-[2px] w-[92%] bg-[#E8EAED] rounded-full" />
            <div className="h-[2px] w-[80%] bg-[#E8EAED] rounded-full" />
          </div>
          <div className="space-y-1 mt-0.5">
            <div className="h-[3px] w-[62%] bg-[#5F6368]/70 rounded-full" />
            <div className="h-[2px] w-[94%] bg-[#E8EAED] rounded-full" />
            <div className="h-[2px] w-[75%] bg-[#E8EAED] rounded-full" />
          </div>
          <div className="space-y-1 mt-auto">
            <div className="text-[5px] font-bold tracking-wide text-[#1A73E8] uppercase">Education</div>
            <div className="h-[2.5px] w-[82%] bg-[#DADCE0] rounded-full" />
          </div>
        </div>
      );

    case 'resume-modern':
      return (
        <div className="w-full h-full bg-white flex flex-col p-3.5 gap-2 text-left overflow-hidden">
          <div className="h-1 w-8 bg-[#EA4335] rounded-full" />
          <div className="space-y-0.5">
            <div className="text-[10px] font-display font-bold text-[#202124] leading-none">Maya Chen</div>
            <div className="text-[5.5px] text-[#5F6368]">Product Designer · New York</div>
          </div>
          <div className="space-y-1 pt-1">
            <div className="text-[5px] font-bold text-[#EA4335]">EXPERIENCE</div>
            <div className="h-[2.5px] w-3/4 bg-[#5F6368]/75 rounded-full" />
            <div className="h-[2px] w-full bg-[#E8EAED] rounded-full" />
            <div className="h-[2px] w-[88%] bg-[#E8EAED] rounded-full" />
          </div>
          <div className="space-y-1">
            <div className="text-[5px] font-bold text-[#EA4335]">PROJECTS</div>
            <div className="h-[2.5px] w-2/3 bg-[#5F6368]/75 rounded-full" />
            <div className="h-[2px] w-[95%] bg-[#E8EAED] rounded-full" />
            <div className="h-[2px] w-[70%] bg-[#E8EAED] rounded-full" />
          </div>
          <div className="space-y-1 mt-auto">
            <div className="text-[5px] font-bold text-[#EA4335]">SKILLS</div>
            <div className="flex gap-1">
              <div className="h-2 flex-1 bg-[#FCE8E6] rounded-[2px]" />
              <div className="h-2 flex-1 bg-[#FCE8E6] rounded-[2px]" />
            </div>
          </div>
        </div>
      );

    case 'cover-letter':
      return (
        <div className="w-full h-full bg-white p-3.5 flex flex-col gap-2 text-left overflow-hidden border-t-[4px] border-t-[#1E8E3E]">
          <div className="space-y-0.5 pt-0.5">
            <div className="text-[7px] font-semibold text-[#1E8E3E]">Your Name</div>
            <div className="text-[5px] text-[#5F6368]">December 21, 2026</div>
          </div>
          <div className="space-y-1 pt-2">
            <div className="h-[2px] w-[55%] bg-[#DADCE0] rounded-full" />
            <div className="h-[2px] w-full bg-[#E8EAED] rounded-full" />
            <div className="h-[2px] w-[96%] bg-[#E8EAED] rounded-full" />
            <div className="h-[2px] w-[90%] bg-[#E8EAED] rounded-full" />
          </div>
          <div className="space-y-1 pt-1">
            <div className="h-[2px] w-full bg-[#E8EAED] rounded-full" />
            <div className="h-[2px] w-[92%] bg-[#E8EAED] rounded-full" />
            <div className="h-[2px] w-[76%] bg-[#E8EAED] rounded-full" />
          </div>
          <div className="mt-auto pt-2 text-[6.5px] font-serif italic text-[#1E8E3E]">Sincerely,</div>
        </div>
      );

    case 'brief':
      return (
        <div className="w-full h-full bg-white flex flex-col overflow-hidden text-left">
          <div className="h-[42%] w-full relative overflow-hidden bg-[#1D7F7B]">
            <div className="absolute inset-0 bg-[linear-gradient(135deg,#B89C7E_0%,#B89C7E_28%,#279996_28%,#279996_64%,#EE8B79_64%,#EE8B79_100%)]" />
            <div className="absolute left-3 bottom-2 w-12 h-2 bg-white/80 rounded-full" />
          </div>
          <div className="flex-1 p-3 flex flex-col gap-1.5">
            <div className="text-[10px] font-display font-medium text-[#202124] leading-tight">
              Project Name
            </div>
            <div className="text-[5.5px] text-[#5F6368]">Goals · Milestones · Team</div>
            <div className="mt-auto space-y-1">
              <div className="h-[2px] w-[70%] bg-[#279996]/60 rounded-full" />
              <div className="h-[2px] w-[52%] bg-[#DADCE0] rounded-full" />
            </div>
          </div>
        </div>
      );

    case 'notes':
      return (
        <div className="w-full h-full bg-white p-3.5 flex flex-col gap-2 text-left overflow-hidden border-t-[4px] border-t-[#1A73E8]">
          <div className="text-[9.5px] font-display font-semibold text-[#202124] leading-tight">
            Meeting Notes
          </div>
          <div className="space-y-1.5 pt-1">
            <div className="text-[5px] font-bold text-[#1A73E8]">AGENDA</div>
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-[#1A73E8]/70 shrink-0" />
                <div className="h-[2px] flex-1 bg-[#E8EAED] rounded-full" />
              </div>
            ))}
          </div>
          <div className="space-y-1.5 pt-1 mt-auto">
            <div className="text-[5px] font-bold text-[#1A73E8]">ACTION ITEMS</div>
            {[0, 1].map((i) => (
              <div key={i} className="flex items-center gap-1.5">
                <div className="w-2 h-2 rounded-[2px] border border-[#1A73E8] shrink-0" />
                <div className="h-[2px] flex-1 bg-[#E8EAED] rounded-full" />
              </div>
            ))}
          </div>
        </div>
      );

    case 'spec':
      return (
        <div className="w-full h-full bg-white p-3.5 flex flex-col gap-2 text-left overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[6px] font-mono text-[#1A73E8] font-semibold">RFC-04</span>
            <div className="w-8 h-1.5 bg-[#E8F0FE] rounded-full" />
          </div>
          <div className="text-[9px] font-display font-bold text-[#202124] leading-tight">
            Technical Spec
          </div>
          <div className="rounded-[4px] bg-[#1E293B] p-2 space-y-1">
            <div className="h-[2px] w-4/5 bg-[#7DD3FC] rounded-full" />
            <div className="h-[2px] w-3/5 bg-[#94A3B8] rounded-full" />
            <div className="h-[2px] w-2/3 bg-[#94A3B8] rounded-full" />
          </div>
          <div className="space-y-1 mt-auto">
            <div className="h-[2px] w-full bg-[#E8EAED] rounded-full" />
            <div className="h-[2px] w-[82%] bg-[#E8EAED] rounded-full" />
          </div>
        </div>
      );

    case 'budget':
      return (
        <div className="w-full h-full bg-white flex flex-col overflow-hidden text-left">
          <div className="bg-[#0F9D58] px-2.5 py-1.5 text-[7px] font-medium text-white truncate">
            Quarterly Budget
          </div>
          <div className="p-2 flex-1 flex flex-col justify-between gap-1.5">
            <div className="grid grid-cols-3 gap-0.5 text-[5.5px] font-mono tabular-nums text-[#3C4043]">
              <div className="bg-[#E6F4EA] px-1 py-0.5 font-semibold">Dept</div>
              <div className="bg-[#E6F4EA] px-1 py-0.5 text-right font-semibold">Plan</div>
              <div className="bg-[#E6F4EA] px-1 py-0.5 text-right font-semibold">Var</div>
              <div className="px-1 py-0.5">Eng</div>
              <div className="px-1 py-0.5 text-right">185k</div>
              <div className="px-1 py-0.5 text-right text-[#137333]">+13k</div>
              <div className="px-1 py-0.5">Cloud</div>
              <div className="px-1 py-0.5 text-right">42k</div>
              <div className="px-1 py-0.5 text-right text-[#C5221F]">-5k</div>
            </div>
            <div className="flex items-end gap-1 h-5">
              {[72, 42, 60, 32, 54].map((h, idx) => (
                <div
                  key={idx}
                  style={{ height: `${h}%` }}
                  className={`flex-1 rounded-t-[1px] ${idx === 1 ? 'bg-[#EA4335]' : 'bg-[#0F9D58]'}`}
                />
              ))}
            </div>
          </div>
        </div>
      );

    case 'pnl':
      return (
        <div className="w-full h-full bg-white p-2.5 flex flex-col justify-between overflow-hidden text-left">
          <div className="border-t-2 border-[#3C4043] pt-1 flex items-center justify-between">
            <span className="text-[7px] font-semibold text-[#202124]">Annual P&amp;L</span>
            <span className="text-[6px] font-mono text-[#0F9D58]">+24%</span>
          </div>
          <div className="flex items-end gap-1.5 flex-1 py-1.5 px-1">
            {[
              { a: 45, b: 22 },
              { a: 62, b: 34 },
              { a: 78, b: 44 },
              { a: 94, b: 58 },
            ].map((bar, idx) => (
              <div key={idx} className="flex-1 h-full flex items-end gap-0.5">
                <div style={{ height: `${bar.a}%` }} className="flex-1 bg-[#4285F4] rounded-t-[1px]" />
                <div style={{ height: `${bar.b}%` }} className="flex-1 bg-[#EA4335] rounded-t-[1px]" />
              </div>
            ))}
          </div>
          <div className="h-[2px] bg-[#E0E0E0] rounded-full" />
        </div>
      );

    case 'personal':
      return (
        <div className="w-full h-full bg-white p-2.5 flex items-center gap-2 overflow-hidden">
          <svg viewBox="0 0 48 48" className="w-11 h-11 shrink-0" aria-hidden="true">
            <circle cx="24" cy="24" r="16" fill="none" stroke="#E8EAED" strokeWidth="7" />
            <circle cx="24" cy="24" r="16" fill="none" stroke="#0F9D58" strokeWidth="7" strokeDasharray="40 100" />
            <circle cx="24" cy="24" r="16" fill="none" stroke="#4285F4" strokeWidth="7" strokeDasharray="28 100" strokeDashoffset="-40" />
            <circle cx="24" cy="24" r="16" fill="none" stroke="#FBBC04" strokeWidth="7" strokeDasharray="18 100" strokeDashoffset="-68" />
          </svg>
          <div className="flex-1 space-y-1">
            <div className="text-[6.5px] font-semibold text-[#202124]">Monthly</div>
            <div className="h-[2px] w-full bg-[#DADCE0] rounded-full" />
            <div className="h-[2px] w-4/5 bg-[#E8EAED] rounded-full" />
            <div className="h-[2px] w-3/5 bg-[#E8EAED] rounded-full" />
          </div>
        </div>
      );

    case 'pipeline':
    case 'schedule':
      return (
        <div className="w-full h-full bg-white flex flex-col overflow-hidden text-left">
          <div className="bg-[#188038] px-2.5 py-1 text-[6.5px] font-medium text-white">
            {template.previewVariant === 'pipeline' ? 'Pipeline tracker' : 'Schedule'}
          </div>
          <div className="p-2 flex-1 grid grid-cols-4 gap-0.5 content-start">
            {Array.from({ length: 16 }).map((_, idx) => (
              <div
                key={idx}
                className={`h-2 rounded-[1px] ${
                  idx < 4
                    ? 'bg-[#CEEAD6]'
                    : idx === 5 || idx === 10
                      ? 'bg-[#0F9D58]/30'
                      : 'bg-[#F1F3F4]'
                }`}
              />
            ))}
          </div>
        </div>
      );

    case 'series-a':
      return (
        <div className="w-full h-full bg-[#E5594D] p-3 flex flex-col justify-center items-center text-center relative overflow-hidden">
          <div className="text-[9.5px] font-display font-bold text-white leading-tight">
            Series A<br />Pitch Deck
          </div>
          <div className="mt-1.5 text-[5px] text-white/80">Problem · Traction · Ask</div>
        </div>
      );

    case 'overview':
      return (
        <div className="w-full h-full bg-[#112240] relative flex flex-col justify-end p-3 text-left overflow-hidden">
          <img
            src="/src/assets/images/slide_cover_architecture_1797803909540.jpg"
            alt=""
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-50 pointer-events-none"
          />
          <div className="relative z-10 text-[8.5px] font-display font-bold text-white leading-tight">
            Product Overview
          </div>
        </div>
      );

    case 'proposal':
      return (
        <div className="w-full h-full bg-white flex flex-col overflow-hidden text-left">
          <div className="px-2.5 pt-2.5 pb-1 text-[7.5px] font-display font-semibold text-[#202124]">
            Client Proposal
          </div>
          <div className="flex-1 grid grid-cols-3 gap-1 px-2.5 pb-2.5">
            <div className="bg-[#FDF1DF] border-t-2 border-[#E37400] p-1">
              <div className="h-[2px] w-full bg-[#E37400]/50 rounded-full" />
            </div>
            <div className="bg-[#FDF1DF] border-t-2 border-[#F4B400] p-1">
              <div className="h-[2px] w-full bg-[#F4B400]/60 rounded-full" />
            </div>
            <div className="bg-[#FDF1DF] border-t-2 border-[#E37400] p-1">
              <div className="h-[2px] w-full bg-[#E37400]/50 rounded-full" />
            </div>
          </div>
        </div>
      );

    case 'roadmap':
      return (
        <div className="w-full h-full bg-[#F8F9FA] flex overflow-hidden">
          <div className="w-[54%] p-2.5 flex flex-col justify-center gap-1.5 text-left">
            <div className="h-1 w-6 bg-[#E37400] rounded-full" />
            <div className="text-[7.5px] font-display font-bold text-[#202124] leading-tight">
              Launch Roadmap
            </div>
            <div className="h-[2px] w-4/5 bg-[#DADCE0] rounded-full" />
          </div>
          <div className="w-[46%] relative bg-[#202124]">
            <img
              src="/src/assets/images/slide_product_tablet_1797803908906.jpg"
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-90 pointer-events-none"
            />
          </div>
        </div>
      );

    case 'review':
      return (
        <div className="w-full h-full bg-[#3C4043] flex overflow-hidden text-left">
          <div className="w-[52%] p-2.5 flex flex-col justify-between">
            <div className="bg-[#34A853] px-1 py-0.5 text-[4.5px] font-bold text-white uppercase w-fit">
              Q4 Review
            </div>
            <div className="text-[7.5px] font-display font-semibold text-white leading-tight">
              Business Review
            </div>
          </div>
          <div className="w-[48%] bg-white p-2 flex flex-col gap-1 justify-center">
            <div className="h-[2px] w-full bg-[#DADCE0] rounded-full" />
            <div className="h-[2px] w-4/5 bg-[#E8EAED] rounded-full" />
            <div className="h-[2px] w-3/5 bg-[#E8EAED] rounded-full" />
          </div>
        </div>
      );

    case 'form-contact':
      return (
        <div className="w-full h-full bg-[#F0EBF8] p-2.5 flex flex-col gap-1.5 overflow-hidden text-left">
          <div className="bg-white rounded-[3px] border-t-[4px] border-t-[#673AB7] p-2 space-y-1">
            <div className="text-[7.5px] font-display font-semibold text-[#202124] truncate">Contact Info</div>
            <div className="h-[2px] w-3/4 bg-[#DADCE0] rounded-full" />
          </div>
          <div className="bg-white rounded-[3px] p-2 space-y-1.5 flex-1">
            <div className="h-[2px] w-1/2 bg-[#5F6368]/60 rounded-full" />
            <div className="h-px w-full bg-[#DADCE0]" />
            <div className="h-[2px] w-2/5 bg-[#5F6368]/60 rounded-full pt-0.5" />
            <div className="h-px w-full bg-[#DADCE0]" />
          </div>
        </div>
      );

    case 'form-rsvp':
      return (
        <div className="w-full h-full bg-[#E0F2F1] p-2.5 flex flex-col gap-1.5 overflow-hidden text-left">
          <div className="h-5 rounded-[3px] bg-gradient-to-r from-[#00796B] to-[#26A69A] flex items-center px-2">
            <span className="text-[7px] font-display font-semibold text-white truncate">Event RSVP</span>
          </div>
          <div className="bg-white rounded-[3px] p-2 space-y-1.5 flex-1">
            <div className="flex items-center gap-1.5">
              <div className="w-2 h-2 rounded-full border border-[#009688] flex items-center justify-center">
                <div className="w-1 h-1 rounded-full bg-[#009688]" />
              </div>
              <div className="h-[2px] w-2/3 bg-[#DADCE0] rounded-full" />
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-2 h-2 rounded-full border border-[#9AA0A6]" />
              <div className="h-[2px] w-1/2 bg-[#E8EAED] rounded-full" />
            </div>
          </div>
        </div>
      );

    case 'form-feedback':
      return (
        <div className="w-full h-full bg-[#ECEFF8] p-2.5 flex flex-col gap-1.5 overflow-hidden text-left">
          <div className="bg-white rounded-[3px] border-t-[4px] border-t-[#3F51B5] p-2">
            <div className="text-[7px] font-display font-semibold text-[#202124] truncate">Customer Feedback</div>
          </div>
          <div className="bg-white rounded-[3px] p-2 flex-1 flex flex-col justify-between">
            <div className="flex justify-between items-center gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <div key={n} className="flex flex-col items-center gap-0.5">
                  <span className="text-[5px] text-[#5F6368] tabular-nums">{n}</span>
                  <div className={`w-2 h-2 rounded-full border ${n === 5 ? 'border-[#3F51B5] bg-[#3F51B5]/30' : 'border-[#9AA0A6]'}`} />
                </div>
              ))}
            </div>
            <div className="h-[2px] w-3/4 bg-[#E8EAED] rounded-full" />
          </div>
        </div>
      );

    case 'form-quiz':
      return (
        <div className="w-full h-full bg-[#F0EBF8] p-2.5 flex flex-col gap-1.5 overflow-hidden text-left">
          <div className="bg-white rounded-[3px] border-t-[4px] border-t-[#673AB7] p-2 flex items-center justify-between">
            <span className="text-[7.5px] font-display font-semibold text-[#202124]">Pop Quiz</span>
            <span className="text-[5.5px] font-mono font-semibold text-[#673AB7]">50 pts</span>
          </div>
          <div className="bg-white rounded-[3px] p-2 space-y-1.5 flex-1">
            <div className="flex items-center gap-1.5">
              <div className="w-2 h-2 rounded-full bg-[#1E8E3E]" />
              <div className="h-[2px] w-3/5 bg-[#CEEAD6] rounded-full" />
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-2 h-2 rounded-full border border-[#9AA0A6]" />
              <div className="h-[2px] w-1/2 bg-[#E8EAED] rounded-full" />
            </div>
          </div>
        </div>
      );

    case 'doc-rich':
      return (
        <div className="w-full h-full bg-white p-3.5 flex flex-col gap-1.5 text-left overflow-hidden">
          <div className="h-1 w-7 rounded-full" style={{ backgroundColor: template.accent }} />
          <div className="text-[8.5px] font-display font-bold text-[#202124] leading-tight line-clamp-2">
            {template.name}
          </div>
          <div className="text-[5.5px] text-[#5F6368] leading-tight truncate">{template.subtitle}</div>
          <div className="h-px bg-[#E0E0E0] my-0.5" />
          <div className="space-y-1">
            <div className="h-[2.5px] w-full bg-[#DADCE0] rounded-full" />
            <div className="h-[2.5px] w-[88%] bg-[#E8EAED] rounded-full" />
            <div className="h-[2.5px] w-[72%] bg-[#E8EAED] rounded-full" />
          </div>
          <div className="grid grid-cols-3 gap-1 pt-1">
            <div className="h-3 rounded-[2px] bg-[#F1F3F4] border border-[#E0E0E0]" />
            <div className="h-3 rounded-[2px] bg-[#F1F3F4] border border-[#E0E0E0]" />
            <div className="h-3 rounded-[2px] bg-[#F1F3F4] border border-[#E0E0E0]" />
          </div>
          <div className="mt-auto space-y-1">
            <div className="h-[2.5px] w-[92%] bg-[#E8EAED] rounded-full" />
            <div className="h-[2.5px] w-[66%] bg-[#DADCE0] rounded-full" />
          </div>
        </div>
      );

    case 'sheet-rich':
      return (
        <div className="w-full h-full bg-white p-2.5 flex flex-col gap-1.5 text-left overflow-hidden">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[7.5px] font-display font-semibold text-[#202124] truncate">{template.name}</span>
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: template.accent }} />
          </div>
          <div className="grid grid-cols-4 gap-px bg-[#E0E0E0] border border-[#E0E0E0] rounded-[2px] overflow-hidden flex-1">
            {[0, 1, 2, 3].map((i) => (
              <div key={`h-${i}`} className="h-2.5" style={{ backgroundColor: i === 0 ? `${template.accent}22` : '#F1F3F4' }} />
            ))}
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={`c-${i}`} className="bg-white h-2.5 flex items-center px-0.5">
                <div className={`h-[2px] rounded-full ${i % 4 === 3 ? 'w-3/5 bg-[#CEEAD6]' : 'w-4/5 bg-[#E8EAED]'}`} />
              </div>
            ))}
          </div>
          <div className="flex items-end gap-1 h-4 pt-0.5">
            {[42, 74, 58, 92, 66, 80].map((h, i) => (
              <div key={i} className="flex-1 rounded-t-[1px]" style={{ height: `${h}%`, backgroundColor: i % 2 === 0 ? template.accent : `${template.accent}88` }} />
            ))}
          </div>
        </div>
      );

    case 'slide-dark':
    case 'slide-warm':
    case 'slide-rich': {
      const isDark = template.previewVariant === 'slide-dark';
      const isWarm = template.previewVariant === 'slide-warm';
      const bg = isDark ? '#0F172A' : isWarm ? '#FAF8F5' : '#112240';
      const titleColor = isWarm ? '#1C1917' : '#FFFFFF';
      const subColor = isWarm ? '#78716C' : '#CBD5E1';
      return (
        <div className="w-full h-full p-3 flex flex-col justify-between text-left overflow-hidden" style={{ backgroundColor: bg }}>
          <div className="flex items-center justify-between">
            <div className="w-6 h-1 rounded-full" style={{ backgroundColor: isDark || !isWarm ? '#38BDF8' : template.accent }} />
            <span className="text-[5px] font-mono opacity-80" style={{ color: subColor }}>5 slides</span>
          </div>
          <div className="space-y-0.5">
            <div className="text-[9.5px] font-display font-bold leading-tight line-clamp-2" style={{ color: titleColor }}>
              {template.name}
            </div>
            <div className="text-[5.5px] leading-tight truncate" style={{ color: subColor }}>
              {template.subtitle}
            </div>
          </div>
        </div>
      );
    }

    case 'form-rich':
    case 'form-quiz-rich': {
      const isQuiz = template.previewVariant === 'form-quiz-rich';
      return (
        <div className="w-full h-full p-2.5 flex flex-col gap-1.5 overflow-hidden text-left" style={{ backgroundColor: `${template.accent}16` }}>
          <div className="bg-white rounded-[3px] border-t-[4px] p-2 flex items-center justify-between gap-1" style={{ borderTopColor: template.accent }}>
            <span className="text-[7px] font-display font-semibold text-[#202124] truncate">{template.name}</span>
            {isQuiz && <span className="text-[5px] font-mono font-semibold shrink-0" style={{ color: template.accent }}>40 pts</span>}
          </div>
          <div className="bg-white rounded-[3px] p-2 space-y-1.5 flex-1">
            <div className="flex items-center gap-1.5">
              <div className="w-2 h-2 rounded-full border shrink-0" style={{ borderColor: template.accent, backgroundColor: isQuiz ? '#1E8E3E' : 'transparent' }} />
              <div className="h-[2px] w-2/3 bg-[#DADCE0] rounded-full" />
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-2 h-2 rounded-full border border-[#9AA0A6] shrink-0" />
              <div className="h-[2px] w-1/2 bg-[#E8EAED] rounded-full" />
            </div>
            <div className="h-[2px] w-4/5 bg-[#F1F3F4] rounded-full mt-auto" />
          </div>
        </div>
      );
    }

    default:
      return (
        <div className="w-full h-full bg-white flex items-center justify-center">
          <FourColorPlus className="w-10 h-10" />
        </div>
      );
  }
}

export function HomeTemplateCard({
  template,
  aspect,
  selected = false,
  disabled = false,
  onClick,
  testId,
}: HomeTemplateCardProps) {
  const { t } = useI18n();
  const isBlank = template.previewVariant === 'blank';
  const displayName = isBlank
    ? template.kind === 'doc'
      ? t('blankDoc')
      : template.kind === 'sheet'
        ? t('blankSheet')
        : template.kind === 'form'
          ? t('blankForm')
          : t('blankSlide')
    : template.name;

  const aspectClass =
    aspect === 'portrait'
      ? 'aspect-[3/4]'
      : aspect === 'sheet'
        ? 'aspect-[16/10]'
        : 'aspect-[16/9]';

  return (
    <button
      type="button"
      data-testid={testId ?? `home-template-${template.id}`}
      disabled={disabled}
      onClick={onClick}
      className="group text-left flex flex-col gap-2 min-w-0 shrink-0 focus:outline-none disabled:opacity-60 cursor-pointer"
    >
      <div
        className={`w-full ${aspectClass} rounded-[4px] bg-white border overflow-hidden transition-colors ${
          selected ? getSelectedBorder(template.kind) : `border-[#DADCE0] ${getHoverBorder(template.kind)}`
        }`}
      >
        <MiniPreviewArt template={template} aspect={aspect} />
      </div>
      <div className="px-0.5 min-w-0">
        <div className="text-[13.5px] font-medium text-[#202124] leading-tight truncate">
          {displayName}
        </div>
        {!isBlank && (
          <div className="text-[12px] text-[#5F6368] leading-tight truncate mt-0.5">
            {template.subtitle}
          </div>
        )}
      </div>
    </button>
  );
}
