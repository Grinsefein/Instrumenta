import { useState } from 'react';
import { X, Link2, Check, Trash2, UserPlus } from 'lucide-react';
import type { DocMeta, DocRole, PermissionEntry } from '../lib/types';
import { ExpressiveSelect } from './expressive/ExpressiveSelect';

interface ShareDialogProps {
  meta: DocMeta;
  currentRole: DocRole;
  onClose: () => void;
  onSavePermissions: (sharedWith: PermissionEntry[]) => Promise<void>;
  onSwitchPreviewRole: (role: DocRole) => void;
}

export function ShareDialog({
  meta,
  currentRole,
  onClose,
  onSavePermissions,
  onSwitchPreviewRole,
}: ShareDialogProps) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<DocRole>('editor');
  const [copied, setCopied] = useState(false);
  const [entries, setEntries] = useState<PermissionEntry[]>(meta.sharedWith);
  const [saving, setSaving] = useState(false);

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
        role,
        addedAt: Date.now(),
      },
    ];
    setEntries(next);
    setEmail('');
    setSaving(true);
    try {
      await onSavePermissions(next);
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (targetEmail: string, nextRole: DocRole) => {
    const next = entries.map((p) => (p.email === targetEmail ? { ...p, role: nextRole } : p));
    setEntries(next);
    await onSavePermissions(next);
  };

  const handleRemove = async (targetEmail: string) => {
    const next = entries.filter((p) => p.email !== targetEmail);
    setEntries(next);
    await onSavePermissions(next);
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[#FCFDFE] rounded-[28px] border border-[#E1E6EE] shadow-[0_16px_48px_rgba(15,23,42,0.18)] overflow-hidden animate-m3-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 id="share-dialog-title" className="font-display text-base font-semibold text-slate-900 truncate pr-4">
            Share “{meta.title}”
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="p-1 rounded hover:bg-slate-100 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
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
                  { value: 'editor', label: 'Editor', description: 'Can edit and share' },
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
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-500">People with access</h3>
            <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto thin-scrollbar">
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

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <button
            type="button"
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
