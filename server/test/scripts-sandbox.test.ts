import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createApp } from '../src/app.ts';
import { WorkspaceStore } from '../src/store.ts';
import { isBlockedIpAddress, validateSafeOutboundUrl } from '../src/services/scriptSandbox.ts';

async function startSandboxTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'workdesk-sandbox-test-'));
  const store = new WorkspaceStore({
    dataDir: tmpDir,
    storePath: path.join(tmpDir, 'store.json'),
  });
  const instance = createApp({
    dbPath: path.join(tmpDir, 'test.sqlite'),
    store,
    jwtSecret: 'test-secret-sandbox-12345678901234567890',
    allowRegistration: true,
    tokenTtlDays: 7,
  });
  const server = http.createServer(instance.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    store,
    close: async () => {
      await new Promise<void>((r) => server.close(() => r()));
      instance.db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

async function registerUser(baseUrl: string, username: string, email: string) {
  const res = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, email, name: username, password: 'Password123!' }),
  });
  assert.equal(res.status, 201);
  return (await res.json()) as { token: string; user: { id: string; email: string } };
}

test('SSRF IP & URL validator blocks loopback, private RFC1918, metadata, and non-http protocols', async () => {
  for (const ip of ['127.0.0.1', '10.0.0.1', '172.16.5.1', '192.168.1.10', '169.254.169.254', '0.0.0.0', '::1', 'fe80::1', 'fc00::1', '::ffff:127.0.0.1']) {
    assert.equal(isBlockedIpAddress(ip), true, `expected ${ip} to be blocked`);
  }
  assert.equal(isBlockedIpAddress('93.184.216.34'), false);

  for (const badUrl of [
    'http://127.0.0.1:3000/api/v1/health',
    'http://localhost/admin',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.5/internal',
    'http://192.168.1.1/router',
    'file:///etc/passwd',
    'ftp://example.com/file',
  ]) {
    await assert.rejects(() => validateSafeOutboundUrl(badUrl), /Blocked fetch/i, `expected ${badUrl} to be blocked`);
  }
});

test('QuickJS-WASM sandbox: SpreadsheetApp scoped access, CPU timeout, permission checks, and SSRF guard', async () => {
  const srv = await startSandboxTestServer();
  try {
    const owner = await registerUser(srv.baseUrl, 'ownerscr', 'ownerscr@example.com');
    const viewer = await registerUser(srv.baseUrl, 'viewerscr', 'viewerscr@example.com');

    // Sandbox info endpoint
    const infoRes = await fetch(`${srv.baseUrl}/api/scripts/sandbox-info`);
    assert.equal(infoRes.status, 200);
    const info = (await infoRes.json()) as { engine: string; memoryLimitMb: number; defaultTimeoutMs: number; maxTimeoutMs: number };
    assert.equal(info.engine, 'quickjs-wasm');
    assert.equal(info.memoryLimitMb, 128);
    assert.equal(info.defaultTimeoutMs, 5000);
    assert.equal(info.maxTimeoutMs, 30000);

    // Owner creates sheet and shares with viewer as read-only
    const createRes = await fetch(`${srv.baseUrl}/api/docs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
      body: JSON.stringify({ kind: 'sheet', title: 'Automation Sheet' }),
    });
    assert.equal(createRes.status, 201);
    const { doc } = (await createRes.json()) as { doc: { id: string } };

    srv.store.updateDocMeta(doc.id, {
      sharedWith: [
        { email: 'ownerscr@example.com', name: 'ownerscr', role: 'owner', addedAt: Date.now() },
        { email: 'viewerscr@example.com', name: 'viewerscr', role: 'viewer', addedAt: Date.now() },
      ],
    });

    // Owner script writes cell and reads it back
    const runOwner = await fetch(`${srv.baseUrl}/api/scripts/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
      body: JSON.stringify({
        docId: doc.id,
        code: `
          const sh = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
          sh.getRange("A1").setValue("Revenue");
          sh.getRange("B1").setValue("950");
          sh.appendRow(["Costs", "300"]);
          Logger.log("Updated sheet");
          return { a1: sh.getRange("A1").getValue(), b1: sh.getRange("B1").getValue() };
        `,
      }),
    });
    assert.equal(runOwner.status, 200);
    const ownerData = (await runOwner.json()) as { ok: boolean; result: { a1: string; b1: string }; logs: string[] };
    assert.equal(ownerData.ok, true);
    assert.deepEqual(ownerData.result, { a1: 'Revenue', b1: '950' });
    assert.deepEqual(ownerData.logs, ['Updated sheet']);

    // Viewer can read A1, but CANNOT mutate A1
    const runViewerRead = await fetch(`${srv.baseUrl}/api/scripts/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewer.token}` },
      body: JSON.stringify({
        docId: doc.id,
        code: `return SpreadsheetApp.getActiveSpreadsheet().getActiveSheet().getRange("A1").getValue();`,
      }),
    });
    assert.equal(runViewerRead.status, 200);
    assert.equal(((await runViewerRead.json()) as { result: string }).result, 'Revenue');

    const runViewerWrite = await fetch(`${srv.baseUrl}/api/scripts/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewer.token}` },
      body: JSON.stringify({
        docId: doc.id,
        code: `SpreadsheetApp.getActiveSpreadsheet().getActiveSheet().getRange("A1").setValue("HACKED");`,
      }),
    });
    assert.equal(runViewerWrite.status, 400);
    const writeErr = (await runViewerWrite.json()) as { ok: boolean; error: string };
    assert.equal(writeErr.ok, false);
    assert.match(writeErr.error, /Permission denied/i);

    // Infinite loop is terminated by strict CPU timeout
    const runLoop = await fetch(`${srv.baseUrl}/api/scripts/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
      body: JSON.stringify({
        timeoutMs: 250,
        code: `while (true) {}`,
      }),
    });
    assert.equal(runLoop.status, 400);
    const loopErr = (await runLoop.json()) as { ok: boolean; error: string; durationMs: number };
    assert.equal(loopErr.ok, false);
    assert.match(loopErr.error, /timeout/i);
    assert.ok(loopErr.durationMs < 3000, `expected fast interrupt, got ${loopErr.durationMs}ms`);

    // SSRF fetch inside QuickJS-WASM is blocked
    const runSsrf = await fetch(`${srv.baseUrl}/api/scripts/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
      body: JSON.stringify({
        code: `return await fetch("http://127.0.0.1:3000/api/v1/health");`,
      }),
    });
    assert.equal(runSsrf.status, 400);
    const ssrfErr = (await runSsrf.json()) as { ok: boolean; error: string };
    assert.equal(ssrfErr.ok, false);
    assert.match(ssrfErr.error, /Blocked fetch/i);
  } finally {
    await srv.close();
  }
});
