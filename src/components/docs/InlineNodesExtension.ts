import { Extension, Node, type Editor } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type NodeView } from '@tiptap/pm/view';
import type { Node as PmNode } from '@tiptap/pm/model';
import { formatBibliographyEntry, type CslItem } from '../../lib/docs/bibtex';
import { computeSubstitutionEdit, type SmartTextPreferences } from '../../lib/docs/smartQuotes';

export const footnoteSyncPluginKey = new PluginKey('workdeskFootnoteSync');
export const invisiblesPluginKey = new PluginKey<{ decos: DecorationSet }>('workdeskInvisibles');

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

// ---------------------------------------------------------------- footnotes

export const FootnoteRef = Node.create({
  name: 'footnoteRef',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      footnoteId: { default: '' },
      label: { default: '1' },
    };
  },
  parseHTML() {
    return [
      {
        tag: 'sup[data-footnote-id]',
        getAttrs: (node) => ({
          footnoteId: (node as HTMLElement).getAttribute('data-footnote-id') ?? '',
          label: (node as HTMLElement).getAttribute('data-label') ?? '1',
        }),
      },
    ];
  },
  renderHTML({ node }) {
    return [
      'sup',
      {
        'data-footnote-id': node.attrs.footnoteId,
        'data-label': node.attrs.label,
        'data-footnote-ref': '1',
        class: 'footnote-ref',
        title: 'Footnote',
      },
      `[${node.attrs.label}]`,
    ];
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      const dom = document.createElement('sup');
      dom.className = 'footnote-ref';
      dom.setAttribute('data-footnote-id', String(node.attrs.footnoteId));
      dom.contentEditable = 'false';
      dom.textContent = `[${node.attrs.label}]`;
      const jump = () => {
        const posNow = getPos();
        const id = String((posNow !== null && posNow !== undefined ? editor.state.doc.nodeAt(posNow)?.attrs.footnoteId : null) ?? node.attrs.footnoteId);
        let target: number | null = null;
        editor.state.doc.descendants((n, pos) => {
          if (n.type.name === 'footnoteBody' && n.attrs.footnoteId === id) target = pos + 2;
          return target === null;
        });
        if (target !== null) {
          editor.chain().focus().setTextSelection(Math.min(target, editor.state.doc.content.size - 1)).run();
        }
      };
      dom.addEventListener('click', jump);
      return {
        dom,
        update(updated) {
          if (updated.type.name !== 'footnoteRef') return false;
          dom.textContent = `[${updated.attrs.label}]`;
          dom.setAttribute('data-footnote-id', String(updated.attrs.footnoteId));
          return true;
        },
      } satisfies NodeView;
    };
  },
});

export const FootnoteBody = Node.create({
  name: 'footnoteBody',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() {
    return {
      footnoteId: { default: '' },
      label: { default: '' },
    };
  },
  parseHTML() {
    return [{
      tag: 'div[data-footnote-body-id]',
      getAttrs: (node) => ({
        footnoteId: (node as HTMLElement).getAttribute('data-footnote-body-id') ?? '',
        label: (node as HTMLElement).getAttribute('data-label') ?? '',
      }),
    }];
  },
  renderHTML({ node }) {
    return ['div', { 'data-footnote-body-id': node.attrs.footnoteId, 'data-label': node.attrs.label || undefined, class: 'footnote-body' }, 0];
  },
});

export const FootnoteSection = Node.create({
  name: 'footnoteSection',
  group: 'block',
  content: 'footnoteBody*',
  defining: true,
  parseHTML() {
    return [{ tag: 'div[data-footnote-section]' }];
  },
  renderHTML() {
    return ['div', { 'data-footnote-section': '1', class: 'footnote-section' }, 0];
  },
});

// ---------------------------------------------------------------- equations

