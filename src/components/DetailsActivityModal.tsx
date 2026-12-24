import { useEffect, useMemo, useState } from 'react';
import { X, Folder, Clock, User, History, Globe, Lock, FileText } from 'lucide-react';
import type { DocActivityEntry, DocMeta, FolderMeta } from '../lib/types';
import { apiFetch } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { formatRelativeTime } from './AppIcons';

interface DetailsActivityModalProps {
  open: boolean;
  meta: DocMeta;
  onClose: () => void;
}

export function DetailsActivityModal({ open, meta, onClose }: DetailsActivityModalProps) {
  const { t, locale } = useI18n();
  const [activity, setActivity] = useState<DocActivityEntry[]>([]);
  const [folders, setFolders] = useState<FolderMeta[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    void Promise.all([
      apiFetch(`/api/docs/${meta.id}/activity`).then(async (res) => {
        if (!res.ok) return [] as DocActivityEntry[];
        const data = (await res.json()) as { activity?: DocActivityEntry[] };
        return data.activity ?? [];
      }),
      apiFetch('/api/folders').then(async (res) => {
        if (!res.ok) return [] as FolderMeta[];
        const data = (await res.json()) as { folders?: FolderMeta[] };
        return data.folders ?? [];
      }),
    ])
      .then(([act, fld]) => {
        setActivity(act);
        setFolders(fld);
      })
      .finally(() => setLoading(false));
  }, [open, meta.id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const folderPath = useMemo(() => {
    if (!meta.folderId) return t('detailsRootLocation');
    const byId = new Map(folders.map((f) => [f.id, f]));
    const trail: string[] = [];
    let curr: string | null = meta.folderId;
    const seen = new Set<string>();
    while (curr && byId.has(curr) && !seen.has(curr)) {
      seen.add(curr);
      const item: FolderMeta | undefined = byId.get(curr);
      if (!item) break;
      trail.unshift(item.name);
      curr = item.parentId ?? null;
    }
    return trail.length > 0 ? `${t('moveRootLabel')} / ${trail.join(' / ')}` : t('detailsRootLocation');
  }, [folders, meta.folderId, t]);

  if (!open) return null;

  const isPublicLink = meta.linkAccess === 'anyone' || meta.linkAccessConfig?.scope === 'anyone_with_link';
  const formatDate = (ts: number) => {
    try {
      return new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(ts));
    } catch {
      return new Date(ts).toLocaleString();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="details-activity-title"
      data-testid="details-activity-modal"
      className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[#FCFDFE] rounded-[28px] border border-[#E1E6EE] shadow-[0_16px_48px_rgba(15,23,42,0.18)] overflow-hidden animate-m3-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 id="details-activity-title" className="font-display text-base font-semibold text-slate-900 truncate">
              {t('detailsTitle')}
            </h2>
            <p className="text-xs text-slate-500 truncate mt-0.5">{meta.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('detailsClose')}
            className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[70vh] overflow-y-auto thin-scrollbar">
          {/* Metadata grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
              <div className="flex items-center gap-1.5 text-slate-500 font-medium mb-1">
                <User className="w-3.5 h-3.5" />
                {t('detailsOwner')}
              </div>
              <div className="font-semibold text-slate-900 truncate">{meta.ownerName}</div>
              <div className="text-slate-500 truncate">{meta.ownerEmail}</div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
              <div className="flex items-center gap-1.5 text-slate-500 font-medium mb-1">
                <Folder className="w-3.5 h-3.5" />
                {t('detailsLocation')}
              </div>
              <div className="font-semibold text-slate-900 break-words">{folderPath}</div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
              <div className="flex items-center gap-1.5 text-slate-500 font-medium mb-1">
                <Clock className="w-3.5 h-3.5" />
                {t('detailsCreated')}
              </div>
              <div className="font-medium text-slate-800">{formatDate(meta.createdAt)}</div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
              <div className="flex items-center gap-1.5 text-slate-500 font-medium mb-1">
                <Clock className="w-3.5 h-3.5" />
                {t('detailsModified')}
              </div>
              <div className="font-medium text-slate-800">{formatDate(meta.updatedAt)}</div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
              <div className="flex items-center gap-1.5 text-slate-500 font-medium mb-1">
                <FileText className="w-3.5 h-3.5" />
                {t('detailsType')}
              </div>
              <div className="font-semibold text-slate-900 uppercase">{meta.kind}</div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
              <div className="flex items-center gap-1.5 text-slate-500 font-medium mb-1">
                {isPublicLink ? <Globe className="w-3.5 h-3.5 text-emerald-600" /> : <Lock className="w-3.5 h-3.5" />}
                {t('detailsAccess')}
              </div>
              <div className="font-semibold text-slate-900">
                {isPublicLink ? t('shareAnyoneWithLink') : t('shareRestricted')}
              </div>
            </div>
          </div>

          {/* Chronological activity feed */}
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-3">
              <History className="w-3.5 h-3.5" />
              {t('detailsActivityHeading')}
            </div>
            {loading ? (
              <div className="py-8 text-center text-xs text-slate-400">{t('shareActivityLoading')}</div>
            ) : activity.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">{t('shareActivityEmpty')}</div>
            ) : (
              <div className="space-y-2.5">
                {activity.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-start justify-between gap-3 text-xs border-b border-slate-100 pb-2.5 last:border-b-0"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800">{entry.detail}</div>
                      <div className="text-slate-500 mt-0.5">{entry.actorName}</div>
                    </div>
                    <span className="text-slate-400 whitespace-nowrap shrink-0">
                      {formatRelativeTime(entry.ts)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            {t('detailsClose')}
          </button>
        </div>
      </div>
    </div>
  );
}
