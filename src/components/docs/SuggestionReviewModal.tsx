import { Check, X } from 'lucide-react';
import type { CollectedSuggestion } from './SuggestionExtension';
import { ModalFrame } from '../shared/ModalFrame';

interface SuggestionReviewModalProps {
  open: boolean;
  suggestions: CollectedSuggestion[];
  onClose: () => void;
  onAccept: (id: string) => void;
  onReject: (id: string) => void;
  onAcceptAll: () => void;
  onRejectAll: () => void;
  onJump: (pos: number) => void;
}

const TYPE_LABEL: Record<CollectedSuggestion['type'], string> = {
  insert: 'Insert',
  delete: 'Deletion',
  format: 'Formatting',
};

const TYPE_CLASS: Record<CollectedSuggestion['type'], string> = {
  insert: 'bg-[#E6F4EA] text-[#137333]',
  delete: 'bg-[#FCE8E6] text-[#B3261E]',
  format: 'bg-[#E8F0FE] text-[#0B57D0]',
};

export function SuggestionReviewModal({
  open,
  suggestions,
  onClose,
  onAccept,
  onReject,
  onAcceptAll,
  onRejectAll,
  onJump,
}: SuggestionReviewModalProps) {
  if (!open) return null;
  return (
    <ModalFrame
      title="Review suggested edits"
      subtitle={`${suggestions.length} pending suggestion${suggestions.length === 1 ? '' : 's'}`}
      onClose={onClose}
      maxWidth="max-w-xl"
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={suggestions.length === 0}
            onClick={onAcceptAll}
            data-testid="suggestions-accept-all"
            className="h-9 px-3.5 rounded-full bg-[#0B57D0] text-white text-[13px] font-medium inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Accept all</span>
          </button>
          <button
            type="button"
            disabled={suggestions.length === 0}
            onClick={onRejectAll}
            data-testid="suggestions-reject-all"
            className="h-9 px-3.5 rounded-full border border-[#DADCE0] text-[#B3261E] text-[13px] font-medium inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Reject all</span>
          </button>
        </div>

        {suggestions.length === 0 ? (
          <p className="text-sm text-[#5F6368] py-4 text-center">No pending suggestions. Switch to Suggesting mode to propose edits.</p>
        ) : (
          <div className="space-y-2 max-h-[52vh] overflow-y-auto thin-scrollbar pr-1">
            {suggestions.map((s) => (
              <div key={s.id} className="rounded-xl border border-[#E8EAED] p-3 space-y-2 bg-white">
                <div className="flex items-center gap-2 text-[11px]">
                  <span className={`px-2 py-0.5 rounded-full font-semibold ${TYPE_CLASS[s.type]}`}>{TYPE_LABEL[s.type]}</span>
                  {s.type === 'format' && s.formatMark && (
                    <span className="text-[#5F6368] font-mono">{s.formatRemoved ? `remove ${s.formatMark}` : `add ${s.formatMark}`}</span>
                  )}
                  <span className="text-[#5F6368] font-medium">{s.authorName}</span>
                  <span className="text-[#80868B] tabular-nums ml-auto">
                    {s.createdAt ? new Date(s.createdAt).toLocaleString() : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => s.ranges[0] && onJump(s.ranges[0].from)}
                  className="block w-full text-left text-[13px] text-[#202124] bg-[#F8F9FA] rounded-lg px-3 py-2 break-words hover:bg-[#F1F3F4] cursor-pointer"
                  title="Jump to suggestion"
                >
                  {s.text || '(empty)'}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onAccept(s.id)}
                    className="h-8 px-3 rounded-full bg-[#137333] text-white text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Accept</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onReject(s.id)}
                    className="h-8 px-3 rounded-full border border-[#DADCE0] text-[#B3261E] text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </ModalFrame>
  );
}
