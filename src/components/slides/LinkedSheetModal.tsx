import { useEffect, useMemo, useState } from 'react';
import { BarChart3, Link2, Loader2, Table as TableIcon } from 'lucide-react';
import type { ChartType, DocMeta, SheetChart, SlideElement, SlideThemeBundle } from '../../lib/types';
import { apiFetch } from '../../lib/auth';
import { FormulaEngine, formatCellValue, parseRange } from '../../lib/sheets/formulaEngine';
import { extractChartSeries } from '../../lib/export/exporters';
import { uid } from '../../lib/slides/themes';
import { ModalFrame } from '../shared/ModalFrame';

interface SheetContentPayload {
  docId: string;
  title: string;
  updatedAt: number;
  sheets: { id: string; name: string; rowCount: number; colCount: number }[];
  charts: SheetChart[];
  cellsBySheet: Record<string, Record<string, string>>;
}

interface LinkedSheetModalProps {
  open: boolean;
  bundle: SlideThemeBundle;
  nextZ: number;
  onInsert: (element: SlideElement) => void;
  onClose: () => void;
}

export function LinkedSheetModal({
  open,
  bundle,
  nextZ,
  onInsert,
  onClose,
}: LinkedSheetModalProps) {
  const [docs, setDocs] = useState<DocMeta[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [payload, setPayload] = useState<SheetContentPayload | null>(null);
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [mode, setMode] = useState<'chart' | 'table'>('table');
  const [selectedChartId, setSelectedChartId] = useState('');
  const [selectedSheetId, setSelectedSheetId] = useState('');
  const [rangeText, setRangeText] = useState('A1:D5');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setLoadingDocs(true);
    apiFetch('/api/docs?kind=sheet&limit=100')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Unable to load spreadsheets'))))
      .then((data: { docs: DocMeta[] }) => {
        const active = (data.docs ?? []).filter((d) => !d.trashed);
        setDocs(active);
        if (active.length > 0 && !selectedDocId) {
          setSelectedDocId(active[0].id);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load spreadsheets'))
      .finally(() => setLoadingDocs(false));
  }, [open, selectedDocId]);

  useEffect(() => {
    if (!open || !selectedDocId) return;
    setLoadingSheet(true);
    setError(null);
    apiFetch(`/api/docs/${encodeURIComponent(selectedDocId)}/sheet-content`)
      .then((res) => {
        if (res.status === 403) throw new Error('You do not have view permission for this spreadsheet.');
        if (!res.ok) throw new Error('Could not load spreadsheet content.');
        return res.json();
      })
      .then((data: SheetContentPayload) => {
        setPayload(data);
        setSelectedSheetId(data.sheets[0]?.id ?? '');
        if (data.charts.length > 0) {
          setSelectedChartId(data.charts[0].id);
          setMode('chart');
        } else {
          setSelectedChartId('');
          setMode('table');
        }
      })
      .catch((err) => {
        setPayload(null);
        setError(err instanceof Error ? err.message : 'Could not load spreadsheet');
      })
      .finally(() => setLoadingSheet(false));
  }, [open, selectedDocId]);

  const activeSheet = useMemo(
    () => payload?.sheets.find((s) => s.id === selectedSheetId) ?? payload?.sheets[0],
    [payload, selectedSheetId],
  );

  const activeChart = useMemo(
    () => payload?.charts.find((c) => c.id === selectedChartId) ?? payload?.charts[0],
    [payload, selectedChartId],
  );

  const previewTable = useMemo<string[][]>(() => {
    if (!payload || !activeSheet) return [];
    const parsed = parseRange(rangeText.trim() || 'A1:D5');
    if (!parsed) return [];
    const r2 = Math.min(parsed.r1 + 11, parsed.r2);
    const c2 = Math.min(parsed.c1 + 7, parsed.c2);
    const engine = new FormulaEngine({
      sheets: payload.cellsBySheet,
      defaultSheetName: activeSheet.name,
    });
    const rows: string[][] = [];
    for (let r = parsed.r1; r <= r2; r++) {
      const row: string[] = [];
      for (let c = parsed.c1; c <= c2; c++) {
        row.push(formatCellValue(engine.evaluateCell(activeSheet.name, r, c), 'general'));
      }
      rows.push(row);
    }
    return rows;
  }, [payload, activeSheet, rangeText]);

  const previewSeries = useMemo(() => {
    if (!payload || !activeChart) return [];
    const sheetName =
      payload.sheets.find((s) => s.id === activeChart.sheetId)?.name ??
      payload.sheets[0]?.name ??
      'Sheet1';
    return extractChartSeries(activeChart, sheetName, payload.cellsBySheet);
  }, [payload, activeChart]);

  if (!open) return null;

  const canInsert =
    Boolean(payload) &&
    (mode === 'chart'
      ? Boolean(activeChart && previewSeries.length > 0)
      : Boolean(activeSheet && previewTable.length > 0));

  const handleInsert = () => {
    if (!payload) return;
    const now = Date.now();
    if (mode === 'chart' && activeChart) {
      const sheetName =
        payload.sheets.find((s) => s.id === activeChart.sheetId)?.name ??
        payload.sheets[0]?.name ??
        'Sheet1';
      const el: SlideElement = {
        id: uid('el'),
        type: 'chart',
        x: 160,
        y: 120,
        w: 640,
        h: 320,
        rotation: 0,
        z: nextZ,
        chartData: {
          title: activeChart.title,
          type: (activeChart.type as ChartType) || 'bar',
          series: previewSeries,
          color: activeChart.color || bundle.theme.colors?.accent1 || bundle.theme.accent,
        },
        linkedSource: {
          docId: payload.docId,
          docTitle: payload.title,
          sheetId: activeChart.sheetId,
          sheetName,
          kind: 'chart',
          chartId: activeChart.id,
          lastSyncedAt: now,
          sourceUpdatedAt: payload.updatedAt,
          status: 'synced',
        },
        style: {
          fillToken: 'light1',
          strokeToken: 'light2',
          strokeWidth: 1,
          radius: 10,
        },
      };
      onInsert(el);
      onClose();
      return;
    }

    if (mode === 'table' && activeSheet && previewTable.length > 0) {
      const cols = Math.max(1, previewTable[0]?.length ?? 1);
      const rows = previewTable.length;
      const w = Math.min(780, Math.max(360, cols * 120));
      const h = Math.min(360, Math.max(120, rows * 38));
      const el: SlideElement = {
        id: uid('el'),
        type: 'table',
        x: Math.round((960 - w) / 2),
        y: Math.round((540 - h) / 2),
        w,
        h,
        rotation: 0,
        z: nextZ,
        tableData: previewTable,
        linkedSource: {
          docId: payload.docId,
          docTitle: payload.title,
          sheetId: activeSheet.id,
          sheetName: activeSheet.name,
          kind: 'table',
          range: rangeText.trim().toUpperCase() || 'A1:D5',
          lastSyncedAt: now,
          sourceUpdatedAt: payload.updatedAt,
          status: 'synced',
        },
        style: {
          fontSlot: 'minor',
          fontSize: 13,
          colorToken: 'dark1',
          fillToken: 'light1',
          strokeToken: 'light2',
          strokeWidth: 1,
        },
      };
      onInsert(el);
      onClose();
    }
  };

  return (
    <ModalFrame
      title="Link chart or table from Sheets"
      subtitle="Inserted objects stay linked to the source spreadsheet and show an Update badge when new data is available or access changes."
      onClose={onClose}
      maxWidth="max-w-2xl"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-full text-xs font-medium text-slate-600 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canInsert}
            onClick={handleInsert}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold bg-[#C2591A] text-white hover:bg-[#a64a14] disabled:opacity-45"
          >
            <Link2 className="w-3.5 h-3.5" />
            Insert linked {mode}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 block mb-1">
              Source spreadsheet
            </span>
            {loadingDocs ? (
              <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading spreadsheets…
              </div>
            ) : (
              <select
                value={selectedDocId}
                onChange={(e) => setSelectedDocId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
              >
                {docs.length === 0 && <option value="">No spreadsheets found</option>}
                {docs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            )}
          </label>

          <div className="inline-flex p-0.5 rounded-full bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => setMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${
                mode === 'table' ? 'bg-white text-[#8F3E0D] shadow-xs' : 'text-slate-600'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" /> Table
            </button>
            <button
              type="button"
              onClick={() => setMode('chart')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${
                mode === 'chart' ? 'bg-white text-[#8F3E0D] shadow-xs' : 'text-slate-600'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" /> Chart
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {loadingSheet ? (
          <div className="h-44 flex items-center justify-center text-xs text-slate-500 gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading sheet content…
          </div>
        ) : payload && mode === 'table' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-[11px] font-medium text-slate-600 block mb-1">Sheet tab</span>
                <select
                  value={selectedSheetId}
                  onChange={(e) => setSelectedSheetId(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                >
                  {payload.sheets.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-[11px] font-medium text-slate-600 block mb-1">Cell range</span>
                <input
                  type="text"
                  value={rangeText}
                  onChange={(e) => setRangeText(e.target.value)}
                  placeholder="A1:D5"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                />
              </label>
            </div>
            <div className="rounded-lg border border-slate-200 overflow-auto max-h-52 bg-white">
              {previewTable.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  Enter a valid cell range such as A1:D5.
                </div>
              ) : (
                <table className="w-full border-collapse text-[11px]">
                  <tbody>
                    {previewTable.map((row, ri) => (
                      <tr key={ri} className={ri === 0 ? 'bg-[#F6F2EC] font-semibold' : ''}>
                        {row.map((cell, ci) => (
                          <td key={ci} className="border border-slate-200 px-2 py-1 whitespace-nowrap max-w-[140px] truncate">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        ) : payload && mode === 'chart' ? (
          <div className="space-y-3">
            {payload.charts.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                This spreadsheet has no saved charts yet. Switch to <strong>Table</strong> to link a range instead.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {payload.charts.map((chart) => (
                    <button
                      key={chart.id}
                      type="button"
                      onClick={() => setSelectedChartId(chart.id)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${
                        chart.id === activeChart?.id
                          ? 'border-[#C2591A] bg-[#FEEFC3]/60 text-[#8F3E0D]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {chart.title} ({chart.type})
                    </button>
                  ))}
                </div>
                {activeChart && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="text-xs font-semibold text-slate-800 mb-2">{activeChart.title}</div>
                    <div className="flex items-end gap-2 h-28 px-2">
                      {(() => {
                        const maxVal = Math.max(1, ...previewSeries.map((s) => Math.abs(s.value)));
                        return previewSeries.map((pt, idx) => (
                          <div key={idx} className="flex-1 flex flex-col items-center justify-end h-full min-w-0">
                            <div
                              className="w-full rounded-t"
                              style={{
                                height: `${Math.max(4, (Math.abs(pt.value) / maxVal) * 85)}%`,
                                backgroundColor: activeChart.color || bundle.theme.accent,
                              }}
                            />
                            <span className="text-[10px] text-slate-500 truncate w-full text-center mt-1">
                              {pt.label}
                            </span>
                          </div>
                        ));
                      })()}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        ) : null}
      </div>
    </ModalFrame>
  );
}
