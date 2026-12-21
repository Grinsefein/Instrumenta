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
  const [showOutline, setShowOutline] = useState(true);
  const [showRuler, setShowRuler] = useState(true);
  const [pagedMode, setPagedMode] = useState(true);
  const [suggestionMode, setSuggestionMode] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [wordCountOpen, setWordCountOpen] = useState(false);
  const [draftAnchor, setDraftAnchor] = useState('');
  const [textColor, setTextColor] = useState('#1E293B');
  const [highlightColor, setHighlightColor] = useState('#FEF08A');
  const [fontFamily, setFontFamily] = useState('DM Sans');
  const [headings, setHeadings] = useState<{ level: number; text: string; pos: number }[]>([]);
  const [stats, setStats] = useState({ words: 0, chars: 0 });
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
  const pageWidthPx = pagedMode ? 816 : 900;

  // Sync ruler margins & tab stops via Yjs meta map
  useEffect(() => {
    const metaMap = session.doc.getMap<unknown>('meta');
    const readRuler = () => {
      const left = typeof metaMap.get('leftIndentPx') === 'number' ? (metaMap.get('leftIndentPx') as number) : 64;
      const right = typeof metaMap.get('rightIndentPx') === 'number' ? (metaMap.get('rightIndentPx') as number) : 64;
      const first = typeof metaMap.get('firstLineIndentPx') === 'number' ? (metaMap.get('firstLineIndentPx') as number) : 0;
      const tabs = Array.isArray(metaMap.get('tabStopsPx')) ? (metaMap.get('tabStopsPx') as number[]) : [];
      setRulerState({ leftIndentPx: left, rightIndentPx: right, firstLineIndentPx: first, tabStopsPx: tabs });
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

  const editor = useEditor(
    {
      editable: canEdit,
      extensions: [
        StarterKit.configure({
          undoRedo: false,
          link: false,
          underline: false,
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
        Placeholder.configure({ placeholder: 'Start writing, or use the toolbar to add headings, tables, and checklists...' }),
        Collaboration.configure({ document: session.doc }),
        CollaborationCaret.configure({
          provider: session.provider,
          user: { id: user.id, email: user.email, name: user.name, color: user.color },
        }),
      ],
      onUpdate: ({ editor: ed }) => {
        const text = ed.getText();
        const words = text.trim() ? text.trim().split(/\s+/).length : 0;
        const list: { level: number; text: string; pos: number }[] = [];
        ed.state.doc.descendants((node, pos) => {
          if (node.type.name === 'heading') {
            list.push({ level: node.attrs.level as number, text: node.textContent || 'Untitled section', pos });
          }
        });
        queueMicrotask(() => {
          setStats({ words, chars: text.length });
          setHeadings(list);
        });
      },
      onSelectionUpdate: ({ editor: ed }) => {
        const { from, to } = ed.state.selection;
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

  // Sync editable state with Drive role
  useEffect(() => {
    if (editor) {
      editor.setEditable(canEdit);
    }
  }, [editor, canEdit]);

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
      setStats({ words: text.trim() ? text.trim().split(/\s+/).length : 0, chars: text.length });
      const list: { level: number; text: string; pos: number }[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'heading') {
          list.push({ level: node.attrs.level as number, text: node.textContent || 'Untitled section', pos });
        }
      });
      setHeadings(list);
    };

    const onSync = () => setTimeout(tryHydrate, 60);
    session.provider.on('sync', onSync);
    const timer = setTimeout(tryHydrate, 250);
    return () => {
      session.provider.off('sync', onSync);
      clearTimeout(timer);
    };
  }, [editor, session, docId]);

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
          { label: `${t('importBtn')} (.docx, .md, .html)...`, onClick: () => fileInputRef.current?.click(), disabled: !canEdit, dividerBefore: true },
          { label: 'Word (.docx)', onClick: () => editor && exportDocDocx(meta.title, editor.getHTML()), dividerBefore: true },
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
        ],
      },
      {
        label: t('menuInsert'),
        items: [
          { label: t('insertImage'), onClick: () => imageInputRef.current?.click(), disabled: !canEdit },
          { label: `${t('insertTable')} (3×3)`, onClick: () => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), disabled: !canEdit },
          { label: t('insertLink'), shortcut: 'Ctrl+K', onClick: handleInsertLink, disabled: !canEdit },
          { label: t('pageBreak'), onClick: () => editor?.chain().focus().setHorizontalRule().run(), disabled: !canEdit },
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
          { label: t('clearFormatting'), dividerBefore: true, onClick: () => editor?.chain().focus().unsetAllMarks().clearNodes().run(), disabled: !canEdit },
        ],
      },
      {
        label: t('menuTools'),
        items: [
          { label: t('docsWordCount'), onClick: () => setWordCountOpen(true) },
          { label: t('addComment'), onClick: handleOpenComments },
        ],
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, meta.title, showOutline, showRuler, pagedMode, suggestionMode, canEdit, user.name, locale, t]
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
    disabled = !canEdit
  ) => (
    <button
      type="button"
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
                : 'p'
        }
        onChange={(val) => {
          if (val === 'p') editor.chain().focus().setParagraph().run();
          else if (val === 'h1') editor.chain().focus().toggleHeading({ level: 1 }).run();
          else if (val === 'h2') editor.chain().focus().toggleHeading({ level: 2 }).run();
          else if (val === 'h3') editor.chain().focus().toggleHeading({ level: 3 }).run();
        }}
        options={[
          { value: 'p', label: t('docsNormalText') },
          { value: 'h1', label: t('docsHeading1'), stylePreview: { fontWeight: 700, fontSize: '14px' } },
          { value: 'h2', label: t('docsHeading2'), stylePreview: { fontWeight: 600, fontSize: '13px' } },
          { value: 'h3', label: t('docsHeading3'), stylePreview: { fontWeight: 600, fontSize: '12px' } },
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

      <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" />
      {toolbarBtn(editor.isActive('bulletList'), 'Bullet list', () => editor.chain().focus().toggleBulletList().run(), <List className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('orderedList'), 'Numbered list', () => editor.chain().focus().toggleOrderedList().run(), <ListOrdered className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('taskList'), 'Checklist', () => editor.chain().focus().toggleTaskList().run(), <CheckSquare className="w-4 h-4" />)}
      {toolbarBtn(editor.isActive('blockquote'), 'Quote', () => editor.chain().focus().toggleBlockquote().run(), <Quote className="w-4 h-4" />)}

      <div className="w-px h-5 bg-slate-200 mx-1 shrink-0" />
      {toolbarBtn(false, 'Insert link', handleInsertLink, <Link2 className="w-4 h-4" />)}
      {toolbarBtn(false, 'Insert table', () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), <Table2 className="w-4 h-4" />)}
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
      {toolbarBtn(showOutline, t('docsOutline'), () => setShowOutline((v) => !v), <ListTree className="w-4 h-4" />, false)}
      {toolbarBtn(showRuler, t('docsRulerToggle'), () => setShowRuler((v) => !v), <Ruler className="w-4 h-4" />, false)}
      {toolbarBtn(findOpen, t('findReplace'), () => setFindOpen((v) => !v), <Search className="w-4 h-4" />, false)}
      {toolbarBtn(
        suggestionMode,
        t('docsSuggest'),
        () => setSuggestionMode((v) => !v),
        <FilePenLine className="w-4 h-4" />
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

      {/* Left Outline Panel */}
      {showOutline && (
        <aside className="no-print hidden lg:flex flex-col w-56 shrink-0 bg-[#F8FAFD] border-r border-[#E1E3E1] p-4 overflow-y-auto thin-scrollbar">
          <div className="text-xs font-semibold text-[#444746] mb-3">{t('docsOutline')}</div>
          {headings.length === 0 ? (
            <p className="text-xs text-[#5F6368]">{t('docsNoHeadings')}</p>
          ) : (
            <nav className="space-y-1">
              {headings.map((h, i) => (
                <button
                  key={`${h.pos}-${i}`}
                  type="button"
                  onClick={() => editor?.chain().focus(h.pos + 1).scrollIntoView().run()}
                  style={{ paddingLeft: `${Math.max(0, h.level - 1) * 12}px` }}
                  className="block w-full text-left text-[13px] text-[#444746] hover:text-[#0B57D0] py-1 truncate transition-colors"
                >
                  {h.text}
                </button>
              ))}
            </nav>
          )}
          <div className="mt-auto pt-6 text-[11px] text-[#5F6368] tabular-nums">
            {stats.words.toLocaleString()} {t('docsWordCount')} · {stats.chars.toLocaleString()} {t('docsChars')}
          </div>
        </aside>
      )}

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

        <div className="flex-1 min-h-0 overflow-y-auto thin-scrollbar relative">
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
              style={{
                width: pagedMode ? `${pageWidthPx}px` : '100%',
                maxWidth: `${pageWidthPx}px`,
                paddingLeft: `${rulerState.leftIndentPx}px`,
                paddingRight: `${rulerState.rightIndentPx}px`,
                textIndent: `${rulerState.firstLineIndentPx}px`,
              }}
              className={`relative print-only-page workdesk-doc bg-white border border-[#DADCE0] shadow-[0_1px_3px_rgba(60,64,67,0.12)] py-10 sm:py-14 ${
                pagedMode ? 'min-h-[1056px] rounded-[2px]' : 'min-h-[820px] rounded-xl'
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          onClick={() => setWordCountOpen(false)}
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-xs p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-display text-base font-semibold text-slate-900">Word count</h2>
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="py-2 flex justify-between"><dt className="text-slate-500">Words</dt><dd className="font-mono tabular-nums font-semibold">{stats.words.toLocaleString()}</dd></div>
              <div className="py-2 flex justify-between"><dt className="text-slate-500">Characters</dt><dd className="font-mono tabular-nums font-semibold">{stats.chars.toLocaleString()}</dd></div>
              <div className="py-2 flex justify-between"><dt className="text-slate-500">Headings</dt><dd className="font-mono tabular-nums font-semibold">{headings.length}</dd></div>
            </dl>
            <div className="flex justify-end pt-1">
              <button type="button" onClick={() => setWordCountOpen(false)} className="px-4 py-1.5 text-sm font-medium bg-[#0B57D0] text-white rounded-full">
                OK
              </button>
            </div>
          </div>
        </div>
      )}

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
