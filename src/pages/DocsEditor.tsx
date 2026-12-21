import { useEffect, useMemo, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Highlight from '@tiptap/extension-highlight';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import { TextStyle, Color, FontFamily } from '@tiptap/extension-text-style';
import { Table, TableRow, TableHeader, TableCell } from '@tiptap/extension-table';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Superscript from '@tiptap/extension-superscript';
import Subscript from '@tiptap/extension-subscript';
import Placeholder from '@tiptap/extension-placeholder';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import {
  Undo2,
  Redo2,
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Code,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  CheckSquare,
  Quote,
  Table2,
  Image as ImageIcon,
  Link2,
  Minus,
  Highlighter,
  Search,
  ListTree,
  FilePenLine,
  X,
  CalendarDays,
  AtSign,
  Subscript as SubIcon,
  Superscript as SupIcon,
  Ruler,
  Scissors,
  Copy,
  MessageSquarePlus,
  RemoveFormatting,
  BarChart3,
  Clock,
  Mic,
  MicOff,
} from 'lucide-react';
import { useDocSession } from '../hooks/useDocSession';
import { EditorShell, type MenuDefinition } from '../components/EditorShell';
import { CommentsPanel } from '../components/CommentsPanel';
import { VersionHistoryPanel } from '../components/VersionHistoryPanel';
import { ShareDialog } from '../components/ShareDialog';
import { DocsRuler, type DocsRulerState } from '../components/DocsRuler';
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import type { CompanionTool } from '../components/CompanionRail';
import { useI18n } from '../lib/i18n';
import { ExpressiveSelect } from '../components/expressive/ExpressiveSelect';
import { ExpressiveColorPicker } from '../components/expressive/ExpressiveColorPicker';
import { LinkInputDialog } from '../components/expressive/ExpressiveDialog';
import { useSnackbar } from '../components/expressive/SnackbarProvider';
import { MobileFloatingToolbar } from '../components/expressive/MobileFloatingToolbar';
import {
  DEFAULT_DOC_CHART_ATTRS,
  DocChartExtension,
  type DocChartAttrs,
} from '../components/docs/DocChartExtension';
import { DocPageBreakExtension } from '../components/docs/DocPageBreakExtension';
import { DocChartModal } from '../components/docs/DocChartModal';
import { DocOutlineSidebar, type OutlineHeading } from '../components/docs/DocOutlineSidebar';
import { computeDocStats, WORDS_PER_MINUTE, type DocStats } from '../lib/docs/docStats';
import { exportDocDocx, exportDocHtml, exportDocMarkdown, importDocFile } from '../lib/export/exporters';
import { sanitizeUrl } from '../lib/security/sanitize';
import type { WorkspaceSession } from '../lib/crdt/workspaceDoc';
import type { DocMeta, DocRole, SyncStatus, UserProfile } from '../lib/types';

interface DocsEditorProps {
  docId: string;
  onNavigate: (path: string) => void;
}

export default function DocsEditor({ docId, onNavigate }: DocsEditorProps) {
  const state = useDocSession(docId);

  if (state.loading) {
    return (
      <div className="h-screen bg-[#F6F8FA] flex flex-col">
        <div className="h-24 bg-white border-b border-slate-200 animate-pulse" />
        <div className="flex-1 flex justify-center p-8">
          <div className="w-full max-w-[816px] h-[640px] bg-white rounded-lg border border-slate-200 animate-pulse" />
        </div>
      </div>
    );
  }

  if (state.error || !state.meta || !state.session) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#F6F8FA] p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md text-center space-y-3">
          <h1 className="font-display text-lg font-semibold text-slate-900">Unable to open document</h1>
          <p className="text-sm text-slate-500">{state.error ?? 'The document may have been moved or deleted.'}</p>
          <button
            type="button"
            onClick={() => onNavigate('/docs')}
            className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg"
          >
            Back to Docs
          </button>
        </div>
      </div>
    );
  }

  return (
    <DocsEditorInner
      docId={docId}
      meta={state.meta}
      role={state.role}
      setRole={state.setRole}
      user={state.user}
      session={state.session}
      syncStatus={state.syncStatus}
      awarenessUsers={state.awarenessUsers}
      threads={state.threads}
      versions={state.versions}
      onNavigate={onNavigate}
      onRename={state.renameDoc}
      onToggleStar={state.toggleStar}
      onSavePermissions={state.savePermissions}
      onCreateComment={state.createComment}
      onReplyComment={state.replyComment}
      onToggleCommentStatus={state.toggleCommentStatus}
      onSaveNamedVersion={state.saveNamedVersion}
      onPreviewVersion={state.previewVersion}
      onRestoreVersion={state.restoreVersion}
      onToggleOffline={state.toggleOffline}
    />
  );
}

interface InnerProps {
  docId: string;
  meta: DocMeta;
  role: DocRole;
  setRole: (r: DocRole) => void;
  user: UserProfile;
  session: WorkspaceSession;
  syncStatus: SyncStatus;
  awarenessUsers: ReturnType<typeof useDocSession>['awarenessUsers'];
  threads: ReturnType<typeof useDocSession>['threads'];
  versions: ReturnType<typeof useDocSession>['versions'];
  onNavigate: (path: string) => void;
  onRename: (t: string) => Promise<void>;
  onToggleStar: () => Promise<void>;
  onSavePermissions: ReturnType<typeof useDocSession>['savePermissions'];
  onCreateComment: ReturnType<typeof useDocSession>['createComment'];
  onReplyComment: ReturnType<typeof useDocSession>['replyComment'];
  onToggleCommentStatus: ReturnType<typeof useDocSession>['toggleCommentStatus'];
  onSaveNamedVersion: ReturnType<typeof useDocSession>['saveNamedVersion'];
  onPreviewVersion: ReturnType<typeof useDocSession>['previewVersion'];
  onRestoreVersion: ReturnType<typeof useDocSession>['restoreVersion'];
  onToggleOffline: () => void;
}

interface PageSetupDraft {
  orientation: 'portrait' | 'landscape';
  pageColor: string;
  topMarginPx: number;
  bottomMarginPx: number;
  leftMarginPx: number;
  rightMarginPx: number;
}

