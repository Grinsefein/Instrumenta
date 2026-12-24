import dns from 'node:dns/promises';
import net from 'node:net';
import { getQuickJS, type QuickJSHandle } from 'quickjs-emscripten';
import * as Y from 'yjs';
import type { CellData, SheetMeta } from '../../../src/lib/types.ts';
import { isRoleAtLeast, isValidDocId } from '../../../src/lib/security/sanitize.ts';
import type { UserRepository } from '../shared/index.ts';
import type { WorkspaceStore } from '../store.ts';
import { canViewDocInList, resolveDocRole, type Identity } from '../middleware/identity.ts';

export const SANDBOX_MEMORY_LIMIT_BYTES = 128 * 1024 * 1024; // 128 MB hard cap
export const SANDBOX_DEFAULT_TIMEOUT_MS = 5_000;
export const SANDBOX_MAX_TIMEOUT_MS = 30_000;
const MAX_LOGS = 200;
const MAX_LOG_BYTES = 64 * 1024;
const MAX_FETCH_RESPONSE_BYTES = 512 * 1024;
const MAX_CODE_BYTES = 64 * 1024;

export function isBlockedIpAddress(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8 private
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a === 127) return true; // loopback 127.0.0.0/8
    if (a === 169 && b === 254) return true; // link-local / cloud metadata 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('::ffff:')) {
      return isBlockedIpAddress(ip.slice('::ffff:'.length));
    }
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // ULA fc00::/7
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) return true; // fe80::/10
    if (ip.startsWith('ff')) return true; // multicast
    return false;
  }
  return true;
}

