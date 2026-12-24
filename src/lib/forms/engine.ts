import { escapeCsvCell, sanitizeUrl } from '../security/sanitize.ts';
import type {
  FormAnswerValue,
  FormBranchCondition,
  FormBranchOperator,
  FormBranchRule,
  FormBranchingIssue,
  FormDefinition,
  FormGradingResult,
  FormQuestion,
  FormQuestionGrade,
  FormQuestionSummary,
  FormQuestionType,
  FormResponse,
  FormSchemaSnapshotItem,
  FormSummary,
  PublicFormDefinition,
  PublicFormQuestion,
} from './types.ts';

export const SUBMIT_SENTINEL = '__SUBMIT__';

export interface FormThemePreset {
  id: string;
  name: string;
  primaryColor: string;
  backgroundColor: string;
}

export const FORM_THEME_PRESETS: FormThemePreset[] = [
  { id: 'purple', name: 'Classic Purple', primaryColor: '#673AB7', backgroundColor: '#F0EBF8' },
  { id: 'indigo', name: 'Indigo', primaryColor: '#3F51B5', backgroundColor: '#ECEFF8' },
  { id: 'blue', name: 'Cobalt Blue', primaryColor: '#1A73E8', backgroundColor: '#E8F0FE' },
  { id: 'teal', name: 'Teal', primaryColor: '#009688', backgroundColor: '#E0F2F1' },
  { id: 'green', name: 'Emerald', primaryColor: '#0F9D58', backgroundColor: '#E6F4EA' },
  { id: 'amber', name: 'Amber', primaryColor: '#E37400', backgroundColor: '#FEF3E2' },
  { id: 'red', name: 'Coral Red', primaryColor: '#D93025', backgroundColor: '#FCE8E6' },
  { id: 'slate', name: 'Slate', primaryColor: '#455A64', backgroundColor: '#ECEFF1' },
];

export const QUESTION_TYPE_OPTIONS: { value: FormQuestionType; label: string }[] = [
  { value: 'short_text', label: 'Short answer' },
  { value: 'paragraph', label: 'Paragraph' },
  { value: 'multiple_choice', label: 'Multiple choice' },
  { value: 'checkboxes', label: 'Checkboxes' },
  { value: 'dropdown', label: 'Dropdown' },
  { value: 'file_upload', label: 'File upload' },
  { value: 'linear_scale', label: 'Linear scale' },
  { value: 'rating', label: 'Rating' },
  { value: 'mc_grid', label: 'Multiple-choice grid' },
  { value: 'checkbox_grid', label: 'Checkbox grid' },
  { value: 'date', label: 'Date' },
  { value: 'time', label: 'Time' },
];

export function isContentBlockType(type: FormQuestionType): boolean {
  return type === 'title_block' || type === 'image_block' || type === 'video_block';
}

export function isChoiceType(type: FormQuestionType): boolean {
  return type === 'multiple_choice' || type === 'checkboxes' || type === 'dropdown';
}

export function isGridType(type: FormQuestionType): boolean {
  return type === 'mc_grid' || type === 'checkbox_grid';
}

export function isTextType(type: FormQuestionType): boolean {
  return type === 'short_text' || type === 'paragraph';
}

export function computeClosedReason(
  def: FormDefinition,
  responseCount: number,
  now = Date.now(),
): { closedReason: PublicFormDefinition['closedReason']; closedMessage: string } {
  const pub = def.publish;
  const msg = (pub?.closedMessage || def.settings.closedMessage || '').trim() ||
    'This form is no longer accepting responses.';
  if (!def.settings.acceptingResponses) {
    return { closedReason: 'manual', closedMessage: msg };
  }
  const closeAt = pub?.closeAt ?? def.settings.closeAt ?? null;
  if (typeof closeAt === 'number' && Number.isFinite(closeAt) && now >= closeAt) {
    return { closedReason: 'deadline', closedMessage: msg };
  }
  const maxResponses = pub?.maxResponses ?? def.settings.maxResponses ?? null;
  if (typeof maxResponses === 'number' && Number.isFinite(maxResponses) && maxResponses > 0 && responseCount >= maxResponses) {
    return { closedReason: 'max_responses', closedMessage: msg };
  }
  return { closedReason: null, closedMessage: '' };
}

export function deriveSoftTint(hex: string): string {
  const clean = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return '#F0EBF8';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  // Mix 9% primary with 91% white for a calm Google Forms canvas tint
  const mix = (c: number) => Math.round(c * 0.09 + 255 * 0.91);
  return `#${mix(r).toString(16).padStart(2, '0')}${mix(g).toString(16).padStart(2, '0')}${mix(b).toString(16).padStart(2, '0')}`.toUpperCase();
}

export function isValidHexColor(hex: unknown): hex is string {
  return typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex.trim());
}

export function makeFormId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function sanitizePublicForm(
  def: FormDefinition,
  title: string,
  alreadySubmitted = false,
  meta?: {
    publishedVersion?: number;
    shortSlug?: string | null;
    closedReason?: PublicFormDefinition['closedReason'];
    closedMessage?: string;
  },
): PublicFormDefinition {
  const questions: PublicFormQuestion[] = def.questions.map((q) => ({
    id: q.id,
    sectionId: q.sectionId,
    type: q.type,
    title: q.title,
    description: q.description,
    required: isContentBlockType(q.type) ? false : q.required,
    shuffleOptions: q.shuffleOptions,
    options: q.options
      ? q.options.map((o) => ({
          id: o.id,
          label: o.label,
          imageUrl: o.imageUrl ?? null,
          isOther: Boolean(o.isOther),
          goToSectionId: o.goToSectionId ?? null,
        }))
      : undefined,
    allowOther: Boolean(q.allowOther),
    scaleMin: q.scaleMin,
    scaleMax: q.scaleMax,
    scaleMinLabel: q.scaleMinLabel,
    scaleMaxLabel: q.scaleMaxLabel,
    ratingIcon: q.ratingIcon,
    ratingMax: q.ratingMax,
    gridRows: q.gridRows ? [...q.gridRows] : undefined,
    gridColumns: q.gridColumns ? [...q.gridColumns] : undefined,
    limitOnePerColumn: Boolean(q.limitOnePerColumn),
    requireResponsePerRow: Boolean(q.requireResponsePerRow),
    timeMode: q.timeMode,
    dateIncludeTime: q.dateIncludeTime,
    dateIncludeYear: q.dateIncludeYear,
    fileUpload: q.fileUpload ? { ...q.fileUpload, allowedTypes: [...q.fileUpload.allowedTypes] } : undefined,
    mediaUrl: q.mediaUrl ?? null,
    mediaCaption: q.mediaCaption,
    validation: q.validation ? { ...q.validation } : undefined,
    // Zero-leakage: point values never appear in the public schema. They are
    // only returned in the server-graded submission result when the author
    // enabled `showPointValues`.
    points: undefined,
  }));

  return {
    docId: def.docId,
    title,
    schemaVersion: def.schemaVersion,
    publishedVersion: meta?.publishedVersion ?? def.publish?.publishedVersion,
    shortSlug: meta?.shortSlug ?? def.publish?.shortSlug ?? null,
    description: def.description,
    theme: {
      ...def.theme,
      headerStyle: def.theme.headerStyle ? { ...def.theme.headerStyle } : undefined,
      questionStyle: def.theme.questionStyle ? { ...def.theme.questionStyle } : undefined,
      textStyle: def.theme.textStyle ? { ...def.theme.textStyle } : undefined,
      suggestedPalette: def.theme.suggestedPalette ? [...def.theme.suggestedPalette] : undefined,
    },
    settings: {
      ...def.settings,
      acceptingResponses: meta?.closedReason ? false : def.settings.acceptingResponses,
    },
    sections: def.sections.map((s) => ({
      ...s,
      branchRules: s.branchRules
        ? s.branchRules.map((r) => ({
            ...r,
            conditions: r.conditions.map((c) => ({ ...c, values: c.values ? [...c.values] : undefined })),
          }))
        : undefined,
    })),
    questions,
    alreadySubmitted,
    closedReason: meta?.closedReason ?? null,
    closedMessage: meta?.closedMessage ?? (def.publish?.closedMessage || def.settings.closedMessage || ''),
  };
}

