import { BulletList, OrderedList } from '@tiptap/extension-list';

export type BulletChar = '•' | '◦' | '▪';
export type OrderedListType = '1' | 'a' | 'i' | 'A' | 'I';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    listStyle: {
      setBulletChar: (char: BulletChar) => ReturnType;
      setOrderedListType: (type: OrderedListType) => ReturnType;
    };
  }
}

export const BulletListStyled = BulletList.extend({
  addAttributes() {
    return {
      bulletChar: {
        default: '•',
        rendered: false,
        parseHTML: (element) => element.getAttribute('data-bullet') ?? '•',
        renderHTML: (attributes) => ({ 'data-bullet': String(attributes.bulletChar ?? '•') }),
      },
    };
  },
  addCommands() {
    return {
      setBulletChar:
        (char: BulletChar) =>
        ({ commands, editor }) => {
          if (!editor.isActive('bulletList')) return false;
          return commands.updateAttributes('bulletList', { bulletChar: char });
        },
    };
  },
});

export const OrderedListStyled = OrderedList.extend({
  addAttributes() {
    return {
      listType: {
        default: '1',
        rendered: false,
        parseHTML: (element) => element.getAttribute('data-list-type') ?? '1',
        renderHTML: (attributes) => ({ 'data-list-type': String(attributes.listType ?? '1') }),
      },
    };
  },
  addCommands() {
    return {
      setOrderedListType:
        (type: OrderedListType) =>
        ({ commands, editor }) => {
          if (!editor.isActive('orderedList')) return false;
          return commands.updateAttributes('orderedList', { listType: type });
        },
    };
  },
});
