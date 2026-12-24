export type FormQuestionType =
  | 'short_text'
  | 'paragraph'
  | 'multiple_choice'
  | 'checkboxes'
  | 'dropdown'
  | 'file_upload'
  | 'linear_scale'
  | 'rating'
  | 'mc_grid'
  | 'checkbox_grid'
  | 'date'
  | 'time'
  // Non-scored editorial content blocks placed inside the builder rail
  | 'title_block'
  | 'image_block'
  | 'video_block';

export type FormBannerStyle = 'solid' | 'gradient' | 'geometric' | 'minimal' | 'image';
export type FormFontFamily = 'sans' | 'serif' | 'display' | 'mono';
export type FormRatingIcon = 'star' | 'heart' | 'thumb';

export interface FormTypographyStyle {
  fontFamily: FormFontFamily;
  fontSize: number;
}

export interface FormTheme {
  primaryColor: string;
  backgroundColor: string;
  bannerStyle: FormBannerStyle;
  fontFamily: FormFontFamily;
  // Independent typography controls for Header, Question, and Text
  headerStyle?: FormTypographyStyle;
  questionStyle?: FormTypographyStyle;
  textStyle?: FormTypographyStyle;
  // Optional cropped header image + extracted palette suggestions
  headerImageUrl?: string | null;
  headerImageCropY?: number; // 0..100 vertical focal point percentage
  headerImageZoom?: number; // 1..2.5 zoom multiplier
  suggestedPalette?: string[];
}

export interface FormPublishConfig {
  published: boolean;
  publishedVersion: number;
  publishedAt?: number | null;
  shortSlug?: string | null;
  closedMessage?: string;
  closeAt?: number | null; // epoch ms
  maxResponses?: number | null;
  responderAccess?: 'anyone' | 'restricted';
  allowedResponders?: string[];
}

export interface FormSettings {
  isQuiz: boolean;
  releaseMode: 'immediate' | 'manual';
  showMissedQuestions: boolean;
  showCorrectAnswers: boolean;
  showPointValues: boolean;
  defaultQuestionPoints?: number;
  showProgressBar: boolean;
  shuffleQuestions: boolean;
  confirmationMessage: string;
  acceptingResponses: boolean;
  collectEmail: boolean;
  limitOneResponse: boolean;
  allowResponseEdit: boolean;
  // Extended publishing controls
  closedMessage?: string;
  closeAt?: number | null;
  maxResponses?: number | null;
  // Kiosk/exam mode: when true respondents get no local/server draft autosave.
  disableAutosave?: boolean;
}

export interface FormOption {
  id: string;
  label: string;
  imageUrl?: string | null;
  isOther?: boolean;
  goToSectionId?: string | null; // section id, '__SUBMIT__', or null for next section
}

export type FormValidationKind =
  | 'none'
  | 'email'
  | 'url'
  | 'number'
  | 'integer'
  | 'text_contains'
  | 'text_not_contains'
  | 'length'
  | 'regex'
  | 'checkbox_count';

export interface FormValidation {
  kind: FormValidationKind;
  min?: number | null;
  max?: number | null;
  pattern?: string;
  errorMessage?: string;
}

export interface FormFileUploadConfig {
  allowedTypes: string[]; // e.g. ['pdf', 'image', 'doc', 'sheet', 'slide', 'audio', 'video']
  maxFiles: number; // 1, 5, 10
  maxSizeMb: number; // 1, 10, 100
}

export interface FormQuizKey {
  points: number;
  correctAnswers: string[];
  feedbackCorrect?: string;
  feedbackIncorrect?: string;
  feedbackUrl?: string;
  caseSensitive?: boolean;
  partialCredit?: boolean;
}

export type FormBranchOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'not_contains'
  | 'includes_any'
  | 'includes_all'
  | 'greater_than'
  | 'less_than'
  | 'between'
  | 'is_answered'
  | 'is_empty';

export interface FormBranchCondition {
  questionId: string;
  operator: FormBranchOperator;
  value?: string;
  valueMax?: string;
  values?: string[];
}

export interface FormBranchRule {
  id: string;
  match: 'all' | 'any';
  conditions: FormBranchCondition[];
  goToSectionId: string; // section id or '__SUBMIT__'
}

export interface FormBranchingIssue {
  kind: 'cycle' | 'unreachable' | 'invalid_target' | 'missing_question';
  sectionId: string;
  message: string;
}

export interface FormQuestion {
  id: string;
  sectionId: string;
  type: FormQuestionType;
  title: string;
  description: string;
  required: boolean;
  shuffleOptions: boolean;
  options?: FormOption[];
  allowOther?: boolean;
  scaleMin?: number;
  scaleMax?: number;
  scaleMinLabel?: string;
  scaleMaxLabel?: string;
  ratingIcon?: FormRatingIcon;
  ratingMax?: number; // 3..10
  gridRows?: string[];
  gridColumns?: string[];
  limitOnePerColumn?: boolean;
  requireResponsePerRow?: boolean;
  timeMode?: 'time' | 'duration';
  dateIncludeTime?: boolean;
  dateIncludeYear?: boolean;
  fileUpload?: FormFileUploadConfig;
  mediaUrl?: string | null;
  mediaCaption?: string;
  validation?: FormValidation;
  quiz?: FormQuizKey;
}