export function createSchemaSnapshot(def: FormDefinition): FormSchemaSnapshotItem[] {
  return def.questions
    .filter((q) => !isContentBlockType(q.type))
    .map((q) => ({
      id: q.id,
      title: q.title || 'Untitled question',
      type: q.type,
      options: q.options?.map((o) => o.label),
      gridRows: q.gridRows ? [...q.gridRows] : undefined,
      gridColumns: q.gridColumns ? [...q.gridColumns] : undefined,
      scaleMin: q.scaleMin,
      scaleMax: q.scaleMax,
      points: def.settings.isQuiz ? Math.max(0, Number(q.quiz?.points ?? 0)) : undefined,
    }));
}

/**
 * Checks a user-supplied regex pattern for common ReDoS hazards and length limits
 * before compiling it.
 */
export function isSafeRegexPattern(pattern: string): { safe: boolean; reason?: string } {
  if (typeof pattern !== 'string') return { safe: false, reason: 'Pattern must be text' };
  const trimmed = pattern.trim();
  if (!trimmed) return { safe: false, reason: 'Pattern cannot be empty' };
  if (trimmed.length > 120) return { safe: false, reason: 'Pattern must be 120 characters or fewer' };

  // Reject nested quantifiers, backreferences, and complex lookaround quantifiers
  if (/\([^)]*[+*][^)]*\)[+*?{]/.test(trimmed)) {
    return { safe: false, reason: 'Nested quantifiers are not allowed for safety' };
  }
  if (/\\[1-9]/.test(trimmed)) {
    return { safe: false, reason: 'Backreferences are not allowed for safety' };
  }
  if (/\(\?[=!<]/.test(trimmed)) {
    return { safe: false, reason: 'Lookaround assertions are not allowed for safety' };
  }
  if (/(\+|\*|\?|\})\s*(\+|\*|\{)/.test(trimmed)) {
    return { safe: false, reason: 'Repeated quantifiers are not allowed for safety' };
  }

  try {
    new RegExp(trimmed);
  } catch {
    return { safe: false, reason: 'Invalid regular expression syntax' };
  }
  return { safe: true };
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^\d{2}:\d{2}$/;

export function isValidEmail(value: string): boolean {
  const v = value.trim();
  return v.length > 3 && v.length <= 254 && EMAIL_PATTERN.test(v);
}

function isEmptyAnswer(value: FormAnswerValue): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object') {
    const values = Object.values(value);
    if (values.length === 0) return true;
    return values.every((v) => (Array.isArray(v) ? v.length === 0 : String(v ?? '').trim().length === 0));
  }
  return true;
}