export async function validateSafeOutboundUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Blocked fetch: invalid URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Blocked fetch: protocol "${parsed.protocol}" is not allowed.`);
  }
  const host = parsed.hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error(`Blocked fetch: host "${host}" is restricted by SSRF policy.`);
  }
  if (net.isIP(host)) {
    if (isBlockedIpAddress(host)) {
      throw new Error(`Blocked fetch: IP address "${host}" is restricted by SSRF policy.`);
    }
    return parsed;
  }
  let records: Array<{ address: string }>;
  try {
    records = await dns.lookup(host, { all: true });
  } catch {
    throw new Error(`Blocked fetch: unable to resolve hostname "${host}".`);
  }
  if (records.length === 0) {
    throw new Error(`Blocked fetch: hostname "${host}" resolved to no addresses.`);
  }
  for (const rec of records) {
    if (isBlockedIpAddress(rec.address)) {
      throw new Error(`Blocked fetch: "${host}" resolves to a private/restricted IP address.`);
    }
  }
  return parsed;
}

export async function ssrfSafeFetch(
  rawUrl: string,
  options?: { method?: string; headers?: Record<string, string>; body?: string },
): Promise<{ status: number; ok: boolean; text: string; url: string }> {
  const safeUrl = await validateSafeOutboundUrl(rawUrl);
  const method = (options?.method || 'GET').toUpperCase();
  if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].includes(method)) {
    throw new Error(`Blocked fetch: unsupported method "${method}".`);
  }
  const res = await fetch(safeUrl.toString(), {
    method,
    headers: options?.headers,
    body: method === 'GET' || method === 'HEAD' ? undefined : options?.body,
    redirect: 'error',
    signal: AbortSignal.timeout(5_000),
  });
  const buf = await res.arrayBuffer();
  const sliced = buf.byteLength > MAX_FETCH_RESPONSE_BYTES ? buf.slice(0, MAX_FETCH_RESPONSE_BYTES) : buf;
  return {
    status: res.status,
    ok: res.ok,
    text: new TextDecoder().decode(sliced),
    url: safeUrl.toString(),
  };
}

function parseA1(a1: string): { row: number; col: number } {
  const m = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(a1.trim());
  if (!m) throw new Error(`Invalid A1 cell reference: "${a1}"`);
  let col = 0;
  for (const ch of m[1].toUpperCase()) {
    col = col * 26 + (ch.charCodeAt(0) - 64);
  }
  const row = Number(m[2]) - 1;
  if (row < 0 || row > 50_000 || col - 1 < 0 || col - 1 > 500) {
    throw new Error(`Cell reference out of bounds: "${a1}"`);
  }
  return { row, col: col - 1 };
}

function resolveSheetTab(ydoc: Y.Doc, sheetName?: string | null): { sheet: SheetMeta; cells: Y.Map<CellData> } {
  const sheetsArr = ydoc.getArray<SheetMeta>('sheets').toArray();
  const sheet = sheetName
    ? sheetsArr.find((s) => s.name.toLowerCase() === sheetName.toLowerCase() || s.id === sheetName)
    : sheetsArr[0];
  if (!sheet) {
    throw new Error(sheetName ? `Sheet "${sheetName}" not found.` : 'Spreadsheet has no sheets.');
  }
  const cellsRoot = ydoc.getMap<Y.Map<CellData>>('cells');
  let cells = cellsRoot.get(sheet.id);
  if (!cells) {
    cells = new Y.Map<CellData>();
    cellsRoot.set(sheet.id, cells);
  }
  return { sheet, cells };
}

export interface RunScriptInput {
  code: string;
  docId?: string;
  timeoutMs?: number;
  store: WorkspaceStore;
  users: UserRepository;
  identity: Identity;
}

export interface RunScriptResult {
  ok: boolean;
  result: unknown;
  logs: string[];
  durationMs: number;
  timeoutMs: number;
  memoryLimitMb: number;
  error?: string;
}

export async function runSandboxedScript(input: RunScriptInput): Promise<RunScriptResult> {
  const startedAt = Date.now();
  const rawTimeout = Number(input.timeoutMs ?? SANDBOX_DEFAULT_TIMEOUT_MS);
  const timeoutMs = Number.isFinite(rawTimeout)
    ? Math.max(100, Math.min(SANDBOX_MAX_TIMEOUT_MS, Math.floor(rawTimeout)))
    : SANDBOX_DEFAULT_TIMEOUT_MS;

  if (typeof input.code !== 'string' || input.code.trim().length === 0) {
    return {
      ok: false,
      result: null,
      logs: [],
      durationMs: 0,
      timeoutMs,
      memoryLimitMb: 128,
      error: 'Script code is required.',
    };
  }
  if (Buffer.byteLength(input.code, 'utf8') > MAX_CODE_BYTES) {
    return {
      ok: false,
      result: null,
      logs: [],
      durationMs: 0,
      timeoutMs,
      memoryLimitMb: 128,
      error: `Script exceeds maximum size of ${MAX_CODE_BYTES} bytes.`,
    };
  }

  const deadline = startedAt + timeoutMs;
  const logs: string[] = [];
  let logBytes = 0;
  const pushLog = (line: string) => {
    if (logs.length >= MAX_LOGS) return;
    const clipped = line.slice(0, 2048);
    if (logBytes + clipped.length > MAX_LOG_BYTES) return;
    logs.push(clipped);
    logBytes += clipped.length;
  };

  const requireDocRole = (targetDocId: string, minRole: 'viewer' | 'editor') => {
    if (!isValidDocId(targetDocId)) throw new Error('Invalid document id.');
    const meta = input.store.getDocMeta(targetDocId);
    if (!meta) throw new Error('Document not found.');
    const role = resolveDocRole(input.store, input.users, targetDocId, input.identity);
    if (!isRoleAtLeast(role, minRole)) {
      throw new Error(`Permission denied: requires "${minRole}" access on "${meta.title}".`);
    }
    return meta;
  };

  const quickjs = await getQuickJS();
  const runtime = quickjs.newRuntime();
  runtime.setMemoryLimit(SANDBOX_MEMORY_LIMIT_BYTES);
  runtime.setMaxStackSize(1024 * 1024);
  runtime.setInterruptHandler(() => Date.now() > deadline);

  const vm = runtime.newContext();
  const handlesToDispose: QuickJSHandle[] = [];

  try {
    // Console / Logger bridge
    const logFn = vm.newFunction('log', (...args) => {
      const text = args.map((a) => {
        const dumped = vm.dump(a);
        return typeof dumped === 'string' ? dumped : JSON.stringify(dumped);
      }).join(' ');
      pushLog(text);
    });
    handlesToDispose.push(logFn);

    const consoleObj = vm.newObject();
    vm.setProp(consoleObj, 'log', logFn);
    vm.setProp(consoleObj, 'info', logFn);
    vm.setProp(consoleObj, 'warn', logFn);
    vm.setProp(consoleObj, 'error', logFn);
    vm.setProp(vm.global, 'console', consoleObj);
    handlesToDispose.push(consoleObj);

    const loggerObj = vm.newObject();
    vm.setProp(loggerObj, 'log', logFn);
    vm.setProp(vm.global, 'Logger', loggerObj);
    handlesToDispose.push(loggerObj);

    // Scoped Workdesk API host functions (strictly enforcing caller's identity/role)
    const callHostSync = (fnName: string, handler: (args: unknown[]) => unknown) => {
      const fn = vm.newFunction(fnName, (...args) => {
        const dumped = args.map((a) => vm.dump(a));
        const res = handler(dumped);
        const jsonStr = JSON.stringify(res ?? null);
        return vm.newString(jsonStr);
      });
      handlesToDispose.push(fn);
      return fn;
    };

    const hostObj = vm.newObject();
    handlesToDispose.push(hostObj);

    vm.setProp(hostObj, 'listDocs', callHostSync('listDocs', () => {
      return input.store
        .listDocs()
        .filter((d) => canViewDocInList(input.store, input.users, d.id, input.identity))
        .map((d) => ({ id: d.id, title: d.title, kind: d.kind }));
    }));

    vm.setProp(hostObj, 'getDoc', callHostSync('getDoc', (args) => {
      const targetId = String(args[0] ?? input.docId ?? '');
      const meta = requireDocRole(targetId, 'viewer');
      return { id: meta.id, title: meta.title, kind: meta.kind, updatedAt: meta.updatedAt };
    }));

    vm.setProp(hostObj, 'updateDocTitle', callHostSync('updateDocTitle', (args) => {
      const targetId = String(args[0] ?? input.docId ?? '');
      const nextTitle = String(args[1] ?? '').trim().slice(0, 120);
      if (!nextTitle) throw new Error('Title cannot be empty.');
      requireDocRole(targetId, 'editor');
      input.store.updateDocMeta(targetId, { title: nextTitle });
      return { ok: true, title: nextTitle };
    }));

    vm.setProp(hostObj, 'getSheetValue', callHostSync('getSheetValue', (args) => {
      const targetId = String(args[0] ?? input.docId ?? '');
      const sheetName = args[1] ? String(args[1]) : null;
      const cellA1 = String(args[2] ?? 'A1');
      const meta = requireDocRole(targetId, 'viewer');
      if (meta.kind !== 'sheet') throw new Error('Target document is not a spreadsheet.');
      const { row, col } = parseA1(cellA1);
      const { cells } = resolveSheetTab(input.store.getYDoc(targetId), sheetName);
      return cells.get(`${row}:${col}`)?.value ?? '';
    }));

    vm.setProp(hostObj, 'setSheetValue', callHostSync('setSheetValue', (args) => {
      const targetId = String(args[0] ?? input.docId ?? '');
      const sheetName = args[1] ? String(args[1]) : null;
      const cellA1 = String(args[2] ?? 'A1');
      const value = args[3] === undefined || args[3] === null ? '' : String(args[3]).slice(0, 10_000);
      const meta = requireDocRole(targetId, 'editor');
      if (meta.kind !== 'sheet') throw new Error('Target document is not a spreadsheet.');
      const { row, col } = parseA1(cellA1);
      const { cells } = resolveSheetTab(input.store.getYDoc(targetId), sheetName);
      const key = `${row}:${col}`;
      const existing = cells.get(key) ?? { value: '' };
      cells.set(key, { ...existing, value });
      return { ok: true, cell: cellA1.toUpperCase(), value };
    }));

    vm.setProp(hostObj, 'appendSheetRow', callHostSync('appendSheetRow', (args) => {
      const targetId = String(args[0] ?? input.docId ?? '');
      const sheetName = args[1] ? String(args[1]) : null;
      const values = Array.isArray(args[2]) ? args[2].slice(0, 100) : [];
      const meta = requireDocRole(targetId, 'editor');
      if (meta.kind !== 'sheet') throw new Error('Target document is not a spreadsheet.');
      const { cells } = resolveSheetTab(input.store.getYDoc(targetId), sheetName);
      let nextRow = 0;
      cells.forEach((cell, key) => {
        if (!cell?.value) return;
        const r = Number(String(key).split(':')[0]);
        if (Number.isFinite(r) && r + 1 > nextRow) nextRow = r + 1;
      });
      values.forEach((val, c) => {
        cells.set(`${nextRow}:${c}`, { value: val === null || val === undefined ? '' : String(val).slice(0, 10_000) });
      });
      return { ok: true, row: nextRow + 1, count: values.length };
    }));

    // Async SSRF-blocked fetch bridge
    const fetchFn = vm.newFunction('fetch', (urlHandle, optsHandle) => {
      const rawUrl = String(vm.dump(urlHandle) ?? '');
      const opts = optsHandle ? (vm.dump(optsHandle) as { method?: string; headers?: Record<string, string>; body?: string }) : undefined;
      const promise = vm.newPromise();
      void ssrfSafeFetch(rawUrl, opts)
        .then((res) => {
          if (vm.alive) {
            const payload = vm.newString(JSON.stringify(res));
            promise.resolve(payload);
            payload.dispose();
            runtime.executePendingJobs();
          }
        })
        .catch((err) => {
          if (vm.alive) {
            const msg = err instanceof Error ? err.message : String(err);
            const errHandle = vm.newError(msg);
            promise.reject(errHandle);
            errHandle.dispose();
            runtime.executePendingJobs();
          }
        });
      promise.settled.then(() => {});
      return promise.handle;
    });
    handlesToDispose.push(fetchFn);
    vm.setProp(hostObj, 'fetch', fetchFn);

    vm.setProp(vm.global, '__workdeskHost', hostObj);
    const activeDocLiteral = JSON.stringify(input.docId ?? '');

    // Inject ergonomic facades (`workdesk` & `SpreadsheetApp`)
    const bootstrapRes = vm.evalCode(`
      const __ACTIVE_DOC_ID__ = ${activeDocLiteral};
      const workdesk = {
        activeDocId: __ACTIVE_DOC_ID__,
        listDocs: () => JSON.parse(__workdeskHost.listDocs()),
        getDoc: (id) => JSON.parse(__workdeskHost.getDoc(id || __ACTIVE_DOC_ID__)),
        updateDocTitle: (id, title) => JSON.parse(__workdeskHost.updateDocTitle(id || __ACTIVE_DOC_ID__, title)),
        getSheetValue: (id, sheet, a1) => JSON.parse(__workdeskHost.getSheetValue(id || __ACTIVE_DOC_ID__, sheet || '', a1)),
        setSheetValue: (id, sheet, a1, val) => JSON.parse(__workdeskHost.setSheetValue(id || __ACTIVE_DOC_ID__, sheet || '', a1, val)),
        appendSheetRow: (id, sheet, values) => JSON.parse(__workdeskHost.appendSheetRow(id || __ACTIVE_DOC_ID__, sheet || '', values)),
        fetch: async (url, opts) => JSON.parse(await __workdeskHost.fetch(String(url), opts)),
      };
      const SpreadsheetApp = {
        getActiveSpreadsheet: () => ({
          getId: () => __ACTIVE_DOC_ID__,
          getActiveSheet: () => ({
            getRange: (a1) => ({
              getValue: () => workdesk.getSheetValue(__ACTIVE_DOC_ID__, '', a1),
              setValue: (val) => workdesk.setSheetValue(__ACTIVE_DOC_ID__, '', a1, val),
            }),
            appendRow: (values) => workdesk.appendSheetRow(__ACTIVE_DOC_ID__, '', values),
          }),
        }),
      };
      const fetch = (url, opts) => workdesk.fetch(url, opts);
    `, 'workdesk-bootstrap.js');
    if (bootstrapRes.error) {
      const errMsg = JSON.stringify(vm.dump(bootstrapRes.error));
      bootstrapRes.error.dispose();
      throw new Error(`Sandbox bootstrap failed: ${errMsg}`);
    }
    bootstrapRes.value.dispose();

    // Execute user script inside an async IIFE so top-level await works cleanly
    const wrapped = `(async () => {\n${input.code}\n})();`;
    const evalRes = vm.evalCode(wrapped, 'user-script.js');
    if (evalRes.error) {
      const dumpedErr = vm.dump(evalRes.error);
      evalRes.error.dispose();
      const errStr = typeof dumpedErr === 'object' && dumpedErr && 'message' in dumpedErr
        ? String((dumpedErr as { message: unknown }).message)
        : String(dumpedErr);
      return {
        ok: false,
        result: null,
        logs,
        durationMs: Date.now() - startedAt,
        timeoutMs,
        memoryLimitMb: 128,
        error: errStr.includes('interrupted') ? `Script exceeded CPU timeout (${timeoutMs}ms).` : errStr,
      };
    }

    // Drain promise jobs while checking deadline
    let promiseState = vm.getPromiseState(evalRes.value);
    while (promiseState.type === 'pending') {
      if (Date.now() > deadline) {
        evalRes.value.dispose();
        return {
          ok: false,
          result: null,
          logs,
          durationMs: Date.now() - startedAt,
          timeoutMs,
          memoryLimitMb: 128,
          error: `Script exceeded CPU timeout (${timeoutMs}ms).`,
        };
      }
      const pending = runtime.executePendingJobs();
      if (pending.error) {
        pending.error.dispose();
      }
      promiseState = vm.getPromiseState(evalRes.value);
      if (promiseState.type === 'pending') {
        await new Promise((r) => setTimeout(r, 10));
      }
    }

    if (promiseState.type === 'rejected') {
      const dumpedErr = vm.dump(promiseState.error);
      promiseState.error.dispose();
      evalRes.value.dispose();
      const errStr = typeof dumpedErr === 'object' && dumpedErr && 'message' in dumpedErr
        ? String((dumpedErr as { message: unknown }).message)
        : String(dumpedErr);
      return {
        ok: false,
        result: null,
        logs,
        durationMs: Date.now() - startedAt,
        timeoutMs,
        memoryLimitMb: 128,
        error: errStr.includes('interrupted') ? `Script exceeded CPU timeout (${timeoutMs}ms).` : errStr,
      };
    }

    const finalVal = vm.dump(promiseState.value);
    promiseState.value.dispose();
    evalRes.value.dispose();

    return {
      ok: true,
      result: finalVal ?? null,
      logs,
      durationMs: Date.now() - startedAt,
      timeoutMs,
      memoryLimitMb: 128,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      result: null,
      logs,
      durationMs: Date.now() - startedAt,
      timeoutMs,
      memoryLimitMb: 128,
      error: rawMsg.includes('interrupted') ? `Script exceeded CPU timeout (${timeoutMs}ms).` : rawMsg,
    };
  } finally {
    for (const h of handlesToDispose) {
      try {
        h.dispose();
      } catch {
        // ignore double-dispose
      }
    }
    vm.dispose();
    runtime.dispose();
  }
}
