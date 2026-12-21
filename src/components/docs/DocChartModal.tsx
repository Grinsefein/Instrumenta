import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AreaChart as AreaChartIcon,
  BarChart3,
  Check,
  LineChart as LineChartIcon,
  PieChart as PieChartIcon,
  X,
} from 'lucide-react';
import { ExpressiveColorPicker } from '../expressive/ExpressiveColorPicker';
import {
  CHART_PRESETS,
  normalizeChartType,
  parseChartCsv,
  type DocChartType,
} from '../../lib/docs/docStats';
import {
  DEFAULT_DOC_CHART_ATTRS,
  DocChartGraphic,
  type DocChartAttrs,
} from './DocChartExtension';

interface DocChartModalProps {
  open: boolean;
  mode: 'insert' | 'edit';
  initial?: DocChartAttrs;
  onClose: () => void;
  onSave: (attrs: DocChartAttrs) => void;
}

const CHART_TYPES: { id: DocChartType; label: string; icon: React.ReactNode }[] = [
  { id: 'bar', label: 'Bar', icon: <BarChart3 className="w-4 h-4" /> },
  { id: 'line', label: 'Line', icon: <LineChartIcon className="w-4 h-4" /> },
  { id: 'area', label: 'Area', icon: <AreaChartIcon className="w-4 h-4" /> },
  { id: 'pie', label: 'Pie', icon: <PieChartIcon className="w-4 h-4" /> },
];

