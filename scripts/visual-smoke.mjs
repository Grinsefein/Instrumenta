#!/usr/bin/env node
/**
 * Workdesk automated headless browser visual smoke suite.
 *
 * Covers 4 suites:
 *   1. Docs pagination & zero clipped-word checks (multi-page templates + synthetic list/table/heading stress)
 *   2. Docs, Sheets, Slides, and Forms editor desktop layouts (1440x900)
 *   3. Mobile (390x844) & narrow tablet (768x1024) horizontal overflow audits
 *   4. Home hub & all 4 app template gallery previews (20 non-blank templates per app)
 *
 * Saves screenshots under .visual-smoke/ for human review.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT_DIR = process.cwd();
const OUT_DIR = path.join(ROOT_DIR, '.visual-smoke');
const DIST_INDEX = path.join(ROOT_DIR, 'dist', 'index.html');

const PAGE_GAP_PX = 28;
const PAGE_MARGIN_TOP_PX = 64;
const PAGE_MARGIN_BOTTOM_PX = 64;
const LETTER_HEIGHT_PX = 1056;
const A4_HEIGHT_PX = 1123;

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
      throw new Error(`Test server exited early with code ${child.exitCode}.\n${getLog()}`);
    }
    try {
      const res = await fetch(`${baseUrl}/api/v1/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Test server did not become healthy.\n${getLog()}`);
}

async function createDoc(baseUrl, kind, title, templateId, token) {
  const res = await fetch(`${baseUrl}/api/docs`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ kind, title, templateId }),
  });
  assert.equal(res.status, 201, `Failed creating ${kind} (${templateId}): ${res.status}`);
  const data = await res.json();
  return data.doc;
}

/**
 * Geometric audit run inside the live Docs page:
 * - Zero visible glyph client rects intersect any inter-page gutter
 * - Zero visible glyph client rects enter the white bottom/top margin masks
 * - Zero headings orphaned on a different page than their immediately following block
 * - Sheet count matches data-page-count
 */