export const Equation = Node.create({
  name: 'equation',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return { latex: { default: 'x^2 + y^2 = z^2' } };
  },
  parseHTML() {
    return [{ tag: 'span[data-latex]', getAttrs: (node) => ({ latex: (node as HTMLElement).getAttribute('data-latex') ?? '' }) }];
  },
  renderHTML({ node }) {
    return ['span', { 'data-latex': node.attrs.latex, class: 'equation-inline' }, String(node.attrs.latex)];
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      const dom = document.createElement('span');
      dom.className = 'equation-inline';
      dom.setAttribute('data-latex', String(node.attrs.latex));
      dom.contentEditable = 'false';
      const renderLatex = (latex: string) => {
        dom.textContent = latex;
        void (async () => {
          try {
            // Optional runtime enhancement when the katex package is present.
            // Indirect import keeps the build working without the dependency.
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const dynamicImport = new Function('s', 'return import(s)') as (s: string) => Promise<any>;
            const mod: any = await dynamicImport('katex').catch(() => null);
            if (mod) {
              const katex = mod.default ?? mod;
              katex.render(latex, dom, { throwOnError: false, displayMode: false });
            }
          } catch {
            dom.textContent = latex;
          }
        })();
      };
      renderLatex(String(node.attrs.latex));
      dom.addEventListener('dblclick', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const pos = getPos();
        if (pos !== null && pos !== undefined) {
          inlineNodesEditHandler?.(pos, String(editor.state.doc.nodeAt(pos)?.attrs.latex ?? node.attrs.latex));
        }
      });
      return {
        dom,
        update(updated) {
          if (updated.type.name !== 'equation') return false;
          renderLatex(String(updated.attrs.latex));
          dom.setAttribute('data-latex', String(updated.attrs.latex));
          return true;
        },
      } satisfies NodeView;
    };
  },
});

let inlineNodesEditHandler: ((pos: number, latex: string) => void) | null = null;

// ---------------------------------------------------------------- smart chips

export const SmartChip = Node.create({
  name: 'smartChip',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      kind: { default: 'person' },
      label: { default: '' },
      refId: { default: '' },
      email: { default: '' },
    };
  },
  parseHTML() {
    return [
      {
        tag: 'span[data-smart-chip]',
        getAttrs: (node) => {
          const el = node as HTMLElement;
          return {
            kind: el.getAttribute('data-smart-kind') ?? 'person',
            label: el.getAttribute('data-smart-label') ?? el.textContent ?? '',
            refId: el.getAttribute('data-smart-ref') ?? '',
            email: el.getAttribute('data-smart-email') ?? '',
          };
        },
      },
    ];
  },
  renderHTML({ node }) {
    return [
      'span',
      {
        'data-smart-chip': '1',
        'data-smart-kind': node.attrs.kind,
        'data-smart-ref': node.attrs.refId,
        'data-smart-email': node.attrs.email,
        'data-smart-label': node.attrs.label,
        class: `smart-chip smart-chip-${node.attrs.kind}`,
        title: node.attrs.email || node.attrs.refId || 'Smart chip',
      },
      `@${node.attrs.label}`,
    ];
  },
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('span');
      dom.className = `smart-chip smart-chip-${node.attrs.kind}`;
      dom.contentEditable = 'false';
      dom.textContent = `@${node.attrs.label}`;
      dom.title = String(node.attrs.email || node.attrs.refId || '');
      return {
        dom,
        update(updated) {
          if (updated.type.name !== 'smartChip') return false;
          dom.textContent = `@${updated.attrs.label}`;
          dom.className = `smart-chip smart-chip-${updated.attrs.kind}`;
          return true;
        },
      } satisfies NodeView;
    };
  },
});

export const DropdownPill = Node.create({
  name: 'dropdownPill',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      options: { default: 'Yes,No,Maybe' },
      value: { default: '' },
    };
  },
  parseHTML() {
    return [
      {
        tag: 'span[data-dropdown-pill]',
        getAttrs: (node) => {
          const el = node as HTMLElement;
          return {
            options: el.getAttribute('data-options') ?? 'Yes,No,Maybe',
            value: el.getAttribute('data-value') ?? '',
          };
        },
      },
    ];
  },
  renderHTML({ node }) {
    const value = String(node.attrs.value || String(node.attrs.options).split(',')[0] || '');
    return [
      'span',
      { 'data-dropdown-pill': '1', 'data-options': node.attrs.options, 'data-value': value, class: 'dropdown-pill', title: 'Click to change value' },
      `${value} ▾`,
    ];
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      const dom = document.createElement('span');
      dom.className = 'dropdown-pill';
      dom.contentEditable = 'false';
      const renderValue = (n: PmNode) => {
        const options = String(n.attrs.options).split(',').map((o) => o.trim()).filter(Boolean);
        const value = String(n.attrs.value || options[0] || '');
        dom.textContent = `${value} ▾`;
        dom.title = options.join(' · ');
      };
      renderValue(node);
      dom.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const pos = getPos();
        if (pos === null || pos === undefined) return;
        const current = editor.state.doc.nodeAt(pos);
        if (!current) return;
        const options = String(current.attrs.options).split(',').map((o) => o.trim()).filter(Boolean);
        if (options.length === 0) return;
        const cur = String(current.attrs.value || options[0]);
        const next = options[(options.indexOf(cur) + 1) % options.length];
        editor.view.dispatch(editor.view.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, value: next }));
      });
      return {
        dom,
        update(updated) {
          if (updated.type.name !== 'dropdownPill') return false;
          renderValue(updated);
          return true;
        },
      } satisfies NodeView;
    };
  },
});

