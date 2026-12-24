import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { dedupeAwarenessUsers, resolveSyncBadgeState } from './workspaceDoc';
import {
  decodeDocRelativeAnchor,
  encodeDocRelativeAnchor,
  extractMentionTokens,
} from './commentAnchors';
import type { AwarenessUser, UserProfile } from '../types';

const selfUser: UserProfile = {
  id: 'u-self',
  name: 'Ada Lovelace',
  email: 'ada@workdesk.test',
  color: '#0B57D0',
};

const bobUser: UserProfile = {
  id: 'u-bob',
  name: 'Bob Builder',
  email: 'bob@workdesk.test',
  color: '#137333',
};

test('dedupeAwarenessUsers collapses multi-tab self and collaborator entries and prefers tabs with active selection', () => {
  const raw: AwarenessUser[] = [
    { clientId: 10, user: selfUser },
    { clientId: 11, user: { ...selfUser }, selection: { docPos: 24, docLabel: 'Intro' } },
    { clientId: 20, user: bobUser },
    { clientId: 21, user: { ...bobUser }, selection: { sheetId: 's1', sheetName: 'Data', cell: 'C4' } },
  ];

  const result = dedupeAwarenessUsers(raw, selfUser, 10);
  assert.equal(result.length, 2);

  const ada = result.find((u) => u.user.email === 'ada@workdesk.test');
  assert.ok(ada);
  assert.equal(ada.isSelf, true);
  assert.equal(ada.tabCount, 2);
  assert.equal(ada.selection?.docPos, 24);

  const bob = result.find((u) => u.user.email === 'bob@workdesk.test');
  assert.ok(bob);
  assert.equal(bob.isSelf, false);
  assert.equal(bob.tabCount, 2);
  assert.equal(bob.selection?.cell, 'C4');
});

test('resolveSyncBadgeState maps all four required sync states accurately', () => {
  const base = {
    connected: true,
    offlineMode: false,
    saving: false,
    pendingUpdates: 0,
  };

  assert.equal(resolveSyncBadgeState(base), 'saved');
  assert.equal(resolveSyncBadgeState({ ...base, saving: true }), 'saving');
  assert.equal(resolveSyncBadgeState({ ...base, pendingUpdates: 2 }), 'saving');
  assert.equal(
    resolveSyncBadgeState({ ...base, connected: false, offlineMode: true, pendingUpdates: 3 }),
    'offline',
  );
  assert.equal(resolveSyncBadgeState({ ...base, connected: false }), 'reconnecting');
});

test('encodeDocRelativeAnchor and decodeDocRelativeAnchor survive concurrent insertions before the range', () => {
  const docA = new Y.Doc();
  const docB = new Y.Doc();
  const textA = docA.getText('body');
  const textB = docB.getText('body');

  textA.insert(0, 'Quarterly roadmap review');
  Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));

  // Anchor "roadmap" (indices 10..17)
  const anchor = encodeDocRelativeAnchor(textA, 10, 17);
  assert.equal(anchor.kind, 'doc');

  // Collaborator B concurrently inserts prefix before the anchored word
  textB.insert(0, '2026 Draft: ');
  Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB));

  const resolved = decodeDocRelativeAnchor(docA, anchor);
  assert.ok(resolved);
  assert.equal(textA.toString().slice(resolved.from, resolved.to), 'roadmap');
});

test('extractMentionTokens extracts unique normalized mention tokens', () => {
  const tokens = extractMentionTokens('Hey @alice@example.com and @bob, please ask @ALICE@example.com');
  assert.deepEqual(tokens, ['alice@example.com', 'bob']);
});
