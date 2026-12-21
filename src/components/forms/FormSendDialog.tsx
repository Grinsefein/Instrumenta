import { useState } from 'react';
import { Check, Copy, ExternalLink, Link2, Sparkles } from 'lucide-react';
import { ExpressiveDialog } from '../expressive/ExpressiveDialog';

interface FormSendDialogProps {
  open: boolean;
  formId: string;
  primaryColor: string;
  acceptingResponses: boolean;
  onOpenPrefill: () => void;
  onOpenLive: () => void;
  onClose: () => void;
}

export function FormSendDialog({
  open,
  formId,
  primaryColor,
  acceptingResponses,
  onOpenPrefill,
  onOpenLive,
  onClose,
}: FormSendDialogProps) {
  const [copied, setCopied] = useState(false);
  const shareUrl = `${window.location.origin}/forms/${encodeURIComponent(formId)}/view`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // Fallback ignored in restricted clipboard contexts
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <ExpressiveDialog
      open={open}
      onClose={onClose}
      title="Send form"
      subtitle={acceptingResponses ? 'Share this link to collect live responses.' : 'This form is currently closed to new responses.'}
      icon={<Link2 className="w-5 h-5" style={{ color: primaryColor }} />}
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full text-[13.5px] font-medium text-[#3C4043] hover:bg-[#F1F3F4] cursor-pointer"
          >
            Done
          </button>
          <button
            type="button"
            onClick={copyLink}
            className="px-5 py-2 rounded-full text-[13.5px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: primaryColor }}
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied link' : 'Copy link'}</span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <label htmlFor="form-share-url" className="block text-[12px] font-medium text-[#5F6368] mb-1.5">
            Respondent link
          </label>
          <div className="flex items-center gap-2">
            <input
              id="form-share-url"
              type="text"
              readOnly
              value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 h-10 px-3 rounded-lg border border-[#DADCE0] bg-[#F8F9FA] text-[13px] font-mono text-[#202124] outline-none"
            />
            <button
              type="button"
              onClick={onOpenLive}
              title="Open respondent view"
              className="h-10 px-3 rounded-lg border border-[#DADCE0] text-[#3C4043] hover:bg-[#F1F3F4] inline-flex items-center gap-1.5 text-[13px] shrink-0 cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
              <span className="hidden sm:inline">Open</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenPrefill();
          }}
          className="w-full px-4 py-3 rounded-xl border border-[#E0E0E0] hover:bg-[#F8F9FA] flex items-center justify-between text-left transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-3 min-w-0">
            <Sparkles className="w-4.5 h-4.5 shrink-0" style={{ color: primaryColor }} />
            <span className="min-w-0">
              <span className="block text-[13.5px] font-medium text-[#202124]">Get pre-filled link</span>
              <span className="block text-[12px] text-[#5F6368]">Pre-select answers and share a customized URL</span>
            </span>
          </span>
        </button>
      </div>
    </ExpressiveDialog>
  );
}
