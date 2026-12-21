import { useState, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X, Link2 } from 'lucide-react';

interface ExpressiveDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  maxWidthClass?: string;
}

export function ExpressiveDialog({
  open,
  onClose,
  title,
  subtitle,
  icon,
  children,
  footer,
  maxWidthClass = 'max-w-md',
}: ExpressiveDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4 animate-m3-scrim"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${maxWidthClass} bg-[#FCFDFE] rounded-[28px] shadow-[0_16px_48px_rgba(15,23,42,0.18)] border border-[#E1E6EE] overflow-hidden animate-m3-pop`}
      >
        <div className="px-6 pt-5 pb-3 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            {icon && (
              <div className="w-10 h-10 rounded-2xl bg-[#EDF2FA] text-[#0B57D0] flex items-center justify-center shrink-0">
                {icon}
              </div>
            )}
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold text-[#1F1F1F] truncate">{title}</h2>
              {subtitle && <p className="text-xs text-[#5F6368] mt-0.5">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-9 h-9 -mr-2 -mt-1 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#EDF2FA] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 py-2">{children}</div>
        {footer && (
          <div className="px-6 py-4 flex items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

interface LinkInputDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (url: string) => void;
  accent?: string;
}

export function LinkInputDialog({
  open,
  onClose,
  onSubmit,
  accent = '#0B57D0',
}: LinkInputDialogProps) {
  const [draft, setDraft] = useState('https://');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setDraft('https://');
      setError('');
    }
  }, [open]);

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!/^https?:\/\/\S+$/i.test(cleaned)) {
      setError('Enter a valid URL starting with https:// or http://');
      return;
    }
    onSubmit(cleaned);
    onClose();
  };

  return (
    <ExpressiveDialog
      open={open}
      onClose={onClose}
      title="Insert link"
      subtitle="Attach a safe web address to the selected text."
      icon={<Link2 className="w-5 h-5" />}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full text-sm font-medium text-[#444746] hover:bg-[#EDF2FA] transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="expressive-link-form"
            style={{ backgroundColor: accent }}
            className="px-5 py-2 rounded-full text-sm font-medium text-white hover:opacity-90 transition-opacity"
          >
            Apply link
          </button>
        </>
      }
    >
      <form id="expressive-link-form" onSubmit={handleConfirm} className="space-y-2 py-2">
        <label htmlFor="m3-link-url" className="block text-xs font-medium text-[#444746]">
          Destination URL
        </label>
        <input
          id="m3-link-url"
          autoFocus
          type="url"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (error) setError('');
          }}
          placeholder="https://example.com"
          className="w-full px-4 py-2.5 rounded-2xl bg-[#F0F4F9] border border-[#DCE2EA] text-sm text-[#1F1F1F] outline-none focus:border-[#0B57D0] focus:bg-white transition-colors"
        />
        {error && <p className="text-xs text-[#B3261E] font-medium">{error}</p>}
      </form>
    </ExpressiveDialog>
  );
}
