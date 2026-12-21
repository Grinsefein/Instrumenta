import type { ReactNode } from 'react';

export interface MobileToolbarAction {
  id: string;
  label: string;
  icon: ReactNode;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

interface MobileFloatingToolbarProps {
  actions: MobileToolbarAction[];
  accent?: string;
  accentTint?: string;
  primaryAction?: MobileToolbarAction;
}

export function MobileFloatingToolbar({
  actions,
  accent = '#0B57D0',
  accentTint = '#D3E3FD',
  primaryAction,
}: MobileFloatingToolbarProps) {
  return (
    <div
      className="md:hidden fixed bottom-3 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-24px)] flex items-center gap-2 no-print pb-[env(safe-area-inset-bottom)]"
      aria-label="Quick formatting toolbar"
    >
      <div className="flex items-center gap-0.5 px-2 py-1.5 rounded-full bg-[#F8FAFD]/95 backdrop-blur-md shadow-[0_6px_24px_rgba(15,23,42,0.16)] border border-[#DCE2EA] overflow-x-auto thin-scrollbar">
        {actions.map((action) => (
          <button
            key={action.id}
            type="button"
            disabled={action.disabled}
            aria-label={action.label}
            title={action.label}
            onClick={action.onClick}
            style={action.active ? { backgroundColor: accentTint, color: accent } : undefined}
            className={`min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-colors shrink-0 disabled:opacity-35 ${
              action.active ? '' : 'text-[#444746] hover:bg-[#E7EDF6]'
            }`}
          >
            {action.icon}
          </button>
        ))}
      </div>
      {primaryAction && (
        <button
          type="button"
          disabled={primaryAction.disabled}
          aria-label={primaryAction.label}
          title={primaryAction.label}
          onClick={primaryAction.onClick}
          style={{ backgroundColor: accent }}
          className="w-12 h-12 rounded-2xl text-white shadow-[0_6px_20px_rgba(15,23,42,0.22)] flex items-center justify-center shrink-0 active:scale-95 transition-transform disabled:opacity-40"
        >
          {primaryAction.icon}
        </button>
      )}
    </div>
  );
}
