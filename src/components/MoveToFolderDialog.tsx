import type { DocMeta } from '../lib/types';
import { MoveToFolderModal } from './MoveToFolderModal';

interface MoveToFolderDialogProps {
  open: boolean;
  doc: DocMeta;
  onClose: () => void;
  onMoved: (updated: DocMeta) => void;
}

export function MoveToFolderDialog({ open, doc, onClose, onMoved }: MoveToFolderDialogProps) {
  return (
    <MoveToFolderModal
      open={open}
      target={{ itemType: 'doc', item: doc }}
      onClose={onClose}
      onMoved={(result) => {
        if (result.itemType === 'doc') onMoved(result.doc);
      }}
    />
  );
}