export interface FormSection {
  id: string;
  title: string;
  description: string;
  goToSectionId?: string | null; // section id, '__SUBMIT__', or null for next section
  branchRules?: FormBranchRule[];
}

export interface FormDefinition {
  docId: string;
  schemaVersion: number;
  description: string;
  theme: FormTheme;
  settings: FormSettings;
  publish?: FormPublishConfig;
  sections: FormSection[];
  questions: FormQuestion[];
  linkedSheetId?: string | null;
  // Stable Form -> Sheet column assignment: questionId -> absolute sheet column
  // index. Assigned once (appended at the end for new questions) and never
  // renumbered, so reordering/renaming questions never moves existing data.
  questionSheetColumns?: Record<string, number>;
  updatedAt: number;
}

export interface FormUploadRecord {
  id: string;
  formId: string;
  questionId: string;
  respondentTokenHash?: string;
  originalName: string;
  mime: string; // magic-byte-detected MIME, never the declared type
  sizeBytes: number;
  storedPath: string; // server-side path relative to the uploads dir
  status: 'pending' | 'attached';
  responseId?: string;
  createdAt: number;
}

export interface PublishedFormSnapshot {
  version: number;
  formId: string;
  title: string;
  shortSlug: string;
  publishedAt: number;
  publishedBy: string;
  definition: FormDefinition;
}

export interface PublicFormQuestion {
  id: string;
  sectionId: string;
  type: FormQuestionType;
  title: string;
  description: string;
  required: boolean;
  shuffleOptions: boolean;
  options?: FormOption[];
  allowOther?: boolean;
  scaleMin?: number;
  scaleMax?: number;
  scaleMinLabel?: string;
  scaleMaxLabel?: string;
  ratingIcon?: FormRatingIcon;
  ratingMax?: number;
  gridRows?: string[];
  gridColumns?: string[];
  limitOnePerColumn?: boolean;
  requireResponsePerRow?: boolean;
  timeMode?: 'time' | 'duration';
  dateIncludeTime?: boolean;
  dateIncludeYear?: boolean;
  fileUpload?: FormFileUploadConfig;
  mediaUrl?: string | null;
  mediaCaption?: string;
  validation?: FormValidation;
  points?: number;
}

export interface PublicFormDefinition {
  docId: string;
  title: string;
  schemaVersion: number;
  publishedVersion?: number;
  shortSlug?: string | null;
  description: string;
  theme: FormTheme;
  settings: Omit<FormSettings, 'showCorrectAnswers' | 'showMissedQuestions'> & {
    showCorrectAnswers: boolean;
    showMissedQuestions: boolean;
  };
  sections: FormSection[];
  questions: PublicFormQuestion[];
  alreadySubmitted?: boolean;
  closedReason?: 'manual' | 'deadline' | 'max_responses' | 'unpublished' | null;
  closedMessage?: string;
}

export type FormAnswerValue = string | string[] | Record<string, string | string[]> | null;

export interface FormSchemaSnapshotItem {
  id: string;
  title: string;
  type: FormQuestionType;
  options?: string[];
  gridRows?: string[];
  gridColumns?: string[];
  scaleMin?: number;
  scaleMax?: number;
  points?: number;
}

export interface FormQuestionGrade {
  questionId: string;
  earnedPoints: number;
  maxPoints: number;
  isCorrect: boolean | null; // null = pending manual review
  feedback?: string;
  feedbackUrl?: string;
  correctAnswers?: string[];
}

export interface FormGradingResult {
  totalEarned: number;
  totalPossible: number;
  released: boolean;
  showPointValues?: boolean;
  items: Record<string, FormQuestionGrade>;
}

export interface FormResponse {
  id: string;
  formId: string;
  submittedAt: number;
  editedAt?: number;
  respondentEmail?: string;
  respondentTokenHash?: string;
  schemaVersion: number;
  schemaSnapshot: FormSchemaSnapshotItem[];
  answers: Record<string, FormAnswerValue>;
  grading?: FormGradingResult;
  // questionId -> private upload file ids bound to this response
  uploads?: Record<string, string[]>;
}

export interface FormQuestionSummary {
  questionId: string;
  title: string;
  type: FormQuestionType;
  answeredCount: number;
  totalResponses: number;
  optionCounts?: { label: string; count: number; percent: number }[];
  scaleCounts?: { value: string; count: number }[];
  gridCounts?: { row: string; columns: { label: string; count: number }[] }[];
  textAnswers?: { responseId: string; value: string; submittedAt: number; email?: string }[];
  points?: number;
  averageEarned?: number | null;
}

export interface FormSummary {
  formId: string;
  responseCount: number;
  acceptingResponses: boolean;
  linkedSheetId: string | null;
  quizStats?: {
    averageScore: number;
    medianScore: number;
    maxScore: number;
    totalPossible: number;
    distribution: { label: string; count: number }[];
  };
  questions: FormQuestionSummary[];
}

export interface FormSubmissionResult {
  ok: boolean;
  responseId: string;
  submittedAt: number;
  confirmationMessage: string;
  allowResponseEdit: boolean;
  limitOneResponse: boolean;
  grading?: FormGradingResult | null;
}