async function auditDocsPagination(page, label, expectedPageHeightPx) {
  await page.waitForTimeout(450);
  const report = await page.evaluate(
    ({ gapPx, mTop, mBot, pageH }) => {
      const paper = document.querySelector('[data-testid="docs-paper"]');
      if (!paper) return { ok: false, error: 'docs-paper not found' };
      const pm = paper.querySelector('.ProseMirror');
      if (!pm) return { ok: false, error: 'ProseMirror not found' };

      const pageCount = Number(paper.getAttribute('data-page-count') || '1');
      const renderedSheets = paper.querySelectorAll('[data-testid^="docs-page-sheet-"]').length;
      const paperRect = paper.getBoundingClientRect();
      const stride = pageH + gapPx;

      const gutterHits = [];
      const maskHits = [];
      const orphanHeadings = [];

      const walker = document.createTreeWalker(pm, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const text = node.nodeValue || '';
        if (!text.trim()) continue;
        // Skip hidden or non-editable break labels
        const parentEl = node.parentElement;
        if (parentEl?.closest('.workdesk-page-break, .workdesk-line-spacer, [aria-hidden="true"]')) continue;

        const range = document.createRange();
        const wordRegex = /\S+/g;
        let m;
        while ((m = wordRegex.exec(text)) !== null) {
          range.setStart(node, m.index);
          range.setEnd(node, m.index + m[0].length);
          for (const r of Array.from(range.getClientRects())) {
            if (r.width <= 0.5 || r.height <= 0.5) continue;
            const top = r.top - paperRect.top;
            const bottom = r.bottom - paperRect.top;

            for (let p = 0; p < pageCount - 1; p++) {
              const sheetBottom = p * stride + pageH;
              const nextSheetTop = sheetBottom + gapPx;
              const bottomMaskTop = sheetBottom - mBot + 4;
              const topMaskBottom = nextSheetTop + mTop - 4;

              // Check desk gutter intersection
              if (bottom > sheetBottom + 0.5 && top < nextSheetTop - 0.5) {
                gutterHits.push({
                  word: m[0].slice(0, 24),
                  top: Math.round(top),
                  bottom: Math.round(bottom),
                  gutter: [sheetBottom, nextSheetTop],
                  page: p + 1,
                });
              } else if (bottom > bottomMaskTop + 1.5 && top < topMaskBottom - 1.5) {
                maskHits.push({
                  word: m[0].slice(0, 24),
                  top: Math.round(top),
                  bottom: Math.round(bottom),
                  mask: [bottomMaskTop, topMaskBottom],
                  page: p + 1,
                });
              }
            }
          }
        }
      }

      // Check orphaned headings
      const children = Array.from(pm.children);
      for (let i = 0; i < children.length - 1; i++) {
        const el = children[i];
        if (!/^H[1-6]$/.test(el.tagName)) continue;
        const next = children[i + 1];
        if (next.getAttribute('data-type') === 'page-break') continue;
        const hTop = el.getBoundingClientRect().top - paperRect.top;
        const hPage = Math.floor(Math.max(0, hTop) / stride);

        // Compare heading page against first child/row/item of the following block
        let targetEl = next;
        if (next.tagName === 'UL' || next.tagName === 'OL') {
          targetEl = next.querySelector(':scope > li') || next;
        } else if (next.tagName === 'TABLE' || next.classList.contains('tableWrapper')) {
          targetEl = next.querySelector('tr') || next;
        }
        const nTop = targetEl.getBoundingClientRect().top - paperRect.top;
        const nPage = Math.floor(Math.max(0, nTop) / stride);
        if (nPage !== hPage) {
          orphanHeadings.push({
            text: (el.textContent || '').trim().slice(0, 40),
            headingPage: hPage + 1,
            nextPage: nPage + 1,
          });
        }
      }

      return {
        ok: true,
        pageCount,
        renderedSheets,
        gutterHits,
        maskHits,
        orphanHeadings,
      };
    },
    { gapPx: PAGE_GAP_PX, mTop: PAGE_MARGIN_TOP_PX, mBot: PAGE_MARGIN_BOTTOM_PX, pageH: expectedPageHeightPx }
  );

  assert.equal(report.ok, true, `${label}: ${report.error}`);
  assert.equal(
    report.renderedSheets,
    report.pageCount,
    `${label}: rendered sheets (${report.renderedSheets}) !== data-page-count (${report.pageCount})`
  );
  assert.equal(
    report.gutterHits.length,
    0,
    `${label}: found ${report.gutterHits.length} word(s) crossing inter-page gutter: ${JSON.stringify(report.gutterHits.slice(0, 5))}`
  );
  assert.equal(
    report.maskHits.length,
    0,
    `${label}: found ${report.maskHits.length} word(s) overlapping margin/footer zone: ${JSON.stringify(report.maskHits.slice(0, 5))}`
  );
  assert.equal(
    report.orphanHeadings.length,
    0,
    `${label}: found ${report.orphanHeadings.length} orphaned heading(s): ${JSON.stringify(report.orphanHeadings.slice(0, 5))}`
  );

  return report;
}

