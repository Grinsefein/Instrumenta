import { useMemo } from 'react';
import { InputRule, mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AreaChart as AreaChartIcon,
  BarChart3,
  LineChart as LineChartIcon,
  Pencil,
  PieChart as PieChartIcon,
  Trash2,
} from 'lucide-react';
import {
  buildSeriesPalette,
  CHART_PRESETS,
  DEFAULT_CHART_CSV,
  normalizeChartType,
  parseChartCsv,
  type DocChartType,
} from '../../lib/docs/docStats';

export interface DocChartAttrs {
  title: string;
  chartType: DocChartType;
  csvData: string;
  accent: string;
  caption: string;
  showGrid: boolean;
  showLegend: boolean;
}

export const DEFAULT_DOC_CHART_ATTRS: DocChartAttrs = {
  title: CHART_PRESETS[0].title,
  chartType: 'bar',
  csvData: DEFAULT_CHART_CSV,
  accent: '#0B57D0',
  caption: CHART_PRESETS[0].caption,
  showGrid: true,
  showLegend: true,
};

export interface DocChartGraphicProps {
  chartType: DocChartType;
  csvData: string;
  accent?: string;
  showGrid?: boolean;
  showLegend?: boolean;
  height?: number;
}

const CHART_TYPE_OPTIONS: { value: DocChartType; label: string; icon: React.ReactNode }[] = [
  { value: 'bar', label: 'Bar', icon: <BarChart3 className="w-3.5 h-3.5" /> },
  { value: 'line', label: 'Line', icon: <LineChartIcon className="w-3.5 h-3.5" /> },
  { value: 'area', label: 'Area', icon: <AreaChartIcon className="w-3.5 h-3.5" /> },
  { value: 'pie', label: 'Pie', icon: <PieChartIcon className="w-3.5 h-3.5" /> },
];

