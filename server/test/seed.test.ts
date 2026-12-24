import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WorkspaceStore } from '../src/store.ts';
import { DEMO_SEED_VERSION, shouldSeedDemoWorkspace } from '../src/seeds/demo-workspace.seed.ts';

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'workdesk-seed-test-'));
}

test('shouldSeedDemoWorkspace defaults to true and honors false flags', () => {
  assert.equal(shouldSeedDemoWorkspace({}), true);
  assert.equal(shouldSeedDemoWorkspace({ WORKDESK_SEED_ON_BOOT: 'true' }), true);
  assert.equal(shouldSeedDemoWorkspace({ WORKDESK_SEED_ON_BOOT: 'false' }), false);
  assert.equal(shouldSeedDemoWorkspace({ WORKDESK_SEED_ON_BOOT: '0' }), false);
  assert.equal(shouldSeedDemoWorkspace({ WORKDESK_SEED_ON_BOOT: 'no' }), false);
});

test('WorkspaceStore seeds demo docs once with isPublicDemo and respects seededVersion after deletes', () => {
  const dir = makeTempDir();
  try {
    const store1 = new WorkspaceStore({ dataDir: dir });
    const docs1 = store1.listDocs();
    assert.ok(docs1.length > 0, 'fresh store should seed demo documents');
    assert.ok(
      docs1.every((doc) => doc.isPublicDemo === true),
      'seeded demo documents should be tagged isPublicDemo: true'
    );

    const persisted = JSON.parse(fs.readFileSync(store1.getStorePath(), 'utf8'));
    assert.equal(persisted.seededVersion, DEMO_SEED_VERSION);

    // Delete all docs and flush; reopening must NOT re-seed because seededVersion is already set
    for (const doc of docs1) {
      store1.deleteDocPermanent(doc.id);
    }
    store1.flushToDisk();
    assert.equal(store1.listDocs().length, 0);

    const store2 = new WorkspaceStore({ dataDir: dir });
    assert.equal(store2.listDocs().length, 0, 'store with seededVersion should not re-seed when empty');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('WorkspaceStore skips demo seeding when WORKDESK_SEED_ON_BOOT=false', () => {
  const dir = makeTempDir();
  const prev = process.env.WORKDESK_SEED_ON_BOOT;
  process.env.WORKDESK_SEED_ON_BOOT = 'false';
  try {
    const store = new WorkspaceStore({ dataDir: dir });
    assert.equal(store.listDocs().length, 0);
    const persisted = JSON.parse(fs.readFileSync(store.getStorePath(), 'utf8'));
    assert.equal(persisted.seededVersion, DEMO_SEED_VERSION);
  } finally {
    if (prev === undefined) {
      delete process.env.WORKDESK_SEED_ON_BOOT;
    } else {
      process.env.WORKDESK_SEED_ON_BOOT = prev;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
