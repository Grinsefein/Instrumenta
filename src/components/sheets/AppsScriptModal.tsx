import { useEffect, useMemo, useRef, useState } from 'react';
import { Circle, Play, Shield, Square, Trash2, X, Code2, Blocks, Plus } from 'lucide-react';
import { apiFetch } from '../../lib/auth';
import {
  compileActionsToScript,
  type RecordedMacroAction,
  type SavedMacro,
} from '../../lib/sheets/macroRecorder';

export type AutomationTab = 'recorder' | 'script' | 'addon';

interface AppsScriptModalProps {
  open: boolean;
  initialTab?: AutomationTab;
  onClose: () => void;
  docId: string;
  sheetName: string;
  canEdit: boolean;
  recording: boolean;
  onToggleRecording: () => void;
  recordedActions: RecordedMacroAction[];
  onClearRecorded: () => void;
  savedMacros: SavedMacro[];
  onSaveMacro: (name: string, code: string) => void;
  onDeleteMacro: (id: string) => void;
  onGetCell: (addr: string) => string;
  onSetCell: (addr: string, value: string) => void;
  onAppendRow: (values: string[]) => void;
  onNotify: (message: string, tone: 'info' | 'success' | 'error') => void;
}

const DEFAULT_SCRIPT = `// Runs in isolated QuickJS-WASM sandbox (128MB RAM, 5s CPU cap, SSRF-blocked fetch)
const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
const current = sheet.getRange("A1").getValue();
Logger.log("Current A1:", current || "(empty)");
return { a1: current, docId: workdesk.activeDocId };`;

