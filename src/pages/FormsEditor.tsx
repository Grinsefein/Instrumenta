import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Eye,
  Folder,
  GitBranch,
  Palette,
  Plus,
  Redo2,
  RotateCcw,
  Rows3,
  Send,
  Star,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { DocMeta } from '../lib/types';
import type {
  FormDefinition,
  FormQuestion,
  FormResponse,
  FormSection,
  FormSettings,
  FormSummary,
  FormTheme,
} from '../lib/forms/types';
import { SUBMIT_SENTINEL, detectBranchingIssues, makeFormId } from '../lib/forms/engine';
import { apiFetch, authUserToProfile, useAuth } from '../lib/auth';
import { getLocalUserProfile } from '../lib/userProfile';
import { KindGlyph } from '../components/AppIcons';
import { MoveToFolderModal } from '../components/MoveToFolderModal';
import { useSnackbar } from '../components/expressive/SnackbarProvider';
import { ExpressiveSelect } from '../components/expressive/ExpressiveSelect';
import { FormBanner, formFontClass } from '../components/forms/FormBanner';
import { FormThemeDrawer } from '../components/forms/FormThemeDrawer';
import { FormQuestionCard } from '../components/forms/FormQuestionCard';
import { FormResponsesPanel } from '../components/forms/FormResponsesPanel';
import { FormSettingsPanel } from '../components/forms/FormSettingsPanel';
import { FormSendDialog } from '../components/forms/FormSendDialog';
import { FormBranchFlowMap, SectionBranchRulesEditor } from '../components/forms/FormBranchingPanel';

interface FormsEditorProps {
  docId: string;
  onNavigate: (path: string) => void;
}

type BuilderTab = 'questions' | 'responses' | 'settings';

