import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { DocKind, TemplateItem } from '../../lib/types';
import { WORKSPACE_TEMPLATES } from '../../lib/templates';
import { useI18n } from '../../lib/i18n';
import { HomeTemplateCard } from './HomeTemplateCard';

const RECENT_TEMPLATES_KEY = 'workdesk_recent_templates_v1';

export function readRecentTemplateIds(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_TEMPLATES_KEY) ?? '[]');
    if (Array.isArray(raw)) return raw.filter((x): x is string => typeof x === 'string');
  } catch {
    // ignore storage errors
  }
  return [];
}

export function recordRecentTemplateId(templateId: string): void {
  if (templateId.endsWith('-blank')) return;
  try {
    const prev = readRecentTemplateIds().filter((id) => id !== templateId);
    localStorage.setItem(RECENT_TEMPLATES_KEY, JSON.stringify([templateId, ...prev].slice(0, 12)));
  } catch {
    // ignore storage errors
  }
}

interface FullPageTemplateGalleryProps {
  activeApp: 'all' | DocKind;
  busyId: string | null;
  onBack: () => void;
  onSelect: (template: TemplateItem) => void;
}

const SECTION_LABELS: Record<string, string> = {
  resume: 'Resumes & letters',
  planning: 'Planning & proposals',
  finance: 'Financial budgets',
  deck: 'Presentations & pitch decks',
  form: 'Forms & quizzes',
};

export function FullPageTemplateGallery({
  activeApp,
  busyId,
  onBack,
  onSelect,
}: FullPageTemplateGalleryProps) {
  const { t } = useI18n();
  const [kindFilter, setKindFilter] = useState<'all' | DocKind>(activeApp);

  useEffect(() => {
    setKindFilter(activeApp);
  }, [activeApp]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onBack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack]);

  const effectiveKind: DocKind = kindFilter === 'all' ? 'doc' : kindFilter;
  const aspect: 'portrait' | 'sheet' | 'slide' =
    kindFilter === 'sheet' || kindFilter === 'form' ? 'sheet' : kindFilter === 'slide' ? 'slide' : 'portrait';

  const scopedTemplates = useMemo(() => {
    if (kindFilter === 'all') return WORKSPACE_TEMPLATES;
    return WORKSPACE_TEMPLATES.filter((tpl) => tpl.kind === kindFilter);
  }, [kindFilter]);

  const blankTemplate = useMemo(() => {
    return (
      WORKSPACE_TEMPLATES.find((tpl) => tpl.id === `${effectiveKind}-blank`) ??
      WORKSPACE_TEMPLATES[0]
    );
  }, [effectiveKind]);

  const recentStrip = useMemo(() => {
    const recentIds = readRecentTemplateIds();
    const matched = recentIds
      .map((id) => scopedTemplates.find((tpl) => tpl.id === id))
      .filter((tpl): tpl is TemplateItem => Boolean(tpl && tpl.category !== 'blank'));
    const fallbacks = scopedTemplates.filter(
      (tpl) => tpl.category !== 'blank' && !matched.some((m) => m.id === tpl.id)
    );
    return [blankTemplate, ...matched, ...fallbacks].slice(0, 6);
  }, [scopedTemplates, blankTemplate]);

  const groupedSections = useMemo(() => {
    const order = ['resume', 'planning', 'finance', 'deck', 'form'] as const;
    return order
      .map((cat) => ({
        key: cat,
        title: SECTION_LABELS[cat],
        items: scopedTemplates.filter((tpl) => tpl.category === cat),
      }))
      .filter((sec) => sec.items.length > 0);
  }, [scopedTemplates]);

  const cardGridClass =
    aspect === 'portrait'
      ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-4 sm:gap-5'
      : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-5';

  return (
    <div
      data-testid="fullpage-template-gallery"
      className="fixed inset-0 z-[70] bg-white flex flex-col overflow-hidden"
    >
      {/* Sticky white header matching screenshot */}
      <header className="h-16 px-3 sm:px-5 flex items-center justify-between gap-4 bg-white border-b border-transparent shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            data-testid="gallery-back-button"
            onClick={onBack}
            aria-label="Back"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] transition-colors shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-display text-[20px] font-normal text-[#202124] truncate">
            {t('templateGallery')}
          </h1>
        </div>

        {/* Clean app tabs when opened from All files */}
        {activeApp === 'all' && (
          <div className="flex items-center gap-1 overflow-x-auto thin-scrollbar">
            {(['all', 'doc', 'sheet', 'slide', 'form'] as const).map((k) => {
              const active = kindFilter === k;
              const label =
                k === 'all'
                  ? t('navAll')
                  : k === 'doc'
                    ? t('navDocs')
                    : k === 'sheet'
                      ? t('navSheets')
                      : k === 'form'
                        ? t('navForms')
                        : t('navSlides');
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKindFilter(k)}
                  className={`px-3.5 py-1.5 rounded-full text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? k === 'form'
                        ? 'bg-[#F0EBF8] text-[#673AB7]'
                        : 'bg-[#E8F0FE] text-[#1967D2]'
                      : 'text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
      </header>

      <div className="flex-1 overflow-y-auto thin-scrollbar">
        {/* Recently used templates band (#F1F3F4) */}
        <section className="w-full bg-[#F1F3F4] border-b border-[#E0E0E0]/60">
          <div className="max-w-[1150px] mx-auto px-4 sm:px-6 pt-5 pb-7">
            <h2 className="text-[15px] font-normal text-[#202124] mb-4">
              {t('recentlyUsedTemplates')}
            </h2>
            <div className={cardGridClass}>
              {recentStrip.map((tpl, idx) => (
                <HomeTemplateCard
                  key={`recent-${tpl.id}`}
                  template={tpl}
                  aspect={aspect}
                  selected={idx === 0}
                  disabled={Boolean(busyId)}
                  onClick={() => onSelect(tpl)}
                  testId={`gallery-recent-${tpl.id}`}
                />
              ))}
            </div>
          </div>
        </section>

        {/* Categorized white sections */}
        <div className="max-w-[1150px] mx-auto px-4 sm:px-6 py-7 space-y-9">
          {groupedSections.map((section) => (
            <section key={section.key} aria-label={section.title}>
              <h2 className="text-[15px] font-normal text-[#202124] mb-4">
                {section.title}
              </h2>
              <div className={cardGridClass}>
                {section.items.map((tpl) => (
                  <HomeTemplateCard
                    key={tpl.id}
                    template={tpl}
                    aspect={tpl.kind === 'sheet' || tpl.kind === 'form' ? 'sheet' : tpl.kind === 'slide' ? 'slide' : 'portrait'}
                    disabled={Boolean(busyId)}
                    onClick={() => onSelect(tpl)}
                    testId={`gallery-card-${tpl.id}`}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
