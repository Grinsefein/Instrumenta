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
  if (kind === 'form') {
    return (
      <svg viewBox="0 0 28 28" className={className} fill="none" aria-hidden="true">
        <rect x="4" y="2" width="20" height="24" rx="3" fill="#673AB7" />
        <circle cx="9.2" cy="9.8" r="1.4" fill="#FFFFFF" />
        <rect x="12.2" y="8.9" width="8" height="1.8" rx="0.9" fill="#FFFFFF" />
        <circle cx="9.2" cy="14" r="1.4" fill="#FFFFFF" />
        <rect x="12.2" y="13.1" width="8" height="1.8" rx="0.9" fill="#FFFFFF" />
        <circle cx="9.2" cy="18.2" r="1.4" fill="#FFFFFF" />
        <rect x="12.2" y="17.3" width="8" height="1.8" rx="0.9" fill="#FFFFFF" />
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

export function FourColorPlus({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <rect x="21" y="6" width="6" height="18" fill="#EA4335" />
      <rect x="21" y="24" width="6" height="18" fill="#34A853" />
      <rect x="6" y="21" width="18" height="6" fill="#FBBC04" />
      <rect x="24" y="21" width="18" height="6" fill="#4285F4" />
      <rect x="21" y="21" width="6" height="6" fill="#4285F4" />
    </svg>
  );
}

export function DriveGlyph({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path d="M8.7 3.5h6.6l6.7 11.6h-6.6L8.7 3.5Z" fill="#FFBA00" />
      <path d="M8.7 3.5 2 15.1l3.3 5.7 6.7-11.6L8.7 3.5Z" fill="#00AC47" />
      <path d="M5.3 20.8h13.4l3.3-5.7H8.6l-3.3 5.7Z" fill="#0066DA" />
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

export function formatOpenedDate(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function kindLabel(kind: DocKind): string {
  if (kind === 'doc') return 'Doc';
  if (kind === 'sheet') return 'Sheet';
  if (kind === 'form') return 'Form';
  return 'Slide deck';
}