export function validateFormAnswer(
  q: FormQuestion | PublicFormQuestion,
  raw: unknown,
): { ok: boolean; value: FormAnswerValue; error?: string } {
  if (isContentBlockType(q.type)) {
    return { ok: true, value: null };
  }
  let value: FormAnswerValue = null;

  if (q.type === 'checkboxes') {
    const arr = Array.isArray(raw)
      ? raw.map((x) => String(x ?? '').trim()).filter(Boolean)
      : [];
    const allowed = new Set((q.options ?? []).map((o) => o.label));
    if (allowed.size > 0 && !q.allowOther) {
      const invalid = arr.find((item) => !allowed.has(item));
      if (invalid) {
        return { ok: false, value: null, error: 'Please choose from the listed options.' };
      }
    }
    value = Array.from(new Set(arr)).slice(0, 100);
  } else if (q.type === 'multiple_choice' || q.type === 'dropdown') {
    const str = raw == null ? '' : String(raw).trim();
    if (str) {
      const allowed = new Set((q.options ?? []).map((o) => o.label));
      if (allowed.size > 0 && !allowed.has(str) && !(q.type === 'multiple_choice' && q.allowOther)) {
        return { ok: false, value: null, error: 'Please choose a valid option.' };
      }
      value = str;
    }
  } else if (q.type === 'linear_scale') {
    const str = raw == null ? '' : String(raw).trim();
    if (str) {
      const num = Number(str);
      const min = q.scaleMin ?? 1;
      const max = q.scaleMax ?? 5;
      if (!Number.isInteger(num) || num < min || num > max) {
        return { ok: false, value: null, error: `Please select a number between ${min} and ${max}.` };
      }
      value = String(num);
    }
  } else if (q.type === 'rating') {
    const str = raw == null ? '' : String(raw).trim();
    if (str) {
      const num = Number(str);
      const max = q.ratingMax ?? 5;
      if (!Number.isInteger(num) || num < 1 || num > max) {
        return { ok: false, value: null, error: `Please select a rating between 1 and ${max}.` };
      }
      value = String(num);
    }
  } else if (q.type === 'file_upload') {
    const list = Array.isArray(raw)
      ? raw.map((x) => String(x ?? '').trim()).filter(Boolean)
      : typeof raw === 'string' && raw.trim()
        ? [raw.trim()]
        : [];
    const maxFiles = q.fileUpload?.maxFiles ?? 5;
    if (list.length > maxFiles) {
      return { ok: false, value: null, error: `Please upload at most ${maxFiles} file(s).` };
    }
    value = list.length > 0 ? list.slice(0, maxFiles) : null;
  } else if (q.type === 'mc_grid') {
    const record: Record<string, string> = {};
    const rows = q.gridRows ?? [];
    const cols = new Set(q.gridColumns ?? []);
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const row of rows) {
        const picked = (raw as Record<string, unknown>)[row];
        if (typeof picked === 'string' && picked.trim()) {
          if (cols.size > 0 && !cols.has(picked.trim())) {
            return { ok: false, value: null, error: 'Please select valid grid options.' };
          }
          record[row] = picked.trim();
        }
      }
    }
    value = record;
    if (q.limitOnePerColumn) {
      const usedCols = new Set<string>();
      for (const colVal of Object.values(record)) {
        if (usedCols.has(colVal)) {
          return { ok: false, value, error: 'Please do not select more than one response per column.' };
        }
        usedCols.add(colVal);
      }
    }
    if ((q.required || q.requireResponsePerRow) && rows.length > 0 && rows.some((r) => !record[r])) {
      return { ok: false, value, error: 'Please select one response per row.' };
    }
  } else if (q.type === 'checkbox_grid') {
    const record: Record<string, string[]> = {};
    const rows = q.gridRows ?? [];
    const cols = new Set(q.gridColumns ?? []);
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const row of rows) {
        const picked = (raw as Record<string, unknown>)[row];
        if (Array.isArray(picked)) {
          const clean = picked
            .map((item) => String(item ?? '').trim())
            .filter((item) => item && (cols.size === 0 || cols.has(item)));
          if (clean.length > 0) record[row] = Array.from(new Set(clean));
        }
      }
    }
    value = record;
    if (q.limitOnePerColumn) {
      const usedCols = new Set<string>();
      for (const list of Object.values(record)) {
        for (const colVal of list) {
          if (usedCols.has(colVal)) {
            return { ok: false, value, error: 'Please do not select more than one response per column.' };
          }
          usedCols.add(colVal);
        }
      }
    }
    if ((q.required || q.requireResponsePerRow) && rows.length > 0 && rows.some((r) => !record[r] || record[r].length === 0)) {
      return { ok: false, value, error: 'Please select at least one option per row.' };
    }
  } else {
    const str = raw == null ? '' : String(raw).slice(0, 5000);
    value = str.trim() ? str.trim() : null;
  }

  if (isEmptyAnswer(value)) {
    if (q.required) {
      return { ok: false, value: null, error: 'This is a required question.' };
    }
    return { ok: true, value: null };
  }

  if (q.type === 'date' && typeof value === 'string') {
    const dateOk = q.dateIncludeTime
      ? /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value) || DATE_PATTERN.test(value)
      : DATE_PATTERN.test(value);
    if (!dateOk) {
      return { ok: false, value, error: 'Please enter a valid date (YYYY-MM-DD).' };
    }
  }
  if (q.type === 'time' && typeof value === 'string') {
    const timeOk = q.timeMode === 'duration' ? /^\d{1,3}:\d{2}(:\d{2})?$/.test(value) : TIME_PATTERN.test(value);
    if (!timeOk) {
      return {
        ok: false,
        value,
        error: q.timeMode === 'duration' ? 'Please enter a valid duration (HH:MM:SS).' : 'Please enter a valid time (HH:MM).',
      };
    }
  }

  const rule = q.validation;
  if (!rule || rule.kind === 'none') return { ok: true, value };
  const customMsg = rule.errorMessage?.trim() || undefined;

  if (q.type === 'checkboxes' && rule.kind === 'checkbox_count' && Array.isArray(value)) {
    if (rule.min != null && value.length < rule.min) {
      return { ok: false, value, error: customMsg ?? `Please select at least ${rule.min} option(s).` };
    }
    if (rule.max != null && value.length > rule.max) {
      return { ok: false, value, error: customMsg ?? `Please select at most ${rule.max} option(s).` };
    }
  }

  if (typeof value === 'string') {
    if (rule.kind === 'email' && !isValidEmail(value)) {
      return { ok: false, value, error: customMsg ?? 'Please enter a valid email address.' };
    }
    if (rule.kind === 'url') {
      const safe = sanitizeUrl(value);
      if (safe === '#' || !/^https?:\/\//i.test(safe)) {
        return { ok: false, value, error: customMsg ?? 'Please enter a valid http(s) URL.' };
      }
    }
    if (rule.kind === 'number' || rule.kind === 'integer') {
      const num = Number(value);
      if (!Number.isFinite(num) || (rule.kind === 'integer' && !Number.isInteger(num))) {
        return {
          ok: false,
          value,
          error: customMsg ?? (rule.kind === 'integer' ? 'Please enter a whole number.' : 'Please enter a valid number.'),
        };
      }
      if (rule.min != null && num < rule.min) {
        return { ok: false, value, error: customMsg ?? `Value must be at least ${rule.min}.` };
      }
      if (rule.max != null && num > rule.max) {
        return { ok: false, value, error: customMsg ?? `Value must be at most ${rule.max}.` };
      }
    }
    if (rule.kind === 'length') {
      if (rule.min != null && value.length < rule.min) {
        return { ok: false, value, error: customMsg ?? `Minimum length is ${rule.min} characters.` };
      }
      if (rule.max != null && value.length > rule.max) {
        return { ok: false, value, error: customMsg ?? `Maximum length is ${rule.max} characters.` };
      }
    }
    if (rule.kind === 'text_contains' && rule.pattern) {
      if (!value.toLowerCase().includes(rule.pattern.toLowerCase())) {
        return { ok: false, value, error: customMsg ?? `Response must contain "${rule.pattern}".` };
      }
    }
    if (rule.kind === 'text_not_contains' && rule.pattern) {
      if (value.toLowerCase().includes(rule.pattern.toLowerCase())) {
        return { ok: false, value, error: customMsg ?? `Response must not contain "${rule.pattern}".` };
      }
    }
    if (rule.kind === 'regex' && rule.pattern) {
      const check = isSafeRegexPattern(rule.pattern);
      if (!check.safe) {
        return { ok: false, value, error: 'Validation pattern is disabled for safety.' };
      }
      // Bound tested text length to guarantee fast execution
      const sample = value.slice(0, 500);
      const re = new RegExp(rule.pattern.trim());
      if (!re.test(sample)) {
        return { ok: false, value, error: customMsg ?? 'Response does not match the required format.' };
      }
    }
  }

  return { ok: true, value };
}

export const BRANCH_OPERATOR_OPTIONS: { value: FormBranchOperator; label: string }[] = [
  { value: 'equals', label: 'equals' },
  { value: 'not_equals', label: 'does not equal' },
  { value: 'contains', label: 'contains' },
  { value: 'not_contains', label: 'does not contain' },
  { value: 'includes_any', label: 'includes any of' },
  { value: 'includes_all', label: 'includes all of' },
  { value: 'greater_than', label: 'is greater than' },
  { value: 'less_than', label: 'is less than' },
  { value: 'between', label: 'is between' },
  { value: 'is_answered', label: 'is answered' },
  { value: 'is_empty', label: 'is empty' },
];

