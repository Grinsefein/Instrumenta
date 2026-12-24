import { useEffect, useState } from 'react';
import { Globe, Lock, Plus, ShieldCheck, Trash2, Users } from 'lucide-react';
import type { DocMeta } from '../../lib/types';
import type { FormDefinition } from '../../lib/forms/types';
import { isValidEmail } from '../../lib/forms/engine';
import { ExpressiveDialog } from '../expressive/ExpressiveDialog';

interface FormShareModalProps {
  open: boolean;
  initialTab?: 'editors' | 'responders';
  meta: DocMeta;
  form: FormDefinition;
  primaryColor: string;
  onSaveResponderAccess: (access: { responderAccess: 'anyone' | 'restricted'; allowedResponders: string[] }) => Promise<void>;
  onOpenFullEditorShare: () => void;
  onClose: () => void;
}

export function FormShareModal({
  open,
  initialTab = 'editors',
  meta,
  form,
  primaryColor,
  onSaveResponderAccess,
  onOpenFullEditorShare,
  onClose,
}: FormShareModalProps) {
  const [tab, setTab] = useState<'editors' | 'responders'>(initialTab);
  const [mode, setMode] = useState<'anyone' | 'restricted'>(form.publish?.responderAccess ?? 'anyone');
  const [emails, setEmails] = useState<string[]>(form.publish?.allowedResponders ?? []);
  const [newEmail, setNewEmail] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setMode(form.publish?.responderAccess ?? 'anyone');
    setEmails(form.publish?.allowedResponders ?? []);
    setNewEmail('');
    setErr(null);
  }, [open, initialTab, form.publish?.responderAccess, form.publish?.allowedResponders]);

  const addEmail = () => {
    const clean = newEmail.trim().toLowerCase();
    if (!clean) return;
    if (!isValidEmail(clean)) {
      setErr('Please enter a valid email address.');
      return;
    }
    if (emails.includes(clean)) {
      setErr('Email is already on the list.');
      return;
    }
    setErr(null);
    setEmails((prev) => [...prev, clean]);
    setNewEmail('');
  };

  const saveResponders = async () => {
    setSaving(true);
    try {
      await onSaveResponderAccess({ responderAccess: mode, allowedResponders: emails });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ExpressiveDialog
      open={open}
      onClose={onClose}
      title={`Share "${meta.title}"`}
      subtitle="Manage who can edit this form separately from who can submit responses."
      icon={<Users className="w-5 h-5" style={{ color: primaryColor }} />}
      maxWidthClass="max-w-lg"
      footer={
        tab === 'responders' ? (
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full text-[13.5px] font-medium text-[#3C4043] hover:bg-[#F1F3F4] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              data-testid="form-save-responder-access-btn"
              onClick={saveResponders}
              className="px-5 py-2 rounded-full text-[13.5px] font-medium text-white disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: primaryColor }}
            >
              {saving ? 'Saving…' : 'Save responder access'}
            </button>
          </div>
        ) : (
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
              onClick={() => {
                onClose();
                onOpenFullEditorShare();
              }}
              className="px-5 py-2 rounded-full text-[13.5px] font-medium text-white cursor-pointer"
              style={{ backgroundColor: primaryColor }}
            >
              Manage collaborators
            </button>
          </div>
        )
      }
    >
      <div className="space-y-4">
        {/* Split Tabs */}
        <div className="flex gap-1 p-1 rounded-full bg-[#F1F3F4]" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'editors'}
            onClick={() => setTab('editors')}
            className={`flex-1 py-1.5 rounded-full text-[13px] font-medium transition-colors cursor-pointer ${
              tab === 'editors' ? 'bg-white text-[#202124] shadow-sm' : 'text-[#5F6368] hover:text-[#202124]'
            }`}
          >
            Editors
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'responders'}
            onClick={() => setTab('responders')}
            className={`flex-1 py-1.5 rounded-full text-[13px] font-medium transition-colors cursor-pointer ${
              tab === 'responders' ? 'bg-white text-[#202124] shadow-sm' : 'text-[#5F6368] hover:text-[#202124]'
            }`}
          >
            Responders
          </button>
        </div>

        {tab === 'editors' ? (
          <div className="space-y-3">
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F8F9FA] border border-[#E0E0E0] text-[12.5px] text-[#5F6368]">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" style={{ color: primaryColor }} />
              <span>
                Editors can modify questions, view responses, and publish snapshots. Collaborators are managed with full role, invite, and ownership controls.
              </span>
            </div>

            <div className="divide-y divide-[#ECEEF1] border border-[#E0E0E0] rounded-xl overflow-hidden">
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white">
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-[#202124] truncate">{meta.ownerName || meta.ownerEmail}</div>
                  <div className="text-[11.5px] text-[#5F6368] truncate">{meta.ownerEmail}</div>
                </div>
                <span className="text-[11.5px] font-medium text-[#5F6368] shrink-0">Owner</span>
              </div>
              {(meta.sharedWith ?? []).map((entry) => (
                <div key={entry.email} className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white">
                  <div className="min-w-0">
                    <div className="text-[13px] text-[#202124] truncate">{entry.name || entry.email}</div>
                    <div className="text-[11.5px] text-[#5F6368] truncate">{entry.email}</div>
                  </div>
                  <span className="text-[11.5px] capitalize text-[#5F6368] shrink-0">{entry.role}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setMode('anyone')}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  mode === 'anyone' ? 'border-[#202124]/40 bg-[#FAF8FD]' : 'border-[#E0E0E0] hover:bg-[#F8F9FA]'
                }`}
              >
                <div className="flex items-center gap-2 text-[13.5px] font-medium text-[#202124]">
                  <Globe className="w-4 h-4" style={{ color: primaryColor }} />
                  Anyone with the link
                </div>
                <p className="mt-1 text-[11.5px] text-[#5F6368]">Open to any visitor holding the form or short link.</p>
              </button>
              <button
                type="button"
                onClick={() => setMode('restricted')}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  mode === 'restricted' ? 'border-[#202124]/40 bg-[#FAF8FD]' : 'border-[#E0E0E0] hover:bg-[#F8F9FA]'
                }`}
              >
                <div className="flex items-center gap-2 text-[13.5px] font-medium text-[#202124]">
                  <Lock className="w-4 h-4" style={{ color: primaryColor }} />
                  Restricted
                </div>
                <p className="mt-1 text-[11.5px] text-[#5F6368]">Only signed-in users on the allowlist (plus editors).</p>
              </button>
            </div>

            {mode === 'restricted' && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addEmail();
                      }
                    }}
                    placeholder="Add responder email (e.g. alex@company.com)"
                    className="flex-1 h-9 px-3 rounded-lg border border-[#DADCE0] text-[13px] outline-none"
                  />
                  <button
                    type="button"
                    onClick={addEmail}
                    className="h-9 px-3 rounded-lg border border-[#DADCE0] text-[13px] font-medium text-[#202124] hover:bg-[#F1F3F4] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" /> Add
                  </button>
                </div>
                {err && <p className="text-[12px] text-[#D93025]">{err}</p>}
                {emails.length === 0 ? (
                  <p className="text-[12.5px] text-[#5F6368] py-2">No responders added yet. Only editors can open this form.</p>
                ) : (
                  <div className="max-h-44 overflow-y-auto divide-y divide-[#ECEEF1] border border-[#E0E0E0] rounded-lg">
                    {emails.map((email) => (
                      <div key={email} className="px-3 py-2 flex items-center justify-between gap-2 text-[13px]">
                        <span className="truncate text-[#202124]">{email}</span>
                        <button
                          type="button"
                          onClick={() => setEmails((prev) => prev.filter((x) => x !== email))}
                          aria-label={`Remove ${email}`}
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#FCE8E6] hover:text-[#D93025] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </ExpressiveDialog>
  );
}
