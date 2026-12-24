import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, CommentRangeStart, CommentRangeEnd, CommentReference } from 'docx';
import ExcelJS from 'exceljs';
import { serializeCsv } from '../../../src/lib/sheets/csv.ts';
import { exportDeckToPptxBuffer } from '../../../src/lib/export/pptxRoundTrip.ts';
import { extractPrintData, type ExtractedDocComment, type ExtractedSheetTab } from './docContentExtractor.ts';
import type { WorkspaceStore } from '../store.ts';
import type { DocKind } from '../../../src/lib/types.ts';

const execFileAsync = promisify(execFile);

export const EXPORT_FORMATS = ['pdf', 'docx', 'xlsx', 'pptx', 'csv', 'rtf', 'odt', 'ods', 'odp', 'epub'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];
export type ExportJobStatus = 'queued' | 'processing' | 'completed' | 'failed';

export interface ExportCapabilities {
  chromiumAvailable: boolean;
  chromiumPath: string | null;
  libreOfficeAvailable: boolean;
  libreOfficePath: string | null;
  bundledFontsCount: number;
  fontconfigInstalled: boolean;
  supportedFormats: ExportFormat[];
}

export interface ExportJob {
  id: string;
  docId: string;
  docKind: DocKind;
  title: string;
  format: ExportFormat;
  ownerKey: string;
  status: ExportJobStatus;
  progress: number;
  message: string;
  filename: string;
  mimeType: string;
  sizeBytes?: number;
  error?: string;
  createdAt: number;
  updatedAt: number;
  artifactPath?: string;
}

export type ExportJobPublic = Omit<ExportJob, 'ownerKey' | 'artifactPath'> & {
  pollUrl: string;
  streamUrl: string;
  downloadUrl: string;
};

const EXPORT_ROOT = path.resolve(os.tmpdir(), 'workdesk-exports');
const JOB_TTL_MS = 30 * 60 * 1000;
const MAX_JOBS = 100;

const MIME_MAP: Record<ExportFormat, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv; charset=utf-8',
  rtf: 'application/rtf',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
  epub: 'application/epub+zip',
};

function sanitizeBaseFilename(title: string): string {
  return title.trim().replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'document';
}

function ensureExportRoot(): void {
  if (!fs.existsSync(EXPORT_ROOT)) {
    fs.mkdirSync(EXPORT_ROOT, { recursive: true, mode: 0o700 });
  }
}

export function isPathConfinedToExportRoot(targetPath: string): boolean {
  const resolved = path.resolve(targetPath);
  return resolved.startsWith(EXPORT_ROOT + path.sep);
}

function findBinaryOnPath(candidates: string[]): string | null {
  const envPath = process.env.PATH ?? '';
  const dirs = envPath.split(path.delimiter).filter(Boolean);
  for (const name of candidates) {
    for (const dir of dirs) {
      const full = path.join(dir, name);
      try {
        fs.accessSync(full, fs.constants.X_OK);
        return full;
      } catch {
        // continue
      }
    }
  }
  return null;
}

