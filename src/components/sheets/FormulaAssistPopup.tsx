import { ChevronDown, ChevronUp, CornerDownLeft, HelpCircle, X } from 'lucide-react';
import type { ActiveFunctionCall, FormulaFunctionDoc } from '../../lib/sheets/formulaAssist';

interface FormulaAutocompletePopupProps {
  matches: FormulaFunctionDoc[];
  activeIndex: number;
  onSelect: (fnName: string) => void;
  onHover: (idx: number) => void;
}

export function FormulaAutocompletePopup({
  matches,
  activeIndex,
  onSelect,
  onHover,
}: FormulaAutocompletePopupProps) {
  if (matches.length === 0) return null;
  const clamped = Math.max(0, Math.min(matches.length - 1, activeIndex));
  const highlighted = matches[clamped];

  return (
    <div
      role="listbox"
      aria-label="Formula function suggestions"
      data-testid="formula-autocomplete-popup"
      className="w-[min(360px,calc(100vw-24px))] bg-white border border-[#DCE2EA] rounded-2xl shadow-[0_10px_30px_rgba(15,23,42,0.16)] overflow-hidden animate-m3-pop"
    >
      <div className="max-h-60 overflow-y-auto thin-scrollbar py-1">
        {matches.map((doc, idx) => {
          const isActive = idx === clamped;
          return (
            <button
              key={doc.name}
              type="button"
              role="option"
              aria-selected={isActive}
              data-testid={`formula-ac-item-${doc.name}`}
              onMouseEnter={() => onHover(idx)}
              onMouseDown={(e) => {
                e.preventDefault();
                onSelect(doc.name);
              }}
              className={`w-full px-3.5 py-2 text-left transition-colors flex flex-col gap-0.5 ${
                isActive ? 'bg-[#E6F4EA]' : 'hover:bg-[#F4F7F5]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`font-mono text-[13px] font-semibold ${isActive ? 'text-[#0D5524]' : 'text-[#1F1F1F]'}`}>
                  {doc.name}
                </span>
                <span className="text-[10px] font-medium uppercase tracking-wider text-[#5F6368]">
                  {doc.category}
                </span>
              </div>
              <div className="text-[11px] text-[#444746] leading-snug truncate">
                {doc.summary}
              </div>
            </button>
          );
        })}
      </div>

      {highlighted && (
        <div className="px-3.5 py-2.5 bg-[#F8FAFD] border-t border-[#E6EAF0] space-y-1">
          <div className="font-mono text-[11px] font-medium text-[#0D5524] truncate">
            {highlighted.syntax}
          </div>
          <div className="flex items-center justify-between gap-2 text-[10px] text-[#5F6368]">
            <span className="font-mono truncate">Ex: {highlighted.example}</span>
            <span className="inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
              <CornerDownLeft className="w-3 h-3" />
              Tab / Enter
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

interface FormulaHelperTooltipProps {
  activeCall: ActiveFunctionCall;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onClose: () => void;
}

export function FormulaHelperTooltip({
  activeCall,
  collapsed,
  onToggleCollapse,
  onClose,
}: FormulaHelperTooltipProps) {
  const { doc, highlightedParamIndex } = activeCall;
  const activeParam =
    highlightedParamIndex >= 0 && highlightedParamIndex < doc.params.length
      ? doc.params[highlightedParamIndex]
      : null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="formula-helper-tooltip"
      className="w-[min(470px,calc(100vw-24px))] bg-white border border-[#DCE2EA] rounded-2xl shadow-[0_8px_24px_rgba(15,23,42,0.14)] overflow-hidden"
    >
      <div className="px-3.5 py-2 flex items-center justify-between gap-2 bg-[#F8FAFD]">
        <div className="flex items-center gap-2 min-w-0">
          <HelpCircle className="w-3.5 h-3.5 text-[#137333] shrink-0" />
          <div className="font-mono text-[12px] text-[#1F1F1F] truncate">
            <span className="font-semibold text-[#0D5524]">{doc.name}</span>
            <span className="text-[#5F6368]">(</span>
            {doc.params.map((param, idx) => {
              const isCurrent = idx === highlightedParamIndex;
              const label = param.optional
                ? `[${param.name}${param.variadic ? ', ...' : ''}]`
                : param.name;
              return (
                <span key={param.name}>
                  {idx > 0 && <span className="text-[#5F6368]">, </span>}
                  <span
                    className={
                      isCurrent
                        ? 'px-1 py-0.5 rounded bg-[#E6F4EA] text-[#0D5524] font-semibold'
                        : 'text-[#444746]'
                    }
                  >
                    {label}
                  </span>
                </span>
              );
            })}
            <span className="text-[#5F6368]">)</span>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onToggleCollapse();
            }}
            aria-label={collapsed ? 'Expand formula help' : 'Collapse formula help'}
            className="p-1 rounded-full text-[#5F6368] hover:bg-[#E8EEF6] transition-colors"
          >
            {collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onClose();
            }}
            aria-label="Hide formula help"
            className="p-1 rounded-full text-[#5F6368] hover:bg-[#E8EEF6] transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="px-3.5 py-2.5 space-y-1.5 border-t border-[#E6EAF0] bg-white">
          <p className="text-[12px] text-[#444746] leading-snug">{doc.summary}</p>
          {activeParam && (
            <div className="text-[11px] leading-snug text-[#1F1F1F]">
              <span className="font-mono font-semibold text-[#0D5524]">{activeParam.name}:</span>{' '}
              <span className="text-[#444746]">{activeParam.description}</span>
            </div>
          )}
          <div className="text-[11px] text-[#5F6368] font-mono pt-0.5">
            Example: <span className="text-[#1F1F1F]">{doc.example}</span>
          </div>
        </div>
      )}
    </div>
  );
}
