import { useSyncExternalStore } from 'react';
import type { AwarenessStore } from '../../lib/crdt/workspaceDoc';
import { createEmptyAwarenessStore } from '../../lib/crdt/workspaceDoc';
import { parseCellAddress } from '../../lib/sheets/formulaEngine';

const FALLBACK_STORE = createEmptyAwarenessStore();

interface RemoteSheetPresenceOverlayProps {
  awarenessStore?: AwarenessStore;
  currentUserId: string;
  activeSheetId: string;
  colLeftOffsets: number[];
  getColWidth: (col: number) => number;
  headerRowHeight: number;
  rowHeight: number;
  rowCount: number;
  colCount: number;
}

/**
 * Subscribes directly to the external AwarenessStore so collaborator cursor moves
 * only repaint this lightweight overlay layer without re-rendering SheetsEditor or its cells.
 */
export function RemoteSheetPresenceOverlay({
  awarenessStore,
  currentUserId,
  activeSheetId,
  colLeftOffsets,
  getColWidth,
  headerRowHeight,
  rowHeight,
  rowCount,
  colCount,
}: RemoteSheetPresenceOverlayProps) {
  const store = awarenessStore ?? FALLBACK_STORE;
  const users = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  const cursors = users
    .filter(
      (u) =>
        u.user.id !== currentUserId &&
        u.selection?.sheetId === activeSheetId &&
        Boolean(u.selection.cell),
    )
    .map((u) => {
      const parsed = parseCellAddress(u.selection!.cell!);
      if (!parsed) return null;
      if (parsed.row < 0 || parsed.row >= rowCount || parsed.col < 0 || parsed.col >= colCount) {
        return null;
      }
      const left = colLeftOffsets[parsed.col];
      if (left === undefined) return null;
      return {
        clientId: u.clientId,
        name: u.user.name,
        color: u.user.color,
        cell: u.selection!.cell!,
        top: headerRowHeight + parsed.row * rowHeight,
        left,
        width: getColWidth(parsed.col),
        height: rowHeight,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  if (cursors.length === 0) return null;

  return (
    <>
      {cursors.map((remote) => (
        <div
          key={remote.clientId}
          data-remote-cursor={remote.cell}
          style={{
            top: remote.top,
            left: remote.left,
            width: remote.width,
            height: remote.height,
            borderColor: remote.color,
          }}
          className="pointer-events-none absolute border-2 z-[28]"
        >
          <span
            style={{ backgroundColor: remote.color }}
            className="absolute -top-4 left-0 text-[9px] font-semibold text-white px-1 rounded-sm whitespace-nowrap shadow-xs"
          >
            {remote.name}
          </span>
        </div>
      ))}
    </>
  );
}
