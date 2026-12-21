import { escapeCsvCell, sanitizeUrl } from '../security/sanitize.ts';
import type {
  FormAnswerValue,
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
  { value: 'linear_scale', label: 'Linear scale' },
  { value: 'mc_grid', label: 'Multiple-choice grid' },
  { value: 'checkbox_grid', label: 'Checkbox grid' },
  { value: 'date', label: 'Date' },
  { value: 'time', label: 'Time' },
];

export function isChoiceType(type: FormQuestionType): boolean {
  return type === 'multiple_choice' || type === 'checkboxes' || type === 'dropdown';
}

export function isGridType(type: FormQuestionType): boolean {
  return type === 'mc_grid' || type === 'checkbox_grid';
}

export function isTextType(type: FormQuestionType): boolean {
  return type === 'short_text' || type === 'paragraph';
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
): PublicFormDefinition {
  const questions: PublicFormQuestion[] = def.questions.map((q) => ({
    id: q.id,
    sectionId: q.sectionId,
    type: q.type,
    title: q.title,
    description: q.description,
    required: q.required,
    shuffleOptions: q.shuffleOptions,
    options: q.options ? q.options.map((o) => ({ id: o.id, label: o.label, goToSectionId: o.goToSectionId ?? null })) : undefined,
    scaleMin: q.scaleMin,
    scaleMax: q.scaleMax,
    scaleMinLabel: q.scaleMinLabel,
    scaleMaxLabel: q.scaleMaxLabel,
    gridRows: q.gridRows ? [...q.gridRows] : undefined,
    gridColumns: q.gridColumns ? [...q.gridColumns] : undefined,
    validation: q.validation ? { ...q.validation } : undefined,
    points: def.settings.isQuiz && def.settings.showPointValues ? Math.max(0, Number(q.quiz?.points ?? 0)) : undefined,
  }));

  return {
    docId: def.docId,
    title,
    schemaVersion: def.schemaVersion,
    description: def.description,
    theme: { ...def.theme },
    settings: { ...def.settings },
    sections: def.sections.map((s) => ({ ...s })),
    questions,
    alreadySubmitted,
  };
}

