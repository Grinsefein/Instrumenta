import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  FileText,
  Table2,
  Presentation,
  Smartphone,
  X,
  CheckCircle2,
  WifiOff,
  Sparkles,
} from 'lucide-react';
import { useSnackbar } from './SnackbarProvider';
import { apiFetch } from '../../lib/auth';

interface AndroidAppSpec {
  id: 'scripta' | 'rationes' | 'demonstratio';
  name: string;
  role: string;
  packageId: string;
  accent: string;
  tint: string;
  icon: typeof FileText;
  summary: string;
  highlights: string[];
}

const ANDROID_APPS: AndroidAppSpec[] = [
  {
    id: 'scripta',
    name: 'Scripta',
    role: 'Docs',
    packageId: 'app.workdesk.scripta',
    accent: '#0B57D0',
    tint: '#D3E3FD',
    icon: FileText,
    summary: 'Native rich-block writing editor with floating keyboard toolbar, word count, comments, and Markdown export.',
    highlights: ['Room offline storage', 'WorkManager sync queue', 'Material 3 Expressive 1.5'],
  },
  {
    id: 'rationes',
    name: 'Rationes',
    role: 'Sheets',
    packageId: 'app.workdesk.rationes',
    accent: '#137333',
    tint: '#CEEAD6',
    icon: Table2,
    summary: 'Sticky-header spreadsheet grid with live formula bar, Kotlin evaluator, cell color sheets, and CSV sharing.',
    highlights: ['SUM / AVG / IF engine', 'Offline cell edits', 'Expressive bottom sheets'],
  },
  {
    id: 'demonstratio',
    name: 'Demonstratio',
    role: 'Slides',
    packageId: 'app.workdesk.demonstratio',
    accent: '#C2591A',
    tint: '#FEEFC3',
    icon: Presentation,
    summary: '16:9 native slide canvas with reorderable filmstrip, transition speed slider, speaker notes, and swipe present mode.',
    highlights: ['Live slide transitions', 'Touch canvas editing', 'Full-screen Present Mode'],
  },
];

interface AndroidAppsModalProps {
  open: boolean;
  onClose: () => void;
}

export function AndroidAppsModal({ open, onClose }: AndroidAppsModalProps) {
  const { showSnackbar } = useSnackbar();
  const [downloading, setDownloading] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleDownload = async (app: AndroidAppSpec) => {
    setDownloading(app.id);
    try {
      const res = await apiFetch(`/api/android-bundles/${app.id}`);
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${app.id}-android-compose.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showSnackbar({
        message: `${app.name} Android Studio bundle downloaded.`,
        tone: 'success',
      });
    } catch {
      showSnackbar({
        message: `Could not download ${app.name} project bundle.`,
        tone: 'error',
      });
    } finally {
      setDownloading(null);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Standalone Android Apps"
      onClick={onClose}
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-[2px] sm:p-4 animate-m3-scrim"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-4xl max-h-[90vh] bg-[#FCFDFE] rounded-t-[28px] sm:rounded-[28px] shadow-[0_20px_60px_rgba(15,23,42,0.22)] border border-[#E1E6EE] flex flex-col overflow-hidden animate-m3-sheet-up sm:animate-m3-pop"
      >
        <div className="sm:hidden pt-3 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-[#C4C7C5]" />
        </div>

        <div className="px-6 pt-4 sm:pt-6 pb-4 flex items-start justify-between gap-4 border-b border-[#E8EDF3] shrink-0">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#EDF2FA] text-[#0B57D0] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg sm:text-xl font-semibold text-[#1F1F1F]">
                Standalone Android Apps
              </h2>
              <p className="text-xs sm:text-sm text-[#5F6368] mt-0.5">
                Three self-contained Kotlin + Jetpack Compose (Material 3 Expressive 1.5) projects ready for Android Studio.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Android apps dialog"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#EDF2FA] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-5 thin-scrollbar">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {ANDROID_APPS.map((app) => {
              const Icon = app.icon;
              const isBusy = downloading === app.id;
              return (
                <div
                  key={app.id}
                  className="rounded-3xl bg-[#F4F7FC] p-5 flex flex-col justify-between gap-4 border border-[#E3E8F0]"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div
                        style={{ backgroundColor: app.tint, color: app.accent }}
                        className="w-12 h-12 rounded-2xl flex items-center justify-center shadow-sm"
                      >
                        <Icon className="w-6 h-6" />
                      </div>
                      <span className="text-[11px] font-medium text-[#5F6368]">{app.role}</span>
                    </div>

                    <div>
                      <h3 className="font-display text-lg font-semibold text-[#1F1F1F]">{app.name}</h3>
                      <p className="text-[11px] font-mono text-[#5F6368] mt-0.5">{app.packageId}</p>
                    </div>

                    <p className="text-xs text-[#444746] leading-relaxed">{app.summary}</p>

                    <div className="space-y-1 pt-1">
                      {app.highlights.map((h) => (
                        <div key={h} className="flex items-center gap-1.5 text-[11px] text-[#444746]">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" style={{ color: app.accent }} />
                          <span>{h}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    data-testid={`download-android-${app.id}`}
                    onClick={() => handleDownload(app)}
                    style={{ backgroundColor: app.accent }}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>{isBusy ? 'Preparing ZIP…' : `Download ${app.name}`}</span>
                  </button>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl bg-[#EDF2FA] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#303945]">
            <div className="flex items-start gap-2.5">
              <WifiOff className="w-4 h-4 text-[#0B57D0] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Each ZIP runs <strong>100% offline</strong> out of the box using Room local persistence, and syncs live via REST + WebSocket once you enter your server URL inside the app settings.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#0B57D0] whitespace-nowrap shrink-0">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Compose BOM · M3 1.5</span>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
