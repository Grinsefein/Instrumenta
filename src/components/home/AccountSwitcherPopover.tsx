import { useEffect, useRef, useState } from 'react';
import {
  X,
  HardDrive,
  LogIn,
  LogOut,
  Pencil,
  UserPlus,
} from 'lucide-react';
import type { UserProfile } from '../../lib/types';
import { getInitials } from '../../lib/userProfile';
import { useI18n } from '../../lib/i18n';

interface AccountSwitcherPopoverProps {
  open: boolean;
  user: UserProfile;
  isAuthenticated: boolean;
  onClose: () => void;
  onOpenAuth: () => void;
  onEditLocalProfile: () => void;
  onSignOut: () => void;
  onOpenStorageManager: () => void;
  onOpenLegal: (kind: 'privacy' | 'terms') => void;
}

function formatStorageSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

export function AccountSwitcherPopover({
  open,
  user,
  isAuthenticated,
  onClose,
  onOpenAuth,
  onEditLocalProfile,
  onSignOut,
  onOpenStorageManager,
  onOpenLegal,
}: AccountSwitcherPopoverProps) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [usageBytes, setUsageBytes] = useState<number | null>(null);
  const [quotaBytes, setQuotaBytes] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    (async () => {
      try {
        if (navigator.storage?.estimate) {
          const est = await navigator.storage.estimate();
          if (!active) return;
          setUsageBytes(est.usage ?? 0);
          setQuotaBytes(est.quota ?? 0);
        }
      } catch {
        // Ignore restricted storage APIs
      }
    })();

    const onPointerDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        const target = e.target as HTMLElement | null;
        if (target?.closest('[data-account-trigger="true"]')) return;
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const hasQuota = usageBytes !== null && quotaBytes !== null && quotaBytes > 0;
  const pctRaw = hasQuota ? (usageBytes / quotaBytes) * 100 : 0;
  const pctDisplay = pctRaw > 0 && pctRaw < 1 ? '<1' : String(Math.round(pctRaw));
  const barWidth = hasQuota ? Math.max(pctRaw > 0 ? 3 : 0, Math.min(100, pctRaw)) : 0;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Account and storage"
      data-testid="account-switcher-popover"
      className="fixed right-3 sm:right-4 top-[58px] z-[85] w-[348px] max-w-[calc(100vw-24px)] rounded-[28px] bg-[#E9EEF6] shadow-[0_6px_28px_rgba(31,31,31,0.18),0_1px_4px_rgba(31,31,31,0.08)] p-3.5 animate-m3-pop"
    >
      {/* Close button */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close account popover"
        className="absolute top-3 right-3 w-8 h-8 rounded-full flex items-center justify-center text-[#444746] hover:bg-[#DCE4F0] transition-colors cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>

      {/* Active account card */}
      <div className="pt-2 px-2 pb-3 flex flex-col items-center text-center">
        <div className="relative">
          <div
            style={{ backgroundColor: user.color }}
            className="w-16 h-16 rounded-full text-white text-xl font-medium flex items-center justify-center select-none"
          >
            {getInitials(user.name)}
          </div>
          {!isAuthenticated && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onEditLocalProfile();
              }}
              aria-label={t('profileTitle')}
              className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-white text-[#1F1F1F] shadow-sm flex items-center justify-center hover:bg-[#F1F3F4] cursor-pointer"
            >
              <Pencil className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="mt-2.5 text-[16px] font-medium text-[#1F1F1F] leading-snug max-w-full truncate px-4">
          {user.name}
        </div>
        <div className="text-[13px] text-[#444746] max-w-full truncate px-4">
          {user.email}
        </div>

        <button
          type="button"
          data-testid="account-manage-button"
          onClick={() => {
            onClose();
            if (isAuthenticated) {
              onOpenStorageManager();
            } else {
              onEditLocalProfile();
            }
          }}
          className="mt-3.5 px-5 py-2 rounded-full border border-[#747775] text-[14px] font-medium text-[#0B57D0] hover:bg-[#DCE4F0] transition-colors cursor-pointer"
        >
          {isAuthenticated ? t('manageAccount') : t('profileTitle')}
        </button>
      </div>

      {/* Real auth actions — no mock accounts, no paid upsells */}
      <div className="rounded-[24px] bg-white overflow-hidden divide-y divide-[#E9EEF6]">
        {isAuthenticated ? (
          <>
            <button
              type="button"
              data-testid="account-switch-button"
              onClick={() => {
                onClose();
                onOpenAuth();
              }}
              className="w-full px-4 py-3.5 flex items-center gap-3.5 text-[14px] font-medium text-[#1F1F1F] hover:bg-[#F8FAFD] transition-colors cursor-pointer text-left"
            >
              <UserPlus className="w-4.5 h-4.5 text-[#444746] shrink-0" />
              <span>Switch account</span>
            </button>
            <button
              type="button"
              data-testid="account-signout-button"
              onClick={() => {
                onClose();
                onSignOut();
              }}
              className="w-full px-4 py-3.5 flex items-center gap-3.5 text-[14px] font-medium text-[#1F1F1F] hover:bg-[#F8FAFD] transition-colors cursor-pointer text-left"
            >
              <LogOut className="w-4.5 h-4.5 text-[#444746] shrink-0" />
              <span>Sign out</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            data-testid="account-signin-button"
            onClick={() => {
              onClose();
              onOpenAuth();
            }}
            className="w-full px-4 py-3.5 flex items-center gap-3.5 text-[14px] font-medium text-[#1F1F1F] hover:bg-[#F8FAFD] transition-colors cursor-pointer text-left"
          >
            <LogIn className="w-4.5 h-4.5 text-[#0B57D0] shrink-0" />
            <span>Sign in or create account</span>
          </button>
        )}
      </div>

      {/* Real browser local storage quota card */}
      <button
        type="button"
        data-testid="account-storage-quota"
        onClick={() => {
          onClose();
          onOpenStorageManager();
        }}
        className="mt-2.5 w-full rounded-[24px] bg-white px-4 py-3.5 hover:bg-[#F8FAFD] transition-colors cursor-pointer text-left space-y-2"
      >
        <div className="flex items-center gap-3 text-[13.5px] font-medium text-[#1F1F1F]">
          <HardDrive className="w-4.5 h-4.5 text-[#444746] shrink-0" />
          <span className="tabular-nums truncate">
            {hasQuota
              ? `${pctDisplay}% of ${formatStorageSize(quotaBytes)} used`
              : usageBytes !== null
                ? `${formatStorageSize(usageBytes)} local storage used`
                : t('localStorageLabel')}
          </span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-[#E9EEF6] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#0B57D0] transition-all duration-300"
            style={{ width: `${barWidth}%` }}
          />
        </div>
        {hasQuota && (
          <div className="text-[11.5px] text-[#5F6368] tabular-nums">
            {formatStorageSize(usageBytes)} cached locally on this device
          </div>
        )}
      </button>

      {/* Bottom quiet links */}
      <div className="pt-3 pb-1 flex items-center justify-center gap-2 text-[12px] text-[#444746]">
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenLegal('privacy');
          }}
          className="px-2 py-1 rounded hover:bg-[#DCE4F0] cursor-pointer"
        >
          {t('privacy')}
        </button>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenLegal('terms');
          }}
          className="px-2 py-1 rounded hover:bg-[#DCE4F0] cursor-pointer"
        >
          {t('terms')}
        </button>
      </div>
    </div>
  );
}