async function detectPlaywrightChromiumPath(): Promise<string | null> {
  if (process.env.CHROMIUM_PATH && fs.existsSync(process.env.CHROMIUM_PATH)) {
    return process.env.CHROMIUM_PATH;
  }
  const systemCandidates = ['/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell'];
  if (fs.existsSync('/ms-playwright')) {
    try {
      for (const entry of fs.readdirSync('/ms-playwright')) {
        if (entry.startsWith('chromium_headless_shell-')) {
          systemCandidates.push(path.join('/ms-playwright', entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell'));
        }
        if (entry.startsWith('chromium-')) {
          systemCandidates.push(path.join('/ms-playwright', entry, 'chrome-linux64', 'chrome'));
        }
      }
    } catch {
      // ignore directory read errors
    }
  }
  const foundSystem = systemCandidates.find((p) => fs.existsSync(p));
  if (foundSystem) return foundSystem;

  try {
    const pw = await import('playwright');
    const exe = pw.chromium.executablePath();
    if (exe && fs.existsSync(exe)) return exe;
  } catch {
    // Playwright or browser binary unavailable
  }
  return null;
}

export async function detectExportCapabilities(): Promise<ExportCapabilities> {
  const systemChromium = findBinaryOnPath(['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']);
  const pwChromium = systemChromium ? null : await detectPlaywrightChromiumPath();
  const chromiumPath = systemChromium ?? pwChromium;
  const libreOfficePath = findBinaryOnPath(['soffice', 'libreoffice']);

  const fontsDir = path.resolve(process.cwd(), 'public', 'fonts');
  let bundledFontsCount = 0;
  try {
    bundledFontsCount = fs.readdirSync(fontsDir).filter((f) => f.endsWith('.ttf')).length;
  } catch {
    bundledFontsCount = 0;
  }

  const fontconfigPath = path.join(
    process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'),
    'fontconfig',
    'conf.d',
    '60-workdesk-fonts.conf',
  );
  const fontconfigInstalled = fs.existsSync(fontconfigPath);

  return {
    chromiumAvailable: Boolean(chromiumPath),
    chromiumPath,
    libreOfficeAvailable: Boolean(libreOfficePath),
    libreOfficePath,
    bundledFontsCount,
    fontconfigInstalled,
    supportedFormats: [...EXPORT_FORMATS],
  };
}

function stripTags(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, '');
}

function parseDocBlocks(html: string): Array<{ type: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'table'; text?: string; rows?: string[][] }> {
  const blocks: Array<{ type: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'table'; text?: string; rows?: string[][] }> = [];
  const blockRe = /<(h1|h2|h3|p|li|table)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = blockRe.exec(html)) !== null) {
    const tag = match[1].toLowerCase();
    const inner = match[2];
    if (tag === 'table') {
      const rows: string[][] = [];
      const trRe = /<tr(?:\s[^>]*)?>([\s\S]*?)<\/tr>/gi;
      let trMatch: RegExpExecArray | null;
      while ((trMatch = trRe.exec(inner)) !== null) {
        const cells: string[] = [];
        const cellRe = /<(th|td)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
        let cellMatch: RegExpExecArray | null;
        while ((cellMatch = cellRe.exec(trMatch[1])) !== null) {
          cells.push(stripTags(cellMatch[2]).trim());
        }
        if (cells.length > 0) rows.push(cells);
      }
      if (rows.length > 0) blocks.push({ type: 'table', rows });
    } else {
      const text = stripTags(inner).trim();
      if (text) {
        blocks.push({ type: tag as 'h1' | 'h2' | 'h3' | 'p' | 'li', text });
      }
    }
  }
  if (blocks.length === 0) {
    const plain = stripTags(html).trim();
    if (plain) blocks.push({ type: 'p', text: plain });
  }
  return blocks;
}

async function generateDocxBytes(html: string, comments: ExtractedDocComment[]): Promise<Uint8Array> {
  const blocks = parseDocBlocks(html);
  const children: Array<Paragraph | Table> = [];
  const docxComments = comments.map((c) => ({
    id: c.id,
    author: c.author,
    date: new Date(c.date),
    children: [new Paragraph({ children: [new TextRun(c.text)] })],
  }));

  let attachedComments = false;
  for (const b of blocks) {
    if (b.type === 'table' && b.rows && b.rows.length > 0) {
      const tableRows = b.rows.map((row, rIdx) =>
        new TableRow({
          children: row.map((cell) =>
            new TableCell({
              children: [new Paragraph({ children: [new TextRun({ text: cell, bold: rIdx === 0 })] })],
            }),
          ),
        }),
      );
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: tableRows,
        }),
      );
      continue;
    }

    const heading =
      b.type === 'h1'
        ? HeadingLevel.HEADING_1
        : b.type === 'h2'
          ? HeadingLevel.HEADING_2
          : b.type === 'h3'
            ? HeadingLevel.HEADING_3
            : undefined;
    const text = b.text ?? '';
    const runs: Array<TextRun | CommentRangeStart | CommentRangeEnd | CommentReference> = [];
    if (!attachedComments && docxComments.length > 0) {
      for (const c of comments) runs.push(new CommentRangeStart(c.id));
      runs.push(new TextRun({ text, font: 'Carlito' }));
      for (const c of comments) {
        runs.push(new CommentRangeEnd(c.id));
        runs.push(new CommentReference(c.id));
      }
      attachedComments = true;
    } else {
      runs.push(new TextRun({ text, font: 'Carlito' }));
    }

    children.push(
      new Paragraph({
        heading,
        bullet: b.type === 'li' ? { level: 0 } : undefined,
        children: runs,
      }),
    );
  }

  const doc = new Document({
    comments: docxComments.length > 0 ? { children: docxComments } : undefined,
    sections: [{ children: children.length > 0 ? children : [new Paragraph('')] }],
  });
  return new Uint8Array(await Packer.toBuffer(doc));
}