export function DocChartGraphic({
  chartType,
  csvData,
  accent = '#0B57D0',
  showGrid = true,
  showLegend = true,
  height = 260,
}: DocChartGraphicProps) {
  const dataset = useMemo(() => parseChartCsv(csvData), [csvData]);
  const palette = useMemo(() => buildSeriesPalette(accent), [accent]);
  const normalizedType = normalizeChartType(chartType);

  if (dataset.data.length === 0 || dataset.series.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#C4C7C5] bg-[#F8FAFD] px-4 text-center"
      >
        <BarChart3 className="w-6 h-6 text-[#5F6368] mb-2" />
        <p className="text-sm font-medium text-[#1F1F1F]">No chartable data yet</p>
        <p className="text-xs text-[#5F6368] mt-1">Provide at least one category row with numeric values.</p>
      </div>
    );
  }

  const tooltipStyle = {
    backgroundColor: '#FFFFFF',
    border: '1px solid #DCE2EA',
    borderRadius: '12px',
    boxShadow: '0 6px 20px rgba(15, 23, 42, 0.12)',
    fontSize: '12px',
    fontVariantNumeric: 'tabular-nums',
    color: '#1F1F1F',
  } as const;

  const axisTick = { fill: '#5F6368', fontSize: 11 } as const;

  return (
    <div style={{ width: '100%', height }} className="min-w-0 [text-indent:0]">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        {normalizedType === 'bar' ? (
          <BarChart data={dataset.data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
            {showGrid && <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />}
            <XAxis dataKey="label" tick={axisTick} axisLine={{ stroke: '#DCE2EA' }} tickLine={false} />
            <YAxis tick={axisTick} axisLine={false} tickLine={false} width={44} />
            <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(11, 87, 208, 0.06)' }} />
            {showLegend && dataset.series.length > 1 && <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />}
            {dataset.series.map((key, idx) => (
              <Bar
                key={key}
                dataKey={key}
                fill={palette[idx % palette.length]}
                radius={[6, 6, 0, 0]}
                maxBarSize={48}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        ) : normalizedType === 'line' ? (
          <LineChart data={dataset.data} margin={{ top: 8, right: 14, left: 0, bottom: 4 }}>
            {showGrid && <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />}
            <XAxis dataKey="label" tick={axisTick} axisLine={{ stroke: '#DCE2EA' }} tickLine={false} />
            <YAxis tick={axisTick} axisLine={false} tickLine={false} width={44} />
            <Tooltip contentStyle={tooltipStyle} />
            {showLegend && dataset.series.length > 1 && <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />}
            {dataset.series.map((key, idx) => (
              <Line
                key={key}
                type="monotone"
                dataKey={key}
                stroke={palette[idx % palette.length]}
                strokeWidth={2.5}
                dot={{ r: 3.5, strokeWidth: 2, fill: '#FFFFFF' }}
                activeDot={{ r: 5 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        ) : normalizedType === 'area' ? (
          <AreaChart data={dataset.data} margin={{ top: 8, right: 14, left: 0, bottom: 4 }}>
            {showGrid && <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />}
            <XAxis dataKey="label" tick={axisTick} axisLine={{ stroke: '#DCE2EA' }} tickLine={false} />
            <YAxis tick={axisTick} axisLine={false} tickLine={false} width={44} />
            <Tooltip contentStyle={tooltipStyle} />
            {showLegend && dataset.series.length > 1 && <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />}
            {dataset.series.map((key, idx) => {
              const color = palette[idx % palette.length];
              return (
                <Area
                  key={key}
                  type="monotone"
                  dataKey={key}
                  stroke={color}
                  strokeWidth={2.25}
                  fill={color}
                  fillOpacity={0.14}
                  isAnimationActive={false}
                />
              );
            })}
          </AreaChart>
        ) : (
          <PieChart margin={{ top: 8, right: 12, left: 12, bottom: 4 }}>
            <Tooltip contentStyle={tooltipStyle} />
            {showLegend && <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />}
            <Pie
              data={dataset.data}
              dataKey={dataset.series[0]}
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius="42%"
              outerRadius="76%"
              paddingAngle={2}
              isAnimationActive={false}
            >
              {dataset.data.map((entry, idx) => (
                <Cell key={`${String(entry.label)}-${idx}`} fill={palette[idx % palette.length]} />
              ))}
            </Pie>
          </PieChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

interface DocChartOptions {
  canEdit: boolean;
  onEditChart?: (attrs: DocChartAttrs, update: (next: DocChartAttrs) => void) => void;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    docChart: {
      insertDocChart: (attrs?: Partial<DocChartAttrs>) => ReturnType;
    };
  }
}

function getPresetAttrsForType(rawType?: string): DocChartAttrs {
  const type = normalizeChartType(rawType);
  const matchingPreset = CHART_PRESETS.find((p) => p.type === type);
  if (matchingPreset) {
    return {
      title: matchingPreset.title,
      chartType: matchingPreset.type,
      csvData: matchingPreset.csv,
      accent: '#0B57D0',
      caption: matchingPreset.caption,
      showGrid: true,
      showLegend: true,
    };
  }
  return { ...DEFAULT_DOC_CHART_ATTRS, chartType: type };
}

function DocChartNodeView({ node, updateAttributes, deleteNode, selected, extension }: NodeViewProps) {
  const options = extension.options as DocChartOptions;
  const attrs: DocChartAttrs = {
    title: typeof node.attrs.title === 'string' && node.attrs.title.trim() ? node.attrs.title : 'Untitled chart',
    chartType: normalizeChartType(node.attrs.chartType as string),
    csvData: typeof node.attrs.csvData === 'string' ? node.attrs.csvData : DEFAULT_CHART_CSV,
    accent: typeof node.attrs.accent === 'string' ? node.attrs.accent : '#0B57D0',
    caption: typeof node.attrs.caption === 'string' ? node.attrs.caption : '',
    showGrid: node.attrs.showGrid !== false,
    showLegend: node.attrs.showLegend !== false,
  };

  const dataset = useMemo(() => parseChartCsv(attrs.csvData), [attrs.csvData]);

  const handleEdit = () => {
    options.onEditChart?.(attrs, (next) => {
      updateAttributes({ ...next });
    });
  };

  return (
    <NodeViewWrapper
      as="figure"
      data-type="doc-chart"
      data-testid="doc-chart-node"
      contentEditable={false}
      style={{ textIndent: 0 }}
      className="my-5 not-prose select-none [text-indent:0] break-inside-avoid"
    >
      <div
        className={`rounded-2xl border bg-white p-4 sm:p-5 transition-colors ${
          selected ? 'border-[#0B57D0] ring-2 ring-[#D3E3FD]' : 'border-[#DCE2EA] hover:border-[#C4C7C5]'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 mb-3">
          <div className="min-w-0 flex-1">
            <h4 className="font-display text-[15px] font-semibold text-[#1F1F1F] leading-snug sm:truncate">
              {attrs.title}
            </h4>
            <p className="text-[11px] text-[#5F6368] mt-0.5 tabular-nums sm:truncate">
              {dataset.data.length > 0
                ? `${dataset.data.length} ${dataset.data.length === 1 ? 'row' : 'rows'} · ${dataset.series.join(', ')}`
                : 'No numeric rows'}
            </p>
          </div>

          {options.canEdit && (
            <div className="no-print flex items-center gap-1 shrink-0">
              <div
                role="group"
                aria-label="Chart type"
                className="inline-flex items-center p-0.5 rounded-full bg-[#F1F5FA] border border-[#DCE2EA]"
              >
                {CHART_TYPE_OPTIONS.map((opt) => {
                  const active = attrs.chartType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      title={`${opt.label} chart`}
                      aria-label={`${opt.label} chart`}
                      aria-pressed={active}
                      onClick={() => updateAttributes({ chartType: opt.value })}
                      className={`p-1.5 rounded-full transition-colors ${
                        active ? 'bg-white text-[#0B57D0] shadow-xs' : 'text-[#5F6368] hover:text-[#1F1F1F]'
                      }`}
                    >
                      {opt.icon}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleEdit}
                data-testid="doc-chart-edit"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-medium text-[#1F1F1F] bg-[#F1F5FA] hover:bg-[#DCE4F0] transition-colors whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Edit</span>
              </button>

              <button
                type="button"
                onClick={() => deleteNode()}
                aria-label="Delete chart"
                title="Delete chart"
                className="p-1.5 rounded-full text-[#5F6368] hover:bg-[#FCE8E6] hover:text-[#B3261E] transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <DocChartGraphic
          chartType={attrs.chartType}
          csvData={attrs.csvData}
          accent={attrs.accent}
          showGrid={attrs.showGrid}
          showLegend={attrs.showLegend}
          height={260}
        />

        {attrs.caption.trim() && (
          <figcaption className="mt-2.5 text-xs text-[#5F6368] text-center leading-relaxed">
            {attrs.caption}
          </figcaption>
        )}
      </div>
    </NodeViewWrapper>
  );
}

export const DocChartExtension = Node.create<DocChartOptions>({
  name: 'docChart',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addOptions() {
    return {
      canEdit: true,
      onEditChart: undefined,
    };
  },

  addAttributes() {
    return {
      title: { default: DEFAULT_DOC_CHART_ATTRS.title },
      chartType: { default: DEFAULT_DOC_CHART_ATTRS.chartType },
      csvData: { default: DEFAULT_DOC_CHART_ATTRS.csvData },
      accent: { default: DEFAULT_DOC_CHART_ATTRS.accent },
      caption: { default: DEFAULT_DOC_CHART_ATTRS.caption },
      showGrid: { default: DEFAULT_DOC_CHART_ATTRS.showGrid },
      showLegend: { default: DEFAULT_DOC_CHART_ATTRS.showLegend },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-type="doc-chart"]',
        getAttrs: (el) => {
          if (!(el instanceof HTMLElement)) return false;
          const raw = el.getAttribute('data-chart-config');
          if (!raw) return { ...DEFAULT_DOC_CHART_ATTRS };
          try {
            const parsed = JSON.parse(raw) as Partial<DocChartAttrs>;
            return {
              title: typeof parsed.title === 'string' ? parsed.title : DEFAULT_DOC_CHART_ATTRS.title,
              chartType: normalizeChartType(parsed.chartType),
              csvData: typeof parsed.csvData === 'string' ? parsed.csvData : DEFAULT_DOC_CHART_ATTRS.csvData,
              accent: typeof parsed.accent === 'string' ? parsed.accent : '#0B57D0',
              caption: typeof parsed.caption === 'string' ? parsed.caption : '',
              showGrid: parsed.showGrid !== false,
              showLegend: parsed.showLegend !== false,
            };
          } catch {
            return { ...DEFAULT_DOC_CHART_ATTRS };
          }
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const config: DocChartAttrs = {
      title: String(HTMLAttributes.title ?? DEFAULT_DOC_CHART_ATTRS.title),
      chartType: normalizeChartType(HTMLAttributes.chartType as string),
      csvData: String(HTMLAttributes.csvData ?? DEFAULT_CHART_CSV),
      accent: String(HTMLAttributes.accent ?? '#0B57D0'),
      caption: String(HTMLAttributes.caption ?? ''),
      showGrid: HTMLAttributes.showGrid !== false,
      showLegend: HTMLAttributes.showLegend !== false,
    };
    return [
      'div',
      mergeAttributes({
        'data-type': 'doc-chart',
        'data-chart-config': JSON.stringify(config),
      }),
      config.title,
    ];
  },

  addCommands() {
    return {
      insertDocChart:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: {
              ...DEFAULT_DOC_CHART_ATTRS,
              ...attrs,
            },
          });
        },
    };
  },

  addInputRules() {
    const makeRule = (regex: RegExp) =>
      new InputRule({
        find: regex,
        handler: ({ range, match, state }) => {
          const full = match[0] ?? '';
          const leadingSpace = full.startsWith(' ') ? 1 : 0;
          const deleteFrom = range.from + leadingSpace;
          const deleteTo = range.to;
          const attrs = getPresetAttrsForType(match[1]);
          const node = this.type.create(attrs);
          state.tr.replaceRangeWith(deleteFrom, deleteTo, node);
        },
      });

    return [
      makeRule(/(?:^|\s)::chart(?:[-:](bar|line|area|pie))?\s$/),
      makeRule(/(?:^|\s)\/chart(?:[-:](bar|line|area|pie))?\s$/),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(DocChartNodeView);
  },
});
