import { useMemo, useState } from 'react';
import {
  BarChart2,
  Filter,
  Plus,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ChartType,
  PivotAggKind,
  SheetChart,
  SheetSlicer,
} from '../../lib/types';
import { colToLetter, parseRange } from '../../lib/sheets/formulaEngine';
import { computeColumnStats, computePivotTable } from '../../lib/sheets/dataTools';
import { ChartView } from '../ChartView';

interface SidebarShellProps {
  title: string;
  icon: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}

function SidebarShell({ title, icon, onClose, children }: SidebarShellProps) {
  return (
    <aside className="w-80 bg-white border-l border-[#E1E3E1] flex flex-col shrink-0 shadow-[-2px_0_12px_rgba(15,23,42,0.04)] z-20">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#E8EAED]">
        <div className="flex items-center gap-2">
          {icon}
          <h3 className="text-sm font-semibold text-[#1F1F1F]">{title}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${title}`}
          className="p-1 rounded-full text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">{children}</div>
    </aside>
  );
}

// --- Pivot Table Builder Sidebar ---
interface PivotSidebarProps {
  defaultRange: string;
  getCellDisplay: (row: number, col: number) => string;
  onInsertPivotSheet: (name: string, headers: string[], rows: (string | number)[][], totalsRow: (string | number)[]) => void;
  onClose: () => void;
  canEdit: boolean;
}

export function PivotTableSidebar({
  defaultRange,
  getCellDisplay,
  onInsertPivotSheet,
  onClose,
  canEdit,
}: PivotSidebarProps) {
  const [sourceRange, setSourceRange] = useState(defaultRange || 'A1:F20');
  const [rowCol, setRowCol] = useState(0);
  const [colCol, setColCol] = useState<number>(-1);
  const [valueCol, setValueCol] = useState(1);
  const [agg, setAgg] = useState<PivotAggKind>('sum');

  const sourceMatrix = useMemo(() => {
    const rng = parseRange(sourceRange.includes(':') ? sourceRange : `${sourceRange}:${sourceRange}`);
    if (!rng) return [] as string[][];
    const mat: string[][] = [];
    const maxR = Math.min(rng.r2, rng.r1 + 500);
    const maxC = Math.min(rng.c2, rng.c1 + 30);
    for (let r = rng.r1; r <= maxR; r++) {
      const row: string[] = [];
      for (let c = rng.c1; c <= maxC; c++) {
        row.push(getCellDisplay(r, c));
      }
      if (row.some((cell) => cell !== '')) mat.push(row);
    }
    return mat;
  }, [sourceRange, getCellDisplay]);

  const headers = sourceMatrix[0] ?? [];
  const pivot = useMemo(
    () =>
      computePivotTable(sourceMatrix, {
        rowCol: Math.min(rowCol, Math.max(0, headers.length - 1)),
        colCol: colCol >= 0 && colCol < headers.length ? colCol : undefined,
        valueCol: Math.min(valueCol, Math.max(0, headers.length - 1)),
        agg,
      }),
    [sourceMatrix, rowCol, colCol, valueCol, agg, headers.length],
  );

  return (
    <SidebarShell
      title="Pivot table editor"
      icon={<Table2 className="w-4 h-4 text-[#137333]" />}
      onClose={onClose}
    >
      <div>
        <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Source data range</label>
        <input
          value={sourceRange}
          onChange={(e) => setSourceRange(e.target.value.toUpperCase())}
          className="w-full px-3 py-1.5 text-xs font-mono border border-[#DADCE0] rounded-lg outline-none focus:border-[#137333]"
        />
      </div>

      <div className="grid grid-cols-1 gap-2.5 p-3 rounded-xl bg-[#F8FAFD] border border-[#E8EAED]">
        <div>
          <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Rows</label>
          <select
            value={rowCol}
            onChange={(e) => setRowCol(Number(e.target.value))}
            className="w-full px-2.5 py-1.5 text-xs border border-[#DADCE0] rounded-lg bg-white outline-none focus:border-[#137333]"
          >
            {headers.map((h, i) => (
              <option key={i} value={i}>{h || `Column ${colToLetter(i)}`}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Columns (optional)</label>
          <select
            value={colCol}
            onChange={(e) => setColCol(Number(e.target.value))}
            className="w-full px-2.5 py-1.5 text-xs border border-[#DADCE0] rounded-lg bg-white outline-none focus:border-[#137333]"
          >
            <option value={-1}>None</option>
            {headers.map((h, i) => (
              <option key={i} value={i}>{h || `Column ${colToLetter(i)}`}</option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-[1fr_92px] gap-2">
          <div>
            <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Values</label>
            <select
              value={valueCol}
              onChange={(e) => setValueCol(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 text-xs border border-[#DADCE0] rounded-lg bg-white outline-none focus:border-[#137333]"
            >
              {headers.map((h, i) => (
                <option key={i} value={i}>{h || `Column ${colToLetter(i)}`}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Summarize</label>
            <select
              value={agg}
              onChange={(e) => setAgg(e.target.value as PivotAggKind)}
              className="w-full px-2 py-1.5 text-xs border border-[#DADCE0] rounded-lg bg-white outline-none focus:border-[#137333]"
            >
              <option value="sum">SUM</option>
              <option value="count">COUNT</option>
              <option value="average">AVG</option>
              <option value="min">MIN</option>
              <option value="max">MAX</option>
            </select>
          </div>
        </div>
      </div>

      <div className="border border-[#E8EAED] rounded-xl overflow-hidden">
        <div className="px-3 py-1.5 bg-[#F8FAFD] border-b border-[#E8EAED] text-[11px] font-semibold text-[#5F6368]">
          Live preview ({pivot.rows.length} groups)
        </div>
        <div className="overflow-x-auto max-h-60">
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr className="bg-[#E6F4EA] text-[#0D5524]">
                {pivot.headers.map((h, i) => (
                  <th key={i} className="px-2 py-1.5 text-left font-semibold border-b border-[#CEEAD6] whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pivot.rows.slice(0, 20).map((r, ri) => (
                <tr key={ri} className="border-b border-[#F1F3F4]">
                  {r.map((cell, ci) => (
                    <td key={ci} className={`px-2 py-1 whitespace-nowrap ${ci > 0 ? 'text-right font-mono' : ''}`}>{String(cell)}</td>
                  ))}
                </tr>
              ))}
              <tr className="bg-[#F8FAFD] font-semibold">
                {pivot.totalsRow.map((cell, ci) => (
                  <td key={ci} className={`px-2 py-1.5 whitespace-nowrap ${ci > 0 ? 'text-right font-mono' : ''}`}>{String(cell)}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <button
        type="button"
        disabled={!canEdit || pivot.rows.length === 0}
        onClick={() => onInsertPivotSheet('Pivot Table', pivot.headers, pivot.rows, pivot.totalsRow)}
        className="w-full py-2 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0D5524] disabled:opacity-40 cursor-pointer"
      >
        Insert into new sheet
      </button>
    </SidebarShell>
  );
}

// --- Column Stats Histogram Sidebar ---
interface ColumnStatsSidebarProps {
  colIndex: number;
  headerName: string;
  values: string[];
  onClose: () => void;
}

export function ColumnStatsSidebar({ colIndex, headerName, values, onClose }: ColumnStatsSidebarProps) {
  const stats = useMemo(() => computeColumnStats(values), [values]);
  const maxBinCount = Math.max(1, ...stats.histogram.map((b) => b.count));
  const maxFreqCount = Math.max(1, ...stats.frequencies.map((f) => f.count));

  return (
    <SidebarShell
      title="Column stats"
      icon={<BarChart2 className="w-4 h-4 text-[#137333]" />}
      onClose={onClose}
    >
      <div className="px-3 py-2 rounded-xl bg-[#E6F4EA] text-[#0D5524]">
        <div className="text-[11px] font-medium opacity-80">Column {colToLetter(colIndex)}</div>
        <div className="text-sm font-semibold truncate">{headerName || `Column ${colToLetter(colIndex)}`}</div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[
          ['Total', stats.nonEmptyCount],
          ['Empty', stats.emptyCount],
          ['Unique', stats.uniqueCount],
        ].map(([label, val]) => (
          <div key={String(label)} className="p-2.5 rounded-xl bg-[#F8FAFD] border border-[#E8EAED] text-center">
            <div className="text-[10px] uppercase tracking-wide text-[#5F6368]">{label}</div>
            <div className="text-sm font-semibold text-[#1F1F1F] font-mono mt-0.5">{val}</div>
          </div>
        ))}
      </div>

      {stats.histogram.length > 0 && (
        <div className="p-3 rounded-xl border border-[#E8EAED] space-y-2">
          <div className="text-xs font-semibold text-[#1F1F1F]">Distribution histogram</div>
          <div className="flex items-end gap-1 h-28 pt-2">
            {stats.histogram.map((bin, i) => {
              const pct = Math.max(4, Math.round((bin.count / maxBinCount) * 100));
              return (
                <div key={i} className="flex-1 flex flex-col items-center justify-end h-full group" title={`${bin.label}: ${bin.count}`}>
                  <div className="text-[9px] font-mono text-[#5F6368] mb-0.5">{bin.count > 0 ? bin.count : ''}</div>
                  <div className="w-full rounded-t bg-[#137333]/85 group-hover:bg-[#0D5524] transition-colors" style={{ height: `${pct}%` }} />
                </div>
              );
            })}
          </div>
          <div className="flex justify-between text-[10px] font-mono text-[#5F6368] tabular-nums">
            <span>{stats.min !== null ? stats.min.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '—'}</span>
            <span>{stats.max !== null ? stats.max.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '—'}</span>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-2 border-t border-[#F1F3F4] text-[11px]">
            <div className="flex justify-between gap-2 min-w-0">
              <span className="text-[#5F6368] shrink-0">Sum</span>
              <span className="font-mono font-medium tabular-nums truncate">{stats.sum !== null ? stats.sum.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '—'}</span>
            </div>
            <div className="flex justify-between gap-2 min-w-0">
              <span className="text-[#5F6368] shrink-0">Avg</span>
              <span className="font-mono font-medium tabular-nums truncate">{stats.avg !== null ? stats.avg.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '—'}</span>
            </div>
            <div className="flex justify-between gap-2 min-w-0">
              <span className="text-[#5F6368] shrink-0">Median</span>
              <span className="font-mono font-medium tabular-nums truncate">{stats.median !== null ? stats.median.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '—'}</span>
            </div>
            <div className="flex justify-between gap-2 min-w-0">
              <span className="text-[#5F6368] shrink-0">Numeric</span>
              <span className="font-mono font-medium tabular-nums truncate">{stats.numericCount}</span>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <div className="text-xs font-semibold text-[#1F1F1F]">Top values</div>
        {stats.frequencies.length === 0 ? (
          <p className="text-xs text-[#5F6368]">No values found in this column.</p>
        ) : (
          stats.frequencies.map((f) => (
            <div key={f.value} className="space-y-0.5">
              <div className="flex justify-between text-[11px]">
                <span className="truncate pr-2 text-[#1F1F1F]">{f.value}</span>
                <span className="font-mono text-[#5F6368] shrink-0">{f.count}</span>
              </div>
              <div className="h-1.5 w-full bg-[#F1F3F4] rounded-full overflow-hidden">
                <div className="h-full bg-[#137333] rounded-full" style={{ width: `${Math.round((f.count / maxFreqCount) * 100)}%` }} />
              </div>
            </div>
          ))
        )}
      </div>
    </SidebarShell>
  );
}

// --- Slicers Sidebar ---
interface SlicersSidebarProps {
  slicers: SheetSlicer[];
  columnHeaders: string[];
  getUniqueValuesForCol: (col: number) => string[];
  onAddSlicer: (col: number, title: string) => void;
  onUpdateSlicerValues: (id: string, selectedValues: string[]) => void;
  onDeleteSlicer: (id: string) => void;
  onClose: () => void;
}

export function SlicersSidebar({
  slicers,
  columnHeaders,
  getUniqueValuesForCol,
  onAddSlicer,
  onUpdateSlicerValues,
  onDeleteSlicer,
  onClose,
}: SlicersSidebarProps) {
  const [newCol, setNewCol] = useState(0);

  return (
    <SidebarShell
      title="Slicers"
      icon={<Filter className="w-4 h-4 text-[#137333]" />}
      onClose={onClose}
    >
      <div className="flex gap-2">
        <select
          value={newCol}
          onChange={(e) => setNewCol(Number(e.target.value))}
          className="flex-1 px-2.5 py-1.5 text-xs border border-[#DADCE0] rounded-lg bg-white outline-none focus:border-[#137333]"
        >
          {columnHeaders.map((h, i) => (
            <option key={i} value={i}>{colToLetter(i)}: {h || `Col ${i + 1}`}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => onAddSlicer(newCol, columnHeaders[newCol] || `Column ${colToLetter(newCol)}`)}
          className="px-3 py-1.5 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0D5524] flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add
        </button>
      </div>

      {slicers.length === 0 ? (
        <p className="text-xs text-[#5F6368]">Add a slicer to quickly filter rows by clicking category buttons without changing other users&apos; view.</p>
      ) : (
        slicers.map((sl) => {
          const uniq = getUniqueValuesForCol(sl.col);
          return (
            <div key={sl.id} className="p-3 rounded-xl border border-[#E8EAED] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-[#1F1F1F]">{sl.title}</div>
                  <div className="text-[10px] text-[#5F6368]">
                    {sl.selectedValues.length === 0 ? 'All values shown' : `${sl.selectedValues.length} selected`}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {sl.selectedValues.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onUpdateSlicerValues(sl.id, [])}
                      className="text-[10px] text-[#137333] hover:underline px-1 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteSlicer(sl.id)}
                    aria-label="Remove slicer"
                    className="p-1 rounded-full text-[#5F6368] hover:text-[#B3261E] hover:bg-[#FCE8E6] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                {uniq.map((val) => {
                  const active = sl.selectedValues.includes(val);
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        const next = active
                          ? sl.selectedValues.filter((v) => v !== val)
                          : [...sl.selectedValues, val];
                        onUpdateSlicerValues(sl.id, next);
                      }}
                      className={`px-2.5 py-1 rounded-full text-[11px] border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#E6F4EA] border-[#137333] text-[#0D5524] font-medium'
                          : 'bg-white border-[#DADCE0] text-[#444746] hover:bg-[#F8FAFD]'
                      }`}
                    >
                      {val || '(Blank)'}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })
      )}
    </SidebarShell>
  );
}

// --- Reactive Chart Sidebar (with live range editing!) ---
interface ReactiveChartsSidebarProps {
  charts: SheetChart[];
  getSeries: (chart: SheetChart) => { label: string; value: number }[];
  onCreateChart: () => void;
  onUpdateChart: (id: string, patch: Partial<SheetChart>) => void;
  onDeleteChart: (id: string) => void;
  onClose: () => void;
  canEdit: boolean;
}

export function ReactiveChartsSidebar({
  charts,
  getSeries,
  onCreateChart,
  onUpdateChart,
  onDeleteChart,
  onClose,
  canEdit,
}: ReactiveChartsSidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);

  return (
    <SidebarShell
      title="Charts"
      icon={<BarChart2 className="w-4 h-4 text-[#137333]" />}
      onClose={onClose}
    >
      {canEdit && (
        <button
          type="button"
          onClick={onCreateChart}
          className="w-full py-2 text-xs font-medium bg-[#137333] text-white rounded-full hover:bg-[#0D5524] flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Insert chart
        </button>
      )}
      {charts.length === 0 ? (
        <p className="text-xs text-[#5F6368] text-center py-6">No charts on this workbook yet.</p>
      ) : (
        charts.map((chart) => {
          const data = getSeries(chart);
          const isEditing = editingId === chart.id;
          return (
            <div key={chart.id} className="rounded-xl border border-[#E8EAED] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#1F1F1F] truncate">{chart.title}</div>
                <div className="flex items-center gap-1">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setEditingId(isEditing ? null : chart.id)}
                      className="text-[11px] text-[#137333] hover:underline px-1 cursor-pointer"
                    >
                      {isEditing ? 'Done' : 'Edit'}
                    </button>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onDeleteChart(chart.id)}
                      aria-label="Delete chart"
                      className="p-1 rounded-full text-[#5F6368] hover:text-[#B3261E] hover:bg-[#FCE8E6] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              {isEditing && (
                <div className="space-y-1.5 p-2 rounded-lg bg-[#F8FAFD] border border-[#E8EAED]">
                  <input
                    value={chart.title}
                    onChange={(e) => onUpdateChart(chart.id, { title: e.target.value })}
                    placeholder="Chart title"
                    className="w-full px-2 py-1 text-[11px] border border-[#DADCE0] rounded bg-white outline-none focus:border-[#137333]"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      value={chart.labelRange}
                      onChange={(e) => onUpdateChart(chart.id, { labelRange: e.target.value.toUpperCase() })}
                      placeholder="Labels A2:A9"
                      className="px-2 py-1 text-[11px] font-mono border border-[#DADCE0] rounded bg-white outline-none focus:border-[#137333]"
                    />
                    <input
                      value={chart.valueRange}
                      onChange={(e) => onUpdateChart(chart.id, { valueRange: e.target.value.toUpperCase() })}
                      placeholder="Values B2:B9"
                      className="px-2 py-1 text-[11px] font-mono border border-[#DADCE0] rounded bg-white outline-none focus:border-[#137333]"
                    />
                  </div>
                  <select
                    value={chart.type}
                    onChange={(e) => onUpdateChart(chart.id, { type: e.target.value as ChartType })}
                    className="w-full px-2 py-1 text-[11px] border border-[#DADCE0] rounded bg-white outline-none focus:border-[#137333]"
                  >
                    <option value="bar">Bar chart</option>
                    <option value="line">Line chart</option>
                    <option value="area">Area chart</option>
                    <option value="pie">Pie chart</option>
                    <option value="scatter">Scatter chart</option>
                  </select>
                </div>
              )}
              <div className="min-h-[160px]">
                <ChartView title={chart.title} type={chart.type} data={data} color={chart.color} />
              </div>
              <div className="text-[10px] font-mono text-[#5F6368]">{chart.labelRange} → {chart.valueRange}</div>
            </div>
          );
        })
      )}
    </SidebarShell>
  );
}
