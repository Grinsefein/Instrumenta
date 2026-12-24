import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/auth';
import { sanitizeHtml } from '../lib/security/sanitize';
import { prepareHtmlForPrint } from '../lib/docs/printHelpers';
import { FormulaEngine, formatCellValue } from '../lib/sheets/formulaEngine';
import { SLIDE_HEIGHT, SLIDE_WIDTH, getThemeById } from '../lib/slides/themes';
import { normalizeThemeBundle } from '../lib/slides/themeCascade';
import { SlideSurface } from './SlidesEditor';
import type { CellData, DocKind, SheetMeta, SlidePage, SlideThemeBundle } from '../lib/types';
import type { FormDefinition } from '../lib/forms/types';

declare global {
  interface Window {
    __WORKDESK_PRINT_READY__?: boolean;
  }
}

interface PrintSheetTab {
  meta: SheetMeta;
  cells: Record<string, CellData>;
  colWidths: Record<number, number>;
  rowHeights: Record<number, number>;
}

interface PrintPayload {
  docId: string;
  kind: DocKind;
  title: string;
  updatedAt: number;
  html?: string;
  sheets?: PrintSheetTab[];
  themeId?: string;
  themeBundle?: SlideThemeBundle | null;
  slides?: SlidePage[];
  form?: FormDefinition | null;
}

interface PrintViewProps {
  docId: string;
}

