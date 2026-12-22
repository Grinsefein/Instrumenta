import { mergeAttributes, Node } from '@tiptap/core';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    pageBreak: {
      /**
       * Insert a manual page break that forces subsequent content onto the next page.
       */
      setPageBreak: () => ReturnType;
    };
  }
}

export const PageBreakExtension = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,

  parseHTML() {
    return [
      { tag: 'div[data-type="page-break"]' },
      { tag: 'hr[data-page-break="true"]' },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'page-break',
        class: 'workdesk-page-break',
        contenteditable: 'false',
      }),
      ['span', { class: 'workdesk-page-break-label' }, 'Page break'],
    ];
  },

  addCommands() {
    return {
      setPageBreak:
        () =>
        ({ commands, state }) => {
          const { to } = state.selection;
          const isAtEnd = to >= state.doc.content.size - 1;
          const content = isAtEnd
            ? [{ type: this.name }, { type: 'paragraph' }]
            : [{ type: this.name }];
          return commands.insertContent(content);
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Enter': () => this.editor.commands.setPageBreak(),
    };
  },
});
