import * as Y from 'yjs';

export interface DocTabMeta {
  id: string;
  title: string;
  parentId: string | null;
}

export interface FlattenedDocTab {
  tab: DocTabMeta;
  depth: number;
}

export const DOC_TABS_ARRAY_KEY = 'tabs';
const LEGACY_TABS_META_KEY = 'docTabs';
const LEGACY_TAB_CONTENTS_KEY = 'docTabContents';

export function makeDocTabId(): string {
  return `tab_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function getDocTabsArray(doc: Y.Doc): Y.Array<Y.Map<unknown>> {
  return doc.getArray<Y.Map<unknown>>(DOC_TABS_ARRAY_KEY);
}

function createTabMap(tab: DocTabMeta, content = '<p></p>'): Y.Map<unknown> {
  const m = new Y.Map<unknown>();
  m.set('id', tab.id);
  m.set('title', tab.title);
  m.set('parentId', tab.parentId);
  m.set('content', content);
  return m;
}

function readTabMap(m: Y.Map<unknown>): DocTabMeta | null {
  if (!(m instanceof Y.Map)) return null;
  const id = m.get('id');
  const title = m.get('title');
  if (typeof id !== 'string' || !id.trim() || typeof title !== 'string') return null;
  const parentId = m.get('parentId');
  return {
    id,
    title,
    parentId: typeof parentId === 'string' && parentId.trim() ? parentId : null,
  };
}

export function readDocTabs(doc: Y.Doc): DocTabMeta[] {
  const arr = getDocTabsArray(doc);
  const out: DocTabMeta[] = [];
  arr.forEach((entry) => {
    const tab = readTabMap(entry);
    if (tab) out.push(tab);
  });
  return out;
}

export function findDocTabMap(doc: Y.Doc, id: string): { map: Y.Map<unknown>; index: number } | null {
  const arr = getDocTabsArray(doc);
  for (let i = 0; i < arr.length; i++) {
    const entry = arr.get(i);
    if (entry instanceof Y.Map && entry.get('id') === id) {
      return { map: entry, index: i };
    }
  }
  return null;
}

export function getDocTabContent(doc: Y.Doc, id: string): string {
  const found = findDocTabMap(doc, id);
  if (found) {
    const content = found.map.get('content');
    if (typeof content === 'string') return content;
  }
  const legacy = doc.getMap<string>(LEGACY_TAB_CONTENTS_KEY).get(id);
  return typeof legacy === 'string' ? legacy : '<p></p>';
}

export function setDocTabContent(doc: Y.Doc, id: string, html: string): void {
  const found = findDocTabMap(doc, id);
  if (!found) return;
  found.map.set('content', html || '<p></p>');
}

/**
 * Ensure `tabs: Y.Array<Y.Map>` is populated on the root Yjs doc.
 * Backward-compatible auto-migration:
 * 1. If `tabs` already has entries, does nothing.
 * 2. If legacy `meta.docTabs` JSON + `docTabContents` exist, migrates them cleanly.
 * 3. Otherwise creates a single `Main` tab representing the existing live fragment.
 */
export function ensureDocTabsMigrated(doc: Y.Doc): DocTabMeta[] {
  const arr = getDocTabsArray(doc);
  if (arr.length > 0) return readDocTabs(doc);

  const metaMap = doc.getMap<unknown>('meta');
  const legacyRaw = metaMap.get(LEGACY_TABS_META_KEY);
  const legacyContents = doc.getMap<string>(LEGACY_TAB_CONTENTS_KEY);

  let migrated: DocTabMeta[] = [];
  if (typeof legacyRaw === 'string') {
    try {
      const parsed = JSON.parse(legacyRaw) as unknown;
      if (Array.isArray(parsed)) {
        migrated = parsed
          .filter(
            (t): t is DocTabMeta =>
              !!t &&
              typeof t === 'object' &&
              typeof (t as DocTabMeta).id === 'string' &&
              typeof (t as DocTabMeta).title === 'string',
          )
          .map((t) => ({
            id: t.id,
            title: t.title,
            parentId: typeof t.parentId === 'string' && t.parentId.trim() ? t.parentId : null,
          }));
      }
    } catch {
      migrated = [];
    }
  }

  if (migrated.length === 0) {
    migrated = [{ id: 'tab_main', title: 'Main', parentId: null }];
  }

  doc.transact(() => {
    if (arr.length > 0) return;
    for (const tab of migrated) {
      const legacyHtml = legacyContents.get(tab.id);
      arr.push([createTabMap(tab, typeof legacyHtml === 'string' ? legacyHtml : '<p></p>')]);
    }
  });

  return readDocTabs(doc);
}

export function addDocTabToDoc(
  doc: Y.Doc,
  params: {
    parentId: string | null;
    activeTabId: string | null;
    activeTabHtml?: string;
    title?: string;
    id?: string;
  },
): { tab: DocTabMeta; tabs: DocTabMeta[] } {
  const existing = ensureDocTabsMigrated(doc);
  const parent = params.parentId && existing.some((t) => t.id === params.parentId) ? params.parentId : null;
  const base = parent ? (existing.find((t) => t.id === parent)?.title ?? 'Tab') : 'Tab';
  const title = (params.title ?? (parent ? `${base} subtab` : `Tab ${existing.length + 1}`)).trim().slice(0, 120) || 'Tab';
  const tab: DocTabMeta = { id: params.id ?? makeDocTabId(), title, parentId: parent };

  doc.transact(() => {
    if (params.activeTabId && params.activeTabHtml !== undefined) {
      setDocTabContent(doc, params.activeTabId, params.activeTabHtml);
    }
    getDocTabsArray(doc).push([createTabMap(tab, '<p></p>')]);
  });

  return { tab, tabs: readDocTabs(doc) };
}

export function renameDocTabInDoc(doc: Y.Doc, id: string, title: string): DocTabMeta[] {
  const clean = title.trim().slice(0, 120);
  if (!clean) return readDocTabs(doc);
  const found = findDocTabMap(doc, id);
  if (found) {
    doc.transact(() => {
      found.map.set('title', clean);
    });
  }
  return readDocTabs(doc);
}

export function duplicateDocTabInDoc(
  doc: Y.Doc,
  id: string,
  params: { activeTabId: string | null; activeTabHtml?: string; copyId?: string },
): { tab: DocTabMeta | null; tabs: DocTabMeta[] } {
  const existing = ensureDocTabsMigrated(doc);
  const source = existing.find((t) => t.id === id);
  if (!source) return { tab: null, tabs: existing };

  const copy: DocTabMeta = {
    id: params.copyId ?? makeDocTabId(),
    title: `${source.title} copy`.slice(0, 120),
    parentId: source.parentId,
  };
  const html = id === params.activeTabId && params.activeTabHtml !== undefined
    ? params.activeTabHtml
    : getDocTabContent(doc, id);

  doc.transact(() => {
    const arr = getDocTabsArray(doc);
    const sourceEntry = findDocTabMap(doc, id);
    const insertAt = sourceEntry ? sourceEntry.index + 1 : arr.length;
    arr.insert(insertAt, [createTabMap(copy, html)]);
  });

  return { tab: copy, tabs: readDocTabs(doc) };
}

export function deleteDocTabFromDoc(
  doc: Y.Doc,
  id: string,
  activeTabId: string | null,
): { deleted: boolean; nextActiveId: string | null; nextActiveHtml: string | null; tabs: DocTabMeta[] } {
  const existing = readDocTabs(doc);
  if (existing.length <= 1) {
    return { deleted: false, nextActiveId: activeTabId, nextActiveHtml: null, tabs: existing };
  }
  const found = findDocTabMap(doc, id);
  if (!found) {
    return { deleted: false, nextActiveId: activeTabId, nextActiveHtml: null, tabs: existing };
  }
  const targetParentId = readTabMap(found.map)?.parentId ?? null;
  const remaining = existing.filter((t) => t.id !== id);
  const wasActive = id === activeTabId;
  const nextActiveId = (wasActive ? remaining[0]?.id : activeTabId) ?? remaining[0]?.id ?? null;
  const nextActiveHtml = wasActive && nextActiveId ? getDocTabContent(doc, nextActiveId) : null;

  doc.transact(() => {
    const arr = getDocTabsArray(doc);
    // Re-parent any direct children to the deleted tab's parent so they stay nested sensibly.
    arr.forEach((entry) => {
      if (entry instanceof Y.Map && entry.get('parentId') === id) {
        entry.set('parentId', targetParentId);
      }
    });
    const current = findDocTabMap(doc, id);
    if (current) arr.delete(current.index, 1);
  });

  return { deleted: true, nextActiveId, nextActiveHtml, tabs: readDocTabs(doc) };
}

/**
 * Flatten tabs into visual tree order with depth, tolerating orphans or parent cycles.
 */
export function flattenDocTabs(tabs: DocTabMeta[]): FlattenedDocTab[] {
  const result: FlattenedDocTab[] = [];
  const byParent = new Map<string | null, DocTabMeta[]>();
  const ids = new Set(tabs.map((t) => t.id));
  for (const tab of tabs) {
    const parent = tab.parentId && ids.has(tab.parentId) ? tab.parentId : null;
    const list = byParent.get(parent) ?? [];
    list.push(tab);
    byParent.set(parent, list);
  }
  const visited = new Set<string>();
  const walk = (parentId: string | null, depth: number) => {
    for (const tab of byParent.get(parentId) ?? []) {
      if (visited.has(tab.id)) continue;
      visited.add(tab.id);
      result.push({ tab, depth });
      walk(tab.id, depth + 1);
    }
  };
  walk(null, 0);
  for (const tab of tabs) {
    if (!visited.has(tab.id)) result.push({ tab, depth: 0 });
  }
  return result;
}
