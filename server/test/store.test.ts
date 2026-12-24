import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as Y from 'yjs';
import { STORE_SCHEMA_VERSION, WorkspaceStore } from '../src/store.ts';
import {
  DOC_TEMPLATE_HTML,
  buildSeedFormDefinition,
  seedSheetWorkbook,
  seedSlidesDeck,
} from '../src/seeds/templates.seed.ts';

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'workdesk-store-test-'));
}

test('fresh store persists schemaVersion and creates rolling backup on subsequent flush', () => {
  const dir = makeTempDir();
  try {
    const storePath = path.join(dir, 'workspace-store.json');
    const bakPath = path.join(dir, 'workspace-store.bak.json');
    const store = new WorkspaceStore({ dataDir: dir, storePath });

    const initial = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    assert.equal(initial.schemaVersion, STORE_SCHEMA_VERSION);
    const initialCount = Object.keys(initial.doc_meta).length;
    assert.ok(initialCount > 0);

    // Mutate and flush so the previous store file is retained as workspace-store.bak.json
    store.createDoc({
      id: 'new-doc-after-boot',
      kind: 'doc',
      title: 'Backup Check Doc',
      ownerName: 'Tester',
      ownerEmail: 'tester@example.com',
      templateId: 'doc-blank',
    });
    store.flushToDisk();

    assert.ok(fs.existsSync(bakPath), 'rolling backup file should exist after overwrite');
    const backup = JSON.parse(fs.readFileSync(bakPath, 'utf8'));
    assert.equal(backup.schemaVersion, STORE_SCHEMA_VERSION);
    assert.ok(!('new-doc-after-boot' in backup.doc_meta), 'backup should hold the pre-overwrite state');

    const latest = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    assert.ok('new-doc-after-boot' in latest.doc_meta);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('corrupt JSON throws fatal error, preserves original file, and copies corrupt backup', () => {
  const dir = makeTempDir();
  const prevReset = process.env.ALLOW_CORRUPT_STORE_RESET;
  delete process.env.ALLOW_CORRUPT_STORE_RESET;
  try {
    const storePath = path.join(dir, 'workspace-store.json');
    const corruptContent = '{not valid json!!!';
    fs.writeFileSync(storePath, corruptContent, 'utf8');

    assert.throws(
      () => new WorkspaceStore({ dataDir: dir, storePath }),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.match(err.message, /ALLOW_CORRUPT_STORE_RESET=1/);
        assert.match(err.message, /corrupt\./);
        return true;
      }
    );

    assert.equal(fs.readFileSync(storePath, 'utf8'), corruptContent, 'original corrupt file must not be overwritten');
    const files = fs.readdirSync(dir);
    const quarantined = files.filter((f) => /^workspace-store\.corrupt\.\d+(-\d+)?\.json$/.test(f));
    assert.equal(quarantined.length, 1, 'exactly one quarantined corrupt copy should be created');
    assert.equal(fs.readFileSync(path.join(dir, quarantined[0]), 'utf8'), corruptContent);
  } finally {
    if (prevReset === undefined) {
      delete process.env.ALLOW_CORRUPT_STORE_RESET;
    } else {
      process.env.ALLOW_CORRUPT_STORE_RESET = prevReset;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('schema validation failure throws fatal error and quarantines invalid file', () => {
  const dir = makeTempDir();
  const prevReset = process.env.ALLOW_CORRUPT_STORE_RESET;
  delete process.env.ALLOW_CORRUPT_STORE_RESET;
  try {
    const storePath = path.join(dir, 'workspace-store.json');
    const invalidSchema = JSON.stringify({ schemaVersion: 1, doc_meta: 'not-an-object' });
    fs.writeFileSync(storePath, invalidSchema, 'utf8');

    assert.throws(
      () => new WorkspaceStore({ dataDir: dir, storePath }),
      /doc_meta/
    );

    assert.equal(fs.readFileSync(storePath, 'utf8'), invalidSchema);
    const quarantined = fs
      .readdirSync(dir)
      .filter((f) => /^workspace-store\.corrupt\.\d+(-\d+)?\.json$/.test(f));
    assert.equal(quarantined.length, 1);
    assert.equal(fs.readFileSync(path.join(dir, quarantined[0]), 'utf8'), invalidSchema);
  } finally {
    if (prevReset === undefined) {
      delete process.env.ALLOW_CORRUPT_STORE_RESET;
    } else {
      process.env.ALLOW_CORRUPT_STORE_RESET = prevReset;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('ALLOW_CORRUPT_STORE_RESET=1 quarantines corrupt store and resets cleanly', () => {
  const dir = makeTempDir();
  const prevReset = process.env.ALLOW_CORRUPT_STORE_RESET;
  process.env.ALLOW_CORRUPT_STORE_RESET = '1';
  try {
    const storePath = path.join(dir, 'workspace-store.json');
    const corruptContent = '[]';
    fs.writeFileSync(storePath, corruptContent, 'utf8');

    const store = new WorkspaceStore({ dataDir: dir, storePath });
    assert.ok(store.listDocs().length > 0, 'store should recover with a valid fresh state');

    const recovered = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    assert.equal(recovered.schemaVersion, STORE_SCHEMA_VERSION);

    const quarantined = fs
      .readdirSync(dir)
      .filter((f) => /^workspace-store\.corrupt\.\d+(-\d+)?\.json$/.test(f));
    assert.equal(quarantined.length, 1);
    assert.equal(fs.readFileSync(path.join(dir, quarantined[0]), 'utf8'), corruptContent);
  } finally {
    if (prevReset === undefined) {
      delete process.env.ALLOW_CORRUPT_STORE_RESET;
    } else {
      process.env.ALLOW_CORRUPT_STORE_RESET = prevReset;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('extracted template seed module populates docs, sheets, slides, and forms independently', () => {
  assert.ok(typeof DOC_TEMPLATE_HTML['doc-brief'] === 'string' && DOC_TEMPLATE_HTML['doc-brief'].length > 0);

  const sheetDoc = new Y.Doc();
  seedSheetWorkbook(sheetDoc, 'sheet-sales');
  assert.ok(sheetDoc.getArray('sheets').length >= 1, 'sales sheet seed should create at least one tab');

  const slideDoc = new Y.Doc();
  seedSlidesDeck(slideDoc, 'slide-blank');
  assert.equal(slideDoc.getArray('slides').length, 1, 'blank deck seed should create one title slide');

  const formDef = buildSeedFormDefinition('test-form-id', 'form-feedback');
  assert.equal(formDef.docId, 'test-form-id');
  assert.ok(formDef.questions.length > 0, 'feedback form seed should include questions');
});
