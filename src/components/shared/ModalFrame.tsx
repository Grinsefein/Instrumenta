import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalFrameProps {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  onRestoreFocus?: () => void;
  maxWidth?: string;
  testId?: string;
  children: ReactNode;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ModalFrame({
  title,
  subtitle,
  icon,
  footer,
  onClose,
  onRestoreFocus,
  maxWidth = 'max-w-lg',
  testId,
  children,
}: ModalFrameProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const restoreTargetRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    restoreTargetRef.current = document.activeElement as HTMLElement | null;
    const raf = window.requestAnimationFrame(() => {
      const firstInput = containerRef.current?.querySelector<HTMLElement>(
        'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [data-autofocus="true"], button:not([disabled])',
      );
      firstInput?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'Tab' && containerRef.current) {
        const nodes = Array.from(
          containerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (nodes.length === 0) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !containerRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last || !containerRef.current.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown, true);
      window.requestAnimationFrame(() => {
        if (onRestoreFocus) {
          onRestoreFocus();
        } else {
          restoreTargetRef.current?.focus?.();
        }
      });
    };
  }, [onClose, onRestoreFocus]);

  return (
    <div
      className="no-print fixed inset-0 z-[90] bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center p-4 animate-m3-scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid={testId}
        className={`w-full ${maxWidth} max-h-[86vh] flex flex-col bg-white rounded-[22px] border border-[#E1E3E1] shadow-[0_18px_50px_rgba(15,23,42,0.22)] overflow-hidden animate-m3-pop`}
      >
        <div className="px-5 py-4 border-b border-[#E8EAED] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            {icon ? <span className="mt-0.5 shrink-0">{icon}</span> : null}
            <div className="min-w-0">
              <h2 className="font-display text-[17px] font-semibold text-[#1F1F1F] leading-snug truncate">
                {title}
              </h2>
              {subtitle ? <p className="text-xs text-[#5F6368] mt-0.5">{subtitle}</p> : null}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-full text-[#5F6368] hover:bg-[#EDF2FA] hover:text-[#1F1F1F] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto thin-scrollbar flex-1 min-h-0">{children}</div>
        {footer ? (
          <div className="px-5 py-3 border-t border-[#E8EAED] bg-[#FAFAFB] shrink-0">{footer}</div>
        ) : null}
      </div>
    </div>
  );
}
