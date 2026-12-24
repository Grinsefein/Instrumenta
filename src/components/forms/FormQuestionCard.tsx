import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckSquare,
  ChevronDown,
  Circle,
  Copy,
  FileUp,
  GitBranch,
  GripHorizontal,
  Heart,
  ImagePlus,
  KeyRound,
  MoreVertical,
  Plus,
  ShieldCheck,
  Shuffle,
  Star,
  ThumbsUp,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type {
  FormQuestion,
  FormQuestionType,
  FormRatingIcon,
  FormSection,
  FormValidationKind,
} from '../../lib/forms/types';
import {
  QUESTION_TYPE_OPTIONS,
  SUBMIT_SENTINEL,
  deriveSoftTint,
  isChoiceType,
  isContentBlockType,
  isGridType,
  isSafeRegexPattern,
  isTextType,
  makeFormId,
} from '../../lib/forms/engine';
import { sanitizeMediaSrc, toSafeVideoEmbedUrl } from '../../lib/forms/themeUtils';
import { ExpressiveSelect } from '../expressive/ExpressiveSelect';
import { FormSwitch } from './FormBanner';

interface FormQuestionCardProps {
  question: FormQuestion;
  sections: FormSection[];
  active: boolean;
  isQuiz: boolean;
  primaryColor: string;
  questionSize?: number;
  textSize?: number;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onActivate: () => void;
  onChange: (next: FormQuestion) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  dragHandleProps?: React.HTMLAttributes<HTMLDivElement>;
}

const VALIDATION_OPTIONS_TEXT: { value: FormValidationKind; label: string }[] = [
  { value: 'none', label: 'No validation' },
  { value: 'email', label: 'Valid email address' },
  { value: 'url', label: 'Valid web URL' },
  { value: 'number', label: 'Number' },
  { value: 'integer', label: 'Whole number' },
  { value: 'text_contains', label: 'Text contains' },
  { value: 'text_not_contains', label: 'Text does not contain' },
  { value: 'length', label: 'Character length' },
  { value: 'regex', label: 'Regular expression' },
];

const VALIDATION_OPTIONS_CHECKBOX: { value: FormValidationKind; label: string }[] = [
  { value: 'none', label: 'No validation' },
  { value: 'checkbox_count', label: 'Selection count' },
];

const FILE_TYPE_CHOICES: { id: string; label: string }[] = [
  { id: 'pdf', label: 'PDF' },
  { id: 'image', label: 'Image' },
  { id: 'doc', label: 'Document' },
  { id: 'sheet', label: 'Spreadsheet' },
  { id: 'slide', label: 'Presentation' },
  { id: 'audio', label: 'Audio' },
  { id: 'video', label: 'Video' },
];

const RATING_ICON_OPTIONS: { value: FormRatingIcon; label: string }[] = [
  { value: 'star', label: 'Stars' },
  { value: 'heart', label: 'Hearts' },
  { value: 'thumb', label: 'Thumbs' },
];

function RatingGlyph({ icon, className }: { icon: FormRatingIcon; className?: string }) {
  if (icon === 'heart') return <Heart className={className} />;
  if (icon === 'thumb') return <ThumbsUp className={className} />;
  return <Star className={className} />;
}