export function getBranchOperatorsForType(type: FormQuestionType): { value: FormBranchOperator; label: string }[] {
  if (type === 'multiple_choice' || type === 'dropdown') {
    return BRANCH_OPERATOR_OPTIONS.filter((o) =>
      ['equals', 'not_equals', 'includes_any', 'is_answered', 'is_empty'].includes(o.value),
    );
  }
  if (type === 'checkboxes') {
    return BRANCH_OPERATOR_OPTIONS.filter((o) =>
      ['includes_any', 'includes_all', 'contains', 'not_contains', 'is_answered', 'is_empty'].includes(o.value),
    );
  }
  if (type === 'linear_scale') {
    return BRANCH_OPERATOR_OPTIONS.filter((o) =>
      ['equals', 'not_equals', 'greater_than', 'less_than', 'between', 'is_answered', 'is_empty'].includes(o.value),
    );
  }
  if (type === 'date' || type === 'time') {
    return BRANCH_OPERATOR_OPTIONS.filter((o) =>
      ['equals', 'not_equals', 'greater_than', 'less_than', 'between', 'is_answered', 'is_empty'].includes(o.value),
    );
  }
  if (type === 'mc_grid' || type === 'checkbox_grid') {
    return BRANCH_OPERATOR_OPTIONS.filter((o) =>
      ['contains', 'not_contains', 'is_answered', 'is_empty'].includes(o.value),
    );
  }
  // short_text / paragraph
  return BRANCH_OPERATOR_OPTIONS.filter((o) =>
    ['equals', 'not_equals', 'contains', 'not_contains', 'greater_than', 'less_than', 'between', 'is_answered', 'is_empty'].includes(o.value),
  );
}

export function evaluateBranchCondition(
  cond: FormBranchCondition,
  answer: FormAnswerValue | undefined,
): boolean {
  const empty = answer === undefined || isEmptyAnswer(answer);
  if (cond.operator === 'is_answered') return !empty;
  if (cond.operator === 'is_empty') return empty;
  if (empty) return cond.operator === 'not_equals' || cond.operator === 'not_contains';

  const targetVal = (cond.value ?? '').trim();
  const targetMax = (cond.valueMax ?? '').trim();
  const targetList = (cond.values && cond.values.length > 0 ? cond.values : targetVal ? [targetVal] : [])
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
  const answerText = formatAnswerValue(answer).trim();
  const answerLower = answerText.toLowerCase();
  const targetLower = targetVal.toLowerCase();

  if (cond.operator === 'equals') {
    if (Array.isArray(answer)) return answer.length === 1 && answer[0].trim().toLowerCase() === targetLower;
    return answerLower === targetLower;
  }
  if (cond.operator === 'not_equals') {
    if (Array.isArray(answer)) return !(answer.length === 1 && answer[0].trim().toLowerCase() === targetLower);
    return answerLower !== targetLower;
  }
  if (cond.operator === 'contains') {
    return Boolean(targetLower) && answerLower.includes(targetLower);
  }
  if (cond.operator === 'not_contains') {
    return !targetLower || !answerLower.includes(targetLower);
  }
  if (cond.operator === 'includes_any') {
    if (targetList.length === 0) return false;
    const items = Array.isArray(answer)
      ? answer.map((x) => x.trim().toLowerCase())
      : [answerLower];
    return targetList.some((t) => items.includes(t));
  }
  if (cond.operator === 'includes_all') {
    if (targetList.length === 0) return false;
    const items = Array.isArray(answer)
      ? answer.map((x) => x.trim().toLowerCase())
      : [answerLower];
    return targetList.every((t) => items.includes(t));
  }
  if (cond.operator === 'greater_than' || cond.operator === 'less_than' || cond.operator === 'between') {
    const aNum = Number(answerText);
    const tNum = Number(targetVal);
    if (Number.isFinite(aNum) && targetVal !== '' && Number.isFinite(tNum)) {
      if (cond.operator === 'greater_than') return aNum > tNum;
      if (cond.operator === 'less_than') return aNum < tNum;
      const mNum = Number(targetMax);
      return targetMax !== '' && Number.isFinite(mNum) ? aNum >= Math.min(tNum, mNum) && aNum <= Math.max(tNum, mNum) : aNum >= tNum;
    }
    // Lexicographical comparison for YYYY-MM-DD dates and HH:MM times
    if (cond.operator === 'greater_than') return Boolean(targetVal) && answerText > targetVal;
    if (cond.operator === 'less_than') return Boolean(targetVal) && answerText < targetVal;
    return Boolean(targetVal && targetMax) && answerText >= targetVal && answerText <= targetMax;
  }
  return false;
}

export function evaluateBranchRule(
  rule: FormBranchRule,
  answers: Record<string, FormAnswerValue>,
): boolean {
  if (!rule.conditions || rule.conditions.length === 0) return false;
  if (rule.match === 'any') {
    return rule.conditions.some((c) => evaluateBranchCondition(c, answers[c.questionId]));
  }
  return rule.conditions.every((c) => evaluateBranchCondition(c, answers[c.questionId]));
}

export function resolveNextSectionId(
  def: Pick<FormDefinition, 'sections' | 'questions'>,
  currentSectionId: string,
  answers: Record<string, FormAnswerValue>,
): string {
  const sectionIdx = def.sections.findIndex((s) => s.id === currentSectionId);
  if (sectionIdx < 0) return SUBMIT_SENTINEL;
  const currentSection = def.sections[sectionIdx];
  const validIds = new Set(def.sections.map((s) => s.id));

  // 1. Advanced conditional branching rules (evaluated in priority order; first match wins)
  const rules = currentSection.branchRules ?? [];
  for (const rule of rules) {
    if (!evaluateBranchRule(rule, answers)) continue;
    if (rule.goToSectionId === SUBMIT_SENTINEL) return SUBMIT_SENTINEL;
    if (rule.goToSectionId && validIds.has(rule.goToSectionId) && rule.goToSectionId !== currentSectionId) {
      return rule.goToSectionId;
    }
  }

  // 2. Option-level branching: last matching choice question in this section wins
  const sectionQuestions = def.questions.filter((q) => q.sectionId === currentSectionId);
  for (let i = sectionQuestions.length - 1; i >= 0; i--) {
    const q = sectionQuestions[i];
    if (q.type !== 'multiple_choice' && q.type !== 'dropdown') continue;
    const picked = answers[q.id];
    if (typeof picked !== 'string' || !picked) continue;
    const matchedOpt = (q.options ?? []).find((o) => o.label === picked);
    const target = matchedOpt?.goToSectionId;
    if (target === SUBMIT_SENTINEL) return SUBMIT_SENTINEL;
    if (target && validIds.has(target) && target !== currentSectionId) return target;
  }

  // 3. Default section destination
  if (currentSection.goToSectionId === SUBMIT_SENTINEL) return SUBMIT_SENTINEL;
  if (currentSection.goToSectionId && validIds.has(currentSection.goToSectionId) && currentSection.goToSectionId !== currentSectionId) {
    return currentSection.goToSectionId;
  }

  const nextSection = def.sections[sectionIdx + 1];
  return nextSection ? nextSection.id : SUBMIT_SENTINEL;
}