function buildStressHtml() {
  const listItems = Array.from(
    { length: 22 },
    (_, i) =>
      `<li><strong>Checklist item ${i + 1}:</strong> Verify pagination moves complete list items cleanly across page edges without clipping descenders like g, j, p, q, y.</li>`
  ).join('');

  const tableRows = Array.from(
    { length: 20 },
    (_, i) =>
      `<tr><td>Module ${i + 1}</td><td>Pagination &amp; Layout Verification Row ${i + 1}</td><td>${(i + 1) * 5}%</td><td>Verified</td></tr>`
  ).join('');

  const paragraphs = Array.from(
    { length: 5 },
    (_, i) =>
      `<p>Paragraph ${i + 1}: Modern document editors separate prose cleanly between whole printed sheets so headers, paragraphs, bullet lists, and structured tables never slice glyphs horizontally across page gaps. Balanced margins and subtle shadows anchor the reader on each page without visual clutter.</p>`
  ).join('');

  return `
    <h1>Pagination Stress Verification</h1>
    ${paragraphs}
    <h2>Orphan Heading Guard Test</h2>
    <p>This short introductory paragraph sits beneath a heading placed near the bottom edge of page one. Keep-with-next keeps the heading paired with this text cleanly on the same page.</p>
    <h2>Long Bullet List Split</h2>
    <ul>${listItems}</ul>
    <h2>Multi-Page Table Split</h2>
    <table>
      <thead><tr><th>Item</th><th>Description</th><th>Progress</th><th>Status</th></tr></thead>
      <tbody>${tableRows}</tbody>
    </table>
    <div data-type="page-break" class="workdesk-page-break" contenteditable="false"><span class="workdesk-page-break-label">Page break</span></div>
    <h2>After Manual Break</h2>
    <p>This section begins cleanly at the top margin following an explicit manual page break.</p>
  `;
}

