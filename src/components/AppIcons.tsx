import type { DocKind } from '../lib/types';

export function KindGlyph({ kind, className = 'w-6 h-6' }: { kind: DocKind; className?: string }) {
  if (kind === 'doc') {
    return (
      <svg viewBox="0 0 28 28" className={className} fill="none" aria-hidden="true">
        <rect x="4" y="2" width="20" height="24" rx="3" fill="#1A73E8" />
        <rect x="8.5" y="9" width="11" height="2" rx="1" fill="#FFFFFF" />
        <rect x="8.5" y="13.5" width="11" height="2" rx="1" fill="#FFFFFF" />
        <rect x="8.5" y="18" width="7.5" height="2" rx="1" fill="#FFFFFF" />
      </svg>
    );
  }
  if (kind === 'sheet') {
    return (
      <svg viewBox="0 0 28 28" className={className} fill="none" aria-hidden="true">
        <rect x="4" y="2" width="20" height="24" rx="3" fill="#0F9D58" />
        <rect x="8" y="9" width="12" height="10" rx="1" stroke="#FFFFFF" strokeWidth="1.6" />
        <line x1="8" y1="14" x2="20" y2="14" stroke="#FFFFFF" strokeWidth="1.5" />
        <line x1="13" y1="9" x2="13" y2="19" stroke="#FFFFFF" strokeWidth="1.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 28 28" className={className} fill="none" aria-hidden="true">
      <rect x="4" y="2" width="20" height="24" rx="3" fill="#E37400" />
      <rect x="8" y="9.5" width="12" height="9" rx="1" stroke="#FFFFFF" strokeWidth="1.6" />
      <line x1="11" y1="12.5" x2="17" y2="12.5" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="11" y1="15.5" x2="15" y2="15.5" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function WorkdeskMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true">
      <rect x="2" y="2" width="28" height="28" rx="7" fill="#0F172A" />
      <rect x="7" y="8" width="5.5" height="16" rx="1.5" fill="#60A5FA" />
      <rect x="14" y="8" width="11" height="7" rx="1.5" fill="#34D399" />
      <rect x="14" y="17" width="11" height="7" rx="1.5" fill="#FBBF24" />
    </svg>
  );
}

export function formatRelativeTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 45000) return 'Just now';
  if (diff < 3600000) return `${Math.max(1, Math.floor(diff / 60000))}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  const d = new Date(ts);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function kindLabel(kind: DocKind): string {
  if (kind === 'doc') return 'Doc';
  if (kind === 'sheet') return 'Sheet';
  return 'Slide deck';
}