function generateRtfBytes(html: string): Uint8Array {
  const escapeRtf = (str: string) =>
    str
      .replace(/\\/g, '\\\\')
      .replace(/\{/g, '\\{')
      .replace(/\}/g, '\\}')
      .replace(/[^\x20-\x7E]/g, (ch) => `\\u${ch.charCodeAt(0)}?`);
  const blocks = parseDocBlocks(html);
  const parts: string[] = ['{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0\\fswiss Liberation Sans;}}\\f0\\fs22'];
  for (const b of blocks) {
    if (b.type === 'table' && b.rows) {
      for (const row of b.rows) {
        parts.push(`\\pard ${escapeRtf(row.join(' | '))}\\par`);
      }
    } else if (b.type === 'h1') {
      parts.push(`\\par\\pard\\b\\fs36 ${escapeRtf(b.text ?? '')}\\b0\\fs22\\par`);
    } else if (b.type === 'h2') {
      parts.push(`\\par\\pard\\b\\fs28 ${escapeRtf(b.text ?? '')}\\b0\\fs22\\par`);
    } else if (b.type === 'li') {
      parts.push(`\\pard\\li360 \\bullet  ${escapeRtf(b.text ?? '')}\\par`);
    } else {
      parts.push(`\\pard ${escapeRtf(b.text ?? '')}\\par\\par`);
    }
  }
  parts.push('}');
  return new Uint8Array(Buffer.from(parts.join('\n'), 'utf8'));
}

async function generateXlsxBytes(sheets: ExtractedSheetTab[]): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  for (const tab of sheets) {
    const ws = workbook.addWorksheet(tab.meta.name.slice(0, 31) || 'Sheet1');
    for (const [key, cell] of Object.entries(tab.cells)) {
      const [rs, cs] = key.split(':');
      const r = Number(rs);
      const c = Number(cs);
      if (!Number.isFinite(r) || !Number.isFinite(c)) continue;
      const target = ws.getCell(r + 1, c + 1);
      const raw = cell.value ?? '';
      if (raw.startsWith('=')) {
        target.value = { formula: raw.slice(1) };
      } else if (raw !== '' && !Number.isNaN(Number(raw)) && /^-?\d+(\.\d+)?$/.test(raw.trim())) {
        target.value = Number(raw);
      } else {
        target.value = raw;
      }
      if (cell.style?.bold || cell.style?.italic || cell.style?.fontSize) {
        target.font = {
          bold: cell.style?.bold,
          italic: cell.style?.italic,
          name: 'Liberation Sans',
          size: cell.style?.fontSize || 11,
        };
      }
    }
  }
  const buf = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buf);
}

function generateCsvBytes(sheets: ExtractedSheetTab[]): Uint8Array {
  const first = sheets[0];
  if (!first) return new Uint8Array(Buffer.from('', 'utf8'));
  let maxRow = 0;
  let maxCol = 0;
  for (const [key, cell] of Object.entries(first.cells)) {
    if (!cell.value) continue;
    const [rs, cs] = key.split(':');
    const r = Number(rs);
    const c = Number(cs);
    if (Number.isFinite(r) && Number.isFinite(c)) {
      maxRow = Math.max(maxRow, r);
      maxCol = Math.max(maxCol, c);
    }
  }
  const grid: string[][] = [];
  for (let r = 0; r <= maxRow; r++) {
    const row: string[] = [];
    for (let c = 0; c <= maxCol; c++) {
      row.push(first.cells[`${r}:${c}`]?.value ?? '');
    }
    grid.push(row);
  }
  return new Uint8Array(Buffer.from(serializeCsv(grid), 'utf8'));
}

export class ExportJobQueue {
  private jobs = new Map<string, ExportJob>();
  private subscribers = new Map<string, Set<(job: ExportJobPublic) => void>>();
  private cleanupTimer: NodeJS.Timeout;

  constructor() {
    ensureExportRoot();
    this.cleanupTimer = setInterval(() => this.cleanupExpired(), 5 * 60 * 1000);
    this.cleanupTimer.unref();
  }

  toPublic(job: ExportJob): ExportJobPublic {
    const { ownerKey: _o, artifactPath: _a, ...rest } = job;
    return {
      ...rest,
      pollUrl: `/api/exports/${encodeURIComponent(job.id)}`,
      streamUrl: `/api/exports/${encodeURIComponent(job.id)}/stream`,
      downloadUrl: `/api/exports/${encodeURIComponent(job.id)}/download`,
    };
  }

  private emit(job: ExportJob): void {
    const pub = this.toPublic(job);
    const subs = this.subscribers.get(job.id);
    if (!subs) return;
    for (const fn of subs) {
      try {
        fn(pub);
      } catch {
        // Ignore broken SSE listeners
      }
    }
  }