function readRasterImageFile(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      resolve(null);
      return;
    }
    if (file.size > 1_200_000) {
      resolve(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? sanitizeMediaSrc(reader.result) : null);
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

export function FormQuestionCard({
  question,
  sections,
  active,
  isQuiz,
  primaryColor,
  questionSize,
  textSize,
  canMoveUp,
  canMoveDown,
  onActivate,
  onChange,
  onDuplicate,
  onDelete,
  onMoveUp,
  onMoveDown,
  dragHandleProps,
}: FormQuestionCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [showDesc, setShowDesc] = useState(Boolean(question.description));
  const [showValidation, setShowValidation] = useState(
    Boolean(question.validation && question.validation.kind !== 'none'),
  );
  const [showBranching, setShowBranching] = useState(
    Boolean(question.options?.some((o) => Boolean(o.goToSectionId))),
  );
  const [answerKeyOpen, setAnswerKeyOpen] = useState(false);
  const [imageTargetOptId, setImageTargetOptId] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [videoDraft, setVideoDraft] = useState(question.mediaUrl ?? '');
  const optionImgInputRef = useRef<HTMLInputElement>(null);
  const blockImgInputRef = useRef<HTMLInputElement>(null);

  const softTint = deriveSoftTint(primaryColor);
  const isContentBlock = isContentBlockType(question.type);

  const branchOptions = [
    { value: '', label: 'Continue to next section' },
    ...sections
      .filter((s) => s.id !== question.sectionId)
      .map((s, idx) => ({ value: s.id, label: `Go to: ${s.title || `Section ${idx + 1}`}` })),
    { value: SUBMIT_SENTINEL, label: 'Submit form' },
  ];

  const handleTypeChange = (nextType: FormQuestionType) => {
    const next: FormQuestion = { ...question, type: nextType };
    if (isChoiceType(nextType) && (!next.options || next.options.length === 0)) {
      next.options = [{ id: makeFormId('opt'), label: 'Option 1' }];
    }
    if (nextType === 'linear_scale') {
      next.scaleMin = next.scaleMin ?? 1;
      next.scaleMax = next.scaleMax ?? 5;
      next.scaleMinLabel = next.scaleMinLabel ?? '';
      next.scaleMaxLabel = next.scaleMaxLabel ?? '';
    }
    if (nextType === 'rating') {
      next.ratingIcon = next.ratingIcon ?? 'star';
      next.ratingMax = next.ratingMax ?? 5;
    }
    if (nextType === 'file_upload') {
      next.fileUpload = next.fileUpload ?? {
        allowedTypes: ['pdf', 'image'],
        maxFiles: 1,
        maxSizeMb: 10,
      };
    }
    if (nextType === 'time') {
      next.timeMode = next.timeMode ?? 'time';
    }
    if (isGridType(nextType)) {
      if (!next.gridRows || next.gridRows.length === 0) next.gridRows = ['Row 1', 'Row 2'];
      if (!next.gridColumns || next.gridColumns.length === 0) next.gridColumns = ['Column 1', 'Column 2', 'Column 3'];
    }
    if (!isTextType(nextType) && nextType !== 'checkboxes') {
      next.validation = undefined;
      setShowValidation(false);
    }
    if (nextType !== 'multiple_choice' && nextType !== 'dropdown') {
      setShowBranching(false);
    }
    onChange(next);
  };

  const updateOption = (optId: string, patch: Partial<{ label: string; imageUrl: string | null; goToSectionId: string | null }>) => {
    onChange({
      ...question,
      options: (question.options ?? []).map((o) => (o.id === optId ? { ...o, ...patch } : o)),
    });
  };

  const addOption = () => {
    const count = (question.options ?? []).length;
    onChange({
      ...question,
      options: [...(question.options ?? []), { id: makeFormId('opt'), label: `Option ${count + 1}` }],
    });
  };

  const removeOption = (optId: string) => {
    const curr = question.options ?? [];
    if (curr.length <= 1) return;
    onChange({ ...question, options: curr.filter((o) => o.id !== optId) });
  };

  const patchQuiz = (patch: Partial<NonNullable<FormQuestion['quiz']>>) => {
    onChange({
      ...question,
      quiz: {
        points: question.quiz?.points ?? 10,
        correctAnswers: question.quiz?.correctAnswers ?? [],
        feedbackCorrect: question.quiz?.feedbackCorrect,
        feedbackIncorrect: question.quiz?.feedbackIncorrect,
        feedbackUrl: question.quiz?.feedbackUrl,
        caseSensitive: question.quiz?.caseSensitive,
        partialCredit: question.quiz?.partialCredit,
        ...patch,
      },
    });
  };

  const toggleCorrectAnswer = (val: string) => {
    const curr = question.quiz?.correctAnswers ?? [];
    const exists = curr.includes(val);
    const nextAnswers =
      question.type === 'multiple_choice' || question.type === 'dropdown' || question.type === 'linear_scale'
        ? exists
          ? []
          : [val]
        : exists
          ? curr.filter((x) => x !== val)
          : [...curr, val];
    patchQuiz({ correctAnswers: nextAnswers });
  };

  const describeBranchTarget = (targetId: string | null | undefined): string | null => {
    if (!targetId) return null;
    if (targetId === SUBMIT_SENTINEL) return 'Submit form';
    const idx = sections.findIndex((s) => s.id === targetId);
    if (idx < 0) return 'Missing section';
    return sections[idx].title || `Section ${idx + 1}`;
  };

  const regexStatus =
    question.validation?.kind === 'regex' && question.validation.pattern
      ? isSafeRegexPattern(question.validation.pattern)
      : null;

  // Content blocks: title_block, image_block, video_block
  if (isContentBlock) {
    const safeBlockImg = question.type === 'image_block' ? sanitizeMediaSrc(question.mediaUrl) : null;
    const safeEmbedVideo = question.type === 'video_block' ? toSafeVideoEmbedUrl(question.mediaUrl ?? '') : null;

    return (
      <div
        data-testid={`form-question-card-${question.id}`}
        onClick={() => {
          if (!active) onActivate();
        }}
        className={`group relative bg-white rounded-[8px] border transition-shadow ${
          active ? 'border-[#C7B8E8] shadow-[0_2px_10px_rgba(32,33,36,0.12)]' : 'border-[#DADCE0] hover:shadow-[0_1px_4px_rgba(32,33,36,0.08)]'
        }`}
        style={active ? { borderTopWidth: '3px', borderTopColor: primaryColor } : undefined}
      >
        <div
          {...dragHandleProps}
          className={`flex justify-center pt-1.5 pb-0.5 cursor-grab active:cursor-grabbing ${
            active ? 'opacity-70' : 'opacity-0 group-hover:opacity-50'
          } transition-opacity`}
          title="Drag to reorder"
        >
          <GripHorizontal className="w-4 h-4 text-[#9AA0A6]" />
        </div>
        <div className="px-4 sm:px-6 pb-5 pt-1 space-y-3">
          {active ? (
            <>
              <input
                type="text"
                value={question.title}
                onChange={(e) => onChange({ ...question, title: e.target.value })}
                placeholder={question.type === 'title_block' ? 'Title' : question.type === 'image_block' ? 'Image title' : 'Video title'}
                className="w-full px-3 py-2 bg-[#F8F9FA] border-b border-[#DADCE0] text-[15px] font-medium text-[#202124] outline-none rounded-t-[4px]"
                style={{
                  borderBottomColor: primaryColor,
                  fontSize: questionSize ? `${questionSize}px` : undefined,
                }}
              />
              {question.type === 'title_block' && (
                <textarea
                  rows={2}
                  value={question.description}
                  onChange={(e) => onChange({ ...question, description: e.target.value })}
                  placeholder="Description (optional)"
                  className="w-full px-2 py-1.5 border-b border-[#E0E0E0] text-[13px] text-[#5F6368] outline-none resize-y"
                  style={{ fontSize: textSize ? `${textSize}px` : undefined }}
                />
              )}
              {question.type === 'image_block' && (
                <div className="space-y-2.5">
                  <input
                    ref={blockImgInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      const src = await readRasterImageFile(file);
                      if (!src) {
                        setMediaError('Use a PNG, JPG, WebP, or GIF under 1.2 MB.');
                        return;
                      }
                      setMediaError(null);
                      onChange({ ...question, mediaUrl: src });
                    }}
                  />
                  {safeBlockImg ? (
                    <div className="relative rounded-lg overflow-hidden border border-[#E0E0E0] bg-[#F8F9FA]">
                      <img src={safeBlockImg} alt={question.mediaCaption || question.title || 'Form image'} className="w-full max-h-72 object-contain mx-auto" />
                      <button
                        type="button"
                        onClick={() => onChange({ ...question, mediaUrl: null })}
                        aria-label="Remove image"
                        className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => blockImgInputRef.current?.click()}
                        className="h-9 px-3.5 rounded-lg border border-[#DADCE0] text-[13px] font-medium text-[#3C4043] hover:bg-[#F8F9FA] inline-flex items-center gap-2 cursor-pointer"
                      >
                        <ImagePlus className="w-4 h-4" /> Upload image
                      </button>
                      <input
                        type="url"
                        placeholder="or paste image URL (https://...)"
                        onBlur={(e) => {
                          const raw = e.target.value.trim();
                          if (!raw) return;
                          const safe = sanitizeMediaSrc(raw);
                          if (!safe) {
                            setMediaError('Enter a valid https:// image URL.');
                          } else {
                            setMediaError(null);
                            onChange({ ...question, mediaUrl: safe });
                          }
                        }}
                        className="flex-1 min-w-[200px] h-9 px-3 rounded-lg border border-[#DADCE0] text-[13px] outline-none"
                      />
                    </div>
                  )}
                  <input
                    type="text"
                    value={question.mediaCaption ?? ''}
                    onChange={(e) => onChange({ ...question, mediaCaption: e.target.value })}
                    placeholder="Caption / hover text (optional)"
                    className="w-full px-1 py-1 border-b border-[#E0E0E0] text-[12.5px] text-[#5F6368] outline-none"
                  />
                  {mediaError && <p className="text-[12px] text-[#D93025]">{mediaError}</p>}
                </div>
              )}
              {question.type === 'video_block' && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <Video className="w-4 h-4 text-[#5F6368] shrink-0" />
                    <input
                      type="url"
                      value={videoDraft}
                      onChange={(e) => setVideoDraft(e.target.value)}
                      onBlur={() => {
                        const raw = videoDraft.trim();
                        if (!raw) {
                          setMediaError(null);
                          onChange({ ...question, mediaUrl: null });
                          return;
                        }
                        const safe = toSafeVideoEmbedUrl(raw);
                        if (!safe) {
                          setMediaError('Paste a valid YouTube or Vimeo video URL.');
                        } else {
                          setMediaError(null);
                          onChange({ ...question, mediaUrl: safe });
                        }
                      }}
                      placeholder="https://www.youtube.com/watch?v=... or https://vimeo.com/..."
                      className="flex-1 h-9 px-3 rounded-lg border border-[#DADCE0] text-[13px] outline-none"
                    />
                  </div>
                  {safeEmbedVideo && (
                    <div className="aspect-video w-full rounded-lg overflow-hidden border border-[#E0E0E0] bg-black">
                      <iframe
                        src={safeEmbedVideo}
                        title={question.title || 'Embedded video'}
                        className="w-full h-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                  )}
                  <input
                    type="text"
                    value={question.mediaCaption ?? ''}
                    onChange={(e) => onChange({ ...question, mediaCaption: e.target.value })}
                    placeholder="Caption (optional)"
                    className="w-full px-1 py-1 border-b border-[#E0E0E0] text-[12.5px] text-[#5F6368] outline-none"
                  />
                  {mediaError && <p className="text-[12px] text-[#D93025]">{mediaError}</p>}
                </div>
              )}
              <div className="pt-2.5 border-t border-[#E8EAED] flex items-center justify-end gap-1">
                <button
                  type="button"
                  disabled={!canMoveUp}
                  onClick={onMoveUp}
                  aria-label="Move block up"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] disabled:opacity-30 cursor-pointer"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={!canMoveDown}
                  onClick={onMoveDown}
                  aria-label="Move block down"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] disabled:opacity-30 cursor-pointer"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onDuplicate}
                  aria-label="Duplicate block"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onDelete}
                  aria-label="Delete block"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#FCE8E6] hover:text-[#D93025] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <div
                className="text-[16px] font-medium text-[#202124]"
                style={questionSize ? { fontSize: `${questionSize}px` } : undefined}
              >
                {question.title || (question.type === 'title_block' ? 'Untitled title' : question.type === 'image_block' ? 'Image' : 'Video')}
              </div>
              {question.type === 'title_block' && question.description && (
                <p
                  className="text-[13px] text-[#5F6368]"
                  style={textSize ? { fontSize: `${textSize}px` } : undefined}
                >
                  {question.description}
                </p>
              )}
              {question.type === 'image_block' && safeBlockImg && (
                <img src={safeBlockImg} alt={question.mediaCaption || question.title} className="max-h-56 rounded-md border border-[#E0E0E0] object-contain" />
              )}
              {question.type === 'video_block' && safeEmbedVideo && (
                <div className="text-[12.5px] text-[#5F6368] inline-flex items-center gap-1.5 bg-[#F8F9FA] px-2.5 py-1 rounded">
                  <Video className="w-3.5 h-3.5" /> Embedded video attached
                </div>
              )}
              {question.mediaCaption && <p className="text-[12px] text-[#5F6368]">{question.mediaCaption}</p>}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid={`form-question-card-${question.id}`}
      onClick={() => {
        if (!active) onActivate();
      }}
      className={`group relative bg-white rounded-[8px] border transition-shadow ${
        active ? 'border-[#C7B8E8] shadow-[0_2px_10px_rgba(32,33,36,0.12)]' : 'border-[#DADCE0] hover:shadow-[0_1px_4px_rgba(32,33,36,0.08)]'
      }`}
      style={active ? { borderTopWidth: '3px', borderTopColor: primaryColor } : undefined}
    >
      {/* Top drag handle */}
      <div
        {...dragHandleProps}
        className={`flex justify-center pt-1.5 pb-0.5 cursor-grab active:cursor-grabbing ${
          active ? 'opacity-70' : 'opacity-0 group-hover:opacity-50'
        } transition-opacity`}
        title="Drag to reorder"
      >
        <GripHorizontal className="w-4 h-4 text-[#9AA0A6]" />
      </div>

      <div className="px-4 sm:px-6 pb-5 pt-1 space-y-4">
        {/* Title + Type row */}
        {active ? (
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_220px] gap-3 items-start">
            <div className="space-y-2 min-w-0">
              <input
                type="text"
                value={question.title}
                onChange={(e) => onChange({ ...question, title: e.target.value })}
                placeholder="Question"
                aria-label="Question title"
                className="w-full px-3 py-2.5 bg-[#F8F9FA] border-b border-[#DADCE0] text-[15px] text-[#202124] outline-none rounded-t-[4px]"
                style={{
                  borderBottomColor: active ? primaryColor : undefined,
                  fontSize: questionSize ? `${questionSize}px` : undefined,
                }}
              />
              {showDesc && (
                <input
                  type="text"
                  value={question.description}
                  onChange={(e) => onChange({ ...question, description: e.target.value })}
                  placeholder="Description (optional)"
                  aria-label="Question description"
                  className="w-full px-1 py-1 border-b border-[#E0E0E0] text-[13px] text-[#5F6368] outline-none focus:border-[#673AB7]"
                  style={{ fontSize: textSize ? `${textSize}px` : undefined }}
                />
              )}
            </div>
            <ExpressiveSelect<FormQuestionType>
              value={question.type}
              options={QUESTION_TYPE_OPTIONS}
              onChange={handleTypeChange}
              ariaLabel="Question type"
              fullWidth
              accent={primaryColor}
              accentTint={softTint}
              testId={`question-type-select-${question.id}`}
            />
          </div>
        ) : (
          <div className="space-y-1">
            <div className="flex items-start justify-between gap-2">
              <div
                className="text-[15px] text-[#202124] font-normal"
                style={questionSize ? { fontSize: `${questionSize}px` } : undefined}
              >
                {question.title || <span className="text-[#80868B]">Untitled question</span>}
                {question.required && <span className="text-[#D93025] ml-1">*</span>}
              </div>
              {isQuiz && (question.quiz?.points ?? 0) > 0 && (
                <span className="text-[12px] text-[#5F6368] tabular-nums shrink-0">
                  {question.quiz?.points} pts
                </span>
              )}
            </div>
            {question.description && (
              <p
                className="text-[12.5px] text-[#5F6368]"
                style={textSize ? { fontSize: `${textSize}px` } : undefined}
              >
                {question.description}
              </p>
            )}
          </div>
        )}

        {/* Answer Key Mode Banner */}
        {active && isQuiz && answerKeyOpen ? (
          <div className="rounded-lg border border-[#E0E0E0] bg-[#FAF8FD] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[14px] font-medium text-[#202124]">
                <KeyRound className="w-4 h-4" style={{ color: primaryColor }} />
                <span>Choose correct answers and points</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={question.quiz?.points ?? 0}
                  onChange={(e) =>
                    patchQuiz({
                      points: Math.max(0, Math.min(1000, Math.round(Number(e.target.value) || 0))),
                    })
                  }
                  aria-label="Question points"
                  className="w-20 h-9 px-2.5 rounded-lg border border-[#DADCE0] bg-white text-[13.5px] text-right tabular-nums outline-none"
                />
                <span className="text-[13px] text-[#5F6368]">points</span>
              </div>
            </div>

            {isChoiceType(question.type) && (
              <div className="space-y-2">
                {(question.options ?? []).map((opt) => {
                  const isRight = (question.quiz?.correctAnswers ?? []).includes(opt.label);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleCorrectAnswer(opt.label)}
                      className={`w-full px-3 py-2 rounded-lg border text-left text-[13.5px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isRight ? 'bg-[#E6F4EA] border-[#1E8E3E] text-[#137333] font-medium' : 'bg-white border-[#DADCE0] text-[#3C4043] hover:bg-[#F8F9FA]'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {isRight && <Check className="w-4 h-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}

            {question.type === 'linear_scale' && (
              <div className="flex flex-wrap gap-2">
                {Array.from(
                  { length: (question.scaleMax ?? 5) - (question.scaleMin ?? 1) + 1 },
                  (_, i) => String((question.scaleMin ?? 1) + i),
                ).map((val) => {
                  const isRight = (question.quiz?.correctAnswers ?? []).includes(val);
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => toggleCorrectAnswer(val)}
                      className={`w-10 h-10 rounded-full border text-[13.5px] font-medium tabular-nums cursor-pointer ${
                        isRight ? 'bg-[#E6F4EA] border-[#1E8E3E] text-[#137333]' : 'bg-white border-[#DADCE0] text-[#3C4043]'
                      }`}
                    >
                      {val}
                    </button>
                  );
                })}
              </div>
            )}

            {isTextType(question.type) && (
              <div className="space-y-2.5">
                <div className="space-y-1.5">
                  <label className="text-[12px] font-medium text-[#5F6368]">
                    Accepted exact answers (comma-separated; leave blank for manual grading)
                  </label>
                  <input
                    type="text"
                    value={(question.quiz?.correctAnswers ?? []).join(', ')}
                    onChange={(e) =>
                      patchQuiz({
                        correctAnswers: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="e.g. CSV, comma-separated values"
                    className="w-full h-9 px-3 rounded-lg border border-[#DADCE0] bg-white text-[13px] outline-none"
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[12.5px] text-[#3C4043]">Case-sensitive matching</span>
                  <FormSwitch
                    checked={Boolean(question.quiz?.caseSensitive)}
                    onChange={(v) => patchQuiz({ caseSensitive: v })}
                    label="Case-sensitive matching"
                    accent={primaryColor}
                  />
                </div>
              </div>
            )}

            {isGridType(question.type) && (
              <div className="space-y-2 text-[12.5px] text-[#5F6368]">
                Click correct row/column pairings:
                {(question.gridRows ?? []).map((row) => (
                  <div key={row} className="flex flex-wrap items-center gap-2">
                    <span className="w-28 truncate text-[#202124] font-medium">{row}</span>
                    {(question.gridColumns ?? []).map((col) => {
                      const pair = `${row}::${col}`;
                      const checked = (question.quiz?.correctAnswers ?? []).includes(pair);
                      return (
                        <button
                          key={col}
                          type="button"
                          onClick={() => {
                            const curr = question.quiz?.correctAnswers ?? [];
                            const next = checked
                              ? curr.filter((x) => x !== pair)
                              : question.type === 'mc_grid'
                                ? [...curr.filter((x) => !x.startsWith(`${row}::`)), pair]
                                : [...curr, pair];
                            patchQuiz({ correctAnswers: next });
                          }}
                          className={`px-2.5 py-1 rounded-md border text-[12px] cursor-pointer ${
                            checked ? 'bg-[#E6F4EA] border-[#1E8E3E] text-[#137333]' : 'bg-white border-[#DADCE0]'
                          }`}
                        >
                          {col}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}

            {(question.type === 'checkboxes' || isGridType(question.type)) && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <div>
                  <div className="text-[12.5px] font-medium text-[#3C4043]">Allow partial credit</div>
                  <div className="text-[11.5px] text-[#5F6368]">Award proportional points for each correct selection minus wrong picks.</div>
                </div>
                <FormSwitch
                  checked={Boolean(question.quiz?.partialCredit)}
                  onChange={(v) => patchQuiz({ partialCredit: v })}
                  label="Allow partial credit"
                  accent={primaryColor}
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <label className="text-[12px] font-medium text-[#5F6368]">Feedback for correct answer</label>
                <input
                  type="text"
                  value={question.quiz?.feedbackCorrect ?? ''}
                  onChange={(e) => patchQuiz({ feedbackCorrect: e.target.value })}
                  placeholder="Optional feedback text"
                  className="w-full h-9 px-3 rounded-lg border border-[#DADCE0] bg-white text-[13px] outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[12px] font-medium text-[#5F6368]">Feedback for incorrect answer</label>
                <input
                  type="text"
                  value={question.quiz?.feedbackIncorrect ?? ''}
                  onChange={(e) => patchQuiz({ feedbackIncorrect: e.target.value })}
                  placeholder="Optional hint or explanation"
                  className="w-full h-9 px-3 rounded-lg border border-[#DADCE0] bg-white text-[13px] outline-none"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[12px] font-medium text-[#5F6368]">Reference link URL (optional)</label>
              <input
                type="url"
                value={question.quiz?.feedbackUrl ?? ''}
                onChange={(e) => patchQuiz({ feedbackUrl: e.target.value })}
                placeholder="https://example.com/learn-more"
                className="w-full h-9 px-3 rounded-lg border border-[#DADCE0] bg-white text-[13px] outline-none"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setAnswerKeyOpen(false)}
                className="px-5 py-1.5 rounded-full text-[13px] font-medium text-white cursor-pointer"
                style={{ backgroundColor: primaryColor }}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          /* Normal preview / option editor body */
          <div className="space-y-2.5">
            {isChoiceType(question.type) && (
              <div className="space-y-2.5">
                <input
                  ref={optionImgInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    const target = imageTargetOptId;
                    setImageTargetOptId(null);
                    if (!file || !target) return;
                    const src = await readRasterImageFile(file);
                    if (!src) {
                      setMediaError('Option image must be PNG/JPG/WebP/GIF under 1.2 MB.');
                      return;
                    }
                    setMediaError(null);
                    updateOption(target, { imageUrl: src });
                  }}
                />
                {(question.options ?? []).map((opt, idx) => {
                  const safeOptImg = sanitizeMediaSrc(opt.imageUrl);
                  return (
                    <div key={opt.id} className="space-y-1.5">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <div className="flex items-center gap-2.5 flex-1 min-w-0">
                          {question.type === 'multiple_choice' ? (
                            <Circle className="w-4 h-4 text-[#9AA0A6] shrink-0" />
                          ) : question.type === 'checkboxes' ? (
                            <CheckSquare className="w-4 h-4 text-[#9AA0A6] shrink-0" />
                          ) : (
                            <span className="text-[13px] text-[#5F6368] w-4 text-right tabular-nums shrink-0">
                              {idx + 1}.
                            </span>
                          )}
                          {active ? (
                            <input
                              type="text"
                              value={opt.label}
                              onChange={(e) => updateOption(opt.id, { label: e.target.value })}
                              className="flex-1 min-w-0 py-1 border-b border-transparent hover:border-[#DADCE0] focus:border-[#673AB7] text-[14px] text-[#202124] outline-none"
                            />
                          ) : (
                            <span className="text-[14px] text-[#3C4043] truncate">{opt.label}</span>
                          )}
                          {isQuiz && (question.quiz?.correctAnswers ?? []).includes(opt.label) && (
                            <Check
                              className="w-4 h-4 text-[#1E8E3E] shrink-0"
                              aria-label="Correct answer"
                            />
                          )}
                          {!active && (question.type === 'multiple_choice' || question.type === 'dropdown') && describeBranchTarget(opt.goToSectionId) && (
                            <span className="text-[11px] text-[#5F6368] bg-[#F1F3F4] px-2 py-0.5 rounded shrink-0">
                              → {describeBranchTarget(opt.goToSectionId)}
                            </span>
                          )}
                          {active && question.type !== 'dropdown' && (
                            <button
                              type="button"
                              onClick={() => {
                                setImageTargetOptId(opt.id);
                                optionImgInputRef.current?.click();
                              }}
                              title="Add image to option"
                              aria-label={`Add image to ${opt.label}`}
                              className="w-7 h-7 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] shrink-0 cursor-pointer"
                            >
                              <ImagePlus className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {active && (question.options?.length ?? 0) > 1 && (
                            <button
                              type="button"
                              onClick={() => removeOption(opt.id)}
                              aria-label="Remove option"
                              className="w-7 h-7 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] shrink-0 cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        {active && showBranching && (question.type === 'multiple_choice' || question.type === 'dropdown') && (
                          <div className="sm:w-52 shrink-0">
                            <ExpressiveSelect
                              value={opt.goToSectionId ?? ''}
                              options={branchOptions}
                              onChange={(val) => updateOption(opt.id, { goToSectionId: val || null })}
                              ariaLabel={`Branch destination for ${opt.label}`}
                              compact
                              fullWidth
                              accent={primaryColor}
                              accentTint={softTint}
                            />
                          </div>
                        )}
                      </div>
                      {safeOptImg && (
                        <div className="ml-6 relative inline-block rounded-md border border-[#E0E0E0] overflow-hidden bg-[#F8F9FA]">
                          <img src={safeOptImg} alt={opt.label} className="max-h-24 max-w-[180px] object-contain" />
                          {active && (
                            <button
                              type="button"
                              onClick={() => updateOption(opt.id, { imageUrl: null })}
                              aria-label="Remove option image"
                              className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                {question.allowOther && (question.type === 'multiple_choice' || question.type === 'checkboxes') && (
                  <div className="flex items-center gap-2.5 text-[14px] text-[#5F6368]">
                    {question.type === 'multiple_choice' ? (
                      <Circle className="w-4 h-4 text-[#9AA0A6] shrink-0" />
                    ) : (
                      <CheckSquare className="w-4 h-4 text-[#9AA0A6] shrink-0" />
                    )}
                    <span className="border-b border-dotted border-[#9AA0A6] flex-1 max-w-[180px]">Other:</span>
                    {active && (
                      <button
                        type="button"
                        onClick={() => onChange({ ...question, allowOther: false })}
                        aria-label="Remove Other option"
                        className="w-7 h-7 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
                {active && (
                  <div className="flex flex-wrap items-center gap-3 pt-0.5">
                    <button
                      type="button"
                      onClick={addOption}
                      className="inline-flex items-center gap-2 text-[13.5px] text-[#5F6368] hover:text-[#202124] py-1 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add option</span>
                    </button>
                    {(question.type === 'multiple_choice' || question.type === 'checkboxes') && !question.allowOther && (
                      <>
                        <span className="text-[13px] text-[#80868B]">or</span>
                        <button
                          type="button"
                          onClick={() => onChange({ ...question, allowOther: true })}
                          className="text-[13.5px] font-medium hover:underline py-1 cursor-pointer"
                          style={{ color: primaryColor }}
                        >
                          add &ldquo;Other&rdquo;
                        </button>
                      </>
                    )}
                  </div>
                )}
                {mediaError && <p className="text-[12px] text-[#D93025]">{mediaError}</p>}
              </div>
            )}

            {question.type === 'short_text' && (
              <div className="w-1/2 border-b border-dotted border-[#9AA0A6] py-1.5 text-[13.5px] text-[#80868B]">
                Short answer text
              </div>
            )}

            {question.type === 'paragraph' && (
              <div className="w-3/4 border-b border-dotted border-[#9AA0A6] py-1.5 text-[13.5px] text-[#80868B]">
                Long answer text
              </div>
            )}

            {question.type === 'file_upload' && (
              <div className="space-y-3 rounded-lg border border-[#E0E0E0] bg-[#FAFAFC] p-3.5">
                <div className="flex items-center gap-2 text-[13px] text-[#3C4043] font-medium">
                  <FileUp className="w-4 h-4" style={{ color: primaryColor }} />
                  <span>File upload settings</span>
                </div>
                {active ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="text-[12px] text-[#5F6368]">Allow only specific file types</div>
                      <div className="flex flex-wrap gap-1.5">
                        {FILE_TYPE_CHOICES.map((ft) => {
                          const current = question.fileUpload?.allowedTypes ?? ['pdf', 'image'];
                          const selected = current.includes(ft.id);
                          return (
                            <button
                              key={ft.id}
                              type="button"
                              onClick={() => {
                                const nextTypes = selected
                                  ? current.filter((t) => t !== ft.id)
                                  : [...current, ft.id];
                                onChange({
                                  ...question,
                                  fileUpload: {
                                    allowedTypes: nextTypes.length > 0 ? nextTypes : ['any'],
                                    maxFiles: question.fileUpload?.maxFiles ?? 1,
                                    maxSizeMb: question.fileUpload?.maxSizeMb ?? 10,
                                  },
                                });
                              }}
                              className={`px-2.5 py-1 rounded-full border text-[12px] transition-colors cursor-pointer ${
                                selected ? 'text-white border-transparent font-medium' : 'bg-white border-[#DADCE0] text-[#3C4043] hover:bg-[#F1F3F4]'
                              }`}
                              style={selected ? { backgroundColor: primaryColor } : undefined}
                            >
                              {ft.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <div className="text-[12px] text-[#5F6368]">Maximum number of files</div>
                        <ExpressiveSelect
                          value={String(question.fileUpload?.maxFiles ?? 1)}
                          options={[
                            { value: '1', label: '1 file' },
                            { value: '5', label: '5 files' },
                            { value: '10', label: '10 files' },
                          ]}
                          onChange={(v) => onChange({
                            ...question,
                            fileUpload: {
                              allowedTypes: question.fileUpload?.allowedTypes ?? ['pdf', 'image'],
                              maxFiles: Number(v) || 1,
                              maxSizeMb: question.fileUpload?.maxSizeMb ?? 10,
                            },
                          })}
                          compact
                          fullWidth
                          accent={primaryColor}
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="text-[12px] text-[#5F6368]">Maximum file size</div>
                        <ExpressiveSelect
                          value={String(question.fileUpload?.maxSizeMb ?? 10)}
                          options={[
                            { value: '1', label: '1 MB' },
                            { value: '10', label: '10 MB' },
                            { value: '100', label: '100 MB' },
                          ]}
                          onChange={(v) => onChange({
                            ...question,
                            fileUpload: {
                              allowedTypes: question.fileUpload?.allowedTypes ?? ['pdf', 'image'],
                              maxFiles: question.fileUpload?.maxFiles ?? 1,
                              maxSizeMb: Number(v) || 10,
                            },
                          })}
                          compact
                          fullWidth
                          accent={primaryColor}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-[12.5px] text-[#5F6368]">
                    Accepts {(question.fileUpload?.allowedTypes ?? ['any']).join(', ').toUpperCase()} · up to {question.fileUpload?.maxFiles ?? 1} file(s), {question.fileUpload?.maxSizeMb ?? 10} MB max
                  </p>
                )}
              </div>
            )}

            {question.type === 'rating' && (
              <div className="space-y-3">
                {active && (
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="w-28">
                      <ExpressiveSelect<FormRatingIcon>
                        value={question.ratingIcon ?? 'star'}
                        options={RATING_ICON_OPTIONS}
                        onChange={(ratingIcon) => onChange({ ...question, ratingIcon })}
                        compact
                        fullWidth
                        accent={primaryColor}
                      />
                    </div>
                    <div className="w-24">
                      <ExpressiveSelect
                        value={String(question.ratingMax ?? 5)}
                        options={['3', '4', '5', '6', '7', '8', '9', '10'].map((n) => ({ value: n, label: `${n} max` }))}
                        onChange={(v) => onChange({ ...question, ratingMax: Number(v) || 5 })}
                        compact
                        fullWidth
                        accent={primaryColor}
                      />
                    </div>
                  </div>
                )}
                <div className="flex items-center gap-2.5 flex-wrap">
                  {Array.from({ length: question.ratingMax ?? 5 }, (_, i) => i + 1).map((n) => (
                    <div key={n} className="flex flex-col items-center gap-1 text-[#9AA0A6]">
                      <span className="text-[11px] tabular-nums">{n}</span>
                      <RatingGlyph icon={question.ratingIcon ?? 'star'} className="w-5 h-5" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {question.type === 'date' && (
              <div className="space-y-2">
                <div className="w-52 border-b border-dotted border-[#9AA0A6] py-1.5 text-[13.5px] text-[#80868B]">
                  {question.dateIncludeYear === false ? 'MM / DD' : 'YYYY / MM / DD'}
                  {question.dateIncludeTime ? '  HH:MM' : ''}
                </div>
                {active && (
                  <div className="flex flex-wrap items-center gap-4 pt-1 text-[12.5px] text-[#3C4043]">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <FormSwitch
                        checked={Boolean(question.dateIncludeTime)}
                        onChange={(v) => onChange({ ...question, dateIncludeTime: v })}
                        label="Include time"
                        accent={primaryColor}
                      />
                      <span>Include time</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <FormSwitch
                        checked={question.dateIncludeYear !== false}
                        onChange={(v) => onChange({ ...question, dateIncludeYear: v })}
                        label="Include year"
                        accent={primaryColor}
                      />
                      <span>Include year</span>
                    </label>
                  </div>
                )}
              </div>
            )}

            {question.type === 'time' && (
              <div className="space-y-2">
                <div className="w-40 border-b border-dotted border-[#9AA0A6] py-1.5 text-[13.5px] text-[#80868B]">
                  {question.timeMode === 'duration' ? 'HH : MM : SS' : 'HH : MM'}
                </div>
                {active && (
                  <div className="w-40 pt-1">
                    <ExpressiveSelect<'time' | 'duration'>
                      value={question.timeMode ?? 'time'}
                      options={[
                        { value: 'time', label: 'Time of day' },
                        { value: 'duration', label: 'Duration' },
                      ]}
                      onChange={(timeMode) => onChange({ ...question, timeMode })}
                      compact
                      fullWidth
                      accent={primaryColor}
                    />
                  </div>
                )}
              </div>
            )}

            {question.type === 'linear_scale' && (
              <div className="space-y-3">
                {active ? (
                  <div className="flex flex-wrap items-center gap-3 text-[13.5px]">
                    <div className="w-20">
                      <ExpressiveSelect
                        value={String(question.scaleMin ?? 1)}
                        options={[{ value: '0', label: '0' }, { value: '1', label: '1' }]}
                        onChange={(v) => onChange({ ...question, scaleMin: Number(v) })}
                        compact
                        fullWidth
                        accent={primaryColor}
                      />
                    </div>
                    <span className="text-[#5F6368]">to</span>
                    <div className="w-20">
                      <ExpressiveSelect
                        value={String(question.scaleMax ?? 5)}
                        options={['2', '3', '4', '5', '6', '7', '8', '9', '10'].map((n) => ({ value: n, label: n }))}
                        onChange={(v) => onChange({ ...question, scaleMax: Number(v) })}
                        compact
                        fullWidth
                        accent={primaryColor}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 overflow-x-auto thin-scrollbar py-1">
                    {question.scaleMinLabel && (
                      <span className="text-[12px] text-[#5F6368] shrink-0">{question.scaleMinLabel}</span>
                    )}
                    {Array.from(
                      { length: (question.scaleMax ?? 5) - (question.scaleMin ?? 1) + 1 },
                      (_, i) => (question.scaleMin ?? 1) + i,
                    ).map((n) => (
                      <div key={n} className="flex flex-col items-center gap-1 shrink-0">
                        <span className="text-[12px] text-[#5F6368] tabular-nums">{n}</span>
                        <Circle className="w-4 h-4 text-[#9AA0A6]" />
                      </div>
                    ))}
                    {question.scaleMaxLabel && (
                      <span className="text-[12px] text-[#5F6368] shrink-0">{question.scaleMaxLabel}</span>
                    )}
                  </div>
                )}
                {active && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={question.scaleMinLabel ?? ''}
                      onChange={(e) => onChange({ ...question, scaleMinLabel: e.target.value })}
                      placeholder={`Label for ${question.scaleMin ?? 1} (optional)`}
                      className="px-2 py-1 border-b border-[#E0E0E0] text-[13px] outline-none focus:border-[#673AB7]"
                    />
                    <input
                      type="text"
                      value={question.scaleMaxLabel ?? ''}
                      onChange={(e) => onChange({ ...question, scaleMaxLabel: e.target.value })}
                      placeholder={`Label for ${question.scaleMax ?? 5} (optional)`}
                      className="px-2 py-1 border-b border-[#E0E0E0] text-[13px] outline-none focus:border-[#673AB7]"
                    />
                  </div>
                )}
              </div>
            )}

            {isGridType(question.type) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="text-[12px] font-semibold text-[#5F6368] uppercase tracking-wide">Rows</div>
                  {(question.gridRows ?? []).map((row, rIdx) => (
                    <div key={rIdx} className="flex items-center gap-2">
                      <span className="text-[12px] text-[#5F6368] w-4 tabular-nums">{rIdx + 1}.</span>
                      {active ? (
                        <input
                          type="text"
                          value={row}
                          onChange={(e) => {
                            const next = [...(question.gridRows ?? [])];
                            next[rIdx] = e.target.value;
                            onChange({ ...question, gridRows: next });
                          }}
                          className="flex-1 py-1 border-b border-transparent hover:border-[#DADCE0] focus:border-[#673AB7] text-[13.5px] outline-none"
                        />
                      ) : (
                        <span className="text-[13.5px] text-[#3C4043]">{row}</span>
                      )}
                      {active && (question.gridRows?.length ?? 0) > 1 && (
                        <button
                          type="button"
                          onClick={() => onChange({ ...question, gridRows: (question.gridRows ?? []).filter((_, i) => i !== rIdx) })}
                          className="w-6 h-6 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                  {active && (
                    <button
                      type="button"
                      onClick={() => onChange({ ...question, gridRows: [...(question.gridRows ?? []), `Row ${(question.gridRows?.length ?? 0) + 1}`] })}
                      className="text-[12.5px] text-[#5F6368] hover:text-[#202124] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add row
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="text-[12px] font-semibold text-[#5F6368] uppercase tracking-wide">Columns</div>
                  {(question.gridColumns ?? []).map((col, cIdx) => (
                    <div key={cIdx} className="flex items-center gap-2">
                      {question.type === 'mc_grid' ? (
                        <Circle className="w-3.5 h-3.5 text-[#9AA0A6] shrink-0" />
                      ) : (
                        <CheckSquare className="w-3.5 h-3.5 text-[#9AA0A6] shrink-0" />
                      )}
                      {active ? (
                        <input
                          type="text"
                          value={col}
                          onChange={(e) => {
                            const next = [...(question.gridColumns ?? [])];
                            next[cIdx] = e.target.value;
                            onChange({ ...question, gridColumns: next });
                          }}
                          className="flex-1 py-1 border-b border-transparent hover:border-[#DADCE0] focus:border-[#673AB7] text-[13.5px] outline-none"
                        />
                      ) : (
                        <span className="text-[13.5px] text-[#3C4043]">{col}</span>
                      )}
                      {active && (question.gridColumns?.length ?? 0) > 1 && (
                        <button
                          type="button"
                          onClick={() => onChange({ ...question, gridColumns: (question.gridColumns ?? []).filter((_, i) => i !== cIdx) })}
                          className="w-6 h-6 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                  {active && (
                    <button
                      type="button"
                      onClick={() => onChange({ ...question, gridColumns: [...(question.gridColumns ?? []), `Column ${(question.gridColumns?.length ?? 0) + 1}`] })}
                      className="text-[12.5px] text-[#5F6368] hover:text-[#202124] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add column
                    </button>
                  )}
                </div>
                {active && (
                  <div className="sm:col-span-2 flex flex-wrap items-center gap-5 pt-2 border-t border-[#ECEEF1] text-[12.5px] text-[#3C4043]">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <FormSwitch
                        checked={Boolean(question.requireResponsePerRow ?? question.required)}
                        onChange={(v) => onChange({ ...question, requireResponsePerRow: v, required: v })}
                        label="Require a response in each row"
                        accent={primaryColor}
                      />
                      <span>Require a response in each row</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <FormSwitch
                        checked={Boolean(question.limitOnePerColumn)}
                        onChange={(v) => onChange({ ...question, limitOnePerColumn: v })}
                        label="Limit to one response per column"
                        accent={primaryColor}
                      />
                      <span>Limit to one response per column</span>
                    </label>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Validation Editor */}
        {active && showValidation && (isTextType(question.type) || question.type === 'checkboxes') && (
          <div className="pt-3 border-t border-[#E8EAED] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-[#5F6368]">
                <ShieldCheck className="w-4 h-4" style={{ color: primaryColor }} />
                <span>Response validation</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowValidation(false);
                  onChange({ ...question, validation: { kind: 'none' } });
                }}
                aria-label="Remove validation"
                className="w-7 h-7 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <ExpressiveSelect<FormValidationKind>
                value={question.validation?.kind ?? 'none'}
                options={question.type === 'checkboxes' ? VALIDATION_OPTIONS_CHECKBOX : VALIDATION_OPTIONS_TEXT}
                onChange={(kind) =>
                  onChange({
                    ...question,
                    validation: { kind, min: null, max: null, pattern: '', errorMessage: question.validation?.errorMessage },
                  })
                }
                compact
                fullWidth
                accent={primaryColor}
              />
              <input
                type="text"
                value={question.validation?.errorMessage ?? ''}
                onChange={(e) =>
                  onChange({
                    ...question,
                    validation: { ...(question.validation ?? { kind: 'none' }), errorMessage: e.target.value },
                  })
                }
                placeholder="Custom error text (optional)"
                className="h-9 px-3 rounded-lg border border-[#DADCE0] text-[13px] outline-none"
              />
            </div>

            {(question.validation?.kind === 'number' ||
              question.validation?.kind === 'integer' ||
              question.validation?.kind === 'length' ||
              question.validation?.kind === 'checkbox_count') && (
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="number"
                  value={question.validation.min ?? ''}
                  onChange={(e) =>
                    onChange({
                      ...question,
                      validation: {
                        ...question.validation!,
                        min: e.target.value === '' ? null : Number(e.target.value),
                      },
                    })
                  }
                  placeholder="Min"
                  className="h-9 px-3 rounded-lg border border-[#DADCE0] text-[13px] tabular-nums outline-none"
                />
                <input
                  type="number"
                  value={question.validation.max ?? ''}
                  onChange={(e) =>
                    onChange({
                      ...question,
                      validation: {
                        ...question.validation!,
                        max: e.target.value === '' ? null : Number(e.target.value),
                      },
                    })
                  }
                  placeholder="Max"
                  className="h-9 px-3 rounded-lg border border-[#DADCE0] text-[13px] tabular-nums outline-none"
                />
              </div>
            )}

            {(question.validation?.kind === 'text_contains' ||
              question.validation?.kind === 'text_not_contains') && (
              <input
                type="text"
                value={question.validation.pattern ?? ''}
                onChange={(e) =>
                  onChange({
                    ...question,
                    validation: { ...question.validation!, pattern: e.target.value },
                  })
                }
                placeholder={question.validation.kind === 'text_contains' ? 'Text that must appear' : 'Text that must not appear'}
                className="w-full h-9 px-3 rounded-lg border border-[#DADCE0] text-[13px] outline-none"
              />
            )}

            {question.validation?.kind === 'regex' && (
              <div className="space-y-1">
                <input
                  type="text"
                  value={question.validation.pattern ?? ''}
                  onChange={(e) =>
                    onChange({
                      ...question,
                      validation: { ...question.validation!, pattern: e.target.value },
                    })
                  }
                  placeholder="Pattern (e.g. ^[A-Z]{2}-\d{4}$)"
                  className="w-full h-9 px-3 rounded-lg border border-[#DADCE0] font-mono text-[13px] outline-none"
                />
                {regexStatus && !regexStatus.safe && (
                  <p className="text-[12px] text-[#D93025]">{regexStatus.reason}</p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Active Card Bottom Footer */}
        {active && !answerKeyOpen && (
          <div className="pt-3 border-t border-[#E8EAED] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {isQuiz && (
                <button
                  type="button"
                  data-testid={`answer-key-btn-${question.id}`}
                  onClick={() => setAnswerKeyOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium hover:bg-[#F0EBF8] transition-colors cursor-pointer"
                  style={{ color: primaryColor }}
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Answer key</span>
                  <span className="text-[#5F6368] font-normal tabular-nums">
                    ({question.quiz?.points ?? 0} pts)
                  </span>
                </button>
              )}
              {(question.type === 'multiple_choice' || question.type === 'dropdown') && (
                <button
                  type="button"
                  data-testid={`branch-toggle-btn-${question.id}`}
                  onClick={() => setShowBranching((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer ${
                    showBranching ? 'bg-[#F0EBF8]' : 'text-[#5F6368] hover:bg-[#F1F3F4]'
                  }`}
                  style={showBranching ? { color: primaryColor } : undefined}
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  <span>{showBranching ? 'Branching on' : 'Branching'}</span>
                </button>
              )}
              {question.shuffleOptions && (
                <span className="text-[12px] text-[#5F6368] inline-flex items-center gap-1">
                  <Shuffle className="w-3.5 h-3.5" /> Shuffled
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5 ml-auto">
              <button
                type="button"
                disabled={!canMoveUp}
                onClick={onMoveUp}
                title="Move up"
                aria-label="Move question up"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] disabled:opacity-30 cursor-pointer"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={!canMoveDown}
                onClick={onMoveDown}
                title="Move down"
                aria-label="Move question down"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] disabled:opacity-30 cursor-pointer"
              >
                <ArrowDown className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onDuplicate}
                title="Duplicate question"
                aria-label="Duplicate question"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
              >
                <Copy className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onDelete}
                title="Delete question"
                aria-label="Delete question"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#FCE8E6] hover:text-[#D93025] cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>

              <span className="h-5 w-px bg-[#DADCE0] mx-1" aria-hidden="true" />

              <div className="flex items-center gap-2">
                <span className="text-[13px] text-[#3C4043]">Required</span>
                <FormSwitch
                  checked={question.required}
                  onChange={(req) => onChange({ ...question, required: req })}
                  label="Required"
                  accent={primaryColor}
                />
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-label="More question options"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#5F6368] hover:bg-[#F1F3F4] cursor-pointer"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 bottom-full mb-1 w-60 bg-white rounded-lg shadow-[0_4px_16px_rgba(32,33,36,0.16)] border border-[#E0E0E0] py-1.5 z-30"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowDesc((v) => !v);
                        setMenuOpen(false);
                      }}
                      className="w-full px-3.5 py-2 text-left text-[13px] text-[#202124] hover:bg-[#F1F3F4] flex items-center justify-between cursor-pointer"
                    >
                      <span>Description</span>
                      {showDesc && <Check className="w-4 h-4" style={{ color: primaryColor }} />}
                    </button>
                    {(isTextType(question.type) || question.type === 'checkboxes') && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShowValidation((v) => !v);
                          if (!showValidation && (!question.validation || question.validation.kind === 'none')) {
                            onChange({
                              ...question,
                              validation: {
                                kind: question.type === 'checkboxes' ? 'checkbox_count' : 'email',
                              },
                            });
                          }
                          setMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2 text-left text-[13px] text-[#202124] hover:bg-[#F1F3F4] flex items-center justify-between cursor-pointer"
                      >
                        <span>Response validation</span>
                        {showValidation && <Check className="w-4 h-4" style={{ color: primaryColor }} />}
                      </button>
                    )}
                    {(question.type === 'multiple_choice' || question.type === 'dropdown') && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShowBranching((v) => !v);
                          setMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2 text-left text-[13px] text-[#202124] hover:bg-[#F1F3F4] flex items-center justify-between cursor-pointer"
                      >
                        <span>Go to section based on answer</span>
                        {showBranching && <Check className="w-4 h-4" style={{ color: primaryColor }} />}
                      </button>
                    )}
                    {isChoiceType(question.type) && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onChange({ ...question, shuffleOptions: !question.shuffleOptions });
                          setMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2 text-left text-[13px] text-[#202124] hover:bg-[#F1F3F4] flex items-center justify-between cursor-pointer"
                      >
                        <span>Shuffle option order</span>
                        {question.shuffleOptions && <Check className="w-4 h-4" style={{ color: primaryColor }} />}
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="w-full px-3.5 py-2 text-left text-[13px] text-[#5F6368] hover:bg-[#F1F3F4] flex items-center justify-between cursor-pointer"
                    >
                      <span>Close menu</span>
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
