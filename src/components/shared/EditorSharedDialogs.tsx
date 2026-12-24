import { useState, useEffect } from 'react';
import {
  Check,
  Copy,
  Globe,
  Info,
  Keyboard,
  Mail,
  ShieldCheck,
  Tag,
  Trash2,
} from 'lucide-react';
import type { DocKind, DocMeta, DocRole } from '../../lib/types';
import { useI18n } from '../../lib/i18n';
import { formatShortcut, type SharedDialogKind } from '../../lib/actions/actionRegistry';
import { apiFetch } from '../../lib/auth';
import { ModalFrame } from './ModalFrame';

interface EditorSharedDialogsProps {
  active: SharedDialogKind;
  meta: DocMeta;
  role: DocRole;
  accent: string;
  onClose: () => void;
  onRestoreFocus?: () => void;
  onNavigateDoc?: (path: string) => void;
  onUpdateMeta?: (updated: DocMeta) => void;
  onSaveNamedVersion?: (name: string) => Promise<void>;
  onTrashConfirmed?: () => Promise<void>;
  onNotify?: (msg: string) => void;
}

export async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export function getCanonicalDocUrl(kind: DocKind, id: string): string {
  const seg = kind === 'sheet' ? 'sheets' : kind === 'slide' ? 'slides' : kind === 'form' ? 'forms' : 'docs';
  return `${window.location.origin}/${seg}/${encodeURIComponent(id)}`;
}

const SHORTCUT_MAP: Record<DocKind, { title: string; items: [string, string][] }[]> = {
  doc: [
    {
      title: 'File & Navigation',
      items: [
        ['Search the menus', 'Mod+K'],
        ['Search the menus (alt)', 'Alt+/'],
        ['Open / Import', 'Mod+O'],
        ['Print / Save PDF', 'Mod+P'],
        ['Version history', 'Mod+Alt+Shift+H'],
        ['Keyboard shortcuts', 'Mod+/'],
      ],
    },
    {
      title: 'Editing & Formatting',
      items: [
        ['Undo / Redo', 'Mod+Z'],
        ['Paste without formatting', 'Mod+Shift+V'],
        ['Find and replace', 'Mod+H'],
        ['Bold', 'Mod+B'],
        ['Italic', 'Mod+I'],
        ['Underline', 'Mod+U'],
        ['Clear formatting', 'Mod+\\'],
        ['Add comment', 'Mod+Alt+M'],
      ],
    },
  ],
  sheet: [
    {
      title: 'Navigation & Editing',
      items: [
        ['Search the menus', 'Mod+K'],
        ['Search the menus (alt)', 'Alt+/'],
        ['Undo / Redo', 'Mod+Z'],
        ['Paste values only', 'Mod+Shift+V'],
        ['Find and replace', 'Mod+H'],
        ['Print / Save PDF', 'Mod+P'],
      ],
    },
    {
      title: 'Formatting & Structure',
      items: [
        ['Bold', 'Mod+B'],
        ['Italic', 'Mod+I'],
        ['Clear formatting', 'Mod+\\'],
        ['Insert new sheet', 'Shift+F11'],
        ['Add comment', 'Mod+Alt+M'],
      ],
    },
  ],
  slide: [
    {
      title: 'Presentation & Slides',
      items: [
        ['Search the menus', 'Mod+K'],
        ['Search the menus (alt)', 'Alt+/'],
        ['New slide', 'Mod+M'],
        ['Duplicate', 'Mod+D'],
        ['Start slideshow', 'Mod+F5'],
        ['Grid view', 'Mod+Alt+1'],
      ],
    },
    {
      title: 'Editing & Canvas',
      items: [
        ['Undo / Redo', 'Mod+Z'],
        ['Find and replace', 'Mod+H'],
        ['Clear formatting', 'Mod+\\'],
        ['Add comment', 'Mod+Alt+M'],
        ['Print / Save PDF', 'Mod+P'],
      ],
    },
  ],
  form: [
    {
      title: 'Forms',
      items: [
        ['Search the menus', 'Mod+K'],
        ['Undo / Redo', 'Mod+Z'],
      ],
    },
  ],
};