export const BookmarkAnchor = Node.create({
  name: 'bookmarkAnchor',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return { name: { default: '' } };
  },
  parseHTML() {
    return [{ tag: 'span[data-bookmark-name]', getAttrs: (node) => ({ name: (node as HTMLElement).getAttribute('data-bookmark-name') ?? '' }) }];
  },
  renderHTML({ node }) {
    return ['span', { 'data-bookmark-name': node.attrs.name, class: 'bookmark-anchor', title: `Bookmark: ${node.attrs.name}` }, ''];
  },
  addNodeView() {
    return ({ node, getPos }) => {
      const dom = document.createElement('span');
      dom.className = 'bookmark-anchor';
      dom.contentEditable = 'false';
      dom.textContent = '⚑';
      dom.title = `Bookmark: ${node.attrs.name}`;
      dom.setAttribute('data-bookmark-name', String(node.attrs.name));
      dom.addEventListener('click', (e) => {
        e.preventDefault();
        const pos = getPos();
        if (pos !== null && pos !== undefined) inlineNodesJumpHandler?.(pos);
      });
      return { dom, update: (u) => u.type.name === 'bookmarkAnchor' } satisfies NodeView;
    };
  },
});

let inlineNodesJumpHandler: ((pos: number) => void) | null = null;

export const SectionBreak = Node.create({
  name: 'sectionBreak',
  group: 'block',
  atom: true,
  defining: true,
  addAttributes() {
    return {
      kind: { default: 'nextPage' },
      columns: { default: 1 },
    };
  },
  parseHTML() {
    return [
      {
        tag: 'div[data-section-break]',
        getAttrs: (node) => {
          const el = node as HTMLElement;
          return {
            kind: el.getAttribute('data-kind') ?? 'nextPage',
            columns: Number(el.getAttribute('data-columns') ?? 1) || 1,
          };
        },
      },
    ];
  },
  renderHTML({ node }) {
    const label =
      node.attrs.kind === 'nextPage'
        ? 'Section break (next page)'
        : `Section break (continuous${Number(node.attrs.columns) > 1 ? ` · ${node.attrs.columns} columns` : ''})`;
    return [
      'div',
      { 'data-section-break': '1', 'data-kind': node.attrs.kind, 'data-columns': String(node.attrs.columns), class: 'section-break' },
      ['span', { class: 'section-break-label' }, label],
    ];
  },
});

// ---------------------------------------------------------------- citations

export const Citation = Node.create({
  name: 'citation',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      cslJson: { default: '' },
      rendered: { default: '' },
    };
  },
  parseHTML() {
    return [
      {
        tag: 'span[data-citation]',
        getAttrs: (node) => {
          const el = node as HTMLElement;
          return {
            cslJson: el.getAttribute('data-csl-json') ?? '',
            rendered: el.getAttribute('data-rendered') ?? el.textContent ?? '',
          };
        },
      },
    ];
  },
  renderHTML({ node }) {
    return [
      'span',
      { 'data-citation': '1', 'data-csl-json': node.attrs.cslJson, 'data-rendered': node.attrs.rendered, class: 'citation-chip', title: 'Citation' },
      String(node.attrs.rendered || '[citation]'),
    ];
  },
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('span');
      dom.className = 'citation-chip';
      dom.contentEditable = 'false';
      dom.textContent = String(node.attrs.rendered || '[citation]');
      return {
        dom,
        update(updated) {
          if (updated.type.name !== 'citation') return false;
          dom.textContent = String(updated.attrs.rendered || '[citation]');
          return true;
        },
      } satisfies NodeView;
    };
  },
});

