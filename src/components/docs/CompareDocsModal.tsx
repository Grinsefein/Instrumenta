import { useEffect, useState } from 'react';
import { ExternalLink, GitCompareArrows } from 'lucide-react';
import { ModalFrame } from '../shared/ModalFrame';

export interface ComparableDoc {
  id: string;
  title: string;
  updatedAt?: number;
}

interface CompareDocsModalProps {
  open: boolean;
  currentTitle: string;
  docs: ComparableDoc[];
  loadingDocs: boolean;
  onClose: () => void;
  onCompare: (targetId: string) => Promise<{ id: string; title: string } | null>;
  onOpenResult: (docId: string) => void;
}

export function CompareDocsModal({
  open,
  currentTitle,
  docs,
  loadingDocs,
  onClose,
  onCompare,
  onOpenResult,
}: CompareDocsModalProps) {
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ id: string; title: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedId('');
      setBusy(false);
      setResult(null);
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const handleCompare = async () => {
    if (!selectedId) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const created = await onCompare(selectedId);
      if (created) {
        setResult(created);
      } else {
        setError('Comparison failed. The target document may not be readable.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title="Compare documents"
      subtitle={`Diff this document against another doc and materialize the differences as suggestions`}
      onClose={onClose}
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        <p className="text-[13px] text-[#5F6368]">
          Comparing <strong className="text-[#202124]">{currentTitle}</strong> with the selected document. A new
          document is created where additions and removals appear as insert/delete suggestions you can accept or reject.
        </p>

        <label className="block">
          <span className="text-xs font-semibold text-[#444746] block mb-1.5">Document to compare against</span>
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            disabled={loadingDocs || busy}
            data-testid="compare-target-select"
            className="w-full h-10 px-3 rounded-lg border border-[#DADCE0] text-sm bg-white outline-none focus:border-[#0B57D0]"
          >
            <option value="">{loadingDocs ? 'Loading documents…' : 'Choose a document…'}</option>
            {docs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
        </label>

        {error && <p className="text-[13px] text-[#B3261E]">{error}</p>}

        {result && (
          <div className="rounded-xl border border-[#CEEAD6] bg-[#E6F4EA] p-3 flex items-center justify-between gap-3">
            <span className="text-[13px] text-[#0D5524] font-medium truncate">Created “{result.title}”</span>
            <button
              type="button"
              onClick={() => onOpenResult(result.id)}
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#137333] hover:underline cursor-pointer shrink-0"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Open</span>
            </button>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 h-9 rounded-full border border-[#DADCE0] text-[13px] font-medium text-[#444746] hover:bg-[#F8F9FA] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!selectedId || busy}
            onClick={() => void handleCompare()}
            data-testid="compare-run-btn"
            className="px-4 h-9 rounded-full bg-[#0B57D0] text-white text-[13px] font-medium inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <GitCompareArrows className="w-4 h-4" />
            <span>{busy ? 'Comparing…' : 'Create comparison'}</span>
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}