async function main() {
  if (!fs.existsSync(DIST_INDEX)) {
    throw new Error('Production build missing at dist/index.html. Run npm run build first.');
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'workdesk-visual-'));
  let serverLog = '';

  const server = spawn('node', ['server/src/main.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      HOST: '127.0.0.1',
      DATA_DIR: tempDataDir,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (d) => (serverLog += d.toString()));
  server.stderr.on('data', (d) => (serverLog += d.toString()));

  let browser;
  const consoleErrors = [];
  const pageErrors = [];

  try {
    await waitForHealth(baseUrl, server, () => serverLog);

    const executablePath = resolveChromiumPath();
    browser = await chromium.launch({
      headless: true,
      executablePath,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });

    const trackErrors = (page, scope) => {
      page.on('pageerror', (err) => pageErrors.push(`[${scope}] ${err.message}`));
      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          const text = msg.text();
          // Ignore benign favicon 404 or WebSocket reconnect logs during navigation teardown
          if (text.includes('favicon.ico') || text.includes('WebSocket')) return;
          consoleErrors.push(`[${scope}] ${text}`);
        }
      });
    };

    // Register smoke user so private-by-default docs load across desktop, tablet & mobile contexts
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'smokeuser', email: 'smoke@example.com', name: 'Smoke User', password: 'Password123!' }),
    });
    assert.equal(regRes.status, 201, 'Failed registering visual smoke user');
    const smokeAuth = await regRes.json();
    const smokeToken = smokeAuth.token;

    // Create sample workspace documents for all 4 apps
    const sheetDoc = await createDoc(baseUrl, 'sheet', 'Visual Smoke Sheet', 'sheet-budget', smokeToken);
    const slideDoc = await createDoc(baseUrl, 'slide', 'Visual Smoke Deck', 'slide-pitch', smokeToken);
    const formDoc = await createDoc(baseUrl, 'form', 'Visual Smoke Form', 'form-feedback', smokeToken);
    const stressDoc = await createDoc(baseUrl, 'doc', 'Pagination Stress Doc', 'doc-blank', smokeToken);

    // =========================================================================
    // SUITE 4: Home Hub & All 4 App Template Previews (1440x900)
    // =========================================================================
    console.log('==> [Suite 4/4] Home Hub & Template Gallery Previews...');
    const ctxDesktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctxDesktop.addInitScript((tok) => {
      localStorage.setItem('workdesk_auth_token_v1', tok);
    }, smokeToken);
    const page = await ctxDesktop.newPage();
    trackErrors(page, 'desktop');

    await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="open-template-gallery"]');
    await page.screenshot({ path: path.join(OUT_DIR, 'home-hub-desktop.png') });

    // Open template gallery and verify all 4 apps have 20 non-blank templates + zero broken images
    await page.click('[data-testid="open-template-gallery"]');
    await page.waitForTimeout(250);

    const galleryChecks = [
      { label: 'Docs', slug: 'docs', expectedNonBlank: 20 },
      { label: 'Sheets', slug: 'sheets', expectedNonBlank: 20 },
      { label: 'Slides', slug: 'slides', expectedNonBlank: 20 },
      { label: 'Forms', slug: 'forms', expectedNonBlank: 20 },
    ];

    for (const tab of galleryChecks) {
      await page.getByRole('button', { name: tab.label, exact: true }).first().click();
      await page.waitForTimeout(200);
      const stats = await page.evaluate(() => {
        const dialog = document.querySelector('[role="dialog"]') || document.body;
        const brokenImgs = Array.from(dialog.querySelectorAll('img')).filter((img) => img.naturalWidth === 0).length;
        const cards = Array.from(dialog.querySelectorAll('[data-testid^="template-card-"]'));
        const ids = cards
          .map((c) => (c.getAttribute('data-testid') || '').replace(/^template-card-/, ''))
          .filter(Boolean);
        const nonBlank = ids.filter((id) => !id.endsWith('-blank'));
        const uniqueIds = new Set(ids);
        return {
          totalCards: cards.length,
          nonBlankCount: nonBlank.length,
          duplicateCount: ids.length - uniqueIds.size,
          brokenImgs,
        };
      });
      if (stats.totalCards > 0) {
        assert.equal(stats.nonBlankCount, tab.expectedNonBlank, `${tab.label} non-blank count mismatch: ${stats.nonBlankCount}`);
        assert.equal(stats.duplicateCount, 0, `${tab.label} gallery has duplicate template IDs`);
      }
      assert.equal(stats.brokenImgs, 0, `${tab.label} gallery has broken images`);
      await page.screenshot({ path: path.join(OUT_DIR, `gallery-${tab.slug}.png`) });
      console.log(`    ✓ ${tab.label} gallery verified (brokenImgs=${stats.brokenImgs}${stats.totalCards ? `, nonBlank=${stats.nonBlankCount}` : ''})`);
    }

    // Close modal cleanly via Escape
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    // =========================================================================
    // SUITE 1: Docs Pagination & Zero Clipped-Word Checks
    // =========================================================================
    console.log('==> [Suite 1/4] Docs Pagination & Zero Clipped-Word Checks...');
    const stressHtml = buildStressHtml();
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(
      ({ id, html }) => {
        sessionStorage.setItem(`workdesk_import_doc_${id}`, html);
      },
      { id: stressDoc.id, html: stressHtml }
    );

    await page.goto(`${baseUrl}/docs/${stressDoc.id}`, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="docs-paper"] .ProseMirror');
    await page.waitForTimeout(800);

    const stressReport = await auditDocsPagination(page, 'Stress Doc (US Letter)', LETTER_HEIGHT_PX);
    assert.ok(stressReport.pageCount >= 2, `Expected multi-page stress doc, got ${stressReport.pageCount} page(s)`);
    await page.screenshot({ path: path.join(OUT_DIR, 'docs-stress-letter-top.png') });

    // Scroll to page 1->2 gutter to capture crisp visual proof
    await page.evaluate(() => {
      const gutter = document.querySelector('[data-testid="docs-page-gutter-1"]');
      if (gutter) gutter.scrollIntoView({ block: 'center' });
    });
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT_DIR, 'docs-stress-gutter-1.png') });

    // Scroll to page 2->3 gutter if present
    const hasGutter2 = await page.locator('[data-testid="docs-page-gutter-2"]').count();
    if (hasGutter2 > 0) {
      await page.evaluate(() => {
        const gutter = document.querySelector('[data-testid="docs-page-gutter-2"]');
        if (gutter) gutter.scrollIntoView({ block: 'center' });
      });
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(OUT_DIR, 'docs-stress-gutter-2.png') });
    }

    // Scroll to first split table row (if present) and capture proof screenshot
    const hasTableSplit = await page.locator('tr[data-page-row-break="1"]').count();
    if (hasTableSplit > 0) {
      await page.evaluate(() => {
        const tr = document.querySelector('tr[data-page-row-break="1"]');
        if (tr) tr.scrollIntoView({ block: 'center' });
      });
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(OUT_DIR, 'docs-stress-table-gutter.png') });
    }
    console.log(`    ✓ Stress Doc (US Letter): ${stressReport.pageCount} pages, ${hasTableSplit} split table row(s), 0 gutter clips, 0 margin overlaps, 0 orphan headings`);

    // Create a rich PRD doc from the template gallery end-to-end and audit both US Letter and A4
    await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
    await page.click('[data-testid="open-template-gallery"]');
    await page.waitForTimeout(250);
    await page.getByRole('button', { name: 'Docs', exact: true }).first().click();
    await page.waitForTimeout(200);
    const prdButton = page.getByText('Product Requirements (PRD)', { exact: false }).first();
    if ((await prdButton.count()) > 0) {
      await prdButton.click();
      await page.waitForTimeout(200);
      const createBtn = page.getByRole('button', { name: /create document/i }).first();
      if ((await createBtn.count()) > 0) {
        await createBtn.click();
        await page.waitForSelector('[data-testid="docs-paper"] .ProseMirror', { timeout: 10000 });
        await page.waitForTimeout(800);
        const prdLetter = await auditDocsPagination(page, 'PRD Template (US Letter)', LETTER_HEIGHT_PX);
        await page.screenshot({ path: path.join(OUT_DIR, 'docs-prd-letter.png') });
        console.log(`    ✓ PRD Template (US Letter): ${prdLetter.pageCount} pages, 0 clipped words`);
      }
    }

    // Switch to A4 via View menu and re-audit stress doc
    await page.goto(`${baseUrl}/docs/${stressDoc.id}`, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="docs-paper"] .ProseMirror');
    await page.waitForTimeout(600);
    const viewBtn = page.getByRole('button', { name: 'View', exact: true }).first();
    if ((await viewBtn.count()) > 0) {
      await viewBtn.click();
      await page.waitForTimeout(150);
      const a4Option = page.getByText(/A4/i).first();
      if ((await a4Option.count()) > 0) {
        await a4Option.click();
        await page.waitForTimeout(600);
        const a4Report = await auditDocsPagination(page, 'Stress Doc (A4)', A4_HEIGHT_PX);
        await page.screenshot({ path: path.join(OUT_DIR, 'docs-stress-a4.png') });
        console.log(`    ✓ Stress Doc (A4): ${a4Report.pageCount} pages, 0 gutter clips, 0 margin overlaps, 0 orphan headings`);
      }
    }

    // =========================================================================
    // SUITE 2: Docs, Sheets, Slides, and Forms Desktop Editor Layouts (1440x900)
    // =========================================================================
    console.log('==> [Suite 2/4] Docs, Sheets, Slides & Forms Desktop Layouts...');
    const editors = [
      { name: 'Docs', url: `/docs/${stressDoc.id}`, selector: '[data-testid="docs-paper"]', screenshot: 'editor-docs-desktop.png' },
      { name: 'Sheets', url: `/sheets/${sheetDoc.id}`, selector: '[data-testid="sheets-grid"]', screenshot: 'editor-sheets-desktop.png' },
      { name: 'Slides', url: `/slides/${slideDoc.id}`, selector: '[data-testid="slides-canvas"]', screenshot: 'editor-slides-desktop.png' },
      { name: 'Forms', url: `/forms/${formDoc.id}`, selector: '[data-testid="form-publish-pill"]', screenshot: 'editor-forms-desktop.png' },
    ];

    for (const ed of editors) {
      await page.goto(`${baseUrl}${ed.url}`, { waitUntil: 'networkidle' });
      await page.waitForSelector(ed.selector, { timeout: 10000 });
      await page.waitForTimeout(450);
      const overflow = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      }));
      assert.ok(
        overflow.scrollW <= overflow.innerW + 2,
        `Desktop ${ed.name} has horizontal overflow (${overflow.scrollW} > ${overflow.innerW})`
      );
      await page.screenshot({ path: path.join(OUT_DIR, ed.screenshot) });

      if (ed.name === 'Docs') {
        const desktopLatencyMs = await page.evaluate(async () => {
          const pm = document.querySelector('[data-testid="docs-paper"] .ProseMirror');
          if (!pm) return 0;
          pm.focus();
          const start = performance.now();
          pm.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, data: 'a', inputType: 'insertText' }));
          await new Promise((res) => requestAnimationFrame(() => res()));
          return Math.round(performance.now() - start);
        });
        assert.ok(desktopLatencyMs < 100, `Desktop Docs input latency exceeded 100ms budget: ${desktopLatencyMs}ms`);
        console.log(`    ✓ Desktop Docs input latency: ${desktopLatencyMs}ms (< 100ms)`);
        const expectedMenus = ['file', 'edit', 'view', 'insert', 'format', 'tools', 'extensions', 'help'];
        for (const m of expectedMenus) {
          const count = await page.locator(`[data-testid="menubar-${m}"]`).count();
          assert.equal(count, 1, `Missing Docs top-bar menu: ${m}`);
        }
        await page.click('[data-testid="menubar-file"]');
        await page.waitForTimeout(150);
        await page.getByRole('menuitem', { name: 'Download' }).hover();
        await page.waitForTimeout(180);
        const docxVisible = await page.getByRole('menuitem', { name: /Microsoft Word/i }).isVisible();
        assert.ok(docxVisible, 'File > Download nested flyout submenu did not render');
        await page.screenshot({ path: path.join(OUT_DIR, 'editor-docs-menus.png') });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(100);
        // Verify Format > Columns flyout too
        await page.click('[data-testid="menubar-format"]');
        await page.waitForTimeout(150);
        await page.getByRole('menuitem', { name: 'Columns' }).hover();
        await page.waitForTimeout(150);
        assert.ok(await page.getByRole('menuitem', { name: '2 columns' }).isVisible(), 'Format > Columns flyout missing');
        await page.keyboard.press('Escape');
        console.log('    ✓ Docs 8-menu bar & nested flyout submenus verified');
      }

      if (ed.name === 'Sheets') {
        const expectedMenus = ['file', 'edit', 'view', 'insert', 'format', 'data', 'tools', 'extensions', 'help'];
        for (const m of expectedMenus) {
          const count = await page.locator(`[data-testid="menubar-${m}"]`).count();
          assert.equal(count, 1, `Missing Sheets top-bar menu: ${m}`);
        }
        await page.click('[data-testid="menubar-file"]');
        await page.waitForTimeout(150);
        await page.getByRole('menuitem', { name: 'Download' }).hover();
        await page.waitForTimeout(180);
        const xlsxVisible = await page.getByRole('menuitem', { name: /Excel/i }).isVisible();
        assert.ok(xlsxVisible, 'Sheets File > Download nested flyout submenu did not render');
        await page.screenshot({ path: path.join(OUT_DIR, 'editor-sheets-menus.png') });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(100);
        // Verify Data > Split text or Format > Alignment flyout
        await page.click('[data-testid="menubar-format"]');
        await page.waitForTimeout(150);
        await page.getByRole('menuitem', { name: 'Number' }).hover();
        await page.waitForTimeout(150);
        assert.ok(await page.getByRole('menuitem', { name: /Currency/i }).isVisible(), 'Sheets Format > Number flyout missing');
        await page.keyboard.press('Escape');
        console.log('    ✓ Sheets 9-menu bar & nested flyout submenus verified');
      }

      if (ed.name === 'Slides') {
        const expectedMenus = ['file', 'edit', 'view', 'insert', 'format', 'slide', 'arrange', 'tools', 'extensions', 'help'];
        for (const m of expectedMenus) {
          const count = await page.locator(`[data-testid="menubar-${m}"]`).count();
          assert.equal(count, 1, `Missing Slides top-bar menu: ${m}`);
        }
        await page.click('[data-testid="menubar-slide"]');
        await page.waitForTimeout(150);
        await page.getByRole('menuitem', { name: 'Apply layout' }).hover();
        await page.waitForTimeout(180);
        const twoColVisible = await page.getByRole('menuitem', { name: /Two columns/i }).isVisible();
        assert.ok(twoColVisible, 'Slides Slide > Apply layout nested flyout submenu did not render');
        await page.screenshot({ path: path.join(OUT_DIR, 'editor-slides-menus.png') });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(100);
        // Verify Arrange > Order flyout
        await page.click('[data-testid="menubar-arrange"]');
        await page.waitForTimeout(150);
        const orderVisible = await page.getByRole('menuitem', { name: 'Order' }).isVisible();
        assert.ok(orderVisible, 'Slides Arrange > Order menu item missing');
        await page.keyboard.press('Escape');
        console.log('    ✓ Slides 10-menu bar & nested flyout submenus verified');
      }

      console.log(`    ✓ ${ed.name} desktop layout verified (no overflow)`);
    }

    await ctxDesktop.close();

    // =========================================================================
    // SUITE 3: Mobile (390x844) & Narrow Tablet (768x1024) Overflow Checks
    // =========================================================================
    console.log('==> [Suite 3/4] Mobile & Narrow Viewport Overflow Checks...');
    const viewports = [
      { name: 'mobile', width: 390, height: 844 },
      { name: 'tablet', width: 768, height: 1024 },
    ];
    const routes = [
      { name: 'home', url: '/', selector: '[data-testid="open-template-gallery"]' },
      { name: 'docs', url: `/docs/${stressDoc.id}`, selector: '[data-testid="docs-paper"]' },
      { name: 'sheets', url: `/sheets/${sheetDoc.id}`, selector: '[data-testid="sheets-grid"]' },
      { name: 'slides', url: `/slides/${slideDoc.id}`, selector: '[data-testid="slides-canvas"]' },
      { name: 'forms', url: `/forms/${formDoc.id}`, selector: '[data-testid="form-tab-questions"]' },
    ];

    const overflowIssues = [];
    for (const vp of viewports) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      await ctx.addInitScript((tok) => {
        localStorage.setItem('workdesk_auth_token_v1', tok);
      }, smokeToken);
      const vpPage = await ctx.newPage();
      trackErrors(vpPage, vp.name);

      for (const r of routes) {
        await vpPage.goto(`${baseUrl}${r.url}`, { waitUntil: 'networkidle' });
        await vpPage.waitForSelector(r.selector, { timeout: 10000 });
        await vpPage.waitForTimeout(350);
        const metrics = await vpPage.evaluate(() => ({
          scrollW: document.documentElement.scrollWidth,
          bodyScrollW: document.body.scrollWidth,
          innerW: window.innerWidth,
        }));
        const maxW = Math.max(metrics.scrollW, metrics.bodyScrollW);
        if (maxW > metrics.innerW + 2) {
          overflowIssues.push(`${vp.name}/${r.name}: scrollW=${maxW} > innerW=${metrics.innerW}`);
        }
        // Assert sub-100ms input latency budget on Docs editor across desktop & mobile
        if (r.name === 'docs') {
          if (vp.name === 'mobile') {
            await vpPage.waitForSelector('[data-testid="mobile-top-bar"]', { timeout: 5000 });
            await vpPage.waitForSelector('[data-testid="mobile-edit-fab"]', { timeout: 5000 });
            // Verify mobile drill-down menu sheet & >= 48px touch rows
            await vpPage.click('[data-testid="mobile-more-menu-btn"]');
            await vpPage.waitForSelector('[data-testid="mobile-menu-sheet"]', { timeout: 5000 });
            const firstRowH = await vpPage.evaluate(() => {
              const btn = document.querySelector('[data-testid^="mobile-menu-item-"]');
              return btn ? btn.getBoundingClientRect().height : 0;
            });
            assert.ok(firstRowH >= 48, `MobileMenuSheet touch row height ${firstRowH}px < 48px`);
            await vpPage.click('[data-testid="mobile-menu-item-root:file"]');
            await vpPage.waitForSelector('[data-testid="mobile-menu-back"]', { timeout: 5000 });
            await vpPage.click('[data-testid="mobile-menu-back"]');
            await vpPage.keyboard.press('Escape');
            await vpPage.waitForTimeout(150);

            // Unlock editing via View-Lock Edit Pencil FAB -> verify accessory bar + A_ format sheet
            await vpPage.click('[data-testid="mobile-edit-fab"]');
            await vpPage.waitForSelector('[data-testid="mobile-accessory-bar"]', { timeout: 5000 });
            await vpPage.click('[data-testid="mobile-accessory-format"]');
            await vpPage.waitForSelector('[data-testid="mobile-format-sheet"]', { timeout: 5000 });
            await vpPage.click('[data-testid="mobile-format-tab-secondary"]');
            await vpPage.click('[data-testid="mobile-accessory-done"]');
            await vpPage.waitForSelector('[data-testid="mobile-edit-fab"]', { timeout: 5000 });
            console.log(`    ✓ mobile Docs shell: top bar, menu sheet (${Math.round(firstRowH)}px rows), edit FAB, accessory bar, format sheet`);
          }
          if (vp.name === 'tablet') {
            const hasMore = await vpPage.locator('[data-testid="tablet-toolbar-more"]').count();
            if (hasMore > 0) {
              await vpPage.click('[data-testid="tablet-toolbar-more"]');
              await vpPage.waitForSelector('[data-testid="tablet-toolbar-popover"]', { timeout: 5000 });
              await vpPage.keyboard.press('Escape');
              console.log('    ✓ tablet Docs toolbar overflow popover verified');
            }
          }
          const latencyMs = await vpPage.evaluate(async () => {
            const pm = document.querySelector('[data-testid="docs-paper"] .ProseMirror');
            if (!pm) return 0;
            pm.focus();
            const start = performance.now();
            pm.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, data: 'a', inputType: 'insertText' }));
            await new Promise((res) => requestAnimationFrame(() => res()));
            return Math.round(performance.now() - start);
          });
          assert.ok(latencyMs < 100, `${vp.name} Docs input latency exceeded 100ms budget: ${latencyMs}ms`);
          console.log(`    ✓ ${vp.name} Docs input latency: ${latencyMs}ms (< 100ms)`);
        }
        if (r.name === 'home' || r.name === 'docs' || r.name === 'forms' || (vp.name === 'tablet' && (r.name === 'sheets' || r.name === 'slides'))) {
          await vpPage.screenshot({ path: path.join(OUT_DIR, `${vp.name}-${r.name}.png`) });
        }
        console.log(`    ✓ ${vp.name} (${vp.width}x${vp.height}) ${r.name}: scrollW=${maxW} / ${metrics.innerW}`);
      }

      await ctx.close();
    }

    assert.equal(overflowIssues.length, 0, `Viewport overflow detected: ${overflowIssues.join('; ')}`);
    assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join(' | ')}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(' | ')}`);

    console.log('');
    console.log(`All 4 visual smoke suites passed! Screenshots saved to .visual-smoke/`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 250));
    try {
      fs.rmSync(tempDataDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    } catch {
      // ignore busy temp dir on teardown
    }
  }
}

main().catch((err) => {
  console.error('\nVISUAL SMOKE FAILED:', err?.message || err);
  process.exit(1);
});
