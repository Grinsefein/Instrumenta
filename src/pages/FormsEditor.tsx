import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Y from 'yjs';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  Eye,
  GitBranch,
  GripHorizontal,
  ImagePlus,
  Keyboard,
  Link2,
  MoreVertical,
  Palette,
  Plus,
  Printer,
  Redo2,
  Rows3,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Video,
} from 'lucide-react';
import type { DocMeta, DocRole, PermissionEntry, SyncStatus } from '../lib/types';
import type {
  FormDefinition,
  FormQuestion,
  FormResponse,
  FormSection,
  FormSettings,
  FormSummary,
  FormTheme,
} from '../lib/forms/types';
import {
  SUBMIT_SENTINEL,
  computeClosedReason,
  detectBranchingIssues,
  makeFormId,
} from '../lib/forms/engine';
import { fontFamilyCss } from '../lib/forms/themeUtils';
import {
  createEmptyAwarenessStore,
  createWorkspaceSession,
  type WorkspaceSession,
} from '../lib/crdt/workspaceDoc';
import { apiFetch, authUserToProfile, clearSession, getAuthToken, useAuth } from '../lib/auth';
import { getLocalUserProfile } from '../lib/userProfile';
import { EditorShell } from '../components/EditorShell';
import { ShareDialog, type ShareSettingsPatch } from '../components/ShareDialog';
import { useSnackbar } from '../components/expressive/SnackbarProvider';
import { ExpressiveSelect } from '../components/expressive/ExpressiveSelect';
import { FormBanner } from '../components/forms/FormBanner';
import { FormThemeDrawer } from '../components/forms/FormThemeDrawer';
import { FormQuestionCard } from '../components/forms/FormQuestionCard';
import { FormResponsesPanel, type FormUploadMetaItem } from '../components/forms/FormResponsesPanel';
import { FormSettingsPanel } from '../components/forms/FormSettingsPanel';
import { FormSendDialog } from '../components/forms/FormSendDialog';
import { FormPublishModal } from '../components/forms/FormPublishModal';
import { FormShareModal } from '../components/forms/FormShareModal';
import {
  FormEmbedModal,
  FormImportQuestionsModal,
  FormPrefillModal,
  FormShortcutsModal,
} from '../components/forms/FormExtraModals';
import { FormBranchFlowMap, SectionBranchRulesEditor } from '../components/forms/FormBranchingPanel';

interface FormsEditorProps {
  docId: string;
  onNavigate: (path: string) => void;
}

type BuilderTab = 'questions' | 'responses' | 'settings';

const LOCAL_FORM_ORIGIN = 'workdesk-form-local';

const INITIAL_SYNC: SyncStatus = {
  connected: false,
  synced: false,
  offlineMode: false,
  reconnecting: true,
  saving: false,
  pendingUpdates: 0,
  syncState: 'reconnecting',
  lastSavedAt: null,
  error: null,
};

function readFormFromYMap(map: Y.Map<string>): Partial<FormDefinition> | null {
  if (map.size === 0) return null;
  try {
    const out: Partial<FormDefinition> = {};
    const desc = map.get('description');
    if (typeof desc === 'string') out.description = desc;
    const theme = map.get('theme');
    if (theme) out.theme = JSON.parse(theme) as FormTheme;
    const settings = map.get('settings');
    if (settings) out.settings = JSON.parse(settings) as FormSettings;
    const sections = map.get('sections');
    if (sections) out.sections = JSON.parse(sections) as FormSection[];
    const questions = map.get('questions');
    if (questions) out.questions = JSON.parse(questions) as FormQuestion[];
    return out;
  } catch {
    return null;
  }
}

function writeFormToYMap(doc: Y.Doc, map: Y.Map<string>, def: FormDefinition, origin: string) {
  doc.transact(() => {
    const desc = def.description ?? '';
    if (map.get('description') !== desc) map.set('description', desc);
    const themeJson = JSON.stringify(def.theme);
    if (map.get('theme') !== themeJson) map.set('theme', themeJson);
    const settingsJson = JSON.stringify(def.settings);
    if (map.get('settings') !== settingsJson) map.set('settings', settingsJson);
    const sectionsJson = JSON.stringify(def.sections);
    if (map.get('sections') !== sectionsJson) map.set('sections', sectionsJson);
    const questionsJson = JSON.stringify(def.questions);
    if (map.get('questions') !== questionsJson) map.set('questions', questionsJson);
  }, origin);
}