export const BibliographySection = Node.create({
  name: 'bibliographySection',
  group: 'block',
  atom: true,
  defining: true,
  addAttributes() {
    return { itemsJson: { default: '[]' } };
  },
  parseHTML() {
    return [{ tag: 'div[data-bibliography-section]' }];
  },
  renderHTML({ node }) {
    let items: string[] = [];
    try {
      const parsed = JSON.parse(String(node.attrs.itemsJson)) as unknown;
      if (Array.isArray(parsed)) items = parsed.filter((x): x is string => typeof x === 'string');
    } catch {
      items = [];
    }
    const children: unknown[] = [['h3', { class: 'bibliography-title' }, 'Bibliography']];
    if (items.length === 0) children.push(['p', { class: 'bibliography-empty' }, 'No citations yet.']);
    for (const item of items) children.push(['p', { class: 'bibliography-entry' }, item]);
    return ['div', { 'data-bibliography-section': '1', class: 'bibliography-section' }, ...children];
  },
});

// ---------------------------------------------------------------- TOC

export interface TocItemData {
  level: number;
  text: string;
}

export const TableOfContents = Node.create({
  name: 'tableOfContents',
  group: 'block',
  atom: true,
  defining: true,
  addAttributes() {
    return {
      style: { default: 'plain' },
      itemsJson: { default: '[]' },
    };
  },
  parseHTML() {
    return [
      {
        tag: 'div[data-toc]',
        getAttrs: (node) => {
          const el = node as HTMLElement;
          return { style: el.getAttribute('data-style') ?? 'plain', itemsJson: el.getAttribute('data-items') ?? '[]' };
        },
      },
    ];
  },
  renderHTML({ node }) {
    let items: TocItemData[] = [];
    try {
      const parsed = JSON.parse(String(node.attrs.itemsJson)) as unknown;
      if (Array.isArray(parsed)) {
        items = parsed.filter(
          (x): x is TocItemData => !!x && typeof x === 'object' && typeof (x as TocItemData).text === 'string',
        );
      }
    } catch {
      items = [];
    }
    const styleName = String(node.attrs.style || 'plain');
    const children: unknown[] = [['h3', { class: 'toc-title' }, 'Table of Contents']];
    if (items.length === 0) {
      children.push(['p', { class: 'toc-empty' }, 'Add headings to populate the table of contents.']);
    }
    items.forEach((item, idx) => {
      children.push([
        'div',
        {
          class: `toc-line toc-style-${styleName} toc-level-${Math.min(6, Math.max(1, item.level))}`,
          'data-toc-index': String(idx),
          style: `padding-left: ${(Math.min(6, Math.max(1, item.level)) - 1) * 16}px`,
        },
        item.text,
      ]);
    });
    return [
      'div',
      { 'data-toc': '1', 'data-style': styleName, 'data-items': String(node.attrs.itemsJson), class: `table-of-contents toc-${styleName}` },
      ...children,
    ];
  },
});

// ---------------------------------------------------------------- sync plugin

function collectHeadings(doc: PmNode): TocItemData[] {
  const out: TocItemData[] = [];
  doc.descendants((node) => {
    if (node.type.name === 'heading') {
      out.push({ level: Number(node.attrs.level) || 1, text: node.textContent.trim() || 'Untitled heading' });
    }
    return true;
  });
  return out;
}

function collectCitations(doc: PmNode): CslItem[] {
  const seen = new Map<string, CslItem>();
  doc.descendants((node) => {
    if (node.type.name === 'citation') {
      try {
        const item = JSON.parse(String(node.attrs.cslJson)) as CslItem;
        if (item && typeof item.id === 'string' && !seen.has(item.id)) seen.set(item.id, item);
      } catch {
        // ignore malformed citation payloads
      }
    }
    return true;
  });
  return Array.from(seen.values());
}

interface InlineNodesOptions {
  onEditEquation?: (pos: number, latex: string) => void;
  onJumpToHeadingIndex?: (index: number) => void;
  onBookmarkClick?: (pos: number) => void;
  getSmartPrefs?: () => SmartTextPreferences;
}

