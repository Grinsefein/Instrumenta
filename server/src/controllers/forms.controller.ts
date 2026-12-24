import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { isRoleAtLeast, isValidDocId, sanitizeUrl } from '../../../src/lib/security/sanitize.ts';
import type { DocRole } from '../../../src/lib/types.ts';
import type {
  FormBranchCondition,
  FormBranchOperator,
  FormBranchRule,
  FormDefinition,
  FormFileUploadConfig,
  FormFontFamily,
  FormPublishConfig,
  FormQuestion,
  FormRatingIcon,
  FormResponse,
  FormSection,
  FormTypographyStyle,
} from '../../../src/lib/forms/types.ts';
import {
  buildFormCsv,
  computeClosedReason,
  computeFormSummary,
  createSchemaSnapshot,
  deriveSoftTint,
  gradeFormSubmission,
  isContentBlockType,
  isSafeRegexPattern,
  isValidEmail,
  isValidHexColor,
  sanitizePublicForm,
  stripPrivateGradingForRespondent,
  validateFormSubmission,
} from '../../../src/lib/forms/engine.ts';
import { sanitizeMediaSrc, toSafeVideoEmbedUrl } from '../../../src/lib/forms/themeUtils.ts';
import type { UserRepository } from '../shared/index.ts';
import type { WorkspaceStore } from '../store.ts';
import { resolveDocRole, resolveIdentity } from '../middleware/identity.ts';

export interface FormsControllerDeps {
  store: WorkspaceStore;
  users: UserRepository;
}

const VALID_TYPES = new Set([
  'short_text',
  'paragraph',
  'multiple_choice',
  'checkboxes',
  'dropdown',
  'file_upload',
  'linear_scale',
  'rating',
  'mc_grid',
  'checkbox_grid',
  'date',
  'time',
  'title_block',
  'image_block',
  'video_block',
]);
const VALID_BANNER = new Set(['solid', 'gradient', 'geometric', 'minimal', 'image']);
const VALID_FONT = new Set(['sans', 'serif', 'display', 'mono']);
const VALID_RATING_ICONS = new Set(['star', 'heart', 'thumb']);
const VALID_FILE_TYPES = new Set(['pdf', 'image', 'doc', 'sheet', 'slide', 'audio', 'video', 'archive', 'any']);
const VALID_VALIDATION = new Set([
  'none',
  'email',
  'url',
  'number',
  'integer',
  'text_contains',
  'text_not_contains',
  'length',
  'regex',
  'checkbox_count',
]);
const VALID_BRANCH_OPS = new Set<string>([
  'equals',
  'not_equals',
  'contains',
  'not_contains',
  'includes_any',
  'includes_all',
  'greater_than',
  'less_than',
  'between',
  'is_answered',
  'is_empty',
]);

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_SUBMISSIONS = 25;

function hashIdentifier(raw: string): string {
  return crypto.createHash('sha256').update(raw.trim().toLowerCase()).digest('hex').slice(0, 32);
}

function sanitizeTypography(raw: unknown, fallback: FormTypographyStyle | undefined, minSize: number, maxSize: number, defaultSize: number): FormTypographyStyle | undefined {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  const fontFamily: FormFontFamily = typeof obj.fontFamily === 'string' && VALID_FONT.has(obj.fontFamily)
    ? (obj.fontFamily as FormFontFamily)
    : (fallback?.fontFamily ?? 'sans');
  const num = Number(obj.fontSize);
  const fontSize = Number.isFinite(num)
    ? Math.max(minSize, Math.min(maxSize, Math.round(num)))
    : (fallback?.fontSize ?? defaultSize);
  return { fontFamily, fontSize };
}

function sanitizeAllowedResponders(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    const email = String(entry ?? '').trim().toLowerCase();
    if (!email || !isValidEmail(email) || seen.has(email)) continue;
    seen.add(email);
    out.push(email.slice(0, 254));
    if (out.length >= 500) break;
  }
  return out;
}

