import { useEffect, useLayoutEffect, useRef } from 'react';
import { extractFormulaReferences } from '../../lib/sheets/formulaRefs';
import type { ActiveFunctionCall, FormulaAutocompleteResult } from '../../lib/sheets/formulaAssist';
import { FormulaAutocompletePopup, FormulaHelperTooltip } from './FormulaAssistPopup';

interface FloatingCellEditorProps {
  rect: { left: number; top: number; width: number; height: number };
  address: string;
  value: string;
  caret: number;
  isFormula: boolean;
  editingSource: 'bar' | 'cell';
  showAutocomplete: boolean;
  acState: FormulaAutocompleteResult | null;
  acVisible: boolean;
  acActiveIndex: number;
  helperVisible: boolean;
  activeCall: ActiveFunctionCall | null;
  helperCollapsed: boolean;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  color?: string;
  bg?: string;
  onChange: (nextValue: string, nextCaret: number) => void;
  onCaretChange: (nextCaret: number) => void;
  onFocusSource: () => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onBlur: (e: React.FocusEvent<HTMLDivElement>) => void;
  onSelectAc: (fnName: string) => void;
  onHoverAc: (idx: number) => void;
  onToggleHelperCollapse: () => void;
  onCloseHelper: () => void;
}

function getCaretCharacterOffset(element: HTMLElement): number {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return element.textContent?.length ?? 0;
  const range = sel.getRangeAt(0);
  if (!element.contains(range.endContainer)) return element.textContent?.length ?? 0;
  const preRange = range.cloneRange();
  preRange.selectNodeContents(element);
  preRange.setEnd(range.endContainer, range.endOffset);
  return preRange.toString().length;
}

function setCaretCharacterOffset(element: HTMLElement, targetOffset: number): void {
  const sel = window.getSelection();
  if (!sel) return;
  const clamped = Math.max(0, Math.min(targetOffset, element.textContent?.length ?? 0));
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let remaining = clamped;
  let node: Node | null = walker.nextNode();
  while (node) {
    const len = node.textContent?.length ?? 0;
    if (remaining <= len) {
      const range = document.createRange();
      range.setStart(node, remaining);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      return;
    }
    remaining -= len;
    node = walker.nextNode();
  }
  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);
}

function renderFormulaDomChildren(el: HTMLElement, text: string): void {
  const spans = text.startsWith('=') ? extractFormulaReferences(text) : [];
  el.textContent = '';
  if (spans.length === 0) {
    el.appendChild(document.createTextNode(text));
    return;
  }
  let cursor = 0;
  for (const sp of spans) {
    if (sp.startIdx > cursor) {
      el.appendChild(document.createTextNode(text.slice(cursor, sp.startIdx)));
    }
    const mark = document.createElement('span');
    mark.textContent = text.slice(sp.startIdx, sp.endIdx);
    mark.style.color = sp.color;
    mark.style.backgroundColor = `${sp.color}18`;
    mark.style.borderRadius = '2px';
    el.appendChild(mark);
    cursor = sp.endIdx;
  }
  if (cursor < text.length) {
    el.appendChild(document.createTextNode(text.slice(cursor)));
  }
}