export const InlineNodesExtension = Extension.create<InlineNodesOptions>({
  name: 'workdeskInlineNodes',

  addOptions() {
    return {
      onEditEquation: undefined,
      onJumpToHeadingIndex: undefined,
      onBookmarkClick: undefined,
      getSmartPrefs: undefined,
    };
  },

  addProseMirrorPlugins() {
    inlineNodesEditHandler = this.options.onEditEquation ?? null;
    inlineNodesJumpHandler = this.options.onBookmarkClick ?? null;

    const footnoteSync = new Plugin({
      key: footnoteSyncPluginKey,
      appendTransaction(transactions, _oldState, newState) {
        if (!transactions.some((tr) => tr.docChanged)) return null;
        let tr = newState.tr;
        let changed = false;
        const doc = newState.doc;
        const schema = newState.schema;

        // --- Footnotes: renumber refs, sync bodies to refs.
        const refs: { pos: number; id: string }[] = [];
        const bodies = new Map<string, number>();
        let sectionPos: number | null = null;
        let sectionContentSize = 0;
        doc.descendants((node, pos) => {
          if (node.type.name === 'footnoteRef') refs.push({ pos, id: String(node.attrs.footnoteId) });
          if (node.type.name === 'footnoteBody') bodies.set(String(node.attrs.footnoteId), pos);
          if (node.type.name === 'footnoteSection') {
            sectionPos = pos;
            sectionContentSize = node.content.size;
          }
          return true;
        });

        if (refs.length > 0) {
          refs.forEach((ref, idx) => {
            const label = String(idx + 1);
            const node = doc.nodeAt(ref.pos);
            if (node && String(node.attrs.label) !== label) {
              tr.setNodeMarkup(ref.pos, undefined, { ...node.attrs, label });
              changed = true;
            }
            const bodyPos = bodies.get(ref.id);
            if (bodyPos !== undefined) {
              const bNode = doc.nodeAt(bodyPos);
              if (bNode && String(bNode.attrs.label ?? '') !== label) {
                tr.setNodeMarkup(tr.mapping.map(bodyPos), undefined, { ...bNode.attrs, label });
                changed = true;
              }
            }
          });
        }
        if (refs.length > 0 || bodies.size > 0) {
          const refIds = new Set(refs.map((r) => r.id));
          // Remove orphan bodies (descending).
          const orphans = Array.from(bodies.entries())
            .filter(([id]) => !refIds.has(id))
            .sort((a, b) => b[1] - a[1]);
          for (const [, pos] of orphans) {
            const bodyNode = doc.nodeAt(pos);
            if (bodyNode) {
              const mappedFrom = tr.mapping.map(pos);
              const mappedTo = tr.mapping.map(pos + bodyNode.nodeSize);
              tr.delete(mappedFrom, mappedTo);
              changed = true;
            }
          }
          // Insert missing bodies at the end of the section.
          const missing = refs.filter((r) => !bodies.has(r.id));
          if (missing.length > 0 && sectionPos !== null) {
            for (const ref of missing) {
              const bodyNode = schema.nodes.footnoteBody.create({ footnoteId: ref.id }, schema.nodes.paragraph.create());
              const insertAt = tr.mapping.map(sectionPos + 1 + sectionContentSize);
              tr.insert(insertAt, bodyNode);
              changed = true;
            }
          }
          // Remove empty footnoteSection once all refs are gone.
          if (refs.length === 0 && sectionPos !== null && missing.length === 0) {
            const secNode = tr.doc.nodeAt(tr.mapping.map(sectionPos));
            if (secNode && secNode.type.name === 'footnoteSection' && secNode.childCount === 0) {
              const from = tr.mapping.map(sectionPos);
              tr.delete(from, from + secNode.nodeSize);
              changed = true;
            }
          }
        }

        // --- TOC + Bibliography rebuilds.
        const tocTargets: { pos: number; node: PmNode }[] = [];
        const bibTargets: { pos: number; node: PmNode }[] = [];
        doc.descendants((node, pos) => {
          if (node.type.name === 'tableOfContents') tocTargets.push({ pos, node });
          if (node.type.name === 'bibliographySection') bibTargets.push({ pos, node });
          return true;
        });
        if (tocTargets.length > 0) {
          const itemsJson = JSON.stringify(collectHeadings(doc));
          for (const target of tocTargets) {
            if (String(target.node.attrs.itemsJson) !== itemsJson) {
              tr.setNodeMarkup(tr.mapping.map(target.pos), undefined, { ...target.node.attrs, itemsJson });
              changed = true;
            }
          }
        }
        if (bibTargets.length > 0) {
          const itemsJson = JSON.stringify(collectCitations(doc).map(formatBibliographyEntry));
          for (const target of bibTargets) {
            if (String(target.node.attrs.itemsJson) !== itemsJson) {
              tr.setNodeMarkup(tr.mapping.map(target.pos), undefined, { ...target.node.attrs, itemsJson });
              changed = true;
            }
          }
        }

        return changed ? tr : null;
      },
    });

    const invisibles = new Plugin<{ decos: DecorationSet }>({
      key: invisiblesPluginKey,
      state: {
        init: () => ({ decos: DecorationSet.empty }),
        apply(tr, prev, _oldState, newState) {
          const toggled = tr.getMeta(invisiblesPluginKey) === true;
          if (!toggled && !tr.docChanged) return prev;
          const decos: Decoration[] = [];
          newState.doc.descendants((node, pos) => {
            if (node.type.name === 'hardBreak') {
              decos.push(
                Decoration.widget(pos, () => {
                  const s = document.createElement('span');
                  s.className = 'wd-br';
                  s.textContent = '↵';
                  s.setAttribute('aria-hidden', 'true');
                  return s;
                }, { side: -1 }),
              );
              return false;
            }
            if (!node.isText || !node.text) return true;
            for (let i = 0; i < node.text.length; i++) {
              const ch = node.text[i];
              if (ch === ' ') {
                decos.push(Decoration.inline(pos + i, pos + i + 1, { class: 'wd-space' }));
              } else if (ch === '\t') {
                decos.push(Decoration.inline(pos + i, pos + i + 1, { class: 'wd-tab' }));
              }
            }
            return true;
          });
          return { decos: decos.length ? DecorationSet.create(newState.doc, decos) : DecorationSet.empty };
        },
      },
      props: {
        decorations(state) {
          return invisiblesPluginKey.getState(state)?.decos ?? DecorationSet.empty;
        },
      },
    });

    const smartTyping = new Plugin({
      key: new PluginKey('workdeskSmartTyping'),
      props: {
        handleTextInput: (view, from, to, text) => {
          const prefs = this.options.getSmartPrefs?.();
          if (!prefs) return false;
          const prevText = view.state.doc.textBetween(Math.max(0, from - 80), from, '');
          const edit = computeSubstitutionEdit(prevText, text, prefs);
          if (edit.deleteBack === 0 && edit.text === text) return false;
          const replaceFrom = Math.max(0, from - edit.deleteBack);
          const tr = view.state.tr.insertText(edit.text, replaceFrom, to);
          view.dispatch(tr);
          return true;
        },
      },
    });

    const onJumpToHeadingIndex = this.options.onJumpToHeadingIndex;
    const tocClick = new Plugin({
      key: new PluginKey('workdeskTocClick'),
      props: {
        handleClickOn: (_view, _pos, node, _nodePos, event) => {
          if (node.type.name !== 'tableOfContents') return false;
          const target = event.target as HTMLElement | null;
          const lineEl = target?.closest?.('[data-toc-index]') as HTMLElement | null;
          if (!lineEl) return false;
          const idx = Number(lineEl.getAttribute('data-toc-index'));
          if (!Number.isFinite(idx)) return false;
          onJumpToHeadingIndex?.(idx);
          return true;
        },
      },
    });

    return [footnoteSync, invisibles, smartTyping, tocClick];
  },


});

