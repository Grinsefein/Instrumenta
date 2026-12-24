import { useEffect, useState } from 'react';
import { Check, Code2, Copy, ExternalLink, Link2, Sparkles } from 'lucide-react';
import { ExpressiveDialog } from '../expressive/ExpressiveDialog';

interface FormSendDialogProps {
  open: boolean;
  formId: string;
  shortSlug?: string | null;
  primaryColor: string;
  acceptingResponses: boolean;
  onOpenPrefill: () => void;
  onOpenEmbed: () => void;
  onOpenLive: (useShort: boolean) => void;
  onClose: () => void;
}

export function FormSendDialog({
  open,
  formId,
  shortSlug,
  primaryColor,
  acceptingResponses,
  onOpenPrefill,
  onOpenEmbed,
  onOpenLive,
  onClose,
}: FormSendDialogProps) {
  const [copied, setCopied] = useState(false);
  const [shortenUrl, setShortenUrl] = useState(Boolean(shortSlug));

  useEffect(() => {
    if (open) {
      setShortenUrl(Boolean(shortSlug));
    }
  }, [open, shortSlug]);

  const fullUrl = `${window.location.origin}/forms/${encodeURIComponent(formId)}/view`;
  const shortUrl = shortSlug ? `${window.location.origin}/f/${encodeURIComponent(shortSlug)}` : fullUrl;
  const shareUrl = shortenUrl && shortSlug ? shortUrl : fullUrl;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = shareUrl;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(ta);
      }
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <ExpressiveDialog
      open={open}
      onClose={onClose}
      title="Copy responder link"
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
            data-testid="form-copy-link-btn"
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
              onClick={() => onOpenLive(shortenUrl && Boolean(shortSlug))}
              title="Open respondent view"
              className="h-10 px-3 rounded-lg border border-[#DADCE0] text-[#3C4043] hover:bg-[#F1F3F4] inline-flex items-center gap-1.5 text-[13px] shrink-0 cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
              <span className="hidden sm:inline">Open</span>
            </button>
          </div>
          <label className="mt-2.5 inline-flex items-center gap-2 text-[13px] text-[#3C4043] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={shortenUrl && Boolean(shortSlug)}
              disabled={!shortSlug}
              onChange={(e) => setShortenUrl(e.target.checked)}
              className="w-4 h-4 rounded"
              style={{ accentColor: primaryColor }}
            />
            <span>Shorten URL {shortSlug ? '' : '(publish form first to generate a short link)'}</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPrefill();
            }}
            className="px-3.5 py-3 rounded-xl border border-[#E0E0E0] hover:bg-[#F8F9FA] flex items-center gap-2.5 text-left transition-colors cursor-pointer"
          >
            <Sparkles className="w-4 h-4 shrink-0" style={{ color: primaryColor }} />
            <span className="min-w-0">
              <span className="block text-[13px] font-medium text-[#202124]">Pre-filled link</span>
              <span className="block text-[11.5px] text-[#5F6368] truncate">?entry.id=... builder</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenEmbed();
            }}
            className="px-3.5 py-3 rounded-xl border border-[#E0E0E0] hover:bg-[#F8F9FA] flex items-center gap-2.5 text-left transition-colors cursor-pointer"
          >
            <Code2 className="w-4 h-4 shrink-0" style={{ color: primaryColor }} />
            <span className="min-w-0">
              <span className="block text-[13px] font-medium text-[#202124]">Embed HTML</span>
              <span className="block text-[11.5px] text-[#5F6368] truncate">Safe &lt;iframe&gt; snippet</span>
            </span>
          </button>
        </div>
      </div>
    </ExpressiveDialog>
  );
}
