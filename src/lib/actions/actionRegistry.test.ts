import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ActionRegistry,
  formatShortcut,
  fuzzyScore,
  isExportBlocked,
  registerSharedActions,
  type ActionContext,
} from './actionRegistry';
import type { DocMeta } from '../types';

function makeMeta(overrides: Partial<DocMeta> = {}): DocMeta {
  return {
    id: 'doc-1',
    kind: 'doc',
    title: 'Spec Document',
    ownerName: 'Owner',
    ownerEmail: 'owner@example.com',
    starred: false,
    trashed: false,
    linkAccess: 'restricted',
    linkRole: 'viewer',
    sharedWith: [],
    disableDownloadCopyPrint: false,
    securityRestrictions: { disableViewerDownloadPrintCopy: false },
    latestSnapshotId: null,
    updateCount: 0,
    schemaVersion: 1,
    updatedAt: Date.now(),
    createdAt: Date.now(),
    ...overrides,
  };
}

function makeCtx(overrides: Partial<ActionContext> = {}): ActionContext {
  const meta = overrides.meta ?? makeMeta();
  const role = overrides.role ?? 'editor';
  return {
    kind: 'doc',
    meta,
    role,
    canEdit: role === 'owner' || role === 'editor',
    blockExport: isExportBlocked(meta, role),
    syncStatus: {
      connected: true,
      synced: true,
      offlineMode: false,
      reconnecting: false,
      saving: false,
      pendingUpdates: 0,
      syncState: 'saved',
      lastSavedAt: Date.now(),
      error: null,
    },
    locale: 'en',
    t: (key) => key,
    openShare: () => {},
    openMove: () => {},
    openDetails: () => {},
    openComments: () => {},
    openHistory: () => {},
    openCommandPalette: () => {},
    openSharedDialog: () => {},
    toggleOffline: () => {},
    toggleFullscreen: () => {},
    copyShareLink: () => {},
    printDocument: () => {},
    ...overrides,
  };
}

test('formatShortcut formats OS-accurate badges for macOS vs Windows/Linux', () => {
  assert.equal(formatShortcut('Mod+K', true), '⌘K');
  assert.equal(formatShortcut('Mod+Shift+V', true), '⌘⇧V');
  assert.equal(formatShortcut('Alt+/', true), '⌥/');
  assert.equal(formatShortcut('Mod+K', false), 'Ctrl+K');
  assert.equal(formatShortcut('Mod+Shift+V', false), 'Ctrl+Shift+V');
  assert.equal(formatShortcut('Alt+/', false), 'Alt+/');
  assert.equal(formatShortcut(undefined, true), undefined);
});

test('fuzzyScore rewards exact, prefix, and subsequence matches', () => {
  assert.ok(fuzzyScore('Move', 'Move to trash') > fuzzyScore('Move', 'Remove formatting'));
  assert.ok(fuzzyScore('mkc', 'Make a copy') > 0);
  assert.equal(fuzzyScore('xyz', 'Print document'), -1);
  assert.ok(fuzzyScore('', 'Anything') >= 0);
});

test('isExportBlocked enforces security restrictions only for viewers and commenters', () => {
  const lockedMeta = makeMeta({
    disableDownloadCopyPrint: true,
    securityRestrictions: { disableViewerDownloadPrintCopy: true },
  });
  assert.equal(isExportBlocked(lockedMeta, 'viewer'), true);
  assert.equal(isExportBlocked(lockedMeta, 'commenter'), true);
  assert.equal(isExportBlocked(lockedMeta, 'editor'), false);
  assert.equal(isExportBlocked(lockedMeta, 'owner'), false);

  const openMeta = makeMeta({
    disableDownloadCopyPrint: false,
    securityRestrictions: { disableViewerDownloadPrintCopy: false },
  });
  assert.equal(isExportBlocked(openMeta, 'viewer'), false);
});

test('ActionRegistry enforces role-aware enabling and disabled reasons for shared actions', () => {
  const registry = new ActionRegistry();
  registerSharedActions(registry);

  const lockedMeta = makeMeta({
    disableDownloadCopyPrint: true,
    securityRestrictions: { disableViewerDownloadPrintCopy: true },
  });
  const viewerLockedCtx = makeCtx({
    role: 'viewer',
    canEdit: false,
    meta: lockedMeta,
    blockExport: isExportBlocked(lockedMeta, 'viewer'),
    onUndo: () => {},
    onPaste: () => {},
    onPastePlain: () => {},
    onRename: () => {},
  });

  const commands = registry.resolveCommands(viewerLockedCtx);
  const byId = new Map(commands.map((c) => [c.id, c]));

  assert.equal(byId.get('file.trash')?.disabled, true);
  assert.equal(byId.get('file.trash')?.disabledReason, 'reasonOwnerOnly');

  assert.equal(byId.get('file.print')?.disabled, true);
  assert.equal(byId.get('file.print')?.disabledReason, 'reasonRestrictedExport');

  assert.equal(byId.get('edit.undo')?.disabled, true);
  assert.equal(byId.get('edit.undo')?.disabledReason, 'reasonReadOnly');

  assert.equal(byId.get('file.makeCopy')?.disabled, true);
  assert.equal(byId.get('file.makeCopy')?.disabledReason, 'reasonRestrictedExport');
  assert.equal(byId.get('help.searchMenus')?.disabled, false);

  const editorCommands = registry.resolveCommands(makeCtx({ role: 'editor', canEdit: true, meta: lockedMeta }));
  const editorById = new Map(editorCommands.map((c) => [c.id, c]));
  assert.equal(editorById.get('file.trash')?.disabled, true);
  assert.equal(editorById.get('file.trash')?.disabledReason, 'reasonOwnerOnly');

  const ownerCtx = makeCtx({
    role: 'owner',
    canEdit: true,
    meta: lockedMeta,
    blockExport: isExportBlocked(lockedMeta, 'owner'),
    onUndo: () => {},
  });
  const ownerMenus = registry.resolveMenus(ownerCtx);
  const fileMenu = ownerMenus.find((m) => m.id === 'file');
  assert.ok(fileMenu);
  const trashItem = fileMenu.items.find((i) => i.id === 'file.trash');
  assert.equal(trashItem?.disabled, false);
});
