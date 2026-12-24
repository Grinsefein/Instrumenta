import { useEffect, useState } from 'react';
import { Check, Import, Loader2 } from 'lucide-react';
import type { DocMeta, SlidePage, SlideThemeBundle } from '../../lib/types';
import { apiFetch } from '../../lib/auth';
import { renderSlideToSvgDataUrl } from '../../lib/slides/slideThumbnails';
import { normalizeThemeBundle, resolveElement } from '../../lib/slides/themeCascade';
import { uid } from '../../lib/slides/themes';
import { ModalFrame } from '../shared/ModalFrame';

interface ImportSlidesModalProps {
  open: boolean;
  currentDocId: string;
  currentBundle: SlideThemeBundle;
  onImport: (slides: SlidePage[]) => void;
  onClose: () => void;
}

interface SourceDeckPayload {
  docId: string;
  title: string;
  themeId: string;
  themeBundle: SlideThemeBundle | null;
  slides: SlidePage[];
}

export function ImportSlidesModal({
  open,
  currentDocId,
  currentBundle,
  onImport,
  onClose,
}: ImportSlidesModalProps) {
  const [decks, setDecks] = useState<DocMeta[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [selectedDeckId, setSelectedDeckId] = useState<string>('');
  const [sourceDeck, setSourceDeck] = useState<SourceDeckPayload | null>(null);
  const [loadingSlides, setLoadingSlides] = useState(false);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [keepOriginalTheme, setKeepOriginalTheme] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setLoadingList(true);
    apiFetch('/api/docs?kind=slide&limit=100')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed to load presentations'))))
      .then((data: { docs: DocMeta[] }) => {
        const otherDecks = (data.docs ?? []).filter((d) => d.id !== currentDocId && !d.trashed);
        setDecks(otherDecks);
        if (otherDecks.length > 0 && !selectedDeckId) {
          setSelectedDeckId(otherDecks[0].id);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load decks'))
      .finally(() => setLoadingList(false));
  }, [open, currentDocId, selectedDeckId]);

  useEffect(() => {
    if (!open || !selectedDeckId) return;
    setLoadingSlides(true);
    setError(null);
    setCheckedIds(new Set());
    apiFetch(`/api/docs/${encodeURIComponent(selectedDeckId)}/slides-content`)
      .then((res) => {
        if (!res.ok) throw new Error('You do not have permission to import from this deck.');
        return res.json();
      })
      .then((payload: SourceDeckPayload) => {
        setSourceDeck(payload);
      })
      .catch((err) => {
        setSourceDeck(null);
        setError(err instanceof Error ? err.message : 'Could not load slides');
      })
      .finally(() => setLoadingSlides(false));
  }, [open, selectedDeckId]);

  if (!open) return null;

  const sourceBundle = sourceDeck
    ? normalizeThemeBundle(sourceDeck.themeBundle, sourceDeck.themeId)
    : currentBundle;

  const toggleSlide = (id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirmImport = () => {
    if (!sourceDeck || checkedIds.size === 0) return;
    const chosen = sourceDeck.slides.filter((s) => checkedIds.has(s.id));
    const prepared: SlidePage[] = chosen.map((s) => {
      const idMap = new Map<string, string>();
      for (const el of s.elements) idMap.set(el.id, uid('el'));

      const nextElements = s.elements.map((el) => {
        const newId = idMap.get(el.id) ?? uid('el');
        const nextConnector = el.connector
          ? {
              ...el.connector,
              start: el.connector.start.elementId
                ? { ...el.connector.start, elementId: idMap.get(el.connector.start.elementId) ?? el.connector.start.elementId }
                : el.connector.start,
              end: el.connector.end.elementId
                ? { ...el.connector.end, elementId: idMap.get(el.connector.end.elementId) ?? el.connector.end.elementId }
                : el.connector.end,
            }
          : undefined;

        if (keepOriginalTheme) {
          // Bake resolved original theme colors/fonts onto each element so it preserves look
          const resolved = resolveElement(el, s, sourceBundle);
          return {
            ...resolved,
            id: newId,
            placeholderId: undefined,
            overriddenFields: undefined,
            connector: nextConnector,
            style: { ...resolved.style },
          };
        }

        // Adapt to destination theme: strip baked hexes from placeholder-linked elements
        return {
          ...el,
          id: newId,
          connector: nextConnector,
          style: el.placeholderId ? {} : { ...el.style },
        };
      });

      const bgHex = keepOriginalTheme ? (s.background ?? sourceBundle.theme.background) : s.background;

      return {
        ...s,
        id: uid('slide'),
        layoutId: keepOriginalTheme ? undefined : s.layoutId,
        background: bgHex,
        elements: nextElements,
      };
    });

    onImport(prepared);
    onClose();
  };

  return (
    <ModalFrame
      title="Import slides"
      icon={<Import className="w-4 h-4 text-[#C2591A]" />}
      onClose={onClose}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4 text-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex-1 min-w-0">
            <label className="block text-[11px] font-medium text-[#5F6368] mb-1">Source presentation</label>
            <select
              value={selectedDeckId}
              onChange={(e) => setSelectedDeckId(e.target.value)}
              disabled={loadingList || decks.length === 0}
              className="w-full px-3 py-2 border border-[#DADCE0] rounded-xl bg-[#F8FAFD] text-xs outline-none focus:border-[#C2591A]"
            >
              {decks.length === 0 && <option value="">No other presentations available</option>}
              {decks.map((d) => (
                <option key={d.id} value={d.id}>{d.title}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 pt-4">
            <button
              type="button"
              disabled={!sourceDeck}
              onClick={() => setCheckedIds(new Set(sourceDeck?.slides.map((s) => s.id) ?? []))}
              className="px-3 py-1.5 rounded-full border border-[#DADCE0] hover:bg-[#F8FAFD] text-[11px] font-medium disabled:opacity-40 cursor-pointer"
            >
              Select all
            </button>
            <button
              type="button"
              disabled={checkedIds.size === 0}
              onClick={() => setCheckedIds(new Set())}
              className="px-3 py-1.5 rounded-full border border-[#DADCE0] hover:bg-[#F8FAFD] text-[11px] font-medium disabled:opacity-40 cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-[#FCE8E6] text-[#B3261E] text-xs">{error}</div>
        )}

        <div className="min-h-[240px] max-h-[380px] overflow-y-auto thin-scrollbar rounded-xl border border-[#E8EAED] bg-[#F8FAFD] p-3">
          {loadingSlides || loadingList ? (
            <div className="h-56 flex items-center justify-center gap-2 text-[#5F6368]">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading slides…
            </div>
          ) : !sourceDeck || sourceDeck.slides.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-[#5F6368]">
              Select a presentation to preview its slides.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {sourceDeck.slides.map((s, idx) => {
                const checked = checkedIds.has(s.id);
                const previewUrl = renderSlideToSvgDataUrl(s, sourceBundle.theme.background, {
                  slideNumber: idx + 1,
                  themeBundle: keepOriginalTheme ? sourceBundle : currentBundle,
                });
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleSlide(s.id)}
                    className={`relative rounded-xl border-2 p-1.5 bg-white text-left transition-all cursor-pointer ${
                      checked ? 'border-[#C2591A] ring-2 ring-[#FEEFC3]' : 'border-[#E1E3E1] hover:border-[#9AA0A6]'
                    }`}
                  >
                    <img
                      src={previewUrl}
                      alt={`Slide ${idx + 1}`}
                      className="w-full aspect-video rounded-md object-cover border border-black/10"
                    />
                    <div className="flex items-center justify-between mt-1.5 px-1">
                      <span className="font-mono text-[11px] text-[#5F6368]">Slide {idx + 1}</span>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                          checked ? 'bg-[#C2591A] border-[#C2591A] text-white' : 'border-[#9AA0A6] bg-white'
                        }`}
                      >
                        {checked && <Check className="w-2.5 h-2.5" />}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={keepOriginalTheme}
              onChange={(e) => setKeepOriginalTheme(e.target.checked)}
              className="accent-[#C2591A] w-4 h-4"
            />
            <span className="text-xs text-[#1F1F1F] font-medium">Keep original theme</span>
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-full border border-[#DADCE0] hover:bg-[#F8FAFD] text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={checkedIds.size === 0}
              onClick={handleConfirmImport}
              className="px-5 py-1.5 rounded-full bg-[#C2591A] hover:bg-[#A14611] text-white text-xs font-medium disabled:opacity-40 cursor-pointer"
            >
              Import {checkedIds.size > 0 ? `${checkedIds.size} slide${checkedIds.size === 1 ? '' : 's'}` : 'slides'}
            </button>
          </div>
        </div>
      </div>
    </ModalFrame>
  );
}