function sanitizeIncomingDefinition(existing: FormDefinition, body: Record<string, unknown>): {
  ok: true;
  def: FormDefinition;
} | { ok: false; error: string } {
  const rawTheme = (body.theme ?? existing.theme) as Record<string, unknown>;
  const primaryColor = isValidHexColor(rawTheme.primaryColor) ? rawTheme.primaryColor : existing.theme.primaryColor;
  const backgroundColor = isValidHexColor(rawTheme.backgroundColor)
    ? rawTheme.backgroundColor
    : deriveSoftTint(primaryColor);
  const bannerStyle = typeof rawTheme.bannerStyle === 'string' && VALID_BANNER.has(rawTheme.bannerStyle)
    ? (rawTheme.bannerStyle as FormDefinition['theme']['bannerStyle'])
    : existing.theme.bannerStyle;
  const fontFamily = typeof rawTheme.fontFamily === 'string' && VALID_FONT.has(rawTheme.fontFamily)
    ? (rawTheme.fontFamily as FormDefinition['theme']['fontFamily'])
    : existing.theme.fontFamily;
  const headerStyle = sanitizeTypography(rawTheme.headerStyle, existing.theme.headerStyle, 18, 42, 28);
  const questionStyle = sanitizeTypography(rawTheme.questionStyle, existing.theme.questionStyle, 12, 24, 15.5);
  const textStyle = sanitizeTypography(rawTheme.textStyle, existing.theme.textStyle, 11, 20, 13.5);
  const headerImageUrl = rawTheme.headerImageUrl === null
    ? null
    : (typeof rawTheme.headerImageUrl === 'string' ? sanitizeMediaSrc(rawTheme.headerImageUrl) : (existing.theme.headerImageUrl ?? null));
  const rawCropY = Number(rawTheme.headerImageCropY);
  const headerImageCropY = Number.isFinite(rawCropY)
    ? Math.max(0, Math.min(100, Math.round(rawCropY)))
    : (existing.theme.headerImageCropY ?? 50);
  const rawZoom = Number(rawTheme.headerImageZoom);
  const headerImageZoom = Number.isFinite(rawZoom)
    ? Math.max(1, Math.min(2.5, Math.round(rawZoom * 100) / 100))
    : (existing.theme.headerImageZoom ?? 1);
  const suggestedPalette = Array.isArray(rawTheme.suggestedPalette)
    ? rawTheme.suggestedPalette.filter((h): h is string => isValidHexColor(h)).slice(0, 8)
    : existing.theme.suggestedPalette;

  const rawSettings = (body.settings ?? existing.settings) as Record<string, unknown>;
  const rawCloseAt = rawSettings.closeAt === null ? null : Number(rawSettings.closeAt);
  const closeAt = rawSettings.closeAt === null
    ? null
    : (rawCloseAt !== null && Number.isFinite(rawCloseAt) && rawCloseAt > 0 ? Math.round(rawCloseAt) : (existing.settings.closeAt ?? null));
  const rawMaxResp = rawSettings.maxResponses === null ? null : Number(rawSettings.maxResponses);
  const maxResponses = rawSettings.maxResponses === null
    ? null
    : (rawMaxResp !== null && Number.isFinite(rawMaxResp) && rawMaxResp >= 1 ? Math.min(1_000_000, Math.round(rawMaxResp)) : (existing.settings.maxResponses ?? null));

  const settings: FormDefinition['settings'] = {
    isQuiz: typeof rawSettings.isQuiz === 'boolean' ? rawSettings.isQuiz : existing.settings.isQuiz,
    releaseMode: rawSettings.releaseMode === 'manual' ? 'manual' : 'immediate',
    showMissedQuestions: typeof rawSettings.showMissedQuestions === 'boolean' ? rawSettings.showMissedQuestions : existing.settings.showMissedQuestions,
    showCorrectAnswers: typeof rawSettings.showCorrectAnswers === 'boolean' ? rawSettings.showCorrectAnswers : existing.settings.showCorrectAnswers,
    showPointValues: typeof rawSettings.showPointValues === 'boolean' ? rawSettings.showPointValues : existing.settings.showPointValues,
    defaultQuestionPoints: typeof rawSettings.defaultQuestionPoints === 'number' && Number.isFinite(rawSettings.defaultQuestionPoints)
      ? Math.max(0, Math.min(1000, Math.round(rawSettings.defaultQuestionPoints)))
      : (existing.settings.defaultQuestionPoints ?? 10),
    showProgressBar: typeof rawSettings.showProgressBar === 'boolean' ? rawSettings.showProgressBar : existing.settings.showProgressBar,
    shuffleQuestions: typeof rawSettings.shuffleQuestions === 'boolean' ? rawSettings.shuffleQuestions : existing.settings.shuffleQuestions,
    confirmationMessage: typeof rawSettings.confirmationMessage === 'string'
      ? rawSettings.confirmationMessage.slice(0, 500)
      : existing.settings.confirmationMessage,
    acceptingResponses: typeof rawSettings.acceptingResponses === 'boolean' ? rawSettings.acceptingResponses : existing.settings.acceptingResponses,
    collectEmail: typeof rawSettings.collectEmail === 'boolean' ? rawSettings.collectEmail : existing.settings.collectEmail,
    limitOneResponse: typeof rawSettings.limitOneResponse === 'boolean' ? rawSettings.limitOneResponse : existing.settings.limitOneResponse,
    allowResponseEdit: typeof rawSettings.allowResponseEdit === 'boolean' ? rawSettings.allowResponseEdit : existing.settings.allowResponseEdit,
    closedMessage: typeof rawSettings.closedMessage === 'string'
      ? rawSettings.closedMessage.slice(0, 500)
      : existing.settings.closedMessage,
    closeAt,
    maxResponses,
  };

  // Preserve server-managed publish flags; allow updating responder access & closing preferences
  const rawPublish = (body.publish && typeof body.publish === 'object') ? (body.publish as Record<string, unknown>) : null;
  const publish: FormPublishConfig | undefined = existing.publish || rawPublish
    ? {
        published: existing.publish?.published ?? false,
        publishedVersion: existing.publish?.publishedVersion ?? 0,
        publishedAt: existing.publish?.publishedAt ?? null,
        shortSlug: existing.publish?.shortSlug ?? null,
        closedMessage: typeof rawPublish?.closedMessage === 'string'
          ? rawPublish.closedMessage.slice(0, 500)
          : (settings.closedMessage ?? existing.publish?.closedMessage),
        closeAt: settings.closeAt ?? existing.publish?.closeAt ?? null,
        maxResponses: settings.maxResponses ?? existing.publish?.maxResponses ?? null,
        responderAccess: rawPublish?.responderAccess === 'restricted'
          ? 'restricted'
          : (rawPublish?.responderAccess === 'anyone' ? 'anyone' : (existing.publish?.responderAccess ?? 'anyone')),
        allowedResponders: Array.isArray(rawPublish?.allowedResponders)
          ? sanitizeAllowedResponders(rawPublish.allowedResponders)
          : (existing.publish?.allowedResponders ?? []),
      }
    : undefined;

  const rawSections = Array.isArray(body.sections) ? body.sections : existing.sections;
  if (rawSections.length === 0 || rawSections.length > 40) {
    return { ok: false, error: 'Forms must contain between 1 and 40 sections.' };
  }
  const sections: FormSection[] = [];
  const sectionIds = new Set<string>();
  for (const s of rawSections) {
    if (!s || typeof s !== 'object') continue;
    const obj = s as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : `sec_${sections.length + 1}`;
    if (sectionIds.has(id)) continue;
    sectionIds.add(id);
    const rawRules = Array.isArray(obj.branchRules) ? obj.branchRules : [];
    const branchRules: FormBranchRule[] = [];
    for (const r of rawRules.slice(0, 30)) {
      if (!r || typeof r !== 'object') continue;
      const ro = r as Record<string, unknown>;
      const ruleId = typeof ro.id === 'string' && ro.id.trim() ? ro.id.trim().slice(0, 64) : `rule_${branchRules.length + 1}`;
      const match: 'all' | 'any' = ro.match === 'any' ? 'any' : 'all';
      const goToSectionId = typeof ro.goToSectionId === 'string' && ro.goToSectionId.trim()
        ? ro.goToSectionId.trim().slice(0, 64)
        : '';
      if (!goToSectionId) continue;
      const rawConds = Array.isArray(ro.conditions) ? ro.conditions : [];
      const conditions: FormBranchCondition[] = [];
      for (const c of rawConds.slice(0, 12)) {
        if (!c || typeof c !== 'object') continue;
        const co = c as Record<string, unknown>;
        const questionId = typeof co.questionId === 'string' ? co.questionId.trim().slice(0, 64) : '';
        const operator = typeof co.operator === 'string' && VALID_BRANCH_OPS.has(co.operator)
          ? (co.operator as FormBranchOperator)
          : 'equals';
        if (!questionId) continue;
        conditions.push({
          questionId,
          operator,
          value: typeof co.value === 'string' ? co.value.slice(0, 300) : undefined,
          valueMax: typeof co.valueMax === 'string' ? co.valueMax.slice(0, 300) : undefined,
          values: Array.isArray(co.values)
            ? co.values.map((v) => String(v ?? '').slice(0, 300)).filter(Boolean).slice(0, 40)
            : undefined,
        });
      }
      if (conditions.length === 0) continue;
      branchRules.push({ id: ruleId, match, conditions, goToSectionId });
    }

    sections.push({
      id,
      title: typeof obj.title === 'string' ? obj.title.slice(0, 200) : '',
      description: typeof obj.description === 'string' ? obj.description.slice(0, 1000) : '',
      goToSectionId: typeof obj.goToSectionId === 'string' && obj.goToSectionId.trim() ? obj.goToSectionId.trim().slice(0, 64) : null,
      branchRules: branchRules.length > 0 ? branchRules : undefined,
    });
  }
  if (sections.length === 0) return { ok: false, error: 'At least one valid section is required.' };

  const rawQuestions = Array.isArray(body.questions) ? body.questions : existing.questions;
  if (rawQuestions.length > 150) {
    return { ok: false, error: 'Maximum of 150 questions per form.' };
  }
  const questions: FormQuestion[] = [];
  const qIds = new Set<string>();
  for (const q of rawQuestions) {
    if (!q || typeof q !== 'object') continue;
    const obj = q as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : `q_${questions.length + 1}`;
    if (qIds.has(id)) continue;
    qIds.add(id);

    const type = typeof obj.type === 'string' && VALID_TYPES.has(obj.type)
      ? (obj.type as FormQuestion['type'])
      : 'short_text';
    const secId = typeof obj.sectionId === 'string' && sectionIds.has(obj.sectionId)
      ? obj.sectionId
      : sections[0].id;

    let validation: FormQuestion['validation'] | undefined;
    if (obj.validation && typeof obj.validation === 'object') {
      const v = obj.validation as Record<string, unknown>;
      const kind = typeof v.kind === 'string' && VALID_VALIDATION.has(v.kind)
        ? (v.kind as NonNullable<FormQuestion['validation']>['kind'])
        : 'none';
      const pattern = typeof v.pattern === 'string' ? v.pattern.slice(0, 120) : undefined;
      if (kind === 'regex' && pattern) {
        const check = isSafeRegexPattern(pattern);
        if (!check.safe) {
          return { ok: false, error: `Unsafe regex in "${String(obj.title ?? 'question')}": ${check.reason}` };
        }
      }
      validation = {
        kind,
        min: typeof v.min === 'number' && Number.isFinite(v.min) ? v.min : null,
        max: typeof v.max === 'number' && Number.isFinite(v.max) ? v.max : null,
        pattern,
        errorMessage: typeof v.errorMessage === 'string' ? v.errorMessage.slice(0, 240) : undefined,
      };
    }

    let quiz: FormQuestion['quiz'] | undefined;
    if (obj.quiz && typeof obj.quiz === 'object') {
      const qz = obj.quiz as Record<string, unknown>;
      const feedbackUrlRaw = typeof qz.feedbackUrl === 'string' ? qz.feedbackUrl.trim().slice(0, 500) : '';
      const safeUrl = feedbackUrlRaw ? sanitizeUrl(feedbackUrlRaw) : '';
      const rawPoints = Number(qz.points ?? 0);
      quiz = {
        points: Number.isFinite(rawPoints) ? Math.max(0, Math.min(1000, Math.round(rawPoints))) : 0,
        correctAnswers: Array.isArray(qz.correctAnswers)
          ? qz.correctAnswers.map((a) => String(a ?? '').slice(0, 300)).filter(Boolean).slice(0, 50)
          : [],
        feedbackCorrect: typeof qz.feedbackCorrect === 'string' ? qz.feedbackCorrect.slice(0, 500) : undefined,
        feedbackIncorrect: typeof qz.feedbackIncorrect === 'string' ? qz.feedbackIncorrect.slice(0, 500) : undefined,
        feedbackUrl: safeUrl && safeUrl !== '#' ? safeUrl : undefined,
        caseSensitive: typeof qz.caseSensitive === 'boolean' ? qz.caseSensitive : undefined,
        partialCredit: typeof qz.partialCredit === 'boolean' ? qz.partialCredit : undefined,
      };
    }

    const scaleMin = typeof obj.scaleMin === 'number' && Number.isInteger(obj.scaleMin) ? Math.max(0, Math.min(1, obj.scaleMin)) : undefined;
    const scaleMax = typeof obj.scaleMax === 'number' && Number.isInteger(obj.scaleMax) ? Math.max(2, Math.min(10, obj.scaleMax)) : undefined;
    const ratingMax = typeof obj.ratingMax === 'number' && Number.isInteger(obj.ratingMax) ? Math.max(3, Math.min(10, obj.ratingMax)) : undefined;
    const ratingIcon: FormRatingIcon | undefined = typeof obj.ratingIcon === 'string' && VALID_RATING_ICONS.has(obj.ratingIcon)
      ? (obj.ratingIcon as FormRatingIcon)
      : undefined;

    let fileUpload: FormFileUploadConfig | undefined;
    if (type === 'file_upload') {
      const fu = (obj.fileUpload && typeof obj.fileUpload === 'object') ? (obj.fileUpload as Record<string, unknown>) : {};
      const allowedTypes = Array.isArray(fu.allowedTypes)
        ? fu.allowedTypes.map((t) => String(t).toLowerCase()).filter((t) => VALID_FILE_TYPES.has(t)).slice(0, 9)
        : ['pdf', 'image'];
      const maxFilesNum = Number(fu.maxFiles);
      const maxSizeNum = Number(fu.maxSizeMb);
      fileUpload = {
        allowedTypes: allowedTypes.length > 0 ? allowedTypes : ['any'],
        maxFiles: [1, 5, 10].includes(maxFilesNum) ? maxFilesNum : 1,
        maxSizeMb: [1, 10, 100].includes(maxSizeNum) ? maxSizeNum : 10,
      };
    }

    let mediaUrl: string | null | undefined;
    if (typeof obj.mediaUrl === 'string' && obj.mediaUrl.trim()) {
      if (type === 'video_block') {
        mediaUrl = toSafeVideoEmbedUrl(obj.mediaUrl);
      } else {
        mediaUrl = sanitizeMediaSrc(obj.mediaUrl);
      }
    } else if (obj.mediaUrl === null) {
      mediaUrl = null;
    }

    questions.push({
      id,
      sectionId: secId,
      type,
      title: typeof obj.title === 'string' ? obj.title.slice(0, 400) : '',
      description: typeof obj.description === 'string' ? obj.description.slice(0, 1000) : '',
      required: isContentBlockType(type) ? false : Boolean(obj.required),
      shuffleOptions: Boolean(obj.shuffleOptions),
      options: Array.isArray(obj.options)
        ? obj.options
            .filter((o) => o && typeof o === 'object')
            .slice(0, 100)
            .map((o, idx) => {
              const oo = o as Record<string, unknown>;
              const optImg = typeof oo.imageUrl === 'string' ? sanitizeMediaSrc(oo.imageUrl) : null;
              return {
                id: typeof oo.id === 'string' && oo.id.trim() ? oo.id.trim().slice(0, 64) : `opt_${idx + 1}`,
                label: typeof oo.label === 'string' ? oo.label.slice(0, 300) : `Option ${idx + 1}`,
                imageUrl: optImg,
                isOther: typeof oo.isOther === 'boolean' ? oo.isOther : undefined,
                goToSectionId: typeof oo.goToSectionId === 'string' && oo.goToSectionId.trim()
                  ? oo.goToSectionId.trim().slice(0, 64)
                  : null,
              };
            })
        : undefined,
      allowOther: typeof obj.allowOther === 'boolean' ? obj.allowOther : undefined,
      scaleMin,
      scaleMax,
      scaleMinLabel: typeof obj.scaleMinLabel === 'string' ? obj.scaleMinLabel.slice(0, 80) : undefined,
      scaleMaxLabel: typeof obj.scaleMaxLabel === 'string' ? obj.scaleMaxLabel.slice(0, 80) : undefined,
      ratingIcon,
      ratingMax,
      gridRows: Array.isArray(obj.gridRows) ? obj.gridRows.map((x) => String(x ?? '').slice(0, 160)).slice(0, 30) : undefined,
      gridColumns: Array.isArray(obj.gridColumns) ? obj.gridColumns.map((x) => String(x ?? '').slice(0, 160)).slice(0, 20) : undefined,
      limitOnePerColumn: typeof obj.limitOnePerColumn === 'boolean' ? obj.limitOnePerColumn : undefined,
      requireResponsePerRow: typeof obj.requireResponsePerRow === 'boolean' ? obj.requireResponsePerRow : undefined,
      timeMode: obj.timeMode === 'duration' ? 'duration' : (obj.timeMode === 'time' ? 'time' : undefined),
      dateIncludeTime: typeof obj.dateIncludeTime === 'boolean' ? obj.dateIncludeTime : undefined,
      dateIncludeYear: typeof obj.dateIncludeYear === 'boolean' ? obj.dateIncludeYear : undefined,
      fileUpload,
      mediaUrl,
      mediaCaption: typeof obj.mediaCaption === 'string' ? obj.mediaCaption.slice(0, 300) : undefined,
      validation,
      quiz,
    });
  }

  return {
    ok: true,
    def: {
      docId: existing.docId,
      schemaVersion: existing.schemaVersion,
      description: typeof body.description === 'string' ? body.description.slice(0, 2000) : existing.description,
      theme: {
        primaryColor,
        backgroundColor,
        bannerStyle,
        fontFamily,
        headerStyle,
        questionStyle,
        textStyle,
        headerImageUrl,
        headerImageCropY,
        headerImageZoom,
        suggestedPalette,
      },
      settings,
      publish,
      sections,
      questions,
      linkedSheetId: existing.linkedSheetId ?? null,
      updatedAt: Date.now(),
    },
  };
}