  private updateJob(job: ExportJob, patch: Partial<ExportJob>): void {
    Object.assign(job, patch, { updatedAt: Date.now() });
    this.emit(job);
  }

  subscribe(jobId: string, fn: (job: ExportJobPublic) => void): () => void {
    let set = this.subscribers.get(jobId);
    if (!set) {
      set = new Set();
      this.subscribers.set(jobId, set);
    }
    set.add(fn);
    return () => {
      set?.delete(fn);
      if (set && set.size === 0) this.subscribers.delete(jobId);
    };
  }

  getJob(jobId: string): ExportJob | undefined {
    return this.jobs.get(jobId);
  }

  private cleanupExpired(): void {
    const now = Date.now();
    for (const [id, job] of this.jobs) {
      if (now - job.updatedAt > JOB_TTL_MS) {
        if (job.artifactPath && isPathConfinedToExportRoot(job.artifactPath)) {
          fs.rmSync(path.dirname(job.artifactPath), { recursive: true, force: true });
        }
        this.jobs.delete(id);
        this.subscribers.delete(id);
      }
    }
  }

  private enforceCap(): void {
    if (this.jobs.size < MAX_JOBS) return;
    const oldest = [...this.jobs.values()].sort((a, b) => a.createdAt - b.createdAt)[0];
    if (!oldest) return;
    if (oldest.artifactPath && isPathConfinedToExportRoot(oldest.artifactPath)) {
      fs.rmSync(path.dirname(oldest.artifactPath), { recursive: true, force: true });
    }
    this.jobs.delete(oldest.id);
    this.subscribers.delete(oldest.id);
  }

