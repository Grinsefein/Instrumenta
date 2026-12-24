import { useEffect, useRef, useState } from 'react';
import {
  X,
  Link2,
  Check,
  Trash2,
  UserPlus,
  Globe,
  Lock,
  Shield,
  History,
} from 'lucide-react';
import type {
  DocActivityEntry,
  DocMeta,
  DocRole,
  LinkAccessKind,
  PermissionEntry,
} from '../lib/types';
import { ExpressiveSelect } from './expressive/ExpressiveSelect';
import { apiFetch } from '../lib/auth';
import { formatRelativeTime } from './AppIcons';

export interface ShareSettingsPatch {
  sharedWith?: PermissionEntry[];
  linkAccess?: LinkAccessKind;
  linkRole?: Exclude<DocRole, 'owner'>;
  linkExpiresAt?: number | null;
  disableDownloadCopyPrint?: boolean;
  securityRestrictions?: { disableViewerDownloadPrintCopy: boolean };
}

interface ShareDialogProps {
  meta: DocMeta;
  currentRole: DocRole;
  onClose: () => void;
  onSavePermissions: (sharedWith: PermissionEntry[]) => Promise<void>;
  onSaveShareSettings?: (patch: ShareSettingsPatch) => Promise<void>;
  onSwitchPreviewRole: (role: DocRole) => void;
}

type ExpiryOption = 'never' | '7d' | '30d';