export function FloatingCellEditor({
  rect,
  address,
  value,
  caret,
  isFormula,
  editingSource,
  showAutocomplete,
  acState,
  acVisible,
  acActiveIndex,
  helperVisible,
  activeCall,
  helperCollapsed,
  fontSize = 13,
  bold,
  italic,
  color = '#1F1F1F',
  bg = '#FFFFFF',
  onChange,
  onCaretChange,
  onFocusSource,
  onKeyDown,
  onBlur,
  onSelectAc,
  onHoverAc,
  onToggleHelperCollapse,
  onCloseHelper,
}: FloatingCellEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastRenderedValueRef = useRef<string | null>(null);
  const focusedOnceRef = useRef(false);

  // Focus when newly mounted as cell editor
  useEffect(() => {
    if (editingSource === 'cell' && !focusedOnceRef.current && editorRef.current) {
      focusedOnceRef.current = true;
      editorRef.current.focus();
      setCaretCharacterOffset(editorRef.current, caret);
    }
  }, [editingSource, caret]);

  // Synchronize external value updates (e.g. from Formula Bar or Formula Pointing Mode clicks)
  // and preserve caret position when rendering syntax-colored formula reference spans.
  useLayoutEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const domText = (el.textContent ?? '').replace(/\u00a0/g, ' ');
    const isFocused = document.activeElement === el;
    const needsFormulaHighlight = value.startsWith('=');

    if (domText !== value || (needsFormulaHighlight && lastRenderedValueRef.current !== value)) {
      const savedOffset = isFocused ? caret : value.length;
      renderFormulaDomChildren(el, value);
      lastRenderedValueRef.current = value;
      if (isFocused || editingSource === 'cell') {
        if (!isFocused && editingSource === 'cell') {
          el.focus();
        }
        setCaretCharacterOffset(el, savedOffset);
      }
    }
  }, [value, caret, editingSource]);

  const handleInput = (e: React.FormEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const raw = (el.textContent ?? '').replace(/\u00a0/g, ' ');
    const nextCaret = getCaretCharacterOffset(el);
    lastRenderedValueRef.current = raw.startsWith('=') ? null : raw;
    onChange(raw, nextCaret);
  };

  const handleSelectionSync = (e: React.SyntheticEvent<HTMLDivElement>) => {
    if (document.activeElement !== e.currentTarget) return;
    onCaretChange(getCaretCharacterOffset(e.currentTarget));
  };

  // Show popup anchored under active cell when editing in cell mode
  const showPopupHere = showAutocomplete && editingSource === 'cell' && (acVisible || helperVisible);

  return (
    <div
      style={{
        left: rect.left,
        top: rect.top,
        minWidth: Math.max(rect.width, 84),
        minHeight: rect.height,
      }}
      className="absolute z-40 pointer-events-auto"
    >
      <div
        ref={editorRef}
        role="textbox"
        aria-label={`Edit cell ${address}`}
        aria-multiline="false"
        contentEditable
        suppressContentEditableWarning
        spellCheck={false}
        data-testid="sheets-cell-editor"
        onFocus={onFocusSource}
        onInput={handleInput}
        onClick={handleSelectionSync}
        onKeyUp={(e) => {
          if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
            handleSelectionSync(e);
          }
        }}
        onKeyDown={(e) => {
          onKeyDown(e);
        }}
        onPaste={(e) => {
          e.preventDefault();
          const plain = e.clipboardData.getData('text/plain').replace(/\r?\n/g, ' ');
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0) {
            const range = sel.getRangeAt(0);
            range.deleteContents();
            const textNode = document.createTextNode(plain);
            range.insertNode(textNode);
            range.setStartAfter(textNode);
            range.collapse(true);
            sel.removeAllRanges();
            sel.addRange(range);
          }
          const el = e.currentTarget;
          const raw = (el.textContent ?? '').replace(/\u00a0/g, ' ');
          const nextCaret = getCaretCharacterOffset(el);
          lastRenderedValueRef.current = raw;
          onChange(raw, nextCaret);
        }}
        onBlur={onBlur}
        style={{
          fontSize: `${fontSize}px`,
          fontWeight: bold ? 600 : 400,
          fontStyle: italic ? 'italic' : 'normal',
          color: isFormula ? '#1F1F1F' : color,
          backgroundColor: bg,
          lineHeight: `${Math.max(18, rect.height - 6)}px`,
        }}
        className={`w-full min-h-full px-[7px] py-[2px] outline-none ring-2 ring-[#1A73E8] shadow-[0_2px_10px_rgba(26,115,232,0.22)] whitespace-pre ${
          isFormula ? 'font-mono' : 'font-sans'
        } cursor-text max-w-[min(560px,80vw)] overflow-x-auto`}
      />

      {showPopupHere && acVisible && acState && (
        <div
          className="absolute left-0 top-full mt-1 z-50"
          onMouseDown={(e) => e.preventDefault()}
        >
          <FormulaAutocompletePopup
            matches={acState.matches}
            activeIndex={acActiveIndex}
            onSelect={onSelectAc}
            onHover={onHoverAc}
          />
        </div>
      )}

      {showPopupHere && !acVisible && helperVisible && activeCall && (
        <div
          className="absolute left-0 top-full mt-1 z-50"
          onMouseDown={(e) => e.preventDefault()}
        >
          <FormulaHelperTooltip
            activeCall={activeCall}
            collapsed={helperCollapsed}
            onToggleCollapse={onToggleHelperCollapse}
            onClose={onCloseHelper}
          />
        </div>
      )}
    </div>
  );
}
