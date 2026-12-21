import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as Y from 'yjs';
import type {
  CommentReply,
  CommentThread,
  DocKind,
  DocMeta,
  DocRole,
  DocSnapshot,
  PermissionEntry,
  SheetChart,
  SheetMeta,
  SlidePage,
} from '../../src/lib/types.ts';
import { DOC_TEMPLATE_HTML } from '../../src/lib/templates.ts';
import { SLIDE_THEMES, createLayoutElements, uid } from '../../src/lib/slides/themes.ts';
import { isValidDocId } from '../../src/lib/security/sanitize.ts';
import { buildSeedFormDefinition } from '../../src/lib/forms/templates.ts';
import {
  buildSheetHeaders,
  buildSheetRowFromResponse,
  createSchemaSnapshot,
} from '../../src/lib/forms/engine.ts';
import type { FormDefinition, FormResponse } from '../../src/lib/forms/types.ts';

export interface WorkspaceStoreOptions {
  dataDir?: string;
  storePath?: string;
}

const COMPACT_UPDATE_THRESHOLD = 200;
const MAX_SNAPSHOTS_PER_DOC = 40;

interface StoredUpdate {
  id: number;
  docId: string;
  updateB64: string;
  actor: string;
  ts: number;
}

interface StoredSnapshot extends DocSnapshot {
  stateB64: string;
}

interface PersistedDatabase {
  nextUpdateId: number;
  nextSnapshotId: number;
  doc_meta: Record<string, DocMeta>;
  doc_update: StoredUpdate[];
  doc_snapshot: StoredSnapshot[];
  comment_thread: Record<string, CommentThread>;
  form_definition: Record<string, FormDefinition>;
  form_response: Record<string, FormResponse[]>;
}

const DEFAULT_DB: PersistedDatabase = {
  nextUpdateId: 1,
  nextSnapshotId: 1,
  doc_meta: {},
  doc_update: [],
  doc_snapshot: [],
  comment_thread: {},
  form_definition: {},
  form_response: {},
};

function ensureDir(dirPath: string) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function encodeBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