export function createSchemaSnapshot(def: FormDefinition): FormSchemaSnapshotItem[] {
  return def.questions.map((q) => ({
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
  let value: FormAnswerValue = null;

  if (q.type === 'checkboxes') {
    const arr = Array.isArray(raw)
      ? raw.map((x) => String(x ?? '').trim()).filter(Boolean)
      : [];
    const allowed = new Set((q.options ?? []).map((o) => o.label));
    if (allowed.size > 0) {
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
      if (allowed.size > 0 && !allowed.has(str)) {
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
    if (q.required && rows.length > 0 && rows.some((r) => !record[r])) {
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
    if (q.required && rows.length > 0 && rows.some((r) => !record[r] || record[r].length === 0)) {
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

  if (q.type === 'date' && typeof value === 'string' && !DATE_PATTERN.test(value)) {
    return { ok: false, value, error: 'Please enter a valid date (YYYY-MM-DD).' };
  }
  if (q.type === 'time' && typeof value === 'string' && !TIME_PATTERN.test(value)) {
    return { ok: false, value, error: 'Please enter a valid time (HH:MM).' };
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

export function resolveNextSectionId(
  def: Pick<FormDefinition, 'sections' | 'questions'>,
  currentSectionId: string,
  answers: Record<string, FormAnswerValue>,
): string {
  const sectionIdx = def.sections.findIndex((s) => s.id === currentSectionId);
  if (sectionIdx < 0) return SUBMIT_SENTINEL;
  const currentSection = def.sections[sectionIdx];
  const validIds = new Set(def.sections.map((s) => s.id));

  // Option-level branching: last matching choice question in this section wins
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

  if (currentSection.goToSectionId === SUBMIT_SENTINEL) return SUBMIT_SENTINEL;
  if (currentSection.goToSectionId && validIds.has(currentSection.goToSectionId) && currentSection.goToSectionId !== currentSectionId) {
    return currentSection.goToSectionId;
  }

  const nextSection = def.sections[sectionIdx + 1];
  return nextSection ? nextSection.id : SUBMIT_SENTINEL;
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
  let totalEarned = 0;
  let totalPossible = 0;

  for (const q of def.questions) {
    const maxPoints = Math.max(0, Number(q.quiz?.points ?? 0));
    const key = (q.quiz?.correctAnswers ?? []).map((a) => a.trim()).filter(Boolean);
    const ans = answers[q.id];
    totalPossible += maxPoints;

    let isCorrect: boolean | null = null;
    if (q.type === 'paragraph' && key.length === 0) {
      isCorrect = null;
    } else if (maxPoints === 0 && key.length === 0) {
      isCorrect = null;
    } else if (q.type === 'multiple_choice' || q.type === 'dropdown' || q.type === 'linear_scale') {
      if (key.length > 0) {
        isCorrect = typeof ans === 'string' && key.includes(ans.trim());
      }
    } else if (q.type === 'checkboxes') {
      if (key.length > 0) {
        const picked = Array.isArray(ans) ? [...ans].map((x) => x.trim()).sort() : [];
        const expected = [...key].sort();
        isCorrect = picked.length === expected.length && picked.every((v, i) => v === expected[i]);
      }
    } else if (q.type === 'short_text' || q.type === 'date' || q.type === 'time') {
      if (key.length > 0) {
        const norm = typeof ans === 'string' ? ans.trim().toLowerCase() : '';
        isCorrect = Boolean(norm) && key.some((k) => k.toLowerCase() === norm);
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
        const aSorted = actualPairs.sort();
        const kSorted = [...key].sort();
        isCorrect = aSorted.length === kSorted.length && aSorted.every((v, i) => v === kSorted[i]);
      }
    }

    const earnedPoints = isCorrect === true ? maxPoints : 0;
    totalEarned += earnedPoints;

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
    items,
  };
}

export function stripPrivateGradingForRespondent(
  def: FormDefinition,
  grading: FormGradingResult,
): FormGradingResult | null {
  if (!def.settings.isQuiz || !grading.released) return null;
  const items: Record<string, FormQuestionGrade> = {};
  for (const [qid, item] of Object.entries(grading.items)) {
    const showCorrect = def.settings.showCorrectAnswers;
    const showMissed = def.settings.showMissedQuestions;
    items[qid] = {
      questionId: qid,
      earnedPoints: def.settings.showPointValues ? item.earnedPoints : 0,
      maxPoints: def.settings.showPointValues ? item.maxPoints : 0,
      isCorrect: showMissed ? item.isCorrect : null,
      feedback: item.feedback,
      feedbackUrl: item.feedbackUrl,
      correctAnswers: showCorrect ? item.correctAnswers : undefined,
    };
  }
  return {
    totalEarned: grading.totalEarned,
    totalPossible: grading.totalPossible,
    released: true,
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
        const earned = r.grading?.items[q.id]?.earnedPoints;
        if (typeof earned === 'number') earnedList.push(earned);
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
        const earned = r.grading?.items[q.id]?.earnedPoints;
        if (typeof earned === 'number') earnedList.push(earned);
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
        const earned = r.grading?.items[q.id]?.earnedPoints;
        if (typeof earned === 'number') earnedList.push(earned);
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
    row.push(formatAnswerValue(response.answers[q.id]));
  }
  return row;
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
): string {
  const params = new URLSearchParams();
  for (const [key, val] of Object.entries(answers)) {
    if (val === null || val === undefined) continue;
    if (typeof val === 'string' && val.trim()) {
      params.append(`q_${key}`, val);
    } else if (Array.isArray(val) && val.length > 0) {
      for (const item of val) params.append(`q_${key}`, item);
    } else if (typeof val === 'object') {
      const serialized = JSON.stringify(val);
      if (serialized !== '{}') params.set(`q_${key}`, serialized);
    }
  }
  const qs = params.toString();
  return `${origin.replace(/\/$/, '')}/forms/${encodeURIComponent(formId)}/view${qs ? `?${qs}` : ''}`;
}

export function parsePrefillParams(search: string): Record<string, FormAnswerValue> {
  const params = new URLSearchParams(search);
  const out: Record<string, FormAnswerValue> = {};
  const keys = new Set<string>();
  params.forEach((_, k) => {
    if (k.startsWith('q_')) keys.add(k);
  });
  for (const k of keys) {
    const qid = k.slice(2);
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
