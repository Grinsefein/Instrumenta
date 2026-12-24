import * as Y from 'yjs';
import {
  absolutePositionToRelativePosition,
  relativePositionToAbsolutePosition,
  ySyncPluginKey,
} from '@tiptap/y-tiptap';
import type { EditorState } from '@tiptap/pm/state';
import type { CommentAnchor } from '../types';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return typeof btoa === 'function'
    ? btoa(binary)
    : Buffer.from(bytes).toString('base64');
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const binary = atob(b64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

/** Encode a Yjs XmlFragment/Text relative index range into a Base64 string resilient to concurrent edits. */
export function encodeDocRelativeAnchor(
  type: Y.XmlFragment | Y.Text,
  startIndex: number,
  endIndex: number,
): CommentAnchor {
  const start = Math.max(0, startIndex);
  const end = Math.max(start, endIndex);
  const startRel = Y.createRelativePositionFromTypeIndex(type, start);
  const endRel = Y.createRelativePositionFromTypeIndex(type, end);
  return {
    kind: 'doc',
    startRelPos: bytesToBase64(Y.encodeRelativePosition(startRel)),
    endRelPos: bytesToBase64(Y.encodeRelativePosition(endRel)),
    fallbackFrom: start,
    fallbackTo: end,
  };
}

/** Resolve a stored Base64 Yjs RelativePosition back to a live absolute index range. */
export function decodeDocRelativeAnchor(
  doc: Y.Doc,
  anchor: CommentAnchor,
): { from: number; to: number } | null {
  if (anchor.kind !== 'doc') return null;
  try {
    const startRel = Y.createRelativePositionFromJSON(
      Y.decodeRelativePosition(base64ToBytes(anchor.startRelPos)),
    );
    const endRel = Y.createRelativePositionFromJSON(
      Y.decodeRelativePosition(base64ToBytes(anchor.endRelPos)),
    );
    const startAbs = Y.createAbsolutePositionFromRelativePosition(startRel, doc);
    const endAbs = Y.createAbsolutePositionFromRelativePosition(endRel, doc);
    if (startAbs) {
      const from = startAbs.index;
      const to = endAbs && endAbs.index >= from ? endAbs.index : from;
      return { from, to };
    }
  } catch {
    // Fallback to stored indices if older/incompatible anchor
  }
  if (typeof anchor.fallbackFrom === 'number') {
    return {
      from: anchor.fallbackFrom,
      to: anchor.fallbackTo ?? anchor.fallbackFrom,
    };
  }
  return null;
}

/** Encode a ProseMirror document range using ySyncPlugin binding (accurate across paragraphs & concurrent edits). */
export function encodePmRelativeAnchor(
  editorState: EditorState,
  from: number,
  to: number,
): CommentAnchor | null {
  const syncState = ySyncPluginKey.getState(editorState);
  if (!syncState?.type || !syncState?.binding?.mapping) return null;
  try {
    const safeFrom = Math.max(0, Math.min(from, editorState.doc.content.size));
    const safeTo = Math.max(safeFrom, Math.min(to, editorState.doc.content.size));
    const startRel = absolutePositionToRelativePosition(safeFrom, syncState.type, syncState.binding.mapping);
    const endRel = absolutePositionToRelativePosition(safeTo, syncState.type, syncState.binding.mapping);
    return {
      kind: 'doc',
      startRelPos: bytesToBase64(Y.encodeRelativePosition(startRel)),
      endRelPos: bytesToBase64(Y.encodeRelativePosition(endRel)),
      fallbackFrom: safeFrom,
      fallbackTo: safeTo,
    };
  } catch {
    return null;
  }
}

/** Decode a stored Base64 Yjs RelativePosition back to live ProseMirror positions. */
export function decodePmRelativeAnchor(
  editorState: EditorState,
  doc: Y.Doc,
  anchor: CommentAnchor,
): { from: number; to: number } | null {
  if (anchor.kind !== 'doc') return null;
  const maxPos = editorState.doc.content.size;
  const syncState = ySyncPluginKey.getState(editorState);
  if (syncState?.type && syncState?.binding?.mapping) {
    try {
      const startRel = Y.decodeRelativePosition(base64ToBytes(anchor.startRelPos));
      const endRel = Y.decodeRelativePosition(base64ToBytes(anchor.endRelPos));
      const from = relativePositionToAbsolutePosition(doc, syncState.type, startRel, syncState.binding.mapping);
      const to = relativePositionToAbsolutePosition(doc, syncState.type, endRel, syncState.binding.mapping);
      if (typeof from === 'number' && Number.isFinite(from)) {
        const clampedFrom = Math.max(0, Math.min(from, maxPos));
        const clampedTo =
          typeof to === 'number' && Number.isFinite(to)
            ? Math.max(clampedFrom, Math.min(to, maxPos))
            : clampedFrom;
        return { from: clampedFrom, to: clampedTo };
      }
    } catch {
      // Fallback below
    }
  }
  if (typeof anchor.fallbackFrom === 'number') {
    const clampedFrom = Math.max(0, Math.min(anchor.fallbackFrom, maxPos));
    const clampedTo = Math.max(clampedFrom, Math.min(anchor.fallbackTo ?? clampedFrom, maxPos));
    return { from: clampedFrom, to: clampedTo };
  }
  return null;
}

/** Encode a single Yjs relative cursor position for collaborator jump-to-cursor. */
export function encodeCursorRelPos(type: Y.XmlFragment | Y.Text, index: number): string {
  const rel = Y.createRelativePositionFromTypeIndex(type, Math.max(0, index));
  return bytesToBase64(Y.encodeRelativePosition(rel));
}

export function decodeCursorRelPos(doc: Y.Doc, relPosB64: string): number | null {
  try {
    const rel = Y.decodeRelativePosition(base64ToBytes(relPosB64));
    const abs = Y.createAbsolutePositionFromRelativePosition(rel, doc);
    return abs ? abs.index : null;
  } catch {
    return null;
  }
}

export function encodePmCursorRelPos(editorState: EditorState, pos: number): string | null {
  const syncState = ySyncPluginKey.getState(editorState);
  if (!syncState?.type || !syncState?.binding?.mapping) return null;
  try {
    const safePos = Math.max(0, Math.min(pos, editorState.doc.content.size));
    const rel = absolutePositionToRelativePosition(safePos, syncState.type, syncState.binding.mapping);
    return bytesToBase64(Y.encodeRelativePosition(rel));
  } catch {
    return null;
  }
}

export function decodePmCursorRelPos(
  editorState: EditorState,
  doc: Y.Doc,
  relPosB64: string,
): number | null {
  const syncState = ySyncPluginKey.getState(editorState);
  if (!syncState?.type || !syncState?.binding?.mapping) return null;
  try {
    const rel = Y.decodeRelativePosition(base64ToBytes(relPosB64));
    const abs = relativePositionToAbsolutePosition(doc, syncState.type, rel, syncState.binding.mapping);
    if (typeof abs === 'number' && Number.isFinite(abs)) {
      return Math.max(0, Math.min(abs, editorState.doc.content.size));
    }
    return null;
  } catch {
    return null;
  }
}

/** Parse @email or @name mentions inside comment text. */
export function extractMentionTokens(text: string): string[] {
  const out = new Set<string>();
  const re = /@([a-zA-Z0-9._+-]+(?:@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})?)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (match[1]) out.add(match[1].toLowerCase());
  }
  return Array.from(out);
}

/** Format a short badge label for any structured comment anchor. */
export function formatCommentAnchorBadge(anchor?: CommentAnchor, fallbackRef?: string): string {
  if (!anchor) return fallbackRef ?? '';
  if (anchor.kind === 'sheet') {
    return fallbackRef || anchor.fallbackCell || `${anchor.rowId}:${anchor.colId}`;
  }
  if (anchor.kind === 'slide') {
    return fallbackRef || (anchor.elementId ? 'Slide element' : 'Slide');
  }
  return fallbackRef ?? '';
}
