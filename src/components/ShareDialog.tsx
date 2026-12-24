import { useCallback, useEffect, useRef, useState } from 'react';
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
  Settings,
  Clock,
  ArrowRightLeft,
} from 'lucide-react';
import type {
  DocActivityEntry,
  DocMeta,
  DocRole,
  LinkAccessKind,
  PendingInvite,
  PermissionEntry,
} from '../lib/types';
import { ExpressiveSelect } from './expressive/ExpressiveSelect';
import { apiFetch } from '../lib/auth';
import { formatRelativeTime } from './AppIcons';
import { useI18n } from '../lib/i18n';
import { useSnackbar } from './expressive/SnackbarProvider';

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
  onUpdateMeta?: (updated: DocMeta) => void;
}

type ExpiryPreset = 'never' | '7d' | '30d' | 'custom';

function canonicalUrlForDoc(meta: DocMeta): string {
  const segment =
    meta.kind === 'sheet'
      ? 'sheets'
      : meta.kind === 'slide'
        ? 'slides'
        : meta.kind === 'form'
          ? 'forms'
          : 'docs';
  return `${window.location.origin}/${segment}/${encodeURIComponent(meta.id)}`;
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function toDateInputValue(ts: number | null | undefined): string {
  if (!ts || !Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function ShareDialog({
  meta,
  currentRole,
  onClose,
  onSavePermissions,
  onSaveShareSettings,
  onSwitchPreviewRole,
  onUpdateMeta,
}: ShareDialogProps) {
  const { t } = useI18n();
  const { showSnackbar } = useSnackbar();

  const [tab, setTab] = useState<'access' | 'activity'>('access');
  const [ownerName, setOwnerName] = useState(meta.ownerName);
  const [ownerEmail, setOwnerEmail] = useState(meta.ownerEmail);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Exclude<DocRole, 'owner'>>('editor');
  const [copied, setCopied] = useState(false);
  const [entries, setEntries] = useState<PermissionEntry[]>(meta.sharedWith);
  const [pendingInvites, setPendingInvites] = useState<PendingInvite[]>([]);
  const [linkAccess, setLinkAccess] = useState<LinkAccessKind>(meta.linkAccess ?? 'restricted');
  const [linkRole, setLinkRole] = useState<Exclude<DocRole, 'owner'>>(meta.linkRole ?? 'viewer');
  const [expiryPreset, setExpiryPreset] = useState<ExpiryPreset>(meta.linkExpiresAt ? 'custom' : 'never');
  const [customExpiryDate, setCustomExpiryDate] = useState<string>(() => toDateInputValue(meta.linkExpiresAt));
  const [securityOpen, setSecurityOpen] = useState(false);
  const [disableExport, setDisableExport] = useState<boolean>(
    Boolean(meta.securityRestrictions?.disableViewerDownloadPrintCopy ?? meta.disableDownloadCopyPrint),
  );
  const [transferTarget, setTransferTarget] = useState<PermissionEntry | null>(null);
  const [saving, setSaving] = useState(false);
  const [activity, setActivity] = useState<DocActivityEntry[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  const loadPermissions = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/docs/${meta.id}/permissions`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        doc?: DocMeta;
        sharedWith?: PermissionEntry[];
        pendingInvites?: PendingInvite[];
      };
      if (data.doc) {
        setOwnerName(data.doc.ownerName);
        setOwnerEmail(data.doc.ownerEmail);
        setEntries(data.doc.sharedWith ?? []);
        setLinkAccess(data.doc.linkAccess ?? 'restricted');
        setLinkRole(data.doc.linkRole ?? 'viewer');
        setCustomExpiryDate(toDateInputValue(data.doc.linkExpiresAt));
        setExpiryPreset(data.doc.linkExpiresAt ? 'custom' : 'never');
        setDisableExport(
          Boolean(
            data.doc.securityRestrictions?.disableViewerDownloadPrintCopy ??
              data.doc.disableDownloadCopyPrint,
          ),
        );
      } else if (data.sharedWith) {
        setEntries(data.sharedWith);
      }
      if (data.pendingInvites) {
        setPendingInvites(data.pendingInvites);
      }
    } catch {
      // Offline fallback: keep prop state
    }
  }, [meta.id]);

  useEffect(() => {
    void loadPermissions();
  }, [loadPermissions]);

  useEffect(() => {
    prevFocusRef.current = document.activeElement as HTMLElement | null;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (transferTarget) setTransferTarget(null);
        else if (securityOpen) setSecurityOpen(false);
        else onClose();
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
  }, [onClose, securityOpen, transferTarget]);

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
    } catch {
      showSnackbar({ message: t('shareActionError'), tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) return;
    setSaving(true);
    try {
      const res = await apiFetch(`/api/docs/${meta.id}/invites`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleaned, role }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          status: 'added' | 'invited';
          doc?: DocMeta;
          pendingInvites?: PendingInvite[];
        };
        setEmail('');
        if (data.doc) {
          setEntries(data.doc.sharedWith ?? []);
          onUpdateMeta?.(data.doc);
          showSnackbar({
            message: t('shareInviteAdded').replace('{email}', cleaned),
            tone: 'success',
          });
        } else {
          showSnackbar({
            message: t('shareInviteSent').replace('{email}', cleaned),
            tone: 'success',
          });
        }
        if (data.pendingInvites) setPendingInvites(data.pendingInvites);
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        showSnackbar({ message: err.error ?? t('shareActionError'), tone: 'error' });
      }
    } catch {
      showSnackbar({ message: t('shareActionError'), tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeInvite = async (invite: PendingInvite) => {
    setSaving(true);
    try {
      const res = await apiFetch(`/api/docs/${meta.id}/invites/${invite.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        const data = (await res.json()) as { pendingInvites?: PendingInvite[] };
        setPendingInvites(data.pendingInvites ?? []);
        showSnackbar({
          message: t('shareInviteRevoked').replace('{email}', invite.email),
          tone: 'info',
        });
      } else {
        showSnackbar({ message: t('shareActionError'), tone: 'error' });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRoleAction = async (entry: PermissionEntry, value: string) => {
    if (value === 'remove') {
      const next = entries.filter((p) => p.email !== entry.email);
      setEntries(next);
      await applySettings({ sharedWith: next });
      return;
    }
    if (value === 'transfer') {
      setTransferTarget(entry);
      return;
    }
    const safeRole: Exclude<DocRole, 'owner'> =
      value === 'editor' || value === 'commenter' || value === 'viewer' ? value : 'viewer';
    const next = entries.map((p) => (p.email === entry.email ? { ...p, role: safeRole } : p));
    setEntries(next);
    await applySettings({ sharedWith: next });
  };

  const handleConfirmTransfer = async () => {
    if (!transferTarget) return;
    const target = transferTarget;
    setTransferTarget(null);
    setSaving(true);
    try {
      const res = await apiFetch(`/api/docs/${meta.id}/transfer-ownership`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetEmail: target.email, targetName: target.name }),
      });
      if (res.ok) {
        const data = (await res.json()) as { doc: DocMeta; role: DocRole };
        setOwnerName(data.doc.ownerName);
        setOwnerEmail(data.doc.ownerEmail);
        setEntries(data.doc.sharedWith ?? []);
        onUpdateMeta?.(data.doc);
        onSwitchPreviewRole(data.role);
        showSnackbar({
          message: t('shareOwnershipTransferred').replace('{name}', target.name || target.email),
          tone: 'success',
        });
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        showSnackbar({ message: err.error ?? t('shareActionError'), tone: 'error' });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleLinkChange = async (
    nextAccess: LinkAccessKind,
    nextRole: Exclude<DocRole, 'owner'>,
    nextPreset: ExpiryPreset,
    nextDateStr = customExpiryDate,
  ) => {
    setLinkAccess(nextAccess);
    setLinkRole(nextRole);
    setExpiryPreset(nextPreset);

    let expiresAt: number | null = null;
    if (nextAccess === 'anyone') {
      if (nextPreset === '7d') {
        expiresAt = Date.now() + 7 * 86_400_000;
        setCustomExpiryDate(toDateInputValue(expiresAt));
      } else if (nextPreset === '30d') {
        expiresAt = Date.now() + 30 * 86_400_000;
        setCustomExpiryDate(toDateInputValue(expiresAt));
      } else if (nextPreset === 'custom' && nextDateStr) {
        const parsed = new Date(`${nextDateStr}T23:59:59`).getTime();
        expiresAt = Number.isFinite(parsed) ? parsed : null;
      } else {
        setCustomExpiryDate('');
      }
    }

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
    const url = canonicalUrlForDoc(meta);
    const ok = await copyTextWithFallback(url);
    if (ok) {
      setCopied(true);
      showSnackbar({ message: t('shareLinkCopied'), tone: 'success' });
      setTimeout(() => setCopied(false), 2000);
    } else {
      setCopied(false);
      showSnackbar({ message: t('shareLinkCopyError'), tone: 'error' });
    }
  };

  const isOwner = currentRole === 'owner';
  const canEditRestrictions = isOwner || currentRole === 'editor';

  const roleLabel = (r: DocRole) => {
    if (r === 'owner') return t('shareRoleOwner');
    if (r === 'editor') return t('shareRoleEditor');
    if (r === 'commenter') return t('shareRoleCommenter');
    return t('shareRoleViewer');
  };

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
        className="w-full max-w-lg bg-[#FCFDFE] rounded-[28px] border border-[#E1E6EE] shadow-[0_16px_48px_rgba(15,23,42,0.18)] overflow-hidden animate-m3-pop relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with Security Gear icon */}
        <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex items-center justify-between gap-2">
          <h2 id="share-dialog-title" className="font-display text-base font-semibold text-slate-900 truncate pr-2">
            {t('shareTitlePrefix')} “{meta.title}”
          </h2>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="share-security-gear-btn"
              onClick={() => setSecurityOpen((v) => !v)}
              aria-label={t('shareSecurityTitle')}
              title={t('shareSecurityTitle')}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                securityOpen ? 'bg-slate-200 text-slate-900' : 'hover:bg-slate-100 text-slate-500'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('shareCloseLabel')}
              className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Security restrictions popover panel */}
        {securityOpen && (
          <div
            data-testid="share-security-panel"
            className="px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-2"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Shield className="w-3.5 h-3.5 text-slate-500" />
              {t('shareSecurityTitle')}
            </div>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-xs text-slate-700">{t('shareDisableExportLabel')}</span>
              <input
                type="checkbox"
                data-testid="share-disable-export-checkbox"
                checked={disableExport}
                disabled={!canEditRestrictions || saving}
                onChange={() => void handleToggleDisableExport()}
                className="rounded border-slate-300 text-[#0B57D0] focus:ring-[#0B57D0]"
              />
            </label>
          </div>
        )}

        {/* Tabs */}
        <div className="px-5 pt-2 border-b border-slate-100 flex items-center gap-4 text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab('access')}
            className={`pb-2 border-b-2 transition-colors cursor-pointer ${
              tab === 'access' ? 'border-[#0B57D0] text-[#0B57D0]' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t('shareTabAccess')}
          </button>
          <button
            type="button"
            data-testid="share-activity-tab"
            onClick={() => setTab('activity')}
            className={`pb-2 border-b-2 inline-flex items-center gap-1 transition-colors cursor-pointer ${
              tab === 'activity' ? 'border-[#0B57D0] text-[#0B57D0]' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            {t('shareTabActivity')}
          </button>
        </div>

        {tab === 'access' ? (
          <div className="p-5 space-y-5 max-h-[68vh] overflow-y-auto thin-scrollbar">
            {/* Add / Invite collaborator */}
            {isOwner && (
              <form onSubmit={(e) => void handleInvite(e)} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="email"
                  data-testid="share-invite-email-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t('shareAddPlaceholder')}
                  aria-label={t('shareEmailAria')}
                  className="flex-1 text-sm px-3 py-2 border border-slate-200 rounded-lg focus:border-blue-500 outline-none"
                />
                <div className="flex gap-2">
                  <ExpressiveSelect<Exclude<DocRole, 'owner'>>
                    value={role}
                    onChange={setRole}
                    label={t('sharePermissionRole')}
                    ariaLabel={t('sharePermissionRole')}
                    options={[
                      { value: 'editor', label: t('shareRoleEditor'), description: t('shareRoleEditorDesc') },
                      { value: 'commenter', label: t('shareRoleCommenter'), description: t('shareRoleCommenterDesc') },
                      { value: 'viewer', label: t('shareRoleViewer'), description: t('shareRoleViewerDesc') },
                    ]}
                  />
                  <button
                    type="submit"
                    data-testid="share-invite-submit-btn"
                    disabled={saving || !email.trim()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    {t('shareAddBtn')}
                  </button>
                </div>
              </form>
            )}

            {/* Ownership transfer inline confirmation */}
            {transferTarget && (
              <div
                data-testid="share-transfer-confirm"
                className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900"
              >
                <span className="flex items-center gap-2">
                  <ArrowRightLeft className="w-4 h-4 shrink-0" />
                  {t('shareTransferConfirm').replace('{name}', transferTarget.name || transferTarget.email)}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setTransferTarget(null)}
                    className="px-2.5 py-1 rounded-md hover:bg-amber-100 font-medium cursor-pointer"
                  >
                    {t('cancel')}
                  </button>
                  <button
                    type="button"
                    data-testid="share-transfer-confirm-btn"
                    onClick={() => void handleConfirmTransfer()}
                    className="px-3 py-1 rounded-md bg-amber-700 text-white font-medium hover:bg-amber-800 cursor-pointer"
                  >
                    {t('shareTransferBtn')}
                  </button>
                </div>
              </div>
            )}

            {/* People with access */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-500">{t('sharePeopleWithAccess')}</h3>
              <div className="divide-y divide-slate-100 max-h-44 overflow-y-auto thin-scrollbar">
                <div className="py-2 flex items-center justify-between">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{ownerName}</div>
                    <div className="text-xs text-slate-500 truncate">{ownerEmail}</div>
                  </div>
                  <span className="text-xs font-medium text-slate-500 shrink-0">{t('shareRoleOwner')}</span>
                </div>
                {entries.map((p) => (
                  <div key={p.email} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate capitalize">{p.name}</div>
                      <div className="text-xs text-slate-500 truncate">{p.email}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <select
                        aria-label={`${t('sharePermissionRole')} — ${p.email}`}
                        data-testid={`share-collab-role-${p.email}`}
                        value={p.role}
                        disabled={!isOwner || saving}
                        onChange={(e) => void handleRoleAction(p, e.target.value)}
                        className="text-xs text-slate-700 bg-white border border-slate-200 rounded-md px-2 py-1 outline-none focus:border-blue-500 disabled:opacity-60"
                      >
                        <option value="viewer">{t('shareRoleViewer')}</option>
                        <option value="commenter">{t('shareRoleCommenter')}</option>
                        <option value="editor">{t('shareRoleEditor')}</option>
                        {isOwner && <option value="transfer">{t('shareTransferOwnership')}</option>}
                        {isOwner && <option value="remove">{t('shareRemove')}</option>}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Pending invites */}
            {isOwner && pendingInvites.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-100" data-testid="share-pending-invites">
                <h3 className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  {t('sharePendingInvites')}
                </h3>
                <div className="divide-y divide-slate-100">
                  {pendingInvites.map((inv) => (
                    <div key={inv.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm text-slate-800 truncate">{inv.email}</div>
                        <div className="text-[11px] text-slate-500">
                          {t('sharePendingBadge')} · {roleLabel(inv.role)}
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid={`share-revoke-invite-${inv.id}`}
                        disabled={saving}
                        onClick={() => void handleRevokeInvite(inv)}
                        title={t('shareRevokeInvite')}
                        aria-label={`${t('shareRevokeInvite')} ${inv.email}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* General link access */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-500">{t('shareGeneralAccess')}</h3>
              <div className="flex items-start gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                    linkAccess === 'anyone' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {linkAccess === 'anyone' ? <Globe className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={t('shareGeneralAccess')}
                      data-testid="share-link-access-select"
                      value={linkAccess}
                      disabled={!isOwner || saving}
                      onChange={(e) =>
                        void handleLinkChange(e.target.value as LinkAccessKind, linkRole, expiryPreset)
                      }
                      className="text-xs font-semibold text-slate-900 bg-transparent border border-slate-200 rounded-md px-2 py-1 outline-none focus:border-blue-500"
                    >
                      <option value="restricted">{t('shareRestricted')}</option>
                      <option value="anyone">{t('shareAnyoneWithLink')}</option>
                    </select>
                    {linkAccess === 'anyone' && (
                      <>
                        <select
                          aria-label={t('sharePermissionRole')}
                          data-testid="share-link-role-select"
                          value={linkRole}
                          disabled={!isOwner || saving}
                          onChange={(e) =>
                            void handleLinkChange(
                              linkAccess,
                              e.target.value as Exclude<DocRole, 'owner'>,
                              expiryPreset,
                            )
                          }
                          className="text-xs text-slate-700 bg-white border border-slate-200 rounded-md px-2 py-1 outline-none focus:border-blue-500"
                        >
                          <option value="viewer">{t('shareRoleViewer')}</option>
                          <option value="commenter">{t('shareRoleCommenter')}</option>
                          <option value="editor">{t('shareRoleEditor')}</option>
                        </select>
                        <select
                          aria-label={t('shareLinkExpiry')}
                          data-testid="share-link-expiry-select"
                          value={expiryPreset}
                          disabled={!isOwner || saving}
                          onChange={(e) =>
                            void handleLinkChange(linkAccess, linkRole, e.target.value as ExpiryPreset)
                          }
                          className="text-xs text-slate-700 bg-white border border-slate-200 rounded-md px-2 py-1 outline-none focus:border-blue-500"
                        >
                          <option value="never">{t('shareExpiryNever')}</option>
                          <option value="7d">{t('shareExpiry7d')}</option>
                          <option value="30d">{t('shareExpiry30d')}</option>
                          <option value="custom">{t('shareExpiryCustom')}</option>
                        </select>
                      </>
                    )}
                  </div>
                  {linkAccess === 'anyone' && expiryPreset === 'custom' && (
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        type="date"
                        aria-label={t('shareLinkExpiry')}
                        value={customExpiryDate}
                        disabled={!isOwner || saving}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCustomExpiryDate(val);
                          void handleLinkChange(linkAccess, linkRole, 'custom', val);
                        }}
                        className="text-xs border border-slate-200 rounded-md px-2 py-1 outline-none focus:border-blue-500"
                      />
                      {customExpiryDate && isOwner && (
                        <button
                          type="button"
                          onClick={() => void handleLinkChange(linkAccess, linkRole, 'never', '')}
                          className="text-[11px] text-slate-500 hover:text-slate-800 underline cursor-pointer"
                        >
                          {t('shareExpiryClear')}
                        </button>
                      )}
                    </div>
                  )}
                  <p className="text-[11px] text-slate-500 mt-1">
                    {linkAccess === 'anyone' ? t('shareAnyoneDesc') : t('shareRestrictedDesc')}
                  </p>
                </div>
              </div>
            </div>

            {/* Preview role permissions */}
            <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-slate-700">{t('sharePreviewRoleTitle')}</div>
                <div className="text-xs text-slate-500">{t('sharePreviewRoleDesc')}</div>
              </div>
              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
                {(['owner', 'editor', 'commenter', 'viewer'] as DocRole[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onSwitchPreviewRole(r)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      currentRole === r ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {roleLabel(r)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="p-5 max-h-[60vh] overflow-y-auto thin-scrollbar">
            {activityLoading ? (
              <div className="py-10 text-center text-xs text-slate-400">{t('shareActivityLoading')}</div>
            ) : activity.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">{t('shareActivityEmpty')}</div>
            ) : (
              <div className="space-y-3">
                {activity.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-start justify-between gap-3 text-xs border-b border-slate-100 pb-2.5"
                  >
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
            onClick={() => void copyLink()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-slate-700 border border-slate-300 bg-white rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Link2 className="w-4 h-4" />}
            {copied ? t('shareLinkCopied') : t('shareCopyLink')}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            {t('shareDone')}
          </button>
        </div>
      </div>
    </div>
  );
}
