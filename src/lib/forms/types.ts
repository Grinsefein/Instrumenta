export type FormQuestionType =
  | 'short_text'
  | 'paragraph'
  | 'multiple_choice'
  | 'checkboxes'
  | 'dropdown'
  | 'linear_scale'
  | 'mc_grid'
  | 'checkbox_grid'
  | 'date'
  | 'time';

export type FormBannerStyle = 'solid' | 'gradient' | 'geometric' | 'minimal';
export type FormFontFamily = 'sans' | 'serif' | 'display' | 'mono';

export interface FormTheme {
  primaryColor: string;
  backgroundColor: string;
  bannerStyle: FormBannerStyle;
  fontFamily: FormFontFamily;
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
}

export interface FormOption {
  id: string;
  label: string;
  goToSectionId?: string | null; // section id, '__SUBMIT__', or null for next section
}

export type FormValidationKind =
  | 'none'
  | 'email'
  | 'url'
  | 'number'
  | 'integer'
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
  scaleMin?: number;
  scaleMax?: number;
  scaleMinLabel?: string;
  scaleMaxLabel?: string;
  gridRows?: string[];
  gridColumns?: string[];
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
  sections: FormSection[];
  questions: FormQuestion[];
  linkedSheetId?: string | null;
  updatedAt: number;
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
  scaleMin?: number;
  scaleMax?: number;
  scaleMinLabel?: string;
  scaleMaxLabel?: string;
  gridRows?: string[];
  gridColumns?: string[];
  validation?: FormValidation;
  points?: number;
}

export interface PublicFormDefinition {
  docId: string;
  title: string;
  schemaVersion: number;
  description: string;
  theme: FormTheme;
  settings: Omit<FormSettings, 'showCorrectAnswers' | 'showMissedQuestions'> & {
    showCorrectAnswers: boolean;
    showMissedQuestions: boolean;
  };
  sections: FormSection[];
  questions: PublicFormQuestion[];
  alreadySubmitted?: boolean;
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
