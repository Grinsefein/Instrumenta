import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileUp,
  Heart,
  Link2,
  RotateCcw,
  Star,
  ThumbsUp,
  X,
  XCircle,
} from 'lucide-react';
import type {
  FormAnswerValue,
  FormSubmissionResult,
  PublicFormDefinition,
  PublicFormQuestion,
} from '../lib/forms/types';
import {
  SUBMIT_SENTINEL,
  buildPrefillUrl,
  formatAnswerValue,
  getActiveSectionPath,
  getReachableSectionIds,
  isContentBlockType,
  isValidEmail,
  parsePrefillParams,
  pruneStaleAnswers,
  resolveNextSectionId,
  validateFormAnswer,
} from '../lib/forms/engine';
import { fontFamilyCss, sanitizeMediaSrc, toSafeVideoEmbedUrl } from '../lib/forms/themeUtils';
import { sanitizeUrl } from '../lib/security/sanitize';
import { apiFetch } from '../lib/auth';
import { ExpressiveSelect } from '../components/expressive/ExpressiveSelect';
import { useSnackbar } from '../components/expressive/SnackbarProvider';
import { FormBanner, formFontClass } from '../components/forms/FormBanner';

interface FormRespondentViewProps {
  docId?: string;
  shortSlug?: string;
  onNavigate: (path: string) => void;
}

const TOKEN_STORAGE_KEY = 'workdesk_form_respondent_tok_v1';
const DRAFT_STORAGE_PREFIX = 'workdesk_form_draft_v1';

function mintRespondentToken(): string {
  try {
    const raw =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : Array.from(crypto.getRandomValues(new Uint8Array(16)))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
    return `ft_${raw}`;
  } catch {
    return '';
  }
}

/** Read (never eagerly persist) the respondent token; persistence is decided
 * once the form's disableAutosave setting is known (kiosk mode). */
function getOrCreateRespondentToken(): string {
  try {
    const existing = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (existing && existing.length >= 16) return existing;
  } catch {
    // fall through to an in-memory token
  }
  return mintRespondentToken();
}

function persistRespondentToken(token: string): void {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // storage may be unavailable; the in-memory token still works this session
  }
}

