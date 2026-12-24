import { useMemo, useState } from 'react';
import { GitBranch, Plus, Trash2 } from 'lucide-react';
import type { SlideElement, SlideThemeBundle, ThemeColorToken } from '../../lib/types';
import {
  THEME_COLOR_TOKENS,
  ensureThemeTokens,
  generateSmartDiagramElements,
  type SmartDiagramItem,
  type SmartDiagramKind,
} from '../../lib/slides/themeCascade';
import { renderSlideToSvgDataUrl } from '../../lib/slides/slideThumbnails';
import { uid } from '../../lib/slides/themes';
import { ModalFrame } from '../shared/ModalFrame';

interface SmartDiagramModalProps {
  open: boolean;
  bundle: SlideThemeBundle;
  onInsert: (elements: SlideElement[]) => void;
  onClose: () => void;
}

const DEFAULT_ITEMS: Record<SmartDiagramKind, SmartDiagramItem[]> = {
  timeline: [
    { id: 'd1', title: 'Q1', subtitle: 'Discovery' },
    { id: 'd2', title: 'Q2', subtitle: 'Prototype' },
    { id: 'd3', title: 'Q3', subtitle: 'Beta launch' },
    { id: 'd4', title: 'Q4', subtitle: 'Scale' },
  ],
  process: [
    { id: 'd1', title: 'Research', subtitle: 'User needs' },
    { id: 'd2', title: 'Design', subtitle: 'Core flows' },
    { id: 'd3', title: 'Build', subtitle: 'Ship & test' },
    { id: 'd4', title: 'Measure', subtitle: 'Iterate fast' },
  ],
  hierarchy: [
    { id: 'd1', title: 'VP Product', subtitle: 'Leadership' },
    { id: 'd2', title: 'Design', subtitle: 'UX & Brand' },
    { id: 'd3', title: 'Engineering', subtitle: 'Core Platform' },
    { id: 'd4', title: 'Data', subtitle: 'Analytics' },
  ],
  cycle: [
    { id: 'd1', title: 'Plan', subtitle: 'Set goals' },
    { id: 'd2', title: 'Execute', subtitle: 'Deliver work' },
    { id: 'd3', title: 'Review', subtitle: 'Inspect metrics' },
    { id: 'd4', title: 'Adapt', subtitle: 'Refine plan' },
  ],
};

export function SmartDiagramModal({ open, bundle, onInsert, onClose }: SmartDiagramModalProps) {
  const [kind, setKind] = useState<SmartDiagramKind>('process');
  const [accentToken, setAccentToken] = useState<ThemeColorToken>('accent1');
  const [items, setItems] = useState<SmartDiagramItem[]>(DEFAULT_ITEMS.process);

  const colors = bundle.theme.colors ?? ensureThemeTokens(bundle.theme).colors;

  const previewElements = useMemo(
    () => generateSmartDiagramElements({ kind, items, accentToken, bundle }),
    [kind, items, accentToken, bundle],
  );

  const previewUrl = useMemo(
    () =>
      renderSlideToSvgDataUrl(
        { id: 'diag-preview', notes: '', elements: previewElements },
        colors.light1,
        { themeBundle: bundle },
      ),
    [previewElements, colors.light1, bundle],
  );

  if (!open) return null;

  const switchKind = (next: SmartDiagramKind) => {
    setKind(next);
    setItems(DEFAULT_ITEMS[next].map((it) => ({ ...it })));
  };

  return (
    <ModalFrame
      title="Insert smart diagram"
      icon={<GitBranch className="w-4 h-4 text-[#C2591A]" />}
      onClose={onClose}
      maxWidth="max-w-3xl"
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="space-y-3">
          <div>
            <span className="block text-[11px] font-medium text-[#5F6368] mb-1.5">Diagram type</span>
            <div className="grid grid-cols-2 gap-1.5">
              {([
                ['process', 'Process'],
                ['timeline', 'Timeline'],
                ['hierarchy', 'Hierarchy'],
                ['cycle', 'Cycle'],
              ] as [SmartDiagramKind, string][]).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => switchKind(k)}
                  className={`px-3 py-2 rounded-xl border text-left font-medium cursor-pointer ${
                    kind === k ? 'border-[#C2591A] bg-[#FEF0E6] text-[#8F3E0D]' : 'border-[#E1E3E1] hover:bg-[#F8FAFD]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-[11px] font-medium text-[#5F6368] mb-1.5">Theme color</span>
            <div className="flex flex-wrap gap-1.5">
              {THEME_COLOR_TOKENS.filter((t) => t.group === 'accent').map((tok) => (
                <button
                  key={tok.token}
                  type="button"
                  onClick={() => setAccentToken(tok.token)}
                  style={{ backgroundColor: colors[tok.token] }}
                  aria-label={tok.label}
                  className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                    accentToken === tok.token ? 'border-[#1F1F1F] scale-110' : 'border-white shadow-xs'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#5F6368]">Nodes ({items.length})</span>
              {items.length < 6 && (
                <button
                  type="button"
                  onClick={() =>
                    setItems((prev) => [...prev, { id: uid('d'), title: `Step ${prev.length + 1}`, subtitle: 'Detail' }])
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C2591A] hover:underline cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Add node
                </button>
              )}
            </div>
            <div className="max-h-48 overflow-y-auto thin-scrollbar space-y-1.5 pr-1">
              {items.map((item, i) => (
                <div key={item.id} className="flex items-center gap-1.5">
                  <input
                    value={item.title}
                    onChange={(e) =>
                      setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, title: e.target.value } : it)))
                    }
                    placeholder="Title"
                    className="w-28 px-2 py-1.5 border border-[#DADCE0] rounded-lg text-xs outline-none focus:border-[#C2591A]"
                  />
                  <input
                    value={item.subtitle ?? ''}
                    onChange={(e) =>
                      setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, subtitle: e.target.value } : it)))
                    }
                    placeholder="Subtitle"
                    className="flex-1 min-w-0 px-2 py-1.5 border border-[#DADCE0] rounded-lg text-xs outline-none focus:border-[#C2591A]"
                  />
                  {items.length > 2 && (
                    <button
                      type="button"
                      onClick={() => setItems((prev) => prev.filter((_, idx) => idx !== i))}
                      aria-label="Remove node"
                      className="p-1 text-[#5F6368] hover:text-[#B3261E] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3">
          <div>
            <span className="block text-[11px] font-medium text-[#5F6368] mb-1.5">Live preview</span>
            <img
              src={previewUrl}
              alt="Diagram preview"
              className="w-full aspect-video rounded-xl border border-[#DADCE0] bg-white object-cover shadow-xs"
            />
            <p className="text-[11px] text-[#5F6368] mt-2">
              Inserted as grouped editable shapes &amp; magnetic connectors — double-click to edit any node.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-full border border-[#DADCE0] hover:bg-[#F8FAFD] text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onInsert(previewElements);
                onClose();
              }}
              className="px-5 py-1.5 rounded-full bg-[#C2591A] hover:bg-[#A14611] text-white text-xs font-medium cursor-pointer"
            >
              Insert diagram
            </button>
          </div>
        </div>
      </div>
    </ModalFrame>
  );
}
