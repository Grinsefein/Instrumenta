import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Link2,
  Maximize2,
  Search,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { SlidePage } from '../../lib/types';
import { ModalFrame } from '../shared/ModalFrame';

export type SlidesDialogKind =
  | null
  | 'pageSetup'
  | 'tablePicker'
  | 'findReplace'
  | 'spellcheck'
  | 'linkedObjects'
  | 'preferences'
  | 'addons';

export type SlidesAspectRatio = '16:9' | '4:3' | '16:10';

export interface SlidesViewSettings {
  showGuides: boolean;
  snapToGrid: boolean;
  showNotes: boolean;
  showFilmstrip: boolean;
  gridView: boolean;
  zoom: 'fit' | number;
  showSlideNumbers: boolean;
  focusMode: boolean;
  aspectRatio: SlidesAspectRatio;
  docLanguage: string;
  livePointers?: boolean;
}

interface SlidesMenuDialogsProps {
  active: SlidesDialogKind;
  onClose: () => void;
  onRestoreFocus?: () => void;
  slides: SlidePage[];
  settings: SlidesViewSettings;
  onUpdateSettings: (patch: Partial<SlidesViewSettings>) => void;
  onInsertTable: (rows: number, cols: number) => void;
  onFindReplace: (find: string, replace: string, replaceAll: boolean) => number;
  onJumpToSlide: (idx: number) => void;
  canEdit: boolean;
  spellIssues: { slideIdx: number; word: string; suggestion: string }[];
  onApplySpellFix: (slideIdx: number, fromWord: string, toWord: string) => void;
}

const SLIDE_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'de', label: 'Deutsch' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
  { code: 'it', label: 'Italiano' },
];