function SheetPrintTable({ tab }: { tab: PrintSheetTab }) {
  const { maxRow, maxCol, values } = useMemo(() => {
    const rawMap: Record<string, string> = {};
    let mr = 0;
    let mc = 0;
    for (const [key, cell] of Object.entries(tab.cells)) {
      const [rs, cs] = key.split(':');
      const r = Number(rs);
      const c = Number(cs);
      if (!Number.isFinite(r) || !Number.isFinite(c)) continue;
      if (cell.value === undefined || cell.value === '') continue;
      mr = Math.max(mr, r);
      mc = Math.max(mc, c);
      rawMap[key] = cell.value;
    }
    const engine = new FormulaEngine({ sheets: { [tab.meta.name]: rawMap }, defaultSheetName: tab.meta.name });
    const computed: Record<string, string> = {};
    for (const [key, cell] of Object.entries(tab.cells)) {
      const [rs, cs] = key.split(':');
      const r = Number(rs);
      const c = Number(cs);
      if (!Number.isFinite(r) || !Number.isFinite(c)) continue;
      if (cell.value === undefined || cell.value === '') continue;
      const val = cell.value.startsWith('=') ? engine.evaluateCell(tab.meta.name, r, c) : cell.value;
      computed[key] = formatCellValue(val, cell.style?.format);
    }
    return { maxRow: Math.min(mr, 500), maxCol: Math.min(mc, 50), values: computed };
  }, [tab]);

  const rows = Array.from({ length: maxRow + 1 }, (_, i) => i);
  const cols = Array.from({ length: maxCol + 1 }, (_, i) => i);

  return (
    <section className="break-after-page last:break-after-auto mb-8">
      <h2 className="text-base font-semibold text-slate-900 mb-3">{tab.meta.name}</h2>
      <table className="w-full border-collapse text-[11px] text-slate-900">
        <tbody>
          {rows.map((r) => (
            <tr key={r} className="break-inside-avoid">
              {cols.map((c) => {
                const key = `${r}:${c}`;
                const cell = tab.cells[key];
                const style = cell?.style;
                return (
                  <td
                    key={c}
                    className="border border-slate-300 px-2 py-1 align-top"
                    style={{
                      backgroundColor: style?.bg || (r === 0 ? '#F8FAFC' : undefined),
                      color: style?.color || '#0F172A',
                      fontWeight: style?.bold || r === 0 ? 700 : 400,
                      fontStyle: style?.italic ? 'italic' : 'normal',
                      textAlign: style?.align || 'left',
                      fontFamily: 'Liberation Sans, Arial, sans-serif',
                      fontSize: style?.fontSize ? `${style.fontSize}px` : undefined,
                      width: tab.colWidths[c] ? `${tab.colWidths[c]}px` : undefined,
                    }}
                  >
                    {values[key] ?? ''}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function PrintView({ docId }: PrintViewProps) {
  const [data, setData] = useState<PrintPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    window.__WORKDESK_PRINT_READY__ = false;

    const load = async () => {
      try {
        const res = await apiFetch(`/api/docs/${encodeURIComponent(docId)}/print-data`);
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error || `Failed to load document (${res.status})`);
        }
        const payload = (await res.json()) as PrintPayload;
        if (cancelled) return;
        setData(payload);
        document.title = payload.title || 'Print Preview';
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load print view.');
        window.__WORKDESK_PRINT_READY__ = true;
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [docId]);

  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    const markReady = async () => {
      try {
        if ('fonts' in document) {
          await document.fonts.ready;
        }
      } catch {
        // Proceed even if fonts API fails
      }
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      if (!cancelled) {
        window.__WORKDESK_PRINT_READY__ = true;
      }
    };
    void markReady();
    return () => {
      cancelled = true;
    };
  }, [data]);

  const sanitizedDocHtml = useMemo(() => {
    if (data?.kind !== 'doc') return '';
    return sanitizeHtml(prepareHtmlForPrint(data.html ?? ''));
  }, [data]);

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white text-slate-700 p-8">
        <div className="max-w-md text-center">
          <h1 className="text-lg font-semibold text-slate-900 mb-2">Unable to render print view</h1>
          <p className="text-sm text-slate-600">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white text-slate-500 text-sm">
        Preparing document…
      </div>
    );
  }

  if (data.kind === 'doc') {
    return (
      <>
        <style>{`
          @page { size: A4 portrait; margin: 18mm; }
          html, body { background: #ffffff !important; margin: 0; padding: 0; }
          .print-doc-body { font-family: 'Carlito', 'Calibri', 'Liberation Sans', Arial, sans-serif; color: #0f172a; line-height: 1.55; font-size: 11pt; }
          .print-doc-body h1 { font-size: 20pt; font-weight: 700; margin: 0 0 10pt; break-after: avoid; }
          .print-doc-body h2 { font-size: 14pt; font-weight: 700; margin: 14pt 0 6pt; break-after: avoid; }
          .print-doc-body h3 { font-size: 12pt; font-weight: 600; margin: 10pt 0 4pt; break-after: avoid; }
          .print-doc-body p { margin: 0 0 8pt; orphans: 2; widows: 2; }
          .print-doc-body table { width: 100%; border-collapse: collapse; margin: 10pt 0; }
          .print-doc-body thead { display: table-header-group; }
          .print-doc-body tr { break-inside: avoid; }
          .print-doc-body th, .print-doc-body td { border: 1px solid #cbd5e1; padding: 5pt 7pt; text-align: left; }
          .print-doc-body th { background: #f8fafc; font-weight: 700; }
          .print-doc-body blockquote { border-left: 3px solid #cbd5e1; padding-left: 10pt; margin: 8pt 0; color: #475569; }
          .print-doc-body pre { background: #f1f5f9; padding: 8pt; font-family: 'Liberation Mono', 'Courier New', monospace; font-size: 9pt; }
          .print-doc-body img { max-width: 100%; height: auto; }
          .workdesk-page-break { break-after: page; page-break-after: always; }
        `}</style>
        <main className="print-doc-body bg-white p-0 m-0">
          <div dangerouslySetInnerHTML={{ __html: sanitizedDocHtml }} />
        </main>
      </>
    );
  }

  if (data.kind === 'sheet') {
    const tabs = data.sheets ?? [];
    return (
      <>
        <style>{`
          @page { size: A4 landscape; margin: 12mm; }
          html, body { background: #ffffff !important; margin: 0; padding: 0; }
        `}</style>
        <main className="bg-white p-0 m-0">
          <h1 className="text-lg font-bold text-slate-900 mb-4">{data.title}</h1>
          {tabs.length === 0 ? (
            <p className="text-sm text-slate-500">Empty spreadsheet</p>
          ) : (
            tabs.map((tab) => <SheetPrintTable key={tab.meta.id} tab={tab} />)
          )}
        </main>
      </>
    );
  }

  if (data.kind === 'slide') {
    const slides = data.slides ?? [];
    const theme = getThemeById(data.themeId || 'editorial-light');
    const bundle = normalizeThemeBundle(data.themeBundle, theme.id);
    return (
      <>
        <style>{`
          @page { size: ${SLIDE_WIDTH}px ${SLIDE_HEIGHT}px; margin: 0; }
          html, body { background: #ffffff !important; margin: 0; padding: 0; }
          .print-slide-page { width: ${SLIDE_WIDTH}px; height: ${SLIDE_HEIGHT}px; overflow: hidden; break-after: page; page-break-after: always; position: relative; }
          .print-slide-page:last-child { break-after: auto; page-break-after: auto; }
        `}</style>
        <main className="bg-white p-0 m-0">
          {slides.map((slide) => (
            <div key={slide.id} className="print-slide-page">
              <SlideSurface
                slide={slide}
                themeBackground={theme.background}
                themeBundle={bundle}
                interactive={false}
              />
            </div>
          ))}
        </main>
      </>
    );
  }

  // Form
  const form = data.form;
  return (
    <>
      <style>{`
        @page { size: A4 portrait; margin: 18mm; }
        html, body { background: #ffffff !important; margin: 0; padding: 0; }
      `}</style>
      <main className="bg-white text-slate-900 max-w-2xl mx-auto p-2 font-['Carlito','Calibri','Liberation_Sans',Arial,sans-serif]">
        <h1 className="text-2xl font-bold mb-2">{data.title}</h1>
        {form?.description ? <p className="text-sm text-slate-600 mb-6">{form.description}</p> : null}
        <div className="space-y-4">
          {(form?.questions ?? []).map((q, idx) => (
            <div key={q.id} className="border border-slate-200 rounded-lg p-4 break-inside-avoid">
              <div className="text-sm font-semibold mb-1">
                {idx + 1}. {q.title}
                {q.required ? <span className="text-red-600 ml-1">*</span> : null}
              </div>
              {q.description ? <p className="text-xs text-slate-500 mb-2">{q.description}</p> : null}
              {q.options && q.options.length > 0 ? (
                <ul className="text-xs text-slate-700 space-y-1 pl-4 list-disc">
                  {q.options.map((opt) => (
                    <li key={opt.id}>{opt.label}</li>
                  ))}
                </ul>
              ) : (
                <div className="h-6 border-b border-dashed border-slate-300" />
              )}
            </div>
          ))}
        </div>
      </main>
    </>
  );
}