export function DocChartModal({ open, mode, initial, onClose, onSave }: DocChartModalProps) {
  const [title, setTitle] = useState(DEFAULT_DOC_CHART_ATTRS.title);
  const [chartType, setChartType] = useState<DocChartType>(DEFAULT_DOC_CHART_ATTRS.chartType);
  const [csvData, setCsvData] = useState(DEFAULT_DOC_CHART_ATTRS.csvData);
  const [accent, setAccent] = useState(DEFAULT_DOC_CHART_ATTRS.accent);
  const [caption, setCaption] = useState(DEFAULT_DOC_CHART_ATTRS.caption);
  const [showGrid, setShowGrid] = useState(true);
  const [showLegend, setShowLegend] = useState(true);

  useEffect(() => {
    if (!open) return;
    const base = initial ?? DEFAULT_DOC_CHART_ATTRS;
    setTitle(base.title);
    setChartType(normalizeChartType(base.chartType));
    setCsvData(base.csvData);
    setAccent(base.accent || '#0B57D0');
    setCaption(base.caption || '');
    setShowGrid(base.showGrid !== false);
    setShowLegend(base.showLegend !== false);
  }, [open, initial]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const parsed = useMemo(() => parseChartCsv(csvData), [csvData]);
  const isValid = parsed.data.length > 0 && parsed.series.length > 0;

  if (!open || typeof document === 'undefined') return null;

  const applyPreset = (presetId: string) => {
    const preset = CHART_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setTitle(preset.title);
    setChartType(preset.type);
    setCsvData(preset.csv);
    setCaption(preset.caption);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;
    onSave({
      title: title.trim() || 'Untitled chart',
      chartType,
      csvData: csvData.trim(),
      accent,
      caption: caption.trim(),
      showGrid,
      showLegend,
    });
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1F1F1F]/40 backdrop-blur-[2px] p-0 sm:p-4 animate-m3-scrim"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="doc-chart-modal-title"
        data-testid="doc-chart-modal"
        className="w-full sm:max-w-3xl max-h-[92vh] flex flex-col bg-white rounded-t-[28px] sm:rounded-[28px] border border-[#E1E3E1] shadow-[0_12px_40px_rgba(15,23,42,0.22)] overflow-hidden animate-m3-pop"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 pt-5 pb-3.5 border-b border-[#EDF0F4] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#D3E3FD] text-[#0B57D0] flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="doc-chart-modal-title"
                className="font-display text-lg font-semibold text-[#1F1F1F] leading-tight truncate"
              >
                {mode === 'edit' ? 'Edit chart' : 'Insert chart'}
              </h2>
              <p className="text-xs text-[#5F6368] mt-0.5 truncate">
                Paste CSV or TSV data, or pick a starter dataset.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chart dialog"
            className="p-2 rounded-full text-[#444746] hover:bg-[#EDF2FA] transition-colors shrink-0 min-w-[40px] min-h-[40px] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form id="doc-chart-form" onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto thin-scrollbar p-5 sm:p-6">
          <div className="grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] gap-5">
            {/* Left: Type, Presets & Live Preview */}
            <div className="flex flex-col gap-4 min-w-0">
              <div>
                <div className="text-xs font-medium text-[#444746] mb-2">Chart type</div>
                <div
                  role="group"
                  aria-label="Chart type"
                  className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-[#F1F5FA] border border-[#DCE2EA]"
                >
                  {CHART_TYPES.map((item) => {
                    const active = chartType === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-testid={`chart-type-${item.id}`}
                        aria-pressed={active}
                        onClick={() => setChartType(item.id)}
                        className={`flex items-center justify-center gap-1.5 min-h-[40px] px-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-white text-[#0B57D0] shadow-[0_1px_3px_rgba(15,23,42,0.1)]'
                            : 'text-[#444746] hover:text-[#1F1F1F]'
                        }`}
                      >
                        {item.icon}
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-[#DCE2EA] bg-[#F8FAFD] p-3.5 sm:p-4">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-medium text-[#1F1F1F] truncate">
                    {title.trim() || 'Live preview'}
                  </span>
                  <span className="text-[11px] text-[#5F6368] tabular-nums shrink-0">
                    {parsed.data.length} {parsed.data.length === 1 ? 'row' : 'rows'}
                  </span>
                </div>
                <div className="rounded-xl bg-white border border-[#E6EAF0] p-2.5">
                  <DocChartGraphic
                    chartType={chartType}
                    csvData={csvData}
                    accent={accent}
                    showGrid={showGrid}
                    showLegend={showLegend}
                    height={220}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={showGrid}
                    onClick={() => setShowGrid((v) => !v)}
                    className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full text-xs font-medium border transition-colors ${
                      showGrid
                        ? 'bg-[#D3E3FD] border-[#A8C7FA] text-[#0842A0]'
                        : 'bg-white border-[#C4C7C5] text-[#444746] hover:bg-[#F8FAFD]'
                    }`}
                  >
                    {showGrid && <Check className="w-3.5 h-3.5" />}
                    <span>Gridlines</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={showLegend}
                    onClick={() => setShowLegend((v) => !v)}
                    className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full text-xs font-medium border transition-colors ${
                      showLegend
                        ? 'bg-[#D3E3FD] border-[#A8C7FA] text-[#0842A0]'
                        : 'bg-white border-[#C4C7C5] text-[#444746] hover:bg-[#F8FAFD]'
                    }`}
                  >
                    {showLegend && <Check className="w-3.5 h-3.5" />}
                    <span>Legend</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#444746]">Accent</span>
                  <ExpressiveColorPicker
                    testId="chart-accent-color"
                    ariaLabel="Chart accent color"
                    label="Chart accent color"
                    variant="row"
                    value={accent}
                    defaultHex="#0B57D0"
                    accent={accent}
                    previewText="Aa"
                    previewMode="background"
                    onChange={(hex) => setAccent(hex)}
                  />
                </div>
              </div>
            </div>

            {/* Right: Presets, Title, Data, Caption */}
            <div className="flex flex-col gap-3.5 min-w-0">
              <div>
                <div className="text-xs font-medium text-[#444746] mb-1.5">Starter datasets</div>
                <div className="flex flex-wrap gap-1.5">
                  {CHART_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`chart-preset-${preset.id}`}
                      onClick={() => applyPreset(preset.id)}
                      className="px-3 min-h-[34px] rounded-full text-xs font-medium border border-[#DCE2EA] bg-white text-[#1F1F1F] hover:bg-[#EDF2FA] hover:border-[#A8C7FA] transition-colors whitespace-nowrap"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block">
                <span className="block text-xs font-medium text-[#444746] mb-1.5">Title</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Quarterly Revenue vs Target ($k)"
                  data-testid="chart-title-input"
                  className="w-full h-10 px-3.5 rounded-xl border border-[#C4C7C5] bg-white text-sm text-[#1F1F1F] outline-none focus:border-[#0B57D0] focus:ring-2 focus:ring-[#D3E3FD]"
                />
              </label>

              <label className="block">
                <div className="flex items-baseline justify-between gap-2 mb-1.5">
                  <span className="text-xs font-medium text-[#444746]">Data (CSV or TSV)</span>
                  <span
                    className={`text-[11px] tabular-nums ${
                      isValid ? 'text-[#137333]' : 'text-[#B3261E]'
                    }`}
                  >
                    {isValid
                      ? `${parsed.data.length} rows · ${parsed.series.length} ${parsed.series.length === 1 ? 'series' : 'series'}`
                      : 'Add label, value rows'}
                  </span>
                </div>
                <textarea
                  rows={6}
                  value={csvData}
                  onChange={(e) => setCsvData(e.target.value)}
                  data-testid="chart-csv-input"
                  spellCheck={false}
                  placeholder={`Quarter, Revenue, Target\nQ1, 142, 120\nQ2, 186, 165`}
                  className="w-full p-3 rounded-xl border border-[#C4C7C5] bg-white text-xs font-mono leading-relaxed text-[#1F1F1F] outline-none focus:border-[#0B57D0] focus:ring-2 focus:ring-[#D3E3FD] resize-y"
                />
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-[#444746] mb-1.5">Caption (optional)</span>
                <input
                  type="text"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Source or brief takeaway shown below the chart"
                  className="w-full h-10 px-3.5 rounded-xl border border-[#C4C7C5] bg-white text-sm text-[#1F1F1F] outline-none focus:border-[#0B57D0] focus:ring-2 focus:ring-[#D3E3FD]"
                />
              </label>
            </div>
          </div>
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 sm:px-6 py-4 border-t border-[#EDF0F4] bg-[#F8FAFD] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 rounded-full text-sm font-medium text-[#444746] hover:bg-[#DCE4F0] transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="doc-chart-form"
            disabled={!isValid}
            data-testid="chart-save-btn"
            className="min-h-[42px] px-5 rounded-full text-sm font-medium bg-[#0B57D0] text-white hover:bg-[#0842A0] disabled:opacity-40 transition-colors"
          >
            {mode === 'edit' ? 'Update chart' : 'Insert chart'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