export function EditorSharedDialogs({
  active,
  meta,
  role,
  accent,
  onClose,
  onRestoreFocus,
  onNavigateDoc,
  onUpdateMeta,
  onSaveNamedVersion,
  onTrashConfirmed,
  onNotify,
}: EditorSharedDialogsProps) {
  const { t } = useI18n();
  const [copyTitle, setCopyTitle] = useState(`Copy of ${meta.title}`);
  const [copyComments, setCopyComments] = useState(false);
  const [copying, setCopying] = useState(false);
  const [versionName, setVersionName] = useState('');
  const [savingVersion, setSavingVersion] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [savingSecurity, setSavingSecurity] = useState(false);
  const [emailTo, setEmailTo] = useState('');
  const [emailNote, setEmailNote] = useState(`Here is the link to "${meta.title}".`);
  const [trashing, setTrashing] = useState(false);

  const canManageSecurity = role === 'owner' || role === 'editor';
  const shareUrl = getCanonicalDocUrl(meta.kind, meta.id);
  const embedCode = `<iframe src="${shareUrl}" width="100%" height="600" style="border:0"></iframe>`;
  const isPublished = meta.linkAccess === 'anyone' || meta.linkAccessConfig?.scope === 'anyone_with_link';
  const restrictExport = Boolean(
    meta.securityRestrictions?.disableViewerDownloadPrintCopy ?? meta.disableDownloadCopyPrint,
  );

  useEffect(() => {
    if (active === 'makeCopy') {
      setCopyTitle(`Copy of ${meta.title}`);
      setCopyComments(false);
    } else if (active === 'nameVersion') {
      setVersionName('');
    } else if (active === 'email') {
      setEmailTo('');
      setEmailNote(`Here is the link to "${meta.title}".`);
    }
    setCopiedKey(null);
  }, [active, meta.title]);

  if (!active) return null;

  const markCopied = (key: string, text: string) => {
    void copyTextSafely(text).then((ok) => {
      if (ok) {
        setCopiedKey(key);
        onNotify?.('Copied to clipboard');
        window.setTimeout(() => setCopiedKey(null), 1600);
      }
    });
  };

  if (active === 'makeCopy') {
    const submitCopy = async (e: React.FormEvent) => {
      e.preventDefault();
      setCopying(true);
      try {
        const res = await apiFetch(`/api/docs/${encodeURIComponent(meta.id)}/duplicate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: copyTitle.trim() || `Copy of ${meta.title}`,
            copyComments,
          }),
        });
        if (!res.ok) {
          onNotify?.('Could not make a copy');
          return;
        }
        const data = (await res.json()) as { doc: DocMeta };
        onClose();
        const seg = data.doc.kind === 'sheet' ? 'sheets' : data.doc.kind === 'slide' ? 'slides' : data.doc.kind === 'form' ? 'forms' : 'docs';
        if (onNavigateDoc) onNavigateDoc(`/${seg}/${encodeURIComponent(data.doc.id)}`);
        else window.location.assign(`/${seg}/${encodeURIComponent(data.doc.id)}`);
      } finally {
        setCopying(false);
      }
    };

    return (
      <ModalFrame
        title={t('copyDialogTitle')}
        subtitle={meta.title}
        icon={<Copy className="w-4 h-4" style={{ color: accent }} />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-sm"
        testId="shared-make-copy-dialog"
      >
        <form onSubmit={(e) => void submitCopy(e)} className="space-y-4">
          <label className="block">
            <span className="text-xs font-medium text-[#444746] block mb-1">{t('copyDialogNameLabel')}</span>
            <input
              type="text"
              value={copyTitle}
              onChange={(e) => setCopyTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#DADCE0] rounded-lg outline-none focus:border-[#0B57D0]"
            />
          </label>
          <label className="flex items-center gap-2.5 text-sm text-[#1F1F1F] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={copyComments}
              onChange={(e) => setCopyComments(e.target.checked)}
              className="w-4 h-4 rounded accent-[#0B57D0]"
            />
            <span>{t('copyDialogCommentsLabel')}</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full border border-[#DADCE0] text-xs font-medium text-[#444746] hover:bg-[#F8FAFD] cursor-pointer"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={copying}
              style={{ backgroundColor: accent }}
              className="px-5 py-2 rounded-full text-white text-xs font-medium hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              {copying ? '…' : t('copyDialogSubmit')}
            </button>
          </div>
        </form>
      </ModalFrame>
    );
  }

  if (active === 'publishToWeb') {
    const togglePublish = async () => {
      if (!canManageSecurity) return;
      setPublishing(true);
      try {
        const nextScope = isPublished ? 'restricted' : 'anyone_with_link';
        const res = await apiFetch(`/api/docs/${encodeURIComponent(meta.id)}/permissions`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            linkAccess: {
              scope: nextScope,
              role: 'viewer',
              expiresAt: null,
            },
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { doc: DocMeta };
          onUpdateMeta?.(data.doc);
        } else {
          onNotify?.('Could not update publish settings');
        }
      } finally {
        setPublishing(false);
      }
    };

    return (
      <ModalFrame
        title={t('publishDialogTitle')}
        subtitle={t('publishDialogDesc')}
        icon={<Globe className="w-4 h-4" style={{ color: accent }} />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-md"
        testId="shared-publish-dialog"
      >
        <div className="space-y-4">
          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-[#E1E3E1] bg-[#F8FAFD] cursor-pointer">
            <span className="text-sm font-medium text-[#1F1F1F]">{t('publishDialogToggle')}</span>
            <input
              type="checkbox"
              checked={isPublished}
              disabled={!canManageSecurity || publishing}
              onChange={() => void togglePublish()}
              className="w-4 h-4 accent-[#0B57D0]"
            />
          </label>

          {isPublished && (
            <>
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-[#444746]">{t('publishDialogLinkLabel')}</div>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={shareUrl}
                    className="flex-1 px-3 py-2 text-xs font-mono border border-[#DADCE0] rounded-lg bg-[#F8FAFD]"
                  />
                  <button
                    type="button"
                    onClick={() => markCopied('pubLink', shareUrl)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#DADCE0] text-xs font-medium hover:bg-[#EDF2FA] cursor-pointer"
                  >
                    {copiedKey === 'pubLink' ? <Check className="w-3.5 h-3.5 text-[#137333]" /> : <Copy className="w-3.5 h-3.5" />}
                    {t('copy')}
                  </button>
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-[#444746]">{t('publishDialogEmbedLabel')}</div>
                <div className="flex items-start gap-2">
                  <textarea
                    readOnly
                    rows={2}
                    value={embedCode}
                    className="flex-1 px-3 py-2 text-[11px] font-mono border border-[#DADCE0] rounded-lg bg-[#F8FAFD] resize-none"
                  />
                  <button
                    type="button"
                    onClick={() => markCopied('pubEmbed', embedCode)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#DADCE0] text-xs font-medium hover:bg-[#EDF2FA] cursor-pointer"
                  >
                    {copiedKey === 'pubEmbed' ? <Check className="w-3.5 h-3.5 text-[#137333]" /> : <Copy className="w-3.5 h-3.5" />}
                    {t('copy')}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </ModalFrame>
    );
  }

  if (active === 'nameVersion') {
    const submitVersion = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!versionName.trim() || !onSaveNamedVersion) return;
      setSavingVersion(true);
      try {
        await onSaveNamedVersion(versionName.trim());
        onNotify?.(`Saved version "${versionName.trim()}"`);
        onClose();
      } finally {
        setSavingVersion(false);
      }
    };

    return (
      <ModalFrame
        title={t('nameVersionTitle')}
        subtitle={meta.title}
        icon={<Tag className="w-4 h-4" style={{ color: accent }} />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-sm"
        testId="shared-name-version-dialog"
      >
        <form onSubmit={(e) => void submitVersion(e)} className="space-y-4">
          <input
            type="text"
            value={versionName}
            onChange={(e) => setVersionName(e.target.value)}
            placeholder={t('nameVersionPlaceholder')}
            className="w-full px-3 py-2 text-sm border border-[#DADCE0] rounded-lg outline-none focus:border-[#0B57D0]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full border border-[#DADCE0] text-xs font-medium text-[#444746] hover:bg-[#F8FAFD] cursor-pointer"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={!versionName.trim() || savingVersion}
              style={{ backgroundColor: accent }}
              className="px-5 py-2 rounded-full text-white text-xs font-medium hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              {savingVersion ? '…' : t('nameVersionSubmit')}
            </button>
          </div>
        </form>
      </ModalFrame>
    );
  }

  if (active === 'security') {
    const toggleRestrictExport = async () => {
      if (!canManageSecurity) return;
      setSavingSecurity(true);
      try {
        const next = !restrictExport;
        const res = await apiFetch(`/api/docs/${encodeURIComponent(meta.id)}/permissions`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            disableDownloadCopyPrint: next,
            securityRestrictions: { disableViewerDownloadPrintCopy: next },
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { doc: DocMeta };
          onUpdateMeta?.(data.doc);
        } else {
          onNotify?.('Insufficient permissions to update security settings');
        }
      } finally {
        setSavingSecurity(false);
      }
    };

    return (
      <ModalFrame
        title={t('actionSecurityLimitations')}
        subtitle={meta.title}
        icon={<ShieldCheck className="w-4 h-4" style={{ color: accent }} />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-md"
        testId="shared-security-dialog"
      >
        <div className="space-y-4 text-sm text-[#444746]">
          <div className="p-3.5 rounded-xl bg-[#EDF2FA] flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#0B57D0] shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-[#0842A0] capitalize">Role: {role}</div>
              <p className="text-xs text-[#1F1F1F]/80 mt-0.5">
                {canManageSecurity
                  ? 'You can edit content, manage security restrictions, and export this file.'
                  : role === 'commenter'
                    ? 'You can view and comment on this file.'
                    : 'This file is read-only for your account.'}
              </p>
            </div>
          </div>

          <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-[#E1E3E1] cursor-pointer">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-[#1F1F1F]">
                {t('securityDisableDownloadLabel')}
              </div>
              <div className="text-xs text-[#5F6368] mt-0.5">
                {t('securityDisableDownloadHint')}
              </div>
            </div>
            <input
              type="checkbox"
              checked={restrictExport}
              disabled={!canManageSecurity || savingSecurity}
              onChange={() => void toggleRestrictExport()}
              className="w-4 h-4 mt-0.5 accent-[#0B57D0] shrink-0"
            />
          </label>

          <div className="space-y-1.5 text-xs">
            <div className="font-semibold text-[#1F1F1F]">
              Collaborators ({meta.sharedWith?.length ?? 0})
            </div>
            {(meta.sharedWith?.length ?? 0) === 0 ? (
              <p className="text-[#5F6368]">Owner: {meta.ownerName}</p>
            ) : (
              <ul className="divide-y divide-[#F1F3F4]">
                {meta.sharedWith.map((s) => (
                  <li key={s.email} className="py-1.5 flex items-center justify-between">
                    <span className="text-[#1F1F1F]">{s.email}</span>
                    <span className="text-[#5F6368] capitalize">{s.role}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (active === 'email') {
    const mailtoHref = `mailto:${encodeURIComponent(emailTo)}?subject=${encodeURIComponent(meta.title)}&body=${encodeURIComponent(`${emailNote}\n\n${shareUrl}`)}`;
    return (
      <ModalFrame
        title={t('actionEmail')}
        subtitle={meta.title}
        icon={<Mail className="w-4 h-4" style={{ color: accent }} />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-md"
        testId="shared-email-dialog"
      >
        <div className="space-y-3.5">
          <label className="block">
            <span className="text-xs font-medium text-[#444746] block mb-1">To</span>
            <input
              value={emailTo}
              onChange={(e) => setEmailTo(e.target.value)}
              placeholder="colleague@example.com"
              className="w-full px-3 py-2 text-sm border border-[#DADCE0] rounded-lg outline-none focus:border-[#0B57D0]"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-[#444746] block mb-1">Message</span>
            <textarea
              rows={3}
              value={emailNote}
              onChange={(e) => setEmailNote(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#DADCE0] rounded-lg outline-none focus:border-[#0B57D0] resize-none"
            />
          </label>
          <div className="flex items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={() => markCopied('email', `${emailNote}\n\n${shareUrl}`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#DADCE0] text-xs font-medium text-[#1F1F1F] hover:bg-[#F8FAFD] cursor-pointer"
            >
              {copiedKey === 'email' ? <Check className="w-3.5 h-3.5 text-[#137333]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === 'email' ? 'Copied' : t('copy')}
            </button>
            <a
              href={mailtoHref}
              onClick={onClose}
              style={{ backgroundColor: accent }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-white text-xs font-medium hover:opacity-95"
            >
              <Mail className="w-3.5 h-3.5" />
              Open mail draft
            </a>
          </div>
        </div>
      </ModalFrame>
    );
  }

  if (active === 'shortcuts') {
    const groups = SHORTCUT_MAP[meta.kind] ?? SHORTCUT_MAP.doc;
    return (
      <ModalFrame
        title={t('actionKeyboardShortcuts')}
        subtitle={meta.title}
        icon={<Keyboard className="w-4 h-4" style={{ color: accent }} />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-xl"
        testId="shared-shortcuts-dialog"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {groups.map((grp) => (
            <div key={grp.title}>
              <h3 className="text-xs font-semibold mb-2 flex items-center gap-1.5" style={{ color: accent }}>
                <Keyboard className="w-3.5 h-3.5" />
                {grp.title}
              </h3>
              <dl className="space-y-1.5 text-xs">
                {grp.items.map(([label, keys]) => (
                  <div key={label} className="flex items-center justify-between gap-2 py-1 border-b border-[#F1F3F4]">
                    <dt className="text-[#444746]">{label}</dt>
                    <dd className="font-mono text-[11px] text-[#1F1F1F] bg-[#F1F3F4] px-1.5 py-0.5 rounded shrink-0">
                      {formatShortcut(keys)}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </ModalFrame>
    );
  }

  if (active === 'help') {
    const tip =
      meta.kind === 'sheet'
        ? 'Start any cell with = to evaluate formulas such as SUM, AVERAGE, COUNT, IF, and VLOOKUP. Use Data tools to sort, filter, clean duplicates, and validate ranges.'
        : meta.kind === 'slide'
          ? 'Drag filmstrip thumbnails to reorder slides, double-click text elements to edit inline, and drag handles to resize or rotate objects.'
          : 'Use File › Page setup to adjust paper size, orientation, margins, headers/footers, page numbers, and watermarks.';
    return (
      <ModalFrame
        title={t('actionAppHelp')}
        icon={<Info className="w-4 h-4" style={{ color: accent }} />}
        onClose={onClose}
        onRestoreFocus={onRestoreFocus}
        maxWidth="max-w-md"
      >
        <div className="space-y-3 text-xs text-[#444746] leading-relaxed">
          <p>{tip}</p>
          <p>
            Press{' '}
            <span className="font-mono bg-[#F1F3F4] px-1.5 py-0.5 rounded text-[#1F1F1F]">
              {formatShortcut('Mod+K')}
            </span>{' '}
            or{' '}
            <span className="font-mono bg-[#F1F3F4] px-1.5 py-0.5 rounded text-[#1F1F1F]">Alt+/</span>{' '}
            to fuzzy-search every action across all menus.
          </p>
        </div>
      </ModalFrame>
    );
  }

  // confirmDelete (reversible Move to trash)
  return (
    <ModalFrame
      title={t('actionMoveToTrash')}
      subtitle={`"${meta.title}"`}
      icon={<Trash2 className="w-4 h-4 text-[#B3261E]" />}
      onClose={onClose}
      onRestoreFocus={onRestoreFocus}
      maxWidth="max-w-sm"
      testId="shared-trash-confirm-dialog"
    >
      <div className="space-y-4">
        <p className="text-xs text-[#5F6368]">
          {t('trashedBannerText')}
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full border border-[#DADCE0] text-xs font-medium text-[#444746] hover:bg-[#F8FAFD] cursor-pointer"
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            disabled={trashing}
            onClick={async () => {
              setTrashing(true);
              try {
                if (onTrashConfirmed) {
                  await onTrashConfirmed();
                } else {
                  const res = await apiFetch(`/api/docs/${encodeURIComponent(meta.id)}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ trashed: true }),
                  });
                  if (res.ok) {
                    const data = (await res.json()) as { doc: DocMeta };
                    onUpdateMeta?.(data.doc);
                    onClose();
                  }
                }
              } finally {
                setTrashing(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#B3261E] text-white text-xs font-medium hover:bg-[#8C1D18] disabled:opacity-60 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {trashing ? '…' : t('actionMoveToTrash')}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}
