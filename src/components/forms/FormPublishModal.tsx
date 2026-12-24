import { useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, Globe, Hash, Loader2, Lock } from 'lucide-react';
import type { FormDefinition } from '../../lib/forms/types';
import { ExpressiveDialog } from '../expressive/ExpressiveDialog';
import { FormSwitch } from './FormBanner';

interface FormPublishModalProps {
  open: boolean;
  form: FormDefinition;
  responseCount: number;
  latestVersion: number | null;
  lastPublishedAt: number | null;
  hasUnpublishedChanges: boolean;
  primaryColor: string;
  onPublish: (patch: {
    acceptingResponses: boolean;
    closedMessage: string;
    closeAt: number | null;
    maxResponses: number | null;
  }) => Promise<void>;
  onUnpublish: () => Promise<void>;
  onSaveSettingsOnly: (patch: {
    acceptingResponses: boolean;
    closedMessage: string;
    closeAt: number | null;
    maxResponses: number | null;
  }) => Promise<void>;
  onOpenShareResponders: () => void;
  onClose: () => void;
}

function epochToDatetimeLocal(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return '';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function FormPublishModal({
  open,
  form,
  responseCount,
  latestVersion,
  lastPublishedAt,
  hasUnpublishedChanges,
  primaryColor,
  onPublish,
  onUnpublish,
  onSaveSettingsOnly,
  onOpenShareResponders,
  onClose,
}: FormPublishModalProps) {
  const [accepting, setAccepting] = useState(form.settings.acceptingResponses);
  const [closedMessage, setClosedMessage] = useState(form.settings.closedMessage ?? '');
  const [useDeadline, setUseDeadline] = useState(Boolean(form.settings.closeAt));
  const [closeAtStr, setCloseAtStr] = useState(epochToDatetimeLocal(form.settings.closeAt));
  const [useLimit, setUseLimit] = useState(Boolean(form.settings.maxResponses));
  const [maxRespStr, setMaxRespStr] = useState(form.settings.maxResponses ? String(form.settings.maxResponses) : '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAccepting(form.settings.acceptingResponses);
    setClosedMessage(form.settings.closedMessage ?? '');
    setUseDeadline(Boolean(form.settings.closeAt));
    setCloseAtStr(epochToDatetimeLocal(form.settings.closeAt));
    setUseLimit(Boolean(form.settings.maxResponses));
    setMaxRespStr(form.settings.maxResponses ? String(form.settings.maxResponses) : '');
  }, [open, form.settings]);

  const isPublished = Boolean(form.publish?.published && latestVersion);
  const responderAccess = form.publish?.responderAccess ?? 'anyone';

  const buildPatch = () => {
    const parsedDate = useDeadline && closeAtStr ? Date.parse(closeAtStr) : NaN;
    const parsedMax = useLimit && maxRespStr ? Math.round(Number(maxRespStr)) : NaN;
    return {
      acceptingResponses: accepting,
      closedMessage: closedMessage.trim(),
      closeAt: Number.isFinite(parsedDate) && parsedDate > 0 ? parsedDate : null,
      maxResponses: Number.isFinite(parsedMax) && parsedMax >= 1 ? parsedMax : null,
    };
  };

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ExpressiveDialog
      open={open}
      onClose={onClose}
      title={isPublished ? 'Published options' : 'Publish form'}
      subtitle={
        isPublished && lastPublishedAt
          ? `Version ${latestVersion} published ${new Date(lastPublishedAt).toLocaleString()}${hasUnpublishedChanges ? ' · Unpublished draft changes' : ''}`
          : 'Publishing creates a live snapshot so future draft edits do not disrupt respondents.'
      }
      icon={<CheckCircle2 className="w-5 h-5" style={{ color: primaryColor }} />}
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div>
            {isPublished && (
              <button
                type="button"
                disabled={busy}
                onClick={() => runAction(async () => { await onUnpublish(); onClose(); })}
                className="px-3.5 py-2 rounded-full text-[13px] font-medium text-[#D93025] hover:bg-[#FCE8E6] disabled:opacity-50 cursor-pointer"
              >
                Unpublish
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isPublished && (
              <button
                type="button"
                disabled={busy}
                onClick={() => runAction(async () => { await onSaveSettingsOnly(buildPatch()); onClose(); })}
                className="px-4 py-2 rounded-full text-[13px] font-medium text-[#3C4043] border border-[#DADCE0] hover:bg-[#F1F3F4] disabled:opacity-50 cursor-pointer"
              >
                Save rules
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              data-testid="form-publish-confirm-btn"
              onClick={() => runAction(async () => { await onPublish(buildPatch()); onClose(); })}
              className="px-5 py-2 rounded-full text-[13.5px] font-medium text-white inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: primaryColor }}
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{isPublished ? (hasUnpublishedChanges ? 'Publish updates' : 'Republish') : 'Publish'}</span>
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Accepting responses */}
        <div className="p-3.5 rounded-xl border border-[#E0E0E0] bg-[#FAFAFC] space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[13.5px] font-medium text-[#202124]">Accepting responses</div>
              <div className="text-[12px] text-[#5F6368]">
                {responseCount} {responseCount === 1 ? 'response' : 'responses'} collected so far
              </div>
            </div>
            <FormSwitch
              checked={accepting}
              onChange={setAccepting}
              label="Accepting responses"
              accent={primaryColor}
              testId="publish-accepting-toggle"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="publish-closed-msg" className="block text-[12px] font-medium text-[#5F6368]">
              Custom closed message (shown when closed)
            </label>
            <input
              id="publish-closed-msg"
              type="text"
              value={closedMessage}
              onChange={(e) => setClosedMessage(e.target.value)}
              placeholder="This form is no longer accepting responses."
              className="w-full h-9 px-3 rounded-lg border border-[#DADCE0] bg-white text-[13px] outline-none"
            />
          </div>
        </div>

        {/* Close at specific date/time */}
        <div className="p-3.5 rounded-xl border border-[#E0E0E0] space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[13.5px] font-medium text-[#202124]">
              <CalendarClock className="w-4 h-4 text-[#5F6368]" />
              <span>Close at specific date &amp; time</span>
            </div>
            <FormSwitch
              checked={useDeadline}
              onChange={setUseDeadline}
              label="Close at date and time"
              accent={primaryColor}
            />
          </div>
          {useDeadline && (
            <input
              type="datetime-local"
              value={closeAtStr}
              onChange={(e) => setCloseAtStr(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#DADCE0] text-[13px] outline-none"
            />
          )}
        </div>

        {/* Close after N responses */}
        <div className="p-3.5 rounded-xl border border-[#E0E0E0] space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[13.5px] font-medium text-[#202124]">
              <Hash className="w-4 h-4 text-[#5F6368]" />
              <span>Close after response limit</span>
            </div>
            <FormSwitch
              checked={useLimit}
              onChange={setUseLimit}
              label="Close after maximum responses"
              accent={primaryColor}
            />
          </div>
          {useLimit && (
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={1000000}
                value={maxRespStr}
                onChange={(e) => setMaxRespStr(e.target.value)}
                placeholder="e.g. 100"
                className="w-32 h-9 px-3 rounded-lg border border-[#DADCE0] text-[13px] tabular-nums outline-none"
              />
              <span className="text-[12.5px] text-[#5F6368]">responses maximum</span>
            </div>
          )}
        </div>

        {/* Responder access summary */}
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenShareResponders();
          }}
          className="w-full p-3.5 rounded-xl border border-[#E0E0E0] hover:bg-[#F8F9FA] flex items-center justify-between text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            {responderAccess === 'restricted' ? (
              <Lock className="w-4 h-4 text-[#5F6368]" />
            ) : (
              <Globe className="w-4 h-4" style={{ color: primaryColor }} />
            )}
            <div>
              <div className="text-[13.5px] font-medium text-[#202124]">
                Responders: {responderAccess === 'restricted' ? 'Restricted allowlist' : 'Anyone with the link'}
              </div>
              <div className="text-[12px] text-[#5F6368]">
                {responderAccess === 'restricted'
                  ? `${form.publish?.allowedResponders?.length ?? 0} allowed email(s)`
                  : 'Click to change responder access'}
              </div>
            </div>
          </div>
          <span className="text-[12.5px] font-medium" style={{ color: primaryColor }}>Manage</span>
        </button>
      </div>
    </ExpressiveDialog>
  );
}
