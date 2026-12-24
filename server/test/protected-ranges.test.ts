import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import {
  captureProtectionSnapshots,
  enforceProtectedRangesAfterUpdate,
} from '../src/ws/protectedRangesGuard.ts';
import type { CellData, SheetMeta } from '../../src/lib/types.ts';

function buildProtectedWorkbook(): Y.Doc {
  const doc = new Y.Doc();
  doc.transact(() => {
    const sheets = doc.getArray<SheetMeta>('sheets');
    sheets.push([
      {
        id: 's1',
        name: 'Sheet1',
        rowCount: 10,
        colCount: 10,
        frozenRows: 1,
        frozenCols: 0,
        colWidths: {},
        rowHeights: {},
        protectedRanges: [
          {
            id: 'pr1',
            range: 'A1:B2',
            r1Id: 'r0',
            c1Id: 'c0',
            r2Id: 'r1',
            c2Id: 'c1',
            allowedEmails: ['finance@example.com'],
          },
        ],
      },
    ]);
    const rOrder = new Y.Array<string>();
    rOrder.push(['r0', 'r1', 'r2', 'r3']);
    doc.getMap<Y.Array<string>>('rowOrder').set('s1', rOrder);

    const cOrder = new Y.Array<string>();
    cOrder.push(['c0', 'c1', 'c2', 'c3']);
    doc.getMap<Y.Array<string>>('colOrder').set('s1', cOrder);

    const sm = new Y.Map<CellData>();
    sm.set('r0:c0', { value: 'LOCKED' });
    sm.set('r2:c2', { value: 'OPEN' });
    sm.set('0:1', { value: 'LEGACY_LOCKED' });
    doc.getMap<Y.Map<CellData>>('cells').set('s1', sm);
  });
  return doc;
}

test('reverts unauthorized edits inside protected ranges (stable and legacy keys)', () => {
  const doc = buildProtectedWorkbook();
  const snaps = captureProtectionSnapshots(doc);

  doc.transact(() => {
    const sm = doc.getMap<Y.Map<CellData>>('cells').get('s1')!;
    sm.set('r0:c0', { value: 'TAMPERED' });
    sm.set('0:1', { value: 'LEGACY_TAMPERED' });
    sm.set('r2:c2', { value: 'ALLOWED_EDIT' });
  });

  const res = enforceProtectedRangesAfterUpdate(doc, snaps, {
    email: 'intruder@example.com',
    role: 'editor',
  });

  assert.equal(res.rejectedCount, 2);
  assert.ok(res.correctionUpdate && res.correctionUpdate.byteLength > 0);

  const sm = doc.getMap<Y.Map<CellData>>('cells').get('s1')!;
  assert.equal(sm.get('r0:c0')?.value, 'LOCKED');
  assert.equal(sm.get('0:1')?.value, 'LEGACY_LOCKED');
  assert.equal(sm.get('r2:c2')?.value, 'ALLOWED_EDIT');
});

test('allows owner and allowedEmails to modify protected ranges', () => {
  const doc = buildProtectedWorkbook();
  const snapsOwner = captureProtectionSnapshots(doc);
  doc.transact(() => {
    doc.getMap<Y.Map<CellData>>('cells').get('s1')!.set('r0:c0', { value: 'OWNER_OK' });
  });
  const ownerRes = enforceProtectedRangesAfterUpdate(doc, snapsOwner, {
    email: 'owner@example.com',
    role: 'owner',
  });
  assert.equal(ownerRes.rejectedCount, 0);
  assert.equal(doc.getMap<Y.Map<CellData>>('cells').get('s1')!.get('r0:c0')?.value, 'OWNER_OK');

  const snapsAllowed = captureProtectionSnapshots(doc);
  doc.transact(() => {
    doc.getMap<Y.Map<CellData>>('cells').get('s1')!.set('r0:c0', { value: 'FINANCE_OK' });
  });
  const allowedRes = enforceProtectedRangesAfterUpdate(doc, snapsAllowed, {
    email: 'FINANCE@example.com',
    role: 'editor',
  });
  assert.equal(allowedRes.rejectedCount, 0);
  assert.equal(doc.getMap<Y.Map<CellData>>('cells').get('s1')!.get('r0:c0')?.value, 'FINANCE_OK');
});

test('prevents non-owners from deleting protectedRanges metadata', () => {
  const doc = buildProtectedWorkbook();
  const snaps = captureProtectionSnapshots(doc);

  doc.transact(() => {
    const sheets = doc.getArray<SheetMeta>('sheets');
    const cur = sheets.get(0);
    sheets.delete(0, 1);
    sheets.insert(0, [{ ...cur, protectedRanges: [] }]);
  });

  const res = enforceProtectedRangesAfterUpdate(doc, snaps, {
    email: 'editor@example.com',
    role: 'editor',
  });

  assert.equal(res.rejectedCount, 1);
  assert.equal(doc.getArray<SheetMeta>('sheets').get(0).protectedRanges?.length, 1);
});
