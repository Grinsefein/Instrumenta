import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { HardDrive, X, Eye, EyeOff } from 'lucide-react';
import { LanguageSwitcher, useI18n } from '../../lib/i18n';

interface SettingsModalProps {
  open: boolean;
  hideTemplates: boolean;
  onToggleHideTemplates: () => void;
  onOpenStorageManager: () => void;
  onClose: () => void;
}

export function HomeSettingsModal({
  open,
  hideTemplates,
  onToggleHideTemplates,
  onOpenStorageManager,
  onClose,
}: SettingsModalProps) {
  const { t } = useI18n();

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
      aria-label={t('settings')}
      onClick={onClose}
      className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4 animate-m3-scrim"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white rounded-[24px] shadow-[0_16px_48px_rgba(15,23,42,0.2)] border border-[#E0E0E0] overflow-hidden animate-m3-pop"
      >
        <div className="px-6 pt-5 pb-3 flex items-center justify-between border-b border-[#E8EAED]">
          <h2 className="font-display text-lg font-medium text-[#202124]">{t('settings')}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[14px] font-medium text-[#202124]">{t('language')}</div>
              <div className="text-xs text-[#5F6368]">Interface display language</div>
            </div>
            <LanguageSwitcher />
          </div>

          <div className="border-t border-[#E8EAED] pt-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {hideTemplates ? (
                <EyeOff className="w-4.5 h-4.5 text-[#5F6368] shrink-0" />
              ) : (
                <Eye className="w-4.5 h-4.5 text-[#5F6368] shrink-0" />
              )}
              <div>
                <div className="text-[14px] font-medium text-[#202124]">Templates on home</div>
                <div className="text-xs text-[#5F6368]">Display recent templates strip above files</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleHideTemplates}
              className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 cursor-pointer ${
                !hideTemplates ? 'bg-[#0B57D0] justify-end' : 'bg-[#C4C7C5] justify-start'
              }`}
              aria-label="Toggle templates visibility"
            >
              <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
            </button>
          </div>

          <div className="border-t border-[#E8EAED] pt-4">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenStorageManager();
              }}
              className="w-full px-4 py-3 rounded-2xl bg-[#F0F4F9] hover:bg-[#E2E8F0] flex items-center gap-3 text-left transition-colors cursor-pointer"
            >
              <HardDrive className="w-4.5 h-4.5 text-[#0B57D0] shrink-0" />
              <div>
                <div className="text-[14px] font-medium text-[#202124]">{t('localStorageLabel')}</div>
                <div className="text-xs text-[#5F6368]">Inspect IndexedDB quota and clear unused caches</div>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function HomeHelpModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();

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
      aria-label={t('helpFeedback')}
      onClick={onClose}
      className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4 animate-m3-scrim"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white rounded-[24px] shadow-[0_16px_48px_rgba(15,23,42,0.2)] border border-[#E0E0E0] overflow-hidden animate-m3-pop"
      >
        <div className="px-6 pt-5 pb-3 flex items-center justify-between border-b border-[#E8EAED]">
          <h2 className="font-display text-lg font-medium text-[#202124]">{t('helpFeedback')}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close help"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-sm text-[#3C4043]">
          <div>
            <div className="font-medium text-[#202124] mb-1.5">Quick tips</div>
            <ul className="space-y-1.5 text-[13px] text-[#5F6368]">
              <li>Type <span className="font-mono text-[#202124]">/chart</span> in Docs to insert live Recharts visuals.</li>
              <li>Start formulas with <span className="font-mono text-[#202124]">=</span> in Sheets for SUM, AVERAGE, COUNT, and IF auto-complete.</li>
              <li>Import local <span className="font-mono text-[#202124]">.docx</span>, <span className="font-mono text-[#202124]">.md</span>, <span className="font-mono text-[#202124]">.csv</span>, or <span className="font-mono text-[#202124]">.xlsx</span> files using the folder button.</li>
            </ul>
          </div>
          <div className="border-t border-[#E8EAED] pt-3 text-[12.5px] text-[#5F6368]">
            Planned updates: richer template library and integration with the standalone Drive repository.
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function HomeLegalModal({
  kind,
  onClose,
}: {
  kind: 'privacy' | 'terms' | null;
  onClose: () => void;
}) {
  const { t } = useI18n();

  useEffect(() => {
    if (!kind) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [kind, onClose]);

  if (!kind) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={kind === 'privacy' ? t('privacy') : t('terms')}
      onClick={onClose}
      className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4 animate-m3-scrim"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white rounded-[24px] shadow-[0_16px_48px_rgba(15,23,42,0.2)] border border-[#E0E0E0] overflow-hidden animate-m3-pop"
      >
        <div className="px-6 pt-5 pb-3 flex items-center justify-between border-b border-[#E8EAED]">
          <h2 className="font-display text-lg font-medium text-[#202124]">
            {kind === 'privacy' ? t('privacy') : t('terms')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 text-[13.5px] leading-relaxed text-[#5F6368] space-y-3">
          {kind === 'privacy' ? (
            <>
              <p>Documents, spreadsheets, and presentations are stored locally in your browser IndexedDB cache and synced only with your connected workspace server.</p>
              <p>No third-party advertising trackers or paid subscription telemetry are collected.</p>
            </>
          ) : (
            <>
              <p>This workspace is free of paid tiers or upgrade gates. You retain ownership of all files created, imported, or exported within the workspace.</p>
              <p>Use local cache controls inside the account popover or Settings to manage browser storage at any time.</p>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
