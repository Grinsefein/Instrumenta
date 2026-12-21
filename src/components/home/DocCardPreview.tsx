import type { DocMeta } from '../../lib/types';

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function DocCardPreview({ doc }: { doc: DocMeta }) {
  const h = hashStr(doc.id + doc.title);

  if (doc.kind === 'sheet') {
    return (
      <div className="w-full h-full bg-white p-3 flex flex-col gap-1.5 overflow-hidden select-none">
        <div className="flex items-center justify-between border-b border-[#E0E0E0] pb-1.5">
          <span className="text-[8px] font-semibold text-[#137333] truncate max-w-[75%]">
            {doc.title}
          </span>
          <span className="text-[7px] font-mono text-[#5F6368]">fx</span>
        </div>
        <div className="grid grid-cols-4 gap-px bg-[#E0E0E0] border border-[#E0E0E0] text-[6.5px] font-mono tabular-nums overflow-hidden flex-1">
          {['Item', 'Q1', 'Q2', 'Sum'].map((col) => (
            <div key={col} className="bg-[#E6F4EA] px-1.5 py-1 font-semibold text-[#137333] truncate">
              {col}
            </div>
          ))}
          {Array.from({ length: 16 }).map((_, idx) => {
            const isLabel = idx % 4 === 0;
            const n = ((h + idx * 17) % 90) + 10;
            return (
              <div
                key={idx}
                className={`bg-white px-1.5 py-1 truncate ${
                  isLabel ? 'font-sans text-[#3C4043]' : 'text-right text-[#5F6368]'
                }`}
              >
                {isLabel ? `Row ${Math.floor(idx / 4) + 1}` : `$${n}k`}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (doc.kind === 'slide') {
    const dark = h % 2 === 0;
    return (
      <div
        className={`w-full h-full p-4 flex flex-col justify-between overflow-hidden select-none relative ${
          dark ? 'bg-[#0F172A] text-white' : 'bg-[#FAF8F5] text-[#202124]'
        }`}
      >
        <div className={`w-8 h-1 rounded-full ${dark ? 'bg-[#F4B400]' : 'bg-[#E37400]'}`} />
        <div className="space-y-1.5">
          <div className="text-[12px] font-display font-bold leading-tight line-clamp-2">
            {doc.title}
          </div>
          <div className={`text-[7.5px] ${dark ? 'text-slate-300' : 'text-[#5F6368]'}`}>
            {doc.ownerName}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <div className={`h-1.5 w-10 rounded-full ${dark ? 'bg-white/25' : 'bg-[#DADCE0]'}`} />
          <div className={`h-1.5 w-6 rounded-full ${dark ? 'bg-white/15' : 'bg-[#E8EAED]'}`} />
        </div>
      </div>
    );
  }

  if (doc.kind === 'form') {
    const count = doc.responseCount ?? 0;
    return (
      <div className="w-full h-full bg-[#F0EBF8] p-3 flex flex-col gap-2 overflow-hidden select-none">
        <div className="bg-white rounded-[4px] border border-[#E1D8F1] border-t-[5px] border-t-[#673AB7] p-2.5 flex flex-col gap-1">
          <div className="text-[10px] font-display font-semibold text-[#202124] leading-snug line-clamp-1">
            {doc.title}
          </div>
          <div className="h-[2.5px] w-3/4 bg-[#E0E0E0] rounded-full" />
        </div>
        <div className="bg-white rounded-[4px] border border-[#E1D8F1] p-2.5 flex flex-col gap-2 flex-1">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="flex items-center gap-2">
              <div
                className={`w-2.5 h-2.5 rounded-full border shrink-0 ${
                  idx === 0 ? 'border-[#673AB7] bg-[#673AB7]/25' : 'border-[#9AA0A6]'
                }`}
              />
              <div className={`h-[3px] rounded-full ${idx === 0 ? 'w-3/4 bg-[#DADCE0]' : 'w-1/2 bg-[#E8EAED]'}`} />
            </div>
          ))}
          <div className="mt-auto pt-1 flex items-center justify-between text-[7.5px] font-medium text-[#673AB7] tabular-nums">
            <span>{count} {count === 1 ? 'response' : 'responses'}</span>
            {doc.linkedSheetId && <span className="text-[#137333]">Sheet linked</span>}
          </div>
        </div>
      </div>
    );
  }

  // Portrait Docs paper preview matching image_128fb779.png
  const lineWidths = [
    'w-full',
    'w-[94%]',
    'w-[98%]',
    'w-[88%]',
    'w-[92%]',
    'w-[76%]',
  ];

  return (
    <div className="w-full h-full bg-[#F8F9FA] p-2.5 flex justify-center overflow-hidden select-none">
      <div className="w-full h-full bg-white border border-[#E8EAED] px-4 py-4 flex flex-col gap-2 overflow-hidden">
        <div className="text-[10.5px] font-display font-bold text-[#202124] leading-snug line-clamp-2">
          {doc.title}
        </div>
        <div className="space-y-1.5 pt-0.5">
          {lineWidths.slice(0, 4).map((w, i) => (
            <div key={i} className={`h-[3px] ${w} bg-[#DADCE0] rounded-full`} />
          ))}
        </div>
        <div className="pt-1.5 space-y-1.5">
          <div className="h-[4px] w-[42%] bg-[#5F6368]/60 rounded-full" />
          {lineWidths.slice(1, 5).map((w, i) => (
            <div key={i} className={`h-[3px] ${w} bg-[#E8EAED] rounded-full`} />
          ))}
        </div>
        <div className="pt-1.5 grid grid-cols-3 gap-1 border-t border-[#F1F3F4]">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className={`h-3 rounded-[1px] ${i < 3 ? 'bg-[#E8F0FE]' : 'bg-[#F8F9FA] border border-[#E8EAED]'}`}
            />
          ))}
        </div>
        <div className="mt-auto space-y-1">
          <div className="h-[3px] w-[90%] bg-[#E8EAED] rounded-full" />
          <div className="h-[3px] w-[62%] bg-[#E8EAED] rounded-full" />
        </div>
      </div>
    </div>
  );
}
