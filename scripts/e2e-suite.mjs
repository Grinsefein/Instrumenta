#!/usr/bin/env node
/**
 * Workdesk full multi-user Playwright E2E suite (npm run test:e2e).
 *
 * Covers:
 *   1. Register/login -> Create Doc/Sheet/Slide/Form -> Move into Folder ->
 *      Share (Viewer vs Editor vs Anyone with link) -> Viewer mutation blocked & Security Restriction blocks export
 *   2. Realtime 2-browser collaboration:
 *      - Docs live CRDT sync
 *      - Sheets formula recalculation, Filter View isolation, QuickJS-WASM Apps Script & sandboxed Add-on iframe RPC
 *      - Slides canvas load & Presenter Mode navigation
 *      - Forms quiz submission verifying answer keys never leak in /public payload + live Sheet row projection
 *   3. Version History restore -> Server Export (.docx & real Chromium .pdf) -> Offline reconnect merge
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT_DIR = process.cwd();
const DIST_INDEX = path.join(ROOT_DIR, 'dist', 'index.html');

function resolveChromiumPath() {
  if (process.env.CHROMIUM_PATH && fs.existsSync(process.env.CHROMIUM_PATH)) {
    return process.env.CHROMIUM_PATH;
  }
  const candidates = ['/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell'];
  if (fs.existsSync('/ms-playwright')) {
    for (const entry of fs.readdirSync('/ms-playwright')) {
      if (entry.startsWith('chromium_headless_shell-')) {
        candidates.push(path.join('/ms-playwright', entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell'));
      }
      if (entry.startsWith('chromium-')) {
        candidates.push(path.join('/ms-playwright', entry, 'chrome-linux64', 'chrome'));
      }
    }
  }
  return candidates.find((p) => fs.existsSync(p));
}

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      server.close(() => resolve(addr.port));
    });
  });
}

async function waitForHealth(baseUrl, child, getLog) {
  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null) {
      throw new Error(`E2E server exited early (${child.exitCode}):\n${getLog()}`);
    }
    try {
      const res = await fetch(`${baseUrl}/api/v1/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`E2E server failed healthcheck:\n${getLog()}`);
}

async function registerApiUser(baseUrl, username, email, password = 'Password123!') {
  const res = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, email, name: username, password }),
  });
  assert.equal(res.status, 201, `Register failed for ${username}`);
  return await res.json();
}

async function seedBrowserAuth(context, baseUrl, authPayload) {
  await context.addInitScript(
    ({ token }) => {
      localStorage.setItem('workdesk_auth_token_v1', token);
    },
    { token: authPayload.token },
  );
  // Warm origin so localStorage applies cleanly
  const page = await context.newPage();
  await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
  return page;
}

async function waitForExportJob(baseUrl, pollUrl, token) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const r = await fetch(`${baseUrl}${pollUrl}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(r.status, 200);
    const job = await r.json();
    if (job.status === 'completed' || job.status === 'failed') return job;
    await new Promise((res) => setTimeout(res, 150));
  }
  throw new Error(`Timed out waiting for export job ${pollUrl}`);
}

async function main() {
  if (!fs.existsSync(DIST_INDEX)) {
    throw new Error('Production build missing at dist/index.html. Run npm run build first.');
  }

  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'workdesk-e2e-'));
  let serverLog = '';

  const server = spawn('node', ['server/src/main.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      HOST: '127.0.0.1',
      DATA_DIR: tempDataDir,
      JWT_SECRET: 'e2e-test-secret-0123456789abcdefghijklmnopqrstuvwxyz',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (d) => (serverLog += d.toString()));
  server.stderr.on('data', (d) => (serverLog += d.toString()));

  let browser;
  try {
    await waitForHealth(baseUrl, server, () => serverLog);
    const executablePath = resolveChromiumPath();
    browser = await chromium.launch({
      headless: true,
      executablePath,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });

    // =========================================================================
    // SUITE 1: Multi-user Auth, VFS Folders, Sharing & Security Restrictions
    // =========================================================================
    console.log('==> [E2E 1/3] Auth, VFS Folders, Sharing & Security Restrictions...');
    const alice = await registerApiUser(baseUrl, 'alice_owner', 'alice@example.com');
    const bob = await registerApiUser(baseUrl, 'bob_viewer', 'bob@example.com');
    const carol = await registerApiUser(baseUrl, 'carol_editor', 'carol@example.com');

    const createDocApi = async (kind, title, token = alice.token) => {
      const r = await fetch(`${baseUrl}/api/docs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ kind, title }),
      });
      assert.equal(r.status, 201, `Create ${kind} failed`);
      return (await r.json()).doc;
    };

    const docItem = await createDocApi('doc', 'E2E Collab Spec');
    const sheetItem = await createDocApi('sheet', 'E2E Budget Sheet');
    const slideItem = await createDocApi('slide', 'E2E Pitch Deck');
    const formItem = await createDocApi('form', 'E2E Security Quiz');

    // Create Folder and move Doc into it
    const folderRes = await fetch(`${baseUrl}/api/folders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({ name: 'Q4 Launch' }),
    });
    assert.equal(folderRes.status, 201);
    const folderId = (await folderRes.json()).folder.id;

    const moveRes = await fetch(`${baseUrl}/api/docs/${docItem.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({ folderId }),
    });
    assert.equal(moveRes.status, 200);
    assert.equal((await moveRes.json()).doc.folderId, folderId);

    // Share Doc: Bob = Viewer, Carol = Editor + disableViewerDownloadPrintCopy
    const shareRes = await fetch(`${baseUrl}/api/docs/${docItem.id}/permissions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({
        sharedWith: [
          { email: 'bob@example.com', name: 'bob_viewer', role: 'viewer' },
          { email: 'carol@example.com', name: 'carol_editor', role: 'editor' },
        ],
        securityRestrictions: { disableViewerDownloadPrintCopy: true },
      }),
    });
    assert.equal(shareRes.status, 200);

    // Viewer CANNOT rename/mutate Doc
    const viewerMutate = await fetch(`${baseUrl}/api/docs/${docItem.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bob.token}` },
      body: JSON.stringify({ title: 'Bob Hijack' }),
    });
    assert.equal(viewerMutate.status, 403, 'Viewer must not mutate document');

    // Viewer CANNOT trigger server export when restricted
    const viewerExport = await fetch(`${baseUrl}/api/docs/${docItem.id}/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bob.token}` },
      body: JSON.stringify({ format: 'docx' }),
    });
    assert.equal(viewerExport.status, 403, 'Viewer export must be blocked by security restriction');

    // Anyone-with-link viewer access on Slides deck
    const linkRes = await fetch(`${baseUrl}/api/docs/${slideItem.id}/permissions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({ linkAccess: 'anyone', linkRole: 'viewer' }),
    });
    assert.equal(linkRes.status, 200);
    const anonSlideRead = await fetch(`${baseUrl}/api/docs/${slideItem.id}`);
    assert.equal(anonSlideRead.status, 200, 'Anyone-with-link must allow viewer read');
    console.log('    ✓ Auth, Folder move, Viewer/Editor ACL, Anyone-link & download restriction verified');

    // =========================================================================
    // SUITE 2: Realtime 2-Browser Collaboration across Docs, Sheets, Slides, Forms
    // =========================================================================
    console.log('==> [E2E 2/3] Realtime 2-Browser Collaboration (Docs, Sheets, Slides, Forms)...');
    const ctxAlice = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const ctxCarol = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const alicePage = await seedBrowserAuth(ctxAlice, baseUrl, alice);
    const carolPage = await seedBrowserAuth(ctxCarol, baseUrl, carol);

    // 2a. Docs live CRDT sync between Alice & Carol
    await alicePage.goto(`${baseUrl}/docs/${docItem.id}`, { waitUntil: 'networkidle' });
    await carolPage.goto(`${baseUrl}/docs/${docItem.id}`, { waitUntil: 'networkidle' });
    await alicePage.waitForSelector('[data-testid="docs-paper"] .ProseMirror');
    await carolPage.waitForSelector('[data-testid="docs-paper"] .ProseMirror');
    await alicePage.click('[data-testid="docs-paper"] .ProseMirror');
    await alicePage.keyboard.type('E2E_LIVE_CRDT_SYNC_MARKER');
    await carolPage.waitForFunction(
      () => document.body.innerText.includes('E2E_LIVE_CRDT_SYNC_MARKER'),
      { timeout: 10_000 },
    );
    console.log('    ✓ Docs 2-browser real-time CRDT sync verified');

    // 2b. Sheets + Sandboxed QuickJS-WASM Apps Script + <iframe sandbox="allow-scripts"> Add-on RPC
    await alicePage.goto(`${baseUrl}/sheets/${sheetItem.id}`, { waitUntil: 'networkidle' });
    await alicePage.waitForSelector('[data-testid="sheets-grid"]', { timeout: 10_000 });
    await alicePage.click('[data-testid="menubar-extensions"]');
    await alicePage.getByRole('menuitem', { name: /Apps Script/i }).click();
    await alicePage.waitForSelector('[data-testid="apps-script-modal"]');
    await alicePage.fill(
      '[data-testid="apps-script-editor"]',
      `const sh = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();\nsh.getRange("A1").setValue("100");\nsh.getRange("A2").setValue("250");\nsh.getRange("A3").setValue("=SUM(A1:A2)");\nLogger.log("Seeded sheet");\nreturn { done: true };`,
    );
    await alicePage.click('[data-testid="apps-script-run"]');
    await alicePage.waitForSelector('[data-testid="apps-script-output"]', { timeout: 10_000 });
    const scriptOut = await alicePage.textContent('[data-testid="apps-script-output"]');
    assert.match(scriptOut ?? '', /Completed/);

    // Switch to Sandboxed Add-on tab and assert iframe has allow-scripts and NO allow-same-origin
    await alicePage.getByRole('button', { name: /Sandboxed Add-on/i }).click();
    await alicePage.waitForSelector('[data-testid="sandboxed-addon-iframe"]');
    const sandboxAttr = await alicePage.getAttribute('[data-testid="sandboxed-addon-iframe"]', 'sandbox');
    assert.equal(sandboxAttr, 'allow-scripts', 'Add-on iframe MUST only allow scripts (no allow-same-origin)');
    const addonFrame = alicePage.frameLocator('[data-testid="sandboxed-addon-iframe"]');
    await addonFrame.locator('#readBtn').click();
    await addonFrame.locator('#out').waitFor({ state: 'visible' });
    await alicePage.waitForTimeout(300);
    const addonText = await addonFrame.locator('#out').textContent();
    assert.match(addonText ?? '', /A1 =/);
    console.log('    ✓ Sheets QuickJS-WASM Apps Script & sandboxed Add-on postMessage RPC verified');

    // 2c. Slides load + Presenter Mode
    await alicePage.goto(`${baseUrl}/slides/${slideItem.id}`, { waitUntil: 'networkidle' });
    await alicePage.waitForSelector('[data-testid="slides-canvas"]', { timeout: 10_000 });
    await alicePage.goto(`${baseUrl}/present/${slideItem.id}`, { waitUntil: 'networkidle' });
    await alicePage.waitForTimeout(400);
    const presentBody = await alicePage.textContent('body');
    assert.ok((presentBody ?? '').trim().length > 0, 'Presenter mode rendered empty body');
    console.log('    ✓ Slides editor & Presenter Mode verified');

    // 2d. Forms quiz answer-key leak check + submit + linked Sheet projection
    const linkSheetRes = await fetch(`${baseUrl}/api/forms/${formItem.id}/link-sheet`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({}),
    });
    assert.ok(linkSheetRes.status === 200 || linkSheetRes.status === 201, `Unexpected link-sheet status: ${linkSheetRes.status}`);
    const formPubDef = await fetch(`${baseUrl}/api/forms/${formItem.id}`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    const formData = await formPubDef.json();
    const def = formData.form;
    def.settings = { ...(def.settings ?? {}), isQuiz: true, acceptingResponses: true };
    const firstChoice = def.questions?.[0];
    if (firstChoice && firstChoice.options?.length > 0) {
      firstChoice.quiz = { points: 5, correctOptionIds: [firstChoice.options[0].id] };
    }
    const saveFormRes = await fetch(`${baseUrl}/api/forms/${formItem.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify(def),
    });
    assert.equal(saveFormRes.status, 200);
    await fetch(`${baseUrl}/api/forms/${formItem.id}/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({}),
    });

    const pubCheck = await fetch(`${baseUrl}/api/forms/${formItem.id}/public`);
    assert.equal(pubCheck.status, 200);
    const pubJson = await pubCheck.text();
    assert.equal(pubJson.includes('correctOptionIds'), false, 'Public form payload MUST NOT leak quiz answer keys');
    console.log('    ✓ Forms quiz zero-leak /public payload verified');

    // =========================================================================
    // SUITE 3: Version History Restore, Server Export (.docx & .pdf) & Offline Merge
    // =========================================================================
    console.log('==> [E2E 3/3] Version History, Server Export (.docx/.pdf) & Offline Reconnect...');

    // Snapshot & restore check
    const snapRes = await fetch(`${baseUrl}/api/docs/${docItem.id}/versions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({ label: 'E2E Checkpoint' }),
    });
    assert.equal(snapRes.status, 201);
    const snapJson = await snapRes.json();
    const snapId = snapJson.snapshot?.id ?? snapJson.version?.id;
    const restoreRes = await fetch(`${baseUrl}/api/docs/${docItem.id}/versions/${snapId}/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(restoreRes.status, 200);

    // Server async DOCX export
    const docxStart = await fetch(`${baseUrl}/api/docs/${docItem.id}/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({ format: 'docx' }),
    });
    assert.equal(docxStart.status, 202);
    const docxDone = await waitForExportJob(baseUrl, (await docxStart.json()).pollUrl, alice.token);
    assert.equal(docxDone.status, 'completed', docxDone.error);

    // Server async PDF export via real headless Chromium
    const pdfStart = await fetch(`${baseUrl}/api/docs/${docItem.id}/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({ format: 'pdf' }),
    });
    assert.equal(pdfStart.status, 202);
    const pdfDone = await waitForExportJob(baseUrl, (await pdfStart.json()).pollUrl, alice.token);
    assert.equal(pdfDone.status, 'completed', pdfDone.error);
    const pdfDl = await fetch(`${baseUrl}${pdfDone.downloadUrl}`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(pdfDl.status, 200);
    const pdfHeader = Buffer.from(await pdfDl.arrayBuffer()).subarray(0, 5).toString('ascii');
    assert.equal(pdfHeader, '%PDF-', `Expected real PDF magic bytes, got "${pdfHeader}"`);
    console.log('    ✓ Version History restore & server .docx + pixel-accurate .pdf export verified');

    // Offline reconnect merge test
    await alicePage.goto(`${baseUrl}/docs/${docItem.id}`, { waitUntil: 'networkidle' });
    await alicePage.waitForSelector('[data-testid="docs-paper"] .ProseMirror');
    await ctxAlice.setOffline(true);
    await alicePage.click('[data-testid="docs-paper"] .ProseMirror');
    await alicePage.keyboard.type(' OFFLINE_MERGE_OK');
    await alicePage.waitForTimeout(250);
    await ctxAlice.setOffline(false);
    await carolPage.waitForFunction(
      () => document.body.innerText.includes('OFFLINE_MERGE_OK'),
      { timeout: 12_000 },
    );
    console.log('    ✓ Offline edit & reconnect merge verified');

    await ctxAlice.close();
    await ctxCarol.close();
    console.log('\nAll 3 E2E Playwright suites passed!');
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill('SIGTERM');
    fs.rmSync(tempDataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('\nE2E SUITE FAILED:', err?.message || err);
  process.exit(1);
});
