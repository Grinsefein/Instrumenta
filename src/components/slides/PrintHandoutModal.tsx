import { useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import type { SlidePage, SlideTheme, SlideThemeBundle } from '../../lib/types';
import { renderSlideToSvgDataUrl } from '../../lib/slides/slideThumbnails';
import { ModalFrame } from '../shared/ModalFrame';

interface PrintHandoutModalProps {
  open: boolean;
  title: string;
  slides: SlidePage[];
  theme: SlideTheme;
  themeBundle: SlideThemeBundle;
  onClose: () => void;
}

const LAYOUT_OPTIONS: { count: 1 | 2 | 3 | 4 | 6 | 9; label: string }[] = [
  { count: 1, label: '1 / page' },
  { count: 2, label: '2 / page' },
  { count: 3, label: '3 + lines' },
  { count: 4, label: '4 / page' },
  { count: 6, label: '6 / page' },
  { count: 9, label: '9 / page' },
];

export function PrintHandoutModal({
  open,
  title,
  slides,
  theme,
  themeBundle,
  onClose,
}: PrintHandoutModalProps) {
  const [slidesPerPage, setSlidesPerPage] = useState<1 | 2 | 3 | 4 | 6 | 9>(4);
  const [includeNotes, setIncludeNotes] = useState(true);
  const [showSlideNumbers, setShowSlideNumbers] = useState(true);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');

  const slideDataUrls = useMemo(
    () =>
      slides.map((slide, idx) =>
        renderSlideToSvgDataUrl(slide, theme.background, {
          slideNumber: idx + 1,
          showSlideNumber: showSlideNumbers,
          themeBundle,
        }),
      ),
    [slides, theme.background, showSlideNumbers, themeBundle],
  );

  const pages = useMemo(() => {
    const out: { slide: SlidePage; idx: number; src: string }[][] = [];
    for (let i = 0; i < slides.length; i += slidesPerPage) {
      out.push(
        slides.slice(i, i + slidesPerPage).map((slide, offset) => ({
          slide,
          idx: i + offset,
          src: slideDataUrls[i + offset],
        })),
      );
    }
    return out;
  }, [slides, slidesPerPage, slideDataUrls]);

  if (!open) return null;

  const gridClass =
    slidesPerPage === 1
      ? 'grid-cols-1'
      : slidesPerPage === 2
        ? 'grid-cols-1'
        : slidesPerPage === 3
          ? 'grid-cols-1'
          : slidesPerPage === 4
            ? 'grid-cols-2'
            : slidesPerPage === 6
              ? orientation === 'landscape'
                ? 'grid-cols-3'
                : 'grid-cols-2'
              : 'grid-cols-3';

  return (
    <>
      <div className="print:hidden">
        <ModalFrame
          title="Print handouts preview"
          subtitle={`${slides.length} slide${slides.length === 1 ? '' : 's'} across ${pages.length} printable sheet${pages.length === 1 ? '' : 's'}`}
          onClose={onClose}
          maxWidth="max-w-5xl"
          footer={
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 rounded-full text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold bg-[#C2591A] text-white hover:bg-[#a64a14]"
              >
                <Printer className="w-3.5 h-3.5" />
                Print handouts
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div className="flex flex-wrap items-center gap-1.5">
                {LAYOUT_OPTIONS.map((opt) => (
                  <button
                    key={opt.count}
                    type="button"
                    onClick={() => setSlidesPerPage(opt.count)}
                    className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                      slidesPerPage === opt.count
                        ? 'bg-[#FEEFC3] border-[#C2591A] text-[#8F3E0D]'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-700">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeNotes}
                    onChange={(e) => setIncludeNotes(e.target.checked)}
                    className="accent-[#C2591A]"
                  />
                  Include notes
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSlideNumbers}
                    onChange={(e) => setShowSlideNumbers(e.target.checked)}
                    className="accent-[#C2591A]"
                  />
                  Slide numbers
                </label>
                <select
                  value={orientation}
                  onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}
                  className="h-7 px-2 rounded-lg border border-slate-200 bg-white text-xs"
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>
            </div>

            <div className="bg-slate-100 rounded-xl p-5 max-h-[60vh] overflow-y-auto space-y-6">
              {pages.map((page, pageIdx) => (
                <div
                  key={pageIdx}
                  className={`mx-auto bg-white shadow-md border border-slate-200 rounded-sm p-6 ${
                    orientation === 'landscape' ? 'w-full max-w-[780px] aspect-[11/8.5]' : 'w-full max-w-[580px] aspect-[8.5/11]'
                  } flex flex-col`}
                >
                  <div className="flex items-center justify-between text-[10px] text-slate-400 pb-2 mb-3 border-b border-slate-100">
                    <span className="truncate font-medium text-slate-600">{title}</span>
                    <span>Page {pageIdx + 1} of {pages.length}</span>
                  </div>
                  <div className={`flex-1 grid ${gridClass} gap-4 content-start`}>
                    {page.map((item) => (
                      <div
                        key={item.slide.id}
                        className={
                          slidesPerPage === 3
                            ? 'grid grid-cols-[1.1fr_1fr] gap-4 items-start'
                            : 'flex flex-col gap-1.5'
                        }
                      >
                        <div className="border border-slate-300 rounded-xs overflow-hidden bg-white">
                          <img src={item.src} alt={`Slide ${item.idx + 1}`} className="w-full h-auto block" />
                        </div>
                        {(includeNotes || slidesPerPage === 3) && (
                          <div className="text-[10px] leading-snug text-slate-600">
                            {showSlideNumbers && (
                              <span className="font-semibold text-slate-800 mr-1.5">Slide {item.idx + 1}</span>
                            )}
                            {item.slide.notes?.trim() ? (
                              <span className="whitespace-pre-wrap">{item.slide.notes}</span>
                            ) : slidesPerPage === 3 ? (
                              <div className="space-y-3 pt-2">
                                <div className="border-b border-slate-300" />
                                <div className="border-b border-slate-300" />
                                <div className="border-b border-slate-300" />
                                <div className="border-b border-slate-300" />
                              </div>
                            ) : null}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </ModalFrame>
      </div>

      {/* Print-only handout output */}
      <div className="hidden print:block fixed inset-0 bg-white z-[9999]">
        <style>{`@page { size: ${orientation}; margin: 12mm; }`}</style>
        {pages.map((page, pageIdx) => (
          <div
            key={pageIdx}
            style={{ breakAfter: pageIdx < pages.length - 1 ? 'page' : 'auto' }}
            className="w-full h-full flex flex-col p-2"
          >
            <div className="flex items-center justify-between text-[10pt] text-slate-500 pb-2 mb-3 border-b border-slate-300">
              <span className="font-semibold text-slate-800">{title}</span>
              <span>Page {pageIdx + 1} of {pages.length}</span>
            </div>
            <div className={`grid ${gridClass} gap-4 flex-1 content-start`}>
              {page.map((item) => (
                <div
                  key={item.slide.id}
                  className={
                    slidesPerPage === 3
                      ? 'grid grid-cols-[1.1fr_1fr] gap-4 items-start'
                      : 'flex flex-col gap-1'
                  }
                >
                  <div className="border border-slate-400 bg-white overflow-hidden">
                    <img src={item.src} alt={`Slide ${item.idx + 1}`} className="w-full h-auto block" />
                  </div>
                  {(includeNotes || slidesPerPage === 3) && (
                    <div className="text-[8.5pt] leading-snug text-slate-700">
                      {showSlideNumbers && (
                        <span className="font-semibold text-slate-900 mr-1.5">Slide {item.idx + 1}</span>
                      )}
                      {item.slide.notes?.trim() ? (
                        <span className="whitespace-pre-wrap">{item.slide.notes}</span>
                      ) : slidesPerPage === 3 ? (
                        <div className="space-y-4 pt-3">
                          <div className="border-b border-slate-400" />
                          <div className="border-b border-slate-400" />
                          <div className="border-b border-slate-400" />
                          <div className="border-b border-slate-400" />
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
