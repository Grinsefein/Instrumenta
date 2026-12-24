import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as Y from 'yjs';
import {
  addDocTabToDoc,
  deleteDocTabFromDoc,
  duplicateDocTabInDoc,
  ensureDocTabsMigrated,
  flattenDocTabs,
  getDocTabContent,
  getDocTabsArray,
  readDocTabs,
  renameDocTabInDoc,
  setDocTabContent,
} from './docTabs.ts';

describe('ensureDocTabsMigrated', () => {
  it('auto-migrates a legacy single-body doc into tabs: Y.Array with one Main tab', () => {
    const doc = new Y.Doc();
    doc.getXmlFragment('default'); // legacy body
    const tabs = ensureDocTabsMigrated(doc);
    assert.equal(tabs.length, 1);
    assert.equal(tabs[0].id, 'tab_main');
    assert.equal(tabs[0].title, 'Main');
    assert.equal(tabs[0].parentId, null);
    assert.equal(getDocTabsArray(doc).length, 1);
  });

  it('auto-migrates legacy meta.docTabs JSON + docTabContents map', () => {
    const doc = new Y.Doc();
    doc.getMap('meta').set(
      'docTabs',
      JSON.stringify([
        { id: 't1', title: 'Overview', parentId: null },
        { id: 't2', title: 'Details', parentId: 't1' },
      ]),
    );
    doc.getMap<string>('docTabContents').set('t1', '<h1>Overview</h1>');
    doc.getMap<string>('docTabContents').set('t2', '<p>Body</p>');

    const tabs = ensureDocTabsMigrated(doc);
    assert.deepEqual(tabs, [
      { id: 't1', title: 'Overview', parentId: null },
      { id: 't2', title: 'Details', parentId: 't1' },
    ]);
    assert.equal(getDocTabContent(doc, 't1'), '<h1>Overview</h1>');
    assert.equal(getDocTabContent(doc, 't2'), '<p>Body</p>');
  });
});

describe('Document Tabs CRUD on Y.Array', () => {
  it('adds, renames, duplicates, saves content, and deletes tabs cleanly', () => {
    const doc = new Y.Doc();
    ensureDocTabsMigrated(doc);

    const added = addDocTabToDoc(doc, {
      parentId: 'tab_main',
      activeTabId: 'tab_main',
      activeTabHtml: '<h1>Main</h1>',
      title: 'Specs',
      id: 'tab_specs',
    });
    assert.equal(added.tab.parentId, 'tab_main');
    assert.equal(getDocTabContent(doc, 'tab_main'), '<h1>Main</h1>');

    renameDocTabInDoc(doc, 'tab_specs', 'Technical Specs');
    assert.equal(readDocTabs(doc).find((t) => t.id === 'tab_specs')?.title, 'Technical Specs');

    setDocTabContent(doc, 'tab_specs', '<h2>API</h2>');
    const dup = duplicateDocTabInDoc(doc, 'tab_specs', {
      activeTabId: null,
      copyId: 'tab_specs_copy',
    });
    assert.equal(dup.tab?.title, 'Technical Specs copy');
    assert.equal(getDocTabContent(doc, 'tab_specs_copy'), '<h2>API</h2>');

    // Add child under Technical Specs, then delete parent and ensure child reparents.
    addDocTabToDoc(doc, {
      parentId: 'tab_specs',
      activeTabId: 'tab_specs',
      title: 'Child',
      id: 'tab_child',
    });
    const del = deleteDocTabFromDoc(doc, 'tab_specs', 'tab_specs');
    assert.equal(del.deleted, true);
    assert.equal(del.nextActiveId, 'tab_main');
    assert.equal(del.nextActiveHtml, '<h1>Main</h1>');
    assert.equal(readDocTabs(doc).find((t) => t.id === 'tab_child')?.parentId, 'tab_main');
  });

  it('refuses to delete the last remaining tab', () => {
    const doc = new Y.Doc();
    ensureDocTabsMigrated(doc);
    const res = deleteDocTabFromDoc(doc, 'tab_main', 'tab_main');
    assert.equal(res.deleted, false);
    assert.equal(readDocTabs(doc).length, 1);
  });

  it('syncs Y.Array tabs across Yjs peers', () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    ensureDocTabsMigrated(docA);
    addDocTabToDoc(docA, { parentId: null, activeTabId: 'tab_main', title: 'Notes', id: 'tab_notes' });
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));
    assert.deepEqual(
      readDocTabs(docB).map((t) => t.title),
      ['Main', 'Notes'],
    );
  });
});

describe('flattenDocTabs', () => {
  it('orders nested tabs and handles cycles without hanging', () => {
    const flat = flattenDocTabs([
      { id: 'a', title: 'A', parentId: null },
      { id: 'b', title: 'B', parentId: 'a' },
      { id: 'c', title: 'C', parentId: 'd' },
      { id: 'd', title: 'D', parentId: 'c' },
    ]);
    assert.deepEqual(
      flat.map((x) => `${x.tab.id}:${x.depth}`),
      ['a:0', 'b:1', 'c:0', 'd:0'],
    );
  });
});