export function insertFootnoteAtCaret(editor: Editor): boolean {
  const { state } = editor;
  const schema = state.schema;
  const id = makeId('fn');
  const refNode = schema.nodes.footnoteRef.create({ footnoteId: id, label: '1' });
  const tr = state.tr.replaceWith(state.selection.from, state.selection.to, refNode);
  let sectionPos: number | null = null;
  let sectionSize = 0;
  tr.doc.descendants((node, pos) => {
    if (node.type.name === 'footnoteSection') {
      sectionPos = pos;
      sectionSize = node.content.size;
      return false;
    }
    return true;
  });
  const bodyNode = schema.nodes.footnoteBody.create({ footnoteId: id }, schema.nodes.paragraph.create());
  let bodyContentPos: number;
  if (sectionPos !== null) {
    const insertAt = sectionPos + 1 + sectionSize;
    tr.insert(insertAt, bodyNode);
    // +1 enters footnoteBody, +1 enters its inner paragraph
    bodyContentPos = tr.mapping.map(insertAt) + 2;
  } else {
    const sectionNode = schema.nodes.footnoteSection.create(null, bodyNode);
    const insertAt = tr.doc.content.size;
    tr.insert(insertAt, sectionNode);
    // +1 enters footnoteSection, +1 enters footnoteBody, +1 enters its inner paragraph
    bodyContentPos = insertAt + 3;
  }
  const clamped = Math.max(0, Math.min(bodyContentPos, tr.doc.content.size - 1));
  tr.setSelection(TextSelection.create(tr.doc, clamped));
  editor.view.dispatch(tr.scrollIntoView());
  editor.commands.focus();
  return true;
}