  enqueue(params: {
    store: WorkspaceStore;
    docId: string;
    format: ExportFormat;
    ownerKey: string;
    originUrl: string;
    authHeader?: string;
  }): ExportJob {
    const meta = params.store.getDocMeta(params.docId);
    if (!meta) throw new Error('Document not found');
    this.enforceCap();

    const id = crypto.randomBytes(12).toString('hex');
    const filename = `${sanitizeBaseFilename(meta.title)}.${params.format}`;
    const job: ExportJob = {
      id,
      docId: params.docId,
      docKind: meta.kind,
      title: meta.title,
      format: params.format,
      ownerKey: params.ownerKey,
      status: 'queued',
      progress: 5,
      message: 'Queued export job',
      filename,
      mimeType: MIME_MAP[params.format],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    this.jobs.set(id, job);

    setImmediate(() => {
      void this.runJob(job, params);
    });

    return job;
  }

  private async runJob(
    job: ExportJob,
    params: { store: WorkspaceStore; docId: string; format: ExportFormat; originUrl: string; authHeader?: string },
  ): Promise<void> {
    ensureExportRoot();
    const jobDir = path.join(EXPORT_ROOT, job.id);
    fs.mkdirSync(jobDir, { recursive: true, mode: 0o700 });
    const artifactPath = path.join(jobDir, job.filename);

    try {
      this.updateJob(job, { status: 'processing', progress: 20, message: 'Preparing document data' });
      const data = extractPrintData(params.store, params.docId);
      if (!data) {
        throw new Error('Document no longer exists.');
      }

      if (params.format === 'pdf') {
        const caps = await detectExportCapabilities();
        if (!caps.chromiumAvailable || !caps.chromiumPath) {
          throw new Error(
            'Server-side PDF rendering requires a Chromium/Chrome binary (or Playwright Chromium) on the worker host. Run "npx playwright install chromium" or install chromium, or use browser Print -> Save as PDF.',
          );
        }
        this.updateJob(job, { progress: 45, message: 'Rendering print layout with headless Chromium' });
        const { chromium } = await import('playwright');
        const browser = await chromium.launch({
          headless: true,
          executablePath: caps.chromiumPath,
          args: ['--no-sandbox', '--disable-setuid-sandbox', '--font-render-hinting=none'],
        });
        try {
          const context = await browser.newContext({
            extraHTTPHeaders: params.authHeader ? { Authorization: params.authHeader } : undefined,
          });
          const page = await context.newPage();
          const targetUrl = `${params.originUrl.replace(/\/+$/, '')}/print/${encodeURIComponent(params.docId)}`;
          await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 30_000 });
          await page.waitForFunction(() => (window as unknown as { __WORKDESK_PRINT_READY__?: boolean }).__WORKDESK_PRINT_READY__ === true, { timeout: 20_000 });
          await page.evaluate(async () => {
            if ('fonts' in document) await document.fonts.ready;
          });
          const pdfBuf = await page.pdf({
            printBackground: true,
            preferCSSPageSize: true,
          });
          fs.writeFileSync(artifactPath, pdfBuf);
          await context.close();
        } finally {
          await browser.close();
        }
      } else if (params.format === 'docx') {
        if (data.kind !== 'doc') throw new Error('DOCX export is only supported for Docs documents.');
        this.updateJob(job, { progress: 55, message: 'Generating DOCX package' });
        const bytes = await generateDocxBytes(data.html ?? '', data.comments ?? []);
        fs.writeFileSync(artifactPath, bytes);
      } else if (params.format === 'rtf') {
        if (data.kind !== 'doc') throw new Error('RTF export is only supported for Docs documents.');
        this.updateJob(job, { progress: 55, message: 'Generating RTF document' });
        const bytes = generateRtfBytes(data.html ?? '');
        fs.writeFileSync(artifactPath, bytes);
      } else if (params.format === 'xlsx') {
        if (data.kind !== 'sheet') throw new Error('XLSX export is only supported for Sheets spreadsheets.');
        this.updateJob(job, { progress: 55, message: 'Generating XLSX workbook' });
        const bytes = await generateXlsxBytes(data.sheets ?? []);
        fs.writeFileSync(artifactPath, bytes);
      } else if (params.format === 'csv') {
        if (data.kind !== 'sheet') throw new Error('CSV export is only supported for Sheets spreadsheets.');
        this.updateJob(job, { progress: 55, message: 'Generating CSV file' });
        const bytes = generateCsvBytes(data.sheets ?? []);
        fs.writeFileSync(artifactPath, bytes);
      } else if (params.format === 'pptx') {
        if (data.kind !== 'slide') throw new Error('PPTX export is only supported for Slides presentations.');
        this.updateJob(job, { progress: 55, message: 'Generating PPTX deck' });
        const bytes = await exportDeckToPptxBuffer(data.title, data.slides ?? [], data.themeBundle, data.themeId);
        fs.writeFileSync(artifactPath, bytes);
      } else {
        // odt / ods / odp / epub via LibreOffice headless adapter
        const caps = await detectExportCapabilities();
        if (!caps.libreOfficeAvailable || !caps.libreOfficePath) {
          throw new Error(
            `Format ".${params.format}" requires LibreOffice headless (soffice) on the worker host. Install libreoffice to enable ODF/EPUB conversion.`,
          );
        }
        const intermediateExt = params.format === 'ods' ? 'xlsx' : params.format === 'odp' ? 'pptx' : 'docx';
        const inputPath = path.join(jobDir, `input.${intermediateExt}`);
        if (intermediateExt === 'docx') {
          if (data.kind !== 'doc') throw new Error(`Format ".${params.format}" is only supported for Docs documents.`);
          fs.writeFileSync(inputPath, await generateDocxBytes(data.html ?? '', data.comments ?? []));
        } else if (intermediateExt === 'xlsx') {
          if (data.kind !== 'sheet') throw new Error('ODS export is only supported for Sheets spreadsheets.');
          fs.writeFileSync(inputPath, await generateXlsxBytes(data.sheets ?? []));
        } else {
          if (data.kind !== 'slide') throw new Error('ODP export is only supported for Slides presentations.');
          fs.writeFileSync(inputPath, await exportDeckToPptxBuffer(data.title, data.slides ?? [], data.themeBundle, data.themeId));
        }

        this.updateJob(job, { progress: 65, message: `Converting via LibreOffice to .${params.format}` });
        await execFileAsync(
          caps.libreOfficePath,
          ['--headless', '--convert-to', params.format, '--outdir', jobDir, inputPath],
          { shell: false, timeout: 60_000 },
        );
        const convertedPath = path.join(jobDir, `input.${params.format}`);
        if (!fs.existsSync(convertedPath)) {
          throw new Error(`LibreOffice did not produce a .${params.format} output file.`);
        }
        fs.renameSync(convertedPath, artifactPath);
        fs.rmSync(inputPath, { force: true });
      }

      if (!isPathConfinedToExportRoot(artifactPath) || !fs.existsSync(artifactPath)) {
        throw new Error('Generated export artifact failed verification.');
      }
      const stat = fs.statSync(artifactPath);
      this.updateJob(job, {
        status: 'completed',
        progress: 100,
        message: 'Export ready',
        sizeBytes: stat.size,
        artifactPath,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      fs.rmSync(jobDir, { recursive: true, force: true });
      this.updateJob(job, {
        status: 'failed',
        progress: 100,
        message: 'Export failed',
        error: msg,
        artifactPath: undefined,
      });
    }
  }
}