function clearPersistedRespondentToken(): void {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function formDraftKey(formId: string, publishedVersion?: number | null): string {
  return `${DRAFT_STORAGE_PREFIX}:${formId}:${publishedVersion ?? 'live'}`;
}

interface StoredFormDraft {
  answers: Record<string, FormAnswerValue>;
  email: string;
  sectionId: string | null;
  savedAt: number;
}

function readFormDraft(key: string): StoredFormDraft | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredFormDraft;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.answers !== 'object' || parsed.answers === null) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function clearFormDraft(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

function seededShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let s = seed;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export default function FormRespondentView({ docId, shortSlug, onNavigate }: FormRespondentViewProps) {
  const { showSnackbar } = useSnackbar();
  const isPrefillMode = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('prefill') === '1';
  }, []);

  const [form, setForm] = useState<PublicFormDefinition | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [answers, setAnswers] = useState<Record<string, FormAnswerValue>>(() =>
    parsePrefillParams(window.location.search),
  );
  const [email, setEmail] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [history, setHistory] = useState<string[]>([]);
  const [currentSectionId, setCurrentSectionId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<FormSubmissionResult | null>(null);
  const [editingResponseId, setEditingResponseId] = useState<string | null>(null);
  const [generatedPrefill, setGeneratedPrefill] = useState<string | null>(null);
  const [copiedPrefill, setCopiedPrefill] = useState(false);
  const [shuffleSeed] = useState(() => Math.floor(Math.random() * 100000));
  const [otherDrafts, setOtherDrafts] = useState<Record<string, string>>({});
  const [uploadedFiles, setUploadedFiles] = useState<Record<string, { id: string; name: string; size: number }[]>>({});
  const [uploadingQuestionId, setUploadingQuestionId] = useState<string | null>(null);

  const [respondentToken, setRespondentToken] = useState<string>(() => getOrCreateRespondentToken());
  const respondentTokenRef = useRef(respondentToken);
  respondentTokenRef.current = respondentToken;
  const resolvedDocId = form?.docId ?? docId ?? '';
  const disableAutosave = Boolean(form?.settings.disableAutosave);
  const draftKey = useMemo(
    () => (resolvedDocId ? formDraftKey(resolvedDocId, form?.publishedVersion ?? null) : ''),
    [resolvedDocId, form?.publishedVersion],
  );

  const loadPublicForm = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const endpoint = shortSlug
        ? `/api/forms/slug/${encodeURIComponent(shortSlug)}/public`
        : `/api/forms/${encodeURIComponent(docId ?? '')}/public`;
      const tok = respondentTokenRef.current;
      const res = await apiFetch(endpoint, {
        headers: tok ? { 'X-Form-Respondent-Token': tok } : undefined,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? 'This form could not be found or is no longer available.');
      }
      const data = (await res.json()) as { form: PublicFormDefinition };
      setForm(data.form);
      setCurrentSectionId(data.form.sections[0]?.id ?? null);
      // Draft restore (skipped entirely in kiosk/disableAutosave mode and in
      // prefill mode). Explicit prefill values win over the saved draft.
      const key = formDraftKey(data.form.docId, data.form.publishedVersion ?? null);
      if (!data.form.settings.disableAutosave && !isPrefillMode) {
        const draft = readFormDraft(key);
        if (draft) {
          const merged = pruneStaleAnswers(data.form, { ...draft.answers, ...parsePrefillParams(window.location.search) });
          setAnswers(merged);
          if (draft.email) setEmail(draft.email);
          if (draft.sectionId && data.form.sections.some((s) => s.id === draft.sectionId)) {
            const pathToSection = getActiveSectionPath(data.form, merged);
            const idx = pathToSection.indexOf(draft.sectionId);
            if (idx > 0) {
              setHistory(pathToSection.slice(0, idx));
              setCurrentSectionId(draft.sectionId);
            }
          }
        }
      } else if (data.form.settings.disableAutosave) {
        // Kiosk mode: make sure no previous respondent's draft survives.
        clearFormDraft(key);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load form.');
    } finally {
      setLoading(false);
    }
  }, [docId, shortSlug]);

  useEffect(() => {
    void loadPublicForm();
  }, [loadPublicForm]);

  // Kiosk mode (disableAutosave): never persist the respondent token or any
  // draft locally; rotate to a fresh in-memory token so the next respondent
  // on a shared machine starts clean. Otherwise persist the token normally.
  useEffect(() => {
    if (!form) return;
    if (disableAutosave) {
      clearPersistedRespondentToken();
      if (draftKey) clearFormDraft(draftKey);
      setRespondentToken((prev) => {
        let persisted: string | null = null;
        try { persisted = localStorage.getItem(TOKEN_STORAGE_KEY); } catch { /* noop */ }
        return prev === persisted ? mintRespondentToken() : prev;
      });
    } else {
      persistRespondentToken(respondentToken);
    }
    // Runs once per form/settings combination, not on every form reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form?.docId, disableAutosave]);

  // Debounced local draft autosave — bypassed completely when disabled.
  useEffect(() => {
    if (!form || disableAutosave || isPrefillMode || result || !draftKey) return;
    const timer = window.setTimeout(() => {
      try {
        const draft: StoredFormDraft = { answers, email, sectionId: currentSectionId, savedAt: Date.now() };
        localStorage.setItem(draftKey, JSON.stringify(draft));
      } catch {
        // storage full/blocked — submission still works without a draft
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [answers, email, currentSectionId, form, disableAutosave, isPrefillMode, result, draftKey]);

  const sectionIndex = useMemo(() => {
    if (!form || !currentSectionId) return 0;
    const idx = form.sections.findIndex((s) => s.id === currentSectionId);
    return idx < 0 ? 0 : idx;
  }, [form, currentSectionId]);

  const currentSection = form?.sections[sectionIndex] ?? null;

  const sectionQuestions = useMemo<PublicFormQuestion[]>(() => {
    if (!form || !currentSection) return [];
    const list = form.questions.filter((q) => q.sectionId === currentSection.id);
    const ordered = form.settings.shuffleQuestions ? seededShuffle(list, shuffleSeed + sectionIndex) : list;
    return ordered.map((q) => {
      if (q.shuffleOptions && q.options && q.options.length > 1) {
        return { ...q, options: seededShuffle(q.options, shuffleSeed + q.id.length) };
      }
      return q;
    });
  }, [form, currentSection, shuffleSeed, sectionIndex]);

  // Answers pruned to the respondent's active section path. Changing an
  // answer (after going Back) can orphan whole sections; their answers are
  // dropped here so they can never fail required-validation or be submitted.
  const prunedAnswers = useMemo(() => {
    if (!form) return answers;
    return pruneStaleAnswers(form, answers);
  }, [form, answers]);

  const nextTarget = useMemo(() => {
    if (!form || !currentSection) return SUBMIT_SENTINEL;
    return resolveNextSectionId(form, currentSection.id, prunedAnswers);
  }, [form, currentSection, prunedAnswers]);

  const reachablePath = useMemo(() => {
    if (!form) return [];
    return getReachableSectionIds(form, prunedAnswers);
  }, [form, prunedAnswers]);

  // Active navigation stack, e.g. ['s1', 's3'] — history plus the current page.
  const sectionStack = useMemo(
    () => (currentSectionId ? [...history, currentSectionId] : [...history]),
    [history, currentSectionId],
  );

  const setAnswer = (qid: string, val: FormAnswerValue) => {
    const baseNext = { ...answers, [qid]: val };
    const nextPruned = form ? pruneStaleAnswers(form, baseNext) : baseNext;
    setAnswers(nextPruned);
    if (form) {
      setUploadedFiles((prev) => {
        const keys = Object.keys(prev);
        if (keys.every((k) => k in nextPruned)) return prev;
        const filtered: typeof prev = {};
        for (const k of keys) {
          if (k in nextPruned) filtered[k] = prev[k];
        }
        return filtered;
      });
    }
    setFieldErrors((prev) => {
      if (!prev[qid]) return prev;
      const copy = { ...prev };
      delete copy[qid];
      return copy;
    });
  };

  const validateCurrentSection = (sourceAnswers: Record<string, FormAnswerValue> = prunedAnswers): boolean => {
    if (!form || !currentSection) return true;
    const errors: Record<string, string> = {};
    if (sectionIndex === 0 && form.settings.collectEmail && !isPrefillMode && !isValidEmail(email)) {
      errors.__email = 'Please enter a valid email address.';
    }
    for (const q of sectionQuestions) {
      const check = validateFormAnswer(q, sourceAnswers[q.id]);
      if (!check.ok) errors[q.id] = check.error ?? 'Invalid response.';
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      const firstId = Object.keys(errors)[0];
      const el = document.getElementById(`field-${firstId}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }
    return true;
  };

  const handleNext = () => {
    if (!form || !currentSection) return;
    const pruned = pruneStaleAnswers(form, answers);
    setAnswers(pruned);
    if (!validateCurrentSection(pruned)) return;
    const target = resolveNextSectionId(form, currentSection.id, pruned);
    if (target !== SUBMIT_SENTINEL) {
      setHistory((h) => [...h, currentSection.id]);
      setCurrentSectionId(target);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleBack = () => {
    if (history.length === 0) return;
    const prevId = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setCurrentSectionId(prevId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || isPrefillMode) return;
    // Final prune before validation/submission: only answers on the active
    // section path are validated and sent.
    const pruned = pruneStaleAnswers(form, answers);
    setAnswers(pruned);
    if (uploadingQuestionId) {
      showSnackbar({ message: 'Please wait for uploads to finish.', tone: 'error' });
      return;
    }
    if (!validateCurrentSection(pruned)) return;

    if (resolveNextSectionId(form, currentSectionId ?? '', pruned) !== SUBMIT_SENTINEL) {
      handleNext();
      return;
    }

    setSubmitting(true);
    try {
      const isEdit = Boolean(editingResponseId);
      const url = isEdit
        ? `/api/forms/${encodeURIComponent(resolvedDocId)}/responses/${encodeURIComponent(editingResponseId!)}`
        : `/api/forms/${encodeURIComponent(resolvedDocId)}/responses`;
      const res = await apiFetch(url, {
        method: isEdit ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(respondentToken ? { 'X-Form-Respondent-Token': respondentToken } : {}),
        },
        body: JSON.stringify({
          respondentEmail: email.trim() || undefined,
          answers: pruned,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.fieldErrors && typeof data.fieldErrors === 'object') {
          setFieldErrors(data.fieldErrors);
        }
        showSnackbar({ message: data.error ?? 'Could not submit response.', tone: 'error' });
        return;
      }
      setResult(data as FormSubmissionResult);
      setEditingResponseId(null);
      if (draftKey) clearFormDraft(draftKey);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      showSnackbar({ message: 'Unable to reach server. Please try again.', tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleGeneratePrefill = async () => {
    const url = buildPrefillUrl(window.location.origin, resolvedDocId, answers, form?.shortSlug ?? shortSlug);
    setGeneratedPrefill(url);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedPrefill(true);
      setTimeout(() => setCopiedPrefill(false), 1800);
    } catch {
      // clipboard optional
    }
    showSnackbar({ message: 'Pre-filled link generated!', tone: 'success' });
  };

  const handleResetForm = () => {
    setAnswers({});
    setEmail('');
    setFieldErrors({});
    setHistory([]);
    setUploadedFiles({});
    setResult(null);
    setEditingResponseId(null);
    if (draftKey) clearFormDraft(draftKey);
    setCurrentSectionId(form?.sections[0]?.id ?? null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFileSelection = async (q: PublicFormQuestion, files: File[]) => {
    if (files.length === 0) return;
    const maxFiles = q.fileUpload?.maxFiles ?? 1;
    const maxBytes = (q.fileUpload?.maxSizeMb ?? 10) * 1024 * 1024;
    const valid = files.filter((f) => f.size <= maxBytes).slice(0, maxFiles);
    if (valid.length < files.length) {
      showSnackbar({
        message: `Max ${maxFiles} file(s), up to ${q.fileUpload?.maxSizeMb ?? 10} MB each.`,
        tone: 'error',
      });
    }
    if (valid.length === 0) return;
    setUploadingQuestionId(q.id);
    try {
      const uploaded: { id: string; name: string; size: number }[] = [];
      for (const file of valid) {
        const res = await apiFetch(
          `/api/forms/${encodeURIComponent(resolvedDocId)}/questions/${encodeURIComponent(q.id)}/files?name=${encodeURIComponent(file.name)}`,
          {
            method: 'PUT',
            headers: {
              ...(respondentToken ? { 'X-Form-Respondent-Token': respondentToken } : {}),
              'Content-Type': file.type || 'application/octet-stream',
            },
            body: file,
          },
        );
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          file?: { id: string; name: string; size: number };
        };
        if (!res.ok || !data.file) {
          showSnackbar({ message: data.error ?? 'Upload failed. Please try again.', tone: 'error' });
          return;
        }
        uploaded.push(data.file);
      }
      setUploadedFiles((prev) => ({ ...prev, [q.id]: uploaded }));
      const formatOne = (f: { name: string; size: number }) =>
        `${f.name} (${Math.max(1, Math.round(f.size / 1024))} KB)`;
      setAnswer(q.id, maxFiles === 1 ? formatOne(uploaded[0]) : uploaded.map(formatOne));
    } catch {
      showSnackbar({ message: 'Unable to reach server. Upload failed.', tone: 'error' });
    } finally {
      setUploadingQuestionId(null);
    }
  };

  const handleRemoveUploadedFile = async (q: PublicFormQuestion, fileId: string) => {
    const remaining = (uploadedFiles[q.id] ?? []).filter((f) => f.id !== fileId);
    setUploadedFiles((prev) => ({ ...prev, [q.id]: remaining }));
    const maxFiles = q.fileUpload?.maxFiles ?? 1;
    const formatOne = (f: { name: string; size: number }) =>
      `${f.name} (${Math.max(1, Math.round(f.size / 1024))} KB)`;
    setAnswer(
      q.id,
      remaining.length === 0 ? '' : maxFiles === 1 ? formatOne(remaining[0]) : remaining.map(formatOne),
    );
    try {
      await apiFetch(`/api/forms/${encodeURIComponent(resolvedDocId)}/files/${encodeURIComponent(fileId)}`, {
        method: 'DELETE',
        headers: respondentToken ? { 'X-Form-Respondent-Token': respondentToken } : undefined,
      });
    } catch {
      // best-effort cleanup of pending upload
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F0EBF8] flex items-center justify-center text-sm text-[#5F6368]">
        Loading form…
      </div>
    );
  }

  if (error || !form) {
    return (
      <div className="min-h-screen bg-[#F0EBF8] flex flex-col items-center justify-center gap-3 p-6 text-center">
        <AlertCircle className="w-8 h-8 text-[#D93025]" />
        <p className="text-[16px] text-[#202124] font-medium">{error ?? 'Form not found.'}</p>
        <button
          type="button"
          onClick={() => onNavigate('/forms')}
          className="px-5 py-2 rounded-full bg-[#673AB7] text-white text-[14px] font-medium cursor-pointer"
        >
          Go to Forms
        </button>
      </div>
    );
  }

  const primary = form.theme.primaryColor;
  const bgTint = form.theme.backgroundColor;
  const fontCls = formFontClass(form.theme.fontFamily);
  const headerFont = fontFamilyCss(form.theme.headerStyle?.fontFamily ?? form.theme.fontFamily);
  const headerSize = form.theme.headerStyle?.fontSize ?? 28;
  const questionFont = fontFamilyCss(form.theme.questionStyle?.fontFamily ?? form.theme.fontFamily);
  const questionSize = form.theme.questionStyle?.fontSize ?? 15;
  const textFont = fontFamilyCss(form.theme.textStyle?.fontFamily ?? form.theme.fontFamily);
  const textSize = form.theme.textStyle?.fontSize ?? 14;
  const reachablePos = currentSectionId ? reachablePath.indexOf(currentSectionId) : -1;
  const totalSteps = Math.max(1, reachablePath.length || form.sections.length);
  const currentStep = reachablePos >= 0 ? reachablePos + 1 : sectionIndex + 1;
  const progressPct = form.sections.length > 1
    ? Math.min(100, Math.round((currentStep / totalSteps) * 100))
    : 100;

  // Closed or Already Submitted state
  if (!isPrefillMode && !result && (!form.settings.acceptingResponses || Boolean(form.closedReason) || form.alreadySubmitted)) {
    return (
      <div className={`min-h-screen py-8 px-3 ${fontCls}`} style={{ backgroundColor: bgTint, fontFamily: textFont }}>
        <div className="max-w-[640px] mx-auto bg-white rounded-[8px] border border-[#DADCE0] overflow-hidden">
          <div className="h-2.5 w-full" style={{ backgroundColor: primary }} />
          <div className="p-6 sm:p-8 space-y-3">
            <h1 className="font-normal text-[#202124]" style={{ fontFamily: headerFont, fontSize: `${headerSize}px` }}>
              {form.title}
            </h1>
            <p className="text-[14.5px] text-[#5F6368]">
              {!form.settings.acceptingResponses || form.closedReason
                ? (form.closedMessage || 'This form is no longer accepting responses.')
                : 'You have already responded to this form. Only one response per user is allowed.'}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/forms')}
              className="pt-2 text-[13.5px] font-medium hover:underline cursor-pointer"
              style={{ color: primary }}
            >
              Back to Forms
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Confirmation & Optional Instant Quiz Feedback
  if (result) {
    return (
      <div className={`min-h-screen py-8 px-3 ${fontCls}`} style={{ backgroundColor: bgTint }}>
        <div className="max-w-[640px] mx-auto space-y-4">
          <div
            data-testid="form-confirmation-card"
            className="bg-white rounded-[8px] border border-[#DADCE0] overflow-hidden"
          >
            <div className="h-2.5 w-full" style={{ backgroundColor: primary }} />
            <div className="p-6 sm:p-8 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <h1 className="text-[26px] font-display font-normal text-[#202124]">{form.title}</h1>
                  <p className="text-[14.5px] text-[#3C4043]">{result.confirmationMessage}</p>
                </div>
                <CheckCircle2 className="w-7 h-7 text-[#1E8E3E] shrink-0" />
              </div>

              {result.grading && (() => {
                const gradeItems = Object.values(result.grading.items);
                const correctCount = gradeItems.filter((i) => i.isCorrect === true).length;
                const wrongCount = gradeItems.filter((i) => i.isCorrect === false).length;
                const pendingCount = gradeItems.filter((i) => i.isCorrect === null && i.maxPoints > 0).length;
                const showPoints = result.grading.showPointValues !== false && result.grading.totalPossible > 0;
                const pct = showPoints
                  ? Math.round((result.grading.totalEarned / result.grading.totalPossible) * 100)
                  : null;
                return (
                  <div
                    data-testid="quiz-score-banner"
                    className="p-4 rounded-lg border border-[#E0E0E0] bg-[#FAF8FD] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-[14px] font-medium text-[#202124]">
                        {showPoints ? 'Your score' : 'Quiz submitted'}
                      </span>
                      {showPoints && (
                        <span className="text-[22px] font-display font-semibold tabular-nums" style={{ color: primary }}>
                          {result.grading.totalEarned} / {result.grading.totalPossible}
                          {pct !== null && (
                            <span className="text-[13.5px] font-medium text-[#5F6368] ml-2">({pct}%)</span>
                          )}
                        </span>
                      )}
                    </div>
                    {(correctCount > 0 || wrongCount > 0 || pendingCount > 0) && (
                      <div className="flex flex-wrap items-center gap-3 text-[12px] tabular-nums">
                        {correctCount > 0 && <span className="text-[#137333] font-medium">{correctCount} correct</span>}
                        {wrongCount > 0 && <span className="text-[#D93025] font-medium">{wrongCount} incorrect</span>}
                        {pendingCount > 0 && <span className="text-[#5F6368]">{pendingCount} pending review</span>}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="flex flex-wrap items-center gap-4 pt-2 text-[13.5px]">
                {result.allowResponseEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingResponseId(result.responseId);
                      setUploadedFiles({});
                      setResult(null);
                      setHistory([]);
                      setCurrentSectionId(form.sections[0]?.id ?? null);
                    }}
                    className="font-medium hover:underline cursor-pointer"
                    style={{ color: primary }}
                  >
                    Edit your response
                  </button>
                )}
                {!result.limitOneResponse && (
                  <button
                    type="button"
                    onClick={handleResetForm}
                    className="font-medium hover:underline inline-flex items-center gap-1 cursor-pointer"
                    style={{ color: primary }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Submit another response</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {result.grading && (
            <div className="space-y-3">
              {form.questions.map((q) => {
                const g = result.grading?.items[q.id];
                if (!g) return null;
                const safeUrl = g.feedbackUrl ? sanitizeUrl(g.feedbackUrl) : '#';
                const submittedText = formatAnswerValue(answers[q.id]);
                const isPartial = g.isCorrect === false && g.earnedPoints > 0 && g.earnedPoints < g.maxPoints;
                return (
                  <div
                    key={q.id}
                    data-testid={`quiz-feedback-card-${q.id}`}
                    className={`bg-white rounded-[8px] border p-5 space-y-2 ${
                      g.isCorrect === true
                        ? 'border-[#CEEAD6]'
                        : isPartial
                          ? 'border-[#FDE293]'
                          : g.isCorrect === false
                            ? 'border-[#FAD2CF]'
                            : 'border-[#DADCE0]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2 min-w-0">
                        {g.isCorrect === true ? (
                          <CheckCircle2 className="w-4.5 h-4.5 text-[#1E8E3E] shrink-0 mt-0.5" />
                        ) : g.isCorrect === false ? (
                          <XCircle className={`w-4.5 h-4.5 shrink-0 mt-0.5 ${isPartial ? 'text-[#E37400]' : 'text-[#D93025]'}`} />
                        ) : null}
                        <span className="text-[14.5px] font-medium text-[#202124]">{q.title}</span>
                      </div>
                      {g.maxPoints > 0 && (
                        <span className="text-[12.5px] text-[#5F6368] tabular-nums shrink-0">
                          {g.earnedPoints} / {g.maxPoints}
                        </span>
                      )}
                    </div>

                    {submittedText && (
                      <p className="text-[13px] text-[#3C4043] bg-[#F8F9FA] rounded-md px-3 py-1.5">
                        Your answer: {submittedText}
                      </p>
                    )}

                    {g.isCorrect === false && g.correctAnswers && g.correctAnswers.length > 0 && (
                      <p className="text-[13px] text-[#137333]">
                        Correct answer: {g.correctAnswers.map((a) => a.replace('::', ' → ')).join(', ')}
                      </p>
                    )}

                    {g.feedback && <p className="text-[13px] text-[#5F6368]">{g.feedback}</p>}

                    {safeUrl !== '#' && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[12.5px] font-medium hover:underline"
                        style={{ color: primary }}
                      >
                        <span>Review resource</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen pb-14 ${fontCls}`} style={{ backgroundColor: bgTint }}>
      {/* Pre-fill helper bar */}
      {isPrefillMode && (
        <div className="sticky top-0 z-30 bg-[#202124] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-[13px]">
            <strong>Pre-filling responses</strong> — answer any fields below, then click Get link.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate(`/forms/${encodeURIComponent(resolvedDocId)}`)}
              className="px-3.5 py-1.5 rounded-full text-[13px] text-white/85 hover:bg-white/10 cursor-pointer"
            >
              Back to editor
            </button>
            <button
              type="button"
              onClick={handleGeneratePrefill}
              className="px-4 py-1.5 rounded-full text-[13px] font-medium bg-white text-[#202124] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedPrefill ? <Check className="w-4 h-4 text-[#1E8E3E]" /> : <Link2 className="w-4 h-4" />}
              <span>{copiedPrefill ? 'Copied link' : 'Get link'}</span>
            </button>
          </div>
        </div>
      )}

      {generatedPrefill && (
        <div className="max-w-[640px] mx-auto px-3 pt-4">
          <div className="bg-white rounded-lg border border-[#DADCE0] p-3 flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={generatedPrefill}
              className="flex-1 text-[12.5px] font-mono text-[#202124] outline-none bg-transparent"
            />
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(generatedPrefill);
                  setCopiedPrefill(true);
                  setTimeout(() => setCopiedPrefill(false), 1800);
                } catch {
                  // ignore
                }
              }}
              className="px-3 py-1.5 rounded-full text-[12.5px] font-medium text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
              style={{ backgroundColor: primary }}
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} data-active-section-path={sectionStack.join(',')} className="max-w-[640px] mx-auto px-3 pt-5 space-y-3.5" noValidate>
        {/* Header Card */}
        <div className="bg-white rounded-[8px] border border-[#DADCE0] overflow-hidden">
          <FormBanner
            primaryColor={primary}
            bannerStyle={form.theme.bannerStyle}
            imageUrl={form.theme.headerImageUrl}
            cropY={form.theme.headerImageCropY}
            zoom={form.theme.headerImageZoom}
            heightClass="h-28 sm:h-40"
          />
          <div
            className="px-5 sm:px-6 py-5 space-y-2"
            style={
              form.theme.bannerStyle === 'minimal'
                ? { borderTop: `8px solid ${primary}` }
                : undefined
            }
          >
            <h1
              className="font-normal text-[#202124] leading-tight"
              style={{ fontFamily: headerFont, fontSize: `${headerSize}px` }}
            >
              {form.title}
            </h1>
            {form.description && (
              <p className="text-[#3C4043] leading-relaxed" style={{ fontFamily: textFont, fontSize: `${textSize}px` }}>
                {form.description}
              </p>
            )}
            <p className="pt-2 border-t border-[#E8EAED] text-[12.5px] text-[#D93025]">
              * Indicates required question
            </p>
          </div>
        </div>

        {/* Multi-section header when past section 1 */}
        {form.sections.length > 1 && sectionIndex > 0 && currentSection && (
          <div className="bg-white rounded-[8px] border border-[#DADCE0] overflow-hidden">
            <div className="h-2" style={{ backgroundColor: primary }} />
            <div className="px-5 sm:px-6 py-4 space-y-1">
              <h2 className="text-[18px] font-medium text-[#202124]">{currentSection.title}</h2>
              {currentSection.description && (
                <p className="text-[13.5px] text-[#5F6368]">{currentSection.description}</p>
              )}
            </div>
          </div>
        )}

        {/* Collect email card on section 1 */}
        {sectionIndex === 0 && form.settings.collectEmail && !isPrefillMode && (
          <div
            id="field-__email"
            className={`bg-white rounded-[8px] border p-5 sm:p-6 space-y-3 ${
              fieldErrors.__email ? 'border-[#D93025]' : 'border-[#DADCE0]'
            }`}
          >
            <label htmlFor="respondent-email-input" className="block text-[15px] text-[#202124]">
              Email <span className="text-[#D93025]">*</span>
            </label>
            <input
              id="respondent-email-input"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setFieldErrors((p) => {
                  if (!p.__email) return p;
                  const c = { ...p };
                  delete c.__email;
                  return c;
                });
              }}
              placeholder="Your email"
              className="w-full sm:w-2/3 py-1.5 border-b border-[#DADCE0] focus:border-[#673AB7] text-[14px] text-[#202124] outline-none"
            />
            {fieldErrors.__email && (
              <p className="text-[12.5px] text-[#D93025] flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {fieldErrors.__email}
              </p>
            )}
          </div>
        )}

        {/* Question Cards */}
        {sectionQuestions.map((q) => {
          // Content blocks render cleanly without input validation chrome
          if (isContentBlockType(q.type)) {
            const safeImg = q.type === 'image_block' ? sanitizeMediaSrc(q.mediaUrl) : null;
            const safeVideo = q.type === 'video_block' ? toSafeVideoEmbedUrl(q.mediaUrl ?? '') : null;
            return (
              <div
                key={q.id}
                className="bg-white rounded-[8px] border border-[#DADCE0] p-5 sm:p-6 space-y-2.5"
              >
                {q.title && (
                  <h2 className="text-[17px] font-medium text-[#202124]" style={{ fontFamily: questionFont }}>
                    {q.title}
                  </h2>
                )}
                {q.type === 'title_block' && q.description && (
                  <p className="text-[#5F6368] leading-relaxed whitespace-pre-line" style={{ fontFamily: textFont, fontSize: `${textSize}px` }}>
                    {q.description}
                  </p>
                )}
                {q.type === 'image_block' && safeImg && (
                  <img
                    src={safeImg}
                    alt={q.mediaCaption || q.title || 'Form image'}
                    className="w-full max-h-[420px] rounded-md object-contain bg-[#F8F9FA]"
                  />
                )}
                {q.type === 'video_block' && safeVideo && (
                  <div className="aspect-video w-full rounded-lg overflow-hidden border border-[#E0E0E0] bg-black">
                    <iframe
                      src={safeVideo}
                      title={q.title || 'Embedded video'}
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                )}
                {q.mediaCaption && <p className="text-[12.5px] text-[#5F6368]">{q.mediaCaption}</p>}
              </div>
            );
          }

          const val = answers[q.id];
          const err = fieldErrors[q.id];
          const optLabels = new Set((q.options ?? []).map((o) => o.label));
          const otherText = otherDrafts[q.id] ?? '';

          return (
            <div
              key={q.id}
              id={`field-${q.id}`}
              data-testid={`respondent-question-${q.id}`}
              className={`bg-white rounded-[8px] border p-5 sm:p-6 space-y-3.5 transition-colors ${
                err ? 'border-[#D93025]' : 'border-[#DADCE0]'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <label
                    className="text-[#202124] leading-snug"
                    style={{ fontFamily: questionFont, fontSize: `${questionSize}px` }}
                  >
                    {q.title || 'Untitled question'}
                    {q.required && <span className="text-[#D93025] ml-1">*</span>}
                  </label>
                  {typeof q.points === 'number' && q.points > 0 && (
                    <span className="text-[12px] text-[#5F6368] tabular-nums shrink-0">
                      {q.points} pts
                    </span>
                  )}
                </div>
                {q.description && <p className="text-[12.5px] text-[#5F6368]">{q.description}</p>}
              </div>

              {q.type === 'short_text' && (
                <input
                  type="text"
                  value={typeof val === 'string' ? val : ''}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                  placeholder="Your answer"
                  className="w-full sm:w-2/3 py-1.5 border-b border-[#DADCE0] focus:border-[#673AB7] text-[14px] text-[#202124] outline-none"
                />
              )}

              {q.type === 'paragraph' && (
                <textarea
                  rows={3}
                  value={typeof val === 'string' ? val : ''}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                  placeholder="Your answer"
                  className="w-full py-1.5 border-b border-[#DADCE0] focus:border-[#673AB7] text-[14px] text-[#202124] outline-none resize-y"
                />
              )}

              {q.type === 'file_upload' && (
                <div className="space-y-2">
                  <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#DADCE0] bg-[#FAFAFC] hover:bg-[#F1F3F4] text-[13.5px] font-medium cursor-pointer transition-colors" style={{ color: primary }}>
                    <FileUp className="w-4 h-4" />
                    <span>{uploadingQuestionId === q.id ? 'Uploading…' : 'Add file'}</span>
                    <input
                      type="file"
                      multiple={(q.fileUpload?.maxFiles ?? 1) > 1}
                      disabled={uploadingQuestionId === q.id}
                      className="hidden"
                      onChange={(e) => {
                        void handleFileSelection(q, Array.from(e.target.files ?? []));
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <p className="text-[11.5px] text-[#5F6368]">
                    Allowed: {(q.fileUpload?.allowedTypes ?? ['any']).join(', ').toUpperCase()} · Max {q.fileUpload?.maxFiles ?? 1} file(s), {q.fileUpload?.maxSizeMb ?? 10} MB each
                  </p>
                  {uploadedFiles[q.id] && uploadedFiles[q.id].length > 0 ? (
                    <div className="space-y-1">
                      {uploadedFiles[q.id].map((f) => (
                        <div key={f.id} className="text-[12.5px] text-[#202124] bg-[#F8F9FA] rounded-md px-3 py-1.5 flex items-center justify-between gap-2">
                          <span className="truncate">{f.name} ({Math.max(1, Math.round(f.size / 1024))} KB)</span>
                          <button
                            type="button"
                            aria-label={`Remove ${f.name}`}
                            onClick={() => void handleRemoveUploadedFile(q, f.id)}
                            className="p-0.5 rounded hover:bg-[#E8EAED] text-[#5F6368] hover:text-[#202124] cursor-pointer shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : val ? (
                    <div className="text-[12.5px] text-[#202124] bg-[#F8F9FA] rounded-md px-3 py-1.5 inline-block">
                      {Array.isArray(val) ? val.join(', ') : String(val)}
                    </div>
                  ) : null}
                </div>
              )}

              {q.type === 'rating' && (() => {
                const max = q.ratingMax ?? 5;
                const current = Number(val) || 0;
                const icon = q.ratingIcon ?? 'star';
                return (
                  <div className="flex items-center gap-2 flex-wrap py-1">
                    {Array.from({ length: max }, (_, i) => i + 1).map((n) => {
                      const active = n <= current;
                      return (
                        <button
                          key={n}
                          type="button"
                          aria-label={`${n} of ${max}`}
                          onClick={() => setAnswer(q.id, String(n))}
                          className="flex flex-col items-center gap-1 p-1.5 rounded-lg hover:bg-[#F8F9FA] cursor-pointer"
                        >
                          <span className="text-[11.5px] text-[#5F6368] tabular-nums">{n}</span>
                          {icon === 'heart' ? (
                            <Heart className="w-6 h-6 transition-colors" style={{ color: active ? primary : '#9AA0A6', fill: active ? primary : 'transparent' }} />
                          ) : icon === 'thumb' ? (
                            <ThumbsUp className="w-6 h-6 transition-colors" style={{ color: active ? primary : '#9AA0A6', fill: active ? primary : 'transparent' }} />
                          ) : (
                            <Star className="w-6 h-6 transition-colors" style={{ color: active ? primary : '#9AA0A6', fill: active ? primary : 'transparent' }} />
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })()}

              {q.type === 'date' && (
                <input
                  type={q.dateIncludeTime ? 'datetime-local' : 'date'}
                  value={typeof val === 'string' ? val : ''}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                  className="h-10 px-3 rounded-lg border border-[#DADCE0] text-[14px] text-[#202124] outline-none"
                />
              )}

              {q.type === 'time' && (
                q.timeMode === 'duration' ? (
                  <input
                    type="text"
                    value={typeof val === 'string' ? val : ''}
                    onChange={(e) => setAnswer(q.id, e.target.value)}
                    placeholder="HH:MM:SS"
                    pattern="^\d{1,3}:[0-5]\d(:[0-5]\d)?$"
                    className="w-40 h-10 px-3 rounded-lg border border-[#DADCE0] font-mono text-[14px] text-[#202124] outline-none"
                  />
                ) : (
                  <input
                    type="time"
                    value={typeof val === 'string' ? val : ''}
                    onChange={(e) => setAnswer(q.id, e.target.value)}
                    className="h-10 px-3 rounded-lg border border-[#DADCE0] text-[14px] text-[#202124] outline-none"
                  />
                )
              )}

              {q.type === 'multiple_choice' && (
                <div className="space-y-2.5">
                  {(q.options ?? []).map((opt) => {
                    const checked = val === opt.label;
                    const safeOptImg = sanitizeMediaSrc(opt.imageUrl);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAnswer(q.id, opt.label)}
                        className="w-full min-h-[36px] flex flex-col items-start gap-1.5 text-left text-[14px] text-[#202124] cursor-pointer"
                      >
                        <span className="flex items-center gap-3">
                          <span
                            className="w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors"
                            style={{ borderColor: checked ? primary : '#5F6368' }}
                          >
                            {checked && (
                              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: primary }} />
                            )}
                          </span>
                          <span>{opt.label}</span>
                        </span>
                        {safeOptImg && (
                          <img src={safeOptImg} alt={opt.label} className="ml-8 max-h-32 rounded-md border border-[#E0E0E0] object-contain" />
                        )}
                      </button>
                    );
                  })}
                  {q.allowOther && (() => {
                    const isOtherActive = typeof val === 'string' && val.length > 0 && !optLabels.has(val);
                    return (
                      <div className="flex items-center gap-3 min-h-[36px]">
                        <button
                          type="button"
                          onClick={() => setAnswer(q.id, otherText.trim() || 'Other')}
                          className="flex items-center gap-3 text-[14px] text-[#202124] shrink-0 cursor-pointer"
                        >
                          <span
                            className="w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors"
                            style={{ borderColor: isOtherActive ? primary : '#5F6368' }}
                          >
                            {isOtherActive && (
                              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: primary }} />
                            )}
                          </span>
                          <span>Other:</span>
                        </button>
                        <input
                          type="text"
                          value={isOtherActive ? (val === 'Other' && !otherText ? '' : String(val)) : otherText}
                          onChange={(e) => {
                            const txt = e.target.value;
                            setOtherDrafts((p) => ({ ...p, [q.id]: txt }));
                            setAnswer(q.id, txt || 'Other');
                          }}
                          placeholder="Type your answer"
                          className="flex-1 py-1 border-b border-[#DADCE0] focus:border-[#673AB7] text-[14px] outline-none"
                        />
                      </div>
                    );
                  })()}
                </div>
              )}

              {q.type === 'checkboxes' && (
                <div className="space-y-2.5">
                  {(q.options ?? []).map((opt) => {
                    const arr = Array.isArray(val) ? val : [];
                    const checked = arr.includes(opt.label);
                    const safeOptImg = sanitizeMediaSrc(opt.imageUrl);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          const next = checked ? arr.filter((x) => x !== opt.label) : [...arr, opt.label];
                          setAnswer(q.id, next);
                        }}
                        className="w-full min-h-[36px] flex flex-col items-start gap-1.5 text-left text-[14px] text-[#202124] cursor-pointer"
                      >
                        <span className="flex items-center gap-3">
                          <span
                            className="w-5 h-5 rounded-[4px] border-2 flex items-center justify-center shrink-0 transition-colors"
                            style={{
                              borderColor: checked ? primary : '#5F6368',
                              backgroundColor: checked ? primary : 'transparent',
                            }}
                          >
                            {checked && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                          </span>
                          <span>{opt.label}</span>
                        </span>
                        {safeOptImg && (
                          <img src={safeOptImg} alt={opt.label} className="ml-8 max-h-32 rounded-md border border-[#E0E0E0] object-contain" />
                        )}
                      </button>
                    );
                  })}
                  {q.allowOther && (() => {
                    const arr = Array.isArray(val) ? val : [];
                    const customEntry = arr.find((x) => !optLabels.has(x));
                    const isOtherChecked = Boolean(customEntry);
                    return (
                      <div className="flex items-center gap-3 min-h-[36px]">
                        <button
                          type="button"
                          onClick={() => {
                            if (isOtherChecked) {
                              setAnswer(q.id, arr.filter((x) => optLabels.has(x)));
                            } else {
                              setAnswer(q.id, [...arr.filter((x) => optLabels.has(x)), otherText.trim() || 'Other']);
                            }
                          }}
                          className="flex items-center gap-3 text-[14px] text-[#202124] shrink-0 cursor-pointer"
                        >
                          <span
                            className="w-5 h-5 rounded-[4px] border-2 flex items-center justify-center shrink-0 transition-colors"
                            style={{
                              borderColor: isOtherChecked ? primary : '#5F6368',
                              backgroundColor: isOtherChecked ? primary : 'transparent',
                            }}
                          >
                            {isOtherChecked && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                          </span>
                          <span>Other:</span>
                        </button>
                        <input
                          type="text"
                          value={otherText}
                          onChange={(e) => {
                            const txt = e.target.value;
                            setOtherDrafts((p) => ({ ...p, [q.id]: txt }));
                            const base = arr.filter((x) => optLabels.has(x));
                            setAnswer(q.id, txt.trim() ? [...base, txt.trim()] : base);
                          }}
                          placeholder="Type your answer"
                          className="flex-1 py-1 border-b border-[#DADCE0] focus:border-[#673AB7] text-[14px] outline-none"
                        />
                      </div>
                    );
                  })()}
                </div>
              )}

              {q.type === 'dropdown' && (
                <div className="sm:w-2/3">
                  <ExpressiveSelect
                    value={typeof val === 'string' ? val : ''}
                    options={[
                      { value: '', label: 'Choose…' },
                      ...(q.options ?? []).map((o) => ({ value: o.label, label: o.label })),
                    ]}
                    onChange={(picked) => setAnswer(q.id, picked || null)}
                    ariaLabel={q.title}
                    fullWidth
                    accent={primary}
                  />
                </div>
              )}

              {q.type === 'linear_scale' && (
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-1">
                  {q.scaleMinLabel && (
                    <span className="text-[12.5px] text-[#5F6368] sm:pb-2 shrink-0">{q.scaleMinLabel}</span>
                  )}
                  <div className="flex items-center justify-between sm:justify-center gap-2 sm:gap-4 flex-1 overflow-x-auto thin-scrollbar py-1">
                    {Array.from(
                      { length: (q.scaleMax ?? 5) - (q.scaleMin ?? 1) + 1 },
                      (_, i) => String((q.scaleMin ?? 1) + i),
                    ).map((n) => {
                      const active = val === n;
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setAnswer(q.id, n)}
                          className="flex flex-col items-center gap-2 min-w-[36px] cursor-pointer"
                        >
                          <span className="text-[13px] text-[#3C4043] tabular-nums">{n}</span>
                          <span
                            className="w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors"
                            style={{ borderColor: active ? primary : '#5F6368' }}
                          >
                            {active && (
                              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: primary }} />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {q.scaleMaxLabel && (
                    <span className="text-[12.5px] text-[#5F6368] sm:pb-2 shrink-0">{q.scaleMaxLabel}</span>
                  )}
                </div>
              )}

              {(q.type === 'mc_grid' || q.type === 'checkbox_grid') && (
                <div className="overflow-x-auto thin-scrollbar -mx-2 px-2">
                  <table className="w-full text-[13px] border-separate border-spacing-y-1.5 min-w-[340px]">
                    <thead>
                      <tr>
                        <th className="w-28 text-left font-normal" />
                        {(q.gridColumns ?? []).map((col) => (
                          <th key={col} className="px-2 pb-1 text-center font-normal text-[#3C4043]">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(q.gridRows ?? []).map((row) => {
                        const gridObj =
                          val && typeof val === 'object' && !Array.isArray(val)
                            ? (val as Record<string, string | string[]>)
                            : {};
                        return (
                          <tr key={row} className="bg-[#F8F9FA]">
                            <td className="px-3 py-2.5 rounded-l-[4px] text-[#202124]">{row}</td>
                            {(q.gridColumns ?? []).map((col, cIdx) => {
                              const isLast = cIdx === (q.gridColumns?.length ?? 1) - 1;
                              const checked =
                                q.type === 'mc_grid'
                                  ? gridObj[row] === col
                                  : Array.isArray(gridObj[row]) && (gridObj[row] as string[]).includes(col);
                              return (
                                <td
                                  key={col}
                                  className={`px-2 py-2.5 text-center ${isLast ? 'rounded-r-[4px]' : ''}`}
                                >
                                  <button
                                    type="button"
                                    aria-label={`${row} - ${col}`}
                                    onClick={() => {
                                      const next = { ...gridObj };
                                      if (q.type === 'mc_grid') {
                                        next[row] = col;
                                      } else {
                                        const curr = Array.isArray(next[row]) ? (next[row] as string[]) : [];
                                        next[row] = curr.includes(col)
                                          ? curr.filter((x) => x !== col)
                                          : [...curr, col];
                                      }
                                      setAnswer(q.id, next);
                                    }}
                                    className="inline-flex items-center justify-center w-8 h-8 rounded-full hover:bg-[#E8EAED] cursor-pointer"
                                  >
                                    {q.type === 'mc_grid' ? (
                                      <span
                                        className="w-4.5 h-4.5 rounded-full border-2 flex items-center justify-center"
                                        style={{ borderColor: checked ? primary : '#5F6368' }}
                                      >
                                        {checked && (
                                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: primary }} />
                                        )}
                                      </span>
                                    ) : (
                                      <span
                                        className="w-4.5 h-4.5 rounded-[4px] border-2 flex items-center justify-center"
                                        style={{
                                          borderColor: checked ? primary : '#5F6368',
                                          backgroundColor: checked ? primary : 'transparent',
                                        }}
                                      >
                                        {checked && <Check className="w-3 h-3 text-white stroke-[3]" />}
                                      </span>
                                    )}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {err && (
                <p className="text-[12.5px] text-[#D93025] flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{err}</span>
                </p>
              )}
            </div>
          );
        })}

        {/* Footer Navigation / Progress / Submit */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <div className="flex items-center gap-2">
            {history.length > 0 && (
              <button
                type="button"
                onClick={handleBack}
                className="h-10 px-5 rounded-[4px] bg-white border border-[#DADCE0] text-[14px] font-medium hover:bg-[#F8F9FA] cursor-pointer"
                style={{ color: primary }}
              >
                Back
              </button>
            )}
            {isPrefillMode ? (
              <button
                type="button"
                onClick={handleGeneratePrefill}
                className="h-10 px-6 rounded-[4px] text-[14px] font-medium text-white cursor-pointer"
                style={{ backgroundColor: primary }}
              >
                Get link
              </button>
            ) : nextTarget !== SUBMIT_SENTINEL ? (
              <button
                type="button"
                data-testid="form-next-button"
                onClick={handleNext}
                className="h-10 px-6 rounded-[4px] bg-white border border-[#DADCE0] text-[14px] font-medium hover:bg-[#F8F9FA] cursor-pointer"
                style={{ color: primary }}
              >
                Next
              </button>
            ) : (
              <button
                type="submit"
                data-testid="form-submit-button"
                disabled={submitting}
                className="h-10 px-6 rounded-[4px] text-[14px] font-medium text-white disabled:opacity-60 cursor-pointer"
                style={{ backgroundColor: primary }}
              >
                {submitting ? 'Submitting…' : editingResponseId ? 'Update' : 'Submit'}
              </button>
            )}
          </div>

          {form.settings.showProgressBar && form.sections.length > 1 && (
            <div className="flex items-center gap-3 flex-1 min-w-[160px] justify-end">
              <div className="w-32 sm:w-44 h-2.5 bg-[#DADCE0] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${progressPct}%`, backgroundColor: primary }}
                />
              </div>
              <span className="text-[12.5px] text-[#5F6368] tabular-nums shrink-0">
                Page {currentStep} of {totalSteps}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={handleResetForm}
            className="text-[13px] font-medium hover:underline cursor-pointer"
            style={{ color: primary }}
          >
            Clear form
          </button>
        </div>
      </form>
    </div>
  );
}