export default function FormsEditor({ docId, onNavigate }: FormsEditorProps) {
  const { showSnackbar } = useSnackbar();
  const auth = useAuth();
  const userEmail = auth.user ? authUserToProfile(auth.user).email : getLocalUserProfile().email;
  const userQs = userEmail ? `?userEmail=${encodeURIComponent(userEmail)}` : '';
  const [doc, setDoc] = useState<DocMeta | null>(null);
  const [form, setForm] = useState<FormDefinition | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const [tab, setTab] = useState<BuilderTab>('questions');
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
  const [themeOpen, setThemeOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [showFlowMap, setShowFlowMap] = useState(false);

  // Responses state
  const [responses, setResponses] = useState<FormResponse[]>([]);
  const [summary, setSummary] = useState<FormSummary | null>(null);
  const [respLoading, setRespLoading] = useState(false);

  // Undo / redo history
  const [past, setPast] = useState<FormDefinition[]>([]);
  const [future, setFuture] = useState<FormDefinition[]>([]);

  // Drag reorder state
  const [dragQId, setDragQId] = useState<string | null>(null);

  const saveTimerRef = useRef<number | null>(null);
  const titleRef = useRef<string>('');
  const formRef = useRef<FormDefinition | null>(null);

  useEffect(() => {
    titleRef.current = doc?.title ?? '';
  }, [doc?.title]);

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  const loadForm = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/forms/${encodeURIComponent(docId)}${userQs}`);
      if (!res.ok) throw new Error('Could not load this form.');
      const data = (await res.json()) as { doc: DocMeta; form: FormDefinition };
      setDoc(data.doc);
      setForm(data.form);
      setActiveQuestionId(data.form.questions[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load form.');
    } finally {
      setLoading(false);
    }
  }, [docId, userQs]);

  const loadResponses = useCallback(async () => {
    setRespLoading(true);
    try {
      const res = await apiFetch(`/api/forms/${encodeURIComponent(docId)}/responses${userQs}`);
      if (res.ok) {
        const data = (await res.json()) as { responses: FormResponse[]; summary: FormSummary };
        setResponses(data.responses);
        setSummary(data.summary);
        setDoc((prev) =>
          prev
            ? { ...prev, responseCount: data.summary.responseCount, linkedSheetId: data.summary.linkedSheetId }
            : prev,
        );
      }
    } finally {
      setRespLoading(false);
    }
  }, [docId]);

  useEffect(() => {
    void loadForm();
  }, [loadForm]);

  useEffect(() => {
    if (tab === 'responses') {
      void loadResponses();
    }
  }, [tab, loadResponses]);

  const persistForm = useCallback(
    async (nextDef: FormDefinition, nextTitle?: string) => {
      setSaveState('saving');
      try {
        const res = await apiFetch(`/api/forms/${encodeURIComponent(docId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: nextTitle ?? titleRef.current,
            description: nextDef.description,
            theme: nextDef.theme,
            settings: nextDef.settings,
            sections: nextDef.sections,
            questions: nextDef.questions,
          }),
        });
        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          setSaveState('error');
          showSnackbar({ message: errData.error ?? 'Could not save changes.', tone: 'error' });
          return;
        }
        const saved = (await res.json()) as { doc: DocMeta; form: FormDefinition };
        setDoc((prev) => (prev ? { ...prev, ...saved.doc } : saved.doc));
        setSaveState('saved');
      } catch {
        setSaveState('error');
      }
    },
    [docId, showSnackbar],
  );

  const scheduleSave = useCallback(
    (nextDef: FormDefinition, nextTitle?: string) => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      setSaveState('saving');
      saveTimerRef.current = window.setTimeout(() => {
        void persistForm(nextDef, nextTitle);
      }, 450);
    },
    [persistForm],
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const commitForm = (updater: (prev: FormDefinition) => FormDefinition, pushHistory = true) => {
    setForm((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      if (pushHistory) {
        setPast((p) => [...p.slice(-24), prev]);
        setFuture([]);
      }
      scheduleSave(next);
      return next;
    });
  };

  const handleUndo = () => {
    if (past.length === 0 || !form) return;
    const previous = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [form, ...f.slice(0, 24)]);
    setForm(previous);
    scheduleSave(previous);
  };

  const handleRedo = () => {
    if (future.length === 0 || !form) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p.slice(-24), form]);
    setForm(next);
    scheduleSave(next);
  };

  const handleTitleChange = (nextTitle: string) => {
    setDoc((prev) => (prev ? { ...prev, title: nextTitle } : prev));
    if (formRef.current) {
      scheduleSave(formRef.current, nextTitle);
    }
  };

  const toggleStar = async () => {
    if (!doc) return;
    const next = !doc.starred;
    setDoc({ ...doc, starred: next });
    await apiFetch(`/api/docs/${encodeURIComponent(docId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ starred: next, userEmail }),
    });
  };

  const restoreFromTrash = async () => {
    if (!doc) return;
    setRestoring(true);
    try {
      const res = await apiFetch(`/api/docs/${encodeURIComponent(docId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: false, userEmail }),
      });
      if (res.ok) {
        const data = (await res.json()) as { doc: DocMeta };
        setDoc((prev) => (prev ? { ...prev, ...data.doc } : data.doc));
        showSnackbar({ message: 'Form restored from Trash.', tone: 'success' });
      }
    } finally {
      setRestoring(false);
    }
  };

  const addQuestion = (sectionId?: string) => {
    if (!form) return;
    const activeQ = form.questions.find((q) => q.id === activeQuestionId);
    const targetSection = sectionId ?? activeQ?.sectionId ?? form.sections[0]?.id ?? 'sec_1';
    const newQ: FormQuestion = {
      id: makeFormId('q'),
      sectionId: targetSection,
      type: 'multiple_choice',
      title: 'Question',
      description: '',
      required: false,
      shuffleOptions: false,
      options: [{ id: makeFormId('opt'), label: 'Option 1' }],
      ...(form.settings.isQuiz
        ? {
            quiz: {
              points: form.settings.defaultQuestionPoints ?? 10,
              correctAnswers: [],
            },
          }
        : {}),
    };
    commitForm((prev) => {
      const insertAfter = prev.questions.findIndex((q) => q.id === activeQuestionId);
      const nextQs = [...prev.questions];
      if (insertAfter >= 0 && !sectionId) nextQs.splice(insertAfter + 1, 0, newQ);
      else nextQs.push(newQ);
      return { ...prev, questions: nextQs };
    });
    setActiveQuestionId(newQ.id);
    setTab('questions');
  };

  const addSection = () => {
    if (!form) return;
    const newSec: FormSection = {
      id: makeFormId('sec'),
      title: `Section ${form.sections.length + 1}`,
      description: '',
      goToSectionId: null,
    };
    commitForm((prev) => ({ ...prev, sections: [...prev.sections, newSec] }));
    setTab('questions');
  };

  const deleteSection = (secId: string) => {
    if (!form || form.sections.length <= 1) return;
    commitForm((prev) => {
      const remaining = prev.sections.filter((s) => s.id !== secId);
      const fallbackId = remaining[0].id;
      return {
        ...prev,
        sections: remaining.map((s) => (s.goToSectionId === secId ? { ...s, goToSectionId: null } : s)),
        questions: prev.questions.map((q) => ({
          ...q,
          sectionId: q.sectionId === secId ? fallbackId : q.sectionId,
          options: q.options?.map((o) =>
            o.goToSectionId === secId ? { ...o, goToSectionId: null } : o,
          ),
        })),
      };
    });
  };

  const updateQuestion = (nextQ: FormQuestion) => {
    commitForm((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => (q.id === nextQ.id ? nextQ : q)),
    }));
  };

  const duplicateQuestion = (q: FormQuestion) => {
    const copy: FormQuestion = {
      ...structuredClone(q),
      id: makeFormId('q'),
      options: q.options?.map((o) => ({ ...o, id: makeFormId('opt') })),
    };
    commitForm((prev) => {
      const idx = prev.questions.findIndex((item) => item.id === q.id);
      const next = [...prev.questions];
      next.splice(idx + 1, 0, copy);
      return { ...prev, questions: next };
    });
    setActiveQuestionId(copy.id);
  };

  const deleteQuestion = (qid: string) => {
    commitForm((prev) => {
      const remaining = prev.questions.filter((q) => q.id !== qid);
      if (activeQuestionId === qid) setActiveQuestionId(remaining[0]?.id ?? null);
      return { ...prev, questions: remaining };
    });
  };

  const moveQuestion = (qid: string, direction: -1 | 1) => {
    commitForm((prev) => {
      const idx = prev.questions.findIndex((q) => q.id === qid);
      const targetIdx = idx + direction;
      if (idx < 0 || targetIdx < 0 || targetIdx >= prev.questions.length) return prev;
      const next = [...prev.questions];
      const [item] = next.splice(idx, 1);
      item.sectionId = next[Math.min(targetIdx, next.length - 1)]?.sectionId ?? item.sectionId;
      next.splice(targetIdx, 0, item);
      return { ...prev, questions: next };
    });
  };

  const handleDropQuestion = (targetQId: string) => {
    if (!dragQId || dragQId === targetQId) return;
    commitForm((prev) => {
      const fromIdx = prev.questions.findIndex((q) => q.id === dragQId);
      const toIdx = prev.questions.findIndex((q) => q.id === targetQId);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const next = [...prev.questions];
      const [moved] = next.splice(fromIdx, 1);
      moved.sectionId = next[toIdx]?.sectionId ?? moved.sectionId;
      next.splice(toIdx, 0, moved);
      return { ...prev, questions: next };
    });
    setDragQId(null);
  };

  const handleLinkSheet = async () => {
    const res = await apiFetch(`/api/forms/${encodeURIComponent(docId)}/link-sheet`, {
      method: 'POST',
    });
    if (res.ok) {
      const data = (await res.json()) as { sheetId: string; created: boolean };
      setForm((prev) => (prev ? { ...prev, linkedSheetId: data.sheetId } : prev));
      setSummary((prev) => (prev ? { ...prev, linkedSheetId: data.sheetId } : prev));
      showSnackbar({
        message: data.created ? 'Linked a new live Sheet to this form!' : 'Opened linked responses Sheet.',
        tone: 'success',
      });
      onNavigate(`/sheets/${data.sheetId}`);
    } else {
      showSnackbar({ message: 'Could not link Sheet.', tone: 'error' });
    }
  };

  const handleExportCsv = async () => {
    const res = await apiFetch(`/api/forms/${encodeURIComponent(docId)}/export/csv`);
    if (!res.ok) {
      showSnackbar({ message: 'Could not export CSV.', tone: 'error' });
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(doc?.title || 'form_responses').replace(/[^a-zA-Z0-9_-]+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showSnackbar({ message: 'Exported responses CSV.', tone: 'success' });
  };

  const handleDeleteResponse = async (responseId: string) => {
    const res = await apiFetch(`/api/forms/${encodeURIComponent(docId)}/responses/${encodeURIComponent(responseId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      showSnackbar({ message: 'Response deleted.', tone: 'info' });
      await loadResponses();
    }
  };

  const handleUpdateGrade = async (responseId: string, questionId: string, earnedPoints: number) => {
    const res = await apiFetch(
      `/api/forms/${encodeURIComponent(docId)}/responses/${encodeURIComponent(responseId)}/grade`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId, earnedPoints }),
      },
    );
    if (res.ok) {
      await loadResponses();
    }
  };

  const handleReleaseGrades = async () => {
    const res = await apiFetch(`/api/forms/${encodeURIComponent(docId)}/responses/release`, {
      method: 'POST',
    });
    if (res.ok) {
      showSnackbar({ message: 'Quiz scores released.', tone: 'success' });
      await loadResponses();
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F0EBF8] flex flex-col">
        <div className="h-16 bg-white border-b border-[#E0E0E0] animate-pulse" />
        <div className="flex-1 flex items-center justify-center text-sm text-[#5F6368]">
          Loading form…
        </div>
      </div>
    );
  }

  if (error || !doc || !form) {
    return (
      <div className="min-h-screen bg-[#F0EBF8] flex flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-[16px] text-[#202124] font-medium">{error ?? 'Form not found.'}</p>
        <button
          type="button"
          onClick={() => onNavigate('/forms')}
          className="px-5 py-2 rounded-full bg-[#673AB7] text-white text-[14px] font-medium cursor-pointer"
        >
          Back to Forms
        </button>
      </div>
    );
  }

  const primary = form.theme.primaryColor;
  const bgTint = form.theme.backgroundColor;
  const fontCls = formFontClass(form.theme.fontFamily);
  const responseCount = doc.responseCount ?? summary?.responseCount ?? 0;
  const totalPoints = form.questions.reduce((s, q) => s + Math.max(0, Number(q.quiz?.points ?? 0)), 0);
  const gradedCount = form.questions.filter((q) => (q.quiz?.correctAnswers?.length ?? 0) > 0).length;
  const manualCount = form.questions.filter((q) => (q.quiz?.points ?? 0) > 0 && (q.quiz?.correctAnswers?.length ?? 0) === 0).length;
  const branchingIssues = detectBranchingIssues(form);
  const hasAnyRules = form.sections.some((s) => (s.branchRules?.length ?? 0) > 0);

  return (
    <div className={`min-h-screen flex flex-col ${fontCls}`} style={{ backgroundColor: bgTint }}>
      {/* Top Builder Chrome */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#E0E0E0]">
        <div className="h-16 px-2 sm:px-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onNavigate('/forms')}
              aria-label="Back to Forms"
              title="Back to Forms"
              className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-[#F1F3F4] shrink-0 cursor-pointer"
            >
              <KindGlyph kind="form" className="w-7 h-7" />
            </button>

            <input
              type="text"
              data-testid="form-title-input"
              value={doc.title}
              onChange={(e) => handleTitleChange(e.target.value)}
              aria-label="Form title"
              className="text-[17px] sm:text-[18px] font-normal text-[#202124] bg-transparent border border-transparent hover:border-[#DADCE0] focus:border-[#673AB7] rounded px-2 py-1 outline-none min-w-0 w-full max-w-[340px] truncate"
            />

            <button
              type="button"
              onClick={toggleStar}
              aria-label={doc.starred ? 'Remove star' : 'Star form'}
              className="hidden sm:flex w-8 h-8 rounded-full items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] shrink-0 cursor-pointer"
            >
              <Star className={`w-4.5 h-4.5 ${doc.starred ? 'fill-amber-400 text-amber-500' : ''}`} />
            </button>

            {!doc.trashed && (
              <button
                type="button"
                data-testid="form-move-folder-btn"
                onClick={() => setMoveOpen(true)}
                aria-label="Move to folder"
                title="Move to folder"
                className="hidden sm:flex w-8 h-8 rounded-full items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] shrink-0 cursor-pointer"
              >
                <Folder className="w-4 h-4" />
              </button>
            )}

            <span className="hidden md:inline-flex items-center gap-1 text-[12px] text-[#5F6368] whitespace-nowrap shrink-0">
              {saveState === 'saving' ? (
                'Saving…'
              ) : saveState === 'saved' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#1E8E3E]" /> Saved
                </>
              ) : saveState === 'error' ? (
                <span className="text-[#D93025]">Save failed</span>
              ) : null}
            </span>
          </div>

          <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleUndo}
              disabled={past.length === 0}
              aria-label="Undo"
              title="Undo"
              className="hidden sm:flex w-9 h-9 rounded-full items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] disabled:opacity-30 cursor-pointer"
            >
              <Undo2 className="w-4.5 h-4.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={future.length === 0}
              aria-label="Redo"
              title="Redo"
              className="hidden sm:flex w-9 h-9 rounded-full items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] disabled:opacity-30 cursor-pointer"
            >
              <Redo2 className="w-4.5 h-4.5" />
            </button>

            <button
              type="button"
              data-testid="form-theme-button"
              onClick={() => setThemeOpen((v) => !v)}
              aria-label="Customize theme"
              title="Customize theme"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
            >
              <Palette className="w-5 h-5" style={themeOpen ? { color: primary } : undefined} />
            </button>

            <button
              type="button"
              data-testid="form-preview-button"
              onClick={() => onNavigate(`/forms/${encodeURIComponent(docId)}/view`)}
              aria-label="Preview form"
              title="Preview form"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
            >
              <Eye className="w-5 h-5" />
            </button>

            <button
              type="button"
              data-testid="form-send-button"
              onClick={() => setSendOpen(true)}
              className="h-9 px-3.5 sm:px-5 rounded-[4px] sm:rounded-full text-[13.5px] font-medium text-white inline-flex items-center gap-1.5 hover:opacity-95 transition-opacity cursor-pointer"
              style={{ backgroundColor: primary }}
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
        </div>

        {/* Center Tabs: Questions / Responses / Settings */}
        <div className="flex items-center justify-center gap-2 sm:gap-6 px-3">
          {(
            [
              { key: 'questions' as const, label: 'Questions' },
              { key: 'responses' as const, label: `Responses` },
              { key: 'settings' as const, label: 'Settings' },
            ] as const
          ).map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                data-testid={`form-tab-${item.key}`}
                onClick={() => setTab(item.key)}
                className={`relative px-3 py-2.5 text-[14px] font-medium border-b-[3px] whitespace-nowrap inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active ? '' : 'text-[#5F6368] border-transparent hover:text-[#202124]'
                }`}
                style={active ? { color: primary, borderBottomColor: primary } : undefined}
              >
                <span>{item.label}</span>
                {item.key === 'responses' && responseCount > 0 && (
                  <span
                    className="text-[11px] font-semibold tabular-nums text-white px-1.5 py-0.5 rounded-full leading-none"
                    style={{ backgroundColor: primary }}
                  >
                    {responseCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 pb-24 md:pb-12">
        {tab === 'questions' && (
          <div className="max-w-[820px] mx-auto px-3 sm:px-4 pt-5 relative flex items-start gap-4">
            {/* Builder Cards Column */}
            <div className="flex-1 min-w-0 space-y-3.5">
              {/* Header Banner + Title Card */}
              <div className="bg-white rounded-[8px] border border-[#DADCE0] overflow-hidden">
                <FormBanner
                  primaryColor={primary}
                  bannerStyle={form.theme.bannerStyle}
                  heightClass="h-24 sm:h-32"
                />
                <div
                  className="px-5 sm:px-6 py-5 space-y-2.5"
                  style={
                    form.theme.bannerStyle === 'minimal'
                      ? { borderTop: `8px solid ${primary}` }
                      : undefined
                  }
                >
                  <input
                    type="text"
                    value={doc.title}
                    onChange={(e) => handleTitleChange(e.target.value)}
                    placeholder="Untitled form"
                    className="w-full text-[26px] sm:text-[30px] font-display font-normal text-[#202124] border-b border-transparent focus:border-[#DADCE0] outline-none pb-1"
                  />
                  <input
                    type="text"
                    value={form.description}
                    onChange={(e) => commitForm((prev) => ({ ...prev, description: e.target.value }))}
                    placeholder="Form description"
                    className="w-full text-[14px] text-[#5F6368] border-b border-transparent focus:border-[#DADCE0] outline-none pb-1"
                  />
                  {form.settings.isQuiz && (
                    <div className="pt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] font-medium tabular-nums" style={{ color: primary }}>
                      <span>Quiz mode · Total points: {totalPoints}</span>
                      <span className="text-[#5F6368] font-normal">
                        ({gradedCount} auto-graded{manualCount > 0 ? `, ${manualCount} manual review` : ''})
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {showFlowMap && (
                <FormBranchFlowMap
                  form={form}
                  issues={branchingIssues}
                  primaryColor={primary}
                />
              )}

              {/* Sections & Question Cards */}
              {form.sections.map((section, sIdx) => {
                const secQuestions = form.questions.filter((q) => q.sectionId === section.id);
                const sectionDestOptions = [
                  { value: '', label: 'Continue to next section' },
                  ...form.sections
                    .filter((s) => s.id !== section.id)
                    .map((s, idx) => ({ value: s.id, label: `Go to: ${s.title || `Section ${idx + 1}`}` })),
                  { value: SUBMIT_SENTINEL, label: 'Submit form' },
                ];
                return (
                  <div key={section.id} className="space-y-3">
                    {form.sections.length > 1 && (
                      <div className="bg-white rounded-[8px] border border-[#DADCE0] overflow-hidden">
                        <div
                          className="px-4 py-1.5 text-[12px] font-medium text-white flex items-center justify-between"
                          style={{ backgroundColor: primary }}
                        >
                          <span className="tabular-nums">
                            Section {sIdx + 1} of {form.sections.length}
                          </span>
                          <button
                            type="button"
                            onClick={() => deleteSection(section.id)}
                            aria-label="Delete section"
                            className="p-1 rounded hover:bg-white/20 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="px-5 py-4 space-y-2">
                          <input
                            type="text"
                            value={section.title}
                            onChange={(e) =>
                              commitForm((prev) => ({
                                ...prev,
                                sections: prev.sections.map((s) =>
                                  s.id === section.id ? { ...s, title: e.target.value } : s,
                                ),
                              }))
                            }
                            placeholder="Section title"
                            className="w-full text-[18px] font-normal text-[#202124] border-b border-transparent focus:border-[#DADCE0] outline-none"
                          />
                          <input
                            type="text"
                            value={section.description}
                            onChange={(e) =>
                              commitForm((prev) => ({
                                ...prev,
                                sections: prev.sections.map((s) =>
                                  s.id === section.id ? { ...s, description: e.target.value } : s,
                                ),
                              }))
                            }
                            placeholder="Description (optional)"
                            className="w-full text-[13px] text-[#5F6368] border-b border-transparent focus:border-[#DADCE0] outline-none"
                          />
                          <div className="pt-2 flex flex-wrap items-center gap-2 text-[12.5px] text-[#5F6368]">
                            <span>After section {sIdx + 1}:</span>
                            <div className="w-56">
                              <ExpressiveSelect
                                value={section.goToSectionId ?? ''}
                                options={sectionDestOptions}
                                onChange={(val) =>
                                  commitForm((prev) => ({
                                    ...prev,
                                    sections: prev.sections.map((s) =>
                                      s.id === section.id ? { ...s, goToSectionId: val || null } : s,
                                    ),
                                  }))
                                }
                                compact
                                fullWidth
                                accent={primary}
                              />
                            </div>
                          </div>
                          <SectionBranchRulesEditor
                            section={section}
                            sectionIndex={sIdx}
                            sections={form.sections}
                            questions={form.questions}
                            primaryColor={primary}
                            onChange={(branchRules) =>
                              commitForm((prev) => ({
                                ...prev,
                                sections: prev.sections.map((s) =>
                                  s.id === section.id ? { ...s, branchRules } : s,
                                ),
                              }))
                            }
                          />
                        </div>
                      </div>
                    )}

                    {secQuestions.map((q) => {
                      const globalIdx = form.questions.findIndex((item) => item.id === q.id);
                      return (
                        <div
                          key={q.id}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => handleDropQuestion(q.id)}
                        >
                          <FormQuestionCard
                            question={q}
                            sections={form.sections}
                            active={activeQuestionId === q.id}
                            isQuiz={form.settings.isQuiz}
                            primaryColor={primary}
                            canMoveUp={globalIdx > 0}
                            canMoveDown={globalIdx < form.questions.length - 1}
                            onActivate={() => setActiveQuestionId(q.id)}
                            onChange={updateQuestion}
                            onDuplicate={() => duplicateQuestion(q)}
                            onDelete={() => deleteQuestion(q.id)}
                            onMoveUp={() => moveQuestion(q.id, -1)}
                            onMoveDown={() => moveQuestion(q.id, 1)}
                            dragHandleProps={{
                              draggable: true,
                              onDragStart: () => setDragQId(q.id),
                              onDragEnd: () => setDragQId(null),
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* Desktop Floating Action Rail */}
            <div className="hidden md:flex sticky top-36 flex-col gap-1.5 bg-white rounded-[8px] border border-[#DADCE0] p-1.5 shadow-[0_1px_4px_rgba(32,33,36,0.1)] shrink-0">
              <button
                type="button"
                data-testid="add-question-btn"
                onClick={() => addQuestion()}
                title="Add question"
                aria-label="Add question"
                className="w-10 h-10 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124] cursor-pointer"
              >
                <Plus className="w-5 h-5" />
              </button>
              <button
                type="button"
                data-testid="add-section-btn"
                onClick={addSection}
                title="Add section"
                aria-label="Add section"
                className="w-10 h-10 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124] cursor-pointer"
              >
                <Rows3 className="w-5 h-5" />
              </button>
              {(form.sections.length > 1 || hasAnyRules) && (
                <button
                  type="button"
                  data-testid="toggle-flow-map-btn"
                  onClick={() => setShowFlowMap((v) => !v)}
                  title="Logic flow overview"
                  aria-label="Toggle logic flow overview"
                  className={`relative w-10 h-10 rounded-full flex items-center justify-center hover:bg-[#F1F3F4] cursor-pointer ${
                    showFlowMap ? 'bg-[#F0EBF8]' : 'text-[#5F6368]'
                  }`}
                  style={showFlowMap ? { color: primary } : undefined}
                >
                  <GitBranch className="w-5 h-5" />
                  {branchingIssues.length > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#D93025]" />
                  )}
                </button>
              )}
            </div>

            {/* Mobile Docked Bottom Action Bar */}
            <div className="md:hidden fixed bottom-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 bg-white rounded-full border border-[#DADCE0] px-4 py-1.5 shadow-[0_4px_16px_rgba(32,33,36,0.16)]">
              <button
                type="button"
                onClick={() => addQuestion()}
                className="h-10 px-3 rounded-full inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#202124] hover:bg-[#F1F3F4] cursor-pointer"
              >
                <Plus className="w-4.5 h-4.5" style={{ color: primary }} />
                <span>Question</span>
              </button>
              <span className="h-5 w-px bg-[#DADCE0]" aria-hidden="true" />
              <button
                type="button"
                onClick={addSection}
                className="h-10 px-3 rounded-full inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#202124] hover:bg-[#F1F3F4] cursor-pointer"
              >
                <Rows3 className="w-4.5 h-4.5" style={{ color: primary }} />
                <span>Section</span>
              </button>
            </div>
          </div>
        )}

        {tab === 'responses' && (
          <FormResponsesPanel
            form={form}
            summary={summary}
            responses={responses}
            loading={respLoading}
            primaryColor={primary}
            onToggleAccepting={(next) =>
              commitForm((prev) => ({
                ...prev,
                settings: { ...prev.settings, acceptingResponses: next },
              }))
            }
            onLinkSheet={handleLinkSheet}
            onOpenSheet={(sheetId) => onNavigate(`/sheets/${sheetId}`)}
            onExportCsv={handleExportCsv}
            onDeleteResponse={handleDeleteResponse}
            onUpdateGrade={handleUpdateGrade}
            onReleaseGrades={handleReleaseGrades}
          />
        )}

        {tab === 'settings' && (
          <FormSettingsPanel
            settings={form.settings}
            primaryColor={primary}
            onChange={(nextSettings: FormSettings) =>
              commitForm((prev) => ({ ...prev, settings: nextSettings }))
            }
            onApplyDefaultPoints={(pts) => {
              commitForm((prev) => ({
                ...prev,
                questions: prev.questions.map((q) => ({
                  ...q,
                  quiz: {
                    points: pts,
                    correctAnswers: q.quiz?.correctAnswers ?? [],
                    feedbackCorrect: q.quiz?.feedbackCorrect,
                    feedbackIncorrect: q.quiz?.feedbackIncorrect,
                    feedbackUrl: q.quiz?.feedbackUrl,
                    caseSensitive: q.quiz?.caseSensitive,
                    partialCredit: q.quiz?.partialCredit,
                  },
                })),
              }));
              showSnackbar({ message: `Set ${pts} pts on all questions.`, tone: 'success' });
            }}
            onOpenPrefill={() => onNavigate(`/forms/${encodeURIComponent(docId)}/view?prefill=1`)}
          />
        )}
      </main>

      <FormThemeDrawer
        open={themeOpen}
        theme={form.theme}
        onChange={(nextTheme: FormTheme) => commitForm((prev) => ({ ...prev, theme: nextTheme }))}
        onClose={() => setThemeOpen(false)}
      />

      <FormSendDialog
        open={sendOpen}
        formId={docId}
        primaryColor={primary}
        acceptingResponses={form.settings.acceptingResponses}
        onOpenPrefill={() => onNavigate(`/forms/${encodeURIComponent(docId)}/view?prefill=1`)}
        onOpenLive={() => onNavigate(`/forms/${encodeURIComponent(docId)}/view`)}
        onClose={() => setSendOpen(false)}
      />

      {doc && (
        <MoveToFolderModal
          open={moveOpen}
          target={{ itemType: 'doc', item: doc }}
          onClose={() => setMoveOpen(false)}
          onMoved={(res) => {
            if (res.itemType === 'doc') {
              setDoc((prev) => (prev ? { ...prev, ...res.doc } : res.doc));
              showSnackbar({ message: `Moved “${res.doc.title}”.`, tone: 'success' });
            }
          }}
        />
      )}

      {doc?.trashed && (
        <div
          data-testid="form-trashed-banner"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2.5 rounded-full bg-[#FCE8E6] border border-[#F6AEA9] shadow-lg text-xs text-[#A50E0E]"
        >
          <Trash2 className="w-4 h-4 shrink-0" />
          <span className="font-medium">This form is in Trash and cannot be edited.</span>
          <button
            type="button"
            disabled={restoring}
            onClick={() => void restoreFromTrash()}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white border border-[#F6AEA9] font-medium hover:bg-[#FDF2F2] disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {restoring ? 'Restoring…' : 'Restore'}
          </button>
        </div>
      )}
    </div>
  );
}
