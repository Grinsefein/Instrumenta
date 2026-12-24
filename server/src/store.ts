import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as Y from 'yjs';
import type {
  CommentReply,
  CommentThread,
  DocActivityEntry,
  DocKind,
  DocMeta,
  DocRole,
  DocSnapshot,
  FolderMeta,
  LinkAccessKind,
  PermissionEntry,
  SheetChart,
  SheetMeta,
  SlidePage,
} from '../../src/lib/types.ts';
import { DOC_TEMPLATE_HTML } from '../../src/lib/templates.ts';
import { SLIDE_THEMES, createLayoutElements, uid } from '../../src/lib/slides/themes.ts';
import { isValidDocId } from '../../src/lib/security/sanitize.ts';
import { buildSeedFormDefinition } from '../../src/lib/forms/templates.ts';
import { seedExtraSheetWorkbook } from './seeds/extraSheets.ts';
import { seedExtraSlidesDeck } from './seeds/extraSlides.ts';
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
  folders: Record<string, FolderMeta>;
  activity_log: Record<string, DocActivityEntry[]>;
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
  folders: {},
  activity_log: {},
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
  if (seedExtraSheetWorkbook(doc, templateId)) {
    return;
  }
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
      colWidths: { 0: 200, 1: 112, 2: 120, 3: 118, 4: 118, 5: 96, 6: 126, 7: 126, 8: 110 },
      rowHeights: {},
      conditionalRules: [
        { id: 'cr_won', range: 'E2:E11', operator: 'eq', value: 'Closed Won', bg: '#ECFDF5', color: '#065F46' },
        { id: 'cr_commit', range: 'E2:E11', operator: 'eq', value: 'Commit', bg: '#EFF6FF', color: '#1E40AF' },
      ],
    };
    const s2: SheetMeta = {
      id: 's2',
      name: 'Forecast',
      color: '#1A73E8',
      rowCount: 1000,
      colCount: 26,
      frozenRows: 1,
      frozenCols: 0,
      colWidths: { 0: 170, 1: 100, 2: 135, 3: 135, 4: 110 },
      rowHeights: {},
    };
    sheetsArr.push([s1, s2]);

    const stageVal = ['Discovery', 'Proposal', 'Negotiation', 'Commit', 'Closed Won'];
    makeSheetCellMap(doc, 's1', {
      '0:0': { value: 'Account', style: { bold: true, bg: '#EEF2F6' } },
      '0:1': { value: 'Segment', style: { bold: true, bg: '#EEF2F6' } },
      '0:2': { value: 'Region', style: { bold: true, bg: '#EEF2F6' } },
      '0:3': { value: 'Owner', style: { bold: true, bg: '#EEF2F6' } },
      '0:4': { value: 'Stage', style: { bold: true, bg: '#EEF2F6', validation: stageVal } },
      '0:5': { value: 'Prob.', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:6': { value: 'Contract Value', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:7': { value: 'Weighted ARR', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:8': { value: 'Target Close', style: { bold: true, bg: '#EEF2F6', align: 'center' } },

      '1:0': { value: 'Northwind Architecture' }, '1:1': { value: 'Enterprise' }, '1:2': { value: 'North America' }, '1:3': { value: 'Devon Brooks' }, '1:4': { value: 'Commit', style: { validation: stageVal } }, '1:5': { value: '0.85', style: { format: 'percent', align: 'right' } }, '1:6': { value: '64000', style: { format: 'currency', align: 'right' } }, '1:7': { value: '=F2*G2', style: { format: 'currency', align: 'right' } }, '1:8': { value: '2027-01-15', style: { align: 'center' } },
      '2:0': { value: 'Kestrel Mobility' }, '2:1': { value: 'Mid-Market' }, '2:2': { value: 'EMEA' }, '2:3': { value: 'Maya Chen' }, '2:4': { value: 'Proposal', style: { validation: stageVal } }, '2:5': { value: '0.55', style: { format: 'percent', align: 'right' } }, '2:6': { value: '38000', style: { format: 'currency', align: 'right' } }, '2:7': { value: '=F3*G3', style: { format: 'currency', align: 'right' } }, '2:8': { value: '2027-02-04', style: { align: 'center' } },
      '3:0': { value: 'Solstice Health' }, '3:1': { value: 'Enterprise' }, '3:2': { value: 'North America' }, '3:3': { value: 'Devon Brooks' }, '3:4': { value: 'Closed Won', style: { validation: stageVal } }, '3:5': { value: '1', style: { format: 'percent', align: 'right' } }, '3:6': { value: '92000', style: { format: 'currency', align: 'right' } }, '3:7': { value: '=F4*G4', style: { format: 'currency', align: 'right' } }, '3:8': { value: '2026-12-18', style: { align: 'center' } },
      '4:0': { value: 'Harbor Logistics' }, '4:1': { value: 'Mid-Market' }, '4:2': { value: 'APAC' }, '4:3': { value: 'Samira Patel' }, '4:4': { value: 'Discovery', style: { validation: stageVal } }, '4:5': { value: '0.25', style: { format: 'percent', align: 'right' } }, '4:6': { value: '27500', style: { format: 'currency', align: 'right' } }, '4:7': { value: '=F5*G5', style: { format: 'currency', align: 'right' } }, '4:8': { value: '2027-03-12', style: { align: 'center' } },
      '5:0': { value: 'Meridian Civic Lab' }, '5:1': { value: 'Enterprise' }, '5:2': { value: 'EMEA' }, '5:3': { value: 'Paul Rheinert' }, '5:4': { value: 'Negotiation', style: { validation: stageVal } }, '5:5': { value: '0.7', style: { format: 'percent', align: 'right' } }, '5:6': { value: '51000', style: { format: 'currency', align: 'right' } }, '5:7': { value: '=F6*G6', style: { format: 'currency', align: 'right' } }, '5:8': { value: '2027-01-29', style: { align: 'center' } },
      '6:0': { value: 'Cobalt Robotics' }, '6:1': { value: 'Enterprise' }, '6:2': { value: 'North America' }, '6:3': { value: 'Devon Brooks' }, '6:4': { value: 'Commit', style: { validation: stageVal } }, '6:5': { value: '0.9', style: { format: 'percent', align: 'right' } }, '6:6': { value: '78000', style: { format: 'currency', align: 'right' } }, '6:7': { value: '=F7*G7', style: { format: 'currency', align: 'right' } }, '6:8': { value: '2027-01-20', style: { align: 'center' } },
      '7:0': { value: 'Boreal Climate Data' }, '7:1': { value: 'Startup' }, '7:2': { value: 'EMEA' }, '7:3': { value: 'Samira Patel' }, '7:4': { value: 'Proposal', style: { validation: stageVal } }, '7:5': { value: '0.5', style: { format: 'percent', align: 'right' } }, '7:6': { value: '18000', style: { format: 'currency', align: 'right' } }, '7:7': { value: '=F8*G8', style: { format: 'currency', align: 'right' } }, '7:8': { value: '2027-02-22', style: { align: 'center' } },
      '8:0': { value: 'Redwood Bio' }, '8:1': { value: 'Enterprise' }, '8:2': { value: 'North America' }, '8:3': { value: 'Maya Chen' }, '8:4': { value: 'Closed Won', style: { validation: stageVal } }, '8:5': { value: '1', style: { format: 'percent', align: 'right' } }, '8:6': { value: '56000', style: { format: 'currency', align: 'right' } }, '8:7': { value: '=F9*G9', style: { format: 'currency', align: 'right' } }, '8:8': { value: '2026-12-10', style: { align: 'center' } },
      '9:0': { value: 'Helios Energy Grid' }, '9:1': { value: 'Mid-Market' }, '9:2': { value: 'APAC' }, '9:3': { value: 'Samira Patel' }, '9:4': { value: 'Negotiation', style: { validation: stageVal } }, '9:5': { value: '0.65', style: { format: 'percent', align: 'right' } }, '9:6': { value: '44000', style: { format: 'currency', align: 'right' } }, '9:7': { value: '=F10*G10', style: { format: 'currency', align: 'right' } }, '9:8': { value: '2027-02-14', style: { align: 'center' } },
      '10:0': { value: 'Atlas Legal Cloud' }, '10:1': { value: 'Startup' }, '10:2': { value: 'EMEA' }, '10:3': { value: 'Paul Rheinert' }, '10:4': { value: 'Discovery', style: { validation: stageVal } }, '10:5': { value: '0.2', style: { format: 'percent', align: 'right' } }, '10:6': { value: '15000', style: { format: 'currency', align: 'right' } }, '10:7': { value: '=F11*G11', style: { format: 'currency', align: 'right' } }, '10:8': { value: '2027-03-28', style: { align: 'center' } },

      '12:0': { value: 'Total Pipeline', style: { bold: true, bg: '#F8FAFC' } },
      '12:5': { value: '=AVERAGE(F2:F11)', style: { bold: true, bg: '#F8FAFC', format: 'percent', align: 'right' } },
      '12:6': { value: '=SUM(G2:G11)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } },
      '12:7': { value: '=SUM(H2:H11)', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } },

      '14:0': { value: 'Largest Deal', style: { bold: true } }, '14:6': { value: '=MAX(G2:G11)', style: { format: 'currency', align: 'right' } },
      '15:0': { value: 'Closed Won ARR', style: { bold: true } }, '15:6': { value: '=SUMIF(E2:E11,"Closed Won",G2:G11)', style: { format: 'currency', align: 'right', color: '#065F46', bold: true } },
      '16:0': { value: 'Commit Deals (#)', style: { bold: true } }, '16:6': { value: '=COUNTIF(E2:E11,"Commit")', style: { format: 'integer', align: 'right' } },
    });

    makeSheetCellMap(doc, 's2', {
      '0:0': { value: 'Stage Breakdown', style: { bold: true, bg: '#EEF2F6' } },
      '0:1': { value: 'Deals', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:2': { value: 'Unweighted ARR', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:3': { value: 'Weighted ARR', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:4': { value: 'Share of Total', style: { bold: true, bg: '#EEF2F6', align: 'right' } },

      '1:0': { value: 'Discovery' }, '1:1': { value: '=COUNTIF(Pipeline!E2:E11,A2)', style: { align: 'right', format: 'integer' } }, '1:2': { value: '=SUMIF(Pipeline!E2:E11,A2,Pipeline!G2:G11)', style: { format: 'currency', align: 'right' } }, '1:3': { value: '=SUMIF(Pipeline!E2:E11,A2,Pipeline!H2:H11)', style: { format: 'currency', align: 'right' } }, '1:4': { value: '=IFERROR(C2/C7,0)', style: { format: 'percent', align: 'right' } },
      '2:0': { value: 'Proposal' }, '2:1': { value: '=COUNTIF(Pipeline!E2:E11,A3)', style: { align: 'right', format: 'integer' } }, '2:2': { value: '=SUMIF(Pipeline!E2:E11,A3,Pipeline!G2:G11)', style: { format: 'currency', align: 'right' } }, '2:3': { value: '=SUMIF(Pipeline!E2:E11,A3,Pipeline!H2:H11)', style: { format: 'currency', align: 'right' } }, '2:4': { value: '=IFERROR(C3/C7,0)', style: { format: 'percent', align: 'right' } },
      '3:0': { value: 'Negotiation' }, '3:1': { value: '=COUNTIF(Pipeline!E2:E11,A4)', style: { align: 'right', format: 'integer' } }, '3:2': { value: '=SUMIF(Pipeline!E2:E11,A4,Pipeline!G2:G11)', style: { format: 'currency', align: 'right' } }, '3:3': { value: '=SUMIF(Pipeline!E2:E11,A4,Pipeline!H2:H11)', style: { format: 'currency', align: 'right' } }, '3:4': { value: '=IFERROR(C4/C7,0)', style: { format: 'percent', align: 'right' } },
      '4:0': { value: 'Commit' }, '4:1': { value: '=COUNTIF(Pipeline!E2:E11,A5)', style: { align: 'right', format: 'integer' } }, '4:2': { value: '=SUMIF(Pipeline!E2:E11,A5,Pipeline!G2:G11)', style: { format: 'currency', align: 'right' } }, '4:3': { value: '=SUMIF(Pipeline!E2:E11,A5,Pipeline!H2:H11)', style: { format: 'currency', align: 'right' } }, '4:4': { value: '=IFERROR(C5/C7,0)', style: { format: 'percent', align: 'right' } },
      '5:0': { value: 'Closed Won' }, '5:1': { value: '=COUNTIF(Pipeline!E2:E11,A6)', style: { align: 'right', format: 'integer' } }, '5:2': { value: '=SUMIF(Pipeline!E2:E11,A6,Pipeline!G2:G11)', style: { format: 'currency', align: 'right' } }, '5:3': { value: '=SUMIF(Pipeline!E2:E11,A6,Pipeline!H2:H11)', style: { format: 'currency', align: 'right' } }, '5:4': { value: '=IFERROR(C6/C7,0)', style: { format: 'percent', align: 'right' } },
      '6:0': { value: 'Total', style: { bold: true, bg: '#F8FAFC' } }, '6:1': { value: '=SUM(B2:B6)', style: { bold: true, bg: '#F8FAFC', align: 'right', format: 'integer' } }, '6:2': { value: '=SUM(C2:C6)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '6:3': { value: '=SUM(D2:D6)', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } }, '6:4': { value: '=SUM(E2:E6)', style: { bold: true, bg: '#F8FAFC', format: 'percent', align: 'right' } },

      '8:0': { value: 'Segment Breakdown', style: { bold: true, bg: '#EEF2F6' } }, '8:1': { value: 'Deals', style: { bold: true, bg: '#EEF2F6', align: 'right' } }, '8:2': { value: 'Total ARR', style: { bold: true, bg: '#EEF2F6', align: 'right' } }, '8:3': { value: 'Weighted ARR', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '9:0': { value: 'Enterprise' }, '9:1': { value: '=COUNTIF(Pipeline!B2:B11,A10)', style: { align: 'right', format: 'integer' } }, '9:2': { value: '=SUMIF(Pipeline!B2:B11,A10,Pipeline!G2:G11)', style: { format: 'currency', align: 'right' } }, '9:3': { value: '=SUMIF(Pipeline!B2:B11,A10,Pipeline!H2:H11)', style: { format: 'currency', align: 'right' } },
      '10:0': { value: 'Mid-Market' }, '10:1': { value: '=COUNTIF(Pipeline!B2:B11,A11)', style: { align: 'right', format: 'integer' } }, '10:2': { value: '=SUMIF(Pipeline!B2:B11,A11,Pipeline!G2:G11)', style: { format: 'currency', align: 'right' } }, '10:3': { value: '=SUMIF(Pipeline!B2:B11,A11,Pipeline!H2:H11)', style: { format: 'currency', align: 'right' } },
      '11:0': { value: 'Startup' }, '11:1': { value: '=COUNTIF(Pipeline!B2:B11,A12)', style: { align: 'right', format: 'integer' } }, '11:2': { value: '=SUMIF(Pipeline!B2:B11,A12,Pipeline!G2:G11)', style: { format: 'currency', align: 'right' } }, '11:3': { value: '=SUMIF(Pipeline!B2:B11,A12,Pipeline!H2:H11)', style: { format: 'currency', align: 'right' } },

      '13:0': { value: 'Regional Breakdown', style: { bold: true, bg: '#EEF2F6' } }, '13:1': { value: 'Deals', style: { bold: true, bg: '#EEF2F6', align: 'right' } }, '13:2': { value: 'Total ARR', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '14:0': { value: 'North America' }, '14:1': { value: '=COUNTIF(Pipeline!C2:C11,A15)', style: { align: 'right', format: 'integer' } }, '14:2': { value: '=SUMIF(Pipeline!C2:C11,A15,Pipeline!G2:G11)', style: { format: 'currency', align: 'right' } },
      '15:0': { value: 'EMEA' }, '15:1': { value: '=COUNTIF(Pipeline!C2:C11,A16)', style: { align: 'right', format: 'integer' } }, '15:2': { value: '=SUMIF(Pipeline!C2:C11,A16,Pipeline!G2:G11)', style: { format: 'currency', align: 'right' } },
      '16:0': { value: 'APAC' }, '16:1': { value: '=COUNTIF(Pipeline!C2:C11,A17)', style: { align: 'right', format: 'integer' } }, '16:2': { value: '=SUMIF(Pipeline!C2:C11,A17,Pipeline!G2:G11)', style: { format: 'currency', align: 'right' } },
    });

    chartsArr.push([
      { id: uid('chart'), title: 'Weighted ARR by Account', type: 'bar', sheetId: 's1', labelRange: 'A2:A11', valueRange: 'H2:H11', color: '#0F9D58' },
      { id: uid('chart'), title: 'Pipeline Value by Stage', type: 'pie', sheetId: 's2', labelRange: 'A2:A6', valueRange: 'C2:C6', color: '#1A73E8' },
    ]);
    return;
  }

  if (templateId === 'sheet-schedule') {
    const statusOpts = ['Done', 'In Progress', 'Planned', 'Blocked'];
    const prioOpts = ['High', 'Medium', 'Low'];
    const s1: SheetMeta = {
      id: 's1',
      name: 'Schedule',
      color: '#1A73E8',
      rowCount: 1000,
      colCount: 26,
      frozenRows: 1,
      frozenCols: 0,
      colWidths: { 0: 112, 1: 225, 2: 96, 3: 84, 4: 110, 5: 98, 6: 98, 7: 88, 8: 92, 9: 86, 10: 96 },
      rowHeights: {},
      conditionalRules: [
        { id: 'cr_blk', range: 'E2:E13', operator: 'eq', value: 'Blocked', bg: '#FEE2E2', color: '#991B1B' },
        { id: 'cr_done', range: 'E2:E13', operator: 'eq', value: 'Done', bg: '#ECFDF5', color: '#065F46' },
        { id: 'cr_var', range: 'J2:J13', operator: 'gt', value: '4', bg: '#FEF3C7', color: '#92400E' },
      ],
    };
    const s2: SheetMeta = {
      id: 's2',
      name: 'Capacity',
      color: '#0F9D58',
      rowCount: 1000,
      colCount: 26,
      frozenRows: 1,
      frozenCols: 0,
      colWidths: { 0: 130, 1: 95, 2: 115, 3: 115, 4: 115, 5: 115 },
      rowHeights: {},
    };
    sheetsArr.push([s1, s2]);

    makeSheetCellMap(doc, 's1', {
      '0:0': { value: 'Phase', style: { bold: true, bg: '#EEF2F6' } },
      '0:1': { value: 'Task', style: { bold: true, bg: '#EEF2F6' } },
      '0:2': { value: 'Owner', style: { bold: true, bg: '#EEF2F6' } },
      '0:3': { value: 'Priority', style: { bold: true, bg: '#EEF2F6', validation: prioOpts } },
      '0:4': { value: 'Status', style: { bold: true, bg: '#EEF2F6', validation: statusOpts } },
      '0:5': { value: 'Start', style: { bold: true, bg: '#EEF2F6', align: 'center' } },
      '0:6': { value: 'Due', style: { bold: true, bg: '#EEF2F6', align: 'center' } },
      '0:7': { value: 'Est. Hrs', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:8': { value: 'Actual Hrs', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:9': { value: 'Variance', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:10': { value: 'Complete', style: { bold: true, bg: '#EEF2F6', align: 'right' } },

      '1:0': { value: 'Discovery' }, '1:1': { value: 'Stakeholder interviews' }, '1:2': { value: 'Maya' }, '1:3': { value: 'High', style: { validation: prioOpts } }, '1:4': { value: 'Done', style: { validation: statusOpts } }, '1:5': { value: '2027-01-04', style: { align: 'center' } }, '1:6': { value: '2027-01-08', style: { align: 'center' } }, '1:7': { value: '16', style: { align: 'right' } }, '1:8': { value: '14', style: { align: 'right' } }, '1:9': { value: '=I2-H2', style: { align: 'right' } }, '1:10': { value: '1', style: { format: 'percent', align: 'right' } },
      '2:0': { value: 'Discovery' }, '2:1': { value: 'Architecture RFC sign-off' }, '2:2': { value: 'Paul' }, '2:3': { value: 'High', style: { validation: prioOpts } }, '2:4': { value: 'Done', style: { validation: statusOpts } }, '2:5': { value: '2027-01-06', style: { align: 'center' } }, '2:6': { value: '2027-01-11', style: { align: 'center' } }, '2:7': { value: '12', style: { align: 'right' } }, '2:8': { value: '15', style: { align: 'right' } }, '2:9': { value: '=I3-H3', style: { align: 'right' } }, '2:10': { value: '1', style: { format: 'percent', align: 'right' } },
      '3:0': { value: 'Build' }, '3:1': { value: 'Sync server hardening' }, '3:2': { value: 'Paul' }, '3:3': { value: 'High', style: { validation: prioOpts } }, '3:4': { value: 'Done', style: { validation: statusOpts } }, '3:5': { value: '2027-01-11', style: { align: 'center' } }, '3:6': { value: '2027-01-18', style: { align: 'center' } }, '3:7': { value: '24', style: { align: 'right' } }, '3:8': { value: '26', style: { align: 'right' } }, '3:9': { value: '=I4-H4', style: { align: 'right' } }, '3:10': { value: '1', style: { format: 'percent', align: 'right' } },
      '4:0': { value: 'Build' }, '4:1': { value: 'Formula parser suite' }, '4:2': { value: 'Devon' }, '4:3': { value: 'High', style: { validation: prioOpts } }, '4:4': { value: 'In Progress', style: { validation: statusOpts } }, '4:5': { value: '2027-01-12', style: { align: 'center' } }, '4:6': { value: '2027-01-24', style: { align: 'center' } }, '4:7': { value: '36', style: { align: 'right' } }, '4:8': { value: '28', style: { align: 'right' } }, '4:9': { value: '=I5-H5', style: { align: 'right' } }, '4:10': { value: '0.75', style: { format: 'percent', align: 'right' } },
      '5:0': { value: 'Build' }, '5:1': { value: 'Docs page pagination' }, '5:2': { value: 'Paul' }, '5:3': { value: 'Medium', style: { validation: prioOpts } }, '5:4': { value: 'In Progress', style: { validation: statusOpts } }, '5:5': { value: '2027-01-15', style: { align: 'center' } }, '5:6': { value: '2027-01-22', style: { align: 'center' } }, '5:7': { value: '20', style: { align: 'right' } }, '5:8': { value: '18', style: { align: 'right' } }, '5:9': { value: '=I6-H6', style: { align: 'right' } }, '5:10': { value: '0.85', style: { format: 'percent', align: 'right' } },
      '6:0': { value: 'Build' }, '6:1': { value: 'Forms branching map UX' }, '6:2': { value: 'Maya' }, '6:3': { value: 'Medium', style: { validation: prioOpts } }, '6:4': { value: 'In Progress', style: { validation: statusOpts } }, '6:5': { value: '2027-01-18', style: { align: 'center' } }, '6:6': { value: '2027-01-27', style: { align: 'center' } }, '6:7': { value: '22', style: { align: 'right' } }, '6:8': { value: '16', style: { align: 'right' } }, '6:9': { value: '=I7-H7', style: { align: 'right' } }, '6:10': { value: '0.7', style: { format: 'percent', align: 'right' } },
      '7:0': { value: 'Build' }, '7:1': { value: 'Slides SVG & PPTX export' }, '7:2': { value: 'Devon' }, '7:3': { value: 'Medium', style: { validation: prioOpts } }, '7:4': { value: 'Blocked', style: { validation: statusOpts } }, '7:5': { value: '2027-01-20', style: { align: 'center' } }, '7:6': { value: '2027-01-29', style: { align: 'center' } }, '7:7': { value: '18', style: { align: 'right' } }, '7:8': { value: '25', style: { align: 'right' } }, '7:9': { value: '=I8-H8', style: { align: 'right' } }, '7:10': { value: '0.4', style: { format: 'percent', align: 'right' } },
      '8:0': { value: 'QA' }, '8:1': { value: 'Offline reconnect fuzz tests' }, '8:2': { value: 'Samira' }, '8:3': { value: 'High', style: { validation: prioOpts } }, '8:4': { value: 'Planned', style: { validation: statusOpts } }, '8:5': { value: '2027-01-28', style: { align: 'center' } }, '8:6': { value: '2027-02-04', style: { align: 'center' } }, '8:7': { value: '20', style: { align: 'right' } }, '8:8': { value: '0', style: { align: 'right' } }, '8:9': { value: '=I9-H9', style: { align: 'right' } }, '8:10': { value: '0', style: { format: 'percent', align: 'right' } },
      '9:0': { value: 'QA' }, '9:1': { value: 'WCAG AA contrast audit' }, '9:2': { value: 'Maya' }, '9:3': { value: 'Medium', style: { validation: prioOpts } }, '9:4': { value: 'Planned', style: { validation: statusOpts } }, '9:5': { value: '2027-01-30', style: { align: 'center' } }, '9:6': { value: '2027-02-06', style: { align: 'center' } }, '9:7': { value: '14', style: { align: 'right' } }, '9:8': { value: '0', style: { align: 'right' } }, '9:9': { value: '=I10-H10', style: { align: 'right' } }, '9:10': { value: '0', style: { format: 'percent', align: 'right' } },
      '10:0': { value: 'QA' }, '10:1': { value: 'Security & RBAC penetration' }, '10:2': { value: 'Samira' }, '10:3': { value: 'High', style: { validation: prioOpts } }, '10:4': { value: 'Planned', style: { validation: statusOpts } }, '10:5': { value: '2027-02-01', style: { align: 'center' } }, '10:6': { value: '2027-02-07', style: { align: 'center' } }, '10:7': { value: '18', style: { align: 'right' } }, '10:8': { value: '0', style: { align: 'right' } }, '10:9': { value: '=I11-H11', style: { align: 'right' } }, '10:10': { value: '0', style: { format: 'percent', align: 'right' } },
      '11:0': { value: 'Launch' }, '11:1': { value: 'Release notes & templates' }, '11:2': { value: 'Samira' }, '11:3': { value: 'Low', style: { validation: prioOpts } }, '11:4': { value: 'Planned', style: { validation: statusOpts } }, '11:5': { value: '2027-02-08', style: { align: 'center' } }, '11:6': { value: '2027-02-12', style: { align: 'center' } }, '11:7': { value: '12', style: { align: 'right' } }, '11:8': { value: '0', style: { align: 'right' } }, '11:9': { value: '=I12-H12', style: { align: 'right' } }, '11:10': { value: '0', style: { format: 'percent', align: 'right' } },
      '12:0': { value: 'Launch' }, '12:1': { value: 'Production rollout & monitoring' }, '12:2': { value: 'Paul' }, '12:3': { value: 'High', style: { validation: prioOpts } }, '12:4': { value: 'Planned', style: { validation: statusOpts } }, '12:5': { value: '2027-02-12', style: { align: 'center' } }, '12:6': { value: '2027-02-15', style: { align: 'center' } }, '12:7': { value: '10', style: { align: 'right' } }, '12:8': { value: '0', style: { align: 'right' } }, '12:9': { value: '=I13-H13', style: { align: 'right' } }, '12:10': { value: '0', style: { format: 'percent', align: 'right' } },

      '14:0': { value: 'Project Totals', style: { bold: true, bg: '#F8FAFC' } },
      '14:7': { value: '=SUM(H2:H13)', style: { bold: true, bg: '#F8FAFC', align: 'right' } },
      '14:8': { value: '=SUM(I2:I13)', style: { bold: true, bg: '#F8FAFC', align: 'right' } },
      '14:9': { value: '=SUM(J2:J13)', style: { bold: true, bg: '#F8FAFC', align: 'right' } },
      '14:10': { value: '=AVERAGE(K2:K13)', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'percent', align: 'right' } },

      '16:0': { value: 'Completed Tasks', style: { bold: true } }, '16:1': { value: '=COUNTIF(E2:E13,"Done")', style: { align: 'right', format: 'integer' } },
      '17:0': { value: 'Blocked Tasks', style: { bold: true } }, '17:1': { value: '=COUNTIF(E2:E13,"Blocked")', style: { align: 'right', format: 'integer', color: '#991B1B' } },
      '18:0': { value: 'Largest Task (Hrs)', style: { bold: true } }, '18:1': { value: '=MAX(H2:H13)', style: { align: 'right', format: 'integer' } },
    });

    makeSheetCellMap(doc, 's2', {
      '0:0': { value: 'Owner', style: { bold: true, bg: '#EEF2F6' } },
      '0:1': { value: 'Assigned Tasks', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:2': { value: 'Est. Hours', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:3': { value: 'Actual Hours', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:4': { value: 'Remaining', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:5': { value: 'Load (vs 60h)', style: { bold: true, bg: '#EEF2F6', align: 'right' } },

      '1:0': { value: 'Paul' }, '1:1': { value: '=COUNTIF(Schedule!C2:C13,A2)', style: { align: 'right', format: 'integer' } }, '1:2': { value: '=SUMIF(Schedule!C2:C13,A2,Schedule!H2:H13)', style: { align: 'right' } }, '1:3': { value: '=SUMIF(Schedule!C2:C13,A2,Schedule!I2:I13)', style: { align: 'right' } }, '1:4': { value: '=MAX(0,C2-D2)', style: { align: 'right' } }, '1:5': { value: '=IFERROR(C2/60,0)', style: { format: 'percent', align: 'right' } },
      '2:0': { value: 'Maya' }, '2:1': { value: '=COUNTIF(Schedule!C2:C13,A3)', style: { align: 'right', format: 'integer' } }, '2:2': { value: '=SUMIF(Schedule!C2:C13,A3,Schedule!H2:H13)', style: { align: 'right' } }, '2:3': { value: '=SUMIF(Schedule!C2:C13,A3,Schedule!I2:I13)', style: { align: 'right' } }, '2:4': { value: '=MAX(0,C3-D3)', style: { align: 'right' } }, '2:5': { value: '=IFERROR(C3/60,0)', style: { format: 'percent', align: 'right' } },
      '3:0': { value: 'Devon' }, '3:1': { value: '=COUNTIF(Schedule!C2:C13,A4)', style: { align: 'right', format: 'integer' } }, '3:2': { value: '=SUMIF(Schedule!C2:C13,A4,Schedule!H2:H13)', style: { align: 'right' } }, '3:3': { value: '=SUMIF(Schedule!C2:C13,A4,Schedule!I2:I13)', style: { align: 'right' } }, '3:4': { value: '=MAX(0,C4-D4)', style: { align: 'right' } }, '3:5': { value: '=IFERROR(C4/60,0)', style: { format: 'percent', align: 'right' } },
      '4:0': { value: 'Samira' }, '4:1': { value: '=COUNTIF(Schedule!C2:C13,A5)', style: { align: 'right', format: 'integer' } }, '4:2': { value: '=SUMIF(Schedule!C2:C13,A5,Schedule!H2:H13)', style: { align: 'right' } }, '4:3': { value: '=SUMIF(Schedule!C2:C13,A5,Schedule!I2:I13)', style: { align: 'right' } }, '4:4': { value: '=MAX(0,C5-D5)', style: { align: 'right' } }, '4:5': { value: '=IFERROR(C5/60,0)', style: { format: 'percent', align: 'right' } },
      '5:0': { value: 'Team Total', style: { bold: true, bg: '#F8FAFC' } }, '5:1': { value: '=SUM(B2:B5)', style: { bold: true, bg: '#F8FAFC', align: 'right', format: 'integer' } }, '5:2': { value: '=SUM(C2:C5)', style: { bold: true, bg: '#F8FAFC', align: 'right' } }, '5:3': { value: '=SUM(D2:D5)', style: { bold: true, bg: '#F8FAFC', align: 'right' } }, '5:4': { value: '=SUM(E2:E5)', style: { bold: true, bg: '#F8FAFC', align: 'right' } }, '5:5': { value: '=AVERAGE(F2:F5)', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'percent', align: 'right' } },
    });

    chartsArr.push([
      { id: uid('chart'), title: 'Estimated Hours by Owner', type: 'bar', sheetId: 's2', labelRange: 'A2:A5', valueRange: 'C2:C5', color: '#1A73E8' },
      { id: uid('chart'), title: 'Completion % by Task', type: 'bar', sheetId: 's1', labelRange: 'B2:B13', valueRange: 'K2:K13', color: '#0F9D58' },
    ]);
    return;
  }

  if (templateId === 'sheet-pnl') {
    const s1: SheetMeta = {
      id: 's1',
      name: 'PnL',
      color: '#0F9D58',
      rowCount: 1000,
      colCount: 26,
      frozenRows: 1,
      frozenCols: 0,
      colWidths: { 0: 225, 1: 118, 2: 118, 3: 118, 4: 118, 5: 132 },
      rowHeights: {},
      conditionalRules: [
        { id: 'cr_pnl', range: 'B16:F16', operator: 'lt', value: '0', bg: '#FEE2E2', color: '#991B1B' },
      ],
    };
    const s2: SheetMeta = {
      id: 's2',
      name: 'CashFlow',
      color: '#1A73E8',
      rowCount: 1000,
      colCount: 26,
      frozenRows: 1,
      frozenCols: 0,
      colWidths: { 0: 225, 1: 118, 2: 118, 3: 118, 4: 118, 5: 132 },
      rowHeights: {},
    };
    sheetsArr.push([s1, s2]);

    makeSheetCellMap(doc, 's1', {
      '0:0': { value: 'Line Item', style: { bold: true, bg: '#EEF2F6' } },
      '0:1': { value: 'Q1', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:2': { value: 'Q2', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:3': { value: 'Q3', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:4': { value: 'Q4', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:5': { value: 'FY Total', style: { bold: true, bg: '#E2E8F0', align: 'right' } },

      '1:0': { value: 'Subscription Revenue' }, '1:1': { value: '240000', style: { format: 'currency', align: 'right' } }, '1:2': { value: '285000', style: { format: 'currency', align: 'right' } }, '1:3': { value: '332000', style: { format: 'currency', align: 'right' } }, '1:4': { value: '398000', style: { format: 'currency', align: 'right' } }, '1:5': { value: '=SUM(B2:E2)', style: { format: 'currency', align: 'right', bold: true } },
      '2:0': { value: 'Enterprise Expansion' }, '2:1': { value: '45000', style: { format: 'currency', align: 'right' } }, '2:2': { value: '62000', style: { format: 'currency', align: 'right' } }, '2:3': { value: '79000', style: { format: 'currency', align: 'right' } }, '2:4': { value: '104000', style: { format: 'currency', align: 'right' } }, '2:5': { value: '=SUM(B3:E3)', style: { format: 'currency', align: 'right', bold: true } },
      '3:0': { value: 'Services & Onboarding' }, '3:1': { value: '38000', style: { format: 'currency', align: 'right' } }, '3:2': { value: '44000', style: { format: 'currency', align: 'right' } }, '3:3': { value: '51000', style: { format: 'currency', align: 'right' } }, '3:4': { value: '62000', style: { format: 'currency', align: 'right' } }, '3:5': { value: '=SUM(B4:E4)', style: { format: 'currency', align: 'right', bold: true } },
      '4:0': { value: 'Total Revenue', style: { bold: true, bg: '#F8FAFC' } }, '4:1': { value: '=SUM(B2:B4)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '4:2': { value: '=SUM(C2:C4)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '4:3': { value: '=SUM(D2:D4)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '4:4': { value: '=SUM(E2:E4)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '4:5': { value: '=SUM(F2:F4)', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } },

      '5:0': { value: 'Cost of Goods Sold (COGS)' }, '5:1': { value: '52000', style: { format: 'currency', align: 'right' } }, '5:2': { value: '59000', style: { format: 'currency', align: 'right' } }, '5:3': { value: '66000', style: { format: 'currency', align: 'right' } }, '5:4': { value: '75000', style: { format: 'currency', align: 'right' } }, '5:5': { value: '=SUM(B6:E6)', style: { format: 'currency', align: 'right' } },
      '6:0': { value: 'Gross Profit', style: { bold: true } }, '6:1': { value: '=B5-B6', style: { bold: true, format: 'currency', align: 'right' } }, '6:2': { value: '=C5-C6', style: { bold: true, format: 'currency', align: 'right' } }, '6:3': { value: '=D5-D6', style: { bold: true, format: 'currency', align: 'right' } }, '6:4': { value: '=E5-E6', style: { bold: true, format: 'currency', align: 'right' } }, '6:5': { value: '=F5-F6', style: { bold: true, format: 'currency', align: 'right' } },
      '7:0': { value: 'Gross Margin %' }, '7:1': { value: '=IFERROR(B7/B5,0)', style: { format: 'percent', align: 'right' } }, '7:2': { value: '=IFERROR(C7/C5,0)', style: { format: 'percent', align: 'right' } }, '7:3': { value: '=IFERROR(D7/D5,0)', style: { format: 'percent', align: 'right' } }, '7:4': { value: '=IFERROR(E7/E5,0)', style: { format: 'percent', align: 'right' } }, '7:5': { value: '=IFERROR(F7/F5,0)', style: { format: 'percent', align: 'right', bold: true } },

      '8:0': { value: 'R&D & Engineering' }, '8:1': { value: '132000', style: { format: 'currency', align: 'right' } }, '8:2': { value: '138000', style: { format: 'currency', align: 'right' } }, '8:3': { value: '146000', style: { format: 'currency', align: 'right' } }, '8:4': { value: '154000', style: { format: 'currency', align: 'right' } }, '8:5': { value: '=SUM(B9:E9)', style: { format: 'currency', align: 'right' } },
      '9:0': { value: 'Sales & Marketing' }, '9:1': { value: '74000', style: { format: 'currency', align: 'right' } }, '9:2': { value: '82000', style: { format: 'currency', align: 'right' } }, '9:3': { value: '91000', style: { format: 'currency', align: 'right' } }, '9:4': { value: '104000', style: { format: 'currency', align: 'right' } }, '9:5': { value: '=SUM(B10:E10)', style: { format: 'currency', align: 'right' } },
      '10:0': { value: 'General & Admin (G&A)' }, '10:1': { value: '36000', style: { format: 'currency', align: 'right' } }, '10:2': { value: '38000', style: { format: 'currency', align: 'right' } }, '10:3': { value: '41000', style: { format: 'currency', align: 'right' } }, '10:4': { value: '44000', style: { format: 'currency', align: 'right' } }, '10:5': { value: '=SUM(B11:E11)', style: { format: 'currency', align: 'right' } },
      '11:0': { value: 'Total OpEx', style: { bold: true } }, '11:1': { value: '=SUM(B9:B11)', style: { bold: true, format: 'currency', align: 'right' } }, '11:2': { value: '=SUM(C9:C11)', style: { bold: true, format: 'currency', align: 'right' } }, '11:3': { value: '=SUM(D9:D11)', style: { bold: true, format: 'currency', align: 'right' } }, '11:4': { value: '=SUM(E9:E11)', style: { bold: true, format: 'currency', align: 'right' } }, '11:5': { value: '=SUM(F9:F11)', style: { bold: true, format: 'currency', align: 'right' } },

      '12:0': { value: 'Operating Income (EBITDA)', style: { bold: true, bg: '#F8FAFC' } }, '12:1': { value: '=B7-B12', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '12:2': { value: '=C7-C12', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '12:3': { value: '=D7-D12', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '12:4': { value: '=E7-E12', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '12:5': { value: '=F7-F12', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } },
      '13:0': { value: 'Operating Margin %' }, '13:1': { value: '=IFERROR(B13/B5,0)', style: { format: 'percent', align: 'right' } }, '13:2': { value: '=IFERROR(C13/C5,0)', style: { format: 'percent', align: 'right' } }, '13:3': { value: '=IFERROR(D13/D5,0)', style: { format: 'percent', align: 'right' } }, '13:4': { value: '=IFERROR(E13/E5,0)', style: { format: 'percent', align: 'right' } }, '13:5': { value: '=IFERROR(F13/F5,0)', style: { format: 'percent', align: 'right', bold: true } },
      '14:0': { value: 'Estimated Taxes (15%)' }, '14:1': { value: '=IF(B13>0,B13*0.15,0)', style: { format: 'currency', align: 'right' } }, '14:2': { value: '=IF(C13>0,C13*0.15,0)', style: { format: 'currency', align: 'right' } }, '14:3': { value: '=IF(D13>0,D13*0.15,0)', style: { format: 'currency', align: 'right' } }, '14:4': { value: '=IF(E13>0,E13*0.15,0)', style: { format: 'currency', align: 'right' } }, '14:5': { value: '=SUM(B15:E15)', style: { format: 'currency', align: 'right' } },
      '15:0': { value: 'Net Income', style: { bold: true, bg: '#ECFDF5', color: '#065F46' } }, '15:1': { value: '=B13-B15', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } }, '15:2': { value: '=C13-C15', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } }, '15:3': { value: '=D13-D15', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } }, '15:4': { value: '=E13-E15', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } }, '15:5': { value: '=F13-F15', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } },
    });

    makeSheetCellMap(doc, 's2', {
      '0:0': { value: 'Cash Flow Item', style: { bold: true, bg: '#EEF2F6' } },
      '0:1': { value: 'Q1', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:2': { value: 'Q2', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:3': { value: 'Q3', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:4': { value: 'Q4', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:5': { value: 'FY Summary', style: { bold: true, bg: '#E2E8F0', align: 'right' } },

      '1:0': { value: 'Beginning Cash Balance', style: { bold: true } }, '1:1': { value: '1200000', style: { format: 'currency', align: 'right' } }, '1:2': { value: '=B6', style: { format: 'currency', align: 'right' } }, '1:3': { value: '=C6', style: { format: 'currency', align: 'right' } }, '1:4': { value: '=D6', style: { format: 'currency', align: 'right' } }, '1:5': { value: '=B2', style: { format: 'currency', align: 'right' } },
      '2:0': { value: 'Net Income (from P&L)' }, '2:1': { value: '=PnL!B16', style: { format: 'currency', align: 'right' } }, '2:2': { value: '=PnL!C16', style: { format: 'currency', align: 'right' } }, '2:3': { value: '=PnL!D16', style: { format: 'currency', align: 'right' } }, '2:4': { value: '=PnL!E16', style: { format: 'currency', align: 'right' } }, '2:5': { value: '=SUM(B3:E3)', style: { format: 'currency', align: 'right', bold: true } },
      '3:0': { value: 'Equipment / CapEx' }, '3:1': { value: '-18000', style: { format: 'currency', align: 'right' } }, '3:2': { value: '-12000', style: { format: 'currency', align: 'right' } }, '3:3': { value: '-24000', style: { format: 'currency', align: 'right' } }, '3:4': { value: '-15000', style: { format: 'currency', align: 'right' } }, '3:5': { value: '=SUM(B4:E4)', style: { format: 'currency', align: 'right' } },
      '4:0': { value: 'Net Cash Change', style: { bold: true } }, '4:1': { value: '=B3+B4', style: { bold: true, format: 'currency', align: 'right' } }, '4:2': { value: '=C3+C4', style: { bold: true, format: 'currency', align: 'right' } }, '4:3': { value: '=D3+D4', style: { bold: true, format: 'currency', align: 'right' } }, '4:4': { value: '=E3+E4', style: { bold: true, format: 'currency', align: 'right' } }, '4:5': { value: '=SUM(B5:E5)', style: { bold: true, format: 'currency', align: 'right' } },
      '5:0': { value: 'Ending Cash Balance', style: { bold: true, bg: '#ECFDF5', color: '#065F46' } }, '5:1': { value: '=B2+B5', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } }, '5:2': { value: '=C2+C5', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } }, '5:3': { value: '=D2+D5', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } }, '5:4': { value: '=E2+E5', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } }, '5:5': { value: '=E6', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } },
      '7:0': { value: 'Revenue Growth QoQ %', style: { bold: true } }, '7:2': { value: '=IFERROR((PnL!C5-PnL!B5)/PnL!B5,0)', style: { format: 'percent', align: 'right' } }, '7:3': { value: '=IFERROR((PnL!D5-PnL!C5)/PnL!C5,0)', style: { format: 'percent', align: 'right' } }, '7:4': { value: '=IFERROR((PnL!E5-PnL!D5)/PnL!D5,0)', style: { format: 'percent', align: 'right' } },
    });

    chartsArr.push([
      { id: uid('chart'), title: 'Quarterly Revenue Trend', type: 'bar', sheetId: 's1', labelRange: 'B1:E1', valueRange: 'B5:E5', color: '#0F9D58' },
      { id: uid('chart'), title: 'Net Income by Quarter', type: 'line', sheetId: 's1', labelRange: 'B1:E1', valueRange: 'B16:E16', color: '#1A73E8' },
      { id: uid('chart'), title: 'Ending Cash Balance', type: 'area', sheetId: 's2', labelRange: 'B1:E1', valueRange: 'B6:E6', color: '#0F9D58' },
    ]);
    return;
  }

  if (templateId === 'sheet-personal-budget') {
    const s1: SheetMeta = {
      id: 's1',
      name: 'Personal',
      color: '#0F9D58',
      rowCount: 1000,
      colCount: 26,
      frozenRows: 1,
      frozenCols: 0,
      colWidths: { 0: 205, 1: 112, 2: 116, 3: 116, 4: 116, 5: 116 },
      rowHeights: {},
      conditionalRules: [
        { id: 'cr_over', range: 'F2:F14', operator: 'eq', value: 'Over', bg: '#FEE2E2', color: '#991B1B' },
        { id: 'cr_ok', range: 'F2:F14', operator: 'eq', value: 'On Track', bg: '#ECFDF5', color: '#065F46' },
      ],
    };
    const s2: SheetMeta = {
      id: 's2',
      name: 'Goals',
      color: '#1A73E8',
      rowCount: 1000,
      colCount: 26,
      frozenRows: 1,
      frozenCols: 0,
      colWidths: { 0: 195, 1: 120, 2: 120, 3: 130, 4: 115, 5: 110, 6: 110 },
      rowHeights: {},
    };
    sheetsArr.push([s1, s2]);

    makeSheetCellMap(doc, 's1', {
      '0:0': { value: 'Category', style: { bold: true, bg: '#EEF2F6' } },
      '0:1': { value: 'Type', style: { bold: true, bg: '#EEF2F6' } },
      '0:2': { value: 'Budgeted', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:3': { value: 'Actual', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:4': { value: 'Difference', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:5': { value: 'Status', style: { bold: true, bg: '#EEF2F6', align: 'center' } },

      '1:0': { value: 'Primary Salary (Net)' }, '1:1': { value: 'Income' }, '1:2': { value: '6800', style: { format: 'currency', align: 'right' } }, '1:3': { value: '6800', style: { format: 'currency', align: 'right' } }, '1:4': { value: '=D2-C2', style: { format: 'currency', align: 'right' } }, '1:5': { value: '=IF(D2>=C2,"On Track","Under")', style: { align: 'center' } },
      '2:0': { value: 'Freelance / Side Income' }, '2:1': { value: 'Income' }, '2:2': { value: '450', style: { format: 'currency', align: 'right' } }, '2:3': { value: '620', style: { format: 'currency', align: 'right' } }, '2:4': { value: '=D3-C3', style: { format: 'currency', align: 'right' } }, '2:5': { value: '=IF(D3>=C3,"On Track","Under")', style: { align: 'center' } },

      '3:0': { value: 'Rent / Housing' }, '3:1': { value: 'Fixed' }, '3:2': { value: '2200', style: { format: 'currency', align: 'right' } }, '3:3': { value: '2200', style: { format: 'currency', align: 'right' } }, '3:4': { value: '=C4-D4', style: { format: 'currency', align: 'right' } }, '3:5': { value: '=IF(D4<=C4,"On Track","Over")', style: { align: 'center' } },
      '4:0': { value: 'Utilities & Fiber Internet' }, '4:1': { value: 'Fixed' }, '4:2': { value: '220', style: { format: 'currency', align: 'right' } }, '4:3': { value: '205', style: { format: 'currency', align: 'right' } }, '4:4': { value: '=C5-D5', style: { format: 'currency', align: 'right' } }, '4:5': { value: '=IF(D5<=C5,"On Track","Over")', style: { align: 'center' } },
      '5:0': { value: 'Insurance & Phone' }, '5:1': { value: 'Fixed' }, '5:2': { value: '190', style: { format: 'currency', align: 'right' } }, '5:3': { value: '190', style: { format: 'currency', align: 'right' } }, '5:4': { value: '=C6-D6', style: { format: 'currency', align: 'right' } }, '5:5': { value: '=IF(D6<=C6,"On Track","Over")', style: { align: 'center' } },
      '6:0': { value: 'Subscriptions' }, '6:1': { value: 'Fixed' }, '6:2': { value: '95', style: { format: 'currency', align: 'right' } }, '6:3': { value: '112', style: { format: 'currency', align: 'right' } }, '6:4': { value: '=C7-D7', style: { format: 'currency', align: 'right' } }, '6:5': { value: '=IF(D7<=C7,"On Track","Over")', style: { align: 'center' } },
      '7:0': { value: 'Groceries' }, '7:1': { value: 'Variable' }, '7:2': { value: '600', style: { format: 'currency', align: 'right' } }, '7:3': { value: '545', style: { format: 'currency', align: 'right' } }, '7:4': { value: '=C8-D8', style: { format: 'currency', align: 'right' } }, '7:5': { value: '=IF(D8<=C8,"On Track","Over")', style: { align: 'center' } },
      '8:0': { value: 'Transit & Travel' }, '8:1': { value: 'Variable' }, '8:2': { value: '300', style: { format: 'currency', align: 'right' } }, '8:3': { value: '340', style: { format: 'currency', align: 'right' } }, '8:4': { value: '=C9-D9', style: { format: 'currency', align: 'right' } }, '8:5': { value: '=IF(D9<=C9,"On Track","Over")', style: { align: 'center' } },
      '9:0': { value: 'Dining & Coffee' }, '9:1': { value: 'Variable' }, '9:2': { value: '450', style: { format: 'currency', align: 'right' } }, '9:3': { value: '410', style: { format: 'currency', align: 'right' } }, '9:4': { value: '=C10-D10', style: { format: 'currency', align: 'right' } }, '9:5': { value: '=IF(D10<=C10,"On Track","Over")', style: { align: 'center' } },
      '10:0': { value: 'Health & Fitness' }, '10:1': { value: 'Variable' }, '10:2': { value: '140', style: { format: 'currency', align: 'right' } }, '10:3': { value: '128', style: { format: 'currency', align: 'right' } }, '10:4': { value: '=C11-D11', style: { format: 'currency', align: 'right' } }, '10:5': { value: '=IF(D11<=C11,"On Track","Over")', style: { align: 'center' } },
      '11:0': { value: 'Shopping & Misc.' }, '11:1': { value: 'Variable' }, '11:2': { value: '250', style: { format: 'currency', align: 'right' } }, '11:3': { value: '215', style: { format: 'currency', align: 'right' } }, '11:4': { value: '=C12-D12', style: { format: 'currency', align: 'right' } }, '11:5': { value: '=IF(D12<=C12,"On Track","Over")', style: { align: 'center' } },
      '12:0': { value: 'Student Loan Payoff' }, '12:1': { value: 'Debt' }, '12:2': { value: '350', style: { format: 'currency', align: 'right' } }, '12:3': { value: '350', style: { format: 'currency', align: 'right' } }, '12:4': { value: '=C13-D13', style: { format: 'currency', align: 'right' } }, '12:5': { value: '=IF(D13<=C13,"On Track","Over")', style: { align: 'center' } },
      '13:0': { value: 'Index Fund & Goals' }, '13:1': { value: 'Savings' }, '13:2': { value: '1900', style: { format: 'currency', align: 'right' } }, '13:3': { value: '1950', style: { format: 'currency', align: 'right' } }, '13:4': { value: '=D14-C14', style: { format: 'currency', align: 'right' } }, '13:5': { value: '=IF(D14>=C14,"On Track","Under")', style: { align: 'center' } },

      '15:0': { value: 'Total Income', style: { bold: true, bg: '#F8FAFC' } }, '15:2': { value: '=SUM(C2:C3)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '15:3': { value: '=SUM(D2:D3)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } },
      '16:0': { value: 'Total Living Spend', style: { bold: true } }, '16:2': { value: '=SUM(C4:C13)', style: { bold: true, format: 'currency', align: 'right' } }, '16:3': { value: '=SUM(D4:D13)', style: { bold: true, format: 'currency', align: 'right' } },
      '17:0': { value: 'Net Monthly Surplus', style: { bold: true, bg: '#ECFDF5', color: '#065F46' } }, '17:3': { value: '=D16-D17-D14', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } },
      '18:0': { value: 'Savings Rate %', style: { bold: true } }, '18:3': { value: '=IFERROR(D14/D16,0)', style: { bold: true, format: 'percent', align: 'right' } },
    });

    makeSheetCellMap(doc, 's2', {
      '0:0': { value: 'Savings Goal', style: { bold: true, bg: '#EEF2F6' } },
      '0:1': { value: 'Target', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:2': { value: 'Saved So Far', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:3': { value: 'Monthly Contrib.', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:4': { value: 'Remaining', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:5': { value: '% Funded', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
      '0:6': { value: 'Months Left', style: { bold: true, bg: '#EEF2F6', align: 'right' } },

      '1:0': { value: 'Emergency Fund (6 mo)' }, '1:1': { value: '24000', style: { format: 'currency', align: 'right' } }, '1:2': { value: '18500', style: { format: 'currency', align: 'right' } }, '1:3': { value: '600', style: { format: 'currency', align: 'right' } }, '1:4': { value: '=MAX(0,B2-C2)', style: { format: 'currency', align: 'right' } }, '1:5': { value: '=IFERROR(C2/B2,0)', style: { format: 'percent', align: 'right' } }, '1:6': { value: '=IFERROR(ROUND(E2/D2,1),0)', style: { align: 'right' } },
      '2:0': { value: 'Home Down Payment' }, '2:1': { value: '60000', style: { format: 'currency', align: 'right' } }, '2:2': { value: '26400', style: { format: 'currency', align: 'right' } }, '2:3': { value: '900', style: { format: 'currency', align: 'right' } }, '2:4': { value: '=MAX(0,B3-C3)', style: { format: 'currency', align: 'right' } }, '2:5': { value: '=IFERROR(C3/B3,0)', style: { format: 'percent', align: 'right' } }, '2:6': { value: '=IFERROR(ROUND(E3/D3,1),0)', style: { align: 'right' } },
      '3:0': { value: 'Summer Travel Fund' }, '3:1': { value: '4500', style: { format: 'currency', align: 'right' } }, '3:2': { value: '3100', style: { format: 'currency', align: 'right' } }, '3:3': { value: '250', style: { format: 'currency', align: 'right' } }, '3:4': { value: '=MAX(0,B4-C4)', style: { format: 'currency', align: 'right' } }, '3:5': { value: '=IFERROR(C4/B4,0)', style: { format: 'percent', align: 'right' } }, '3:6': { value: '=IFERROR(ROUND(E4/D4,1),0)', style: { align: 'right' } },
      '4:0': { value: 'Hardware Upgrade' }, '4:1': { value: '2200', style: { format: 'currency', align: 'right' } }, '4:2': { value: '1450', style: { format: 'currency', align: 'right' } }, '4:3': { value: '150', style: { format: 'currency', align: 'right' } }, '4:4': { value: '=MAX(0,B5-C5)', style: { format: 'currency', align: 'right' } }, '4:5': { value: '=IFERROR(C5/B5,0)', style: { format: 'percent', align: 'right' } }, '4:6': { value: '=IFERROR(ROUND(E5/D5,1),0)', style: { align: 'right' } },
      '5:0': { value: 'Total Goals', style: { bold: true, bg: '#F8FAFC' } }, '5:1': { value: '=SUM(B2:B5)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '5:2': { value: '=SUM(C2:C5)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '5:3': { value: '=SUM(D2:D5)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '5:4': { value: '=SUM(E2:E5)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '5:5': { value: '=IFERROR(C6/B6,0)', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'percent', align: 'right' } },
    });

    chartsArr.push([
      { id: uid('chart'), title: 'Monthly Spending Share', type: 'pie', sheetId: 's1', labelRange: 'A4:A13', valueRange: 'D4:D13', color: '#0F9D58' },
      { id: uid('chart'), title: 'Savings Goal Progress (%)', type: 'bar', sheetId: 's2', labelRange: 'A2:A5', valueRange: 'F2:F5', color: '#1A73E8' },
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

  // Default: enriched Quarterly Financial Budget with 3 linked sheets and 3 charts
  const budgetSheet: SheetMeta = {
    id: 's1',
    name: 'Budget',
    color: '#0F9D58',
    rowCount: 1000,
    colCount: 26,
    frozenRows: 1,
    frozenCols: 0,
    colWidths: { 0: 195, 1: 120, 2: 120, 3: 120, 4: 105, 5: 130 },
    rowHeights: {},
    conditionalRules: [
      { id: 'cr1', range: 'D2:D9', operator: 'lt', value: '0', bg: '#FEE2E2', color: '#991B1B' },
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
    colWidths: { 0: 220, 1: 140, 2: 185 },
    rowHeights: {},
  };
  const annualSheet: SheetMeta = {
    id: 's3',
    name: 'AnnualPlan',
    color: '#C2591A',
    rowCount: 1000,
    colCount: 26,
    frozenRows: 1,
    frozenCols: 0,
    colWidths: { 0: 195, 1: 112, 2: 112, 3: 112, 4: 112, 5: 128 },
    rowHeights: {},
  };
  sheetsArr.push([budgetSheet, summarySheet, annualSheet]);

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
    '7:0': { value: 'Go-to-Market' }, '7:1': { value: '48000', style: { format: 'currency', align: 'right' } }, '7:2': { value: '50200', style: { format: 'currency', align: 'right' } }, '7:3': { value: '=B8-C8', style: { format: 'currency', align: 'right' } }, '7:4': { value: '=IFERROR(C8/B8,0)', style: { format: 'percent', align: 'right' } }, '7:5': { value: '=IF(C8<=B8,"On Track","Over Budget")' },
    '8:0': { value: 'People & Recruiting' }, '8:1': { value: '22000', style: { format: 'currency', align: 'right' } }, '8:2': { value: '19400', style: { format: 'currency', align: 'right' } }, '8:3': { value: '=B9-C9', style: { format: 'currency', align: 'right' } }, '8:4': { value: '=IFERROR(C9/B9,0)', style: { format: 'percent', align: 'right' } }, '8:5': { value: '=IF(C9<=B9,"On Track","Over Budget")' },

    '10:0': { value: 'Total Budget', style: { bold: true, bg: '#F8FAFC' } },
    '10:1': { value: '=SUM(B2:B9)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } },
    '10:2': { value: '=SUM(C2:C9)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } },
    '10:3': { value: '=SUM(D2:D9)', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } },
    '10:4': { value: '=IFERROR(C11/B11,0)', style: { bold: true, bg: '#F8FAFC', format: 'percent', align: 'right' } },
    '10:5': { value: '=IF(D11>=0,"Under Budget","Over Budget")', style: { bold: true, bg: '#F8FAFC' } },

    '12:0': { value: 'Largest Line Item', style: { bold: true } }, '12:1': { value: '=MAX(C2:C9)', style: { format: 'currency', align: 'right' } },
    '13:0': { value: 'Smallest Line Item', style: { bold: true } }, '13:1': { value: '=MIN(C2:C9)', style: { format: 'currency', align: 'right' } },
    '14:0': { value: 'Average Spend', style: { bold: true } }, '14:1': { value: '=AVERAGE(C2:C9)', style: { format: 'currency', align: 'right' } },
    '15:0': { value: 'Categories On Track', style: { bold: true } }, '15:1': { value: '=COUNTIF(F2:F9,"On Track")', style: { format: 'integer', align: 'right' } },
  });

  makeSheetCellMap(doc, 's2', {
    '0:0': { value: 'Executive Metric', style: { bold: true, bg: '#EEF2F6' } },
    '0:1': { value: 'Value', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
    '0:2': { value: 'Notes', style: { bold: true, bg: '#EEF2F6' } },
    '1:0': { value: 'Total Planned (from Budget)' }, '1:1': { value: '=Budget!B11', style: { format: 'currency', align: 'right' } }, '1:2': { value: 'Cross-sheet reference' },
    '2:0': { value: 'Total Actual (from Budget)' }, '2:1': { value: '=Budget!C11', style: { format: 'currency', align: 'right' } }, '2:2': { value: 'Live recalculation' },
    '3:0': { value: 'Net Remaining' }, '3:1': { value: '=Budget!D11', style: { format: 'currency', align: 'right', bold: true, color: '#065F46' } }, '3:2': { value: 'Positive = favorable' },
    '4:0': { value: 'Over-Budget Lines' }, '4:1': { value: '=COUNTIF(Budget!F2:F9,"Over Budget")', style: { format: 'integer', align: 'right' } }, '4:2': { value: 'Review Cloud & GTM' },
    '5:0': { value: 'Projected Annual Run-Rate' }, '5:1': { value: '=AnnualPlan!F10', style: { format: 'currency', align: 'right', bold: true } }, '5:2': { value: 'Linked from AnnualPlan' },
  });

  makeSheetCellMap(doc, 's3', {
    '0:0': { value: 'Department', style: { bold: true, bg: '#EEF2F6' } },
    '0:1': { value: 'Q1 Plan', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
    '0:2': { value: 'Q2 Plan', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
    '0:3': { value: 'Q3 Plan', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
    '0:4': { value: 'Q4 Actual', style: { bold: true, bg: '#EEF2F6', align: 'right' } },
    '0:5': { value: 'FY Total', style: { bold: true, bg: '#E2E8F0', align: 'right' } },

    '1:0': { value: 'Engineering' }, '1:1': { value: '165000', style: { format: 'currency', align: 'right' } }, '1:2': { value: '172000', style: { format: 'currency', align: 'right' } }, '1:3': { value: '178000', style: { format: 'currency', align: 'right' } }, '1:4': { value: '=Budget!C2', style: { format: 'currency', align: 'right' } }, '1:5': { value: '=SUM(B2:E2)', style: { format: 'currency', align: 'right', bold: true } },
    '2:0': { value: 'Cloud Infrastructure' }, '2:1': { value: '36000', style: { format: 'currency', align: 'right' } }, '2:2': { value: '39000', style: { format: 'currency', align: 'right' } }, '2:3': { value: '42000', style: { format: 'currency', align: 'right' } }, '2:4': { value: '=Budget!C3', style: { format: 'currency', align: 'right' } }, '2:5': { value: '=SUM(B3:E3)', style: { format: 'currency', align: 'right', bold: true } },
    '3:0': { value: 'Product Design' }, '3:1': { value: '49000', style: { format: 'currency', align: 'right' } }, '3:2': { value: '52000', style: { format: 'currency', align: 'right' } }, '3:3': { value: '55000', style: { format: 'currency', align: 'right' } }, '3:4': { value: '=Budget!C4', style: { format: 'currency', align: 'right' } }, '3:5': { value: '=SUM(B4:E4)', style: { format: 'currency', align: 'right', bold: true } },
    '4:0': { value: 'Security Audits' }, '4:1': { value: '22000', style: { format: 'currency', align: 'right' } }, '4:2': { value: '25000', style: { format: 'currency', align: 'right' } }, '4:3': { value: '28000', style: { format: 'currency', align: 'right' } }, '4:4': { value: '=Budget!C5', style: { format: 'currency', align: 'right' } }, '4:5': { value: '=SUM(B5:E5)', style: { format: 'currency', align: 'right', bold: true } },
    '5:0': { value: 'Customer Research' }, '5:1': { value: '18000', style: { format: 'currency', align: 'right' } }, '5:2': { value: '20000', style: { format: 'currency', align: 'right' } }, '5:3': { value: '21500', style: { format: 'currency', align: 'right' } }, '5:4': { value: '=Budget!C6', style: { format: 'currency', align: 'right' } }, '5:5': { value: '=SUM(B6:E6)', style: { format: 'currency', align: 'right', bold: true } },
    '6:0': { value: 'Operations' }, '6:1': { value: '32000', style: { format: 'currency', align: 'right' } }, '6:2': { value: '34000', style: { format: 'currency', align: 'right' } }, '6:3': { value: '35000', style: { format: 'currency', align: 'right' } }, '6:4': { value: '=Budget!C7', style: { format: 'currency', align: 'right' } }, '6:5': { value: '=SUM(B7:E7)', style: { format: 'currency', align: 'right', bold: true } },
    '7:0': { value: 'Go-to-Market' }, '7:1': { value: '40000', style: { format: 'currency', align: 'right' } }, '7:2': { value: '43000', style: { format: 'currency', align: 'right' } }, '7:3': { value: '46000', style: { format: 'currency', align: 'right' } }, '7:4': { value: '=Budget!C8', style: { format: 'currency', align: 'right' } }, '7:5': { value: '=SUM(B8:E8)', style: { format: 'currency', align: 'right', bold: true } },
    '8:0': { value: 'People & Recruiting' }, '8:1': { value: '18000', style: { format: 'currency', align: 'right' } }, '8:2': { value: '19500', style: { format: 'currency', align: 'right' } }, '8:3': { value: '21000', style: { format: 'currency', align: 'right' } }, '8:4': { value: '=Budget!C9', style: { format: 'currency', align: 'right' } }, '8:5': { value: '=SUM(B9:E9)', style: { format: 'currency', align: 'right', bold: true } },
    '9:0': { value: 'Quarterly Total', style: { bold: true, bg: '#F8FAFC' } }, '9:1': { value: '=SUM(B2:B9)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '9:2': { value: '=SUM(C2:C9)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '9:3': { value: '=SUM(D2:D9)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '9:4': { value: '=SUM(E2:E9)', style: { bold: true, bg: '#F8FAFC', format: 'currency', align: 'right' } }, '9:5': { value: '=SUM(F2:F9)', style: { bold: true, bg: '#ECFDF5', color: '#065F46', format: 'currency', align: 'right' } },
  });

  chartsArr.push([
    { id: uid('chart'), title: 'Q4 Actual Spend by Category', type: 'bar', sheetId: 's1', labelRange: 'A2:A9', valueRange: 'C2:C9', color: '#0F9D58' },
    { id: uid('chart'), title: 'Budget Allocation Share', type: 'pie', sheetId: 's1', labelRange: 'A2:A9', valueRange: 'B2:B9', color: '#1A73E8' },
    { id: uid('chart'), title: 'Quarterly Spend Trend', type: 'line', sheetId: 's3', labelRange: 'B1:E1', valueRange: 'B10:E10', color: '#C2591A' },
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
        id: 'rev_cover',
        background: '#0F172A',
        notes: 'Open with the quarter headline: revenue acceleration, reliability SLA stability, and cross-team delivery.',
        elements: [
          {
            id: 'rev_cov_bar',
            type: 'shape',
            shape: 'rect',
            x: 72,
            y: 158,
            w: 72,
            h: 5,
            rotation: 0,
            z: 1,
            style: { fill: '#38BDF8', radius: 2 },
          },
          {
            id: 'rev_cov_eyebrow',
            type: 'text',
            x: 72,
            y: 178,
            w: 480,
            h: 28,
            rotation: 0,
            z: 2,
            text: 'EXECUTIVE LEADERSHIP  ·  Q4 2026',
            style: { fontFamily: 'DM Sans', fontSize: 13, fontWeight: 'bold', color: '#7DD3FC', padding: 2 },
          },
          {
            id: 'rev_cov_title',
            type: 'text',
            x: 72,
            y: 212,
            w: 780,
            h: 118,
            rotation: 0,
            z: 3,
            text: 'Quarterly Business\nReview',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 52, fontWeight: 'bold', color: '#FFFFFF', lineHeight: 1.12, padding: 4 },
          },
          {
            id: 'rev_cov_sub',
            type: 'text',
            x: 72,
            y: 350,
            w: 640,
            h: 52,
            rotation: 0,
            z: 4,
            text: 'Performance scorecard, department outcomes & Q1 priorities\nPrepared by Paul Rheinert & Department Leads',
            style: { fontFamily: 'DM Sans', fontSize: 18, color: '#CBD5E1', lineHeight: 1.5, padding: 4 },
          },
        ],
      },
      {
        id: 'rev_kpis',
        background: '#0F172A',
        notes: 'Highlight all four headline KPIs: ARR beat plan by 8%, NRR climbed 6 pts, uptime hit 99.98%, and CSAT stayed at 4.8.',
        elements: [
          {
            id: 'rev_kpi_eyebrow',
            type: 'text',
            x: 56,
            y: 44,
            w: 360,
            h: 24,
            rotation: 0,
            z: 1,
            text: '01  ·  HEADLINE SCORECARD',
            style: { fontFamily: 'DM Sans', fontSize: 12, fontWeight: 'bold', color: '#38BDF8', padding: 2 },
          },
          {
            id: 'rev_kpi_title',
            type: 'text',
            x: 56,
            y: 72,
            w: 848,
            h: 56,
            rotation: 0,
            z: 2,
            text: 'Q4 closed ahead of plan across all core KPIs',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 32, fontWeight: 'bold', color: '#FFFFFF', padding: 4 },
          },
          ...[
            { id: '1', x: 56, color: '#38BDF8', value: '$4.2M', label: 'Ending ARR', delta: '+24% QoQ  ·  108% of plan' },
            { id: '2', x: 274, color: '#34D399', value: '134%', label: 'Net Dollar Retention', delta: '+6 pts vs Q3' },
            { id: '3', x: 492, color: '#FBBF24', value: '99.98%', label: 'Sync Reliability SLA', delta: 'Zero Sev-1 outages' },
            { id: '4', x: 710, color: '#A78BFA', value: '4.8 / 5', label: 'Customer Satisfaction', delta: '1,420 survey replies' },
          ].flatMap((card) => [
            {
              id: `rev_kpi_box_${card.id}`,
              type: 'shape' as const,
              shape: 'rounded' as const,
              x: card.x,
              y: 176,
              w: 196,
              h: 238,
              rotation: 0,
              z: 3,
              style: { fill: '#1E293B', stroke: '#334155', strokeWidth: 1, radius: 12 },
            },
            {
              id: `rev_kpi_bar_${card.id}`,
              type: 'shape' as const,
              shape: 'rect' as const,
              x: card.x + 22,
              y: 202,
              w: 42,
              h: 4,
              rotation: 0,
              z: 4,
              style: { fill: card.color, radius: 2 },
            },
            {
              id: `rev_kpi_val_${card.id}`,
              type: 'text' as const,
              x: card.x + 20,
              y: 224,
              w: 156,
              h: 162,
              rotation: 0,
              z: 4,
              text: `${card.value}\n\n${card.label}\n${card.delta}`,
              style: { fontFamily: 'Plus Jakarta Sans', fontSize: 16, fontWeight: 'bold', color: '#F8FAFC', lineHeight: 1.55, padding: 2 },
            },
          ]),
        ],
      },
      {
        id: 'rev_wins',
        background: '#111827',
        notes: 'Balance celebration of delivery wins with candid visibility into onboarding bottlenecks and hiring gaps.',
        elements: [
          {
            id: 'rev_win_eyebrow',
            type: 'text',
            x: 56,
            y: 44,
            w: 360,
            h: 24,
            rotation: 0,
            z: 1,
            text: '02  ·  WINS & CHALLENGES',
            style: { fontFamily: 'DM Sans', fontSize: 12, fontWeight: 'bold', color: '#34D399', padding: 2 },
          },
          {
            id: 'rev_win_title',
            type: 'text',
            x: 56,
            y: 72,
            w: 848,
            h: 56,
            rotation: 0,
            z: 2,
            text: 'What accelerated momentum vs. where we slipped',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 32, fontWeight: 'bold', color: '#FFFFFF', padding: 4 },
          },
          {
            id: 'rev_win_card',
            type: 'shape',
            shape: 'rounded',
            x: 56,
            y: 156,
            w: 408,
            h: 318,
            rotation: 0,
            z: 2,
            style: { fill: '#1E293B', stroke: '#065F46', strokeWidth: 1, radius: 12 },
          },
          {
            id: 'rev_win_text',
            type: 'text',
            x: 82,
            y: 184,
            w: 356,
            h: 266,
            rotation: 0,
            z: 3,
            text: 'Key Wins\n\n• Shipped Forms branching & auto-graded quizzes\n• Cut cold doc load latency from 620 ms to 280 ms\n• Closed 4 enterprise rollouts ahead of renewal\n• Reduced support first-response time to 38 mins',
            style: { fontFamily: 'DM Sans', fontSize: 17, color: '#E2E8F0', lineHeight: 1.55, padding: 4 },
          },
          {
            id: 'rev_chal_card',
            type: 'shape',
            shape: 'rounded',
            x: 496,
            y: 156,
            w: 408,
            h: 318,
            rotation: 0,
            z: 2,
            style: { fill: '#1E293B', stroke: '#92400E', strokeWidth: 1, radius: 12 },
          },
          {
            id: 'rev_chal_text',
            type: 'text',
            x: 522,
            y: 184,
            w: 356,
            h: 266,
            rotation: 0,
            z: 3,
            text: 'Challenges & Learnings\n\n• Enterprise SSO rollout slipped 3 weeks into Q1\n• Large CSV exports triggered memory spikes\n• Self-serve activation dipped 4% on mobile web\n• Hiring lag for two senior sync engineers',
            style: { fontFamily: 'DM Sans', fontSize: 17, color: '#E2E8F0', lineHeight: 1.55, padding: 4 },
          },
        ],
      },
      {
        id: 'rev_table',
        background: '#FFFFFF',
        notes: 'Walk through the Q3 vs Q4 variance column and note the margin expansion driven by snapshot compaction.',
        elements: [
          {
            id: 'rev_tbl_eyebrow',
            type: 'text',
            x: 56,
            y: 44,
            w: 360,
            h: 24,
            rotation: 0,
            z: 1,
            text: '03  ·  QUARTERLY METRICS COMPARISON',
            style: { fontFamily: 'DM Sans', fontSize: 12, fontWeight: 'bold', color: '#0B57D0', padding: 2 },
          },
          {
            id: 'rev_tbl_title',
            type: 'text',
            x: 56,
            y: 72,
            w: 848,
            h: 56,
            rotation: 0,
            z: 2,
            text: 'Q3 vs. Q4 operational benchmark table',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 32, fontWeight: 'bold', color: '#0F172A', padding: 4 },
          },
          {
            id: 'rev_tbl_data',
            type: 'table',
            x: 56,
            y: 156,
            w: 848,
            h: 310,
            rotation: 0,
            z: 3,
            tableData: [
              ['Metric', 'Q3 2026', 'Q4 2026', 'Change', 'Status'],
              ['Annual Recurring Revenue', '$3.39M', '$4.20M', '+24%', 'Exceeds plan'],
              ['Gross Margin', '80.5%', '84.2%', '+3.7 pts', 'On track'],
              ['Logo Churn (annualized)', '4.8%', '3.9%', '-0.9 pts', 'Improving'],
              ['P95 Sync Latency', '185 ms', '112 ms', '-39%', 'Exceeds plan'],
              ['Release Cycle Time', '6.4 days', '4.1 days', '-36%', 'On track'],
            ],
            style: { fontFamily: 'DM Sans', fontSize: 15, color: dark.text === '#FFFFFF' ? '#1E293B' : '#1E293B' },
          },
        ],
      },
      {
        id: 'rev_depts',
        background: '#0F172A',
        notes: 'Each lead gets 90 seconds to share the top Q4 outcome and Q1 handoff dependency.',
        elements: [
          {
            id: 'rev_dep_eyebrow',
            type: 'text',
            x: 56,
            y: 44,
            w: 360,
            h: 24,
            rotation: 0,
            z: 1,
            text: '04  ·  DEPARTMENT HIGHLIGHTS',
            style: { fontFamily: 'DM Sans', fontSize: 12, fontWeight: 'bold', color: '#A78BFA', padding: 2 },
          },
          {
            id: 'rev_dep_title',
            type: 'text',
            x: 56,
            y: 72,
            w: 848,
            h: 56,
            rotation: 0,
            z: 2,
            text: 'Cross-functional execution highlights',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 32, fontWeight: 'bold', color: '#FFFFFF', padding: 4 },
          },
          ...[
            { id: 'eng', x: 56, accent: '#38BDF8', body: 'Engineering\n\n• Completed Yjs snapshot compaction\n• Added paginated US Letter & A4 layout\n• Cut CI test runtime by 42%\n• 0 unresolved Sev-1/Sev-2 issues' },
            { id: 'prd', x: 347, accent: '#34D399', body: 'Product & Design\n\n• Launched Forms quiz & branching UI\n• Standardized 18 enriched templates\n• Shipped keyboard navigation audit\n• Improved onboarding completion +14%' },
            { id: 'ops', x: 638, accent: '#FBBF24', body: 'Customer Ops\n\n• Onboarded 38 new team workspaces\n• Maintained 96% renewal rate\n• Published 22 migration playbooks\n• 38 min median ticket response' },
          ].flatMap((col) => [
            {
              id: `rev_dep_box_${col.id}`,
              type: 'shape' as const,
              shape: 'rounded' as const,
              x: col.x,
              y: 162,
              w: 266,
              h: 310,
              rotation: 0,
              z: 2,
              style: { fill: '#1E293B', stroke: '#334155', strokeWidth: 1, radius: 12 },
            },
            {
              id: `rev_dep_bar_${col.id}`,
              type: 'shape' as const,
              shape: 'rect' as const,
              x: col.x + 24,
              y: 186,
              w: 44,
              h: 4,
              rotation: 0,
              z: 3,
              style: { fill: col.accent, radius: 2 },
            },
            {
              id: `rev_dep_txt_${col.id}`,
              type: 'text' as const,
              x: col.x + 24,
              y: 204,
              w: 218,
              h: 250,
              rotation: 0,
              z: 3,
              text: col.body,
              style: { fontFamily: 'DM Sans', fontSize: 16, color: '#E2E8F0', lineHeight: 1.55, padding: 2 },
            },
          ]),
        ],
      },
      {
        id: 'rev_next',
        background: '#112240',
        notes: 'Close by asking leadership to approve the Q1 hiring requisition and SSO GA target date.',
        elements: [
          {
            id: 'rev_nxt_eyebrow',
            type: 'text',
            x: 72,
            y: 62,
            w: 360,
            h: 24,
            rotation: 0,
            z: 1,
            text: '05  ·  Q1 2027 PRIORITIES & DECISIONS',
            style: { fontFamily: 'DM Sans', fontSize: 12, fontWeight: 'bold', color: '#38BDF8', padding: 2 },
          },
          {
            id: 'rev_nxt_title',
            type: 'text',
            x: 72,
            y: 96,
            w: 800,
            h: 72,
            rotation: 0,
            z: 2,
            text: 'Three focus bets for next quarter',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 40, fontWeight: 'bold', color: '#FFFFFF', padding: 4 },
          },
          {
            id: 'rev_nxt_body',
            type: 'text',
            x: 72,
            y: 196,
            w: 816,
            h: 270,
            rotation: 0,
            z: 3,
            text: '1. Enterprise SSO & Audit Log GA — Complete SAML rollout by Feb 28 (Owner: Maya Chen)\n\n2. Streaming Export Workers — Eliminate memory spikes on 100k-row Sheets exports (Owner: Paul Rheinert)\n\n3. Mobile Activation Sprint — Lift mobile web onboarding completion from 64% to 80% (Owner: Samira Patel)\n\nDecision needed today: Sign off on 2 senior sync engineering requisitions.',
            style: { fontFamily: 'DM Sans', fontSize: 19, color: '#DCE7F7', lineHeight: 1.6, padding: 4 },
          },
        ],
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
        notes: 'Open with the thesis: modern teams still juggle fragmented tools for writing, modeling, presenting, and collecting data. We unify them on one local-first real-time engine.',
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
            text: '4× Stack\n\nSeparate sync models, permissions, and comment systems across Docs, Sheets, Slides & Forms.',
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
        notes: 'Show how one unified CRDT architecture delivers speed, offline parity, and clean export across all four editors.',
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
            text: 'One real-time core.\nFour fast editors.',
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
            text: '• Shared Yjs CRDT engine with instant IndexedDB persistence\n\n• Native-grade Docs, formula Sheets, 16:9 Slides & branching Forms\n\n• Fine-grained role enforcement on every sync message\n\n• Clean export to .docx, .xlsx, .pptx, CSV, SVG & PDF',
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
              ['Team', '$12 / mo', 'Unlimited Docs, Sheets, Slides & Forms + offline sync', '10–100 seat teams'],
              ['Business', '$22 / mo', 'Version snapshots, role sharing & SSO controls', 'Mid-market ops & eng'],
              ['Enterprise', 'Custom', 'Self-hosted region, audit log & SLA guarantees', '500+ seat deployments'],
            ],
            style: { fontFamily: 'DM Sans', fontSize: 15, color: '#1E293B' },
          },
        ],
      },
      {
        id: 'sa_moat',
        background: '#F8FAFC',
        notes: 'Highlight why incumbents cannot retrofit true local-first CRDTs or self-hosted data residency without rewriting their core.',
        elements: [
          {
            id: 'sa_moat_eyebrow',
            type: 'text',
            x: 56,
            y: 44,
            w: 360,
            h: 24,
            rotation: 0,
            z: 1,
            text: '05  ·  COMPETITIVE MOAT & WHY NOW',
            style: { fontFamily: 'DM Sans', fontSize: 12, fontWeight: 'bold', color: '#1A73E8', padding: 2 },
          },
          {
            id: 'sa_moat_title',
            type: 'text',
            x: 56,
            y: 72,
            w: 848,
            h: 64,
            rotation: 0,
            z: 2,
            text: 'Why Workdesk wins against legacy cloud suites',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 34, fontWeight: 'bold', color: '#0F172A', padding: 4 },
          },
          {
            id: 'sa_moat_tbl',
            type: 'table',
            x: 56,
            y: 162,
            w: 848,
            h: 292,
            rotation: 0,
            z: 3,
            tableData: [
              ['Capability', 'Workdesk (CRDT)', 'Legacy Cloud Suites', 'Point Note Tools'],
              ['Full Offline Parity', 'Native (IndexedDB + Yjs)', 'Partial / read-only', 'Limited to prose'],
              ['Self-Hosted & Residency', 'Single container deploy', 'Vendor cloud only', 'Enterprise add-on'],
              ['Forms → Sheets Live Sync', 'Built-in schema & quiz', 'Separate add-on script', 'Not supported'],
              ['Open Export Fidelity', '.docx, .xlsx, .pptx, PDF', 'Proprietary drift', 'Markdown only'],
            ],
            style: { fontFamily: 'DM Sans', fontSize: 15, color: '#0F172A' },
          },
        ],
      },
      {
        id: 'sa_ask',
        background: '#112240',
        notes: 'Close clearly with capital allocation across engineering, GTM, and security milestones for the next 24 months.',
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
            text: '06  ·  FUNDING ASK & ROADMAP',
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
            text: '55%  Engineering & Sync Core — Native Android suite, Rust CRDT worker & 1M-row Sheets engine\n\n30%  Go-To-Market — Mid-market outbound motion & enterprise migration tooling\n\n15%  Security & Compliance — SOC 2 Type II, regional data residency & partner integrations\n\n24-month target: $14M ARR  ·  120+ enterprise deployments',
            style: { fontFamily: 'DM Sans', fontSize: 19, color: '#DCE7F7', lineHeight: 1.62, padding: 4 },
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
        notes: 'Introduce the engagement scope, 12-week delivery window, and executive sponsor roles.',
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
            id: 'prop_eyebrow',
            type: 'text',
            x: 72,
            y: 174,
            w: 420,
            h: 24,
            rotation: 0,
            z: 2,
            text: 'CLIENT PROPOSAL  ·  CONFIDENTIAL',
            style: { fontFamily: warm.bodyFont, fontSize: 12, fontWeight: 'bold', color: warm.accent, padding: 2 },
          },
          {
            id: 'prop_title',
            type: 'text',
            x: 72,
            y: 204,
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
            y: 344,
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
        notes: 'Align on desired business outcomes before reviewing architecture, timeline, and investment.',
        elements: createLayoutElements('title-body', warm).map((el, i) =>
          i === 0
            ? { ...el, text: 'Executive Summary & Goals' }
            : i === 2
              ? {
                  ...el,
                  text: '• Migrate 420 active docs, financial models, forms, and decks with zero downtime\n• Standardize team permissions and offline workflows across mobile & web\n• Establish automated weekly PDF, .xlsx, and .pptx stakeholder exports\n• Deliver live role-based onboarding workshops for every department',
                }
              : el
        ),
      },
      {
        id: 'prop_challenge',
        background: warm.background,
        notes: 'Connect each current friction point directly to a measurable outcome after migration.',
        elements: [
          {
            id: 'prop_ch_title',
            type: 'text',
            x: 56,
            y: 44,
            w: 848,
            h: 60,
            rotation: 0,
            z: 1,
            text: 'Current Challenges vs. Target State',
            style: { fontFamily: warm.headingFont, fontSize: 34, fontWeight: 'bold', color: warm.primary, padding: 4 },
          },
          {
            id: 'prop_ch_lbox',
            type: 'shape',
            shape: 'rounded',
            x: 56,
            y: 136,
            w: 408,
            h: 332,
            rotation: 0,
            z: 2,
            style: { fill: '#F3EEE6', stroke: '#DFD6C7', strokeWidth: 1, radius: 12 },
          },
          {
            id: 'prop_ch_ltxt',
            type: 'text',
            x: 84,
            y: 164,
            w: 352,
            h: 274,
            rotation: 0,
            z: 3,
            text: 'Today (Fragmented Tools)\n\n• 5 separate apps with duplicated copies\n• Broken formulas when moving spreadsheets\n• Survey results manually pasted into reports\n• Unclear version ownership on board decks',
            style: { fontFamily: warm.bodyFont, fontSize: 17, color: warm.text, lineHeight: 1.6, padding: 4 },
          },
          {
            id: 'prop_ch_rbox',
            type: 'shape',
            shape: 'rounded',
            x: 496,
            y: 136,
            w: 408,
            h: 332,
            rotation: 0,
            z: 2,
            style: { fill: '#FFFFFF', stroke: warm.accent, strokeWidth: 2, radius: 12 },
          },
          {
            id: 'prop_ch_rtxt',
            type: 'text',
            x: 524,
            y: 164,
            w: 352,
            h: 274,
            rotation: 0,
            z: 3,
            text: 'After Rollout (Unified Suite)\n\n• Single real-time workspace with RBAC\n• Cross-sheet formulas verified pre-cutover\n• Forms auto-sync straight into Sheets tabs\n• Named snapshots & clean audit trails',
            style: { fontFamily: warm.bodyFont, fontSize: 17, color: warm.primary, lineHeight: 1.6, padding: 4 },
          },
        ],
      },
      {
        id: 'prop_scope',
        background: warm.background,
        notes: 'Clarify what is delivered in Phase 1 (pilot) versus Phase 2 (company-wide rollout).',
        elements: createLayoutElements('two-col', warm).map((el, i) =>
          i === 0
            ? { ...el, text: 'Scope & 2-Phase Delivery Timeline' }
            : i === 2
              ? {
                  ...el,
                  text: 'Phase 1 · Weeks 1–6\n\n• Discovery audit & migration blueprint\n• Role setup & security policy review\n• Pilot migration of 90 priority files\n• Feedback loop with Finance & Product',
                }
              : i === 4
                ? {
                    ...el,
                    text: 'Phase 2 · Weeks 7–12\n\n• Full cutover of remaining 330 files\n• Branded template gallery & Forms setup\n• Export automation & mobile onboarding\n• Executive adoption & SLA handover',
                  }
                : el
        ),
      },
      {
        id: 'prop_raci',
        background: warm.background,
        notes: 'Confirm client-side owners for security sign-off and department pilot workshops.',
        elements: [
          {
            id: 'prop_raci_title',
            type: 'text',
            x: 56,
            y: 44,
            w: 848,
            h: 60,
            rotation: 0,
            z: 1,
            text: 'Team & Governance (RACI)',
            style: { fontFamily: warm.headingFont, fontSize: 34, fontWeight: 'bold', color: warm.primary, padding: 4 },
          },
          {
            id: 'prop_raci_tbl',
            type: 'table',
            x: 56,
            y: 136,
            w: 848,
            h: 312,
            rotation: 0,
            z: 2,
            tableData: [
              ['Deliverable', 'Delivery Lead', 'Acme IT', 'Dept. Leads', 'Cadence'],
              ['Migration Blueprint', 'Responsible', 'Consulted', 'Informed', 'Week 2'],
              ['RBAC & SSO Policies', 'Consulted', 'Accountable', 'Informed', 'Week 4'],
              ['Template Gallery & Forms', 'Responsible', 'Informed', 'Accountable', 'Week 8'],
              ['Training & Launch Sign-off', 'Responsible', 'Consulted', 'Accountable', 'Week 11'],
            ],
            style: { fontFamily: warm.bodyFont, fontSize: 15, color: warm.text },
          },
        ],
      },
      {
        id: 'prop_invest',
        background: warm.background,
        notes: 'Confirm fixed-fee milestone billing and kickoff approval date.',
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
            y: 132,
            w: 848,
            h: 256,
            rotation: 0,
            z: 2,
            tableData: [
              ['Workstream', 'Timeline', 'Fee'],
              ['Discovery & Migration Blueprint', 'Weeks 1–3', '$14,000'],
              ['Workspace Setup & Template Library', 'Weeks 4–8', '$28,000'],
              ['Training, Launch & 30-Day Support', 'Weeks 9–12', '$12,000'],
              ['Total Fixed-Fee Engagement', '12 Weeks', '$54,000'],
            ],
            style: { fontFamily: warm.bodyFont, fontSize: 16, color: warm.text },
          },
          {
            id: 'prop_inv_next',
            type: 'text',
            x: 56,
            y: 410,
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
            text: 'Milestones, ownership, risks & readiness criteria\nProduct & Engineering · December 2026',
            style: { fontFamily: 'DM Sans', fontSize: 18, color: '#CBD5E1', lineHeight: 1.5, padding: 4 },
          },
        ],
      },
      {
        id: 'rm_themes',
        background: '#F8FAFC',
        notes: 'Ground the roadmap in three strategic themes so scope trade-offs stay anchored to customer outcomes.',
        elements: [
          {
            id: 'rm_th_title',
            type: 'text',
            x: 56,
            y: 44,
            w: 848,
            h: 56,
            rotation: 0,
            z: 1,
            text: 'Three strategic themes guiding 2027',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 34, fontWeight: 'bold', color: '#0F172A', padding: 4 },
          },
          ...[
            { id: '1', x: 56, color: '#0B57D0', text: '01 · Local-First Speed\n\nSub-300 ms opens, IndexedDB offline editing, and conflict-free Yjs merges across mobile and desktop.' },
            { id: '2', x: 347, color: '#137333', text: '02 · Connected Workflows\n\nTight integration across Docs, Sheets, Slides, and Forms—including live response syncing and rich templates.' },
            { id: '3', x: 638, color: '#EA580C', text: '03 · Enterprise Trust\n\nSAML SSO, immutable audit exports, granular RBAC checks, and formula-safe exports for every format.' },
          ].flatMap((card) => [
            {
              id: `rm_th_box_${card.id}`,
              type: 'shape' as const,
              shape: 'rounded' as const,
              x: card.x,
              y: 146,
              w: 266,
              h: 312,
              rotation: 0,
              z: 2,
              style: { fill: '#FFFFFF', stroke: '#E2E8F0', strokeWidth: 1, radius: 14 },
            },
            {
              id: `rm_th_bar_${card.id}`,
              type: 'shape' as const,
              shape: 'rect' as const,
              x: card.x + 24,
              y: 174,
              w: 44,
              h: 5,
              rotation: 0,
              z: 3,
              style: { fill: card.color, radius: 2 },
            },
            {
              id: `rm_th_txt_${card.id}`,
              type: 'text' as const,
              x: card.x + 24,
              y: 202,
              w: 218,
              h: 224,
              rotation: 0,
              z: 3,
              text: card.text,
              style: { fontFamily: 'DM Sans', fontSize: 17, color: '#334155', lineHeight: 1.55, padding: 2 },
            },
          ]),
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
            text: 'Q1 · Alpha\n\n• Core CRDT sync\n• Forms quiz engine\n• Export security',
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
            h: 320,
            rotation: 0,
            z: 2,
            tableData: [
              ['Workstream', 'Owner', 'Target Date', 'Key Deliverable'],
              ['Core Sync & Storage', 'Paul Rheinert', 'Feb 15', 'Snapshot compaction & offline merge'],
              ['Forms & Branching Engine', 'Elena Ruiz', 'Mar 01', 'Quiz grading & live Sheets sync'],
              ['Design & Accessibility', 'Maya Chen', 'Mar 08', 'WCAG AA audit & mobile sheets'],
              ['Go-to-Market', 'Devon Brooks', 'Apr 22', 'Customer stories & launch brief'],
              ['Launch Ops & Support', 'Samira Patel', 'May 10', 'Runbook, docs & status alerts'],
            ],
            style: { fontFamily: 'DM Sans', fontSize: 15, color: '#0F172A' },
          },
        ],
      },
      {
        id: 'rm_risks',
        background: '#FFFFFF',
        notes: 'Review top delivery risks and confirm each owner has an active mitigation checkpoint.',
        elements: [
          {
            id: 'rm_rk_title',
            type: 'text',
            x: 56,
            y: 44,
            w: 840,
            h: 56,
            rotation: 0,
            z: 1,
            text: 'Key risks & mitigation log',
            style: { fontFamily: 'Plus Jakarta Sans', fontSize: 34, fontWeight: 'bold', color: '#0F172A', padding: 4 },
          },
          {
            id: 'rm_rk_table',
            type: 'table',
            x: 56,
            y: 132,
            w: 848,
            h: 312,
            rotation: 0,
            z: 2,
            tableData: [
              ['Risk', 'Severity', 'Mitigation Plan', 'Owner'],
              ['Large workbook memory spikes', 'High', 'Stream exports via worker queue & cap cell buffers', 'Paul R.'],
              ['Enterprise SSO config drift', 'Medium', 'Ship automated SAML metadata validator in beta', 'Elena R.'],
              ['Mobile table editing UX', 'Medium', 'Run usability tests with 12 tablet power users', 'Maya C.'],
              ['Beta support volume spike', 'Low', 'Publish interactive onboarding & troubleshooting docs', 'Samira P.'],
            ],
            style: { fontFamily: 'DM Sans', fontSize: 15, color: '#0F172A' },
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
            text: 'Go / No-Go launch readiness criteria',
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
            text: '1. Reliability — 99.98% WebSocket sync success across beta cohorts\n\n2. Performance — Cold document open under 350 ms on mid-range mobile\n\n3. Security — Zero critical findings on role checks and export sanitizers\n\n4. Enablement — Help center guides, release notes, and enriched templates live',
            style: { fontFamily: 'DM Sans', fontSize: 20, color: '#334155', lineHeight: 1.55, padding: 4 },
          },
        ],
      },
    ]);
    return;
  }

  if (seedExtraSlidesDeck(doc, templateId)) {
    return;
  }

  // Default: rich 6-slide Product Overview Deck covering Docs, Sheets, Slides & Forms
  slidesArr.push([
    {
      id: 'sl_cover',
      background: '#0F172A',
      notes: 'Introduce Workdesk as a unified collaborative suite spanning Docs, Sheets, Slides, and Forms on one real-time CRDT core.',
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
          w: 800,
          h: 120,
          rotation: 0,
          z: 2,
          text: 'Workdesk Architecture\nDocs, Sheets, Slides & Forms',
          style: {
            fontFamily: 'Plus Jakarta Sans',
            fontSize: 44,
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
          w: 620,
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
      notes: 'Walk through the shared Yjs architecture powering all four editors identically.',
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
          text: 'Every document, spreadsheet, deck, and form persists with unified access controls.\n\n• Incremental binary updates over WebSockets\n• Live cursors and active collaborator avatars\n• Role checks enforced on every sync message\n• IndexedDB storage for instant offline edits',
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
      notes: 'Compare the four specialized editors layered cleanly on top of the shared core.',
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
          text: 'Four focused editors, zero duplication',
          style: { fontFamily: 'Plus Jakarta Sans', fontSize: 32, fontWeight: 'bold', color: '#0F172A', padding: 4 },
        },
        ...[
          {
            id: '1',
            x: 56,
            accent: '#1A73E8',
            text: 'Docs\n\nPaginated Letter/A4 & pageless modes, tables, checklists, outline, comments & .docx / .md / PDF export.',
          },
          {
            id: '2',
            x: 272,
            accent: '#0F9D58',
            text: 'Sheets\n\nVirtualized grid, 50+ functions, cross-sheet refs, live SVG charts, alerts & .xlsx / CSV export.',
          },
          {
            id: '3',
            x: 488,
            accent: '#E37400',
            text: 'Slides\n\n16:9 canvas with snapping guides, tables, speaker notes, presenter mode & .pptx / SVG / PDF.',
          },
          {
            id: '4',
            x: 704,
            accent: '#673AB7',
            text: 'Forms\n\n10 question types, AND/OR branching, auto-graded quizzes, validation & live Sheets sync.',
          },
        ].flatMap((col) => [
          {
            id: `el_p_card_${col.id}`,
            type: 'shape' as const,
            shape: 'rounded' as const,
            x: col.x,
            y: 136,
            w: 200,
            h: 328,
            rotation: 0,
            z: 2,
            style: { fill: '#FFFFFF', stroke: '#E2E8F0', strokeWidth: 1, radius: 10 },
          },
          {
            id: `el_p_bar_${col.id}`,
            type: 'shape' as const,
            shape: 'rect' as const,
            x: col.x + 18,
            y: 158,
            w: 36,
            h: 4,
            rotation: 0,
            z: 3,
            style: { fill: col.accent, radius: 2 },
          },
          {
            id: `el_p_t_${col.id}`,
            type: 'text' as const,
            x: col.x + 18,
            y: 176,
            w: 164,
            h: 266,
            rotation: 0,
            z: 3,
            text: col.text,
            style: { fontFamily: 'DM Sans', fontSize: 15, color: '#334155', lineHeight: 1.55, padding: 2 },
          },
        ]),
      ],
    },
    {
      id: 'sl_offline',
      background: '#FFFFFF',
      notes: 'Emphasize offline resilience, snapshot compaction, and version history recovery.',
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
      id: 'sl_security',
      background: '#F8FAFC',
      notes: 'Reassure security reviewers: RBAC is enforced server-side, quiz answer keys never leak to public clients, and CSV exports neutralize formula injection.',
      elements: [
        {
          id: 'el_sec_title',
          type: 'text',
          x: 56,
          y: 44,
          w: 848,
          h: 58,
          rotation: 0,
          z: 1,
          text: 'Security, RBAC & multi-format export matrix',
          style: { fontFamily: 'Plus Jakarta Sans', fontSize: 32, fontWeight: 'bold', color: '#0F172A', padding: 4 },
        },
        {
          id: 'el_sec_table',
          type: 'table',
          x: 56,
          y: 136,
          w: 848,
          h: 312,
          rotation: 0,
          z: 2,
          tableData: [
            ['App', 'Access Controls', 'Key Safety Guarantee', 'Export Formats'],
            ['Docs', 'Owner / Editor / Viewer', 'Sanitized HTML & safe page print', '.docx, .md, .html, PDF'],
            ['Sheets', 'Owner / Editor / Viewer', 'CSV formula-injection escaping', '.xlsx, .csv, PDF'],
            ['Slides', 'Owner / Editor / Viewer', 'Scoped media & presenter isolation', '.pptx, .svg, PDF'],
            ['Forms', 'Creator / Public Respondent', 'Server strips quiz keys pre-submit', 'Live Sheet, .csv'],
          ],
          style: { fontFamily: 'DM Sans', fontSize: 15, color: '#0F172A' },
        },
      ],
    },
    {
      id: 'sl_next',
      background: '#112240',
      notes: 'Close with live demo instructions and invite Q&A.',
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
          folders: parsed.folders ?? {},
          activity_log: parsed.activity_log ?? {},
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

  getExplicitRoleForUser(docId: string, email: string): DocRole | null {
    const meta = this.getDocMeta(docId);
    if (!meta || !email) return null;
    if (email.toLowerCase() === meta.ownerEmail.toLowerCase()) return 'owner';
    const match = meta.sharedWith.find((p) => p.email.toLowerCase() === email.toLowerCase());
    return match ? match.role : null;
  }

  getRoleForUser(docId: string, email: string): DocRole {
    const meta = this.getDocMeta(docId);
    if (!meta) return 'viewer';
    const explicit = this.getExplicitRoleForUser(docId, email);
    if (explicit) return explicit;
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
    folderId?: string | null;
    sharedWith?: PermissionEntry[];
    linkAccess?: LinkAccessKind;
    linkRole?: Exclude<DocRole, 'owner'>;
    linkExpiresAt?: number | null;
    disableDownloadCopyPrint?: boolean;
  }): DocMeta {
    const id = input.id && isValidDocId(input.id) ? input.id : `${input.kind}-${crypto.randomBytes(5).toString('hex')}`;
    const now = Date.now();
    const meta: DocMeta = {
      id,
      kind: input.kind,
      title: input.title.trim() || `Untitled ${input.kind}`,
      ownerEmail: input.ownerEmail || 'anonymous@workdesk.local',
      ownerName: input.ownerName || 'Anonymous',
      folderId: input.folderId && this.db.folders[input.folderId] ? input.folderId : null,
      starred: Boolean(input.starred),
      trashed: false,
      sharedWith: input.sharedWith ?? [],
      linkAccess: input.linkAccess ?? 'restricted',
      linkRole: input.linkRole ?? 'viewer',
      linkExpiresAt: input.linkExpiresAt ?? null,
      disableDownloadCopyPrint: Boolean(input.disableDownloadCopyPrint),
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
    this.recordActivity(id, 'created', meta.ownerName, meta.ownerEmail, `Created ${meta.kind} "${meta.title}"`);
    this.schedulePersist();
    return meta;
  }

  updateDocMeta(
    id: string,
    patch: Partial<
      Pick<
        DocMeta,
        | 'title'
        | 'starred'
        | 'trashed'
        | 'sharedWith'
        | 'folderId'
        | 'linkAccess'
        | 'linkRole'
        | 'linkExpiresAt'
        | 'disableDownloadCopyPrint'
      >
    >,
  ): DocMeta | null {
    const meta = this.getDocMeta(id);
    if (!meta) return null;
    if (patch.title !== undefined) meta.title = patch.title.trim() || meta.title;
    if (patch.starred !== undefined) meta.starred = Boolean(patch.starred);
    if (patch.trashed !== undefined) meta.trashed = Boolean(patch.trashed);
    if (patch.sharedWith !== undefined) meta.sharedWith = patch.sharedWith;
    if (patch.folderId !== undefined) {
      meta.folderId = patch.folderId && this.db.folders[patch.folderId] ? patch.folderId : null;
    }
    if (patch.linkAccess !== undefined) meta.linkAccess = patch.linkAccess;
    if (patch.linkRole !== undefined) meta.linkRole = patch.linkRole;
    if (patch.linkExpiresAt !== undefined) meta.linkExpiresAt = patch.linkExpiresAt;
    if (patch.disableDownloadCopyPrint !== undefined) {
      meta.disableDownloadCopyPrint = Boolean(patch.disableDownloadCopyPrint);
    }
    meta.updatedAt = Date.now();
    this.schedulePersist();
    return meta;
  }

  // --- Folders (native workspace hierarchy with cycle prevention) ---
  listFolders(): FolderMeta[] {
    return Object.values(this.db.folders).sort((a, b) => a.name.localeCompare(b.name));
  }

  getFolder(id: string): FolderMeta | null {
    return this.db.folders[id] ?? null;
  }

  createFolder(input: {
    name: string;
    parentId?: string | null;
    ownerEmail: string;
    ownerName: string;
    color?: string;
  }): FolderMeta {
    const id = `fld-${crypto.randomBytes(5).toString('hex')}`;
    const now = Date.now();
    const parentId = input.parentId && this.db.folders[input.parentId] ? input.parentId : null;
    const folder: FolderMeta = {
      id,
      name: input.name.trim().slice(0, 100) || 'Untitled folder',
      parentId,
      ownerEmail: input.ownerEmail || 'anonymous@workdesk.local',
      ownerName: input.ownerName || 'Anonymous',
      color: input.color,
      createdAt: now,
      updatedAt: now,
    };
    this.db.folders[id] = folder;
    this.schedulePersist();
    return folder;
  }

  isFolderDescendant(candidateId: string, ancestorId: string): boolean {
    let curr: string | null = candidateId;
    const visited = new Set<string>();
    while (curr && !visited.has(curr)) {
      if (curr === ancestorId) return true;
      visited.add(curr);
      curr = this.db.folders[curr]?.parentId ?? null;
    }
    return false;
  }

  updateFolder(
    id: string,
    patch: { name?: string; parentId?: string | null; color?: string },
  ): { ok: true; folder: FolderMeta } | { ok: false; error: string; status: number } {
    const folder = this.db.folders[id];
    if (!folder) return { ok: false, error: 'Folder not found', status: 404 };
    if (patch.parentId !== undefined) {
      if (patch.parentId === null || patch.parentId === '') {
        folder.parentId = null;
      } else if (!this.db.folders[patch.parentId]) {
        return { ok: false, error: 'Destination folder not found', status: 404 };
      } else if (this.isFolderDescendant(patch.parentId, id)) {
        return { ok: false, error: 'Cannot move a folder into itself or a subfolder', status: 400 };
      } else {
        folder.parentId = patch.parentId;
      }
    }
    if (patch.name !== undefined) {
      const trimmed = patch.name.trim().slice(0, 100);
      if (trimmed) folder.name = trimmed;
    }
    if (patch.color !== undefined) {
      folder.color = patch.color;
    }
    folder.updatedAt = Date.now();
    this.schedulePersist();
    return { ok: true, folder };
  }

  deleteFolder(id: string): boolean {
    const folder = this.db.folders[id];
    if (!folder) return false;
    const parentId = folder.parentId ?? null;
    // Reparent children and contained documents cleanly so nothing is lost
    for (const child of Object.values(this.db.folders)) {
      if (child.parentId === id) child.parentId = parentId;
    }
    for (const doc of Object.values(this.db.doc_meta)) {
      if (doc.folderId === id) doc.folderId = parentId;
    }
    delete this.db.folders[id];
    this.schedulePersist();
    return true;
  }

  // --- Activity / audit trail ---
  recordActivity(
    docId: string,
    action: DocActivityEntry['action'],
    actorName: string,
    actorEmail: string,
    detail: string,
  ): DocActivityEntry {
    const entry: DocActivityEntry = {
      id: `act-${crypto.randomBytes(5).toString('hex')}`,
      docId,
      action,
      actorName: actorName || 'Anonymous',
      actorEmail: actorEmail || '',
      detail: detail.slice(0, 240),
      ts: Date.now(),
    };
    const list = this.db.activity_log[docId] ?? [];
    list.unshift(entry);
    if (list.length > 100) list.length = 100;
    this.db.activity_log[docId] = list;
    this.schedulePersist();
    return entry;
  }

  listActivity(docId: string): DocActivityEntry[] {
    return (this.db.activity_log[docId] ?? []).slice(0, 50);
  }

  // Lightweight plain-text extraction for server-side content search
  getSearchableText(docId: string): string {
    const meta = this.getDocMeta(docId);
    if (!meta) return '';
    const chunks: string[] = [meta.title, meta.ownerName, meta.ownerEmail];
    try {
      const ydoc = this.liveDocs.get(docId);
      if (ydoc) {
        if (meta.kind === 'doc') {
          const text = ydoc.getXmlFragment('default').toString().replace(/<[^>]+>/g, ' ');
          chunks.push(text.slice(0, 4000));
        } else if (meta.kind === 'slide') {
          const slidesArr = ydoc.getArray<SlidePage>('slides');
          slidesArr.forEach((s) => {
            if (s.notes) chunks.push(s.notes);
            for (const el of s.elements ?? []) {
              if (el.text) chunks.push(el.text);
            }
          });
        } else if (meta.kind === 'sheet') {
          const cellsRoot = ydoc.getMap<Y.Map<{ value?: unknown }>>('cells');
          let count = 0;
          cellsRoot.forEach((tab) => {
            tab.forEach((cell) => {
              if (count < 200 && cell?.value) {
                chunks.push(String(cell.value));
                count += 1;
              }
            });
          });
        }
      } else if (meta.kind === 'form') {
        const def = this.db.form_definition[docId];
        if (def) {
          chunks.push(def.description ?? '');
          for (const q of def.questions ?? []) chunks.push(q.title);
        }
      }
    } catch {
      // Ignore search indexing errors for individual docs
    }
    return chunks.join(' ').toLowerCase();
  }

  deleteDocPermanent(id: string): boolean {
    if (!this.db.doc_meta[id]) return false;
    delete this.db.doc_meta[id];
    delete this.db.form_definition[id];
    delete this.db.form_response[id];
    delete this.db.activity_log[id];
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
        for (const k of Array.from(dstMeta.keys())) {
          if (!srcMeta.has(k)) dstMeta.delete(k);
        }
        srcMeta.forEach((v, k) => dstMeta.set(k, v));
      } else {
        // Clone restored XML nodes & meta cleanly because Y.applyUpdate onto the live doc is a CRDT no-op for old versions
        const cloneXmlNode = (node: unknown): Y.XmlElement | Y.XmlText | null => {
          if (node instanceof Y.XmlText) {
            const copy = new Y.XmlText();
            const delta = node.toDelta();
            if (Array.isArray(delta) && delta.length > 0) copy.applyDelta(delta);
            return copy;
          }
          if (node instanceof Y.XmlElement) {
            const copy = new Y.XmlElement(node.nodeName);
            const attrs = node.getAttributes();
            for (const [k, v] of Object.entries(attrs)) {
              if (v !== undefined) copy.setAttribute(k, v as never);
            }
            const children: (Y.XmlElement | Y.XmlText)[] = [];
            node.toArray().forEach((child) => {
              const cloned = cloneXmlNode(child);
              if (cloned) children.push(cloned);
            });
            if (children.length > 0) copy.insert(0, children);
            return copy;
          }
          return null;
        };

        const dstFrag = live.getXmlFragment('default');
        const srcFrag = restoredDoc.getXmlFragment('default');
        if (dstFrag.length > 0) dstFrag.delete(0, dstFrag.length);
        const clonedNodes: (Y.XmlElement | Y.XmlText)[] = [];
        srcFrag.toArray().forEach((child) => {
          const cloned = cloneXmlNode(child);
          if (cloned) clonedNodes.push(cloned);
        });
        if (clonedNodes.length > 0) dstFrag.insert(0, clonedNodes);

        const dstMeta = live.getMap('meta');
        const srcMeta = restoredDoc.getMap('meta');
        for (const k of Array.from(dstMeta.keys())) {
          if (!srcMeta.has(k)) dstMeta.delete(k);
        }
        srcMeta.forEach((v, k) => dstMeta.set(k, v));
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

  addCommentReply(
    docId: string,
    threadId: string,
    input: { authorName: string; authorEmail: string; authorColor: string; body: string },
  ): CommentThread | null {
    const thread = this.db.comment_thread[threadId];
    if (!thread || thread.docId !== docId) return null;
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

  updateCommentStatus(docId: string, threadId: string, status: 'open' | 'resolved'): CommentThread | null {
    const thread = this.db.comment_thread[threadId];
    if (!thread || thread.docId !== docId) return null;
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
        const safeHeader = /^[=+\-@\t\r]/.test(h) ? `'${h}` : h;
        tabCells!.set(`0:${c}`, { value: safeHeader, style: { bold: true, bg: '#F0EBF8', color: '#4A2591' } });
      });

      // Find next empty row index
      let maxRow = 0;
      tabCells.forEach((_, key) => {
        const rowNum = Number(key.split(':')[0]);
        if (Number.isFinite(rowNum) && rowNum > maxRow) maxRow = rowNum;
      });
      const targetRow = maxRow + 1;
      rowValues.forEach((val, c) => {
        const safeVal = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
        tabCells!.set(`${targetRow}:${c}`, { value: safeVal });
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
        const safeHeader = /^[=+\-@\t\r]/.test(h) ? `'${h}` : h;
        tabCells.set(`0:${c}`, { value: safeHeader, style: { bold: true, bg: '#F0EBF8', color: '#4A2591' } });
      });
      responses.forEach((resp, rIdx) => {
        const rowVals = buildSheetRowFromResponse(def, resp);
        rowVals.forEach((val, c) => {
          const safeVal = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
          tabCells.set(`${rIdx + 1}:${c}`, { value: safeVal });
        });
      });
      cellsRoot.set(tabId, tabCells);
    }, 'forms-sync');

    this.saveSnapshot(sheetId, null, 'Forms sync');
  }
}
