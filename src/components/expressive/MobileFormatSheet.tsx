import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlignLeft,
  Baseline,
  Bold,
  Check,
  Italic,
  List,
  Plus,
  Redo2,
  Underline,
  Undo2,
  X,
} from 'lucide-react';

export interface MobileAccessoryAction {
  id: string;
  label: string;
  icon: ReactNode;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export interface MobileAccessoryBarProps {
  /** Accent color matching the active editor app (Docs blue, Sheets green, Slides orange) */
  accentColor: string;
  /** Called when user taps `Done ✓` to exit edit mode / dismiss keyboard */
  onDone: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  isBold?: boolean;
  isItalic?: boolean;
  isUnderline?: boolean;
  onBold?: () => void;
  onItalic?: () => void;
  onUnderline?: () => void;
  onColor?: () => void;
  onAlign?: () => void;
  onList?: () => void;
  onInsert?: () => void;
  /** Opens/toggles the half-height `A_` Format Bottom Sheet */
  onOpenFormatSheet?: () => void;
  formatSheetOpen?: boolean;
  /** Optional extra app-specific buttons appended right before `+ Insert` / `A_` */
  extraActions?: MobileAccessoryAction[];
}

/** Prevent tapping toolbar controls from blurring the editor or losing text selection. */
const keepSelection = (e: React.MouseEvent | React.PointerEvent) => {
  e.preventDefault();
};

/**
 * Keyboard-docked single-row mobile accessory toolbar (< 768px).
 * Positioned directly above the virtual keyboard using `--keyboard-height`.
 */
export function MobileAccessoryBar({
  accentColor,
  onDone,
  onUndo,
  onRedo,
  canUndo = true,
  canRedo = true,
  isBold,
  isItalic,
  isUnderline,
  onBold,
  onItalic,
  onUnderline,
  onColor,
  onAlign,
  onList,
  onInsert,
  onOpenFormatSheet,
  formatSheetOpen = false,
  extraActions,
}: MobileAccessoryBarProps) {
  return (
    <div
      data-testid="mobile-accessory-bar"
      role="toolbar"
      aria-label="Mobile formatting bar"
      style={{
        bottom: 'var(--keyboard-height, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
      className="no-print md:hidden fixed left-0 right-0 z-[72] bg-white/98 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_20px_rgba(15,23,42,0.08)] transition-[bottom] duration-150"
    >
      <div className="flex items-center gap-1 px-2 h-12 overflow-x-auto thin-scrollbar">
        {/* Done ✓ */}
        <button
          type="button"
          data-testid="mobile-accessory-done"
          onClick={onDone}
          style={{ color: accentColor }}
          className="h-9 px-3 rounded-full inline-flex items-center gap-1 text-[13px] font-semibold hover:bg-slate-100 active:bg-slate-200 shrink-0 whitespace-nowrap cursor-pointer"
        >
          <Check className="w-4 h-4 stroke-[2.5]" />
          <span>Done</span>
        </button>

        <span className="w-px h-5 bg-slate-200 mx-0.5 shrink-0" aria-hidden="true" />

        {onUndo && (
          <AccessoryIconBtn
            label="Undo"
            disabled={!canUndo}
            onClick={onUndo}
            accentColor={accentColor}
          >
            <Undo2 className="w-[18px] h-[18px]" />
          </AccessoryIconBtn>
        )}
        {onRedo && (
          <AccessoryIconBtn
            label="Redo"
            disabled={!canRedo}
            onClick={onRedo}
            accentColor={accentColor}
          >
            <Redo2 className="w-[18px] h-[18px]" />
          </AccessoryIconBtn>
        )}

        {(onUndo || onRedo) && (onBold || onItalic || onUnderline) && (
          <span className="w-px h-5 bg-slate-200 mx-0.5 shrink-0" aria-hidden="true" />
        )}

        {onBold && (
          <AccessoryIconBtn
            label="Bold"
            active={isBold}
            onClick={onBold}
            accentColor={accentColor}
          >
            <Bold className="w-[18px] h-[18px]" />
          </AccessoryIconBtn>
        )}
        {onItalic && (
          <AccessoryIconBtn
            label="Italic"
            active={isItalic}
            onClick={onItalic}
            accentColor={accentColor}
          >
            <Italic className="w-[18px] h-[18px]" />
          </AccessoryIconBtn>
        )}
        {onUnderline && (
          <AccessoryIconBtn
            label="Underline"
            active={isUnderline}
            onClick={onUnderline}
            accentColor={accentColor}
          >
            <Underline className="w-[18px] h-[18px]" />
          </AccessoryIconBtn>
        )}

        {onColor && (
          <AccessoryIconBtn label="Text color" onClick={onColor} accentColor={accentColor}>
            <Baseline className="w-[18px] h-[18px]" />
          </AccessoryIconBtn>
        )}

        {onAlign && (
          <AccessoryIconBtn label="Alignment" onClick={onAlign} accentColor={accentColor}>
            <AlignLeft className="w-[18px] h-[18px]" />
          </AccessoryIconBtn>
        )}

        {onList && (
          <AccessoryIconBtn label="List" onClick={onList} accentColor={accentColor}>
            <List className="w-[18px] h-[18px]" />
          </AccessoryIconBtn>
        )}

        {extraActions?.map((action) => (
          <AccessoryIconBtn
            key={action.id}
            label={action.label}
            active={action.active}
            disabled={action.disabled}
            onClick={action.onClick}
            accentColor={accentColor}
          >
            {action.icon}
          </AccessoryIconBtn>
        ))}

        {(onInsert || onOpenFormatSheet) && (
          <span className="w-px h-5 bg-slate-200 mx-0.5 shrink-0" aria-hidden="true" />
        )}

        {onInsert && (
          <AccessoryIconBtn
            label="Insert"
            onClick={onInsert}
            accentColor={accentColor}
            testId="mobile-accessory-insert"
          >
            <Plus className="w-[19px] h-[19px]" />
          </AccessoryIconBtn>
        )}

        {onOpenFormatSheet && (
          <button
            type="button"
            data-testid="mobile-accessory-format"
            onMouseDown={keepSelection}
            onClick={onOpenFormatSheet}
            aria-label="Format"
            aria-pressed={formatSheetOpen}
            style={
              formatSheetOpen
                ? { backgroundColor: `${accentColor}1A`, color: accentColor }
                : undefined
            }
            className="h-9 px-2.5 rounded-lg inline-flex items-center justify-center text-[15px] font-serif font-semibold text-[#1F1F1F] hover:bg-slate-100 active:bg-slate-200 shrink-0 cursor-pointer"
          >
            <span className="inline-flex flex-col items-center leading-none">
              <span className="text-[15px] leading-[15px]">A</span>
              <span
                className="w-3.5 h-[2px] rounded-full mt-[1px]"
                style={{ backgroundColor: formatSheetOpen ? accentColor : '#444746' }}
              />
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

function AccessoryIconBtn({
  label,
  active,
  disabled,
  onClick,
  accentColor,
  testId,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  accentColor: string;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={keepSelection}
      onClick={onClick}
      style={
        active
          ? { backgroundColor: `${accentColor}1A`, color: accentColor }
          : undefined
      }
      className="w-9 h-9 rounded-lg flex items-center justify-center text-[#3C4043] hover:bg-slate-100 active:bg-slate-200 disabled:opacity-35 disabled:pointer-events-none shrink-0 transition-colors cursor-pointer"
    >
      {children}
    </button>
  );
}

export type MobileFormatTab = 'text' | 'secondary';

export interface MobileFormatSheetProps {
  open: boolean;
  onClose: () => void;
  accentColor: string;
  /** Label for the primary tab. Defaults to "Text". */
  textTabLabel?: string;
  /** Label for the secondary tab: e.g. "Paragraph", "Cell", or "Shape". */
  secondaryTabLabel: string;
  /** Optional controlled active tab */
  activeTab?: MobileFormatTab;
  onTabChange?: (tab: MobileFormatTab) => void;
  /** Controls shown inside the Text tab */
  textContent: ReactNode;
  /** Controls shown inside the Paragraph / Cell / Shape tab */
  secondaryContent: ReactNode;
}

const FORMAT_DISMISS_DRAG = 72;

/**
 * Half-height swipe-to-dismiss mobile Format Bottom Sheet (`A_`).
 * Keeps editor selection intact via `preventDefault()` on pointer/mouse down
 * inside the sheet so users can toggle bold, alignment, colors, or styles live.
 */
export function MobileFormatSheet({
  open,
  onClose,
  accentColor,
  textTabLabel = 'Text',
  secondaryTabLabel,
  activeTab: controlledTab,
  onTabChange,
  textContent,
  secondaryContent,
}: MobileFormatSheetProps) {
  const [internalTab, setInternalTab] = useState<MobileFormatTab>('text');
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const dragStartYRef = useRef<number | null>(null);
  const dragPointerIdRef = useRef<number | null>(null);

  const activeTab = controlledTab ?? internalTab;
  const setTab = useCallback(
    (next: MobileFormatTab) => {
      if (onTabChange) onTabChange(next);
      else setInternalTab(next);
    },
    [onTabChange],
  );

  useEffect(() => {
    if (!open) return;
    setDragOffset(0);
    setIsDragging(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartYRef.current = e.clientY;
    dragPointerIdRef.current = e.pointerId;
    setIsDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId || dragStartYRef.current === null) return;
    setDragOffset(Math.max(0, e.clientY - dragStartYRef.current));
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId) return;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    const dismiss = dragOffset > FORMAT_DISMISS_DRAG;
    dragStartYRef.current = null;
    dragPointerIdRef.current = null;
    setIsDragging(false);
    setDragOffset(0);
    if (dismiss) onClose();
  };

  if (!open) return null;

  return (
    <div
      data-testid="mobile-format-sheet"
      role="region"
      aria-label="Format options"
      onMouseDown={keepSelection}
      style={{
        bottom: 'calc(var(--keyboard-height, 0px) + 3rem + env(safe-area-inset-bottom, 0px))',
        transform: dragOffset > 0 ? `translateY(${dragOffset}px)` : undefined,
        transition: isDragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      className="no-print md:hidden fixed left-0 right-0 z-[71] max-h-[44vh] flex flex-col bg-white rounded-t-[20px] shadow-[0_-8px_32px_rgba(15,23,42,0.16)] border-t border-slate-200 overflow-hidden wd-sheet-enter"
    >
      {/* Drag handle */}
      <div
        onPointerDown={handleDragStart}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
        onPointerCancel={handleDragEnd}
        className="pt-2 pb-1 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing shrink-0"
        aria-hidden="true"
      >
        <span className="w-10 h-1 rounded-full bg-slate-300" />
      </div>

      {/* Tabs Header */}
      <div className="flex items-center justify-between px-3 border-b border-slate-100 shrink-0">
        <div className="flex items-center gap-1 flex-1" role="tablist">
          {(['text', 'secondary'] as const).map((tabId) => {
            const selected = activeTab === tabId;
            const label = tabId === 'text' ? textTabLabel : secondaryTabLabel;
            return (
              <button
                key={tabId}
                type="button"
                role="tab"
                data-testid={`mobile-format-tab-${tabId}`}
                aria-selected={selected}
                onMouseDown={keepSelection}
                onClick={() => setTab(tabId)}
                style={selected ? { color: accentColor } : undefined}
                className="relative flex-1 min-h-[44px] px-3 text-[14px] font-semibold text-[#5F6368] hover:text-[#1F1F1F] transition-colors cursor-pointer"
              >
                {label}
                {selected && (
                  <span
                    className="absolute bottom-0 left-4 right-4 h-[2.5px] rounded-t-full"
                    style={{ backgroundColor: accentColor }}
                  />
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onMouseDown={keepSelection}
          onClick={onClose}
          aria-label="Close format sheet"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-slate-100 active:bg-slate-200 shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4">
        {activeTab === 'text' ? textContent : secondaryContent}
      </div>
    </div>
  );
}