export function detectBranchingIssues(
  def: Pick<FormDefinition, 'sections' | 'questions'>,
): FormBranchingIssue[] {
  const issues: FormBranchingIssue[] = [];
  if (def.sections.length === 0) return issues;

  const validSectionIds = new Set(def.sections.map((s) => s.id));
  const validQuestionIds = new Set(def.questions.map((q) => q.id));
  const adj = new Map<string, Set<string>>();

  for (let i = 0; i < def.sections.length; i++) {
    const sec = def.sections[i];
    const edges = new Set<string>();
    const addTarget = (target: string | null | undefined, label: string) => {
      if (!target || target === SUBMIT_SENTINEL) return;
      if (!validSectionIds.has(target)) {
        issues.push({
          kind: 'invalid_target',
          sectionId: sec.id,
          message: `${label} points to a missing section.`,
        });
        return;
      }
      if (target !== sec.id) edges.add(target);
    };

    let alwaysSubmits = false;
    for (const rule of sec.branchRules ?? []) {
      for (const c of rule.conditions) {
        if (!validQuestionIds.has(c.questionId)) {
          issues.push({
            kind: 'missing_question',
            sectionId: sec.id,
            message: `A rule in "${sec.title || `Section ${i + 1}`}" references a deleted question.`,
          });
        }
      }
      addTarget(rule.goToSectionId, `A rule in "${sec.title || `Section ${i + 1}`}"`);
    }

    const secQuestions = def.questions.filter((q) => q.sectionId === sec.id);
    for (const q of secQuestions) {
      if (q.type !== 'multiple_choice' && q.type !== 'dropdown') continue;
      for (const opt of q.options ?? []) {
        addTarget(opt.goToSectionId, `Option "${opt.label}" in "${q.title || 'Untitled'}"`);
      }
    }

    if (sec.goToSectionId) {
      if (sec.goToSectionId === SUBMIT_SENTINEL) alwaysSubmits = true;
      else addTarget(sec.goToSectionId, `After "${sec.title || `Section ${i + 1}`}"`);
    }
    if (!alwaysSubmits && !sec.goToSectionId && def.sections[i + 1]) {
      edges.add(def.sections[i + 1].id);
    }

    adj.set(sec.id, edges);
  }

  // BFS reachability from first section
  const reachable = new Set<string>([def.sections[0].id]);
  const queue = [def.sections[0].id];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const next of adj.get(curr) ?? []) {
      if (!reachable.has(next)) {
        reachable.add(next);
        queue.push(next);
      }
    }
  }
  def.sections.forEach((sec, idx) => {
    if (!reachable.has(sec.id)) {
      issues.push({
        kind: 'unreachable',
        sectionId: sec.id,
        message: `"${sec.title || `Section ${idx + 1}`}" cannot be reached from Section 1.`,
      });
    }
  });

  // DFS cycle detection
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const reportedCycles = new Set<string>();
  const dfs = (id: string) => {
    visiting.add(id);
    for (const next of adj.get(id) ?? []) {
      if (visiting.has(next)) {
        if (!reportedCycles.has(next)) {
          reportedCycles.add(next);
          const targetIdx = def.sections.findIndex((s) => s.id === next);
          const targetTitle = def.sections[targetIdx]?.title || `Section ${targetIdx + 1}`;
          issues.push({
            kind: 'cycle',
            sectionId: next,
            message: `Potential loop detected returning to "${targetTitle}".`,
          });
        }
      } else if (!visited.has(next)) {
        dfs(next);
      }
    }
    visiting.delete(id);
    visited.add(id);
  };
  for (const sec of def.sections) {
    if (!visited.has(sec.id)) dfs(sec.id);
  }

  return issues;
}

export function getReachableSectionIds(
  def: Pick<FormDefinition, 'sections' | 'questions'>,
  answers: Record<string, FormAnswerValue>,
): string[] {
  if (def.sections.length === 0) return [];
  const visited: string[] = [];
  const seen = new Set<string>();
  let curr: string = def.sections[0].id;
  while (curr !== SUBMIT_SENTINEL && !seen.has(curr) && visited.length < def.sections.length + 1) {
    seen.add(curr);
    visited.push(curr);
    curr = resolveNextSectionId(def, curr, answers);
  }
  return visited;
}

/**
 * The respondent's active section path: the deterministic chain of sections
 * reached from Section 1 given the current answers (e.g. ['s1', 's3']).
 * Equivalent to the traversal `getReachableSectionIds` performs.
 */
export function getActiveSectionPath(
  def: Pick<FormDefinition, 'sections' | 'questions'>,
  answers: Record<string, FormAnswerValue>,
): string[] {
  return getReachableSectionIds(def, answers);
}

/**
 * Drop every answer whose question lives outside the active section path.
 * Used after Back + branch change so orphaned sections never leak stale
 * (possibly required) answers into validation or submission.
 */
export function pruneAnswersForActivePath(
  def: Pick<FormDefinition, 'sections' | 'questions'>,
  answers: Record<string, FormAnswerValue>,
  activePath?: string[],
): Record<string, FormAnswerValue> {
  const path = activePath ?? getActiveSectionPath(def, answers);
  const active = new Set(path);
  const sectionByQuestion = new Map(def.questions.map((q) => [q.id, q.sectionId]));
  const out: Record<string, FormAnswerValue> = {};
  for (const [qid, val] of Object.entries(answers)) {
    const secId = sectionByQuestion.get(qid);
    if (secId !== undefined && !active.has(secId)) continue;
    out[qid] = val;
  }
  return out;
}

export function pruneStaleAnswers(
  def: Pick<FormDefinition, 'sections' | 'questions'>,
  answers: Record<string, FormAnswerValue>,
): Record<string, FormAnswerValue> {
  return pruneAnswersForActivePath(def, answers);
}

export function validateFormSubmission(
  def: FormDefinition,
  rawAnswers: Record<string, unknown>,
): {
  ok: boolean;
  answers: Record<string, FormAnswerValue>;
  errors: Record<string, string>;
} {
  // First pass coerce valid values so branching resolves accurately
  const draftAnswers: Record<string, FormAnswerValue> = {};
  for (const q of def.questions) {
    const raw = rawAnswers[q.id];
    if (raw === undefined || raw === null) continue;
    if (typeof raw === 'string' || Array.isArray(raw) || typeof raw === 'object') {
      draftAnswers[q.id] = raw as FormAnswerValue;
    }
  }
  const activeSections = new Set(getReachableSectionIds(def, draftAnswers));
  const answers: Record<string, FormAnswerValue> = {};
  const errors: Record<string, string> = {};

  for (const q of def.questions) {
    if (!activeSections.has(q.sectionId)) continue;
    const res = validateFormAnswer(q, rawAnswers[q.id]);
    if (!res.ok) {
      errors[q.id] = res.error ?? 'Invalid response.';
    } else if (res.value !== null) {
      answers[q.id] = res.value;
    }
  }

  return { ok: Object.keys(errors).length === 0, answers, errors };
}

