import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export interface LineSpacerEntry {
  pos: number;
  heightPx: number;
}

export interface NodeDecorationEntry {
  from: number;
  to: number;
  attrs: Record<string, string>;
}

export interface RepeatedHeaderCellEntry {
  pos: number;
  text: string;
  heightPx: number;
  spacerPx: number;
  textAlign?: string;
}

export interface PageLayoutDecorationSpec {
  nodes: NodeDecorationEntry[];
  lineSpacers: LineSpacerEntry[];
  repeatedHeaders?: RepeatedHeaderCellEntry[];
  signature: string;
}

export const EMPTY_PAGE_LAYOUT_SPEC: PageLayoutDecorationSpec = {
  nodes: [],
  lineSpacers: [],
  repeatedHeaders: [],
  signature: '',
};

export const pageLineSpacerPluginKey = new PluginKey<{
  spec: PageLayoutDecorationSpec;
  decos: DecorationSet;
}>('workdeskPageLineSpacer');

function buildDecorations(
  doc: Parameters<typeof DecorationSet.create>[0],
  spec: PageLayoutDecorationSpec
): DecorationSet {
  const repeatedHeaders = spec.repeatedHeaders ?? [];
  if (!spec.nodes.length && !spec.lineSpacers.length && !repeatedHeaders.length) return DecorationSet.empty;
  const decos: Decoration[] = [];
  const docSize = doc.content.size;

  for (const n of spec.nodes) {
    if (n.from < 0 || n.to > docSize || n.to <= n.from) continue;
    decos.push(Decoration.node(n.from, n.to, n.attrs));
  }

  for (const entry of spec.lineSpacers) {
    if (entry.pos < 1 || entry.pos >= docSize || entry.heightPx <= 0) continue;
    decos.push(
      Decoration.widget(
        entry.pos,
        () => {
          const el = document.createElement('span');
          el.className = 'workdesk-line-spacer no-print';
          el.dataset.pageLineSpacer = '1';
          el.setAttribute('aria-hidden', 'true');
          el.setAttribute('contenteditable', 'false');
          el.style.display = 'block';
          el.style.height = `${Math.ceil(entry.heightPx)}px`;
          el.style.width = '100%';
          el.style.pointerEvents = 'none';
          el.style.userSelect = 'none';
          return el;
        },
        { side: -1, key: `ls-${entry.pos}-${Math.ceil(entry.heightPx)}` }
      )
    );
  }

  for (const hdr of repeatedHeaders) {
    if (hdr.pos < 1 || hdr.pos >= docSize || hdr.heightPx <= 0) continue;
    decos.push(
      Decoration.widget(
        hdr.pos,
        () => {
          const el = document.createElement('span');
          el.className = 'workdesk-repeated-th-cell no-print';
          el.dataset.pageRepeatedHeader = '1';
          el.setAttribute('aria-hidden', 'true');
          el.setAttribute('contenteditable', 'false');
          el.style.top = `${Math.ceil(hdr.spacerPx)}px`;
          el.style.height = `${Math.ceil(hdr.heightPx)}px`;
          if (hdr.textAlign) el.style.textAlign = hdr.textAlign;
          el.textContent = hdr.text;
          return el;
        },
        { side: -1, key: `rh-${hdr.pos}-${Math.ceil(hdr.spacerPx)}-${Math.ceil(hdr.heightPx)}` }
      )
    );
  }

  return decos.length ? DecorationSet.create(doc, decos) : DecorationSet.empty;
}

/**
 * Presentation-only ProseMirror plugin owning all pagination layout attributes
 * via `Decoration.node` (block/list-item/table-row spacers) and `Decoration.widget`
 * (rare single-page-exceeding line splits & repeating table header clones). Because
 * ProseMirror manages these decorations natively, Yjs sync, focus, cursor moves,
 * and transactions never strip them, and the document AST, history, and HTML export
 * stay untouched.
 */
export const PageLineSpacerExtension = Extension.create({
  name: 'pageLineSpacer',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: pageLineSpacerPluginKey,
        state: {
          init() {
            return { spec: EMPTY_PAGE_LAYOUT_SPEC, decos: DecorationSet.empty };
          },
          apply(tr, prev) {
            const meta = tr.getMeta(pageLineSpacerPluginKey) as PageLayoutDecorationSpec | undefined;
            if (meta) {
              return { spec: meta, decos: buildDecorations(tr.doc, meta) };
            }
            if (tr.docChanged) {
              return { spec: prev.spec, decos: prev.decos.map(tr.mapping, tr.doc) };
            }
            return prev;
          },
        },
        props: {
          decorations(state) {
            return pageLineSpacerPluginKey.getState(state)?.decos ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});