interface VoiceInput {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: {
    results: ArrayLike<ArrayLike<{ transcript: string; isFinal?: boolean }>>;
    resultIndex: number;
  }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type VoiceInputConstructor = new () => VoiceInput;
type SpeechInputWindow = Window & {
  SpeechRecognition?: VoiceInputConstructor;
  webkitSpeechRecognition?: VoiceInputConstructor;
};

function DocsEditorInner({
  docId,
  meta,
  role,
  setRole,
  user,
  session,
  syncStatus,
  awarenessUsers,
  threads,
  versions,
  onNavigate,
  onRename,
  onToggleStar,
  onSavePermissions,
  onCreateComment,
  onReplyComment,
  onToggleCommentStatus,
  onSaveNamedVersion,
  onPreviewVersion,
  onRestoreVersion,
  onToggleOffline,
}: InnerProps) {
  const { t, locale } = useI18n();
  const { showSnackbar } = useSnackbar();
  const [rightPanel, setRightPanel] = useState<'none' | 'comments' | 'history'>('none');
  const [companionTool, setCompanionTool] = useState<CompanionTool | null>(null);
  const [showOutline, setShowOutline] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1024
  );
  const [showRuler, setShowRuler] = useState(true);
  const [pagedMode, setPagedMode] = useState(true);
  const [suggestionMode, setSuggestionMode] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [wordCountOpen, setWordCountOpen] = useState(false);
  const [pageSetupOpen, setPageSetupOpen] = useState(false);
  const [specialCharactersOpen, setSpecialCharactersOpen] = useState(false);
  const [keyboardShortcutsOpen, setKeyboardShortcutsOpen] = useState(false);
  const [pageSettings, setPageSettings] = useState({
    orientation: 'portrait' as 'portrait' | 'landscape',
    pageColor: '#ffffff',
    topMarginPx: 56,
    bottomMarginPx: 56,
  });
  const [pageSetupDraft, setPageSetupDraft] = useState<PageSetupDraft>({
    orientation: 'portrait',
    pageColor: '#ffffff',
    topMarginPx: 56,
    bottomMarginPx: 56,
    leftMarginPx: 64,
    rightMarginPx: 64,
  });
  const [spellcheckEnabled, setSpellcheckEnabled] = useState(true);
  const [voiceTypingActive, setVoiceTypingActive] = useState(false);
  const voiceRecognitionRef = useRef<VoiceInput | null>(null);
  const [draftAnchor, setDraftAnchor] = useState('');
  const [textColor, setTextColor] = useState('#1E293B');
  const [highlightColor, setHighlightColor] = useState('#FEF08A');
  const [fontFamily, setFontFamily] = useState('DM Sans');
  const [headings, setHeadings] = useState<OutlineHeading[]>([]);
  const [activeHeadingPos, setActiveHeadingPos] = useState<number | null>(null);
  const canvasScrollRef = useRef<HTMLDivElement | null>(null);
  const headingsRef = useRef<OutlineHeading[]>([]);
  headingsRef.current = headings;
  const [stats, setStats] = useState<DocStats>(() => computeDocStats('', 0, 0));
  const [selectionStats, setSelectionStats] = useState<{ words: number; chars: number }>({ words: 0, chars: 0 });
  const [chartModal, setChartModal] = useState<{
    open: boolean;
    mode: 'insert' | 'edit';
    initial: DocChartAttrs;
    onSave: (attrs: DocChartAttrs) => void;
  }>({
    open: false,
    mode: 'insert',
    initial: DEFAULT_DOC_CHART_ATTRS,
    onSave: () => {},
  });
  const onEditChartRef = useRef<(attrs: DocChartAttrs, update: (next: DocChartAttrs) => void) => void>(() => {});
  const [rulerState, setRulerState] = useState<DocsRulerState>({
    leftIndentPx: 64,
    rightIndentPx: 64,
    firstLineIndentPx: 0,
    tabStopsPx: [],
  });
  const [rulerGuideX, setRulerGuideX] = useState<number | null>(null);
  const [selectionBubble, setSelectionBubble] = useState<{ x: number; y: number } | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ open: boolean; x: number; y: number }>({ open: false, x: 0, y: 0 });
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const seededRef = useRef(false);

  const canEdit = role === 'owner' || role === 'editor';
  const specialCharacters = ['—', '–', '•', '©', '®', '™', '€', '£', '¥', '§', '±', '×', '÷', '→', '←', '✓', '★', '∞', 'π', '°', 'α', 'β', 'γ', 'Δ', 'Ω'];
  const pageWidthPx = pagedMode
    ? pageSettings.orientation === 'landscape' ? 1056 : 816
    : 900;

  onEditChartRef.current = (attrs, update) => {
    setChartModal({
      open: true,
      mode: 'edit',
      initial: attrs,
      onSave: (next) => {
        update(next);
        showSnackbar({ message: 'Chart updated.', tone: 'success' });
      },
    });
  };

  // Sync ruler margins & tab stops via Yjs meta map
  useEffect(() => {
    const metaMap = session.doc.getMap<unknown>('meta');
    const readRuler = () => {
      const left = typeof metaMap.get('leftIndentPx') === 'number' ? (metaMap.get('leftIndentPx') as number) : 64;
      const right = typeof metaMap.get('rightIndentPx') === 'number' ? (metaMap.get('rightIndentPx') as number) : 64;
      const first = typeof metaMap.get('firstLineIndentPx') === 'number' ? (metaMap.get('firstLineIndentPx') as number) : 0;
      const tabs = Array.isArray(metaMap.get('tabStopsPx')) ? (metaMap.get('tabStopsPx') as number[]) : [];
      setRulerState({ leftIndentPx: left, rightIndentPx: right, firstLineIndentPx: first, tabStopsPx: tabs });
      setPageSettings({
        orientation: metaMap.get('orientation') === 'landscape' ? 'landscape' : 'portrait',
        pageColor:
          typeof metaMap.get('pageColor') === 'string' && /^#[\da-f]{6}$/i.test(metaMap.get('pageColor') as string)
            ? (metaMap.get('pageColor') as string)
            : '#ffffff',
        topMarginPx: typeof metaMap.get('topMarginPx') === 'number' ? (metaMap.get('topMarginPx') as number) : 56,
        bottomMarginPx: typeof metaMap.get('bottomMarginPx') === 'number' ? (metaMap.get('bottomMarginPx') as number) : 56,
      });
    };
    readRuler();
    metaMap.observe(readRuler);
    return () => metaMap.unobserve(readRuler);
  }, [session.doc]);

  const commitRuler = (next: DocsRulerState) => {
    setRulerState(next);
    const metaMap = session.doc.getMap<unknown>('meta');
    session.doc.transact(() => {
      metaMap.set('leftIndentPx', next.leftIndentPx);
      metaMap.set('rightIndentPx', next.rightIndentPx);
      metaMap.set('firstLineIndentPx', next.firstLineIndentPx);
      metaMap.set('tabStopsPx', next.tabStopsPx);
    });
  };

  const openPageSetup = () => {
    setPageSetupDraft({
      orientation: pageSettings.orientation,
      pageColor: pageSettings.pageColor,
      topMarginPx: pageSettings.topMarginPx,
      bottomMarginPx: pageSettings.bottomMarginPx,
      leftMarginPx: rulerState.leftIndentPx,
      rightMarginPx: rulerState.rightIndentPx,
    });
    setPageSetupOpen(true);
  };

  const savePageSetup = () => {
    const targetWidth = pageSetupDraft.orientation === 'landscape' ? 1056 : 816;
    const maxLeftMargin = targetWidth - 164;
    const leftMarginPx = Math.max(24, Math.min(maxLeftMargin, pageSetupDraft.leftMarginPx));
    const rightMarginPx = Math.max(24, Math.min(targetWidth - leftMarginPx - 140, pageSetupDraft.rightMarginPx));
    const next = {
      ...pageSetupDraft,
      topMarginPx: Math.max(24, Math.min(720, pageSetupDraft.topMarginPx)),
      bottomMarginPx: Math.max(24, Math.min(720, pageSetupDraft.bottomMarginPx)),
      leftMarginPx,
      rightMarginPx,
    };
    const nextRuler = {
      ...rulerState,
      leftIndentPx: next.leftMarginPx,
      rightIndentPx: next.rightMarginPx,
    };
    setRulerState(nextRuler);
    setPageSettings({
      orientation: next.orientation,
      pageColor: next.pageColor,
      topMarginPx: next.topMarginPx,
      bottomMarginPx: next.bottomMarginPx,
    });
    const metaMap = session.doc.getMap<unknown>('meta');
    session.doc.transact(() => {
      metaMap.set('leftIndentPx', next.leftMarginPx);
      metaMap.set('rightIndentPx', next.rightMarginPx);
      metaMap.set('orientation', next.orientation);
      metaMap.set('pageColor', next.pageColor);
      metaMap.set('topMarginPx', next.topMarginPx);
      metaMap.set('bottomMarginPx', next.bottomMarginPx);
    });
    setPageSetupOpen(false);
  };

  const pasteWithoutFormatting = async () => {
    if (!editor) return;
    try {
      const text = await navigator.clipboard.readText();
      editor.chain().focus().insertContent(text).run();
    } catch (error) {
      showSnackbar({
        message: error instanceof Error ? `Clipboard access failed: ${error.message}` : 'Clipboard access failed.',
        tone: 'error',
      });
    }
  };

  const downloadPlainText = () => {
    if (!editor) return;
    const blob = new Blob([editor.getText()], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${meta.title.replace(/[\\/:*?"<>|]+/g, '_')}.txt`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (error) {
      showSnackbar({
        message: error instanceof Error ? `Fullscreen failed: ${error.message}` : 'Fullscreen is unavailable.',
        tone: 'error',
      });
    }
  };

  const toggleVoiceTyping = () => {
    if (!editor || !canEdit) return;
    const existing = voiceRecognitionRef.current;
    if (existing) {
      existing.stop();
      voiceRecognitionRef.current = null;
      setVoiceTypingActive(false);
      return;
    }
    const SpeechRecognition =
      (window as SpeechInputWindow).SpeechRecognition ??
      (window as SpeechInputWindow).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      showSnackbar({ message: 'Voice typing is not supported by this browser.', tone: 'error' });
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = locale === 'de' ? 'de-DE' : locale === 'es' ? 'es-ES' : locale === 'fr' ? 'fr-FR' : 'en-US';
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .slice(event.resultIndex)
        .filter((result) => result[0]?.isFinal !== false)
        .map((result) => result[0]?.transcript ?? '')
        .join('');
      if (transcript) editor.chain().focus().insertContent(`${transcript} `).run();
    };
    recognition.onerror = (event) => {
      voiceRecognitionRef.current = null;
      setVoiceTypingActive(false);
      showSnackbar({ message: `Voice typing failed: ${event.error}.`, tone: 'error' });
    };
    recognition.onend = () => {
      if (voiceRecognitionRef.current === recognition) {
        voiceRecognitionRef.current = null;
        setVoiceTypingActive(false);
      }
    };
    try {
      voiceRecognitionRef.current = recognition;
      recognition.start();
      setVoiceTypingActive(true);
    } catch (error) {
      voiceRecognitionRef.current = null;
      setVoiceTypingActive(false);
      showSnackbar({
        message: error instanceof Error ? `Voice typing failed: ${error.message}` : 'Voice typing failed.',
        tone: 'error',
      });
    }
  };

  const editor = useEditor(
    {
      editable: canEdit,
      extensions: [
        StarterKit.configure({
          undoRedo: false,
          link: false,
          underline: false,
          heading: { levels: [1, 2, 3, 4, 5, 6] },
        }),
        Underline,
        TextStyle,
        Color,
        FontFamily,
        Highlight.configure({ multicolor: true }),
        Superscript,
        Subscript,
        TextAlign.configure({ types: ['heading', 'paragraph'] }),
        Link.configure({
          openOnClick: true,
          HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
        }),
        Image.configure({ allowBase64: true }),
        Table.configure({ resizable: true }),
        TableRow,
        TableHeader,
        TableCell,
        TaskList,
        TaskItem.configure({ nested: true }),
        DocChartExtension.configure({
          canEdit,
          onEditChart: (attrs, update) => onEditChartRef.current(attrs, update),
        }),
        DocPageBreakExtension,
        Placeholder.configure({ placeholder: 'Start writing, or type /chart to insert an interactive chart...' }),
        Collaboration.configure({ document: session.doc }),
        CollaborationCaret.configure({
          provider: session.provider,
          user: { id: user.id, email: user.email, name: user.name, color: user.color },
        }),
      ],
      onUpdate: ({ editor: ed }) => {
        const text = ed.getText();
        const list: { level: number; text: string; pos: number }[] = [];
        let chartCount = 0;
        ed.state.doc.descendants((node, pos) => {
          if (node.type.name === 'heading') {
            list.push({ level: node.attrs.level as number, text: node.textContent || 'Untitled section', pos });
          } else if (node.type.name === 'docChart') {
            chartCount += 1;
          }
        });
        const nextStats = computeDocStats(text, list.length, chartCount);
        queueMicrotask(() => {
          setStats(nextStats);
          setHeadings(list);
        });
      },
      onSelectionUpdate: ({ editor: ed }) => {
        const { from, to } = ed.state.selection;
        // Track active heading for the outline sidebar
        const currentHeadings = headingsRef.current;
        if (currentHeadings.length > 0) {
          let active: number | null = currentHeadings[0].pos;
          for (const h of currentHeadings) {
            if (h.pos <= from) active = h.pos;
            else break;
          }
          setActiveHeadingPos(active);
        } else {
          setActiveHeadingPos(null);
        }
        if (to > from) {
          const selectedText = ed.state.doc.textBetween(from, to, ' ');
          const trimmed = selectedText.trim();
          setSelectionStats({
            words: trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0,
            chars: selectedText.length,
          });
        } else {
          setSelectionStats({ words: 0, chars: 0 });
        }
        if (to > from && ed.isFocused) {
          try {
            const start = ed.view.coordsAtPos(from);
            const end = ed.view.coordsAtPos(to);
            const midX = Math.max(120, Math.min(window.innerWidth - 160, (start.left + end.left) / 2));
            const topY = Math.max(88, Math.min(start.top, end.top) - 46);
            setSelectionBubble({ x: midX, y: topY });
          } catch {
            setSelectionBubble(null);
          }
        } else {
          setSelectionBubble(null);
        }
      },
      onBlur: () => {
        setTimeout(() => setSelectionBubble(null), 160);
      },
    },
    [session.doc, session.provider]
  );

  // Sync editable state with Drive role and docChart edit option
  useEffect(() => {
    if (editor) {
      editor.setEditable(canEdit);
      const chartExt = editor.extensionManager.extensions.find((ext) => ext.name === 'docChart');
      if (chartExt) {
        (chartExt.options as { canEdit: boolean }).canEdit = canEdit;
      }
    }
  }, [editor, canEdit]);

  useEffect(() => {
    if (!editor) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const modifier = event.ctrlKey || event.metaKey;
      if (modifier && key === 'f') {
        event.preventDefault();
        setFindOpen(true);
      } else if (modifier && key === 'k') {
        event.preventDefault();
        handleInsertLink();
      } else if (modifier && event.shiftKey && key === 'v') {
        event.preventDefault();
        void pasteWithoutFormatting();
      } else if (modifier && event.altKey && key === 'm') {
        event.preventDefault();
        handleOpenComments();
      }
    };
    editor.view.dom.addEventListener('keydown', onKeyDown);
    return () => editor.view.dom.removeEventListener('keydown', onKeyDown);
  }, [editor]);

  useEffect(() => {
    if (editor) editor.view.dom.setAttribute('spellcheck', String(spellcheckEnabled));
  }, [editor, spellcheckEnabled]);

  useEffect(() => () => {
    voiceRecognitionRef.current?.stop();
  }, []);

  useEffect(() => {
    if (!wordCountOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWordCountOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [wordCountOpen]);

  useEffect(() => {
    if (!pageSetupOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPageSetupOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pageSetupOpen]);

  useEffect(() => {
    if (!specialCharactersOpen && !keyboardShortcutsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSpecialCharactersOpen(false);
        setKeyboardShortcutsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [specialCharactersOpen, keyboardShortcutsOpen]);

  // Seed initial template HTML or imported HTML once synced
  useEffect(() => {
    if (!editor || seededRef.current) return;

    const tryHydrate = () => {
      if (seededRef.current) return;
      const imported = sessionStorage.getItem(`workdesk_import_doc_${docId}`);
      if (imported) {
        sessionStorage.removeItem(`workdesk_import_doc_${docId}`);
        seededRef.current = true;
        editor.commands.setContent(imported);
        session.doc.getMap('meta').set('hydrated', true);
        return;
      }

      const metaMap = session.doc.getMap('meta');
      const alreadyHydrated = metaMap.get('hydrated') === true;
      const frag = session.doc.getXmlFragment('default');
      const seedHtml = typeof metaMap.get('seedHtml') === 'string' ? (metaMap.get('seedHtml') as string) : '';

      if (!alreadyHydrated && frag.length === 0 && seedHtml) {
        seededRef.current = true;
        metaMap.set('hydrated', true);
        editor.commands.setContent(seedHtml);
      } else if (frag.length > 0 || alreadyHydrated) {
        seededRef.current = true;
      }

      // Compute initial stats & outline
      const text = editor.getText();
      const list: { level: number; text: string; pos: number }[] = [];
      let chartCount = 0;
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'heading') {
          list.push({ level: node.attrs.level as number, text: node.textContent || 'Untitled section', pos });
        } else if (node.type.name === 'docChart') {
          chartCount += 1;
        }
      });
      setStats(computeDocStats(text, list.length, chartCount));
      setHeadings(list);
      setActiveHeadingPos(list[0]?.pos ?? null);
    };

    const onSync = () => setTimeout(tryHydrate, 60);
    session.provider.on('sync', onSync);
    const timer = setTimeout(tryHydrate, 250);
    return () => {
      session.provider.off('sync', onSync);
      clearTimeout(timer);
    };
  }, [editor, session, docId]);

  // Update active outline heading while scrolling the canvas
  useEffect(() => {
    const scroller = canvasScrollRef.current;
    if (!scroller || !editor) return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const list = headingsRef.current;
        if (list.length === 0) return;
        const threshold = scroller.getBoundingClientRect().top + 140;
        let current = list[0].pos;
        for (const h of list) {
          try {
            const dom = editor.view.nodeDOM(h.pos);
            if (dom instanceof HTMLElement && dom.getBoundingClientRect().top <= threshold) {
              current = h.pos;
            }
          } catch {
            // node may have changed during collaborative update
          }
        }
        setActiveHeadingPos(current);
      });
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [editor]);

  const handleJumpToHeading = (pos: number) => {
    if (!editor) return;
    setActiveHeadingPos(pos);
    try {
      const dom = editor.view.nodeDOM(pos);
      if (dom instanceof HTMLElement) {
        dom.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      editor.chain().focus(Math.min(pos + 1, editor.state.doc.content.size)).run();
    } catch {
      editor.chain().focus(Math.min(pos + 1, editor.state.doc.content.size)).scrollIntoView().run();
    }
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setShowOutline(false);
    }
  };

  const handleOpenComments = () => {
    setCompanionTool(null);
    if (editor) {
      const { from, to } = editor.state.selection;
      if (to > from) {
        setDraftAnchor(editor.state.doc.textBetween(from, to, ' ').slice(0, 160));
      } else {
        setDraftAnchor('');
      }
    }
    setRightPanel((p) => (p === 'comments' ? 'none' : 'comments'));
  };

  const handleReplaceAll = () => {
    if (!editor || !findText) return;
    const html = editor.getHTML();
    const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const updated = html.replace(new RegExp(escaped, 'gi'), replaceText);
    editor.commands.setContent(updated);
  };

  const handleInsertLink = () => {
    if (!editor) return;
    setLinkDialogOpen(true);
  };

  const handleOpenInsertChart = () => {
    if (!editor || !canEdit) return;
    setChartModal({
      open: true,
      mode: 'insert',
      initial: DEFAULT_DOC_CHART_ATTRS,
      onSave: (attrs) => {
        editor.chain().focus().insertDocChart(attrs).run();
        showSnackbar({ message: 'Chart inserted into document.', tone: 'success' });
      },
    });
  };

  const applyLinkUrl = (url: string) => {
    if (!editor) return;
    const safe = sanitizeUrl(url);
    if (safe === '#') {
      showSnackbar({ message: 'Please enter a valid https:// or http:// URL.', tone: 'error' });
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: safe }).run();
    showSnackbar({ message: 'Link added.', tone: 'success' });
  };

  const handleInsertImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editor) return;
    if (file.size > 1.5 * 1024 * 1024) {
      showSnackbar({ message: 'Please choose an image smaller than 1.5 MB.', tone: 'error' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? sanitizeUrl(reader.result) : '#';
      if (src !== '#') {
        editor.chain().focus().setImage({ src, alt: file.name }).run();
      }
    };
    reader.readAsDataURL(file);
  };

  const handleImportDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editor) return;
    const sanitized = await importDocFile(file);
    editor.commands.setContent(sanitized);
  };

  const menus = useMemo<MenuDefinition[]>(
    () => [
      {
        label: t('menuFile'),
        items: [
          { label: t('document'), onClick: () => onNavigate('/docs') },
          { label: t('pageSetup'), onClick: openPageSetup, disabled: !canEdit, dividerBefore: true },
          { label: `${t('importBtn')} (.docx, .md, .html)...`, onClick: () => fileInputRef.current?.click(), disabled: !canEdit, dividerBefore: true },
          { label: 'Word (.docx)', onClick: () => editor && exportDocDocx(meta.title, editor.getHTML()), dividerBefore: true },
          { label: 'Plain text (.txt)', onClick: downloadPlainText },
          { label: 'Markdown (.md)', onClick: () => editor && exportDocMarkdown(meta.title, editor.getHTML()) },
          { label: 'HTML (.html)', onClick: () => editor && exportDocHtml(meta.title, editor.getHTML()) },
          { label: t('printPdf'), shortcut: 'Ctrl+P', onClick: () => window.print() },
          { label: t('versionHistory'), onClick: () => { setCompanionTool(null); setRightPanel('history'); }, dividerBefore: true },
        ],
      },
      {
        label: t('menuEdit'),
        items: [
          { label: t('undo'), shortcut: 'Ctrl+Z', onClick: () => editor?.chain().focus().undo().run(), disabled: !canEdit },
          { label: t('redo'), shortcut: 'Ctrl+Y', onClick: () => editor?.chain().focus().redo().run(), disabled: !canEdit },
          { label: t('cut'), shortcut: 'Ctrl+X', onClick: () => { editor?.chain().focus().run(); document.execCommand('cut'); }, disabled: !canEdit, dividerBefore: true },
          { label: t('copy'), shortcut: 'Ctrl+C', onClick: () => { editor?.chain().focus().run(); document.execCommand('copy'); } },
          { label: t('pasteWithoutFormatting'), shortcut: 'Ctrl+Shift+V', onClick: () => void pasteWithoutFormatting(), disabled: !canEdit },
          { label: t('selectAll'), shortcut: 'Ctrl+A', onClick: () => editor?.chain().focus().selectAll().run() },
          { label: t('findReplace'), shortcut: 'Ctrl+F', onClick: () => setFindOpen(true), dividerBefore: true },
        ],
      },
      {
        label: t('menuView'),
        items: [
          { label: `${t('docsOutline')}`, onClick: () => setShowOutline((v) => !v) },
          { label: t('docsRulerToggle'), onClick: () => setShowRuler((v) => !v) },
          { label: pagedMode ? t('docsPageless') : t('docsPaged'), onClick: () => setPagedMode((v) => !v) },
          { label: t('docsSuggest'), onClick: () => setSuggestionMode((v) => !v), disabled: !canEdit },
          { label: spellcheckEnabled ? t('disableSpellcheck') : t('enableSpellcheck'), onClick: () => setSpellcheckEnabled((v) => !v), dividerBefore: true },
          { label: t('fullScreen'), onClick: () => void toggleFullscreen() },
        ],
      },
      {
        label: t('menuInsert'),
        items: [
          { label: t('insertImage'), onClick: () => imageInputRef.current?.click(), disabled: !canEdit },
          { label: `${t('insertTable')} (3×3)`, onClick: () => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), disabled: !canEdit },
          { label: 'Chart (Recharts)', onClick: handleOpenInsertChart, disabled: !canEdit },
          { label: t('insertLink'), shortcut: 'Ctrl+K', onClick: handleInsertLink, disabled: !canEdit },
          { label: t('insertHorizontalLine'), onClick: () => editor?.chain().focus().setHorizontalRule().run(), disabled: !canEdit },
          { label: t('pageBreak'), onClick: () => editor?.chain().focus().insertContent({ type: 'docPageBreak' }).run(), disabled: !canEdit },
          { label: t('specialCharacters'), onClick: () => setSpecialCharactersOpen(true), disabled: !canEdit, dividerBefore: true },
          { label: t('addComment'), onClick: handleOpenComments, disabled: role === 'viewer' },
          {
            label: new Date().toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' }),
            dividerBefore: true,
            onClick: () =>
              editor
                ?.chain()
                .focus()
                .insertContent(`<span class="workdesk-chip">${new Date().toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })}</span> `)
                .run(),
            disabled: !canEdit,
          },
          {
            label: `@${user.name}`,
            onClick: () => editor?.chain().focus().insertContent(`<span class="workdesk-chip">@${user.name}</span> `).run(),
            disabled: !canEdit,
          },
        ],
      },
      {
        label: t('menuFormat'),
        items: [
          { label: 'Bold', shortcut: 'Ctrl+B', onClick: () => editor?.chain().focus().toggleBold().run(), disabled: !canEdit },
          { label: 'Italic', shortcut: 'Ctrl+I', onClick: () => editor?.chain().focus().toggleItalic().run(), disabled: !canEdit },
          { label: 'Underline', shortcut: 'Ctrl+U', onClick: () => editor?.chain().focus().toggleUnderline().run(), disabled: !canEdit },
          { label: 'Strikethrough', onClick: () => editor?.chain().focus().toggleStrike().run(), disabled: !canEdit },
          ...([1, 2, 3, 4, 5, 6] as const).map((level) => ({
            label: t('docsHeading1').replace('1', String(level)),
            onClick: () => editor?.chain().focus().toggleHeading({ level }).run(),
            disabled: !canEdit,
            dividerBefore: level === 1,
          })),
          { label: t('alignJustified'), onClick: () => editor?.chain().focus().setTextAlign('justify').run(), disabled: !canEdit, dividerBefore: true },
          { label: t('clearFormatting'), dividerBefore: true, onClick: () => editor?.chain().focus().unsetAllMarks().clearNodes().run(), disabled: !canEdit },
        ],
      },
      {
        label: t('menuTools'),
        items: [
          { label: t('docsWordCount'), onClick: () => setWordCountOpen(true) },
          { label: voiceTypingActive ? t('stopVoiceTyping') : t('voiceTyping'), onClick: toggleVoiceTyping, disabled: !canEdit, dividerBefore: true },
          { label: t('addComment'), onClick: handleOpenComments },
          { label: t('keyboardShortcuts'), onClick: () => setKeyboardShortcutsOpen(true), dividerBefore: true },
        ],
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, meta.title, showOutline, showRuler, pagedMode, suggestionMode, canEdit, role, user.name, locale, t, spellcheckEnabled, voiceTypingActive, pageSettings, rulerState]
  );

  const contextMenuItems = useMemo<ContextMenuItem[]>(
    () => [
      {
        label: t('cut'),
        shortcut: 'Ctrl+X',
        icon: <Scissors className="w-3.5 h-3.5" />,
        disabled: !canEdit,
        onClick: () => document.execCommand('cut'),
      },
      {
        label: t('copy'),
        shortcut: 'Ctrl+C',
        icon: <Copy className="w-3.5 h-3.5" />,
        onClick: () => document.execCommand('copy'),
      },
      {
        label: t('addComment'),
        shortcut: 'Ctrl+Alt+M',
        icon: <MessageSquarePlus className="w-3.5 h-3.5" />,
        dividerBefore: true,
        onClick: handleOpenComments,
      },
      {
        label: t('insertLink'),
        shortcut: 'Ctrl+K',
        icon: <Link2 className="w-3.5 h-3.5" />,
        disabled: !canEdit,
        onClick: handleInsertLink,
      },
      {
        label: `${t('insertTable')} (3×3)`,
        icon: <Table2 className="w-3.5 h-3.5" />,
        disabled: !canEdit,
        onClick: () => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
      },
      {
        label: 'Insert chart',
        icon: <BarChart3 className="w-3.5 h-3.5" />,
        disabled: !canEdit,
        onClick: handleOpenInsertChart,
      },
      {
        label: t('clearFormatting'),
        icon: <RemoveFormatting className="w-3.5 h-3.5" />,
        dividerBefore: true,
        disabled: !canEdit,
        onClick: () => editor?.chain().focus().unsetAllMarks().clearNodes().run(),
      },
      {
        label: t('docsWordCount'),
        onClick: () => setWordCountOpen(true),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, canEdit, t]
  );

  const toolbarBtn = (
    active: boolean,
    label: string,
    onClick: () => void,
    icon: React.ReactNode,
    disabled = !canEdit,
    testId?: string
  ) => (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`p-1.5 rounded-full transition-colors shrink-0 disabled:opacity-35 ${
        active ? 'bg-[#D3E3FD] text-[#0B57D0]' : 'text-[#444746] hover:bg-[#DCE4F0] hover:text-[#1F1F1F]'
      }`}
    >
      {icon}
    </button>
  );

  const toolbar = editor && (
    <div className="flex items-center gap-0.5 py-0.5">
      {toolbarBtn(false, t('undo'), () => editor.chain().focus().undo().run(), <Undo2 className="w-4 h-4" />)}
      {toolbarBtn(false, t('redo'), () => editor.chain().focus().redo().run(), <Redo2 className="w-4 h-4" />)}
      <div className="w-px h-5 bg-[#C4C7C5] mx-1.5 shrink-0" />

      {/* Expressive block style selector */}
      <ExpressiveSelect
        testId="docs-style-select"
        disabled={!canEdit}
        label="Text style"
        ariaLabel="Text style"
        accent="#0B57D0"
        accentTint="#D3E3FD"
        triggerClassName="bg-transparent hover:bg-[#DCE4F0] text-[#1F1F1F]"
        value={
          editor.isActive('heading', { level: 1 })
            ? 'h1'
            : editor.isActive('heading', { level: 2 })
              ? 'h2'
              : editor.isActive('heading', { level: 3 })
                ? 'h3'
                : editor.isActive('heading', { level: 4 })
                  ? 'h4'
                  : editor.isActive('heading', { level: 5 })
                    ? 'h5'
                    : editor.isActive('heading', { level: 6 })
                      ? 'h6'
                      : 'p'
        }
        onChange={(val) => {
          if (val === 'p') editor.chain().focus().setParagraph().run();
          else if (val === 'h1') editor.chain().focus().toggleHeading({ level: 1 }).run();
          else if (val === 'h2') editor.chain().focus().toggleHeading({ level: 2 }).run();
          else if (val === 'h3') editor.chain().focus().toggleHeading({ level: 3 }).run();
          else if (val === 'h4') editor.chain().focus().toggleHeading({ level: 4 }).run();
          else if (val === 'h5') editor.chain().focus().toggleHeading({ level: 5 }).run();
          else if (val === 'h6') editor.chain().focus().toggleHeading({ level: 6 }).run();
        }}
        options={[
          { value: 'p', label: t('docsNormalText') },
          { value: 'h1', label: t('docsHeading1'), stylePreview: { fontWeight: 700, fontSize: '14px' } },
          { value: 'h2', label: t('docsHeading2'), stylePreview: { fontWeight: 600, fontSize: '13px' } },
          { value: 'h3', label: t('docsHeading3'), stylePreview: { fontWeight: 600, fontSize: '12px' } },
          { value: 'h4', label: t('docsHeading1').replace('1', '4'), stylePreview: { fontWeight: 600, fontSize: '11px' } },
          { value: 'h5', label: t('docsHeading1').replace('1', '5'), stylePreview: { fontWeight: 500, fontSize: '11px' } },
          { value: 'h6', label: t('docsHeading1').replace('1', '6'), stylePreview: { fontWeight: 500, fontSize: '10px' } },
        ]}
      />

      <div className="hidden sm:block shrink-0">
        <ExpressiveSelect
          testId="docs-font-select"
          disabled={!canEdit}
          label="Font family"
          ariaLabel="Font family"
          accent="#0B57D0"
          accentTint="#D3E3FD"
          triggerClassName="bg-transparent hover:bg-[#DCE4F0] text-[#444746]"
          value={fontFamily}
          onChange={(val) => {
            setFontFamily(val);
            editor.chain().focus().setFontFamily(val).run();
          }}
          options={[
            { value: 'DM Sans', label: 'DM Sans', stylePreview: { fontFamily: 'DM Sans' } },
            { value: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans', stylePreview: { fontFamily: 'Plus Jakarta Sans' } },
            { value: 'Lora', label: 'Lora (Serif)', stylePreview: { fontFamily: 'Lora' } },
            { value: 'JetBrains Mono', label: 'JetBrains Mono', stylePreview: { fontFamily: 'JetBrains Mono' } },
          ]}
        />
      </div>

      <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" />
      {toolbarBtn(editor.isActive('bold'), 'Bold', () => editor.chain().focus().toggleBold().run(), <Bold className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('italic'), 'Italic', () => editor.chain().focus().toggleItalic().run(), <Italic className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('underline'), 'Underline', () => editor.chain().focus().toggleUnderline().run(), <UnderlineIcon className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('strike'), 'Strikethrough', () => editor.chain().focus().toggleStrike().run(), <Strikethrough className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('code'), 'Inline code', () => editor.chain().focus().toggleCode().run(), <Code className="w-4 h-4" />)}
      <ExpressiveColorPicker
        testId="docs-highlight-color"
        ariaLabel="Highlight color"
        label="Highlight color"
        disabled={!canEdit}
        value={highlightColor}
        defaultHex="#FEF08A"
        accent="#0B57D0"
        contrastAgainst="#1E293B"
        previewText="Aa"
        previewMode="background"
        isEmpty={!editor.isActive('highlight')}
        triggerIcon={<Highlighter className="w-3.5 h-3.5 text-[#1F1F1F]" />}
        onChange={(hex) => {
          setHighlightColor(hex);
          editor.chain().focus().setHighlight({ color: hex }).run();
        }}
        onClear={() => editor.chain().focus().unsetHighlight().run()}
        clearLabel="No highlight"
      />
      {toolbarBtn(editor.isActive('subscript'), 'Subscript', () => editor.chain().focus().toggleSubscript().run(), <SubIcon className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('superscript'), 'Superscript', () => editor.chain().focus().toggleSuperscript().run(), <SupIcon className="w-4 h-4" />)}

      <ExpressiveColorPicker
        testId="docs-text-color"
        ariaLabel="Text color"
        label="Text color"
        disabled={!canEdit}
        value={textColor}
        defaultHex="#1E293B"
        accent="#0B57D0"
        contrastAgainst={editor.isActive('highlight') ? highlightColor : '#FFFFFF'}
        previewText="Aa"
        onChange={(hex) => {
          setTextColor(hex);
          editor.chain().focus().setColor(hex).run();
        }}
      />

      <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" />
      {toolbarBtn(editor.isActive({ textAlign: 'left' }), 'Align left', () => editor.chain().focus().setTextAlign('left').run(), <AlignLeft className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive({ textAlign: 'center' }), 'Align center', () => editor.chain().focus().setTextAlign('center').run(), <AlignCenter className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive({ textAlign: 'right' }), 'Align right', () => editor.chain().focus().setTextAlign('right').run(), <AlignRight className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive({ textAlign: 'justify' }), t('alignJustified'), () => editor.chain().focus().setTextAlign('justify').run(), <AlignJustify className="w-4 h-4" />)}

      <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" />
      {toolbarBtn(editor.isActive('bulletList'), 'Bullet list', () => editor.chain().focus().toggleBulletList().run(), <List className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('orderedList'), 'Numbered list', () => editor.chain().focus().toggleOrderedList().run(), <ListOrdered className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('taskList'), 'Checklist', () => editor.chain().focus().toggleTaskList().run(), <CheckSquare className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('blockquote'), 'Quote', () => editor.chain().focus().toggleBlockquote().run(), <Quote className="w-4 h-4" />)}

      <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" />
      {toolbarBtn(false, 'Insert link', handleInsertLink, <Link2 className="w-4 h-4" />)}
      {toolbarBtn(false, 'Insert table', () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), <Table2 className="w-4 h-4" />)}
      {toolbarBtn(false, 'Insert chart (/chart)', handleOpenInsertChart, <BarChart3 className="w-4 h-4" />, !canEdit, 'docs-insert-chart')}
      {toolbarBtn(false, 'Insert image', () => imageInputRef.current?.click(), <ImageIcon className="w-4 h-4" />)}
      {toolbarBtn(false, 'Insert divider', () => editor.chain().focus().setHorizontalRule().run(), <Minus className="w-4 h-4" />)}
      {toolbarBtn(
        false,
        'Insert date chip',
        () =>
          editor
            .chain()
            .focus()
            .insertContent(` ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} `)
            .run(),
        <CalendarDays className="w-4 h-4" />
      )}
      {toolbarBtn(
        false,
        'Mention collaborator',
        () => editor.chain().focus().insertContent(` @${user.name} `).run(),
        <AtSign className="w-4 h-4" />
      )}

      <div className="w-px h-5 bg-[#C4C7C5] mx-1.5 shrink-0" />
      {toolbarBtn(showOutline, t('docsOutline'), () => setShowOutline((v) => !v), <ListTree className="w-4 h-4" />, false, 'docs-outline-toggle')}
      {toolbarBtn(showRuler, t('docsRulerToggle'), () => setShowRuler((v) => !v), <Ruler className="w-4 h-4" />, false)}
      {toolbarBtn(findOpen, t('findReplace'), () => setFindOpen((v) => !v), <Search className="w-4 h-4" />, false)}
      {toolbarBtn(
        suggestionMode,
        t('docsSuggest'),
        () => setSuggestionMode((v) => !v),
        <FilePenLine className="w-4 h-4" />
      )}
      {toolbarBtn(
        voiceTypingActive,
        voiceTypingActive ? t('stopVoiceTyping') : t('voiceTyping'),
        toggleVoiceTyping,
        voiceTypingActive ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />
      )}
    </div>
  );

  const openCommentsCount = threads.filter((t) => t.status === 'open').length;

  return (
    <EditorShell
      meta={meta}
      role={role}
      syncStatus={syncStatus}
      awarenessUsers={awarenessUsers}
      openCommentsCount={openCommentsCount}
      menus={menus}
      toolbar={toolbar}
      currentUser={user}
      companionTool={companionTool}
      onCompanionChange={(tool) => {
        if (tool) setRightPanel('none');
        setCompanionTool(tool);
      }}
      onBack={() => onNavigate('/docs')}
      onRename={onRename}
      onToggleStar={onToggleStar}
      onOpenComments={handleOpenComments}
      onOpenHistory={() => {
        setCompanionTool(null);
        setRightPanel((p) => (p === 'history' ? 'none' : 'history'));
      }}
      onOpenShare={() => setShareOpen(true)}
      onToggleOffline={onToggleOffline}
    >
      <input ref={fileInputRef} type="file" accept=".docx,.md,.markdown,.html,.htm,.txt" onChange={handleImportDoc} className="hidden" />
      <input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handleInsertImageFile} className="hidden" />

      {/* Auto-updating Document Outline Sidebar (desktop docked + mobile bottom sheet) */}
      <DocOutlineSidebar
        open={showOutline}
        title={t('docsOutline')}
        emptyText={t('docsNoHeadings')}
        headings={headings}
        activePos={activeHeadingPos}
        onJump={handleJumpToHeading}
        onClose={() => setShowOutline(false)}
      />

      {/* Document Canvas Well with Horizontal Ruler */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#F1F3F4] relative overflow-hidden">
        {showRuler && (
          <div className="hidden md:block">
            <DocsRuler
              pageWidthPx={pageWidthPx}
              state={rulerState}
              editable={canEdit}
              onChange={commitRuler}
              onGuideChange={setRulerGuideX}
            />
          </div>
        )}

        <div ref={canvasScrollRef} className="flex-1 min-h-0 overflow-y-auto thin-scrollbar relative">
          {suggestionMode && (
            <div className="no-print sticky top-0 z-10 bg-[#E6F4EA] border-b border-[#CEEAD6] px-4 py-1.5 flex items-center justify-between text-xs text-[#0D5524]">
              <span>{t('docsSuggest')} — highlight text &amp; add comments for review.</span>
              <button type="button" onClick={() => setSuggestionMode(false)} className="font-semibold underline">
                OK
              </button>
            </div>
          )}

          {findOpen && (
            <div className="no-print sticky top-0 z-10 bg-white border-b border-[#E1E3E1] px-4 py-2 flex flex-wrap items-center gap-2 shadow-sm">
              <input
                type="text"
                value={findText}
                onChange={(e) => setFindText(e.target.value)}
                placeholder={t('findReplace')}
                aria-label="Find text"
                className="text-xs px-3 py-1.5 border border-[#C4C7C5] rounded-full w-44 outline-none focus:border-[#0B57D0]"
              />
              <input
                type="text"
                value={replaceText}
                onChange={(e) => setReplaceText(e.target.value)}
                placeholder="→"
                aria-label="Replace with"
                className="text-xs px-3 py-1.5 border border-[#C4C7C5] rounded-full w-44 outline-none focus:border-[#0B57D0]"
              />
              <button
                type="button"
                onClick={handleReplaceAll}
                disabled={!canEdit || !findText}
                className="px-3.5 py-1.5 text-xs font-medium bg-[#0B57D0] text-white rounded-full hover:bg-[#0842A0] disabled:opacity-40"
              >
                OK
              </button>
              <button
                type="button"
                onClick={() => setFindOpen(false)}
                aria-label="Close find bar"
                className="p-1.5 rounded-full text-[#5F6368] hover:bg-[#EDF2FA] ml-auto"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div
            className="mx-auto py-6 sm:py-8 px-3 sm:px-6 flex justify-center"
            onContextMenu={(e) => {
              e.preventDefault();
              setCtxMenu({ open: true, x: e.clientX, y: e.clientY });
            }}
          >
            <div
              data-testid="docs-paper"
              data-orientation={pageSettings.orientation}
              style={{
                width: pagedMode ? `${pageWidthPx}px` : '100%',
                maxWidth: `${pageWidthPx}px`,
                paddingLeft: `${rulerState.leftIndentPx}px`,
                paddingRight: `${rulerState.rightIndentPx}px`,
                paddingTop: `${pageSettings.topMarginPx}px`,
                paddingBottom: `${pageSettings.bottomMarginPx}px`,
                backgroundColor: pageSettings.pageColor,
                minHeight: pagedMode
                  ? pageSettings.orientation === 'landscape' ? '816px' : '1056px'
                  : '820px',
                '--page-margin-top': `${pageSettings.topMarginPx}px`,
                '--page-margin-bottom': `${pageSettings.bottomMarginPx}px`,
                '--page-margin-left': `${rulerState.leftIndentPx}px`,
                '--page-margin-right': `${rulerState.rightIndentPx}px`,
                textIndent: `${rulerState.firstLineIndentPx}px`,
              } as React.CSSProperties}
              className={`relative print-only-page workdesk-doc border border-[#DADCE0] shadow-[0_1px_3px_rgba(60,64,67,0.12)] ${
                pagedMode ? 'rounded-[2px]' : 'rounded-xl'
              }`}
            >
              {/* Live vertical guide line while dragging ruler handle */}
              {rulerGuideX !== null && (
                <div
                  style={{ left: rulerGuideX }}
                  className="absolute top-0 bottom-0 w-px border-l border-dashed border-[#0B57D0] pointer-events-none z-20"
                />
              )}
              <EditorContent editor={editor} />
            </div>
          </div>
        </div>

        {/* Real-time Status Bar (top-docked on mobile to stay clear of MobileFloatingToolbar, bottom-docked on tablet/desktop) */}
        <footer
          data-testid="docs-status-bar"
          className="no-print order-first md:order-last shrink-0 h-8 md:h-9 px-3 sm:px-5 bg-[#F8FAFD] border-b md:border-b-0 md:border-t border-[#E1E3E1] flex items-center justify-between gap-3 text-[12px] text-[#444746] tabular-nums"
        >
          <button
            type="button"
            onClick={() => setWordCountOpen(true)}
            data-testid="docs-status-stats-btn"
            title="Open document statistics"
            className="flex items-center gap-2.5 sm:gap-3.5 px-2 py-1 -ml-2 rounded-lg hover:bg-[#E8EEF6] transition-colors whitespace-nowrap min-w-0 overflow-hidden"
          >
            <span className="font-medium text-[#1F1F1F]">
              {selectionStats.words > 0
                ? `${selectionStats.words.toLocaleString()} of ${stats.words.toLocaleString()} words`
                : `${stats.words.toLocaleString()} ${stats.words === 1 ? 'word' : 'words'}`}
            </span>
            <span className="text-[#C4C7C5]" aria-hidden="true">·</span>
            <span className="inline">
              {selectionStats.chars > 0
                ? `${selectionStats.chars.toLocaleString()} of ${stats.chars.toLocaleString()} chars`
                : `${stats.chars.toLocaleString()} chars`}
            </span>
            <span className="hidden sm:inline text-[#C4C7C5]" aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-[#444746]">
              <Clock className="w-3.5 h-3.5 text-[#5F6368] shrink-0" />
              <span>{stats.readingTimeLabel}</span>
            </span>
            {stats.charts > 0 && (
              <>
                <span className="text-[#C4C7C5]" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-[#0B57D0] font-medium">
                  <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                  <span>{stats.charts} {stats.charts === 1 ? 'chart' : 'charts'}</span>
                </span>
              </>
            )}
          </button>

          <div className="hidden sm:flex items-center gap-3 text-[11px] text-[#5F6368] whitespace-nowrap shrink-0">
            {stats.headings > 0 && (
              <span>{stats.headings} {stats.headings === 1 ? 'heading' : 'headings'}</span>
            )}
            {canEdit && (
              <span className="hidden lg:inline">
                Type <span className="font-mono text-[#1F1F1F]">/chart</span> to insert a chart
              </span>
            )}
          </div>
        </footer>
      </div>

      {/* Floating Selection Quick-Action Bubble Bar */}
      {selectionBubble && editor && (
        <div
          style={{ left: selectionBubble.x, top: selectionBubble.y, transform: 'translateX(-50%)' }}
          onMouseDown={(e) => e.preventDefault()}
          className="no-print fixed z-40 flex items-center gap-0.5 px-1.5 py-1 bg-white border border-[#E1E3E1] rounded-full shadow-[0_4px_14px_rgba(31,31,31,0.16)] animate-[fadeIn_90ms_ease-out]"
        >
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={`p-1.5 rounded-full ${editor.isActive('bold') ? 'bg-[#D3E3FD] text-[#0B57D0]' : 'text-[#444746] hover:bg-[#EDF2FA]'}`}
            aria-label="Bold"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={`p-1.5 rounded-full ${editor.isActive('italic') ? 'bg-[#D3E3FD] text-[#0B57D0]' : 'text-[#444746] hover:bg-[#EDF2FA]'}`}
            aria-label="Italic"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleHighlight({ color: highlightColor }).run()}
            className={`p-1.5 rounded-full ${editor.isActive('highlight') ? 'text-[#1F1F1F]' : 'text-[#444746] hover:bg-[#EDF2FA]'}`}
            style={editor.isActive('highlight') ? { backgroundColor: highlightColor } : undefined}
            aria-label={t('docsHighlight')}
          >
            <Highlighter className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleInsertLink}
            className="p-1.5 rounded-full text-[#444746] hover:bg-[#EDF2FA]"
            aria-label={t('insertLink')}
          >
            <Link2 className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-4 bg-[#E1E3E1] mx-0.5" />
          <button
            type="button"
            onClick={() => {
              setSelectionBubble(null);
              handleOpenComments();
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium text-[#0B57D0] hover:bg-[#D3E3FD]/60"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>{t('docsCommentBubble')}</span>
          </button>
        </div>
      )}

      <ContextMenu
        open={ctxMenu.open}
        x={ctxMenu.x}
        y={ctxMenu.y}
        items={contextMenuItems}
        onClose={() => setCtxMenu((prev) => ({ ...prev, open: false }))}
      />

      {/* Right Side Panels */}
      {rightPanel === 'comments' && (
        <CommentsPanel
          threads={threads}
          role={role}
          user={user}
          draftAnchor={draftAnchor}
          onClose={() => setRightPanel('none')}
          onCreate={onCreateComment}
          onReply={onReplyComment}
          onToggleStatus={onToggleCommentStatus}
        />
      )}
      {rightPanel === 'history' && (
        <VersionHistoryPanel
          versions={versions}
          role={role}
          onClose={() => setRightPanel('none')}
          onSaveNamed={onSaveNamedVersion}
          onRestore={onRestoreVersion}
          onPreview={onPreviewVersion}
        />
      )}

      {shareOpen && (
        <ShareDialog
          meta={meta}
          currentRole={role}
          onClose={() => setShareOpen(false)}
          onSavePermissions={onSavePermissions}
          onSwitchPreviewRole={setRole}
        />
      )}

      {wordCountOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="docs-stats-title"
          data-testid="docs-stats-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1F1F]/40 backdrop-blur-[2px] p-4 animate-m3-scrim"
          onClick={() => setWordCountOpen(false)}
        >
          <div
            className="bg-white rounded-[28px] border border-[#E1E3E1] shadow-[0_12px_40px_rgba(15,23,42,0.22)] w-full max-w-sm p-6 space-y-4 animate-m3-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="docs-stats-title" className="font-display text-lg font-semibold text-[#1F1F1F]">
                Document statistics
              </h2>
              <button
                type="button"
                onClick={() => setWordCountOpen(false)}
                aria-label="Close statistics"
                className="p-1.5 rounded-full text-[#444746] hover:bg-[#EDF2FA]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <dl className="divide-y divide-[#EDF0F4] text-sm">
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#5F6368]">Words</dt>
                <dd className="font-mono tabular-nums font-semibold text-[#1F1F1F]">{stats.words.toLocaleString()}</dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#5F6368]">Characters</dt>
                <dd className="font-mono tabular-nums font-semibold text-[#1F1F1F]">{stats.chars.toLocaleString()}</dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#5F6368]">Characters (no spaces)</dt>
                <dd className="font-mono tabular-nums font-semibold text-[#1F1F1F]">{stats.charsNoSpaces.toLocaleString()}</dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#5F6368]">Paragraphs</dt>
                <dd className="font-mono tabular-nums font-semibold text-[#1F1F1F]">{stats.paragraphs.toLocaleString()}</dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#5F6368]">Headings</dt>
                <dd className="font-mono tabular-nums font-semibold text-[#1F1F1F]">{stats.headings.toLocaleString()}</dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#5F6368]">Charts</dt>
                <dd className="font-mono tabular-nums font-semibold text-[#1F1F1F]">{stats.charts.toLocaleString()}</dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#5F6368]">Reading time (~{WORDS_PER_MINUTE} WPM)</dt>
                <dd className="font-medium tabular-nums text-[#0B57D0]">{stats.readingTimeLabel}</dd>
              </div>
            </dl>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setWordCountOpen(false)}
                className="min-h-[40px] px-5 text-sm font-medium bg-[#0B57D0] text-white rounded-full hover:bg-[#0842A0] transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {pageSetupOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="docs-page-setup-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1F1F]/40 backdrop-blur-[2px] p-4"
          onClick={() => setPageSetupOpen(false)}
        >
          <div
            className="w-full max-w-md space-y-5 rounded-[28px] border border-[#E1E3E1] bg-white p-6 shadow-[0_12px_40px_rgba(15,23,42,0.22)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="docs-page-setup-title" className="font-display text-lg font-semibold text-[#1F1F1F]">
                {t('pageSetup')}
              </h2>
              <button
                type="button"
                onClick={() => setPageSetupOpen(false)}
                aria-label={t('closePanel')}
                className="rounded-full p-1.5 text-[#444746] hover:bg-[#EDF2FA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="block space-y-1.5 text-sm font-medium text-[#444746]">
              <span>{t('pageOrientation')}</span>
              <select
                value={pageSetupDraft.orientation}
                onChange={(e) => setPageSetupDraft((draft) => ({
                  ...draft,
                  orientation: e.target.value === 'landscape' ? 'landscape' : 'portrait',
                }))}
                className="w-full rounded-xl border border-[#C4C7C5] bg-white px-3 py-2 text-sm text-[#1F1F1F]"
              >
                <option value="portrait">{t('pagePortrait')}</option>
                <option value="landscape">{t('pageLandscape')}</option>
              </select>
            </label>
            <label className="flex items-center justify-between gap-4 text-sm font-medium text-[#444746]">
              <span>{t('pageColor')}</span>
              <input
                type="color"
                value={pageSetupDraft.pageColor}
                onChange={(e) => setPageSetupDraft((draft) => ({ ...draft, pageColor: e.target.value }))}
                aria-label={t('pageColor')}
                className="h-9 w-14 cursor-pointer rounded-lg border border-[#C4C7C5] bg-white p-1"
              />
            </label>
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium text-[#444746]">{t('pageMargins')}</legend>
              <div className="grid grid-cols-2 gap-3">
                {([
                  ['topMarginPx', t('pageMarginTop')],
                  ['bottomMarginPx', t('pageMarginBottom')],
                  ['leftMarginPx', t('pageMarginLeft')],
                  ['rightMarginPx', t('pageMarginRight')],
                ] as const).map(([field, label]) => (
                  <label key={field} className="space-y-1 text-xs text-[#5F6368]">
                    <span>{label}</span>
                    <input
                      type="number"
                      min="0.6"
                      max="19"
                      step="0.1"
                      value={(pageSetupDraft[field] / 37.8).toFixed(1)}
                      onChange={(e) => {
                        const cm = Number.parseFloat(e.target.value);
                        if (!Number.isNaN(cm)) {
                          setPageSetupDraft((draft) => ({ ...draft, [field]: cm * 37.8 }));
                        }
                      }}
                      className="w-full rounded-xl border border-[#C4C7C5] px-3 py-2 text-sm text-[#1F1F1F]"
                    />
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPageSetupOpen(false)}
                className="min-h-10 rounded-full px-4 text-sm font-medium text-[#444746] hover:bg-[#EDF2FA]"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                onClick={savePageSetup}
                className="min-h-10 rounded-full bg-[#0B57D0] px-5 text-sm font-medium text-white hover:bg-[#0842A0]"
              >
                {t('savePageSetup')}
              </button>
            </div>
          </div>
        </div>
      )}

      {specialCharactersOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('specialCharacters')}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1F1F]/40 p-4"
          onClick={() => setSpecialCharactersOpen(false)}
        >
          <div
            className="w-full max-w-sm space-y-4 rounded-[28px] border border-[#E1E3E1] bg-white p-6 shadow-[0_12px_40px_rgba(15,23,42,0.22)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-[#1F1F1F]">{t('specialCharacters')}</h2>
              <button
                type="button"
                onClick={() => setSpecialCharactersOpen(false)}
                aria-label={t('closePanel')}
                className="rounded-full p-1.5 text-[#444746] hover:bg-[#EDF2FA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {specialCharacters.map((character) => (
                <button
                  type="button"
                  key={character}
                  aria-label={character}
                  onClick={() => {
                    editor?.chain().focus().insertContent(character).run();
                    setSpecialCharactersOpen(false);
                  }}
                  className="h-11 rounded-xl border border-[#E1E3E1] text-lg text-[#1F1F1F] hover:border-[#0B57D0] hover:bg-[#E8F0FE]"
                >
                  {character}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {keyboardShortcutsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="docs-shortcuts-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1F1F]/40 p-4"
          onClick={() => setKeyboardShortcutsOpen(false)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-[28px] border border-[#E1E3E1] bg-white p-6 shadow-[0_12px_40px_rgba(15,23,42,0.22)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="docs-shortcuts-title" className="font-display text-lg font-semibold text-[#1F1F1F]">
                {t('keyboardShortcuts')}
              </h2>
              <button
                type="button"
                onClick={() => setKeyboardShortcutsOpen(false)}
                aria-label={t('closePanel')}
                className="rounded-full p-1.5 text-[#444746] hover:bg-[#EDF2FA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="divide-y divide-[#EDF0F4] text-sm">
              {[
                ['Ctrl + B', 'Bold'],
                ['Ctrl + I', 'Italic'],
                ['Ctrl + U', 'Underline'],
                ['Ctrl + K', t('insertLink')],
                ['Ctrl + F', t('findReplace')],
                ['Ctrl + Shift + V', t('pasteWithoutFormatting')],
                ['Alt + / or Alt + Shift + Z', t('toolFinder')],
              ].map(([shortcut, action]) => (
                <div key={shortcut} className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[#5F6368]">{action}</dt>
                  <dd className="rounded-md bg-[#F1F3F4] px-2 py-1 font-mono text-xs text-[#202124]">{shortcut}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}

      <DocChartModal
        open={chartModal.open}
        mode={chartModal.mode}
        initial={chartModal.initial}
        onClose={() => setChartModal((prev) => ({ ...prev, open: false }))}
        onSave={chartModal.onSave}
      />

      <LinkInputDialog
        open={linkDialogOpen}
        onClose={() => setLinkDialogOpen(false)}
        onSubmit={applyLinkUrl}
        accent="#0B57D0"
      />

      {editor && (
        <MobileFloatingToolbar
          accent="#0B57D0"
          accentTint="#D3E3FD"
          actions={[
            { id: 'bold', label: 'Bold', icon: <Bold className="w-4 h-4" />, active: editor.isActive('bold'), disabled: !canEdit, onClick: () => editor.chain().focus().toggleBold().run() },
            { id: 'italic', label: 'Italic', icon: <Italic className="w-4 h-4" />, active: editor.isActive('italic'), disabled: !canEdit, onClick: () => editor.chain().focus().toggleItalic().run() },
            { id: 'underline', label: 'Underline', icon: <UnderlineIcon className="w-4 h-4" />, active: editor.isActive('underline'), disabled: !canEdit, onClick: () => editor.chain().focus().toggleUnderline().run() },
            { id: 'list', label: 'Bullet list', icon: <List className="w-4 h-4" />, active: editor.isActive('bulletList'), disabled: !canEdit, onClick: () => editor.chain().focus().toggleBulletList().run() },
            { id: 'link', label: 'Insert link', icon: <Link2 className="w-4 h-4" />, disabled: !canEdit, onClick: handleInsertLink },
          ]}
          primaryAction={{
            id: 'comment',
            label: t('addComment'),
            icon: <MessageSquarePlus className="w-5 h-5" />,
            onClick: handleOpenComments,
          }}
        />
      )}
    </EditorShell>
  );
}