export function gradeFormSubmission(
  def: FormDefinition,
  answers: Record<string, FormAnswerValue>,
): FormGradingResult {
  const items: Record<string, FormQuestionGrade> = {};
  const reachable = new Set(getReachableSectionIds(def, answers));
  let totalEarned = 0;
  let totalPossible = 0;

  for (const q of def.questions) {
    // Only grade questions in sections the respondent actually traversed
    if (reachable.size > 0 && !reachable.has(q.sectionId)) continue;

    const maxPoints = Math.max(0, Number(q.quiz?.points ?? 0));
    const key = (q.quiz?.correctAnswers ?? []).map((a) => a.trim()).filter(Boolean);
    const ans = answers[q.id];
    const allowPartial = Boolean(q.quiz?.partialCredit);
    const caseSensitive = Boolean(q.quiz?.caseSensitive);
    totalPossible += maxPoints;

    let isCorrect: boolean | null = null;
    let earnedPoints = 0;

    if (q.type === 'paragraph' && key.length === 0) {
      isCorrect = null;
    } else if (maxPoints === 0 && key.length === 0) {
      isCorrect = null;
    } else if (q.type === 'multiple_choice' || q.type === 'dropdown' || q.type === 'linear_scale') {
      if (key.length > 0) {
        isCorrect = typeof ans === 'string' && key.includes(ans.trim());
        earnedPoints = isCorrect ? maxPoints : 0;
      }
    } else if (q.type === 'checkboxes') {
      if (key.length > 0) {
        const picked = Array.isArray(ans) ? Array.from(new Set(ans.map((x) => x.trim()).filter(Boolean))).sort() : [];
        const expected = Array.from(new Set(key)).sort();
        const exact = picked.length === expected.length && picked.every((v, i) => v === expected[i]);
        if (exact) {
          isCorrect = true;
          earnedPoints = maxPoints;
        } else if (allowPartial && expected.length > 0) {
          const expectedSet = new Set(expected);
          const hits = picked.filter((v) => expectedSet.has(v)).length;
          const wrong = picked.filter((v) => !expectedSet.has(v)).length;
          const ratio = Math.max(0, (hits - wrong) / expected.length);
          earnedPoints = Math.round(ratio * maxPoints * 100) / 100;
          isCorrect = earnedPoints >= maxPoints;
        } else {
          isCorrect = false;
          earnedPoints = 0;
        }
      }
    } else if (q.type === 'short_text' || q.type === 'date' || q.type === 'time') {
      if (key.length > 0) {
        const raw = typeof ans === 'string' ? ans.trim() : '';
        isCorrect = Boolean(raw) && key.some((k) => (caseSensitive ? k === raw : k.toLowerCase() === raw.toLowerCase()));
        earnedPoints = isCorrect ? maxPoints : 0;
      }
    } else if (q.type === 'mc_grid' || q.type === 'checkbox_grid') {
      if (key.length > 0) {
        // Encoded as "row::col" pairs
        const actualPairs: string[] = [];
        if (ans && typeof ans === 'object' && !Array.isArray(ans)) {
          for (const [r, v] of Object.entries(ans)) {
            if (Array.isArray(v)) v.forEach((c) => actualPairs.push(`${r}::${c}`));
            else if (v) actualPairs.push(`${r}::${v}`);
          }
        }
        const aSorted = Array.from(new Set(actualPairs)).sort();
        const kSorted = Array.from(new Set(key)).sort();
        const exact = aSorted.length === kSorted.length && aSorted.every((v, i) => v === kSorted[i]);
        if (exact) {
          isCorrect = true;
          earnedPoints = maxPoints;
        } else if (allowPartial && kSorted.length > 0) {
          const expectedSet = new Set(kSorted);
          const hits = aSorted.filter((v) => expectedSet.has(v)).length;
          const wrong = aSorted.filter((v) => !expectedSet.has(v)).length;
          const ratio = Math.max(0, (hits - wrong) / kSorted.length);
          earnedPoints = Math.round(ratio * maxPoints * 100) / 100;
          isCorrect = earnedPoints >= maxPoints;
        } else {
          isCorrect = false;
          earnedPoints = 0;
        }
      }
    }

    totalEarned = Math.round((totalEarned + earnedPoints) * 100) / 100;

    const rawFeedback =
      isCorrect === true
        ? q.quiz?.feedbackCorrect?.trim()
        : isCorrect === false
          ? q.quiz?.feedbackIncorrect?.trim()
          : undefined;
    const rawUrl = q.quiz?.feedbackUrl?.trim();
    const safeUrl = rawUrl ? sanitizeUrl(rawUrl) : undefined;

    items[q.id] = {
      questionId: q.id,
      earnedPoints,
      maxPoints,
      isCorrect,
      feedback: rawFeedback || undefined,
      feedbackUrl: safeUrl && safeUrl !== '#' ? safeUrl : undefined,
      correctAnswers: key.length > 0 ? key : undefined,
    };
  }

  return {
    totalEarned,
    totalPossible,
    released: def.settings.releaseMode === 'immediate',
    showPointValues: def.settings.showPointValues,
    items,
  };
}

export function stripPrivateGradingForRespondent(
  def: FormDefinition,
  grading: FormGradingResult,
): FormGradingResult | null {
  if (!def.settings.isQuiz || !grading.released) return null;
  const items: Record<string, FormQuestionGrade> = {};
  const showPoints = def.settings.showPointValues;
  const showCorrect = def.settings.showCorrectAnswers;
  const showMissed = def.settings.showMissedQuestions;
  // Author feedback (which may literally restate the answer key) is part of
  // the missed/correct breakdown: only release it when that breakdown is on.
  const showFeedback = showMissed || showCorrect;

  for (const [qid, item] of Object.entries(grading.items)) {
    items[qid] = {
      questionId: qid,
      earnedPoints: showPoints ? item.earnedPoints : 0,
      maxPoints: showPoints ? item.maxPoints : 0,
      isCorrect: showMissed ? item.isCorrect : null,
      feedback: showFeedback ? item.feedback : undefined,
      feedbackUrl: showFeedback ? item.feedbackUrl : undefined,
      correctAnswers: showCorrect ? item.correctAnswers : undefined,
    };
  }
  return {
    totalEarned: showPoints ? grading.totalEarned : 0,
    totalPossible: showPoints ? grading.totalPossible : 0,
    released: true,
    showPointValues: showPoints,
    items,
  };
}

export function formatAnswerValue(value: FormAnswerValue | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'object') {
    return Object.entries(value)
      .map(([row, v]) => `${row}: ${Array.isArray(v) ? v.join(', ') : v}`)
      .join('; ');
  }
  return String(value);
}