const DEFAULT_ADDON_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 14px; color: #1e293b; background: #f8fafc; font-size: 13px; }
  h3 { margin: 0 0 8px; font-size: 14px; }
  p { margin: 0 0 10px; color: #475569; font-size: 12px; }
  input { width: 100%; box-sizing: border-box; padding: 6px 8px; border: 1px solid #cbd5e1; border-radius: 6px; margin-bottom: 8px; font-size: 12px; }
  button { background: #137333; color: #fff; border: none; border-radius: 6px; padding: 7px 12px; font-size: 12px; cursor: pointer; margin-right: 6px; }
  button.sec { background: #e2e8f0; color: #0f172a; }
  pre { background: #fff; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px; font-size: 11px; margin-top: 10px; white-space: pre-wrap; }
</style>
</head>
<body>
  <h3>Quick Row Helper Add-on</h3>
  <p>Isolated inside &lt;iframe sandbox="allow-scripts"&gt; (no allow-same-origin). Communicates strictly via postMessage RPC.</p>
  <input id="label" placeholder="Item label" value="Cloud Hosting" />
  <input id="amount" placeholder="Amount" value="250" />
  <button id="addBtn">Append Row</button>
  <button id="readBtn" class="sec">Read A1</button>
  <pre id="out">Ready.</pre>
  <script>
    let seq = 1;
    const pending = new Map();
    function rpc(method, params) {
      const id = 'rpc-' + (seq++);
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        parent.postMessage({ type: 'workdesk-addon-rpc', id, method, params }, '*');
      });
    }
    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (!msg || msg.type !== 'workdesk-addon-rpc-result') return;
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      if (msg.ok) p.resolve(msg.result);
      else p.reject(new Error(msg.error || 'RPC error'));
    });
    const out = document.getElementById('out');
    document.getElementById('addBtn').addEventListener('click', async () => {
      try {
        const res = await rpc('appendRow', { values: [document.getElementById('label').value, document.getElementById('amount').value] });
        out.textContent = 'Appended row: ' + JSON.stringify(res);
      } catch (err) {
        out.textContent = 'Error: ' + err.message;
      }
    });
    document.getElementById('readBtn').addEventListener('click', async () => {
      try {
        const res = await rpc('getCell', { addr: 'A1' });
        out.textContent = 'A1 = ' + JSON.stringify(res);
      } catch (err) {
        out.textContent = 'Error: ' + err.message;
      }
    });
  </script>
</body>
</html>`;

export function AppsScriptModal({
  open,
  initialTab = 'script',
  onClose,
  docId,
  sheetName,
  canEdit,
  recording,
  onToggleRecording,
  recordedActions,
  onClearRecorded,
  savedMacros,
  onSaveMacro,
  onDeleteMacro,
  onGetCell,
  onSetCell,
  onAppendRow,
  onNotify,
}: AppsScriptModalProps) {
  const [tab, setTab] = useState<AutomationTab>(initialTab);
  const [code, setCode] = useState<string>(DEFAULT_SCRIPT);
  const [timeoutMs, setTimeoutMs] = useState<number>(5000);
  const [macroName, setMacroName] = useState<string>('Custom Macro');
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState<{
    ok: boolean;
    result?: unknown;
    logs: string[];
    durationMs: number;
    error?: string;
  } | null>(null);
  const [addonLog, setAddonLog] = useState<string[]>([]);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  const compiledSnippet = useMemo(
    () => compileActionsToScript(recordedActions, macroName),
    [recordedActions, macroName],
  );

  // Strict postMessage RPC bridge for sandboxed add-on iframe (no allow-same-origin!)
  useEffect(() => {
    if (!open || tab !== 'addon') return;
    const handler = (event: MessageEvent) => {
      const iframeWin = iframeRef.current?.contentWindow;
      if (!iframeWin || event.source !== iframeWin) return;
      const msg = event.data as { type?: string; id?: string; method?: string; params?: Record<string, unknown> } | null;
      if (!msg || msg.type !== 'workdesk-addon-rpc' || typeof msg.id !== 'string' || typeof msg.method !== 'string') {
        return;
      }

      const reply = (ok: boolean, payload: unknown) => {
        iframeWin.postMessage(
          ok
            ? { type: 'workdesk-addon-rpc-result', id: msg.id, ok: true, result: payload }
            : { type: 'workdesk-addon-rpc-result', id: msg.id, ok: false, error: String(payload) },
          '*',
        );
      };

      try {
        if (msg.method === 'getSheetInfo') {
          reply(true, { docId, sheetName, canEdit });
        } else if (msg.method === 'getCell') {
          const addr = String(msg.params?.addr ?? 'A1').toUpperCase();
          if (!/^[A-Z]{1,3}\d{1,5}$/.test(addr)) throw new Error('Invalid cell address');
          const val = onGetCell(addr);
          setAddonLog((prev) => [`getCell(${addr}) -> ${JSON.stringify(val)}`, ...prev.slice(0, 19)]);
          reply(true, val);
        } else if (msg.method === 'setCell') {
          if (!canEdit) throw new Error('Read-only access');
          const addr = String(msg.params?.addr ?? 'A1').toUpperCase();
          if (!/^[A-Z]{1,3}\d{1,5}$/.test(addr)) throw new Error('Invalid cell address');
          const val = String(msg.params?.value ?? '').slice(0, 5000);
          onSetCell(addr, val);
          setAddonLog((prev) => [`setCell(${addr}, ${JSON.stringify(val)})`, ...prev.slice(0, 19)]);
          reply(true, { addr, value: val });
        } else if (msg.method === 'appendRow') {
          if (!canEdit) throw new Error('Read-only access');
          const raw = msg.params?.values;
          const values = Array.isArray(raw) ? raw.slice(0, 50).map((v) => String(v ?? '').slice(0, 5000)) : [];
          onAppendRow(values);
          setAddonLog((prev) => [`appendRow(${JSON.stringify(values)})`, ...prev.slice(0, 19)]);
          reply(true, { appended: values.length });
        } else if (msg.method === 'showToast') {
          onNotify(String(msg.params?.message ?? '').slice(0, 200), 'info');
          reply(true, { ok: true });
        } else {
          throw new Error(`Disallowed RPC method: ${msg.method}`);
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        setAddonLog((prev) => [`RPC error (${msg.method}): ${errMsg}`, ...prev.slice(0, 19)]);
        reply(false, errMsg);
      }
    };

    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [open, tab, docId, sheetName, canEdit, onGetCell, onSetCell, onAppendRow, onNotify]);

  if (!open) return null;

  const handleRun = async () => {
    setRunning(true);
    setOutput(null);
    try {
      const res = await apiFetch('/api/scripts/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, docId, timeoutMs }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        result?: unknown;
        logs?: string[];
        durationMs?: number;
        error?: string;
      };
      setOutput({
        ok: Boolean(data.ok),
        result: data.result,
        logs: Array.isArray(data.logs) ? data.logs : [],
        durationMs: data.durationMs ?? 0,
        error: data.error,
      });
      if (data.ok) {
        onNotify(`Script completed in ${data.durationMs ?? 0}ms`, 'success');
      } else {
        onNotify(data.error || 'Script failed', 'error');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to execute script.';
      setOutput({ ok: false, logs: [], durationMs: 0, error: msg });
      onNotify(msg, 'error');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Apps Script & Macro Recorder"
      data-testid="apps-script-modal"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <Code2 className="w-4 h-4 text-[#137333]" />
            <h2 className="text-sm font-semibold text-slate-900">Automation Studio — Macros &amp; Apps Script</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 px-5 pt-2 border-b border-slate-200 bg-white">
          {[
            { id: 'script' as const, label: 'Script Runner', icon: Code2 },
            { id: 'recorder' as const, label: `Macro Recorder${recording ? ' (Recording)' : ''}`, icon: Circle },
            { id: 'addon' as const, label: 'Sandboxed Add-on', icon: Blocks },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
                  active
                    ? 'border-[#137333] text-[#137333]'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${item.id === 'recorder' && recording ? 'fill-red-500 text-red-500' : ''}`} />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {tab === 'script' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                  <Shield className="w-3 h-3" />
                  QuickJS-WASM Sandbox · 128 MB RAM cap · SSRF-blocked fetch
                </span>
                <label className="flex items-center gap-1.5">
                  CPU timeout:
                  <select
                    value={timeoutMs}
                    onChange={(e) => setTimeoutMs(Number(e.target.value))}
                    className="border border-slate-300 rounded-md px-1.5 py-0.5 text-xs bg-white"
                  >
                    <option value={5000}>5s (default)</option>
                    <option value={15000}>15s</option>
                    <option value={30000}>30s (max)</option>
                  </select>
                </label>
              </div>

              <textarea
                value={code}
                onChange={(e) => setCode(e.target.value)}
                spellCheck={false}
                rows={10}
                data-testid="apps-script-editor"
                className="w-full font-mono text-xs bg-slate-950 text-slate-100 rounded-xl p-3 border border-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setCode(`const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();\nsheet.appendRow(["Automated Item", "125"]);\nLogger.log("Appended row!");\nreturn { ok: true };`)
                    }
                    className="text-[11px] px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50"
                  >
                    Append row snippet
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCode(`// SSRF guard blocks loopback & private IPs\nreturn await fetch("http://127.0.0.1:3000/api/v1/health");`)
                    }
                    className="text-[11px] px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50"
                  >
                    Test SSRF block
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRun()}
                  disabled={running}
                  data-testid="apps-script-run"
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#137333] hover:bg-[#0F5D28] disabled:opacity-60 text-white text-xs font-semibold"
                >
                  <Play className="w-3.5 h-3.5" />
                  {running ? 'Running…' : 'Run Script'}
                </button>
              </div>

              {output && (
                <div
                  data-testid="apps-script-output"
                  className={`rounded-xl border p-3 text-xs font-mono space-y-1.5 ${
                    output.ok ? 'border-emerald-200 bg-emerald-50/50 text-slate-800' : 'border-red-200 bg-red-50/60 text-red-900'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-sans font-semibold">
                    <span>{output.ok ? 'Completed' : 'Failed'}</span>
                    <span>{output.durationMs}ms</span>
                  </div>
                  {output.error && <div className="text-red-700">{output.error}</div>}
                  {output.logs.length > 0 && (
                    <div className="border-t border-slate-200/70 pt-1.5 space-y-0.5">
                      {output.logs.map((line, i) => (
                        <div key={i} className="text-slate-700">&gt; {line}</div>
                      ))}
                    </div>
                  )}
                  {output.result !== undefined && (
                    <div className="border-t border-slate-200/70 pt-1.5">
                      Return: {JSON.stringify(output.result)}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {tab === 'recorder' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onToggleRecording}
                    data-testid="macro-record-toggle"
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      recording
                        ? 'bg-red-600 hover:bg-red-700 text-white'
                        : 'bg-[#137333] hover:bg-[#0F5D28] text-white'
                    }`}
                  >
                    {recording ? <Square className="w-3.5 h-3.5" /> : <Circle className="w-3.5 h-3.5 fill-current" />}
                    {recording ? 'Stop Recording' : 'Start Recording'}
                  </button>
                  <button
                    type="button"
                    onClick={onClearRecorded}
                    disabled={recordedActions.length === 0}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700 disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Clear
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    value={macroName}
                    onChange={(e) => setMacroName(e.target.value)}
                    placeholder="Macro name"
                    className="border border-slate-300 rounded-lg px-2.5 py-1 text-xs w-40"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onSaveMacro(macroName.trim() || 'Recorded Macro', compiledSnippet);
                      onNotify('Macro saved.', 'success');
                    }}
                    disabled={recordedActions.length === 0}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" /> Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCode(compiledSnippet);
                      setTab('script');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-800 hover:bg-slate-50"
                  >
                    Open in Runner
                  </button>
                </div>
              </div>

              <pre className="bg-slate-950 text-slate-100 rounded-xl p-3 text-xs font-mono overflow-x-auto max-h-56">
                {compiledSnippet}
              </pre>

              {savedMacros.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-700">Saved macros</div>
                  {savedMacros.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-2 border border-slate-200 rounded-lg px-3 py-2 text-xs">
                      <span className="font-medium text-slate-800">{m.name}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setCode(m.code);
                            setTab('script');
                          }}
                          className="text-emerald-700 hover:underline font-medium"
                        >
                          Load in Runner
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteMacro(m.id)}
                          className="text-red-600 hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'addon' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-600 flex items-center gap-1.5">
                  <Shield className="w-3 h-3 text-emerald-700" />
                  sandbox="allow-scripts" (no allow-same-origin)
                </div>
                <iframe
                  ref={iframeRef}
                  title="Sandboxed Add-on Panel"
                  sandbox="allow-scripts"
                  srcDoc={DEFAULT_ADDON_HTML}
                  data-testid="sandboxed-addon-iframe"
                  className="w-full h-72 border-0 bg-white"
                />
              </div>
              <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/70 space-y-2">
                <div className="text-xs font-semibold text-slate-800">postMessage RPC Audit</div>
                <div className="text-[11px] font-mono text-slate-600 space-y-1 max-h-64 overflow-y-auto">
                  {addonLog.length === 0 ? (
                    <div className="text-slate-400">Interact with the add-on panel to inspect verified RPC calls.</div>
                  ) : (
                    addonLog.map((line, i) => <div key={i}>• {line}</div>)
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
