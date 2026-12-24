import { useEffect, useMemo, useState } from 'react';
import { Check, Code2, Copy, Download, Keyboard, Loader2, Sparkles } from 'lucide-react';
import type { FormAnswerValue, FormQuestion } from '../../lib/forms/types';
import { buildPrefillUrl, isContentBlockType, makeFormId } from '../../lib/forms/engine';
import { buildEmbedIframeHtml } from '../../lib/forms/themeUtils';
import { apiFetch } from '../../lib/auth';
import { ExpressiveDialog } from '../expressive/ExpressiveDialog';

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } finally {
      document.body.removeChild(ta);
    }
  }
}

/* ---------------- Pre-filled Link Builder ---------------- */
export function FormPrefillModal({
  open,
  formId,
  shortSlug,
  questions,
  primaryColor,
  onClose,
}: {
  open: boolean;
  formId: string;
  shortSlug?: string | null;
  questions: FormQuestion[];
  primaryColor: string;
  onClose: () => void;
}) {
  const [answers, setAnswers] = useState<Record<string, FormAnswerValue>>({});
  const [copied, setCopied] = useState(false);

  const fillable = useMemo(
    () => questions.filter((q) => !isContentBlockType(q.type) && q.type !== 'file_upload' && q.type !== 'mc_grid' && q.type !== 'checkbox_grid'),
    [questions],
  );

  const url = useMemo(
    () => buildPrefillUrl(window.location.origin, formId, answers, shortSlug),
    [formId, answers, shortSlug],
  );

  const setVal = (id: string, val: FormAnswerValue) => {
    setAnswers((prev) => ({ ...prev, [id]: val }));
  };

  return (
    <ExpressiveDialog
      open={open}
      onClose={onClose}
      title="Get pre-filled link"
      subtitle="Enter sample values below to generate a link with ?entry.<questionId>=... parameters."
      icon={<Sparkles className="w-5 h-5" style={{ color: primaryColor }} />}
      maxWidthClass="max-w-xl"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setAnswers({})}
            className="px-4 py-2 rounded-full text-[13px] font-medium text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={async () => {
              await copyText(url);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
            className="px-5 py-2 rounded-full text-[13.5px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: primaryColor }}
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied' : 'Copy link'}</span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="max-h-[45vh] overflow-y-auto thin-scrollbar space-y-3 pr-1">
          {fillable.length === 0 ? (
            <p className="text-[13px] text-[#5F6368] py-4 text-center">No pre-fillable questions yet.</p>
          ) : (
            fillable.map((q) => {
              const curr = answers[q.id];
              return (
                <div key={q.id} className="p-3 rounded-lg border border-[#E0E0E0] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-[#202124] truncate">{q.title || 'Untitled question'}</span>
                    <span className="text-[10.5px] font-mono text-[#80868B] shrink-0">entry.{q.id}</span>
                  </div>
                  {(q.type === 'multiple_choice' || q.type === 'dropdown') ? (
                    <select
                      value={typeof curr === 'string' ? curr : ''}
                      onChange={(e) => setVal(q.id, e.target.value)}
                      className="w-full h-9 px-2.5 rounded-md border border-[#DADCE0] bg-white text-[13px] outline-none"
                    >
                      <option value="">— No pre-fill —</option>
                      {(q.options ?? []).map((opt) => (
                        <option key={opt.id} value={opt.label}>{opt.label}</option>
                      ))}
                    </select>
                  ) : q.type === 'checkboxes' ? (
                    <div className="flex flex-wrap gap-1.5">
                      {(q.options ?? []).map((opt) => {
                        const arr = Array.isArray(curr) ? curr : [];
                        const active = arr.includes(opt.label);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setVal(q.id, active ? arr.filter((x) => x !== opt.label) : [...arr, opt.label])}
                            className={`px-2.5 py-1 rounded-full border text-[12px] cursor-pointer ${
                              active ? 'text-white border-transparent' : 'border-[#DADCE0] text-[#3C4043] bg-white'
                            }`}
                            style={active ? { backgroundColor: primaryColor } : undefined}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  ) : q.type === 'linear_scale' || q.type === 'rating' ? (
                    <input
                      type="number"
                      min={q.type === 'rating' ? 1 : (q.scaleMin ?? 1)}
                      max={q.type === 'rating' ? (q.ratingMax ?? 5) : (q.scaleMax ?? 5)}
                      value={typeof curr === 'string' ? curr : ''}
                      onChange={(e) => setVal(q.id, e.target.value)}
                      placeholder="Value"
                      className="w-28 h-9 px-3 rounded-md border border-[#DADCE0] text-[13px] tabular-nums outline-none"
                    />
                  ) : (
                    <input
                      type={q.type === 'date' ? 'date' : q.type === 'time' && q.timeMode !== 'duration' ? 'time' : 'text'}
                      value={typeof curr === 'string' ? curr : ''}
                      onChange={(e) => setVal(q.id, e.target.value)}
                      placeholder="Pre-filled value"
                      className="w-full h-9 px-3 rounded-md border border-[#DADCE0] text-[13px] outline-none"
                    />
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="space-y-1">
          <div className="text-[11.5px] font-medium text-[#5F6368]">Generated URL</div>
          <input
            type="text"
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full h-9 px-3 rounded-lg border border-[#DADCE0] bg-[#F8F9FA] font-mono text-[12px] text-[#202124] outline-none"
          />
        </div>
      </div>
    </ExpressiveDialog>
  );
}

/* ---------------- Embed HTML Modal ---------------- */
export function FormEmbedModal({
  open,
  formId,
  shortSlug,
  title,
  primaryColor,
  onClose,
}: {
  open: boolean;
  formId: string;
  shortSlug?: string | null;
  title: string;
  primaryColor: string;
  onClose: () => void;
}) {
  const [width, setWidth] = useState(640);
  const [height, setHeight] = useState(820);
  const [copied, setCopied] = useState(false);

  const srcUrl = shortSlug
    ? `${window.location.origin}/f/${encodeURIComponent(shortSlug)}`
    : `${window.location.origin}/forms/${encodeURIComponent(formId)}/view`;
  const snippet = useMemo(() => buildEmbedIframeHtml(srcUrl, width, height, title), [srcUrl, width, height, title]);

  return (
    <ExpressiveDialog
      open={open}
      onClose={onClose}
      title="Embed HTML"
      subtitle="Copy this iframe snippet to embed your form on any webpage."
      icon={<Code2 className="w-5 h-5" style={{ color: primaryColor }} />}
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full text-[13.5px] font-medium text-[#3C4043] hover:bg-[#F1F3F4] cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            onClick={async () => {
              await copyText(snippet);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
            className="px-5 py-2 rounded-full text-[13.5px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: primaryColor }}
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied HTML' : 'Copy HTML'}</span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-[12px] font-medium text-[#5F6368]">Width (px)</span>
            <input
              type="number"
              min={200}
              max={2400}
              value={width}
              onChange={(e) => setWidth(Number(e.target.value) || 640)}
              className="w-full h-9 px-3 rounded-lg border border-[#DADCE0] text-[13px] tabular-nums outline-none"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[12px] font-medium text-[#5F6368]">Height (px)</span>
            <input
              type="number"
              min={200}
              max={3200}
              value={height}
              onChange={(e) => setHeight(Number(e.target.value) || 820)}
              className="w-full h-9 px-3 rounded-lg border border-[#DADCE0] text-[13px] tabular-nums outline-none"
            />
          </label>
        </div>
        <textarea
          readOnly
          rows={4}
          value={snippet}
          onFocus={(e) => e.currentTarget.select()}
          className="w-full p-3 rounded-lg border border-[#DADCE0] bg-[#F8F9FA] font-mono text-[12px] text-[#202124] outline-none resize-none"
        />
      </div>
    </ExpressiveDialog>
  );
}

/* ---------------- Import Questions Modal ---------------- */
interface ImportableForm {
  id: string;
  title: string;
  updatedAt: number;
  questionCount: number;
  questions: FormQuestion[];
}

export function FormImportQuestionsModal({
  open,
  excludeFormId,
  targetSectionId,
  primaryColor,
  userEmail,
  onImport,
  onClose,
}: {
  open: boolean;
  excludeFormId: string;
  targetSectionId: string;
  primaryColor: string;
  userEmail?: string;
  onImport: (questions: FormQuestion[]) => void;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [forms, setForms] = useState<ImportableForm[]>([]);
  const [selectedFormId, setSelectedFormId] = useState<string | null>(null);
  const [pickedIds, setPickedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setSelectedFormId(null);
    setPickedIds(new Set());
    const emailParam = userEmail ? `&userEmail=${encodeURIComponent(userEmail)}` : '';
    apiFetch(`/api/forms/importable?exclude=${encodeURIComponent(excludeFormId)}${emailParam}`)
      .then((r) => (r.ok ? r.json() : { forms: [] }))
      .then((data: { forms?: ImportableForm[] }) => {
        const list = Array.isArray(data.forms) ? data.forms : [];
        setForms(list);
        if (list.length > 0) setSelectedFormId(list[0].id);
      })
      .catch(() => setForms([]))
      .finally(() => setLoading(false));
  }, [open, excludeFormId, userEmail]);

  const activeForm = forms.find((f) => f.id === selectedFormId) ?? null;

  const toggleQ = (id: string) => {
    setPickedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleImport = () => {
    if (!activeForm) return;
    const cloned = activeForm.questions
      .filter((q) => pickedIds.has(q.id))
      .map((q) => ({
        ...q,
        id: makeFormId('q'),
        sectionId: targetSectionId,
        options: q.options?.map((o) => ({ ...o, id: makeFormId('opt'), goToSectionId: null })),
      }));
    if (cloned.length > 0) {
      onImport(cloned);
    }
    onClose();
  };

  return (
    <ExpressiveDialog
      open={open}
      onClose={onClose}
      title="Import questions"
      subtitle="Copy questions from another form in your workspace into the active section."
      icon={<Download className="w-5 h-5" style={{ color: primaryColor }} />}
      maxWidthClass="max-w-2xl"
      footer={
        <div className="flex items-center justify-between w-full gap-2">
          <span className="text-[12.5px] text-[#5F6368]">{pickedIds.size} selected</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full text-[13.5px] font-medium text-[#3C4043] hover:bg-[#F1F3F4] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={pickedIds.size === 0}
              onClick={handleImport}
              className="px-5 py-2 rounded-full text-[13.5px] font-medium text-white disabled:opacity-40 cursor-pointer"
              style={{ backgroundColor: primaryColor }}
            >
              Import questions
            </button>
          </div>
        </div>
      }
    >
      {loading ? (
        <div className="py-10 flex items-center justify-center gap-2 text-[13px] text-[#5F6368]">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading forms…
        </div>
      ) : forms.length === 0 ? (
        <div className="py-10 text-center text-[13.5px] text-[#5F6368]">
          No other editable forms found in this workspace yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-4 min-h-[260px]">
          <div className="border border-[#E0E0E0] rounded-lg overflow-y-auto max-h-[300px] divide-y divide-[#ECEEF1]">
            {forms.map((f) => {
              const active = f.id === selectedFormId;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setSelectedFormId(f.id);
                    setPickedIds(new Set());
                  }}
                  className={`w-full px-3 py-2.5 text-left transition-colors cursor-pointer ${
                    active ? 'bg-[#F0EBF8]' : 'hover:bg-[#F8F9FA]'
                  }`}
                >
                  <div className="text-[13px] font-medium text-[#202124] truncate">{f.title}</div>
                  <div className="text-[11.5px] text-[#5F6368]">{f.questionCount} questions</div>
                </button>
              );
            })}
          </div>
          <div className="border border-[#E0E0E0] rounded-lg overflow-y-auto max-h-[300px] p-3 space-y-2">
            {!activeForm || activeForm.questions.length === 0 ? (
              <p className="text-[13px] text-[#5F6368] py-4 text-center">No questions in this form.</p>
            ) : (
              <>
                <div className="flex items-center justify-between pb-1.5 border-b border-[#ECEEF1]">
                  <span className="text-[12px] font-medium text-[#5F6368]">Select questions</span>
                  <button
                    type="button"
                    onClick={() => setPickedIds(new Set(activeForm.questions.map((q) => q.id)))}
                    className="text-[12px] font-medium hover:underline cursor-pointer"
                    style={{ color: primaryColor }}
                  >
                    Select all
                  </button>
                </div>
                {activeForm.questions.map((q) => (
                  <label
                    key={q.id}
                    className="flex items-start gap-2.5 p-2 rounded-md hover:bg-[#F8F9FA] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={pickedIds.has(q.id)}
                      onChange={() => toggleQ(q.id)}
                      className="mt-0.5 w-4 h-4 rounded"
                      style={{ accentColor: primaryColor }}
                    />
                    <div className="min-w-0">
                      <div className="text-[13px] text-[#202124] truncate">{q.title || 'Untitled question'}</div>
                      <div className="text-[11px] text-[#5F6368] capitalize">{q.type.replace(/_/g, ' ')}</div>
                    </div>
                  </label>
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </ExpressiveDialog>
  );
}

/* ---------------- Keyboard Shortcuts Modal ---------------- */
export function FormShortcutsModal({
  open,
  primaryColor,
  onClose,
}: {
  open: boolean;
  primaryColor: string;
  onClose: () => void;
}) {
  const items = [
    { keys: 'Ctrl / ⌘ + Z', label: 'Undo last form edit' },
    { keys: 'Ctrl / ⌘ + Shift + Z', label: 'Redo form edit' },
    { keys: 'Ctrl / ⌘ + Enter', label: 'Add new question below active card' },
    { keys: 'Ctrl / ⌘ + Shift + D', label: 'Duplicate active question' },
    { keys: 'Ctrl / ⌘ + P', label: 'Print form' },
    { keys: 'Ctrl / ⌘ + K', label: 'Open universal Command Palette' },
  ];
  return (
    <ExpressiveDialog
      open={open}
      onClose={onClose}
      title="Keyboard shortcuts"
      subtitle="Speed up editing inside Forms."
      icon={<Keyboard className="w-5 h-5" style={{ color: primaryColor }} />}
      maxWidthClass="max-w-md"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="px-5 py-2 rounded-full text-[13.5px] font-medium text-white cursor-pointer"
          style={{ backgroundColor: primaryColor }}
        >
          Done
        </button>
      }
    >
      <div className="divide-y divide-[#ECEEF1]">
        {items.map((item) => (
          <div key={item.label} className="py-2.5 flex items-center justify-between gap-4 text-[13px]">
            <span className="text-[#3C4043]">{item.label}</span>
            <kbd className="px-2 py-0.5 rounded border border-[#DADCE0] bg-[#F8F9FA] font-mono text-[11.5px] text-[#202124] shrink-0">
              {item.keys}
            </kbd>
          </div>
        ))}
      </div>
    </ExpressiveDialog>
  );
}