export function computeFormSummary(
  def: FormDefinition,
  responses: FormResponse[],
): FormSummary {
  const questionSummaries: FormQuestionSummary[] = [];
  const seenIds = new Set<string>();

  // Combine current schema questions with any historical snapshot questions
  const orderedQuestions: { id: string; title: string; type: FormQuestionType; options?: string[]; gridRows?: string[]; gridColumns?: string[]; scaleMin?: number; scaleMax?: number; points?: number }[] = [];

  for (const q of def.questions) {
    if (isContentBlockType(q.type)) continue;
    seenIds.add(q.id);
    orderedQuestions.push({
      id: q.id,
      title: q.title || 'Untitled question',
      type: q.type,
      options: q.options?.map((o) => o.label),
      gridRows: q.gridRows,
      gridColumns: q.gridColumns,
      scaleMin: q.scaleMin,
      scaleMax: q.scaleMax,
      points: def.settings.isQuiz ? Math.max(0, Number(q.quiz?.points ?? 0)) : undefined,
    });
  }

  for (const r of responses) {
    for (const item of r.schemaSnapshot ?? []) {
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        orderedQuestions.push({ ...item, title: `${item.title} (archived)` });
      }
    }
  }

  for (const q of orderedQuestions) {
    const qSum: FormQuestionSummary = {
      questionId: q.id,
      title: q.title,
      type: q.type,
      answeredCount: 0,
      totalResponses: responses.length,
      points: q.points,
    };

    const earnedList: number[] = [];

    if (isChoiceType(q.type)) {
      const counts = new Map<string, number>();
      for (const opt of q.options ?? []) counts.set(opt, 0);
      for (const r of responses) {
        const val = r.answers[q.id];
        if (q.type === 'checkboxes' && Array.isArray(val) && val.length > 0) {
          qSum.answeredCount++;
          for (const item of val) counts.set(item, (counts.get(item) ?? 0) + 1);
        } else if (typeof val === 'string' && val.trim()) {
          qSum.answeredCount++;
          counts.set(val, (counts.get(val) ?? 0) + 1);
        }
        const graded = r.grading?.items[q.id];
        // Pending manual-review items (isCorrect === null) are not scored yet
        // and must not drag the average to zero.
        if (graded && graded.isCorrect !== null && typeof graded.earnedPoints === 'number') earnedList.push(graded.earnedPoints);
      }
      const denom = Math.max(1, qSum.answeredCount);
      qSum.optionCounts = Array.from(counts.entries()).map(([label, count]) => ({
        label,
        count,
        percent: Math.round((count / denom) * 100),
      }));
    } else if (q.type === 'linear_scale') {
      const min = q.scaleMin ?? 1;
      const max = q.scaleMax ?? 5;
      const counts = new Map<string, number>();
      for (let n = min; n <= max; n++) counts.set(String(n), 0);
      for (const r of responses) {
        const val = r.answers[q.id];
        if (typeof val === 'string' && val.trim()) {
          qSum.answeredCount++;
          counts.set(val, (counts.get(val) ?? 0) + 1);
        }
        const graded = r.grading?.items[q.id];
        // Pending manual-review items (isCorrect === null) are not scored yet
        // and must not drag the average to zero.
        if (graded && graded.isCorrect !== null && typeof graded.earnedPoints === 'number') earnedList.push(graded.earnedPoints);
      }
      qSum.scaleCounts = Array.from(counts.entries()).map(([value, count]) => ({ value, count }));
    } else if (isGridType(q.type)) {
      const rows = q.gridRows ?? [];
      const cols = q.gridColumns ?? [];
      const matrix = new Map<string, Map<string, number>>();
      for (const row of rows) {
        const cm = new Map<string, number>();
        for (const col of cols) cm.set(col, 0);
        matrix.set(row, cm);
      }
      for (const r of responses) {
        const val = r.answers[q.id];
        const graded = r.grading?.items[q.id];
        if (graded && graded.isCorrect !== null && typeof graded.earnedPoints === 'number') earnedList.push(graded.earnedPoints);
        if (val && typeof val === 'object' && !Array.isArray(val) && Object.keys(val).length > 0) {
          qSum.answeredCount++;
          for (const [row, v] of Object.entries(val)) {
            const rowMap = matrix.get(row) ?? new Map<string, number>();
            matrix.set(row, rowMap);
            const list = Array.isArray(v) ? v : v ? [v] : [];
            for (const c of list) rowMap.set(c, (rowMap.get(c) ?? 0) + 1);
          }
        }
      }
      qSum.gridCounts = Array.from(matrix.entries()).map(([row, cm]) => ({
        row,
        columns: Array.from(cm.entries()).map(([label, count]) => ({ label, count })),
      }));
    } else {
      const texts: { responseId: string; value: string; submittedAt: number; email?: string }[] = [];
      for (const r of responses) {
        const formatted = formatAnswerValue(r.answers[q.id]);
        if (formatted) {
          qSum.answeredCount++;
          texts.push({
            responseId: r.id,
            value: formatted,
            submittedAt: r.submittedAt,
            email: r.respondentEmail,
          });
        }
        const graded = r.grading?.items[q.id];
        // Pending manual-review items (isCorrect === null) are not scored yet
        // and must not drag the average to zero.
        if (graded && graded.isCorrect !== null && typeof graded.earnedPoints === 'number') earnedList.push(graded.earnedPoints);
      }
      qSum.textAnswers = texts;
    }

    qSum.averageEarned =
      earnedList.length > 0
        ? Math.round((earnedList.reduce((a, b) => a + b, 0) / earnedList.length) * 100) / 100
        : null;

    questionSummaries.push(qSum);
  }

  let quizStats: FormSummary['quizStats'];
  if (def.settings.isQuiz && responses.length > 0) {
    const scores = responses.map((r) => r.grading?.totalEarned ?? 0).sort((a, b) => a - b);
    const totalPossible = def.questions.reduce((sum, q) => sum + Math.max(0, Number(q.quiz?.points ?? 0)), 0);
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    const mid = Math.floor(scores.length / 2);
    const median = scores.length % 2 === 1 ? scores[mid] : (scores[mid - 1] + scores[mid]) / 2;
    const dist = new Map<string, number>();
    for (const s of scores) {
      const key = `${s}`;
      dist.set(key, (dist.get(key) ?? 0) + 1);
    }
    quizStats = {
      averageScore: Math.round(avg * 100) / 100,
      medianScore: Math.round(median * 100) / 100,
      maxScore: scores[scores.length - 1],
      totalPossible,
      distribution: Array.from(dist.entries()).map(([label, count]) => ({ label, count })),
    };
  }

  return {
    formId: def.docId,
    responseCount: responses.length,
    acceptingResponses: def.settings.acceptingResponses,
    linkedSheetId: def.linkedSheetId ?? null,
    quizStats,
    questions: questionSummaries,
  };
}

export function buildSheetHeaders(def: FormDefinition): string[] {
  const headers = ['Timestamp'];
  if (def.settings.collectEmail) headers.push('Email');
  if (def.settings.isQuiz) headers.push('Score');
  for (const q of def.questions) {
    if (isContentBlockType(q.type)) continue;
    headers.push(q.title || 'Untitled question');
  }
  return headers;
}