export function ShareDialog({
  meta,
  currentRole,
  onClose,
  onSavePermissions,
  onSaveShareSettings,
  onSwitchPreviewRole,
}: ShareDialogProps) {
  const [tab, setTab] = useState<'access' | 'activity'>('access');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<DocRole>('editor');
  const [copied, setCopied] = useState(false);
  const [entries, setEntries] = useState<PermissionEntry[]>(meta.sharedWith);
  const [linkAccess, setLinkAccess] = useState<LinkAccessKind>(meta.linkAccess ?? 'restricted');
  const [linkRole, setLinkRole] = useState<Exclude<DocRole, 'owner'>>(meta.linkRole ?? 'viewer');
  const [expiry, setExpiry] = useState<ExpiryOption>('never');
  const [disableExport, setDisableExport] = useState<boolean>(
    Boolean(meta.securityRestrictions?.disableViewerDownloadPrintCopy ?? meta.disableDownloadCopyPrint),
  );
  const [saving, setSaving] = useState(false);
  const [activity, setActivity] = useState<DocActivityEntry[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    prevFocusRef.current = document.activeElement as HTMLElement | null;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      prevFocusRef.current?.focus?.();
    };
  }, [onClose]);

  useEffect(() => {
    if (tab !== 'activity') return;
    setActivityLoading(true);
    void apiFetch(`/api/docs/${meta.id}/activity`)
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { activity: DocActivityEntry[] };
        setActivity(data.activity ?? []);
      })
      .finally(() => setActivityLoading(false));
  }, [tab, meta.id]);

  const applySettings = async (patch: ShareSettingsPatch) => {
    setSaving(true);
    try {
      if (onSaveShareSettings) {
        await onSaveShareSettings(patch);
      } else if (patch.sharedWith) {
        await onSavePermissions(patch.sharedWith);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) return;
    if (entries.some((item) => item.email.toLowerCase() === cleaned)) return;
    const next: PermissionEntry[] = [
      ...entries,
      {
        email: cleaned,
        name: cleaned.split('@')[0].replace(/[._]/g, ' '),
        role: role === 'owner' ? 'editor' : role,
        addedAt: Date.now(),
      },
    ];
    setEntries(next);
    setEmail('');
    await applySettings({ sharedWith: next });
  };

  const handleRoleChange = async (targetEmail: string, nextRole: DocRole) => {
    const safeRole: DocRole = nextRole === 'owner' ? 'editor' : nextRole;
    const next = entries.map((p) => (p.email === targetEmail ? { ...p, role: safeRole } : p));
    setEntries(next);
    await applySettings({ sharedWith: next });
  };

  const handleRemove = async (targetEmail: string) => {
    const next = entries.filter((p) => p.email !== targetEmail);
    setEntries(next);
    await applySettings({ sharedWith: next });
  };

  const handleLinkChange = async (
    nextAccess: LinkAccessKind,
    nextRole: Exclude<DocRole, 'owner'>,
    nextExpiry: ExpiryOption,
  ) => {
    setLinkAccess(nextAccess);
    setLinkRole(nextRole);
    setExpiry(nextExpiry);
    const expiresAt =
      nextAccess === 'restricted' || nextExpiry === 'never'
        ? null
        : Date.now() + (nextExpiry === '7d' ? 7 : 30) * 86400000;
    await applySettings({
      linkAccess: nextAccess,
      linkRole: nextRole,
      linkExpiresAt: expiresAt,
    });
  };

  const handleToggleDisableExport = async () => {
    const next = !disableExport;
    setDisableExport(next);
    await applySettings({
      disableDownloadCopyPrint: next,
      securityRestrictions: { disableViewerDownloadPrintCopy: next },
    });
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const isOwner = currentRole === 'owner';
  const canEditRestrictions = isOwner || currentRole === 'editor';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-dialog-title"
      data-testid="share-dialog"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className="w-full max-w-lg bg-[#FCFDFE] rounded-[28px] border border-[#E1E6EE] shadow-[0_16px_48px_rgba(15,23,42,0.18)] overflow-hidden animate-m3-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex items-center justify-between">
          <h2 id="share-dialog-title" className="font-display text-base font-semibold text-slate-900 truncate pr-4">
            Share “{meta.title}”
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs: Access / Activity */}
        <div className="px-5 pt-2 border-b border-slate-100 flex items-center gap-4 text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab('access')}
            className={`pb-2 border-b-2 transition-colors ${
              tab === 'access' ? 'border-[#0B57D0] text-[#0B57D0]' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Access & link settings
          </button>
          <button
            type="button"
            data-testid="share-activity-tab"
            onClick={() => setTab('activity')}
            className={`pb-2 border-b-2 inline-flex items-center gap-1 transition-colors ${
              tab === 'activity' ? 'border-[#0B57D0] text-[#0B57D0]' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Activity log
          </button>
        </div>

        {tab === 'access' ? (
          <div className="p-5 space-y-5 max-h-[68vh] overflow-y-auto thin-scrollbar">
            {/* Add collaborator */}
            <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Add collaborator email..."
                aria-label="Collaborator email"
                className="flex-1 text-sm px-3 py-2 border border-slate-200 rounded-lg focus:border-blue-500 outline-none"
              />
              <div className="flex gap-2">
                <ExpressiveSelect<DocRole>
                  value={role}
                  onChange={setRole}
                  label="Permission role"
                  ariaLabel="Permission role"
                  options={[
                    { value: 'editor', label: 'Editor', description: 'Can edit document' },
                    { value: 'commenter', label: 'Commenter', description: 'Can comment only' },
                    { value: 'viewer', label: 'Viewer', description: 'Read-only access' },
                  ]}
                />
                <button
                  type="submit"
                  disabled={saving || !email.trim()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
                >
                  <UserPlus className="w-4 h-4" />
                  Add
                </button>
              </div>
            </form>

            {/* People with access */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-500">People with access</h3>
              <div className="divide-y divide-slate-100 max-h-40 overflow-y-auto thin-scrollbar">
                <div className="py-2 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium text-slate-900">{meta.ownerName}</div>
                    <div className="text-xs text-slate-500">{meta.ownerEmail}</div>
                  </div>
                  <span className="text-xs font-medium text-slate-500">Owner</span>
                </div>
                {entries.map((p) => (
                  <div key={p.email} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate capitalize">{p.name}</div>
                      <div className="text-xs text-slate-500 truncate">{p.email}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <ExpressiveSelect<DocRole>
                        value={p.role}
                        onChange={(nextRole) => handleRoleChange(p.email, nextRole)}
                        label={`Role for ${p.name}`}
                        ariaLabel={`Role for ${p.email}`}
                        compact
                        placement="bottom-end"
                        options={[
                          { value: 'editor', label: 'Editor', shortLabel: 'Editor' },
                          { value: 'commenter', label: 'Commenter', shortLabel: 'Commenter' },
                          { value: 'viewer', label: 'Viewer', shortLabel: 'Viewer' },
                        ]}
                      />
                      <button
                        type="button"
                        onClick={() => handleRemove(p.email)}
                        aria-label={`Remove ${p.email}`}
                        className="p-1 text-slate-400 hover:text-red-600 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* General link access */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-500">General access</h3>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                      linkAccess === 'anyone' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {linkAccess === 'anyone' ? <Globe className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label="General link access"
                        data-testid="share-link-access-select"
                        value={linkAccess}
                        disabled={!isOwner || saving}
                        onChange={(e) => void handleLinkChange(e.target.value as LinkAccessKind, linkRole, expiry)}
                        className="text-xs font-semibold text-slate-900 bg-transparent border border-slate-200 rounded-md px-2 py-1 outline-none focus:border-blue-500"
                      >
                        <option value="restricted">Restricted</option>
                        <option value="anyone">Anyone with the link</option>
                      </select>
                      {linkAccess === 'anyone' && (
                        <>
                          <select
                            aria-label="Link permission role"
                            data-testid="share-link-role-select"
                            value={linkRole}
                            disabled={!isOwner || saving}
                            onChange={(e) =>
                              void handleLinkChange(linkAccess, e.target.value as Exclude<DocRole, 'owner'>, expiry)
                            }
                            className="text-xs text-slate-700 bg-white border border-slate-200 rounded-md px-2 py-1 outline-none focus:border-blue-500"
                          >
                            <option value="viewer">Viewer</option>
                            <option value="commenter">Commenter</option>
                            <option value="editor">Editor</option>
                          </select>
                          <select
                            aria-label="Link expiration"
                            value={expiry}
                            disabled={!isOwner || saving}
                            onChange={(e) =>
                              void handleLinkChange(linkAccess, linkRole, e.target.value as ExpiryOption)
                            }
                            className="text-xs text-slate-700 bg-white border border-slate-200 rounded-md px-2 py-1 outline-none focus:border-blue-500"
                          >
                            <option value="never">No expiry</option>
                            <option value="7d">Expires in 7 days</option>
                            <option value="30d">Expires in 30 days</option>
                          </select>
                        </>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {linkAccess === 'anyone'
                        ? 'Anyone with the link can access according to the selected role.'
                        : 'Only people with explicit access can open this file.'}
                    </p>
                  </div>
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 pt-2 cursor-pointer">
                <span className="flex items-center gap-2 text-xs text-slate-700">
                  <Shield className="w-3.5 h-3.5 text-slate-500" />
                  Disable download, print, and copy for viewers & commenters
                </span>
                <input
                  type="checkbox"
                  checked={disableExport}
                  disabled={!canEditRestrictions || saving}
                  onChange={() => void handleToggleDisableExport()}
                  className="rounded border-slate-300 text-[#0B57D0] focus:ring-[#0B57D0]"
                />
              </label>
            </div>

            {/* Preview role permissions */}
            <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-slate-700">Preview access level</div>
                <div className="text-xs text-slate-500">Test server-enforced WebSocket permissions</div>
              </div>
              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
                {(['owner', 'editor', 'commenter', 'viewer'] as DocRole[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onSwitchPreviewRole(r)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                      currentRole === r ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="p-5 max-h-[60vh] overflow-y-auto thin-scrollbar">
            {activityLoading ? (
              <div className="py-10 text-center text-xs text-slate-400">Loading activity…</div>
            ) : activity.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">No recorded activity yet.</div>
            ) : (
              <div className="space-y-3">
                {activity.map((entry) => (
                  <div key={entry.id} className="flex items-start justify-between gap-3 text-xs border-b border-slate-100 pb-2.5">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800">{entry.detail}</div>
                      <div className="text-slate-500 mt-0.5">{entry.actorName}</div>
                    </div>
                    <span className="text-slate-400 whitespace-nowrap shrink-0">
                      {formatRelativeTime(entry.ts)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <button
            type="button"
            data-testid="share-copy-link-btn"
            onClick={copyLink}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-700 border border-slate-300 bg-white rounded-lg hover:bg-slate-50 transition-colors"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Link2 className="w-4 h-4" />}
            {copied ? 'Link copied' : 'Copy link'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