function decodeBase64(b64: string): Uint8Array {
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

function makeSheetCellMap(doc: Y.Doc, sheetId: string, rows: Record<string, { value: string; style?: Record<string, unknown> }>) {
  const cellsMap = doc.getMap<Y.Map<unknown>>('cells');
  const sheetMap = new Y.Map<unknown>();
  for (const [key, cell] of Object.entries(rows)) {
    sheetMap.set(key, cell);
  }
  cellsMap.set(sheetId, sheetMap);
}

function seedSheetWorkbook(doc: Y.Doc, templateId: string) {
  const sheetsArr = doc.getArray<SheetMeta>('sheets');
  const chartsArr = doc.getArray<SheetChart>('charts');

  if (templateId === 'sheet-sales') {
    const s1: SheetMeta = {
      id: 's1',
      name: 'Pipeline',
      color: '#0F9D58',
      rowCount: 1000,
      colCount: 26,
      frozenRows: 1,
      frozenCols: 0,
      colWidths: { 0: 190, 1: 120, 2: 120, 3: 110, 4: 130, 5: 140 },
      rowHeights: {},
    };
    sheetsArr.push([s1]);
    makeSheetCellMap(doc, 's1', {
      '0:0': { value: 'Account', style: { bold: true, bg: '#EEF2F6' } },
      '0:1': { value: 'Segment', style: { bold: true, bg: '#EEF2F6' } },
      '0:2': { value: 'Stage', style: { bold: true, bg: '#EEF2F6' } },
      '0:3': { value: 'Probability', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:4': { value: 'Contract Value', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:5': { value: 'Weighted ARR', style: { bold: true, bg: '#EEF2F6', align: 'right' } },

      '1:0': { value: 'Northwind Architecture' }, '1:1': { value: 'Enterprise' }, '1:2': { value: 'Commit' }, '1:3': { value: '0.85', style: { format: 'percent', align: 'right' } }, '1:4': { value: '64000', style: { format: 'currency', align: 'right' } }, '1:5': { value: '=D2*E2', style: { format: 'currency', align: 'right' } },
      '2:0': { value: 'Kestrel Mobility' }, '2:1': { value: 'Mid-Market' }, '2:2': { value: 'Proposal' }, '2:3': { value: '0.55', style: { format: 'percent', align: 'right' } }, '2:4': { value: '38000', style: { format: 'currency', align: 'right' } }, '2:5': { value: '=D3*E3', style: { format: 'currency', align: 'right' } },
      '3:0': { value: 'Solstice Health' }, '3:1': { value: 'Enterprise' }, '3:2': { value: 'Commit' }, '3:3': { value: '0.9', style: { format: 'percent', align: 'right' } }, '3:4': { value: '92000', style: { format: 'currency', align: 'right' } }, '3:5': { value: '=D4*E4', style: { format: 'currency', align: 'right' } },
      '4:0': { value: 'Harbor Logistics' }, '4:1': { value: 'Mid-Market' }, '4:2': { value: 'Discovery' }, '4:3': { value: '0.3', style: { format: 'percent', align: 'right' } }, '4:4': { value: '27500', style: { format: 'currency', align: 'right' } }, '4:5': { value: '=D5*E5', style: { format: 'currency', align: 'right' } },
      '5:0': { value: 'Meridian Civic Lab' }, '5:1': { value: 'Enterprise' }, '5:2': { value: 'Proposal' }, '5:3': { value: '0.65', style: { format: 'percent', align: 'right' } }, '5:4': { value: '51000', style: { format: 'currency', align: 'right' } }, '5:5': { value: '=D6*E6', style: { format: 'currency', align: 'right' } },

      '7:0': { value: 'Total Pipeline', style: { bold: true, bg: '#F8FAFC' } },
      '7:4': { value: '=SUM(E2:E6)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } },
      '7:5': { value: '=SUM(F2:F6)', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } },
      '8:0': { value: 'Enterprise Total', style: { bold: true } },
      '8:4': { value: '=SUMIF(B2:B6,"Enterprise",E2:E6)', style: { format: 'currency', align: 'right' } },
      '9:0': { value: 'Commit Deals', style: { bold: true } },
      '9:4': { value: '=COUNTIF(C2:C6,"Commit")', style: { align: 'right', format: 'integer' } },
    });
    chartsArr.push([
      {
        id: uid('chart'),
        title: 'Weighted ARR by Account',
        type: 'bar',
        sheetId: 's1',
        labelRange: 'A2:A6',
        valueRange: 'F2:F6',
        color: '#0F9D58',
      },
    ]);
    return;
  }

  if (templateId === 'sheet-schedule') {
    const s1: SheetMeta = {
      id: 's1',
      name: 'Schedule',
      color: '#1A73E8',
      rowCount: 1000,
      colCount: 26,
      frozenRows: 1,
      frozenCols: 0,
      colWidths: { 0: 220, 1: 130, 2: 120, 3: 110, 4: 110 },
      rowHeights: {},
    };
    sheetsArr.push([s1]);
    makeSheetCellMap(doc, 's1', {
      '0:0': { value: 'Task', style: { bold: true, bg: '#EEF2F6' } },
      '0:1': { value: 'Owner', style: { bold: true, bg: '#EEF2F6' } },
      '0:2': { value: 'Status', style: { bold: true, bg: '#EEF2F6' } },
      '0:3': { value: 'Est. Hours', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:4': { value: 'Complete', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '1:0': { value: 'Sync server hardening' }, '1:1': { value: 'Paul' }, '1:2': { value: 'Done' }, '1:3': { value: '24', style: { align: 'right' } }, '1:4': { value: '1', style: { format: 'percent', align: 'right' } },
      '2:0': { value: 'Formula parser suite' }, '2:1': { value: 'Maya' }, '2:2': { value: 'In Progress' }, '2:3': { value: '36', style: { align: 'right' } }, '2:4': { value: '0.75', style: { format: 'percent', align: 'right' } },
      '3:0': { value: 'Slides SVG exporter' }, '3:1': { value: 'Devon' }, '3:2': { value: 'Planned' }, '3:3': { value: '18', style: { align: 'right' } }, '3:4': { value: '0.2', style: { format: 'percent', align: 'right' } },
      '5:0': { value: 'Total Hours', style: { bold: true } }, '5:3': { value: '=SUM(D2:D4)', style: { bold: true, align: 'right' } }, '5:4': { value: '=AVERAGE(E2:E4)', style: { bold: true, format: 'percent', align: 'right' } },
    });
    return;
  }

  if (templateId === 'sheet-pnl') {
    const s1: SheetMeta = {
      id: 's1',
      name: 'Annual P&L',
      color: '#0F9D58',
      rowCount: 1000,
      colCount: 26,
      frozenRows: 1,
      frozenCols: 0,
      colWidths: { 0: 210, 1: 118, 2: 118, 3: 118, 4: 118, 5: 132 },
      rowHeights: {},
      conditionalRules: [
        { id: 'cr_pnl', range: 'B11:F11', operator: 'lt', value: '0', bg: '#FEE2E2', color: '#991B1B' },
      ],
    };
    sheetsArr.push([s1]);
    makeSheetCellMap(doc, 's1', {
      '0:0': { value: 'Line Item', style: { bold: true, bg: '#EEF2F6' } },
      '0:1': { value: 'Q1', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:2': { value: 'Q2', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:3': { value: 'Q3', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:4': { value: 'Q4', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:5': { value: 'FY Total', style: { bold: true, bg: '#E2E8F0', align: 'right' } },

      '1:0': { value: 'Subscription Revenue' }, '1:1': { value: '240000', style: { format: 'currency', align: 'right' } }, '1:2': { value: '285000', style: { format: 'currency', align: 'right' } }, '1:3': { value: '332000', style: { format: 'currency', align: 'right' } }, '1:4': { value: '398000', style: { format: 'currency', align: 'right' } }, '1:5': { value: '=SUM(B2:E2)', style: { format: 'currency', align: 'right', bold: true } },
      '2:0': { value: 'Services & Onboarding' }, '2:1': { value: '38000', style: { format: 'currency', align: 'right' } }, '2:2': { value: '44000', style: { format: 'currency', align: 'right' } }, '2:3': { value: '51000', style: { format: 'currency', align: 'right' } }, '2:4': { value: '62000', style: { format: 'currency', align: 'right' } }, '2:5': { value: '=SUM(B3:E3)', style: { format: 'currency', align: 'right', bold: true } },
      '3:0': { value: 'Total Revenue', style: { bold: true, bg: '#F8FAFC' } }, '3:1': { value: '=SUM(B2:B3)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '3:2': { value: '=SUM(C2:C3)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '3:3': { value: '=SUM(D2:D3)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '3:4': { value: '=SUM(E2:E3)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '3:5': { value: '=SUM(F2:F3)', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } },

      '4:0': { value: 'Cost of Goods Sold (COGS)' }, '4:1': { value: '52000', style: { format: 'currency', align: 'right' } }, '4:2': { value: '59000', style: { format: 'currency', align: 'right' } }, '4:3': { value: '66000', style: { format: 'currency', align: 'right' } }, '4:4': { value: '75000', style: { format: 'currency', align: 'right' } }, '4:5': { value: '=SUM(B5:E5)', style: { format: 'currency', align: 'right' } },
      '5:0': { value: 'Gross Profit', style: { bold: true } }, '5:1': { value: '=B4-B5', style: { bold: true, format: 'currency', align: 'right' } }, '5:2': { value: '=C4-C5', style: { bold: true, format: 'currency', align: 'right' } }, '5:3': { value: '=D4-D5', style: { bold: true, format: 'currency', align: 'right' } }, '5:4': { value: '=E4-E5', style: { bold: true, format: 'currency', align: 'right' } }, '5:5': { value: '=F4-F5', style: { bold: true, format: 'currency', align: 'right' } },
      '6:0': { value: 'Gross Margin %' }, '6:1': { value: '=IFERROR(B6/B4,0)', style: { format: 'percent', align: 'right' } }, '6:2': { value: '=IFERROR(C6/C4,0)', style: { format: 'percent', align: 'right' } }, '6:3': { value: '=IFERROR(D6/D4,0)', style: { format: 'percent', align: 'right' } }, '6:4': { value: '=IFERROR(E6/E4,0)', style: { format: 'percent', align: 'right' } }, '6:5': { value: '=IFERROR(F6/F4,0)', style: { format: 'percent', align: 'right', bold: true } },

      '7:0': { value: 'R&D & Engineering' }, '7:1': { value: '132000', style: { format: 'currency', align: 'right' } }, '7:2': { value: '138000', style: { format: 'currency', align: 'right' } }, '7:3': { value: '146000', style: { format: 'currency', align: 'right' } }, '7:4': { value: '154000', style: { format: 'currency', align: 'right' } }, '7:5': { value: '=SUM(B8:E8)', style: { format: 'currency', align: 'right' } },
      '8:0': { value: 'Sales & Marketing' }, '8:1': { value: '74000', style: { format: 'currency', align: 'right' } }, '8:2': { value: '82000', style: { format: 'currency', align: 'right' } }, '8:3': { value: '91000', style: { format: 'currency', align: 'right' } }, '8:4': { value: '104000', style: { format: 'currency', align: 'right' } }, '8:5': { value: '=SUM(B9:E9)', style: { format: 'currency', align: 'right' } },
      '9:0': { value: 'Total OpEx', style: { bold: true } }, '9:1': { value: '=SUM(B8:B9)', style: { bold: true, format: 'currency', align: 'right' } }, '9:2': { value: '=SUM(C8:C9)', style: { bold: true, format: 'currency', align: 'right' } }, '9:3': { value: '=SUM(D8:D9)', style: { bold: true, format: 'currency', align: 'right' } }, '9:4': { value: '=SUM(E8:E9)', style: { bold: true, format: 'currency', align: 'right' } }, '9:5': { value: '=SUM(F8:F9)', style: { bold: true, format: 'currency', align: 'right' } },

      '10:0': { value: 'Net Operating Income', style: { bold: true, bg: '#F8FAFC' } }, '10:1': { value: '=B6-B10', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '10:2': { value: '=C6-C10', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '10:3': { value: '=D6-D10', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '10:4': { value: '=E6-E10', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '10:5': { value: '=F6-F10', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } },
    });
    chartsArr.push([
      { id: uid('chart'), title: 'Quarterly Revenue Trend', type: 'bar', sheetId: 's1', labelRange: 'B1:E1', valueRange: 'B4:E4', color: '#0F9D58' },
      { id: uid('chart'), title: 'Net Operating Income', type: 'line', sheetId: 's1', labelRange: 'B1:E1', valueRange: 'B11:E11', color: '#1A73E8' },
    ]);
    return;
  }

  if (templateId === 'sheet-personal-budget') {
    const s1: SheetMeta = {
      id: 's1',
      name: 'Monthly Budget',
      color: '#0F9D58',
      rowCount: 1000,
      colCount: 26,
      frozenRows: 1,
      frozenCols: 0,
      colWidths: { 0: 190, 1: 120, 2: 120, 3: 120, 4: 115 },
      rowHeights: {},
    };
    sheetsArr.push([s1]);
    makeSheetCellMap(doc, 's1', {
      '0:0': { value: 'Category', style: { bold: true, bg: '#EEF2F6' } },
      '0:1': { value: 'Type', style: { bold: true, bg: '#EEF2F6' } },
      '0:2': { value: 'Budgeted', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:3': { value: 'Actual', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:4': { value: 'Difference', style: { bold: true, bg: '#EEF2F6', align: 'right' } },

      '1:0': { value: 'Monthly Take-Home Pay' }, '1:1': { value: 'Income' }, '1:2': { value: '6800', style: { format: 'currency', align: 'right' } }, '1:3': { value: '6800', style: { format: 'currency', align: 'right' } }, '1:4': { value: '=D2-C2', style: { format: 'currency', align: 'right' } },
      '2:0': { value: 'Rent / Housing' }, '2:1': { value: 'Fixed' }, '2:2': { value: '2200', style: { format: 'currency', align: 'right' } }, '2:3': { value: '2200', style: { format: 'currency', align: 'right' } }, '2:4': { value: '=C3-D3', style: { format: 'currency', align: 'right' } },
      '3:0': { value: 'Utilities & Internet' }, '3:1': { value: 'Fixed' }, '3:2': { value: '220', style: { format: 'currency', align: 'right' } }, '3:3': { value: '205', style: { format: 'currency', align: 'right' } }, '3:4': { value: '=C4-D4', style: { format: 'currency', align: 'right' } },
      '4:0': { value: 'Groceries' }, '4:1': { value: 'Variable' }, '4:2': { value: '600', style: { format: 'currency', align: 'right' } }, '4:3': { value: '545', style: { format: 'currency', align: 'right' } }, '4:4': { value: '=C5-D5', style: { format: 'currency', align: 'right' } },
      '5:0': { value: 'Transit & Travel' }, '5:1': { value: 'Variable' }, '5:2': { value: '300', style: { format: 'currency', align: 'right' } }, '5:3': { value: '340', style: { format: 'currency', align: 'right' } }, '5:4': { value: '=C6-D6', style: { format: 'currency', align: 'right' } },
      '6:0': { value: 'Dining & Leisure' }, '6:1': { value: 'Variable' }, '6:2': { value: '450', style: { format: 'currency', align: 'right' } }, '6:3': { value: '410', style: { format: 'currency', align: 'right' } }, '6:4': { value: '=C7-D7', style: { format: 'currency', align: 'right' } },
      '7:0': { value: 'Index Fund Savings' }, '7:1': { value: 'Savings' }, '7:2': { value: '1800', style: { format: 'currency', align: 'right' } }, '7:3': { value: '1800', style: { format: 'currency', align: 'right' } }, '7:4': { value: '=D8-C8', style: { format: 'currency', align: 'right' } },

      '9:0': { value: 'Total Expenses', style: { bold: true } }, '9:2': { value: '=SUM(C3:C7)', style: { bold: true, format: 'currency', align: 'right' } }, '9:3': { value: '=SUM(D3:D7)', style: { bold: true, format: 'currency', align: 'right' } },
      '10:0': { value: 'Remaining Cash', style: { bold: true, bg: '#ECFDF5', color: '#065F46' } }, '10:3': { value: '=D2-D10-D8', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } },
      '11:0': { value: 'Savings Rate %', style: { bold: true } }, '11:3': { value: '=IFERROR(D8/D2,0)', style: { bold: true, format: 'percent', align: 'right' } },
    });
    chartsArr.push([
      { id: uid('chart'), title: 'Expense Share by Category', type: 'pie', sheetId: 's1', labelRange: 'A3:A7', valueRange: 'D3:D7', color: '#0F9D58' },
    ]);
    return;
  }

  if (templateId === 'sheet-blank') {
    sheetsArr.push([
      {
        id: 's1',
        name: 'Sheet1',
        color: '#0F9D58',
        rowCount: 1000,
        colCount: 26,
        frozenRows: 0,
        frozenCols: 0,
        colWidths: {},
        rowHeights: {},
      },
    ]);
    makeSheetCellMap(doc, 's1', {});
    return;
  }

  // Default: rich Quarterly Budget with 2 linked sheets and chart
  const budgetSheet: SheetMeta = {
    id: 's1',
    name: 'Budget',
    color: '#0F9D58',
    rowCount: 1000,
    colCount: 26,
    frozenRows: 1,
    frozenCols: 0,
    colWidths: { 0: 190, 1: 120, 2: 120, 3: 120, 4: 110, 5: 130 },
    rowHeights: {},
    conditionalRules: [
      { id: 'cr1', range: 'D2:D7', operator: 'lt', value: '0', bg: '#FEE2E2', color: '#991B1B' },
    ],
  };
  const summarySheet: SheetMeta = {
    id: 's2',
    name: 'Summary',
    color: '#1A73E8',
    rowCount: 1000,
    colCount: 26,
    frozenRows: 1,
    frozenCols: 0,
    colWidths: { 0: 210, 1: 140, 2: 140 },
    rowHeights: {},
  };
  sheetsArr.push([budgetSheet, summarySheet]);

  makeSheetCellMap(doc, 's1', {
    '0:0': { value: 'Category', style: { bold: true, bg: '#EEF2F6' } },
    '0:1': { value: 'Q4 Planned', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
    '0:2': { value: 'Q4 Actual', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
    '0:3': { value: 'Variance', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
    '0:4': { value: '% Used', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
    '0:5': { value: 'Status', style: { bold: true, bg: '#EEF2F6', validation: ['On Track', 'Review', 'Over Budget'] } },

    '1:0': { value: 'Engineering' }, '1:1': { value: '185000', style: { format: 'currency', align: 'right' } }, '1:2': { value: '172400', style: { format: 'currency', align: 'right' } }, '1:3': { value: '=B2-C2', style: { format: 'currency', align: 'right' } }, '1:4': { value: '=IFERROR(C2/B2,0)', style: { format: 'percent', align: 'right' } }, '1:5': { value: '=IF(C2<=B2,"On Track","Over Budget")' },
    '2:0': { value: 'Cloud Infrastructure' }, '2:1': { value: '42000', style: { format: 'currency', align: 'right' } }, '2:2': { value: '46850', style: { format: 'currency', align: 'right' } }, '2:3': { value: '=B3-C3', style: { format: 'currency', align: 'right' } }, '2:4': { value: '=IFERROR(C3/B3,0)', style: { format: 'percent', align: 'right' } }, '2:5': { value: '=IF(C3<=B3,"On Track","Over Budget")' },
    '3:0': { value: 'Product Design' }, '3:1': { value: '58000', style: { format: 'currency', align: 'right' } }, '3:2': { value: '51200', style: { format: 'currency', align: 'right' } }, '3:3': { value: '=B4-C4', style: { format: 'currency', align: 'right' } }, '3:4': { value: '=IFERROR(C4/B4,0)', style: { format: 'percent', align: 'right' } }, '3:5': { value: '=IF(C4<=B4,"On Track","Over Budget")' },
    '4:0': { value: 'Security Audits' }, '4:1': { value: '30000', style: { format: 'currency', align: 'right' } }, '4:2': { value: '28400', style: { format: 'currency', align: 'right' } }, '4:3': { value: '=B5-C5', style: { format: 'currency', align: 'right' } }, '4:4': { value: '=IFERROR(C5/B5,0)', style: { format: 'percent', align: 'right' } }, '4:5': { value: '=IF(C5<=B5,"On Track","Over Budget")' },
    '5:0': { value: 'Customer Research' }, '5:1': { value: '24000', style: { format: 'currency', align: 'right' } }, '5:2': { value: '19800', style: { format: 'currency', align: 'right' } }, '5:3': { value: '=B6-C6', style: { format: 'currency', align: 'right' } }, '5:4': { value: '=IFERROR(C6/B6,0)', style: { format: 'percent', align: 'right' } }, '5:5': { value: '=IF(C6<=B6,"On Track","Over Budget")' },
    '6:0': { value: 'Operations' }, '6:1': { value: '36000', style: { format: 'currency', align: 'right' } }, '6:2': { value: '34100', style: { format: 'currency', align: 'right' } }, '6:3': { value: '=B7-C7', style: { format: 'currency', align: 'right' } }, '6:4': { value: '=IFERROR(C7/B7,0)', style: { format: 'percent', align: 'right' } }, '6:5': { value: '=IF(C7<=B7,"On Track","Over Budget")' },

    '8:0': { value: 'Total Budget', style: { bold: true, bg: '#F8FAFC' } },
    '8:1': { value: '=SUM(B2:B7)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } },
    '8:2': { value: '=SUM(C2:C7)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } },
    '8:3': { value: '=SUM(D2:D7)', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } },
    '8:4': { value: '=IFERROR(C9/B9,0)', style: { bold: true, bg: '#F8FAFC', format: 'percent', align: 'right' } },
    '8:5': { value: '=IF(D9>=0,"Under Budget","Over Budget")', style: { bold: true, bg: '#F8FAFC' } },

    '10:0': { value: 'Largest Line Item', style: { bold: true } },
    '10:1': { value: '=MAX(C2:C7)', style: { format: 'currency', align: 'right' } },
    '11:0': { value: 'Average Spend', style: { bold: true } },
    '11:1': { value: '=AVERAGE(C2:C7)', style: { format: 'currency', align: 'right' } },
    '12:0': { value: 'Categories On Track', style: { bold: true } },
    '12:1': { value: '=COUNTIF(F2:F7,"On Track")', style: { format: 'integer', align: 'right' } },
  });

  makeSheetCellMap(doc, 's2', {
    '0:0': { value: 'Executive Metric', style: { bold: true, bg: '#EEF2F6' } },
    '0:1': { value: 'Value', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
    '0:2': { value: 'Notes', style: { bold: true, bg: '#EEF2F6' } },
    '1:0': { value: 'Total Planned (from Budget)' }, '1:1': { value: '=Budget!B9', style: { format: 'currency', align: 'right' } }, '1:2': { value: 'Cross-sheet reference' },
    '2:0': { value: 'Total Actual (from Budget)' }, '2:1': { value: '=Budget!C9', style: { format: 'currency', align: 'right' } }, '2:2': { value: 'Live recalculation' },
    '3:0': { value: 'Net Remaining' }, '3:1': { value: '=Budget!D9', style: { format: 'currency', align: 'right', bold: true, color: '#065F46' } }, '3:2': { value: 'Positive = favorable' },
    '4:0': { value: 'Over-Budget Lines' }, '4:1': { value: '=COUNTIF(Budget!F2:F7,"Over Budget")', style: { format: 'integer', align: 'right' } }, '4:2': { value: 'Review Cloud Infrastructure' },
  });

  chartsArr.push([
    {
      id: uid('chart'),
      title: 'Q4 Actual Spend by Category',
      type: 'bar',
      sheetId: 's1',
      labelRange: 'A2:A7',
      valueRange: 'C2:C7',
      color: '#0F9D58',
    },
    {
      id: uid('chart'),
      title: 'Budget Allocation Share',
      type: 'pie',
      sheetId: 's1',
      labelRange: 'A2:A7',
      valueRange: 'B2:B7',
      color: '#1A73E8',
    },
  ]);
}

function seedSlidesDeck(doc: Y.Doc, templateId: string) {
  const meta = doc.getMap<unknown>('meta');
  const slidesArr = doc.getArray<SlidePage>('slides');
  const theme = SLIDE_THEMES[0];
  meta.set('themeId', theme.id);

  if (templateId === 'slide-blank') {
    slidesArr.push([
      {
        id: uid('slide'),
        notes: 'Welcome the audience and introduce your topic.',
        elements: createLayoutElements('title', theme),
      },
    ]);
    return;
  }

  if (templateId === 'slide-review') {
    meta.set('themeId', SLIDE_THEMES[1].id);
    const dark = SLIDE_THEMES[1];
    slidesArr.push([
      {
        id: uid('slide'),
        notes: 'Open with headline milestones achieved this quarter.',
        elements: createLayoutElements('title', dark).map((el, i) =>
          i === 0 ? { ...el, text: 'Q4 Quarterly Review' } : i === 1 ? { ...el, text: 'Engineering, reliability & customer outcomes' } : el
        ),
      },
      {
        id: uid('slide'),
        notes: 'Highlight key budget efficiency and velocity improvements.',
        elements: createLayoutElements('two-col', dark),
      },
    ]);
    return;
  }

  if (templateId === 'slide-series-a') {
    meta.set('themeId', SLIDE_THEMES[1].id);
    slidesArr.push([
      {
        id: 'sa_cover',
        background: '#0F172A',
        notes: 'Open with the thesis: modern teams still juggle fragmented tools for writing, modeling, and presenting. We unify them on one local-first real-time engine.',
        elements: [
          {
            id: 'sa_cover_img',
            type: 'image',
            x: 0,
            y: 0,
            w: 960,
            h: 540,
            rotation: 0,
            z: 0,
            src: '/src/assets/images/slide_cover_architecture_1797803909540.jpg',
            style: { opacity: 0.28 },
          },
          {
            id: 'sa_cover_bar',
            type: 'shape',
            shape: 'rect',
            x: 72,
            y: 148,
            w: 72,
            h: 5,
            rotation: 0,
            z: 1,
            style: { fill: '#F59E0B', radius: 2 },
          },
          {
            id: 'sa_cover_eyebrow',
            type: 'text',
            x: 72,
            y: 168,
            w: 480,
            h: 32,
            rotation: 0,
            z: 2,
            text: 'SERIES A  ·  INVESTOR PRESENTATION',
            style: { fontFamily: 'DM Sans', fontSize: 13, fontWeight: 'bold', color: '#FCD34D', padding: 2 },
          },
          {
            id: 'sa_cover_title',
            type: 'text',
            x: 72,
            y: 204,
            w: 780,
            h: 128,
            rotation: 0,
            z: 3,
            text: 'Workdesk\nThe local-first office suite',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 52, fontWeight: 'bold', color: '#FFFFFF', lineHeight: 1.12, padding: 4 },
          },
          {
            id: 'sa_cover_sub',
            type: 'text',
            x: 72,
            y: 348,
            w: 620,
            h: 48,
            rotation: 0,
            z: 4,
            text: 'Raising $18M to replace legacy cloud documents for enterprise teams.\nPaul Rheinert, CEO  ·  December 2026',
            style: { fontFamily: 'DM Sans', fontSize: 17, color: '#CBD5E1', lineHeight: 1.5, padding: 4 },
          },
        ],
      },
      {
        id: 'sa_problem',
        background: '#FFFFFF',
        notes: 'Ground the problem in daily pain: slow cloud tabs, broken offline work, and constant format conversion across disconnected apps.',
        elements: [
          {
            id: 'sa_prob_eyebrow',
            type: 'text',
            x: 56,
            y: 44,
            w: 300,
            h: 24,
            rotation: 0,
            z: 1,
            text: '01  ·  THE PROBLEM',
            style: { fontFamily: 'DM Sans', fontSize: 12, fontWeight: 'bold', color: '#C2591A', padding: 2 },
          },
          {
            id: 'sa_prob_title',
            type: 'text',
            x: 56,
            y: 72,
            w: 840,
            h: 64,
            rotation: 0,
            z: 2,
            text: 'Knowledge work is stuck in slow, siloed tabs',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 34, fontWeight: 'bold', color: '#0F172A', padding: 4 },
          },
          {
            id: 'sa_prob_c1',
            type: 'shape',
            shape: 'rounded',
            x: 56,
            y: 172,
            w: 266,
            h: 276,
            rotation: 0,
            z: 3,
            style: { fill: '#F8FAFC', stroke: '#E2E8F0', strokeWidth: 1, radius: 12 },
          },
          {
            id: 'sa_prob_t1',
            type: 'text',
            x: 80,
            y: 204,
            w: 218,
            h: 210,
            rotation: 0,
            z: 4,
            text: '62%\n\nOf teams lose edits or stall workflows when working offline or on flaky links.',
            style: { fontFamily: 'DM Sans', fontSize: 18, color: '#334155', lineHeight: 1.5, padding: 4 },
          },
          {
            id: 'sa_prob_c2',
            type: 'shape',
            shape: 'rounded',
            x: 347,
            y: 172,
            w: 266,
            h: 276,
            rotation: 0,
            z: 5,
            style: { fill: '#F8FAFC', stroke: '#E2E8F0', strokeWidth: 1, radius: 12 },
          },
          {
            id: 'sa_prob_t2',
            type: 'text',
            x: 371,
            y: 204,
            w: 218,
            h: 210,
            rotation: 0,
            z: 6,
            text: '3× Stack\n\nSeparate sync models, permissions, and comment systems across Docs, Sheets & Slides.',
            style: { fontFamily: 'DM Sans', fontSize: 18, color: '#334155', lineHeight: 1.5, padding: 4 },
          },
          {
            id: 'sa_prob_c3',
            type: 'shape',
            shape: 'rounded',
            x: 638,
            y: 172,
            w: 266,
            h: 276,
            rotation: 0,
            z: 7,
            style: { fill: '#F8FAFC', stroke: '#E2E8F0', strokeWidth: 1, radius: 12 },
          },
          {
            id: 'sa_prob_t3',
            type: 'text',
            x: 662,
            y: 204,
            w: 218,
            h: 210,
            rotation: 0,
            z: 8,
            text: 'Format Lock\n\nExporting cleanly to .docx, .xlsx, .pptx, and PDF breaks layout every week.',
            style: { fontFamily: 'DM Sans', fontSize: 18, color: '#334155', lineHeight: 1.5, padding: 4 },
          },
        ],
      },
      {
        id: 'sa_solution',
        background: '#FFFFFF',
        notes: 'Show how one unified CRDT architecture delivers speed, offline parity, and clean export across all three editors.',
        elements: [
          {
            id: 'sa_sol_eyebrow',
            type: 'text',
            x: 56,
            y: 44,
            w: 300,
            h: 24,
            rotation: 0,
            z: 1,
            text: '02  ·  THE SOLUTION',
            style: { fontFamily: 'DM Sans', fontSize: 12, fontWeight: 'bold', color: '#1A73E8', padding: 2 },
          },
          {
            id: 'sa_sol_title',
            type: 'text',
            x: 56,
            y: 72,
            w: 440,
            h: 96,
            rotation: 0,
            z: 2,
            text: 'One real-time core.\nThree fast editors.',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 34, fontWeight: 'bold', color: '#0F172A', lineHeight: 1.18, padding: 4 },
          },
          {
            id: 'sa_sol_body',
            type: 'text',
            x: 56,
            y: 196,
            w: 420,
            h: 260,
            rotation: 0,
            z: 3,
            text: '• Shared Yjs CRDT engine with instant IndexedDB persistence\n\n• Native-grade Docs, virtualized Sheets formula grid & 16:9 Slides\n\n• Fine-grained role enforcement on every sync message\n\n• Clean export to .docx, .xlsx, .pptx, CSV, SVG & PDF',
            style: { fontFamily: 'DM Sans', fontSize: 17, color: '#334155', lineHeight: 1.55, padding: 4 },
          },
          {
            id: 'sa_sol_img',
            type: 'image',
            x: 516,
            y: 88,
            w: 392,
            h: 364,
            rotation: 0,
            z: 4,
            src: '/src/assets/images/slide_product_tablet_1797803908906.jpg',
            style: { radius: 12 },
          },
        ],
      },
      {
        id: 'sa_traction',
        background: '#0F172A',
        notes: 'Emphasize organic expansion inside engineering and operations teams plus net dollar retention.',
        elements: [
          {
            id: 'sa_tr_eyebrow',
            type: 'text',
            x: 56,
            y: 44,
            w: 300,
            h: 24,
            rotation: 0,
            z: 1,
            text: '03  ·  TRACTION',
            style: { fontFamily: 'DM Sans', fontSize: 12, fontWeight: 'bold', color: '#38BDF8', padding: 2 },
          },
          {
            id: 'sa_tr_title',
            type: 'text',
            x: 56,
            y: 72,
            w: 840,
            h: 64,
            rotation: 0,
            z: 2,
            text: '3.4× ARR growth over the past 12 months',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 34, fontWeight: 'bold', color: '#FFFFFF', padding: 4 },
          },
          {
            id: 'sa_tr_box1',
            type: 'shape',
            shape: 'rounded',
            x: 56,
            y: 178,
            w: 266,
            h: 230,
            rotation: 0,
            z: 3,
            style: { fill: '#1E293B', radius: 12 },
          },
          {
            id: 'sa_tr_m1',
            type: 'text',
            x: 80,
            y: 212,
            w: 218,
            h: 160,
            rotation: 0,
            z: 4,
            text: '$4.2M\n\nAnnual Recurring Revenue\nUp from $1.2M YoY',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 20, fontWeight: 'bold', color: '#F8FAFC', lineHeight: 1.5, padding: 4 },
          },
          {
            id: 'sa_tr_box2',
            type: 'shape',
            shape: 'rounded',
            x: 347,
            y: 178,
            w: 266,
            h: 230,
            rotation: 0,
            z: 5,
            style: { fill: '#1E293B', radius: 12 },
          },
          {
            id: 'sa_tr_m2',
            type: 'text',
            x: 371,
            y: 212,
            w: 218,
            h: 160,
            rotation: 0,
            z: 6,
            text: '134%\n\nNet Dollar Retention\nAcross enterprise accounts',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 20, fontWeight: 'bold', color: '#38BDF8', lineHeight: 1.5, padding: 4 },
          },
          {
            id: 'sa_tr_box3',
            type: 'shape',
            shape: 'rounded',
            x: 638,
            y: 178,
            w: 266,
            h: 230,
            rotation: 0,
            z: 7,
            style: { fill: '#1E293B', radius: 12 },
          },
          {
            id: 'sa_tr_m3',
            type: 'text',
            x: 662,
            y: 212,
            w: 218,
            h: 160,
            rotation: 0,
            z: 8,
            text: '180k\n\nWeekly Active Editors\n84% gross margin',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 20, fontWeight: 'bold', color: '#34D399', lineHeight: 1.5, padding: 4 },
          },
        ],
      },
      {
        id: 'sa_model',
        background: '#FFFFFF',
        notes: 'Break down the seat-based pricing tiers and enterprise expansion motion.',
        elements: [
          {
            id: 'sa_mod_eyebrow',
            type: 'text',
            x: 56,
            y: 44,
            w: 300,
            h: 24,
            rotation: 0,
            z: 1,
            text: '04  ·  BUSINESS MODEL',
            style: { fontFamily: 'DM Sans', fontSize: 12, fontWeight: 'bold', color: '#0F9D58', padding: 2 },
          },
          {
            id: 'sa_mod_title',
            type: 'text',
            x: 56,
            y: 72,
            w: 840,
            h: 64,
            rotation: 0,
            z: 2,
            text: 'Simple per-seat pricing with land-and-expand',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 34, fontWeight: 'bold', color: '#0F172A', padding: 4 },
          },
          {
            id: 'sa_mod_tbl',
            type: 'table',
            x: 56,
            y: 174,
            w: 848,
            h: 264,
            rotation: 0,
            z: 3,
            tableData: [
              ['Tier', 'Price / seat', 'Included Capabilities', 'Target Customer'],
              ['Team', '$12 / mo', 'Unlimited Docs, Sheets & Slides + offline sync', '10–100 seat teams'],
              ['Business', '$22 / mo', 'Version snapshots, role sharing & SSO controls', 'Mid-market ops & eng'],
              ['Enterprise', 'Custom', 'Dedicated region, audit log & SLA guarantees', '500+ seat deployments'],
            ],
            style: { fontFamily: 'DM Sans', fontSize: 15, color: '#1E293B' },
          },
        ],
      },
      {
        id: 'sa_ask',
        background: '#112240',
        notes: 'Close clearly with capital allocation across engineering, GTM, and mobile shell launch.',
        elements: [
          {
            id: 'sa_ask_eyebrow',
            type: 'text',
            x: 72,
            y: 66,
            w: 360,
            h: 24,
            rotation: 0,
            z: 1,
            text: '05  ·  FUNDING ASK & ROADMAP',
            style: { fontFamily: 'DM Sans', fontSize: 12, fontWeight: 'bold', color: '#F59E0B', padding: 2 },
          },
          {
            id: 'sa_ask_title',
            type: 'text',
            x: 72,
            y: 100,
            w: 760,
            h: 82,
            rotation: 0,
            z: 2,
            text: 'Raising $18M Series A',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 48, fontWeight: 'bold', color: '#FFFFFF', padding: 4 },
          },
          {
            id: 'sa_ask_body',
            type: 'text',
            x: 72,
            y: 206,
            w: 810,
            h: 240,
            rotation: 0,
            z: 3,
            text: '55%  Engineering & Sync Core — Native Android shell, Rust CRDT worker & 1M-row Sheets engine\n\n30%  Go-To-Market — Mid-market outbound motion & enterprise migration tooling\n\n15%  Security & Compliance — SOC 2 Type II, regional data residency & partner integrations',
            style: { fontFamily: 'DM Sans', fontSize: 20, color: '#DCE7F7', lineHeight: 1.65, padding: 4 },
          },
        ],
      },
    ]);
    return;
  }

  if (templateId === 'slide-proposal') {
    const warm = SLIDE_THEMES[4];
    meta.set('themeId', warm.id);
    slidesArr.push([
      {
        id: 'prop_cover',
        background: warm.background,
        notes: 'Introduce the engagement scope, delivery window, and dedicated team.',
        elements: [
          {
            id: 'prop_bar',
            type: 'shape',
            shape: 'rect',
            x: 72,
            y: 152,
            w: 68,
            h: 5,
            rotation: 0,
            z: 1,
            style: { fill: warm.accent, radius: 2 },
          },
          {
            id: 'prop_title',
            type: 'text',
            x: 72,
            y: 180,
            w: 780,
            h: 120,
            rotation: 0,
            z: 2,
            text: 'Client Workspace\nRollout Proposal',
            style: { fontFamily: warm.headingFont, fontSize: 50, fontWeight: 'bold', color: warm.primary, lineHeight: 1.15, padding: 4 },
          },
          {
            id: 'prop_sub',
            type: 'text',
            x: 72,
            y: 326,
            w: 620,
            h: 52,
            rotation: 0,
            z: 3,
            text: 'Prepared for Acme Operations  ·  12-Week Implementation Plan',
            style: { fontFamily: warm.bodyFont, fontSize: 19, color: warm.muted, padding: 4 },
          },
        ],
      },
      {
        id: 'prop_summary',
        background: warm.background,
        notes: 'Align on desired outcomes before reviewing schedule and fees.',
        elements: createLayoutElements('title-body', warm).map((el, i) =>
          i === 0
            ? { ...el, text: 'Executive Summary & Goals' }
            : i === 2
              ? {
                  ...el,
                  text: '• Migrate 420 active docs, financial models, and decks with zero downtime\n• Standardize team permissions and offline workflows across mobile & web\n• Establish automated weekly PDF, .xlsx, and .pptx stakeholder exports\n• Deliver live role-based onboarding workshops for every department',
                }
              : el
        ),
      },
      {
        id: 'prop_scope',
        background: warm.background,
        notes: 'Clarify what is delivered in Phase 1 versus Phase 2.',
        elements: createLayoutElements('two-col', warm).map((el, i) =>
          i === 0
            ? { ...el, text: 'Scope & Delivery Timeline' }
            : i === 2
              ? {
                  ...el,
                  text: 'Phase 1 · Weeks 1–6\n\nDiscovery audit, file migration mapping, role setup, and pilot rollout with Product & Finance leads.',
                }
              : i === 4
                ? {
                    ...el,
                    text: 'Phase 2 · Weeks 7–12\n\nCompany-wide launch, template gallery setup, export automation, and executive adoption review.',
                  }
                : el
        ),
      },
      {
        id: 'prop_invest',
        background: warm.background,
        notes: 'Confirm investment schedule and kick-off approval date.',
        elements: [
          {
            id: 'prop_inv_title',
            type: 'text',
            x: 56,
            y: 44,
            w: 848,
            h: 60,
            rotation: 0,
            z: 1,
            text: 'Investment & Next Steps',
            style: { fontFamily: warm.headingFont, fontSize: 34, fontWeight: 'bold', color: warm.primary, padding: 6 },
          },
          {
            id: 'prop_inv_tbl',
            type: 'table',
            x: 56,
            y: 136,
            w: 848,
            h: 224,
            rotation: 0,
            z: 2,
            tableData: [
              ['Workstream', 'Timeline', 'Fee'],
              ['Discovery & Migration Blueprint', 'Weeks 1–3', '$14,000'],
              ['Workspace Setup & Template Library', 'Weeks 4–8', '$28,000'],
              ['Training, Launch & 30-Day Support', 'Weeks 9–12', '$12,000'],
            ],
            style: { fontFamily: warm.bodyFont, fontSize: 16, color: warm.text },
          },
          {
            id: 'prop_inv_next',
            type: 'text',
            x: 56,
            y: 396,
            w: 848,
            h: 64,
            rotation: 0,
            z: 3,
            text: 'Next step: Confirm kickoff date by Friday to lock the Phase 1 engineering team and reserve the pilot workshop window.',
            style: { fontFamily: warm.bodyFont, fontSize: 18, color: warm.secondary, lineHeight: 1.5, padding: 4 },
          },
        ],
      },
    ]);
    return;
  }

  if (templateId === 'slide-roadmap') {
    const modern = SLIDE_THEMES[0];
    meta.set('themeId', modern.id);
    slidesArr.push([
      {
        id: 'rm_cover',
        background: '#0F172A',
        notes: 'Frame the release objective, customer value, and target general availability date.',
        elements: [
          {
            id: 'rm_cov_img',
            type: 'image',
            x: 520,
            y: 0,
            w: 440,
            h: 540,
            rotation: 0,
            z: 0,
            src: '/src/assets/images/slide_product_tablet_1797803908906.jpg',
            style: { opacity: 0.72 },
          },
          {
            id: 'rm_cov_scrim',
            type: 'shape',
            shape: 'rect',
            x: 0,
            y: 0,
            w: 580,
            h: 540,
            rotation: 0,
            z: 1,
            style: { fill: '#0F172A', opacity: 0.96 },
          },
          {
            id: 'rm_cov_bar',
            type: 'shape',
            shape: 'rounded',
            x: 64,
            y: 120,
            w: 64,
            h: 6,
            rotation: 0,
            z: 2,
            style: { fill: '#EA580C', radius: 3 },
          },
          {
            id: 'rm_cov_title',
            type: 'text',
            x: 64,
            y: 150,
            w: 460,
            h: 168,
            rotation: 0,
            z: 3,
            text: 'Product Launch\nRoadmap 2027',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 48, fontWeight: 'bold', color: '#FFFFFF', lineHeight: 1.12, padding: 4 },
          },
          {
            id: 'rm_cov_sub',
            type: 'text',
            x: 64,
            y: 344,
            w: 440,
            h: 68,
            rotation: 0,
            z: 3,
            text: 'Milestones, ownership, and readiness criteria\nProduct & Engineering · December 2026',
            style: { fontFamily: 'DM Sans', fontSize: 18, color: '#CBD5E1', lineHeight: 1.5, padding: 4 },
          },
        ],
      },
      {
        id: 'rm_timeline',
        background: '#FFFFFF',
        notes: 'Highlight critical path dependencies between Q1 beta and Q3 general availability.',
        elements: [
          {
            id: 'rm_tl_title',
            type: 'text',
            x: 56,
            y: 44,
            w: 840,
            h: 56,
            rotation: 0,
            z: 1,
            text: 'Four-phase release timeline',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 34, fontWeight: 'bold', color: '#0F172A', padding: 4 },
          },
          {
            id: 'rm_tl_line',
            type: 'line',
            x: 72,
            y: 230,
            w: 816,
            h: 4,
            rotation: 0,
            z: 1,
            style: { stroke: '#CBD5E1', strokeWidth: 3 },
          },
          {
            id: 'rm_tl_q1',
            type: 'shape',
            shape: 'rounded',
            x: 56,
            y: 144,
            w: 196,
            h: 224,
            rotation: 0,
            z: 2,
            style: { fill: '#EDF2FA', radius: 14, stroke: '#0B57D0', strokeWidth: 1 },
          },
          {
            id: 'rm_tl_q1_t',
            type: 'text',
            x: 74,
            y: 164,
            w: 160,
            h: 180,
            rotation: 0,
            z: 3,
            text: 'Q1 · Alpha\n\n• Core CRDT sync\n• Internal dogfood\n• Export security',
            style: { fontFamily: 'DM Sans', fontSize: 16, color: '#1E293B', lineHeight: 1.5 },
          },
          {
            id: 'rm_tl_q2',
            type: 'shape',
            shape: 'rounded',
            x: 274,
            y: 144,
            w: 196,
            h: 224,
            rotation: 0,
            z: 2,
            style: { fill: '#EDF4EE', radius: 14, stroke: '#137333', strokeWidth: 1 },
          },
          {
            id: 'rm_tl_q2_t',
            type: 'text',
            x: 292,
            y: 164,
            w: 160,
            h: 180,
            rotation: 0,
            z: 3,
            text: 'Q2 · Closed Beta\n\n• 50 design teams\n• Android companion\n• Perf benchmarks',
            style: { fontFamily: 'DM Sans', fontSize: 16, color: '#1E293B', lineHeight: 1.5 },
          },
          {
            id: 'rm_tl_q3',
            type: 'shape',
            shape: 'rounded',
            x: 492,
            y: 144,
            w: 196,
            h: 224,
            rotation: 0,
            z: 2,
            style: { fill: '#FEEFC3', radius: 14, stroke: '#C2591A', strokeWidth: 1 },
          },
          {
            id: 'rm_tl_q3_t',
            type: 'text',
            x: 510,
            y: 164,
            w: 160,
            h: 180,
            rotation: 0,
            z: 3,
            text: 'Q3 · Public Launch\n\n• Self-serve onboarding\n• Multi-format export\n• Launch webinar',
            style: { fontFamily: 'DM Sans', fontSize: 16, color: '#1E293B', lineHeight: 1.5 },
          },
          {
            id: 'rm_tl_q4',
            type: 'shape',
            shape: 'rounded',
            x: 710,
            y: 144,
            w: 196,
            h: 224,
            rotation: 0,
            z: 2,
            style: { fill: '#F8FAFC', radius: 14, stroke: '#64748B', strokeWidth: 1 },
          },
          {
            id: 'rm_tl_q4_t',
            type: 'text',
            x: 728,
            y: 164,
            w: 160,
            h: 180,
            rotation: 0,
            z: 3,
            text: 'Q4 · Scale\n\n• Enterprise SSO\n• Audit exports\n• Regional clusters',
            style: { fontFamily: 'DM Sans', fontSize: 16, color: '#1E293B', lineHeight: 1.5 },
          },
        ],
      },
      {
        id: 'rm_owners',
        background: '#F8FAFC',
        notes: 'Confirm DRI sign-off before locking launch communications.',
        elements: [
          {
            id: 'rm_ow_title',
            type: 'text',
            x: 56,
            y: 44,
            w: 840,
            h: 56,
            rotation: 0,
            z: 1,
            text: 'Workstream ownership',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 34, fontWeight: 'bold', color: '#0F172A', padding: 4 },
          },
          {
            id: 'rm_ow_table',
            type: 'table',
            x: 56,
            y: 132,
            w: 848,
            h: 290,
            rotation: 0,
            z: 2,
            tableData: [
              ['Workstream', 'Owner', 'Target Date', 'Key Deliverable'],
              ['Core Sync & Storage', 'Paul Rheinert', 'Feb 15', 'Snapshot compaction & offline merge'],
              ['Design & Accessibility', 'Maya Chen', 'Mar 08', 'WCAG AA audit & mobile sheets'],
              ['Go-to-Market', 'Devon Brooks', 'Apr 22', 'Customer stories & pricing brief'],
              ['Launch Ops & Support', 'Samira Patel', 'May 10', 'Runbook, docs & status alerts'],
            ],
            style: { fontFamily: 'DM Sans', fontSize: 16, color: '#0F172A' },
          },
        ],
      },
      {
        id: 'rm_ready',
        background: '#FFFFFF',
        notes: 'Review go/no-go criteria one week prior to launch day.',
        elements: [
          {
            id: 'rm_rd_title',
            type: 'text',
            x: 56,
            y: 44,
            w: 840,
            h: 56,
            rotation: 0,
            z: 1,
            text: 'Launch readiness criteria',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 34, fontWeight: 'bold', color: '#0F172A', padding: 4 },
          },
          {
            id: 'rm_rd_body',
            type: 'text',
            x: 56,
            y: 136,
            w: 840,
            h: 300,
            rotation: 0,
            z: 2,
            text: '1. Reliability — 99.98% WebSocket sync success across beta cohorts\n\n2. Performance — Cold document open under 350 ms on mid-range mobile\n\n3. Security — Zero critical findings on role checks and export sanitizers\n\n4. Enablement — Help center guides, release notes, and onboarding templates live',
            style: { fontFamily: 'DM Sans', fontSize: 20, color: '#334155', lineHeight: 1.55, padding: 4 },
          },
        ],
      },
    ]);
    return;
  }

  // Default: rich 5-slide editorial deck with generated images
  slidesArr.push([
    {
      id: 'sl_cover',
      background: '#0F172A',
      notes: 'Introduce Workdesk as a unified collaborative suite built on one real-time CRDT core.',
      elements: [
        {
          id: 'el_cover_img',
          type: 'image',
          x: 0,
          y: 0,
          w: 960,
          h: 540,
          rotation: 0,
          z: 0,
          src: '/src/assets/images/slide_cover_architecture_1797803909540.jpg',
          style: { opacity: 0.34 },
        },
        {
          id: 'el_cover_bar',
          type: 'shape',
          shape: 'rect',
          x: 72,
          y: 162,
          w: 64,
          h: 5,
          rotation: 0,
          z: 1,
          style: { fill: '#38BDF8', radius: 2 },
        },
        {
          id: 'el_cover_title',
          type: 'text',
          x: 72,
          y: 186,
          w: 760,
          h: 120,
          rotation: 0,
          z: 2,
          text: 'Workdesk Architecture\nDocs, Sheets & Slides',
          style: {
            fontFamily: 'Plus Jakarta Sans',
            fontSize: 48,
            fontWeight: 'bold',
            color: '#FFFFFF',
            textAlign: 'left',
            lineHeight: 1.15,
            padding: 4,
          },
        },
        {
          id: 'el_cover_sub',
          type: 'text',
          x: 72,
          y: 332,
          w: 580,
          h: 56,
          rotation: 0,
          z: 3,
          text: 'One real-time CRDT core. Offline-first sync. Multi-format export.\nDecember 2026  ·  Paul Rheinert',
          style: {
            fontFamily: 'DM Sans',
            fontSize: 18,
            color: '#E2E8F0',
            textAlign: 'left',
            lineHeight: 1.5,
            padding: 4,
          },
        },
      ],
    },
    {
      id: 'sl_core',
      background: '#FFFFFF',
      notes: 'Walk through the shared Yjs architecture powering all three editors identically.',
      elements: [
        {
          id: 'el_core_title',
          type: 'text',
          x: 56,
          y: 44,
          w: 500,
          h: 64,
          rotation: 0,
          z: 1,
          text: 'Shared real-time core',
          style: { fontFamily: 'Plus Jakarta Sans', fontSize: 34, fontWeight: 'bold', color: '#0F172A', padding: 4 },
        },
        {
          id: 'el_core_body',
          type: 'text',
          x: 56,
          y: 126,
          w: 440,
          h: 330,
          rotation: 0,
          z: 2,
          text: 'Every document, spreadsheet, and deck persists as a single conflict-free Y.Doc.\n\n• Incremental binary updates over WebSockets\n• Live cursors and active collaborator avatars\n• Role checks enforced on every sync message\n• IndexedDB storage for instant offline edits',
          style: { fontFamily: 'DM Sans', fontSize: 18, color: '#334155', lineHeight: 1.65, padding: 4 },
        },
        {
          id: 'el_core_img',
          type: 'image',
          x: 528,
          y: 96,
          w: 376,
          h: 336,
          rotation: 0,
          z: 3,
          src: '/src/assets/images/slide_product_tablet_1797803908906.jpg',
          style: { radius: 10 },
        },
      ],
    },
    {
      id: 'sl_pillars',
      background: '#F6F8FA',
      notes: 'Compare the three specialized editors layered on top of the shared core.',
      elements: [
        {
          id: 'el_p_title',
          type: 'text',
          x: 56,
          y: 44,
          w: 848,
          h: 58,
          rotation: 0,
          z: 1,
          text: 'Three focused editors, zero duplication',
          style: { fontFamily: 'Plus Jakarta Sans', fontSize: 32, fontWeight: 'bold', color: '#0F172A', padding: 4 },
        },
        {
          id: 'el_p_card1',
          type: 'shape',
          shape: 'rounded',
          x: 56,
          y: 136,
          w: 264,
          h: 328,
          rotation: 0,
          z: 2,
          style: { fill: '#FFFFFF', stroke: '#E2E8F0', strokeWidth: 1, radius: 10 },
        },
        {
          id: 'el_p_t1',
          type: 'text',
          x: 80,
          y: 164,
          w: 216,
          h: 270,
          rotation: 0,
          z: 3,
          text: 'Docs\n\nRich blocks, tables, task lists, outline navigation, suggestion mode, anchored comments, and .docx / Markdown / PDF export.',
          style: { fontFamily: 'DM Sans', fontSize: 17, color: '#334155', lineHeight: 1.55, padding: 4 },
        },
        {
          id: 'el_p_card2',
          type: 'shape',
          shape: 'rounded',
          x: 348,
          y: 136,
          w: 264,
          h: 328,
          rotation: 0,
          z: 2,
          style: { fill: '#FFFFFF', stroke: '#E2E8F0', strokeWidth: 1, radius: 10 },
        },
        {
          id: 'el_p_t2',
          type: 'text',
          x: 372,
          y: 164,
          w: 216,
          h: 270,
          rotation: 0,
          z: 3,
          text: 'Sheets\n\nVirtualized formula grid, 50+ spreadsheet functions, live SVG charts, conditional formatting, and safe CSV / .xlsx export.',
          style: { fontFamily: 'DM Sans', fontSize: 17, color: '#334155', lineHeight: 1.55, padding: 4 },
        },
        {
          id: 'el_p_card3',
          type: 'shape',
          shape: 'rounded',
          x: 640,
          y: 136,
          w: 264,
          h: 328,
          rotation: 0,
          z: 2,
          style: { fill: '#FFFFFF', stroke: '#E2E8F0', strokeWidth: 1, radius: 10 },
        },
        {
          id: 'el_p_t3',
          type: 'text',
          x: 664,
          y: 164,
          w: 216,
          h: 270,
          rotation: 0,
          z: 3,
          text: 'Slides\n\n16:9 canvas with snapping guides, rotate/resize handles, speaker notes, presenter view, and .pptx / SVG / PDF export.',
          style: { fontFamily: 'DM Sans', fontSize: 17, color: '#334155', lineHeight: 1.55, padding: 4 },
        },
      ],
    },
    {
      id: 'sl_offline',
      background: '#FFFFFF',
      notes: 'Emphasize offline resilience and crash recovery.',
      elements: [
        {
          id: 'el_off_title',
          type: 'text',
          x: 56,
          y: 44,
          w: 848,
          h: 60,
          rotation: 0,
          z: 1,
          text: 'Offline-first persistence & compaction',
          style: { fontFamily: 'Plus Jakarta Sans', fontSize: 32, fontWeight: 'bold', color: '#0F172A', padding: 4 },
        },
        {
          id: 'el_off_line',
          type: 'line',
          x: 56,
          y: 112,
          w: 848,
          h: 4,
          rotation: 0,
          z: 2,
          style: { stroke: '#E2E8F0', strokeWidth: 2 },
        },
        {
          id: 'el_off_body',
          type: 'text',
          x: 56,
          y: 146,
          w: 848,
          h: 320,
          rotation: 0,
          z: 3,
          text: '1. Every edit appends a small binary CRDT update locally in IndexedDB.\n\n2. Connected clients sync delta frames through /ws/docs/:id.\n\n3. After 200 updates or 5 idle minutes, the server compacts updates into snapshots.\n\n4. Named versions remain restorable at any point without losing current work.',
          style: { fontFamily: 'DM Sans', fontSize: 20, color: '#334155', lineHeight: 1.65, padding: 6 },
        },
      ],
    },
    {
      id: 'sl_next',
      background: '#112240',
      notes: 'Close with next steps and invite Q&A.',
      elements: [
        {
          id: 'el_end_bar',
          type: 'shape',
          shape: 'rect',
          x: 72,
          y: 196,
          w: 56,
          h: 5,
          rotation: 0,
          z: 1,
          style: { fill: '#F59E0B', radius: 2 },
        },
        {
          id: 'el_end_title',
          type: 'text',
          x: 72,
          y: 222,
          w: 800,
          h: 100,
          rotation: 0,
          z: 2,
          text: 'Ready for live collaboration',
          style: { fontFamily: 'Plus Jakarta Sans', fontSize: 44, fontWeight: 'bold', color: '#FFFFFF', padding: 4 },
        },
        {
          id: 'el_end_sub',
          type: 'text',
          x: 72,
          y: 310,
          w: 640,
          h: 64,
          rotation: 0,
          z: 3,
          text: 'Open a second browser window on any file URL to see cursors and edits merge live.',
          style: { fontFamily: 'DM Sans', fontSize: 20, color: '#CBD5E1', lineHeight: 1.5, padding: 4 },
        },
      ],
    },
  ]);
}

export class WorkspaceStore {
  private db: PersistedDatabase;
  private liveDocs = new Map<string, Y.Doc>();
  private idleTimers = new Map<string, NodeJS.Timeout>();
  private persistTimer: NodeJS.Timeout | null = null;
  private readonly dataDir: string;
  private readonly storePath: string;

  constructor(options: WorkspaceStoreOptions = {}) {
    this.dataDir = path.resolve(options.dataDir ?? process.env.DATA_DIR ?? path.join(process.cwd(), 'data'));
    this.storePath = options.storePath
      ? path.resolve(options.storePath)
      : process.env.WORKSPACE_STORE_PATH
        ? path.resolve(process.env.WORKSPACE_STORE_PATH)
        : path.join(this.dataDir, 'workspace-store.json');
    ensureDir(path.dirname(this.storePath));
    this.db = this.loadFromDisk();
    if (Object.keys(this.db.doc_meta).length === 0) {
      this.seedInitialWorkspace();
    }
  }

  getStorePath(): string {
    return this.storePath;
  }

  private loadFromDisk(): PersistedDatabase {
    try {
      if (fs.existsSync(this.storePath)) {
        const raw = fs.readFileSync(this.storePath, 'utf8');
        const parsed = JSON.parse(raw) as PersistedDatabase;
        return {
          ...DEFAULT_DB,
          ...parsed,
          doc_meta: parsed.doc_meta ?? {},
          doc_update: Array.isArray(parsed.doc_update) ? parsed.doc_update : [],
          doc_snapshot: Array.isArray(parsed.doc_snapshot) ? parsed.doc_snapshot : [],
          comment_thread: parsed.comment_thread ?? {},
          form_definition: parsed.form_definition ?? {},
          form_response: parsed.form_response ?? {},
        };
      }
    } catch (err) {
      console.error('Failed to load workspace store, starting fresh:', err);
    }
    return structuredClone(DEFAULT_DB);
  }

  private schedulePersist() {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.flushToDisk();
    }, 150);
  }

  flushToDisk() {
    try {
      ensureDir(path.dirname(this.storePath));
      const tmp = `${this.storePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.db));
      fs.renameSync(tmp, this.storePath);
    } catch (err) {
      console.error('Failed to persist workspace store:', err);
    }
  }

  private seedInitialWorkspace() {
    const brief = this.createDoc({
      id: 'q4-architecture-brief',
      kind: 'doc',
      title: 'Q4 Platform Architecture Brief',
      ownerName: 'Paul Rheinert',
      ownerEmail: 'paul@workdesk.app',
      templateId: 'doc-brief',
      starred: true,
    });
    this.createCommentThread({
      docId: brief.id,
      anchorText: 'Unify document editing, formula spreadsheets, and presentation canvases',
      authorName: 'Maya Chen',
      authorEmail: 'maya@workdesk.app',
      authorColor: '#0F9D58',
      body: 'Confirming we want the shared editor chrome across all three tools, including version history.',
    });

    this.createDoc({
      id: 'q4-quarterly-budget',
      kind: 'sheet',
      title: 'Q4 Budget & Variance',
      ownerName: 'Paul Rheinert',
      ownerEmail: 'paul@workdesk.app',
      templateId: 'sheet-budget',
      starred: true,
    });

    this.createDoc({
      id: 'workdesk-overview-deck',
      kind: 'slide',
      title: 'Workdesk Architecture Deck',
      ownerName: 'Paul Rheinert',
      ownerEmail: 'paul@workdesk.app',
      templateId: 'slide-pitch',
      starred: false,
    });

    this.createDoc({
      id: 'weekly-product-sync',
      kind: 'doc',
      title: 'Weekly Product Sync Notes',
      ownerName: 'Maya Chen',
      ownerEmail: 'maya@workdesk.app',
      templateId: 'doc-notes',
      starred: false,
      sharedWith: [
        { email: 'paul@workdesk.app', name: 'Paul Rheinert', role: 'editor', addedAt: Date.now() - 86400000 },
      ],
    });

    this.createDoc({
      id: 'sales-pipeline-tracker',
      kind: 'sheet',
      title: 'Enterprise Pipeline Tracker',
      ownerName: 'Devon Brooks',
      ownerEmail: 'devon@workdesk.app',
      templateId: 'sheet-sales',
      starred: false,
      sharedWith: [
        { email: 'paul@workdesk.app', name: 'Paul Rheinert', role: 'editor', addedAt: Date.now() - 172800000 },
      ],
    });

    const feedbackForm = this.createDoc({
      id: 'product-feedback-survey',
      kind: 'form',
      title: 'Product Feedback Survey',
      ownerName: 'Paul Rheinert',
      ownerEmail: 'paul@workdesk.app',
      templateId: 'form-feedback',
      starred: true,
    });
    const feedbackDef = this.getFormDefinition(feedbackForm.id);
    if (feedbackDef) {
      this.addFormResponse(feedbackForm.id, {
        id: 'resp_seed_1',
        formId: feedbackForm.id,
        submittedAt: Date.now() - 3600000 * 5,
        schemaVersion: feedbackDef.schemaVersion,
        schemaSnapshot: createSchemaSnapshot(feedbackDef),
        answers: {
          q_nps: '5',
          q_grid: { Docs: 'Great', Sheets: 'Great', Slides: 'Good', Forms: 'Great' },
          q_features: { Editing: ['Desktop', 'Mobile'], Sharing: ['Desktop'], Exporting: ['Desktop'] },
          q_improve: 'Keep adding fast keyboard shortcuts across the suite.',
        },
      });
      this.addFormResponse(feedbackForm.id, {
        id: 'resp_seed_2',
        formId: feedbackForm.id,
        submittedAt: Date.now() - 3600000 * 2,
        schemaVersion: feedbackDef.schemaVersion,
        schemaSnapshot: createSchemaSnapshot(feedbackDef),
        answers: {
          q_nps: '4',
          q_grid: { Docs: 'Good', Sheets: 'Great', Slides: 'Good', Forms: 'Good' },
          q_features: { Editing: ['Desktop'], Sharing: ['Desktop', 'Mobile'] },
          q_improve: 'Live Sheets syncing for form responses is super helpful.',
        },
      });
    }

    this.flushToDisk();
  }

  listDocs(): DocMeta[] {
    return Object.values(this.db.doc_meta)
      .map((meta) => {
        if (meta.kind === 'form') {
          const def = this.db.form_definition[meta.id];
          const responses = this.db.form_response[meta.id] ?? [];
          return {
            ...meta,
            responseCount: responses.length,
            linkedSheetId: def?.linkedSheetId ?? null,
          };
        }
        return meta;
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  getDocMeta(id: string): DocMeta | null {
    if (!isValidDocId(id)) return null;
    return this.db.doc_meta[id] ?? null;
  }

  getRoleForUser(docId: string, email: string): DocRole {
    const meta = this.getDocMeta(docId);
    if (!meta) return 'viewer';
    if (email && email.toLowerCase() === meta.ownerEmail.toLowerCase()) return 'owner';
    if (email) {
      const match = meta.sharedWith.find((p) => p.email.toLowerCase() === email.toLowerCase());
      if (match) return match.role;
    }
    // Default collaborative workspace access in demo mode allows editing unless explicitly restricted
    return 'editor';
  }

  createDoc(input: {
    id?: string;
    kind: DocKind;
    title: string;
    ownerName: string;
    ownerEmail: string;
    templateId?: string;
    starred?: boolean;
    sharedWith?: PermissionEntry[];
  }): DocMeta {
    const id = input.id && isValidDocId(input.id) ? input.id : `${input.kind}-${crypto.randomBytes(5).toString('hex')}`;
    const now = Date.now();
    const meta: DocMeta = {
      id,
      kind: input.kind,
      title: input.title.trim() || `Untitled ${input.kind}`,
      ownerEmail: input.ownerEmail || 'anonymous@workdesk.local',
      ownerName: input.ownerName || 'Anonymous',
      starred: Boolean(input.starred),
      trashed: false,
      sharedWith: input.sharedWith ?? [],
      createdAt: now,
      updatedAt: now,
      latestSnapshotId: null,
      updateCount: 0,
      schemaVersion: 1,
      templateId: input.templateId,
    };

    const ydoc = new Y.Doc();
    if (input.kind === 'doc') {
      const seedHtml = DOC_TEMPLATE_HTML[input.templateId ?? 'doc-blank'] ?? '<p></p>';
      ydoc.getMap('meta').set('seedHtml', seedHtml);
      ydoc.getMap('meta').set('hydrated', false);
    } else if (input.kind === 'sheet') {
      seedSheetWorkbook(ydoc, input.templateId ?? 'sheet-blank');
    } else if (input.kind === 'slide') {
      seedSlidesDeck(ydoc, input.templateId ?? 'slide-blank');
    } else if (input.kind === 'form') {
      const formDef = buildSeedFormDefinition(id, input.templateId ?? 'form-blank');
      this.db.form_definition[id] = formDef;
      this.db.form_response[id] = [];
      meta.responseCount = 0;
      meta.linkedSheetId = null;
    }

    this.db.doc_meta[id] = meta;
    this.liveDocs.set(id, ydoc);
    this.saveSnapshot(id, 'Initial version', meta.ownerName);
    this.schedulePersist();
    return meta;
  }

  updateDocMeta(id: string, patch: Partial<Pick<DocMeta, 'title' | 'starred' | 'trashed' | 'sharedWith'>>): DocMeta | null {
    const meta = this.getDocMeta(id);
    if (!meta) return null;
    if (patch.title !== undefined) meta.title = patch.title.trim() || meta.title;
    if (patch.starred !== undefined) meta.starred = Boolean(patch.starred);
    if (patch.trashed !== undefined) meta.trashed = Boolean(patch.trashed);
    if (patch.sharedWith !== undefined) meta.sharedWith = patch.sharedWith;
    meta.updatedAt = Date.now();
    this.schedulePersist();
    return meta;
  }

  deleteDocPermanent(id: string): boolean {
    if (!this.db.doc_meta[id]) return false;
    delete this.db.doc_meta[id];
    delete this.db.form_definition[id];
    delete this.db.form_response[id];
    this.db.doc_update = this.db.doc_update.filter((u) => u.docId !== id);
    this.db.doc_snapshot = this.db.doc_snapshot.filter((s) => s.docId !== id);
    for (const [tid, thread] of Object.entries(this.db.comment_thread)) {
      if (thread.docId === id) delete this.db.comment_thread[tid];
    }
    const existing = this.liveDocs.get(id);
    if (existing) {
      existing.destroy();
      this.liveDocs.delete(id);
    }
    const timer = this.idleTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.idleTimers.delete(id);
    }
    this.schedulePersist();
    return true;
  }

  duplicateDoc(id: string, actorName: string, actorEmail: string): DocMeta | null {
    const sourceMeta = this.getDocMeta(id);
    if (!sourceMeta) return null;
    const sourceDoc = this.getYDoc(id);
    const newId = `${sourceMeta.kind}-${crypto.randomBytes(5).toString('hex')}`;
    const now = Date.now();
    const copyMeta: DocMeta = {
      ...sourceMeta,
      id: newId,
      title: `Copy of ${sourceMeta.title}`,
      ownerName: actorName,
      ownerEmail: actorEmail,
      starred: false,
      trashed: false,
      sharedWith: [],
      createdAt: now,
      updatedAt: now,
      latestSnapshotId: null,
      updateCount: 0,
    };
    const copyDoc = new Y.Doc();
    Y.applyUpdate(copyDoc, Y.encodeStateAsUpdate(sourceDoc));
    if (sourceMeta.kind === 'form') {
      const srcDef = this.getFormDefinition(id);
      if (srcDef) {
        this.db.form_definition[newId] = {
          ...structuredClone(srcDef),
          docId: newId,
          linkedSheetId: null,
          updatedAt: now,
        };
        this.db.form_response[newId] = [];
        copyMeta.responseCount = 0;
        copyMeta.linkedSheetId = null;
      }
    }
    this.db.doc_meta[newId] = copyMeta;
    this.liveDocs.set(newId, copyDoc);
    this.saveSnapshot(newId, 'Duplicated version', actorName);
    this.schedulePersist();
    return copyMeta;
  }

  getYDoc(docId: string): Y.Doc {
    const existing = this.liveDocs.get(docId);
    if (existing) return existing;

    const ydoc = new Y.Doc();
    // Reconstruct from latest snapshot + subsequent updates
    const snapshots = this.db.doc_snapshot
      .filter((s) => s.docId === docId)
      .sort((a, b) => b.id - a.id);
    const latest = snapshots[0];
    let minUpdateId = 0;

    if (latest) {
      Y.applyUpdate(ydoc, decodeBase64(latest.stateB64));
      minUpdateId = latest.upToUpdateId;
    }

    const laterUpdates = this.db.doc_update
      .filter((u) => u.docId === docId && u.id > minUpdateId)
      .sort((a, b) => a.id - b.id);

    for (const upd of laterUpdates) {
      Y.applyUpdate(ydoc, decodeBase64(upd.updateB64));
    }

    this.liveDocs.set(docId, ydoc);
    return ydoc;
  }

  appendUpdate(docId: string, update: Uint8Array, actor: string) {
    const meta = this.getDocMeta(docId);
    if (!meta) return;

    const updateId = this.db.nextUpdateId++;
    this.db.doc_update.push({
      id: updateId,
      docId,
      updateB64: encodeBase64(update),
      actor,
      ts: Date.now(),
    });
    meta.updateCount += 1;
    meta.updatedAt = Date.now();

    // Compact after 200 updates
    if (meta.updateCount >= COMPACT_UPDATE_THRESHOLD) {
      this.saveSnapshot(docId, null, actor);
      meta.updateCount = 0;
    } else {
      // Or compact after 5 idle minutes
      const prev = this.idleTimers.get(docId);
      if (prev) clearTimeout(prev);
        this.idleTimers.set(
          docId,
          setTimeout(() => {
            this.idleTimers.delete(docId);
            this.saveSnapshot(docId, null, 'Auto-save');
            const m = this.getDocMeta(docId);
            if (m) m.updateCount = 0;
          }, 5 * 60 * 1000).unref(),
        );
    }

    this.schedulePersist();
  }

  saveSnapshot(docId: string, name: string | null, createdBy: string): DocSnapshot | null {
    const meta = this.getDocMeta(docId);
    if (!meta) return null;
    const ydoc = this.getYDoc(docId);
    const state = Y.encodeStateAsUpdate(ydoc);
    const upToUpdateId = this.db.nextUpdateId - 1;
    const snapId = this.db.nextSnapshotId++;

    const snap: StoredSnapshot = {
      id: snapId,
      docId,
      stateB64: encodeBase64(state),
      upToUpdateId,
      ts: Date.now(),
      name,
      createdBy,
      sizeBytes: state.byteLength,
    };

    this.db.doc_snapshot.push(snap);
    meta.latestSnapshotId = snapId;
    meta.updatedAt = Date.now();

    // Keep all named versions; trim oldest unnamed snapshots past limit
    const unnamed = this.db.doc_snapshot
      .filter((s) => s.docId === docId && !s.name)
      .sort((a, b) => a.id - b.id);
    if (unnamed.length > MAX_SNAPSHOTS_PER_DOC) {
      const toDrop = new Set(unnamed.slice(0, unnamed.length - MAX_SNAPSHOTS_PER_DOC).map((s) => s.id));
      this.db.doc_snapshot = this.db.doc_snapshot.filter((s) => !toDrop.has(s.id));
    }

    // Prune compacted raw updates older than latest snapshot
    this.db.doc_update = this.db.doc_update.filter((u) => !(u.docId === docId && u.id <= upToUpdateId));

    this.schedulePersist();
    const { stateB64: _omit, ...publicSnap } = snap;
    return publicSnap;
  }

  listSnapshots(docId: string): DocSnapshot[] {
    return this.db.doc_snapshot
      .filter((s) => s.docId === docId)
      .sort((a, b) => b.ts - a.ts)
      .map(({ stateB64: _omit, ...rest }) => rest);
  }

  restoreSnapshot(docId: string, snapshotId: number, actor: string): { ok: boolean; stateB64?: string } {
    const snap = this.db.doc_snapshot.find((s) => s.docId === docId && s.id === snapshotId);
    if (!snap) return { ok: false };
    const state = decodeBase64(snap.stateB64);

    // Return a fresh Y.Doc merged state as a new version so connected clients reconcile cleanly
    const live = this.getYDoc(docId);
    const restoredDoc = new Y.Doc();
    Y.applyUpdate(restoredDoc, state);

    // Replace live content collections with snapshot content cleanly inside one transaction
    const meta = this.getDocMeta(docId);
    live.transact(() => {
      if (meta?.kind === 'sheet') {
        const dstSheets = live.getArray<SheetMeta>('sheets');
        dstSheets.delete(0, dstSheets.length);
        dstSheets.push(restoredDoc.getArray<SheetMeta>('sheets').toArray());
        const dstCharts = live.getArray<SheetChart>('charts');
        dstCharts.delete(0, dstCharts.length);
        dstCharts.push(restoredDoc.getArray<SheetChart>('charts').toArray());
        const dstCells = live.getMap<Y.Map<unknown>>('cells');
        const srcCells = restoredDoc.getMap<Y.Map<unknown>>('cells');
        for (const k of Array.from(dstCells.keys())) dstCells.delete(k);
        srcCells.forEach((srcMap, sid) => {
          const clone = new Y.Map<unknown>();
          srcMap.forEach((val, key) => clone.set(key, val));
          dstCells.set(sid, clone);
        });
      } else if (meta?.kind === 'slide') {
        const dstSlides = live.getArray<SlidePage>('slides');
        dstSlides.delete(0, dstSlides.length);
        dstSlides.push(restoredDoc.getArray<SlidePage>('slides').toArray());
        const dstMeta = live.getMap('meta');
        const srcMeta = restoredDoc.getMap('meta');
        srcMeta.forEach((v, k) => dstMeta.set(k, v));
      } else {
        // For Docs, store restored state snapshot update
        Y.applyUpdate(live, state);
      }
    }, 'restore-snapshot');

    restoredDoc.destroy();
    this.saveSnapshot(docId, `Restored from ${snap.name || `v${snapshotId}`}`, actor);
    return { ok: true, stateB64: snap.stateB64 };
  }

  getSnapshotContent(docId: string, snapshotId: number): { kind: DocKind; preview: string } | null {
    const meta = this.getDocMeta(docId);
    const snap = this.db.doc_snapshot.find((s) => s.docId === docId && s.id === snapshotId);
    if (!meta || !snap) return null;
    const temp = new Y.Doc();
    Y.applyUpdate(temp, decodeBase64(snap.stateB64));
    let preview = '';
    if (meta.kind === 'doc') {
      const frag = temp.getXmlFragment('default');
      preview = frag.toString().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 320);
      if (!preview) {
        const seed = String(temp.getMap('meta').get('seedHtml') ?? '');
        preview = seed.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 320);
      }
    } else if (meta.kind === 'sheet') {
      const sheets = temp.getArray<SheetMeta>('sheets').toArray();
      const firstId = sheets[0]?.id ?? 's1';
      const cells = temp.getMap<Y.Map<unknown>>('cells').get(firstId);
      const count = cells ? cells.size : 0;
      preview = `${sheets.length} sheet(s) · ${count} populated cell(s) in ${sheets[0]?.name ?? 'Sheet1'}`;
    } else if (meta.kind === 'slide') {
      const slides = temp.getArray<SlidePage>('slides').toArray();
      preview = `${slides.length} slide(s) · Theme: ${String(temp.getMap('meta').get('themeId') ?? 'editorial-light')}`;
    }
    temp.destroy();
    return { kind: meta.kind, preview };
  }

  // --- Comments ---
  listComments(docId: string): CommentThread[] {
    return Object.values(this.db.comment_thread)
      .filter((t) => t.docId === docId)
      .sort((a, b) => b.ts - a.ts);
  }

  createCommentThread(input: {
    docId: string;
    anchorText: string;
    anchorRef?: string;
    authorName: string;
    authorEmail: string;
    authorColor: string;
    body: string;
  }): CommentThread | null {
    if (!this.getDocMeta(input.docId)) return null;
    const threadId = `th_${crypto.randomBytes(5).toString('hex')}`;
    const now = Date.now();
    const reply: CommentReply = {
      id: `c_${crypto.randomBytes(5).toString('hex')}`,
      threadId,
      authorName: input.authorName,
      authorEmail: input.authorEmail,
      authorColor: input.authorColor,
      body: input.body.trim(),
      ts: now,
    };
    const thread: CommentThread = {
      id: threadId,
      docId: input.docId,
      anchorText: input.anchorText.slice(0, 240),
      anchorRef: input.anchorRef,
      status: 'open',
      createdBy: input.authorName,
      createdByEmail: input.authorEmail,
      createdByColor: input.authorColor,
      ts: now,
      comments: [reply],
    };
    this.db.comment_thread[threadId] = thread;
    this.schedulePersist();
    return thread;
  }

  addCommentReply(threadId: string, input: { authorName: string; authorEmail: string; authorColor: string; body: string }): CommentThread | null {
    const thread = this.db.comment_thread[threadId];
    if (!thread) return null;
    thread.comments.push({
      id: `c_${crypto.randomBytes(5).toString('hex')}`,
      threadId,
      authorName: input.authorName,
      authorEmail: input.authorEmail,
      authorColor: input.authorColor,
      body: input.body.trim(),
      ts: Date.now(),
    });
    this.schedulePersist();
    return thread;
  }

  updateCommentStatus(threadId: string, status: 'open' | 'resolved'): CommentThread | null {
    const thread = this.db.comment_thread[threadId];
    if (!thread) return null;
    thread.status = status;
    this.schedulePersist();
    return thread;
  }

  // --- Forms ---
  getFormDefinition(docId: string): FormDefinition | null {
    const meta = this.getDocMeta(docId);
    if (!meta || meta.kind !== 'form') return null;
    if (!this.db.form_definition[docId]) {
      this.db.form_definition[docId] = buildSeedFormDefinition(docId, meta.templateId ?? 'form-blank');
      this.db.form_response[docId] = this.db.form_response[docId] ?? [];
      this.schedulePersist();
    }
    return this.db.form_definition[docId];
  }

  saveFormDefinition(docId: string, def: FormDefinition, title?: string): FormDefinition | null {
    const meta = this.getDocMeta(docId);
    if (!meta || meta.kind !== 'form') return null;
    const prev = this.db.form_definition[docId];
    const next: FormDefinition = {
      ...def,
      docId,
      schemaVersion: (prev?.schemaVersion ?? 0) + 1,
      linkedSheetId: prev?.linkedSheetId ?? def.linkedSheetId ?? null,
      updatedAt: Date.now(),
    };
    this.db.form_definition[docId] = next;
    if (typeof title === 'string' && title.trim()) {
      meta.title = title.trim().slice(0, 140);
    }
    meta.updatedAt = next.updatedAt;
    meta.linkedSheetId = next.linkedSheetId ?? null;
    meta.responseCount = (this.db.form_response[docId] ?? []).length;
    this.schedulePersist();
    return next;
  }

  listFormResponses(docId: string): FormResponse[] {
    return (this.db.form_response[docId] ?? []).slice().sort((a, b) => b.submittedAt - a.submittedAt);
  }

  getFormResponse(docId: string, responseId: string): FormResponse | null {
    const list = this.db.form_response[docId] ?? [];
    return list.find((r) => r.id === responseId) ?? null;
  }

  addFormResponse(docId: string, response: FormResponse): FormResponse | null {
    const meta = this.getDocMeta(docId);
    if (!meta || meta.kind !== 'form') return null;
    if (!this.db.form_response[docId]) this.db.form_response[docId] = [];
    this.db.form_response[docId].push(response);
    meta.responseCount = this.db.form_response[docId].length;
    meta.updatedAt = Date.now();
    this.schedulePersist();

    const def = this.db.form_definition[docId];
    if (def?.linkedSheetId) {
      this.appendResponseToLinkedSheet(def, response);
    }
    return response;
  }

  updateFormResponse(docId: string, response: FormResponse): FormResponse | null {
    const list = this.db.form_response[docId];
    if (!list) return null;
    const idx = list.findIndex((r) => r.id === response.id);
    if (idx < 0) return null;
    list[idx] = response;
    this.schedulePersist();
    const def = this.db.form_definition[docId];
    if (def?.linkedSheetId) {
      this.rebuildLinkedSheet(def);
    }
    return response;
  }

  deleteFormResponse(docId: string, responseId: string): boolean {
    const list = this.db.form_response[docId];
    if (!list) return false;
    const idx = list.findIndex((r) => r.id === responseId);
    if (idx < 0) return false;
    list.splice(idx, 1);
    const meta = this.getDocMeta(docId);
    if (meta) {
      meta.responseCount = list.length;
      meta.updatedAt = Date.now();
    }
    this.schedulePersist();
    const def = this.db.form_definition[docId];
    if (def?.linkedSheetId) {
      this.rebuildLinkedSheet(def);
    }
    return true;
  }

  releaseFormGrades(docId: string): number {
    const list = this.db.form_response[docId] ?? [];
    let count = 0;
    for (const r of list) {
      if (r.grading && !r.grading.released) {
        r.grading.released = true;
        count++;
      }
    }
    if (count > 0) this.schedulePersist();
    return count;
  }

  hasRespondentSubmitted(docId: string, identifierHash: string): boolean {
    if (!identifierHash) return false;
    const list = this.db.form_response[docId] ?? [];
    return list.some((r) => r.respondentTokenHash === identifierHash);
  }

  linkFormToSheet(
    formId: string,
    ownerName: string,
    ownerEmail: string,
  ): { sheetId: string; created: boolean } | null {
    const meta = this.getDocMeta(formId);
    const def = this.getFormDefinition(formId);
    if (!meta || !def) return null;

    if (def.linkedSheetId && this.getDocMeta(def.linkedSheetId)) {
      this.rebuildLinkedSheet(def);
      return { sheetId: def.linkedSheetId, created: false };
    }

    const sheetMeta = this.createDoc({
      kind: 'sheet',
      title: `${meta.title} (Responses)`,
      ownerName,
      ownerEmail,
      templateId: 'sheet-blank',
    });

    def.linkedSheetId = sheetMeta.id;
    meta.linkedSheetId = sheetMeta.id;
    this.rebuildLinkedSheet(def);
    this.schedulePersist();
    return { sheetId: sheetMeta.id, created: true };
  }

  private ensureResponsesSheetTab(sheetDoc: Y.Doc): string {
    const sheetsArr = sheetDoc.getArray<SheetMeta>('sheets');
    const existing = sheetsArr.toArray().find((s) => s.id === 'form_responses' || s.name === 'Form Responses');
    if (existing) return existing.id;

    // Reuse default blank s1 by renaming it if empty, otherwise push a new tab
    const first = sheetsArr.get(0);
    const cellsMap = sheetDoc.getMap<Y.Map<unknown>>('cells');
    if (first && sheetsArr.length === 1 && (!cellsMap.get(first.id) || cellsMap.get(first.id)!.size === 0)) {
      const renamed: SheetMeta = {
        ...first,
        name: 'Form Responses',
        color: '#673AB7',
        frozenRows: 1,
      };
      sheetsArr.delete(0, 1);
      sheetsArr.insert(0, [renamed]);
      return renamed.id;
    }

    const tab: SheetMeta = {
      id: 'form_responses',
      name: 'Form Responses',
      color: '#673AB7',
      rowCount: 1000,
      colCount: 26,
      frozenRows: 1,
      frozenCols: 0,
      colWidths: { 0: 170 },
      rowHeights: {},
    };
    sheetsArr.push([tab]);
    return tab.id;
  }

  private appendResponseToLinkedSheet(def: FormDefinition, response: FormResponse): void {
    const sheetId = def.linkedSheetId;
    if (!sheetId || !this.getDocMeta(sheetId)) return;
    const sheetDoc = this.getYDoc(sheetId);
    const headers = buildSheetHeaders(def);
    const rowValues = buildSheetRowFromResponse(def, response);

    sheetDoc.transact(() => {
      const tabId = this.ensureResponsesSheetTab(sheetDoc);
      const cellsRoot = sheetDoc.getMap<Y.Map<unknown>>('cells');
      let tabCells = cellsRoot.get(tabId);
      if (!tabCells) {
        tabCells = new Y.Map<unknown>();
        cellsRoot.set(tabId, tabCells);
      }

      // Refresh headers on row 0
      headers.forEach((h, c) => {
        tabCells!.set(`0:${c}`, { value: h, style: { bold: true, bg: '#F0EBF8', color: '#4A2591' } });
      });

      // Find next empty row index
      let maxRow = 0;
      tabCells.forEach((_, key) => {
        const rowNum = Number(key.split(':')[0]);
        if (Number.isFinite(rowNum) && rowNum > maxRow) maxRow = rowNum;
      });
      const targetRow = maxRow + 1;
      rowValues.forEach((val, c) => {
        tabCells!.set(`${targetRow}:${c}`, { value: val });
      });
    }, 'forms-sync');

    this.saveSnapshot(sheetId, null, 'Forms sync');
  }

  private rebuildLinkedSheet(def: FormDefinition): void {
    const sheetId = def.linkedSheetId;
    if (!sheetId || !this.getDocMeta(sheetId)) return;
    const sheetDoc = this.getYDoc(sheetId);
    const headers = buildSheetHeaders(def);
    const responses = (this.db.form_response[def.docId] ?? []).slice().sort((a, b) => a.submittedAt - b.submittedAt);

    sheetDoc.transact(() => {
      const tabId = this.ensureResponsesSheetTab(sheetDoc);
      const cellsRoot = sheetDoc.getMap<Y.Map<unknown>>('cells');
      const tabCells = new Y.Map<unknown>();
      headers.forEach((h, c) => {
        tabCells.set(`0:${c}`, { value: h, style: { bold: true, bg: '#F0EBF8', color: '#4A2591' } });
      });
      responses.forEach((resp, rIdx) => {
        const rowVals = buildSheetRowFromResponse(def, resp);
        rowVals.forEach((val, c) => {
          tabCells.set(`${rIdx + 1}:${c}`, { value: val });
        });
      });
      cellsRoot.set(tabId, tabCells);
    }, 'forms-sync');

    this.saveSnapshot(sheetId, null, 'Forms sync');
  }
}
