import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createApp } from '../src/app.ts';
import { WorkspaceStore } from '../src/store.ts';

async function startExportTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'workdesk-export-test-'));
  const store = new WorkspaceStore({
    dataDir: tmpDir,
    storePath: path.join(tmpDir, 'store.json'),
  });
  const instance = createApp({
    dbPath: path.join(tmpDir, 'test.sqlite'),
    store,
    jwtSecret: 'test-secret-export-12345678901234567890',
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

async function waitForTerminalJob(baseUrl: string, pollUrl: string, token: string) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const res = await fetch(`${baseUrl}${pollUrl}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 200);
    const job = (await res.json()) as {
      id: string;
      status: string;
      error?: string;
      downloadUrl: string;
      sizeBytes?: number;
    };
    if (job.status === 'completed' || job.status === 'failed') return job;
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error('Timed out waiting for export job');
}

test('Export queue: capabilities, real artifact exports, ownership checks, and viewer restriction', async () => {
  const srv = await startExportTestServer();
  try {
    const owner = await registerUser(srv.baseUrl, 'ownerexp', 'ownerexp@example.com');
    const viewer = await registerUser(srv.baseUrl, 'viewerexp', 'viewerexp@example.com');

    // Capabilities endpoint reports bundled fonts
    const capsRes = await fetch(`${srv.baseUrl}/api/exports/capabilities`);
    assert.equal(capsRes.status, 200);
    const caps = (await capsRes.json()) as {
      bundledFontsCount: number;
      chromiumAvailable: boolean;
      libreOfficeAvailable: boolean;
      supportedFormats: string[];
    };
    assert.ok(caps.bundledFontsCount >= 24, `expected >= 24 bundled font TTFs, got ${caps.bundledFontsCount}`);
    assert.ok(caps.supportedFormats.includes('pdf'));
    assert.ok(caps.supportedFormats.includes('docx'));

    // Create a Doc, Sheet, and Slide
    const createKind = async (kind: 'doc' | 'sheet' | 'slide', title: string) => {
      const r = await fetch(`${srv.baseUrl}/api/docs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
        body: JSON.stringify({ kind, title }),
      });
      assert.equal(r.status, 201);
      const { doc } = (await r.json()) as { doc: { id: string } };
      return doc.id;
    };

    const docId = await createKind('doc', 'Quarterly Brief');
    const sheetId = await createKind('sheet', 'Budget 2026');
    const slideId = await createKind('slide', 'Board Deck');

    // Seed sample spreadsheet cells so CSV/XLSX exports contain real values
    const sheetYDoc = srv.store.getYDoc(sheetId);
    const sheetsArr = sheetYDoc.getArray<{ id: string; name: string }>('sheets').toArray();
    if (sheetsArr[0]) {
      const cellsRoot = sheetYDoc.getMap<import('yjs').Map<{ value: string }>>('cells');
      const tabCells = cellsRoot.get(sheetsArr[0].id);
      if (tabCells) {
        tabCells.set('0:0', { value: 'Category' });
        tabCells.set('0:1', { value: 'Amount' });
        tabCells.set('1:0', { value: 'Cloud' });
        tabCells.set('1:1', { value: '420' });
      }
    }

    // Real DOCX export + download
    const docxStart = await fetch(`${srv.baseUrl}/api/docs/${docId}/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
      body: JSON.stringify({ format: 'docx' }),
    });
    assert.equal(docxStart.status, 202);
    const docxJob = (await docxStart.json()) as { id: string; pollUrl: string; downloadUrl: string };

    // Cross-user poll/download must be denied (403)
    const crossPoll = await fetch(`${srv.baseUrl}${docxJob.pollUrl}`, {
      headers: { Authorization: `Bearer ${viewer.token}` },
    });
    assert.equal(crossPoll.status, 403);

    const finishedDocx = await waitForTerminalJob(srv.baseUrl, docxJob.pollUrl, owner.token);
    assert.equal(finishedDocx.status, 'completed', finishedDocx.error);
    assert.ok((finishedDocx.sizeBytes ?? 0) > 1000);

    const dlDocx = await fetch(`${srv.baseUrl}${finishedDocx.downloadUrl}`, {
      headers: { Authorization: `Bearer ${owner.token}` },
    });
    assert.equal(dlDocx.status, 200);
    assert.equal(dlDocx.headers.get('x-content-type-options'), 'nosniff');
    assert.match(dlDocx.headers.get('content-disposition') ?? '', /attachment; filename="Quarterly_Brief\.docx"/);
    const docxBytes = new Uint8Array(await dlDocx.arrayBuffer());
    assert.equal(docxBytes[0], 0x50); // 'P'
    assert.equal(docxBytes[1], 0x4b); // 'K'

    // Real XLSX, CSV, PPTX, RTF exports
    for (const [id, format] of [
      [sheetId, 'xlsx'],
      [sheetId, 'csv'],
      [slideId, 'pptx'],
      [docId, 'rtf'],
    ] as const) {
      const start = await fetch(`${srv.baseUrl}/api/docs/${id}/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
        body: JSON.stringify({ format }),
      });
      assert.equal(start.status, 202);
      const started = (await start.json()) as { pollUrl: string };
      const done = await waitForTerminalJob(srv.baseUrl, started.pollUrl, owner.token);
      assert.equal(done.status, 'completed', `${format} failed: ${done.error}`);
      assert.ok((done.sizeBytes ?? 0) > 0);
    }

    // Invalid format returns 400
    const badFmt = await fetch(`${srv.baseUrl}/api/docs/${docId}/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
      body: JSON.stringify({ format: 'exe' }),
    });
    assert.equal(badFmt.status, 400);

    // Owner disables download/copy/print for viewers
    srv.store.updateDocMeta(docId, {
      sharedWith: [
        { email: 'ownerexp@example.com', name: 'ownerexp', role: 'owner', addedAt: Date.now() },
        { email: 'viewerexp@example.com', name: 'viewerexp', role: 'viewer', addedAt: Date.now() },
      ],
      disableDownloadCopyPrint: true,
    });
    const blocked = await fetch(`${srv.baseUrl}/api/docs/${docId}/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewer.token}` },
      body: JSON.stringify({ format: 'docx' }),
    });
    assert.equal(blocked.status, 403);

    // If Chromium / LibreOffice are absent, jobs must fail honestly rather than returning stub bytes
    if (!caps.chromiumAvailable) {
      const pdfStart = await fetch(`${srv.baseUrl}/api/docs/${docId}/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
        body: JSON.stringify({ format: 'pdf' }),
      });
      assert.equal(pdfStart.status, 202);
      const pdfJob = await waitForTerminalJob(srv.baseUrl, ((await pdfStart.json()) as { pollUrl: string }).pollUrl, owner.token);
      assert.equal(pdfJob.status, 'failed');
      assert.match(pdfJob.error ?? '', /Chromium/i);
    }
    if (!caps.libreOfficeAvailable) {
      const odtStart = await fetch(`${srv.baseUrl}/api/docs/${docId}/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
        body: JSON.stringify({ format: 'odt' }),
      });
      assert.equal(odtStart.status, 202);
      const odtJob = await waitForTerminalJob(srv.baseUrl, ((await odtStart.json()) as { pollUrl: string }).pollUrl, owner.token);
      assert.equal(odtJob.status, 'failed');
      assert.match(odtJob.error ?? '', /LibreOffice/i);
    }
  } finally {
    await srv.close();
  }
});