export function buildSheetRowFromResponse(def: FormDefinition, response: FormResponse): string[] {
  const row = [new Date(response.submittedAt).toISOString().replace('T', ' ').slice(0, 19)];
  if (def.settings.collectEmail) row.push(response.respondentEmail ?? '');
  if (def.settings.isQuiz) {
    const g = response.grading;
    row.push(g ? `${g.totalEarned} / ${g.totalPossible}` : '0');
  }
  for (const q of def.questions) {
    if (isContentBlockType(q.type)) continue;
    row.push(formatAnswerValue(response.answers[q.id]));
  }
  return row;
}

/** Number of fixed prefix columns (Timestamp / Email? / Score?) before question columns. */
export function sheetPrefixColumnCount(def: FormDefinition): number {
  let n = 1;
  if (def.settings.collectEmail) n += 1;
  if (def.settings.isQuiz) n += 1;
  return n;
}

/**
 * Stable Form -> Sheet column map. Existing questionId -> column assignments
 * are kept verbatim (including deleted questions, whose columns stay
 * reserved); only never-seen questions are appended after the highest used
 * column. Reordering or renaming questions therefore never moves data.
 */
export function ensureSheetColumnMap(def: FormDefinition): Record<string, number> {
  const map: Record<string, number> = { ...(def.questionSheetColumns ?? {}) };
  const used = new Set<number>();
  for (const [qid, col] of Object.entries(map)) {
    if (!Number.isInteger(col) || col < 0 || used.has(col)) {
      delete map[qid];
    } else {
      used.add(col);
    }
  }
  let next = Math.max(sheetPrefixColumnCount(def), used.size > 0 ? Math.max(...used) + 1 : 0);
  for (const q of def.questions) {
    if (isContentBlockType(q.type)) continue;
    if (map[q.id] === undefined) {
      map[q.id] = next;
      next += 1;
    }
  }
  return map;
}

export function buildSheetHeadersByColumn(
  def: FormDefinition,
  columnMap: Record<string, number>,
  archivedTitles?: Record<string, string>,
): string[] {
  const prefix = buildSheetHeaders(def).slice(0, sheetPrefixColumnCount(def));
  const maxCol = Math.max(prefix.length - 1, ...Object.values(columnMap), -1);
  const headers: string[] = new Array(maxCol + 1).fill('');
  prefix.forEach((h, i) => {
    headers[i] = h;
  });
  for (const [qid, col] of Object.entries(columnMap)) {
    const q = def.questions.find((qq) => qq.id === qid);
    headers[col] = q ? q.title || 'Untitled question' : archivedTitles?.[qid] || '(removed question)';
  }
  return headers;
}

export function buildSheetRowByColumn(
  def: FormDefinition,
  response: FormResponse,
  columnMap: Record<string, number>,
): string[] {
  const maxCol = Math.max(sheetPrefixColumnCount(def) - 1, ...Object.values(columnMap), -1);
  const row: string[] = new Array(maxCol + 1).fill('');
  const base = buildSheetRowFromResponse(def, response);
  base.slice(0, sheetPrefixColumnCount(def)).forEach((v, i) => {
    row[i] = v;
  });
  for (const q of def.questions) {
    if (isContentBlockType(q.type)) continue;
    const col = columnMap[q.id];
    if (col !== undefined) row[col] = formatAnswerValue(response.answers[q.id]);
  }
  // Historical answers for since-deleted questions keep their reserved column.
  for (const [qid, col] of Object.entries(columnMap)) {
    if (!def.questions.some((qq) => qq.id === qid)) {
      row[col] = formatAnswerValue(response.answers[qid]);
    }
  }
  return row;
}

export interface FrequentlyMissedQuestion {
  questionId: string;
  title: string;
  maxPoints: number;
  averageEarned: number;
  percentCorrect: number; // 0..100 of average earned vs max points
  missRate: number; // 0..100
}

/** Quiz questions ranked by miss rate (worst first) from a computed summary. */
export function rankFrequentlyMissedQuestions(summary: FormSummary): FrequentlyMissedQuestion[] {
  return summary.questions
    .filter((q) => (q.points ?? 0) > 0 && q.averageEarned !== null && q.averageEarned !== undefined)
    .map((q) => {
      const maxPoints = q.points ?? 0;
      const averageEarned = q.averageEarned ?? 0;
      const percentCorrect = maxPoints > 0 ? Math.round((averageEarned / maxPoints) * 100) : 100;
      return {
        questionId: q.questionId,
        title: q.title,
        maxPoints,
        averageEarned,
        percentCorrect,
        missRate: 100 - percentCorrect,
      };
    })
    .sort((a, b) => b.missRate - a.missRate || b.averageEarned - a.averageEarned);
}

export function buildFormCsv(def: FormDefinition, responses: FormResponse[]): string {
  const headers = buildSheetHeaders(def);
  const lines = [headers.map((h) => escapeCsvCell(h)).join(',')];
  for (const r of responses) {
    const row = buildSheetRowFromResponse(def, r);
    lines.push(row.map((c) => escapeCsvCell(c)).join(','));
  }
  return lines.join('\r\n');
}

export function buildPrefillUrl(
  origin: string,
  formId: string,
  answers: Record<string, FormAnswerValue>,
  shortSlug?: string | null,
): string {
  const params = new URLSearchParams();
  for (const [key, val] of Object.entries(answers)) {
    if (val === null || val === undefined) continue;
    const paramKey = `entry.${key}`;
    if (typeof val === 'string' && val.trim()) {
      params.append(paramKey, val);
    } else if (Array.isArray(val) && val.length > 0) {
      for (const item of val) params.append(paramKey, item);
    } else if (typeof val === 'object') {
      const serialized = JSON.stringify(val);
      if (serialized !== '{}') params.set(paramKey, serialized);
    }
  }
  const qs = params.toString();
  const basePath = shortSlug
    ? `/f/${encodeURIComponent(shortSlug)}`
    : `/forms/${encodeURIComponent(formId)}/view`;
  return `${origin.replace(/\/$/, '')}${basePath}${qs ? `?${qs}` : ''}`;
}

export function parsePrefillParams(search: string): Record<string, FormAnswerValue> {
  const params = new URLSearchParams(search);
  const out: Record<string, FormAnswerValue> = {};
  const keys = new Set<string>();
  params.forEach((_, k) => {
    if (k.startsWith('entry.') || k.startsWith('q_')) keys.add(k);
  });
  for (const k of keys) {
    const qid = k.startsWith('entry.') ? k.slice(6) : k.slice(2);
    const all = params.getAll(k);
    if (all.length === 0) continue;
    if (all.length > 1) {
      out[qid] = all;
    } else {
      const single = all[0];
      if (single.startsWith('{') && single.endsWith('}')) {
        try {
          const parsed = JSON.parse(single);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            out[qid] = parsed as Record<string, string | string[]>;
            continue;
          }
        } catch {
          // treat as plain string
        }
      }
      out[qid] = single;
    }
  }
  return out;
}