export function SlidesMenuDialogs(props: SlidesMenuDialogsProps) {
  const { active, onClose, onRestoreFocus, settings, onUpdateSettings, canEdit } = props;
  const [hoverTable, setHoverTable] = useState<{ r: number; c: number }>({ r: 3, c: 3 });
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [findStatus, setFindStatus] = useState('');

  useEffect(() => {
    if (!active) return;
    setFindStatus('');
  }, [active]);

  const linkedObjects = useMemo(() => {
    const list: { slideIdx: number; type: string; summary: string }[] = [];
    props.slides.forEach((s, idx) => {
      s.elements.forEach((el) => {
        if (el.type === 'table') {
          const r = el.tableData?.length ?? 0;
          const c = el.tableData?.[0]?.length ?? 0;
          list.push({ slideIdx: idx, type: 'Table', summary: `${r}×${c} table` });
        } else if (el.type === 'image') {
          list.push({ slideIdx: idx, type: 'Image', summary: 'Embedded slide image' });
        }
      });
    });
    return list;
  }, [props.slides]);

  if (!active) return null;

  if (active === 'pageSetup') {
    return (
      <ModalFrame
        title="Page setup"
        icon={<Maximize2 className="w-4 h-4 text-[#C2591A]" />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div>
            <div className="text-xs font-medium text-[#5F6368] mb-2">Slide aspect ratio</div>
            <div className="flex flex-wrap gap-2">
              {([
                ['16:9', 'Widescreen 16:9'],
                ['16:10', 'Widescreen 16:10'],
                ['4:3', 'Standard 4:3'],
              ] as [SlidesAspectRatio, string][]).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onUpdateSettings({ aspectRatio: val })}
                  className={`px-3.5 py-2 rounded-full text-xs border transition-colors cursor-pointer ${
                    settings.aspectRatio === val
                      ? 'border-[#C2591A] bg-[#FEF0E6] text-[#C2591A] font-medium'
                      : 'border-[#DADCE0] text-[#444746] hover:bg-[#F8FAFD]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-[#5F6368] mb-2">Presentation language</div>
            <div className="flex flex-wrap gap-1.5">
              {SLIDE_LANGUAGES.map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => onUpdateSettings({ docLanguage: lang.code })}
                  className={`px-3 py-1.5 rounded-full text-xs border cursor-pointer ${
                    settings.docLanguage === lang.code
                      ? 'border-[#C2591A] bg-[#FEF0E6] text-[#C2591A] font-medium'
                      : 'border-[#DADCE0] text-[#444746]'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 text-xs font-medium bg-[#C2591A] text-white rounded-full hover:bg-[#A04712] cursor-pointer"
            >
              Apply
            </button>
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (active === 'tablePicker') {
    return (
      <ModalFrame
        title="Insert table"
        icon={<Settings className="w-4 h-4 text-[#C2591A]" />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-xs"
      >
        <div className="space-y-3 flex flex-col items-center">
          <div className="text-xs font-medium text-[#444746] tabular-nums">
            {hoverTable.r} × {hoverTable.c} table
          </div>
          <div className="grid grid-cols-6 gap-1.5 p-2 rounded-xl bg-[#F8FAFD] border border-[#E8EAED]">
            {Array.from({ length: 6 }, (_, r) =>
              Array.from({ length: 6 }, (_, c) => {
                const activeCell = r < hoverTable.r && c < hoverTable.c;
                return (
                  <button
                    key={`${r}-${c}`}
                    type="button"
                    onMouseEnter={() => setHoverTable({ r: r + 1, c: c + 1 })}
                    onClick={() => {
                      props.onInsertTable(r + 1, c + 1);
                      onClose();
                    }}
                    aria-label={`Insert ${r + 1} by ${c + 1} table`}
                    className={`w-7 h-7 rounded border transition-colors cursor-pointer ${
                      activeCell ? 'bg-[#FEF0E6] border-[#C2591A]' : 'bg-white border-[#DADCE0]'
                    }`}
                  />
                );
              }),
            )}
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (active === 'findReplace') {
    return (
      <ModalFrame
        title="Find and replace"
        icon={<Search className="w-4 h-4 text-[#C2591A]" />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          <input
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            placeholder="Find text across slides & notes…"
            className="w-full px-3 py-2 text-xs border border-[#DADCE0] rounded-xl outline-none focus:border-[#C2591A]"
          />
          <input
            value={replaceQuery}
            onChange={(e) => setReplaceQuery(e.target.value)}
            placeholder="Replace with…"
            className="w-full px-3 py-2 text-xs border border-[#DADCE0] rounded-xl outline-none focus:border-[#C2591A]"
          />
          {findStatus && <p className="text-xs text-[#C2591A] font-medium">{findStatus}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={!findQuery}
              onClick={() => {
                const count = props.onFindReplace(findQuery, replaceQuery, false);
                setFindStatus(count > 0 ? `Found on ${count} slide element(s).` : 'No matches found.');
              }}
              className="px-4 py-1.5 text-xs font-medium border border-[#DADCE0] rounded-full hover:bg-[#F1F3F4] disabled:opacity-40 cursor-pointer"
            >
              Find
            </button>
            <button
              type="button"
              disabled={!canEdit || !findQuery}
              onClick={() => {
                const count = props.onFindReplace(findQuery, replaceQuery, true);
                setFindStatus(count > 0 ? `Replaced in ${count} element(s).` : 'No matches found.');
              }}
              className="px-4 py-1.5 text-xs font-medium bg-[#C2591A] text-white rounded-full hover:bg-[#A04712] disabled:opacity-40 cursor-pointer"
            >
              Replace all
            </button>
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (active === 'spellcheck') {
    return (
      <ModalFrame
        title="Spelling check"
        icon={<Check className="w-4 h-4 text-[#C2591A]" />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-md"
      >
        {props.spellIssues.length === 0 ? (
          <p className="text-xs text-[#137333] py-3">No common spelling issues found in this presentation.</p>
        ) : (
          <div className="space-y-2">
            {props.spellIssues.map((issue, idx) => (
              <div key={`${issue.slideIdx}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#E8EAED]">
                <div className="min-w-0">
                  <span className="text-[11px] font-mono text-[#5F6368] mr-2">Slide {issue.slideIdx + 1}</span>
                  <span className="text-xs line-through text-[#B3261E] mr-1.5">{issue.word}</span>
                  <span className="text-xs font-semibold text-[#137333]">{issue.suggestion}</span>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => props.onApplySpellFix(issue.slideIdx, issue.word, issue.suggestion)}
                    className="px-2.5 py-1 text-[11px] font-medium bg-[#FEF0E6] text-[#C2591A] rounded-full hover:bg-[#FADEC9] cursor-pointer"
                  >
                    Fix
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </ModalFrame>
    );
  }

  if (active === 'linkedObjects') {
    return (
      <ModalFrame
        title="Embedded & linked objects"
        icon={<Link2 className="w-4 h-4 text-[#C2591A]" />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-md"
      >
        {linkedObjects.length === 0 ? (
          <p className="text-xs text-[#5F6368] py-2">No tables or images embedded in this deck yet.</p>
        ) : (
          <div className="space-y-1.5">
            {linkedObjects.map((obj, idx) => (
              <button
                key={`${obj.slideIdx}-${idx}`}
                type="button"
                onClick={() => {
                  props.onJumpToSlide(obj.slideIdx);
                  onClose();
                }}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#E8EAED] hover:bg-[#F8FAFD] text-left cursor-pointer"
              >
                <div>
                  <div className="text-xs font-semibold text-[#1F1F1F]">{obj.type}</div>
                  <div className="text-[11px] text-[#5F6368]">{obj.summary}</div>
                </div>
                <span className="text-[11px] font-mono text-[#C2591A]">Slide {obj.slideIdx + 1}</span>
              </button>
            ))}
          </div>
        )}
      </ModalFrame>
    );
  }

  // preferences / addons
  return (
    <ModalFrame
      title={active === 'preferences' ? 'Preferences' : 'Workspace add-ons'}
      icon={<Sparkles className="w-4 h-4 text-[#C2591A]" />}
      onClose={onClose}
      onRestoreFocus={onRestoreFocus}
      maxWidth="max-w-md"
    >
      <div className="space-y-2.5">
        {[
          { label: 'Center guides', desc: 'Show alignment crosshairs on the slide canvas', checked: settings.showGuides, key: 'showGuides' as const },
          { label: 'Snap to center lines', desc: 'Magnetically snap elements while dragging', checked: settings.snapToGrid, key: 'snapToGrid' as const },
          { label: 'Show slide numbers', desc: 'Display subtle page index badges on slides', checked: settings.showSlideNumbers, key: 'showSlideNumbers' as const },
          { label: 'Show speaker notes', desc: 'Dock presenter notes below the canvas', checked: settings.showNotes, key: 'showNotes' as const },
          { label: 'Show filmstrip sorter', desc: 'Display thumbnail list along the left edge', checked: settings.showFilmstrip, key: 'showFilmstrip' as const },
          { label: 'Focus mode', desc: 'Hide filmstrip & notes for distraction-free editing', checked: settings.focusMode, key: 'focusMode' as const },
        ].map((item) => (
          <label key={item.key} className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[#E8EAED] cursor-pointer hover:bg-[#F8FAFD]">
            <div>
              <div className="text-xs font-semibold text-[#1F1F1F]">{item.label}</div>
              <div className="text-[11px] text-[#5F6368]">{item.desc}</div>
            </div>
            <input
              type="checkbox"
              checked={item.checked}
              onChange={(e) => {
                if (item.key === 'focusMode') {
                  const next = e.target.checked;
                  onUpdateSettings({ focusMode: next, showFilmstrip: !next, showNotes: !next });
                } else {
                  onUpdateSettings({ [item.key]: e.target.checked });
                }
              }}
              className="accent-[#C2591A] w-4 h-4"
            />
          </label>
        ))}
      </div>
    </ModalFrame>
  );
}