export function registerFormsRoutes(app: Express, deps: FormsControllerDeps): void {
  const { store, users } = deps;
  const submitBuckets = new Map<string, { count: number; resetAt: number }>();

  function checkRateLimit(key: string): boolean {
    const now = Date.now();
    if (submitBuckets.size > 1000) {
      for (const [k, v] of submitBuckets) {
        if (now >= v.resetAt) submitBuckets.delete(k);
      }
    }
    const bucket = submitBuckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      submitBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
      return true;
    }
    if (bucket.count >= RATE_MAX_SUBMISSIONS) return false;
    bucket.count += 1;
    return true;
  }

  function requireEditorRole(req: Request, res: Response, formId: string): DocRole | null {
    if (!isValidDocId(formId)) {
      res.status(400).json({ error: 'Invalid form id' });
      return null;
    }
    const meta = store.getDocMeta(formId);
    if (!meta || meta.kind !== 'form') {
      res.status(404).json({ error: 'Form not found' });
      return null;
    }
    const identity = resolveIdentity(req, users);
    const role = resolveDocRole(store, users, formId, identity);
    if (!isRoleAtLeast(role, 'editor')) {
      res.status(403).json({ error: 'Insufficient permissions for this form' });
      return null;
    }
    return role as DocRole;
  }

  function resolveRespondentHash(req: Request, email?: string): string {
    const identity = resolveIdentity(req, users);
    if (identity.kind === 'authenticated' && identity.user?.email) {
      return hashIdentifier(`user:${identity.user.email}`);
    }
    const token = typeof req.headers['x-form-respondent-token'] === 'string'
      ? req.headers['x-form-respondent-token']
      : '';
    if (token.trim().length >= 8 && token.trim().length <= 128) {
      return hashIdentifier(`tok:${token.trim()}`);
    }
    if (email && isValidEmail(email)) {
      return hashIdentifier(`email:${email}`);
    }
    return '';
  }

  /** Resolve which definition respondents see: immutable PublishedFormSnapshot once published, or live draft before first publish. */
  function resolveServingForm(id: string): {
    metaTitle: string;
    liveDef: FormDefinition;
    servingDef: FormDefinition;
    publishedVersion?: number;
    shortSlug?: string | null;
    closedReason: 'manual' | 'deadline' | 'max_responses' | 'unpublished' | null;
    closedMessage: string;
  } | null {
    const meta = store.getDocMeta(id);
    const liveDef = store.getFormDefinition(id);
    if (!meta || meta.kind !== 'form' || !liveDef || meta.trashed) return null;

    const latestSnap = store.getLatestPublishedForm(id);
    const explicitlyUnpublished = liveDef.publish?.published === false && Boolean(latestSnap);
    const servingDef = latestSnap && !explicitlyUnpublished ? latestSnap.definition : liveDef;
    const title = latestSnap && !explicitlyUnpublished ? latestSnap.title : meta.title;
    const responseCount = store.listFormResponses(id).length;

    let closedReason: 'manual' | 'deadline' | 'max_responses' | 'unpublished' | null = null;
    if (explicitlyUnpublished) {
      closedReason = 'unpublished';
    } else {
      // Live settings accept/close overrides take immediate effect even on a published snapshot
      const effectiveDef: FormDefinition = {
        ...servingDef,
        settings: {
          ...servingDef.settings,
          acceptingResponses: liveDef.settings.acceptingResponses,
          closeAt: liveDef.settings.closeAt ?? servingDef.settings.closeAt ?? null,
          maxResponses: liveDef.settings.maxResponses ?? servingDef.settings.maxResponses ?? null,
          closedMessage: liveDef.settings.closedMessage ?? servingDef.settings.closedMessage,
        },
        publish: liveDef.publish ?? servingDef.publish,
      };
      const closedCheck = computeClosedReason(effectiveDef, responseCount);
      closedReason = closedCheck.closedReason ?? null;
    }

    const defaultClosedMsg = closedReason === 'deadline'
      ? 'This form has passed its deadline and is no longer accepting responses.'
      : closedReason === 'max_responses'
        ? 'This form has reached its response limit.'
        : closedReason === 'unpublished'
          ? 'This form is currently unpublished.'
          : 'This form is no longer accepting responses.';
    const closedMessage = (liveDef.settings.closedMessage || liveDef.publish?.closedMessage || servingDef.settings.closedMessage || defaultClosedMsg).trim();

    return {
      metaTitle: title,
      liveDef,
      servingDef,
      publishedVersion: latestSnap?.version,
      shortSlug: liveDef.publish?.shortSlug ?? latestSnap?.shortSlug ?? null,
      closedReason,
      closedMessage,
    };
  }

  function canRespond(req: Request, formId: string, liveDef: FormDefinition): boolean {
    const mode = liveDef.publish?.responderAccess ?? 'anyone';
    if (mode !== 'restricted') return true;
    const identity = resolveIdentity(req, users);
    const role = resolveDocRole(store, users, formId, identity);
    if (isRoleAtLeast(role, 'viewer')) return true;
    const email = identity.kind === 'authenticated' ? identity.user?.email?.toLowerCase() ?? '' : '';
    const allowed = new Set((liveDef.publish?.allowedResponders ?? []).map((e) => e.toLowerCase()));
    return Boolean(email && allowed.has(email));
  }

  function sendPublicForm(req: Request, res: Response, id: string): void {
    const resolved = resolveServingForm(id);
    if (!resolved) {
      res.status(404).json({ error: 'Form not found' });
      return;
    }
    if (!canRespond(req, id, resolved.liveDef)) {
      res.status(403).json({ error: 'You do not have permission to view or respond to this form.' });
      return;
    }
    const hash = resolveRespondentHash(req);
    const alreadySubmitted = resolved.servingDef.settings.limitOneResponse && Boolean(hash)
      ? store.hasRespondentSubmitted(id, hash)
      : false;
    const pub = sanitizePublicForm(resolved.servingDef, resolved.metaTitle, alreadySubmitted);
    pub.publishedVersion = resolved.publishedVersion;
    pub.shortSlug = resolved.shortSlug;
    pub.closedReason = resolved.closedReason;
    pub.closedMessage = resolved.closedReason ? resolved.closedMessage : undefined;
    if (resolved.closedReason) {
      pub.settings.acceptingResponses = false;
    }
    res.json({ form: pub });
  }

  // --- PUBLIC RESPONDENT ROUTES (never leak quiz keys or other responses) ---
  app.get('/api/forms/slug/:slug/public', (req, res) => {
    const slug = String(req.params.slug ?? '').trim().toLowerCase();
    if (!slug || !/^[a-z0-9_-]{3,64}$/.test(slug)) {
      res.status(400).json({ error: 'Invalid form link' });
      return;
    }
    const hit = store.resolveFormByShortSlug(slug);
    if (!hit) {
      res.status(404).json({ error: 'Form not found' });
      return;
    }
    sendPublicForm(req, res, hit.docId);
  });

  app.get('/api/forms/:id/public', (req, res) => {
    const { id } = req.params;
    if (!isValidDocId(id)) {
      res.status(400).json({ error: 'Invalid form id' });
      return;
    }
    sendPublicForm(req, res, id);
  });

  app.post('/api/forms/:id/responses', (req, res) => {
    const { id } = req.params;
    if (!isValidDocId(id)) {
      res.status(400).json({ error: 'Invalid form id' });
      return;
    }
    const resolved = resolveServingForm(id);
    if (!resolved) {
      res.status(404).json({ error: 'Form not found' });
      return;
    }
    const { servingDef: def, liveDef } = resolved;
    if (!canRespond(req, id, liveDef)) {
      res.status(403).json({ error: 'You do not have permission to respond to this form.' });
      return;
    }
    if (resolved.closedReason) {
      res.status(403).json({ error: resolved.closedMessage, closedReason: resolved.closedReason });
      return;
    }

    const rateKey = `${req.ip ?? 'local'}:${id}`;
    if (!checkRateLimit(rateKey)) {
      res.status(429).json({ error: 'Too many submissions. Please wait a moment and try again.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawEmail = typeof body.respondentEmail === 'string' ? body.respondentEmail.trim() : '';
    const identity = resolveIdentity(req, users);
    const effectiveEmail = rawEmail || (identity.kind === 'authenticated' ? identity.user?.email ?? '' : '');

    if (def.settings.collectEmail && !isValidEmail(effectiveEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address.', fieldErrors: { __email: 'Please enter a valid email address.' } });
      return;
    }

    const respondentTokenHash = resolveRespondentHash(req, effectiveEmail || undefined);
    if (def.settings.limitOneResponse && respondentTokenHash && store.hasRespondentSubmitted(id, respondentTokenHash)) {
      res.status(409).json({ error: 'You have already responded to this form.' });
      return;
    }

    const rawAnswers = body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers)
      ? (body.answers as Record<string, unknown>)
      : {};
    const validation = validateFormSubmission(def, rawAnswers);
    if (!validation.ok) {
      res.status(400).json({
        error: 'Please check the highlighted questions.',
        fieldErrors: validation.errors,
      });
      return;
    }

    const grading = def.settings.isQuiz ? gradeFormSubmission(def, validation.answers) : undefined;
    const response: FormResponse = {
      id: `resp_${crypto.randomBytes(6).toString('hex')}`,
      formId: id,
      submittedAt: Date.now(),
      respondentEmail: def.settings.collectEmail && effectiveEmail ? effectiveEmail.slice(0, 254) : undefined,
      respondentTokenHash: respondentTokenHash || undefined,
      schemaVersion: resolved.publishedVersion ?? def.schemaVersion,
      schemaSnapshot: createSchemaSnapshot(def),
      answers: validation.answers,
      grading,
    };

    store.addFormResponse(id, response);
    res.status(201).json({
      ok: true,
      responseId: response.id,
      submittedAt: response.submittedAt,
      confirmationMessage: def.settings.confirmationMessage || 'Your response has been recorded.',
      allowResponseEdit: def.settings.allowResponseEdit,
      limitOneResponse: def.settings.limitOneResponse,
      grading: grading ? stripPrivateGradingForRespondent(def, grading) : null,
    });
  });

  app.patch('/api/forms/:id/responses/:responseId', (req, res) => {
    const { id, responseId } = req.params;
    if (!isValidDocId(id)) {
      res.status(400).json({ error: 'Invalid form id' });
      return;
    }
    const resolved = resolveServingForm(id);
    if (!resolved) {
      res.status(404).json({ error: 'Form not found.' });
      return;
    }
    const def = resolved.servingDef;
    if (!def.settings.allowResponseEdit) {
      res.status(403).json({ error: 'Editing responses is disabled for this form.' });
      return;
    }
    const existing = store.getFormResponse(id, responseId);
    if (!existing) {
      res.status(404).json({ error: 'Response not found.' });
      return;
    }
    // Never fall back to the stored email — require matching authenticated user or respondent token
    const callerHash = resolveRespondentHash(req);
    if (!existing.respondentTokenHash || !callerHash || existing.respondentTokenHash !== callerHash) {
      res.status(403).json({ error: 'You cannot edit this response.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawAnswers = body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers)
      ? (body.answers as Record<string, unknown>)
      : {};
    const validation = validateFormSubmission(def, rawAnswers);
    if (!validation.ok) {
      res.status(400).json({ error: 'Please check the highlighted questions.', fieldErrors: validation.errors });
      return;
    }
    const grading = def.settings.isQuiz ? gradeFormSubmission(def, validation.answers) : undefined;
    const updated: FormResponse = {
      ...existing,
      editedAt: Date.now(),
      answers: validation.answers,
      grading,
    };
    store.updateFormResponse(id, updated);
    res.json({
      ok: true,
      responseId: updated.id,
      submittedAt: updated.submittedAt,
      confirmationMessage: def.settings.confirmationMessage || 'Your response has been updated.',
      allowResponseEdit: def.settings.allowResponseEdit,
      limitOneResponse: def.settings.limitOneResponse,
      grading: grading ? stripPrivateGradingForRespondent(def, grading) : null,
    });
  });

  // --- EDITOR ROUTES ---
  // Registered before /api/forms/:id so "importable" is never matched as an id
  app.get('/api/forms/importable', (req, res) => {
    const identity = resolveIdentity(req, users);
    const excludeId = typeof req.query.exclude === 'string' ? req.query.exclude : '';
    const allDocs = store.listDocs().filter((d) => d.kind === 'form' && !d.trashed && d.id !== excludeId);
    const forms = allDocs
      .filter((d) => isRoleAtLeast(resolveDocRole(store, users, d.id, identity), 'editor'))
      .map((d) => {
        const def = store.getFormDefinition(d.id);
        const questions = (def?.questions ?? []).filter((q) => !isContentBlockType(q.type));
        return {
          id: d.id,
          title: d.title,
          updatedAt: d.updatedAt,
          questionCount: questions.length,
          questions,
        };
      });
    res.json({ forms });
  });

  app.get('/api/forms/:id', (req, res) => {
    const { id } = req.params;
    const role = requireEditorRole(req, res, id);
    if (!role) return;
    const meta = store.getDocMeta(id)!;
    const def = store.getFormDefinition(id)!;
    const responseCount = store.listFormResponses(id).length;
    const versions = store.listPublishedFormVersions(id);
    const latestSnapshot = versions[versions.length - 1] ?? null;
    const hasUnpublishedChanges = Boolean(
      latestSnapshot && def.publish?.published !== false && def.updatedAt > latestSnapshot.publishedAt,
    );
    res.json({
      doc: { ...meta, responseCount, linkedSheetId: def.linkedSheetId ?? null },
      form: def,
      role,
      latestSnapshot: latestSnapshot
        ? {
            version: latestSnapshot.version,
            shortSlug: latestSnapshot.shortSlug,
            publishedAt: latestSnapshot.publishedAt,
            publishedBy: latestSnapshot.publishedBy,
          }
        : null,
      versionsCount: versions.length,
      hasUnpublishedChanges,
    });
  });

  app.post('/api/forms/:id/publish', (req, res) => {
    const { id } = req.params;
    if (!requireEditorRole(req, res, id)) return;
    const existing = store.getFormDefinition(id)!;
    const body = (req.body ?? {}) as Record<string, unknown>;
    // Optionally apply closing/access settings passed along with publish
    if (body.settings || body.publish) {
      const sanitized = sanitizeIncomingDefinition(existing, body);
      if (!sanitized.ok) {
        res.status(400).json({ error: sanitized.error });
        return;
      }
      store.saveFormDefinition(id, sanitized.def);
    }
    const identity = resolveIdentity(req, users);
    const actor = identity.name || identity.email || 'Anonymous';
    const published = store.publishForm(id, actor);
    if (!published) {
      res.status(404).json({ error: 'Form not found.' });
      return;
    }
    const meta = store.getDocMeta(id);
    const versions = store.listPublishedFormVersions(id);
    res.status(201).json({
      doc: meta,
      form: published.form,
      snapshot: {
        version: published.snapshot.version,
        shortSlug: published.snapshot.shortSlug,
        publishedAt: published.snapshot.publishedAt,
        publishedBy: published.snapshot.publishedBy,
      },
      versionsCount: versions.length,
    });
  });

  app.post('/api/forms/:id/unpublish', (req, res) => {
    const { id } = req.params;
    if (!requireEditorRole(req, res, id)) return;
    const form = store.unpublishForm(id);
    if (!form) {
      res.status(404).json({ error: 'Form not found.' });
      return;
    }
    res.json({ ok: true, form });
  });

  app.get('/api/forms/:id/versions', (req, res) => {
    const { id } = req.params;
    if (!requireEditorRole(req, res, id)) return;
    const versions = store.listPublishedFormVersions(id).map((v) => ({
      version: v.version,
      title: v.title,
      shortSlug: v.shortSlug,
      publishedAt: v.publishedAt,
      publishedBy: v.publishedBy,
      questionCount: v.definition.questions.filter((q) => !isContentBlockType(q.type)).length,
    }));
    res.json({ versions });
  });

  app.put('/api/forms/:id/responder-access', (req, res) => {
    const { id } = req.params;
    if (!requireEditorRole(req, res, id)) return;
    const existing = store.getFormDefinition(id)!;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const responderAccess: 'anyone' | 'restricted' = body.responderAccess === 'restricted' ? 'restricted' : 'anyone';
    const allowedResponders = sanitizeAllowedResponders(body.allowedResponders);
    const updated: FormDefinition = {
      ...existing,
      publish: {
        published: existing.publish?.published ?? false,
        publishedVersion: existing.publish?.publishedVersion ?? 0,
        publishedAt: existing.publish?.publishedAt ?? null,
        shortSlug: existing.publish?.shortSlug ?? null,
        closedMessage: existing.publish?.closedMessage,
        closeAt: existing.publish?.closeAt ?? null,
        maxResponses: existing.publish?.maxResponses ?? null,
        responderAccess,
        allowedResponders,
      },
      updatedAt: Date.now(),
    };
    const saved = store.saveFormDefinition(id, updated);
    res.json({ form: saved });
  });

  app.put('/api/forms/:id', (req, res) => {
    const { id } = req.params;
    if (!requireEditorRole(req, res, id)) return;
    const existing = store.getFormDefinition(id)!;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const sanitized = sanitizeIncomingDefinition(existing, body);
    if (!sanitized.ok) {
      res.status(400).json({ error: sanitized.error });
      return;
    }
    const title = typeof body.title === 'string' ? body.title : undefined;
    const saved = store.saveFormDefinition(id, sanitized.def, title);
    const meta = store.getDocMeta(id);
    res.json({ doc: meta, form: saved });
  });

  app.get('/api/forms/:id/responses', (req, res) => {
    const { id } = req.params;
    if (!requireEditorRole(req, res, id)) return;
    const def = store.getFormDefinition(id)!;
    const responses = store.listFormResponses(id);
    res.json({
      responses,
      summary: computeFormSummary(def, responses),
    });
  });

  app.get('/api/forms/:id/summary', (req, res) => {
    const { id } = req.params;
    if (!requireEditorRole(req, res, id)) return;
    const def = store.getFormDefinition(id)!;
    const responses = store.listFormResponses(id);
    res.json({ summary: computeFormSummary(def, responses) });
  });

  app.patch('/api/forms/:id/responses/:responseId/grade', (req, res) => {
    const { id, responseId } = req.params;
    if (!requireEditorRole(req, res, id)) return;
    const existing = store.getFormResponse(id, responseId);
    if (!existing || !existing.grading) {
      res.status(404).json({ error: 'Graded response not found.' });
      return;
    }
    const { questionId, earnedPoints, feedback } = (req.body ?? {}) as Record<string, unknown>;
    if (typeof questionId !== 'string' || !existing.grading.items[questionId]) {
      res.status(400).json({ error: 'Invalid question id for grading.' });
      return;
    }
    const item = existing.grading.items[questionId];
    const clamped = Math.max(0, Math.min(item.maxPoints, Number(earnedPoints ?? 0)));
    if (!Number.isFinite(clamped)) {
      res.status(400).json({ error: 'Earned points must be a valid number.' });
      return;
    }
    item.earnedPoints = Math.round(clamped * 100) / 100;
    item.isCorrect = item.maxPoints > 0 ? item.earnedPoints >= item.maxPoints : null;
    if (typeof feedback === 'string') {
      item.feedback = feedback.trim().slice(0, 500) || undefined;
    }
    existing.grading.totalEarned = Math.round(
      Object.values(existing.grading.items).reduce((s, g) => s + g.earnedPoints, 0) * 100,
    ) / 100;
    store.updateFormResponse(id, existing);
    res.json({ response: existing });
  });

  app.post('/api/forms/:id/responses/release', (req, res) => {
    const { id } = req.params;
    if (!requireEditorRole(req, res, id)) return;
    const releasedCount = store.releaseFormGrades(id);
    res.json({ ok: true, releasedCount });
  });

  app.delete('/api/forms/:id/responses/:responseId', (req, res) => {
    const { id, responseId } = req.params;
    if (!requireEditorRole(req, res, id)) return;
    const ok = store.deleteFormResponse(id, responseId);
    if (!ok) {
      res.status(404).json({ error: 'Response not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/forms/:id/export/csv', (req, res) => {
    const { id } = req.params;
    if (!requireEditorRole(req, res, id)) return;
    const meta = store.getDocMeta(id)!;
    const def = store.getFormDefinition(id)!;
    const responses = store.listFormResponses(id);
    const csv = buildFormCsv(def, responses);
    const safeName = meta.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60) || 'form_responses';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}.csv"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(csv);
  });

  app.post('/api/forms/:id/link-sheet', (req, res) => {
    const { id } = req.params;
    if (!requireEditorRole(req, res, id)) return;
    const identity = resolveIdentity(req, users);
    const linked = store.linkFormToSheet(
      id,
      identity.name || 'Anonymous',
      identity.email || 'anonymous@workdesk.local',
    );
    if (!linked) {
      res.status(404).json({ error: 'Form not found.' });
      return;
    }
    res.status(linked.created ? 201 : 200).json(linked);
  });
}
