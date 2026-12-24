import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  Table,
  TableRow,
  TableCell,
  WidthType,
  CommentRangeStart,
  CommentRangeEnd,
  CommentReference,
} from 'docx';
import mammoth from 'mammoth';
import ExcelJS from 'exceljs';
import { strFromU8, unzipSync } from 'fflate';
import { parseCsv, serializeCsv } from '../../src/lib/sheets/csv.ts';
import { exportDeckToPptxBuffer, importPptxBuffer } from '../../src/lib/export/pptxRoundTrip.ts';
import { buildThemeBundle } from '../../src/lib/slides/themeCascade.ts';
import type { SlidePage } from '../../src/lib/types.ts';

test('DOCX round-trip: import -> mutate -> export -> re-import preserves headings, tables, and comments', async () => {
  // 1. Build initial DOCX with heading, paragraph, table, and comment
  const initialDoc = new Document({
    comments: {
      children: [
        {
          id: 1,
          author: 'Alice Review',
          date: new Date('2026-05-01T10:00:00.000Z'),
          children: [new Paragraph({ children: [new TextRun('Verify Q4 projection')] })],
        },
      ],
    },
    sections: [
      {
        children: [
          new Paragraph({ heading: HeadingLevel.HEADING_1, text: 'Annual Strategy' }),
          new Paragraph({
            children: [
              new CommentRangeStart(1),
              new TextRun({ text: 'Executive summary text.', bold: true, font: 'Carlito' }),
              new CommentRangeEnd(1),
              new CommentReference(1),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Region')] }),
                  new TableCell({ children: [new Paragraph('Revenue')] }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('EMEA')] }),
                  new TableCell({ children: [new Paragraph('1200')] }),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  });

  const initialBytes = new Uint8Array(await Packer.toBuffer(initialDoc));

  // 2. Import via mammoth + inspect word/comments.xml via fflate
  const imported = await mammoth.convertToHtml({ buffer: Buffer.from(initialBytes) });
  assert.match(imported.value, /<h1>Annual Strategy<\/h1>/);
  assert.match(imported.value, /Executive summary text\./);
  assert.match(imported.value, /EMEA/);
  assert.match(imported.value, /1200/);

  const initialZip = unzipSync(initialBytes);
  assert.ok(initialZip['word/comments.xml'], 'initial docx must contain word/comments.xml');
  const initialCommentsXml = strFromU8(initialZip['word/comments.xml']);
  assert.match(initialCommentsXml, /Verify Q4 projection/);
  assert.match(initialCommentsXml, /Alice Review/);

  // 3. Mutate (add new H2 section, mutate table row, keep comment + add reply comment) and re-export
  const mutatedDoc = new Document({
    comments: {
      children: [
        {
          id: 1,
          author: 'Alice Review',
          date: new Date('2026-05-01T10:00:00.000Z'),
          children: [new Paragraph({ children: [new TextRun('Verify Q4 projection')] })],
        },
        {
          id: 2,
          author: 'Bob Editor',
          date: new Date('2026-05-02T12:00:00.000Z'),
          children: [new Paragraph({ children: [new TextRun('Confirmed with Finance')] })],
        },
      ],
    },
    sections: [
      {
        children: [
          new Paragraph({ heading: HeadingLevel.HEADING_1, text: 'Annual Strategy' }),
          new Paragraph({ heading: HeadingLevel.HEADING_2, text: 'Updated Forecast' }),
          new Paragraph({
            children: [
              new CommentRangeStart(1),
              new TextRun({ text: 'Executive summary text.', bold: true, font: 'Carlito' }),
              new CommentRangeEnd(1),
              new CommentReference(1),
              new CommentRangeStart(2),
              new TextRun({ text: ' Q4 growth confirmed.', font: 'Carlito' }),
              new CommentRangeEnd(2),
              new CommentReference(2),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Region')] }),
                  new TableCell({ children: [new Paragraph('Revenue')] }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('EMEA')] }),
                  new TableCell({ children: [new Paragraph('1450')] }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('APAC')] }),
                  new TableCell({ children: [new Paragraph('980')] }),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  });

  const reExportedBytes = new Uint8Array(await Packer.toBuffer(mutatedDoc));

  // 4. Re-import and assert all mutations + comments survived cleanly
  const reImported = await mammoth.convertToHtml({ buffer: Buffer.from(reExportedBytes) });
  assert.match(reImported.value, /<h1>Annual Strategy<\/h1>/);
  assert.match(reImported.value, /<h2>Updated Forecast<\/h2>/);
  assert.match(reImported.value, /Q4 growth confirmed\./);
  assert.match(reImported.value, /1450/);
  assert.match(reImported.value, /APAC/);
  assert.match(reImported.value, /980/);

  const reZip = unzipSync(reExportedBytes);
  const reCommentsXml = strFromU8(reZip['word/comments.xml']);
  assert.match(reCommentsXml, /Verify Q4 projection/);
  assert.match(reCommentsXml, /Confirmed with Finance/);
});

test('XLSX round-trip: import -> mutate -> export -> re-import preserves sheets, formulas, and cached values', async () => {
  // 1. Create initial multi-sheet workbook with formula
  const wb1 = new ExcelJS.Workbook();
  const s1 = wb1.addWorksheet('Revenue');
  s1.getCell('A1').value = 'Quarter';
  s1.getCell('B1').value = 'Amount';
  s1.getCell('A2').value = 'Q1';
  s1.getCell('B2').value = 100;
  s1.getCell('A3').value = 'Q2';
  s1.getCell('B3').value = 250;
  s1.getCell('A4').value = 'Total';
  s1.getCell('B4').value = { formula: 'SUM(B2:B3)', result: 350 };

  const s2 = wb1.addWorksheet('Assumptions');
  s2.getCell('A1').value = 'Tax Rate';
  s2.getCell('B1').value = 0.2;

  const buf1 = await wb1.xlsx.writeBuffer();

  // 2. Import workbook
  const wb2 = new ExcelJS.Workbook();
  await wb2.xlsx.load(buf1);
  assert.equal(wb2.worksheets.length, 2);
  const impRev = wb2.getWorksheet('Revenue')!;
  const origFormula = impRev.getCell('B4').value as { formula?: string; result?: number };
  assert.equal(origFormula.formula, 'SUM(B2:B3)');
  assert.equal(origFormula.result, 350);

  // 3. Mutate cell B3, add cross-sheet formula, and export
  impRev.getCell('B3').value = 400;
  impRev.getCell('B4').value = { formula: 'SUM(B2:B3)', result: 500 };
  impRev.getCell('A5').value = 'Tax';
  impRev.getCell('B5').value = { formula: 'B4*Assumptions!B1', result: 100 };

  const buf2 = await wb2.xlsx.writeBuffer();

  // 4. Re-import and verify formulas, cached values, and second sheet survived
  const wb3 = new ExcelJS.Workbook();
  await wb3.xlsx.load(buf2);
  assert.equal(wb3.worksheets.length, 2);
  const reRev = wb3.getWorksheet('Revenue')!;
  assert.equal(reRev.getCell('B3').value, 400);
  const totalCell = reRev.getCell('B4').value as { formula?: string; result?: number };
  assert.equal(totalCell.formula, 'SUM(B2:B3)');
  assert.equal(totalCell.result, 500);
  const taxCell = reRev.getCell('B5').value as { formula?: string; result?: number };
  assert.equal(taxCell.formula, 'B4*Assumptions!B1');
  assert.equal(taxCell.result, 100);
  assert.equal(wb3.getWorksheet('Assumptions')!.getCell('B1').value, 0.2);
});

test('PPTX round-trip: export -> import -> mutate -> export -> re-import preserves master theme, slides, tables, and notes', async () => {
  const bundle = buildThemeBundle('editorial-light');
  bundle.master.fontMajor = 'Caladea';
  bundle.master.fontMinor = 'Carlito';
  bundle.theme.colors = {
    ...bundle.theme.colors!,
    accent1: '#0B57D0',
  };

  const initialSlides: SlidePage[] = [
    {
      id: 'sl-1',
      background: '#FFFFFF',
      notes: 'Open with key milestone summary.',
      elements: [
        {
          id: 'el-title',
          type: 'text',
          x: 60,
          y: 80,
          w: 840,
          h: 80,
          rotation: 0,
          z: 1,
          text: 'Product Roadmap 2026',
          style: { fontFamily: 'Caladea', fontSize: 38, fontWeight: 'bold', color: '#0F172A' },
        },
        {
          id: 'el-tbl',
          type: 'table',
          x: 60,
          y: 220,
          w: 840,
          h: 160,
          rotation: 0,
          z: 2,
          tableData: [
            ['Phase', 'Target'],
            ['Alpha', 'Q1'],
            ['GA', 'Q3'],
          ],
          style: { fontFamily: 'Carlito', fontSize: 14, color: '#1E293B' },
        },
      ],
    },
  ];

  // 1. Export initial deck
  const bytes1 = await exportDeckToPptxBuffer('Roadmap Deck', initialSlides, bundle, 'editorial-light');
  assert.ok(bytes1.byteLength > 2000);

  // 2. Import initial deck and check master slide + theme + content + notes
  const imp1 = importPptxBuffer(bytes1, 'Roadmap Deck');
  assert.ok(imp1.masterCount >= 1, 'expected at least one slide master XML');
  assert.equal(imp1.theme.majorFont, 'Caladea');
  assert.equal(imp1.theme.minorFont, 'Carlito');
  assert.equal(imp1.theme.accent1, '#0B57D0');
  assert.equal(imp1.slides.length, 1);
  assert.match(imp1.slides[0].notes, /key milestone summary/i);
  const firstTexts = imp1.slides[0].elements.filter((e) => e.type === 'text').map((e) => e.text ?? '').join('\n');
  assert.match(firstTexts, /Product Roadmap 2026/);
  const firstTable = imp1.slides[0].elements.find((e) => e.type === 'table');
  assert.ok(firstTable?.tableData);
  assert.deepEqual(firstTable.tableData[1], ['Alpha', 'Q1']);

  // 3. Mutate imported deck (append slide 2, update note) and re-export
  const mutatedSlides: SlidePage[] = [
    { ...imp1.slides[0], notes: 'Updated presenter note for slide 1.' },
    {
      id: 'sl-2',
      background: '#FFFFFF',
      notes: 'Closing Q&A slide note.',
      elements: [
        {
          id: 'el-s2-title',
          type: 'text',
          x: 60,
          y: 120,
          w: 840,
          h: 80,
          rotation: 0,
          z: 1,
          text: 'Next Steps & Q&A',
          style: { fontFamily: 'Caladea', fontSize: 34, fontWeight: 'bold', color: '#0F172A' },
        },
      ],
    },
  ];
  const bytes2 = await exportDeckToPptxBuffer('Roadmap Deck', mutatedSlides, bundle, 'editorial-light');

  // 4. Re-import and verify everything survived
  const imp2 = importPptxBuffer(bytes2, 'Roadmap Deck');
  assert.ok(imp2.masterCount >= 1);
  assert.equal(imp2.theme.majorFont, 'Caladea');
  assert.equal(imp2.theme.minorFont, 'Carlito');
  assert.equal(imp2.theme.accent1, '#0B57D0');
  assert.equal(imp2.slides.length, 2);
  assert.match(imp2.slides[0].notes, /Updated presenter note for slide 1/);
  assert.match(imp2.slides[1].notes, /Closing Q&A slide note/);
  const s2Texts = imp2.slides[1].elements.map((e) => e.text ?? '').join('\n');
  assert.match(s2Texts, /Next Steps & Q&A/);
});

test('CSV round-trip: import -> mutate -> export -> re-import preserves commas, quotes, newlines, and unicode', () => {
  const initialCsv = [
    'Name,Note,Score',
    '"Müller, Anna","Said ""hello""\nline 2",42',
    '"García, José","日本語テスト, ok",99.5',
  ].join('\n');

  const rows = parseCsv(initialCsv);
  assert.equal(rows.length, 3);
  assert.equal(rows[1][0], 'Müller, Anna');
  assert.equal(rows[1][1], 'Said "hello"\nline 2');
  assert.equal(rows[2][1], '日本語テスト, ok');

  // Mutate and re-export
  rows[1][2] = '45';
  rows.push(['O\'Brien, Liam', 'Value with "quotes", comma', '88']);
  const exported = serializeCsv(rows);

  const reImported = parseCsv(exported);
  assert.deepEqual(reImported, rows);
});
