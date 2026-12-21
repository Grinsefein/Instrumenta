import { Node } from '@tiptap/core';

export const DocPageBreakExtension = Node.create({
  name: 'docPageBreak',
  group: 'block',
  atom: true,
  selectable: true,

  parseHTML() {
    return [{ tag: 'div[data-doc-page-break]' }];
  },

  renderHTML() {
    return ['div', { 'data-doc-page-break': 'true', class: 'workdesk-page-break' }];
  },
});