export default function FormsEditor({ docId, onNavigate }: FormsEditorProps) {
  const { showSnackbar } = useSnackbar();
  const auth = useAuth();
  const currentUser = useMemo(
    () => (auth.user ? authUserToProfile(auth.user) : getLocalUserProfile()),
    [auth.user],
  );
  const userQs = currentUser.email ? `?userEmail=${encodeURIComponent(currentUser.email)}` : '';

  const [doc, setDoc] = useState<DocMeta | null>(null);
  const [role, setRole] = useState<DocRole>('editor');
  const [form, setForm] = useState<FormDefinition | null>(null);
  const [latestSnapshot, setLatestSnapshot] = useState<{
    version: number;
    shortSlug: string;
    publishedAt: number;
    publishedBy: string;
  } | null>(null);
  const [hasUnpublishedChanges, setHasUnpublishedChanges] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(INITIAL_SYNC);
  const [localSaving, setLocalSaving] = useState(false);

  const [tab, setTab] = useState<BuilderTab>('questions');
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
  const [themeOpen, setThemeOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [formShareOpen, setFormShareOpen] = useState(false);
  const [formShareInitialTab, setFormShareInitialTab] = useState<'editors' | 'responders'>('editors');
  const [fullShareOpen, setFullShareOpen] = useState(false);
  const [prefillOpen, setPrefillOpen] = useState(false);
  const [embedOpen, setEmbedOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [showFlowMap, setShowFlowMap] = useState(false);

  // Responses state
  const [responses, setResponses] = useState<FormResponse[]>([]);
  const [summary, setSummary] = useState<FormSummary | null>(null);
  const [uploadMeta, setUploadMeta] = useState<Record<string, FormUploadMetaItem>>({});
  const [respLoading, setRespLoading] = useState(false);

  // Yjs undo/redo availability
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // Drag reorder state (questions AND sections)
  const [dragQId, setDragQId] = useState<string | null>(null);
  const [dragSecId, setDragSecId] = useState<string | null>(null);

  // Floating vertical rail tracking active card offset
  const builderContainerRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [railTop, setRailTop] = useState(0);

  const sessionRef = useRef<WorkspaceSession | null>(null);
  const undoManagerRef = useRef<Y.UndoManager | null>(null);
  const yMapRef = useRef<Y.Map<string> | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const titleRef = useRef<string>('');
  const formRef = useRef<FormDefinition | null>(null);
  const latestSnapshotRef = useRef(latestSnapshot);
  const descTextareaRef = useRef<HTMLTextAreaElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  const emptyAwareness = useMemo(() => createEmptyAwarenessStore(), []);

  useEffect(() => {
    titleRef.current = doc?.title ?? '';
  }, [doc?.title]);

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  useEffect(() => {
    latestSnapshotRef.current = latestSnapshot;
  }, [latestSnapshot]);

  useEffect(() => {
    const resize = () => {
      const el = descTextareaRef.current;
      if (!el) return;
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [form?.description, form?.theme.textStyle?.fontSize, form?.theme.textStyle?.fontFamily, tab]);

  // Close More menu on outside click
  useEffect(() => {
    if (!moreMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [moreMenuOpen]);

  const loadForm = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/forms/${encodeURIComponent(docId)}${userQs}`);
      if (!res.ok) throw new Error('Could not load this form.');
      const data = (await res.json()) as {
        doc: DocMeta;
        form: FormDefinition;
        role?: DocRole;
        latestSnapshot?: {
          version: number;
          shortSlug: string;
          publishedAt: number;
          publishedBy: string;
        } | null;
        hasUnpublishedChanges?: boolean;
      };
      setDoc(data.doc);
      setForm(data.form);
      setRole(data.role ?? 'editor');
      setLatestSnapshot(data.latestSnapshot ?? null);
      setHasUnpublishedChanges(Boolean(data.hasUnpublishedChanges));
      setActiveQuestionId(data.form.questions[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load form.');
    } finally {
      setLoading(false);
    }
  }, [docId, userQs]);

  useEffect(() => {
    void loadForm();
  }, [loadForm]);

  // Initialize Yjs collaborative draft session + UndoManager once initial form is loaded
  useEffect(() => {
    if (loading || !formRef.current || !doc) return;
    const session = createWorkspaceSession({
      docId,
      user: currentUser,
      role,
      token: getAuthToken() ?? undefined,
      onStatus: setSyncStatus,
      onAuthError: () => {
        clearSession();
      },
    });
    const draftMap = session.doc.getMap<string>('formDraft');
    const um = new Y.UndoManager(draftMap, {
      trackedOrigins: new Set([LOCAL_FORM_ORIGIN]),
      captureTimeout: 450,
    });
    sessionRef.current = session;
    yMapRef.current = draftMap;
    undoManagerRef.current = um;

    // Seed Y.Map from server draft if empty
    if (draftMap.size === 0 && formRef.current) {
      writeFormToYMap(session.doc, draftMap, formRef.current, 'seed');
    }

    const syncStacks = () => {
      setCanUndo(um.undoStack.length > 0);
      setCanRedo(um.redoStack.length > 0);
    };
    um.on('stack-item-added', syncStacks);
    um.on('stack-item-popped', syncStacks);
    um.on('stack-cleared', syncStacks);

    const onMapChange = (_event: Y.YMapEvent<string>, tx: Y.Transaction) => {
      if (tx.origin === LOCAL_FORM_ORIGIN || tx.origin === 'seed') return;
      const patch = readFormFromYMap(draftMap);
      if (!patch) return;
      setForm((prev) => {
        if (!prev) return prev;
        const merged: FormDefinition = {
          ...prev,
          ...(patch.description !== undefined ? { description: patch.description } : {}),
          ...(patch.theme ? { theme: patch.theme } : {}),
          ...(patch.settings ? { settings: patch.settings } : {}),
          ...(patch.sections ? { sections: patch.sections } : {}),
          ...(patch.questions ? { questions: patch.questions } : {}),
        };
        return merged;
      });
    };
    draftMap.observe(onMapChange);

    return () => {
      draftMap.unobserve(onMapChange);
      um.destroy();
      session.destroy();
      sessionRef.current = null;
      yMapRef.current = null;
      undoManagerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, docId, role]);

  const loadResponses = useCallback(async () => {
    setRespLoading(true);
    try {
      const res = await apiFetch(`/api/forms/${encodeURIComponent(docId)}/responses${userQs}`);
      if (res.ok) {
        const data = (await res.json()) as {
          responses: FormResponse[];
          summary: FormSummary;
          uploadMeta?: Record<string, FormUploadMetaItem>;
        };
        setResponses(data.responses);
        setSummary(data.summary);
        setUploadMeta(data.uploadMeta ?? {});
        setDoc((prev) =>
          prev
            ? { ...prev, responseCount: data.summary.responseCount, linkedSheetId: data.summary.linkedSheetId }
            : prev,
        );
      }
    } finally {
      setRespLoading(false);
    }
  }, [docId, userQs]);

  useEffect(() => {
    if (tab === 'responses') {
      void loadResponses();
    }
  }, [tab, loadResponses]);

  const persistForm = useCallback(
    async (
      nextDef: FormDefinition,
      nextTitle?: string,
      options?: { markUnpublished?: boolean },
    ) => {
      const markUnpublished = options?.markUnpublished ?? true;
      setLocalSaving(true);
      try {
        const res = await apiFetch(`/api/forms/${encodeURIComponent(docId)}${userQs}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: nextTitle ?? titleRef.current,
            description: nextDef.description,
            theme: nextDef.theme,
            settings: nextDef.settings,
            publish: nextDef.publish,
            sections: nextDef.sections,
            questions: nextDef.questions,
          }),
        });
        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          showSnackbar({ message: errData.error ?? 'Could not save changes.', tone: 'error' });
          return;
        }
        const saved = (await res.json()) as { doc: DocMeta; form: FormDefinition };
        setDoc((prev) => (prev ? { ...prev, ...saved.doc } : saved.doc));
        if (markUnpublished && latestSnapshotRef.current && saved.form.publish?.published !== false) {
          setHasUnpublishedChanges(true);
        }
      } finally {
        setLocalSaving(false);
      }
    },
    [docId, showSnackbar, userQs],
  );

  const scheduleSave = useCallback(
    (nextDef: FormDefinition, nextTitle?: string) => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      setLocalSaving(true);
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

  const commitForm = useCallback(
    (updater: (prev: FormDefinition) => FormDefinition) => {
      const prev = formRef.current;
      if (!prev) return;
      const next = updater(prev);
      formRef.current = next;
      setForm(next);
      if (sessionRef.current && yMapRef.current) {
        writeFormToYMap(sessionRef.current.doc, yMapRef.current, next, LOCAL_FORM_ORIGIN);
      }
      scheduleSave(next);
    },
    [scheduleSave],
  );

  const handleUndo = useCallback(() => {
    const um = undoManagerRef.current;
    const map = yMapRef.current;
    if (!um || !map || um.undoStack.length === 0) return;
    um.undo();
    const restored = readFormFromYMap(map);
    if (restored && formRef.current) {
      const merged: FormDefinition = { ...formRef.current, ...restored };
      formRef.current = merged;
      setForm(merged);
      scheduleSave(merged);
    }
  }, [scheduleSave]);

  const handleRedo = useCallback(() => {
    const um = undoManagerRef.current;
    const map = yMapRef.current;
    if (!um || !map || um.redoStack.length === 0) return;
    um.redo();
    const restored = readFormFromYMap(map);
    if (restored && formRef.current) {
      const merged: FormDefinition = { ...formRef.current, ...restored };
      formRef.current = merged;
      setForm(merged);
      scheduleSave(merged);
    }
  }, [scheduleSave]);

  // Reposition floating vertical rail smoothly next to active card (tracks card expansions via ResizeObserver)
  useEffect(() => {
    if (tab !== 'questions') return;
    const updateRail = () => {
      const container = builderContainerRef.current;
      const activeEl = activeQuestionId ? cardRefs.current.get(activeQuestionId) : null;
      if (!container || !activeEl) {
        setRailTop(0);
        return;
      }
      const cRect = container.getBoundingClientRect();
      const aRect = activeEl.getBoundingClientRect();
      const maxTop = Math.max(0, cRect.height - 290);
      setRailTop(Math.max(0, Math.min(maxTop, aRect.top - cRect.top)));
    };
    const raf = window.requestAnimationFrame(updateRail);
    window.addEventListener('resize', updateRail);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateRail);
      if (builderContainerRef.current) ro.observe(builderContainerRef.current);
      const activeEl = activeQuestionId ? cardRefs.current.get(activeQuestionId) : null;
      if (activeEl) ro.observe(activeEl);
    }
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateRail);
      ro?.disconnect();
    };
  }, [activeQuestionId, form?.questions.length, form?.sections.length, tab, showFlowMap]);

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
    await apiFetch(`/api/docs/${encodeURIComponent(docId)}${userQs}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ starred: next, userEmail: currentUser.email }),
    });
  };

  const addBlock = useCallback(
    (type: FormQuestion['type'], sectionId?: string) => {
      const current = formRef.current;
      if (!current) return;
      const activeQ = current.questions.find((q) => q.id === activeQuestionId);
      const targetSection = sectionId ?? activeQ?.sectionId ?? current.sections[0]?.id ?? 'sec_1';
      const newQ: FormQuestion = {
        id: makeFormId('q'),
        sectionId: targetSection,
        type,
        title:
          type === 'title_block'
            ? 'Untitled title'
            : type === 'image_block'
              ? 'Image'
              : type === 'video_block'
                ? 'Video'
                : 'Question',
        description: '',
        required: false,
        shuffleOptions: false,
        ...(type === 'multiple_choice' || type === 'checkboxes' || type === 'dropdown'
          ? { options: [{ id: makeFormId('opt'), label: 'Option 1' }] }
          : {}),
        ...(current.settings.isQuiz && type !== 'title_block' && type !== 'image_block' && type !== 'video_block'
          ? {
              quiz: {
                points: current.settings.defaultQuestionPoints ?? 10,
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
    },
    [activeQuestionId, commitForm],
  );

  const duplicateQuestion = useCallback(
    (q: FormQuestion) => {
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
    },
    [commitForm],
  );

  // Form builder keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const target = e.target as HTMLElement | null;
      const inInput = Boolean(target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable));
      if (e.key.toLowerCase() === 'z' && !inInput) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (e.key === 'Enter' && tab === 'questions') {
        e.preventDefault();
        addBlock('multiple_choice');
      } else if (e.shiftKey && e.key.toLowerCase() === 'd' && tab === 'questions' && activeQuestionId && formRef.current) {
        const q = formRef.current.questions.find((item) => item.id === activeQuestionId);
        if (q) {
          e.preventDefault();
          duplicateQuestion(q);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addBlock, activeQuestionId, duplicateQuestion, handleRedo, handleUndo, tab]);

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

  const deleteQuestion = (qid: string) => {
    const prev = formRef.current;
    if (!prev) return;
    const remaining = prev.questions.filter((q) => q.id !== qid);
    commitForm((curr) => ({ ...curr, questions: curr.questions.filter((q) => q.id !== qid) }));
    if (activeQuestionId === qid) setActiveQuestionId(remaining[0]?.id ?? null);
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

  const handleDropSection = (targetSecId: string) => {
    if (!dragSecId || dragSecId === targetSecId) return;
    commitForm((prev) => {
      const fromIdx = prev.sections.findIndex((s) => s.id === dragSecId);
      const toIdx = prev.sections.findIndex((s) => s.id === targetSecId);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const nextSections = [...prev.sections];
      const [moved] = nextSections.splice(fromIdx, 1);
      nextSections.splice(toIdx, 0, moved);
      // Re-pack questions in new section order so each section drags its member questions together
      const orderedQuestions: FormQuestion[] = [];
      for (const sec of nextSections) {
        orderedQuestions.push(...prev.questions.filter((q) => q.sectionId === sec.id));
      }
      return { ...prev, sections: nextSections, questions: orderedQuestions };
    });
    setDragSecId(null);
  };

  const handlePublish = async (patch: {
    acceptingResponses: boolean;
    closedMessage: string;
    closeAt: number | null;
    maxResponses: number | null;
  }) => {
    if (!form) return;
    // Flush latest draft first
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    await persistForm(
      {
        ...form,
        settings: { ...form.settings, ...patch },
      },
      undefined,
      { markUnpublished: false },
    );
    const res = await apiFetch(`/api/forms/${encodeURIComponent(docId)}/publish${userQs}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        settings: { ...form.settings, ...patch },
      }),
    });
    if (!res.ok) {
      showSnackbar({ message: 'Could not publish form.', tone: 'error' });
      return;
    }
    const data = (await res.json()) as {
      form: FormDefinition;
      snapshot: { version: number; shortSlug: string; publishedAt: number; publishedBy: string };
    };
    formRef.current = data.form;
    latestSnapshotRef.current = data.snapshot;
    setForm(data.form);
    setLatestSnapshot(data.snapshot);
    setHasUnpublishedChanges(false);
    showSnackbar({ message: `Published version ${data.snapshot.version}!`, tone: 'success' });
  };

  const handleUnpublish = async () => {
    const res = await apiFetch(`/api/forms/${encodeURIComponent(docId)}/unpublish${userQs}`, {
      method: 'POST',
    });
    if (res.ok) {
      const data = (await res.json()) as { form: FormDefinition };
      formRef.current = data.form;
      setForm(data.form);
      setHasUnpublishedChanges(false);
      showSnackbar({ message: 'Form unpublished. Respondents will see it as closed.', tone: 'info' });
    }
  };

  const handleSavePublishSettingsOnly = async (patch: {
    acceptingResponses: boolean;
    closedMessage: string;
    closeAt: number | null;
    maxResponses: number | null;
  }) => {
    if (!form) return;
    const next: FormDefinition = {
      ...form,
      settings: { ...form.settings, ...patch },
    };
    formRef.current = next;
    setForm(next);
    await persistForm(next, undefined, { markUnpublished: false });
    showSnackbar({ message: 'Response availability rules updated.', tone: 'success' });
  };

  const handleSaveResponderAccess = async (access: {
    responderAccess: 'anyone' | 'restricted';
    allowedResponders: string[];
  }) => {
    const res = await apiFetch(`/api/forms/${encodeURIComponent(docId)}/responder-access${userQs}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(access),
    });
    if (res.ok) {
      const data = (await res.json()) as { form: FormDefinition };
      setForm(data.form);
      showSnackbar({ message: 'Responder access updated.', tone: 'success' });
    } else {
      showSnackbar({ message: 'Could not update responder access.', tone: 'error' });
    }
  };

  const handleMakeCopy = async () => {
    if (!doc) return;
    const res = await apiFetch(`/api/docs/${encodeURIComponent(docId)}/copy${userQs}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: `Copy of ${doc.title}`, copyComments: false }),
    });
    if (res.ok) {
      const data = (await res.json()) as { doc: DocMeta };
      showSnackbar({ message: `Created "${data.doc.title}".`, tone: 'success' });
      onNavigate(`/forms/${encodeURIComponent(data.doc.id)}`);
    }
  };

  const handleLinkSheet = async () => {
    const res = await apiFetch(`/api/forms/${encodeURIComponent(docId)}/link-sheet${userQs}`, { method: 'POST' });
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
    const res = await apiFetch(`/api/forms/${encodeURIComponent(docId)}/export/csv${userQs}`);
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

  const handleDownloadUpload = async (fileId: string, filename: string) => {
    const res = await apiFetch(
      `/api/forms/${encodeURIComponent(docId)}/files/${encodeURIComponent(fileId)}${userQs}`,
    );
    if (!res.ok) {
      showSnackbar({ message: 'Could not download file.', tone: 'error' });
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteResponse = async (responseId: string) => {
    const res = await apiFetch(`/api/forms/${encodeURIComponent(docId)}/responses/${encodeURIComponent(responseId)}${userQs}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      showSnackbar({ message: 'Response deleted.', tone: 'info' });
      await loadResponses();
    }
  };

  const handleUpdateGrade = async (responseId: string, questionId: string, earnedPoints: number, feedback?: string) => {
    const res = await apiFetch(
      `/api/forms/${encodeURIComponent(docId)}/responses/${encodeURIComponent(responseId)}/grade${userQs}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId, earnedPoints, feedback }),
      },
    );
    if (res.ok) await loadResponses();
  };

  const handleReleaseResponse = async (responseId: string) => {
    const res = await apiFetch(
      `/api/forms/${encodeURIComponent(docId)}/responses/${encodeURIComponent(responseId)}/release${userQs}`,
      { method: 'POST' },
    );
    if (res.ok) {
      showSnackbar({ message: 'Grade released to respondent.', tone: 'success' });
      await loadResponses();
    } else {
      showSnackbar({ message: 'Could not release grade.', tone: 'error' });
    }
  };

  const handleReleaseGrades = async () => {
    const res = await apiFetch(`/api/forms/${encodeURIComponent(docId)}/responses/release${userQs}`, { method: 'POST' });
    if (res.ok) {
      showSnackbar({ message: 'Quiz scores released.', tone: 'success' });
      await loadResponses();
    }
  };

  const savePermissions = async (sharedWith: PermissionEntry[]) => {
    const res = await apiFetch(`/api/docs/${encodeURIComponent(docId)}${userQs}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sharedWith }),
    });
    if (res.ok) {
      const data = (await res.json()) as { doc: DocMeta };
      setDoc((prev) => (prev ? { ...prev, ...data.doc } : data.doc));
    }
  };

  const saveShareSettings = async (patch: ShareSettingsPatch) => {
    const res = await apiFetch(`/api/docs/${encodeURIComponent(docId)}${userQs}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = (await res.json()) as { doc: DocMeta };
      setDoc((prev) => (prev ? { ...prev, ...data.doc } : data.doc));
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
  const headerFont = fontFamilyCss(form.theme.headerStyle?.fontFamily ?? form.theme.fontFamily);
  const headerSize = form.theme.headerStyle?.fontSize ?? 28;
  const questionFont = fontFamilyCss(form.theme.questionStyle?.fontFamily ?? form.theme.fontFamily);
  const questionSize = form.theme.questionStyle?.fontSize ?? 16;
  const textFont = fontFamilyCss(form.theme.textStyle?.fontFamily ?? form.theme.fontFamily);
  const textSize = form.theme.textStyle?.fontSize ?? 14;

  const responseCount = doc.responseCount ?? summary?.responseCount ?? 0;
  const totalPoints = form.questions.reduce((s, q) => s + Math.max(0, Number(q.quiz?.points ?? 0)), 0);
  const gradedCount = form.questions.filter((q) => (q.quiz?.correctAnswers?.length ?? 0) > 0).length;
  const manualCount = form.questions.filter((q) => (q.quiz?.points ?? 0) > 0 && (q.quiz?.correctAnswers?.length ?? 0) === 0).length;
  const branchingIssues = detectBranchingIssues(form);
  const hasAnyRules = form.sections.some((s) => (s.branchRules?.length ?? 0) > 0);
  const activeSectionId = form.questions.find((q) => q.id === activeQuestionId)?.sectionId ?? form.sections[0]?.id ?? 'sec_1';

  const isPublished = Boolean(form.publish?.published && latestSnapshot);
  const closedReason = computeClosedReason(form, responseCount).closedReason ?? null;
  const publishLabel = !isPublished
    ? 'Publish'
    : closedReason
      ? 'Closed'
      : hasUnpublishedChanges
        ? 'Publish updates'
        : 'Published';

  const mergedSync: SyncStatus = localSaving
    ? { ...syncStatus, saving: true, syncState: 'saving' }
    : syncStatus;

  const rightActions = (
    <div className="flex items-center gap-0.5 sm:gap-1">
      <button
        type="button"
        onClick={handleUndo}
        disabled={!canUndo}
        aria-label="Undo"
        title="Undo"
        className="hidden md:flex w-9 h-9 rounded-full items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] disabled:opacity-30 cursor-pointer"
      >
        <Undo2 className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={handleRedo}
        disabled={!canRedo}
        aria-label="Redo"
        title="Redo"
        className="hidden md:flex w-9 h-9 rounded-full items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] disabled:opacity-30 cursor-pointer"
      >
        <Redo2 className="w-4 h-4" />
      </button>
      <button
        type="button"
        data-testid="form-theme-button"
        onClick={() => setThemeOpen((v) => !v)}
        aria-label="Customize theme"
        title="Customize theme"
        className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
      >
        <Palette className="w-4.5 h-4.5" style={themeOpen ? { color: primary } : undefined} />
      </button>
      <button
        type="button"
        data-testid="form-preview-button"
        onClick={() => onNavigate(`/forms/${encodeURIComponent(docId)}/view`)}
        aria-label="Preview form"
        title="Preview form"
        className="hidden sm:flex w-9 h-9 rounded-full items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
      >
        <Eye className="w-4.5 h-4.5" />
      </button>
      <button
        type="button"
        data-testid="form-send-button"
        onClick={() => setSendOpen(true)}
        aria-label="Copy responder link"
        title="Copy responder link"
        className="hidden sm:flex w-9 h-9 rounded-full items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
      >
        <Link2 className="w-4.5 h-4.5" />
      </button>
      <button
        type="button"
        data-testid="form-publish-pill"
        onClick={() => setPublishOpen(true)}
        className={`h-8 px-2.5 sm:px-3 rounded-full text-[12.5px] font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
          !isPublished || hasUnpublishedChanges
            ? 'text-white border-transparent'
            : closedReason
              ? 'bg-[#FCE8E6] text-[#A50E0E] border-[#F6AEA9]'
              : 'bg-[#E6F4EA] text-[#137333] border-[#CEEAD6]'
        }`}
        style={!isPublished || hasUnpublishedChanges ? { backgroundColor: primary } : undefined}
      >
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">{publishLabel}</span>
      </button>

      <div className="relative" ref={moreMenuRef}>
        <button
          type="button"
          data-testid="form-more-menu-btn"
          onClick={() => setMoreMenuOpen((v) => !v)}
          aria-label="More form actions"
          title="More"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
        >
          <MoreVertical className="w-4.5 h-4.5" />
        </button>
        {moreMenuOpen && (
          <div
            role="menu"
            className="absolute right-0 top-full mt-1 w-56 bg-white rounded-xl border border-[#E0E0E0] shadow-[0_8px_24px_rgba(32,33,36,0.16)] py-1.5 z-50"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => { setMoreMenuOpen(false); onNavigate(`/forms/${encodeURIComponent(docId)}/view`); }}
              className="sm:hidden w-full px-3.5 py-2 text-left text-[13px] text-[#202124] hover:bg-[#F1F3F4] flex items-center gap-2.5 cursor-pointer"
            >
              <Eye className="w-4 h-4 text-[#5F6368]" /> Preview form
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => { setMoreMenuOpen(false); setSendOpen(true); }}
              className="sm:hidden w-full px-3.5 py-2 text-left text-[13px] text-[#202124] hover:bg-[#F1F3F4] flex items-center gap-2.5 cursor-pointer"
            >
              <Link2 className="w-4 h-4 text-[#5F6368]" /> Copy responder link
            </button>
            <div className="sm:hidden my-1 border-t border-[#ECEEF1]" />
            <button
              type="button"
              role="menuitem"
              onClick={() => { setMoreMenuOpen(false); setPrefillOpen(true); }}
              className="w-full px-3.5 py-2 text-left text-[13px] text-[#202124] hover:bg-[#F1F3F4] flex items-center gap-2.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-[#5F6368]" /> Get pre-filled link
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => { setMoreMenuOpen(false); setEmbedOpen(true); }}
              className="w-full px-3.5 py-2 text-left text-[13px] text-[#202124] hover:bg-[#F1F3F4] flex items-center gap-2.5 cursor-pointer"
            >
              <Code2 className="w-4 h-4 text-[#5F6368]" /> Embed HTML
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => { setMoreMenuOpen(false); void handleMakeCopy(); }}
              className="w-full px-3.5 py-2 text-left text-[13px] text-[#202124] hover:bg-[#F1F3F4] flex items-center gap-2.5 cursor-pointer"
            >
              <Copy className="w-4 h-4 text-[#5F6368]" /> Make a copy
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => { setMoreMenuOpen(false); window.print(); }}
              className="w-full px-3.5 py-2 text-left text-[13px] text-[#202124] hover:bg-[#F1F3F4] flex items-center gap-2.5 cursor-pointer"
            >
              <Printer className="w-4 h-4 text-[#5F6368]" /> Print
            </button>
            <div className="my-1 border-t border-[#ECEEF1]" />
            <button
              type="button"
              role="menuitem"
              onClick={() => { setMoreMenuOpen(false); setShortcutsOpen(true); }}
              className="w-full px-3.5 py-2 text-left text-[13px] text-[#202124] hover:bg-[#F1F3F4] flex items-center gap-2.5 cursor-pointer"
            >
              <Keyboard className="w-4 h-4 text-[#5F6368]" /> Keyboard shortcuts
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <EditorShell
      meta={doc}
      role={role}
      syncStatus={mergedSync}
      awarenessStore={sessionRef.current?.awarenessStore ?? emptyAwareness}
      onRetrySync={() => sessionRef.current?.retrySync()}
      openCommentsCount={0}
      currentUser={currentUser}
      coreActions={{
        onUndo: handleUndo,
        onRedo: handleRedo,
      }}
      rightActions={rightActions}
      onBack={() => onNavigate('/forms')}
      onNavigateDoc={onNavigate}
      onRename={handleTitleChange}
      onToggleStar={toggleStar}
      onOpenComments={() => showSnackbar({ message: 'Use Responses tab to review feedback on submissions.', tone: 'info' })}
      onOpenHistory={() => setPublishOpen(true)}
      onOpenShare={() => {
        setFormShareInitialTab('editors');
        setFormShareOpen(true);
      }}
      onToggleOffline={() => {
        const s = sessionRef.current;
        if (s) s.setOfflineMode(!syncStatus.offlineMode);
      }}
      onUpdateMeta={(updated) => setDoc((prev) => (prev ? { ...prev, ...updated } : updated))}
    >
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto print:h-auto print:overflow-visible" style={{ backgroundColor: bgTint, fontFamily: textFont }}>
        {/* Centered 3-tab strip: Questions | Responses (N) | Settings */}
        <div className="no-print sticky top-0 z-20 bg-white border-b border-[#E0E0E0] flex items-center justify-center gap-2 sm:gap-6 px-3 shrink-0">
          {(
            [
              { key: 'questions' as const, label: 'Questions' },
              { key: 'responses' as const, label: 'Responses' },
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

        {/* Main Content */}
        <div className="flex-1 pb-24 md:pb-16">
          {tab === 'questions' && (
            <div ref={builderContainerRef} className="max-w-[840px] mx-auto px-3 sm:px-4 pt-5 relative flex items-start gap-4">
              {/* Builder Cards Column */}
              <div className="flex-1 min-w-0 space-y-3.5" style={{ fontFamily: questionFont }}>
                {/* Header Banner + Title Card */}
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
                      className="w-full font-normal text-[#202124] border-b border-transparent focus:border-[#DADCE0] outline-none pb-1"
                      style={{ fontFamily: headerFont, fontSize: `${headerSize}px`, lineHeight: 1.25 }}
                    />
                    <textarea
                      ref={descTextareaRef}
                      rows={1}
                      value={form.description}
                      onChange={(e) => {
                        e.currentTarget.style.height = 'auto';
                        e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
                        commitForm((prev) => ({ ...prev, description: e.target.value }));
                      }}
                      placeholder="Form description"
                      className="w-full text-[#5F6368] border-b border-transparent focus:border-[#DADCE0] outline-none pb-1 resize-none overflow-hidden leading-relaxed"
                      style={{ fontFamily: textFont, fontSize: `${textSize}px` }}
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

                {branchingIssues.length > 0 && !showFlowMap && (
                  <div
                    role="status"
                    data-testid="branching-issues-banner"
                    className="no-print rounded-[8px] border border-[#F6AEA9] bg-[#FCE8E6] px-4 py-2.5 flex items-center justify-between gap-3 text-[12.5px] text-[#A50E0E]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {branchingIssues.length === 1
                          ? branchingIssues[0].message
                          : `${branchingIssues.length} branching issues detected (${branchingIssues[0].message})`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowFlowMap(true)}
                      className="font-semibold underline underline-offset-2 shrink-0 cursor-pointer"
                    >
                      Inspect flow
                    </button>
                  </div>
                )}

                {showFlowMap && (
                  <FormBranchFlowMap form={form} issues={branchingIssues} primaryColor={primary} />
                )}

                {/* Sections & Question Cards (both draggable) */}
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
                    <div
                      key={section.id}
                      className="space-y-3"
                      onDragOver={(e) => {
                        if (dragSecId && dragSecId !== section.id) e.preventDefault();
                      }}
                      onDrop={() => {
                        if (dragSecId) handleDropSection(section.id);
                      }}
                    >
                      {form.sections.length > 1 && (
                        <div className="bg-white rounded-[8px] border border-[#DADCE0] overflow-hidden">
                          <div
                            draggable
                            onDragStart={() => setDragSecId(section.id)}
                            onDragEnd={() => setDragSecId(null)}
                            className="px-4 py-1.5 text-[12px] font-medium text-white flex items-center justify-between cursor-grab active:cursor-grabbing"
                            style={{ backgroundColor: primary }}
                            title="Drag to reorder section"
                          >
                            <span className="inline-flex items-center gap-2 tabular-nums">
                              <GripHorizontal className="w-4 h-4 opacity-80" />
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
                            ref={(el) => {
                              if (el) cardRefs.current.set(q.id, el);
                              else cardRefs.current.delete(q.id);
                            }}
                            onDragOver={(e) => {
                              if (dragQId) e.preventDefault();
                            }}
                            onDrop={() => {
                              if (dragQId) handleDropQuestion(q.id);
                            }}
                          >
                            <FormQuestionCard
                              question={q}
                              sections={form.sections}
                              active={activeQuestionId === q.id}
                              isQuiz={form.settings.isQuiz}
                              primaryColor={primary}
                              questionSize={questionSize}
                              textSize={textSize}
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

              {/* Desktop Floating Vertical Editor Rail (tracks active card smoothly) */}
              <div
                className="no-print hidden md:flex flex-col gap-1 bg-white rounded-[8px] border border-[#DADCE0] p-1.5 shadow-[0_1px_6px_rgba(32,33,36,0.12)] shrink-0 transition-[transform] duration-200 ease-out"
                style={{ transform: `translateY(${railTop}px)` }}
              >
                <button
                  type="button"
                  data-testid="add-question-btn"
                  onClick={() => addBlock('multiple_choice')}
                  title="Add question"
                  aria-label="Add question"
                  className="w-10 h-10 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124] cursor-pointer"
                >
                  <Plus className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  data-testid="import-questions-btn"
                  onClick={() => setImportOpen(true)}
                  title="Import questions"
                  aria-label="Import questions"
                  className="w-10 h-10 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124] cursor-pointer"
                >
                  <Download className="w-4.5 h-4.5" />
                </button>
                <button
                  type="button"
                  data-testid="add-title-block-btn"
                  onClick={() => addBlock('title_block')}
                  title="Add title and description"
                  aria-label="Add title and description"
                  className="w-10 h-10 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124] cursor-pointer"
                >
                  <Type className="w-4.5 h-4.5" />
                </button>
                <button
                  type="button"
                  data-testid="add-image-block-btn"
                  onClick={() => addBlock('image_block')}
                  title="Add image"
                  aria-label="Add image"
                  className="w-10 h-10 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124] cursor-pointer"
                >
                  <ImagePlus className="w-4.5 h-4.5" />
                </button>
                <button
                  type="button"
                  data-testid="add-video-block-btn"
                  onClick={() => addBlock('video_block')}
                  title="Add video"
                  aria-label="Add video"
                  className="w-10 h-10 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124] cursor-pointer"
                >
                  <Video className="w-4.5 h-4.5" />
                </button>
                <button
                  type="button"
                  data-testid="add-section-btn"
                  onClick={addSection}
                  title="Add section"
                  aria-label="Add section"
                  className="w-10 h-10 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124] cursor-pointer"
                >
                  <Rows3 className="w-4.5 h-4.5" />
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
                    <GitBranch className="w-4.5 h-4.5" />
                    {branchingIssues.length > 0 && (
                      <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#D93025]" />
                    )}
                  </button>
                )}
              </div>

              {/* Mobile Docked Bottom Action Bar */}
              <div className="no-print md:hidden fixed bottom-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 bg-white rounded-full border border-[#DADCE0] px-3 py-1.5 shadow-[0_4px_16px_rgba(32,33,36,0.16)]">
                <button
                  type="button"
                  onClick={() => addBlock('multiple_choice')}
                  className="h-9 px-2.5 rounded-full inline-flex items-center gap-1 text-[13px] font-medium text-[#202124] hover:bg-[#F1F3F4] cursor-pointer"
                >
                  <Plus className="w-4 h-4" style={{ color: primary }} />
                  <span>Question</span>
                </button>
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  aria-label="Import questions"
                  className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => addBlock('title_block')}
                  aria-label="Add title"
                  className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
                >
                  <Type className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={addSection}
                  aria-label="Add section"
                  className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
                >
                  <Rows3 className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {tab === 'responses' && (
            <FormResponsesPanel
              form={form}
              summary={summary}
              responses={responses}
              uploadMeta={uploadMeta}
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
              onDownloadFile={(fileId, filename) => void handleDownloadUpload(fileId, filename)}
              onDeleteResponse={handleDeleteResponse}
              onUpdateGrade={handleUpdateGrade}
              onReleaseGrades={handleReleaseGrades}
              onReleaseResponse={handleReleaseResponse}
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
              onOpenPrefill={() => setPrefillOpen(true)}
            />
          )}
        </div>
      </div>

      <FormThemeDrawer
        open={themeOpen}
        theme={form.theme}
        onChange={(nextTheme: FormTheme) => commitForm((prev) => ({ ...prev, theme: nextTheme }))}
        onClose={() => setThemeOpen(false)}
      />

      <FormSendDialog
        open={sendOpen}
        formId={docId}
        shortSlug={latestSnapshot?.shortSlug ?? form.publish?.shortSlug}
        primaryColor={primary}
        acceptingResponses={!closedReason && form.settings.acceptingResponses}
        onOpenPrefill={() => setPrefillOpen(true)}
        onOpenEmbed={() => setEmbedOpen(true)}
        onOpenLive={(useShort) => {
          const slug = latestSnapshot?.shortSlug ?? form.publish?.shortSlug;
          onNavigate(useShort && slug ? `/f/${encodeURIComponent(slug)}` : `/forms/${encodeURIComponent(docId)}/view`);
        }}
        onClose={() => setSendOpen(false)}
      />

      <FormPublishModal
        open={publishOpen}
        form={form}
        responseCount={responseCount}
        latestVersion={latestSnapshot?.version ?? null}
        lastPublishedAt={latestSnapshot?.publishedAt ?? null}
        hasUnpublishedChanges={hasUnpublishedChanges}
        primaryColor={primary}
        onPublish={handlePublish}
        onUnpublish={handleUnpublish}
        onSaveSettingsOnly={handleSavePublishSettingsOnly}
        onOpenShareResponders={() => {
          setFormShareInitialTab('responders');
          setFormShareOpen(true);
        }}
        onClose={() => setPublishOpen(false)}
      />

      <FormShareModal
        open={formShareOpen}
        initialTab={formShareInitialTab}
        meta={doc}
        form={form}
        primaryColor={primary}
        onSaveResponderAccess={handleSaveResponderAccess}
        onOpenFullEditorShare={() => setFullShareOpen(true)}
        onClose={() => setFormShareOpen(false)}
      />

      {fullShareOpen && (
        <ShareDialog
          meta={doc}
          currentRole={role}
          onClose={() => setFullShareOpen(false)}
          onSavePermissions={savePermissions}
          onSaveShareSettings={saveShareSettings}
          onSwitchPreviewRole={(r) => setRole(r)}
          onUpdateMeta={(updated) => setDoc((prev) => (prev ? { ...prev, ...updated } : updated))}
        />
      )}

      <FormPrefillModal
        open={prefillOpen}
        formId={docId}
        shortSlug={latestSnapshot?.shortSlug ?? form.publish?.shortSlug}
        questions={form.questions}
        primaryColor={primary}
        onClose={() => setPrefillOpen(false)}
      />

      <FormEmbedModal
        open={embedOpen}
        formId={docId}
        shortSlug={latestSnapshot?.shortSlug ?? form.publish?.shortSlug}
        title={doc.title}
        primaryColor={primary}
        onClose={() => setEmbedOpen(false)}
      />

      <FormImportQuestionsModal
        open={importOpen}
        excludeFormId={docId}
        targetSectionId={activeSectionId}
        primaryColor={primary}
        userEmail={currentUser.email}
        onImport={(imported) => {
          commitForm((prev) => ({
            ...prev,
            questions: [...prev.questions, ...imported],
          }));
          setActiveQuestionId(imported[0]?.id ?? null);
          showSnackbar({ message: `Imported ${imported.length} question(s).`, tone: 'success' });
        }}
        onClose={() => setImportOpen(false)}
      />

      <FormShortcutsModal
        open={shortcutsOpen}
        primaryColor={primary}
        onClose={() => setShortcutsOpen(false)}
      />
    </EditorShell>
  );
}
