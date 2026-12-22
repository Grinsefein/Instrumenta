import { SUBMIT_SENTINEL } from './engine.ts';
import type { FormDefinition, FormQuestion, FormSection } from './types.ts';
import type { TemplateItem } from '../types.ts';

export const EXTRA_FORM_TEMPLATES: TemplateItem[] = [
  {
    id: 'form-job-app',
    kind: 'form',
    name: 'Job Application',
    subtitle: 'Role intake & portfolio',
    description: 'Collect candidate profiles, role track, portfolio/LinkedIn URLs, work authorization, experience summary, and interview availability with validation.',
    category: 'form',
    accent: '#673AB7',
    metaSummary: '3 sections · Branching · URL check',
    highlights: ['Routes Engineering vs Design roles', 'Email & URL validation rules', 'Live candidate pipeline Sheet sync'],
    previewVariant: 'form-rich',
  },
  {
    id: 'form-bug-report',
    kind: 'form',
    name: 'Bug Report & Triage',
    subtitle: 'Severity routing & repro steps',
    description: 'Standardize issue intake with affected app, severity branching (urgent escalation), browser/OS info, URL validation, and reproduction steps.',
    category: 'form',
    accent: '#D93025',
    metaSummary: '3 sections · Severity branching',
    highlights: ['Routes Sev-1 bugs to urgent section', 'URL & length validation checks', 'Ready for triage Sheets log'],
    previewVariant: 'form-rich',
  },
  {
    id: 'form-feature-request',
    kind: 'form',
    name: 'Feature Request Intake',
    subtitle: 'Impact scoring & use cases',
    description: 'Prioritize roadmap ideas with product area selection, urgency linear scale, customer workflow description, and workaround checks.',
    category: 'form',
    accent: '#1A73E8',
    metaSummary: '2 sections · Impact scale',
    highlights: ['Product area & persona tagging', '1–5 urgency rating scale', 'Exportable backlog summary'],
    previewVariant: 'form-rich',
  },
  {
    id: 'form-onboarding-survey',
    kind: 'form',
    name: 'Employee Onboarding Check-In',
    subtitle: '30-day ramp feedback',
    description: 'Check in with new hires after their first month across setup readiness, mentor support matrix, clarity of goals, and open suggestions.',
    category: 'form',
    accent: '#00796B',
    metaSummary: '2 sections · Matrix ratings',
    highlights: ['Readiness & support matrix grid', 'Manager check-in follow-up', 'Anonymous-friendly option'],
    previewVariant: 'form-rich',
  },
  {
    id: 'form-nps',
    kind: 'form',
    name: 'Net Promoter Score (NPS)',
    subtitle: '0–10 score & branching',
    description: 'Measure customer loyalty with a classic 0–10 NPS scale that routes detractors (0–6) to recovery follow-up and promoters (9–10) to testimonial opt-in.',
    category: 'form',
    accent: '#3F51B5',
    metaSummary: '3 sections · Smart NPS logic',
    highlights: ['Routes detractors vs promoters', 'Optional testimonial consent', 'Instant Recharts bar summary'],
    previewVariant: 'form-rich',
  },
  {
    id: 'form-course-eval',
    kind: 'form',
    name: 'Course Evaluation Survey',
    subtitle: 'Modules, pacing & feedback',
    description: 'Collect structured end-of-term feedback on curriculum clarity, instructor pacing, lab difficulty, and favorite modules using matrix grids.',
    category: 'form',
    accent: '#5E35B1',
    metaSummary: '2 sections · Rating matrices',
    highlights: ['Course dimension matrix grid', 'Pacing & workload check', 'Open improvement prompt'],
    previewVariant: 'form-rich',
  },
  {
    id: 'form-workshop-reg',
    kind: 'form',
    name: 'Workshop Registration',
    subtitle: 'Sessions, level & seat check',
    description: 'Register attendees for hands-on workshops with skill-level selection, session preferences, laptop readiness, and pre-work email validation.',
    category: 'form',
    accent: '#009688',
    metaSummary: '2 sections · Track selection',
    highlights: ['Skill-level dropdown & tracks', 'Email validation & reminders', 'Instant attendee roster Sheet'],
    previewVariant: 'form-rich',
  },
  {
    id: 'form-volunteer',
    kind: 'form',
    name: 'Volunteer Sign-Up',
    subtitle: 'Shifts, skills & availability',
    description: 'Coordinate community or event volunteers across shift checkboxes, role preferences, t-shirt sizes, emergency contact, and availability notes.',
    category: 'form',
    accent: '#137333',
    metaSummary: '2 sections · Shift checkboxes',
    highlights: ['Multi-shift availability picker', 'Emergency contact validation', 'Role matching preferences'],
    previewVariant: 'form-rich',
  },
  {
    id: 'form-order',
    kind: 'form',
    name: 'Team Merch Order Form',
    subtitle: 'Items, sizes & shipping',
    description: 'Collect internal swag or team kit orders with item selection, size dropdown, integer quantity validation, shipping address, and delivery notes.',
    category: 'form',
    accent: '#C2591A',
    metaSummary: '2 sections · Integer bounds',
    highlights: ['Quantity integer validation (1–10)', 'Size & item color choices', 'Fulfillment-ready Sheet export'],
    previewVariant: 'form-rich',
  },
  {
    id: 'form-time-off',
    kind: 'form',
    name: 'Time-Off Request',
    subtitle: 'PTO dates & coverage plan',
    description: 'Streamline leave requests with leave type, start/end date pickers, backup coverage owner, handoff notes, and manager approval contact.',
    category: 'form',
    accent: '#0B57D0',
    metaSummary: '2 sections · Date pickers',
    highlights: ['Vacation, sick & personal types', 'Coverage handoff checklist', 'Audit-friendly HR Sheet log'],
    previewVariant: 'form-rich',
  },
  {
    id: 'form-travel-req',
    kind: 'form',
    name: 'Business Travel Request',
    subtitle: 'Itinerary & budget approval',
    description: 'Approve trips cleanly with destination, travel dates, estimated budget integer check, lodging preference, and business justification.',
    category: 'form',
    accent: '#0288D1',
    metaSummary: '2 sections · Budget validation',
    highlights: ['Cost estimate numeric check', 'Flight/rail/hotel preferences', 'Manager email routing field'],
    previewVariant: 'form-rich',
  },
  {
    id: 'form-it-access',
    kind: 'form',
    name: 'IT Access & Gear Request',
    subtitle: 'Hardware vs software routing',
    description: 'Route employee IT requests cleanly into Hardware Replacement or Software License sections with manager approval and urgency flags.',
    category: 'form',
    accent: '#37474F',
    metaSummary: '3 sections · Type branching',
    highlights: ['Hardware vs software paths', 'Urgency & justification fields', 'IT fulfillment queue sync'],
    previewVariant: 'form-rich',
  },
  {
    id: 'form-meeting-poll',
    kind: 'form',
    name: 'Meeting Topic & Poll',
    subtitle: 'Slots, agenda & voting',
    description: 'Find the best team slot and prioritize discussion topics ahead of recurring syncs using multi-select slots, duration vote, and topic submissions.',
    category: 'form',
    accent: '#7E57C2',
    metaSummary: '1 section · Quick team poll',
    highlights: ['Time-slot multi-select voting', 'Preferred meeting length choice', 'Optional agenda topic submit'],
    previewVariant: 'form-rich',
  },
  {
    id: 'form-security-quiz',
    kind: 'form',
    name: 'Security Awareness Quiz',
    subtitle: '2 sections · 40 pts graded',
    description: 'Test phishing recognition, password hygiene, CSV formula safety, and least-privilege RBAC rules with auto-graded answer keys and feedback.',
    category: 'form',
    accent: '#4527A0',
    metaSummary: '2 sections · 4 questions · 40 points',
    highlights: ['Phishing & RBAC answer keys', 'Partial credit multi-select', 'Instant corrective feedback'],
    previewVariant: 'form-quiz-rich',
  },
  {
    id: 'form-onboarding-quiz',
    kind: 'form',
    name: 'Product Knowledge Quiz',
    subtitle: '2 sections · 40 pts graded',
    description: 'Verify new-hire mastery across Docs, Sheets, Slides, and Forms features with instant auto-grading, explanations, and score distributions.',
    category: 'form',
    accent: '#673AB7',
    metaSummary: '2 sections · 4 questions · 40 points',
    highlights: ['Covers all 4 workspace apps', 'Case-insensitive text keys', 'Live graded Sheets export'],
    previewVariant: 'form-quiz-rich',
  },
  {
    id: 'form-exit-interview',
    kind: 'form',
    name: 'Exit Interview Survey',
    subtitle: 'Role, culture & transition',
    description: 'Gather respectful, actionable feedback from departing teammates across role clarity, growth opportunities, team culture, and knowledge handover.',
    category: 'form',
    accent: '#455A64',
    metaSummary: '2 sections · Matrix & reflection',
    highlights: ['Experience dimension matrix grid', 'Primary departure reason options', 'Open leadership feedback'],
    previewVariant: 'form-rich',
  },
];

function makeBase(
  docId: string,
  description: string,
  primaryColor: string,
  backgroundColor: string,
  confirmationMessage: string,
  sections: FormSection[],
  questions: FormQuestion[],
  overrides?: Partial<FormDefinition['settings']>
): FormDefinition {
  return {
    docId,
    schemaVersion: 1,
    description,
    theme: { primaryColor, backgroundColor, bannerStyle: 'gradient', fontFamily: 'sans' },
    settings: {
      isQuiz: false,
      releaseMode: 'immediate',
      showMissedQuestions: true,
      showCorrectAnswers: true,
      showPointValues: true,
      showProgressBar: true,
      shuffleQuestions: false,
      confirmationMessage,
      acceptingResponses: true,
      collectEmail: false,
      limitOneResponse: false,
      allowResponseEdit: false,
      ...overrides,
    },
    sections,
    questions,
    linkedSheetId: null,
    updatedAt: Date.now(),
  };
}

export function buildExtraFormDefinition(docId: string, templateId: string): FormDefinition | null {
  switch (templateId) {
    case 'form-job-app':
      return makeBase(
        docId,
        'Apply to join our team. Please include a link to relevant work so the hiring panel can review thoughtfully.',
        '#673AB7',
        '#F0EBF8',
        'Application received! Our recruiting team will follow up within 5 business days.',
        [
          {
            id: 'sec_1', title: 'Candidate Profile', description: 'Basic contact details and target track.', goToSectionId: 'sec_eng',
            branchRules: [{ id: 'br_job_des', match: 'all', conditions: [{ questionId: 'q_track', operator: 'equals', value: 'Product Design' }], goToSectionId: 'sec_design' }],
          },
          { id: 'sec_eng', title: 'Engineering Background', description: 'Technical stack and repository links.', goToSectionId: SUBMIT_SENTINEL },
          { id: 'sec_design', title: 'Design Portfolio', description: 'Case study links and systems work.', goToSectionId: SUBMIT_SENTINEL },
        ],
        [
          { id: 'q_name', sectionId: 'sec_1', type: 'short_text', title: 'Full name', description: '', required: true, shuffleOptions: false },
          { id: 'q_email', sectionId: 'sec_1', type: 'short_text', title: 'Email address', description: '', required: true, shuffleOptions: false, validation: { kind: 'email' } },
          { id: 'q_track', sectionId: 'sec_1', type: 'dropdown', title: 'Role track', description: '', required: true, shuffleOptions: false, options: [{ id: 'o1', label: 'Software Engineering', goToSectionId: 'sec_eng' }, { id: 'o2', label: 'Product Design', goToSectionId: 'sec_design' }] },
          { id: 'q_auth', sectionId: 'sec_1', type: 'multiple_choice', title: 'Work authorization status', description: '', required: true, shuffleOptions: false, options: [{ id: 'a1', label: 'Authorized without sponsorship' }, { id: 'a2', label: 'Will require sponsorship' }] },
          { id: 'q_github', sectionId: 'sec_eng', type: 'short_text', title: 'GitHub or technical profile URL', description: 'Optional', required: false, shuffleOptions: false, validation: { kind: 'url' } },
          { id: 'q_eng_exp', sectionId: 'sec_eng', type: 'paragraph', title: 'Describe one hard distributed or frontend problem you solved', description: '', required: true, shuffleOptions: false },
          { id: 'q_portfolio', sectionId: 'sec_design', type: 'short_text', title: 'Portfolio URL', description: 'https://...', required: true, shuffleOptions: false, validation: { kind: 'url' } },
          { id: 'q_des_exp', sectionId: 'sec_design', type: 'paragraph', title: 'Share one design system or UX flow you led end-to-end', description: '', required: true, shuffleOptions: false },
        ],
        { collectEmail: true }
      );

    case 'form-bug-report':
      return makeBase(
        docId,
        'Report reproducible bugs across Docs, Sheets, Slides, or Forms so engineering can triage quickly.',
        '#D93025',
        '#FCE8E6',
        'Bug report logged! Our triage rotation will review and follow up with a status update.',
        [
          {
            id: 'sec_1', title: 'Issue Summary', description: 'Which app and how severe is the issue?', goToSectionId: 'sec_repro',
            branchRules: [{ id: 'br_bug_sev', match: 'all', conditions: [{ questionId: 'q_sev', operator: 'equals', value: 'Sev-1 (blocking outage / data loss)' }], goToSectionId: 'sec_urgent' }],
          },
          { id: 'sec_urgent', title: 'Urgent Escalation Details', description: 'Please notify the on-call channel as well.', goToSectionId: 'sec_repro' },
          { id: 'sec_repro', title: 'Reproduction Steps', description: 'Help us reproduce reliably.', goToSectionId: SUBMIT_SENTINEL },
        ],
        [
          { id: 'q_app', sectionId: 'sec_1', type: 'dropdown', title: 'Affected app', description: '', required: true, shuffleOptions: false, options: [{ id: 'a1', label: 'Docs' }, { id: 'a2', label: 'Sheets' }, { id: 'a3', label: 'Slides' }, { id: 'a4', label: 'Forms' }, { id: 'a5', label: 'Auth / Sharing' }] },
          { id: 'q_sev', sectionId: 'sec_1', type: 'multiple_choice', title: 'Severity level', description: '', required: true, shuffleOptions: false, options: [{ id: 's1', label: 'Sev-1 (blocking outage / data loss)' }, { id: 's2', label: 'Sev-2 (major broken workflow)' }, { id: 's3', label: 'Sev-3 (minor visual / workaround)' }] },
          { id: 'q_urg_impact', sectionId: 'sec_urgent', type: 'short_text', title: 'Estimated users affected', description: '', required: true, shuffleOptions: false },
          { id: 'q_url', sectionId: 'sec_repro', type: 'short_text', title: 'Page URL where bug occurred', description: 'Optional', required: false, shuffleOptions: false, validation: { kind: 'url' } },
          { id: 'q_env', sectionId: 'sec_repro', type: 'checkboxes', title: 'Browser / platform', description: '', required: false, shuffleOptions: false, options: [{ id: 'e1', label: 'Chrome / Edge' }, { id: 'e2', label: 'Firefox' }, { id: 'e3', label: 'Safari' }, { id: 'e4', label: 'Android App' }] },
          { id: 'q_steps', sectionId: 'sec_repro', type: 'paragraph', title: 'Exact steps to reproduce & expected result', description: '', required: true, shuffleOptions: false },
        ]
      );

    case 'form-feature-request':
      return makeBase(
        docId,
        'Share ideas that would make your daily workflow faster across the workspace.',
        '#1A73E8',
        '#E8F0FE',
        'Thanks for the suggestion! Product reviews new requests every Tuesday.',
        [
          { id: 'sec_1', title: 'Feature Idea', description: 'Tell us what problem you want to solve.', goToSectionId: 'sec_2' },
          { id: 'sec_2', title: 'Impact & Context', description: 'Help us weigh priority.', goToSectionId: SUBMIT_SENTINEL },
        ],
        [
          { id: 'q_area', sectionId: 'sec_1', type: 'dropdown', title: 'Primary workspace app', description: '', required: true, shuffleOptions: false, options: [{ id: '1', label: 'Docs' }, { id: '2', label: 'Sheets' }, { id: '3', label: 'Slides' }, { id: '4', label: 'Forms' }, { id: '5', label: 'Home / Templates' }] },
          { id: 'q_title', sectionId: 'sec_1', type: 'short_text', title: 'Short feature summary', description: '', required: true, shuffleOptions: false, validation: { kind: 'length', min: 5, max: 120 } },
          { id: 'q_desc', sectionId: 'sec_1', type: 'paragraph', title: 'Describe the workflow and desired outcome', description: '', required: true, shuffleOptions: false },
          { id: 'q_urgency', sectionId: 'sec_2', type: 'linear_scale', title: 'How critical is this to your team?', description: '', required: true, shuffleOptions: false, scaleMin: 1, scaleMax: 5, scaleMinLabel: 'Nice to have', scaleMaxLabel: 'Blocking daily work' },
          { id: 'q_work', sectionId: 'sec_2', type: 'paragraph', title: 'What workaround do you use today?', description: '', required: false, shuffleOptions: false },
        ]
      );

    case 'form-onboarding-survey':
      return makeBase(
        docId,
        'Quick 30-day check-in to help us keep improving new-hire onboarding.',
        '#00796B',
        '#E0F2F1',
        'Thank you! Your feedback goes straight into our onboarding handbook.',
        [
          { id: 'sec_1', title: 'First 30 Days', description: 'Rate how smooth your ramp has felt.', goToSectionId: 'sec_2' },
          { id: 'sec_2', title: 'Next 60 Days', description: 'Anything else we can clarify?', goToSectionId: SUBMIT_SENTINEL },
        ],
        [
          { id: 'q_dept', sectionId: 'sec_1', type: 'dropdown', title: 'Department', description: '', required: true, shuffleOptions: false, options: [{ id: 'd1', label: 'Engineering' }, { id: 'd2', label: 'Product / Design' }, { id: 'd3', label: 'Operations' }, { id: 'd4', label: 'Sales / Marketing' }] },
          { id: 'q_grid', sectionId: 'sec_1', type: 'mc_grid', title: 'Rate your onboarding experience', description: '', required: true, shuffleOptions: false, gridRows: ['Equipment & access', 'Docs & guides', 'Buddy support', 'Role clarity'], gridColumns: ['Needs work', 'Good', 'Excellent'] },
          { id: 'q_score', sectionId: 'sec_1', type: 'linear_scale', title: 'Overall confidence contributing independently', description: '', required: true, shuffleOptions: false, scaleMin: 1, scaleMax: 5, scaleMinLabel: 'Still ramping', scaleMaxLabel: 'Fully ramped' },
          { id: 'q_missing', sectionId: 'sec_2', type: 'paragraph', title: 'What guide or intro would have helped during Week 1?', description: '', required: false, shuffleOptions: false },
        ]
      );

    case 'form-nps':
      return makeBase(
        docId,
        'One quick question helps us measure customer loyalty and fix rough edges.',
        '#3F51B5',
        '#ECEFF8',
        'Thank you for rating us!',
        [
          {
            id: 'sec_1', title: 'Net Promoter Score', description: 'Rate on a 0–10 scale.', goToSectionId: SUBMIT_SENTINEL,
            branchRules: [
              { id: 'br_det', match: 'all', conditions: [{ questionId: 'q_nps', operator: 'less_than', value: '7' }], goToSectionId: 'sec_detractor' },
              { id: 'br_pro', match: 'all', conditions: [{ questionId: 'q_nps', operator: 'greater_than', value: '8' }], goToSectionId: 'sec_promoter' },
            ],
          },
          { id: 'sec_detractor', title: 'How can we earn a higher score?', description: 'Your note goes straight to product leadership.', goToSectionId: SUBMIT_SENTINEL },
          { id: 'sec_promoter', title: 'Thank you for being an advocate!', description: 'Optional quote permission.', goToSectionId: SUBMIT_SENTINEL },
        ],
        [
          { id: 'q_nps', sectionId: 'sec_1', type: 'linear_scale', title: 'How likely are you to recommend Workdesk to a colleague?', description: '', required: true, shuffleOptions: false, scaleMin: 0, scaleMax: 10, scaleMinLabel: 'Not likely', scaleMaxLabel: 'Extremely likely' },
          { id: 'q_reason', sectionId: 'sec_detractor', type: 'checkboxes', title: 'What held your score back?', description: '', required: false, shuffleOptions: false, options: [{ id: 'r1', label: 'Speed / reliability' }, { id: 'r2', label: 'Missing feature' }, { id: 'r3', label: 'Usability' }, { id: 'r4', label: 'Export / format issues' }] },
          { id: 'q_det_msg', sectionId: 'sec_detractor', type: 'paragraph', title: 'What is the #1 thing we should fix?', description: '', required: true, shuffleOptions: false },
          { id: 'q_pro_msg', sectionId: 'sec_promoter', type: 'paragraph', title: 'What do you value most about the workspace?', description: '', required: false, shuffleOptions: false },
          { id: 'q_pro_ok', sectionId: 'sec_promoter', type: 'multiple_choice', title: 'May we quote your comment anonymously in release notes?', description: '', required: false, shuffleOptions: false, options: [{ id: 'y', label: 'Yes' }, { id: 'n', label: 'No thanks' }] },
        ]
      );

    case 'form-course-eval':
      return makeBase(
        docId,
        'Anonymous end-of-term evaluation to help improve curriculum and instruction.',
        '#5E35B1',
        '#EDE7F6',
        'Thank you for completing the course evaluation.',
        [
          { id: 'sec_1', title: 'Course Ratings', description: 'Rate each part of the course.', goToSectionId: 'sec_2' },
          { id: 'sec_2', title: 'Written Feedback', description: 'Specific examples are most helpful.', goToSectionId: SUBMIT_SENTINEL },
        ],
        [
          { id: 'q_grid', sectionId: 'sec_1', type: 'mc_grid', title: 'Evaluate course components', description: '', required: true, shuffleOptions: false, gridRows: ['Syllabus clarity', 'Lecture pacing', 'Hands-on labs', 'Grading fairness'], gridColumns: ['Poor', 'Fair', 'Good', 'Excellent'] },
          { id: 'q_hours', sectionId: 'sec_1', type: 'multiple_choice', title: 'Weekly hours spent outside class', description: '', required: true, shuffleOptions: false, options: [{ id: 'h1', label: 'Under 3 hrs' }, { id: 'h2', label: '3–6 hrs' }, { id: 'h3', label: '6–10 hrs' }, { id: 'h4', label: '10+ hrs' }] },
          { id: 'q_best', sectionId: 'sec_2', type: 'paragraph', title: 'Which module or assignment was most valuable?', description: '', required: false, shuffleOptions: false },
          { id: 'q_change', sectionId: 'sec_2', type: 'paragraph', title: 'What is one change that would improve the course?', description: '', required: false, shuffleOptions: false },
        ]
      );

    case 'form-workshop-reg':
      return makeBase(
        docId,
        'Reserve your seat for our hands-on collaborative architecture workshop.',
        '#009688',
        '#E0F2F1',
        'Seat reserved! We will send the calendar invite and starter workbook 48 hours prior.',
        [
          { id: 'sec_1', title: 'Attendee Details', description: 'Confirm your track and experience level.', goToSectionId: 'sec_2' },
          { id: 'sec_2', title: 'Preparation', description: 'Help instructors tailor pacing.', goToSectionId: SUBMIT_SENTINEL },
        ],
        [
          { id: 'q_name', sectionId: 'sec_1', type: 'short_text', title: 'Full name', description: '', required: true, shuffleOptions: false },
          { id: 'q_email', sectionId: 'sec_1', type: 'short_text', title: 'Work or school email', description: '', required: true, shuffleOptions: false, validation: { kind: 'email' } },
          { id: 'q_level', sectionId: 'sec_1', type: 'multiple_choice', title: 'Experience level', description: '', required: true, shuffleOptions: false, options: [{ id: 'l1', label: 'Beginner' }, { id: 'l2', label: 'Intermediate' }, { id: 'l3', label: 'Advanced' }] },
          { id: 'q_topics', sectionId: 'sec_2', type: 'checkboxes', title: 'Topics you care most about', description: '', required: false, shuffleOptions: false, options: [{ id: 't1', label: 'Docs formatting & pagination' }, { id: 't2', label: 'Sheets cross-sheet formulas' }, { id: 't3', label: 'Slides storytelling' }, { id: 't4', label: 'Forms quizzes & branching' }] },
          { id: 'q_q', sectionId: 'sec_2', type: 'paragraph', title: 'Any specific question for the instructor?', description: '', required: false, shuffleOptions: false },
        ],
        { collectEmail: true }
      );

    case 'form-volunteer':
      return makeBase(
        docId,
        'Thank you for helping run our annual community summit! Pick the shifts that fit best.',
        '#137333',
        '#E6F4EA',
        'Signed up! Shift assignments and badge pickup instructions will arrive by email.',
        [
          { id: 'sec_1', title: 'Volunteer Info', description: 'Contact and emergency info.', goToSectionId: 'sec_2' },
          { id: 'sec_2', title: 'Shifts & Roles', description: 'Select all slots you can cover.', goToSectionId: SUBMIT_SENTINEL },
        ],
        [
          { id: 'q_name', sectionId: 'sec_1', type: 'short_text', title: 'Your name', description: '', required: true, shuffleOptions: false },
          { id: 'q_email', sectionId: 'sec_1', type: 'short_text', title: 'Email address', description: '', required: true, shuffleOptions: false, validation: { kind: 'email' } },
          { id: 'q_emerg', sectionId: 'sec_1', type: 'short_text', title: 'Emergency contact (name & phone)', description: '', required: true, shuffleOptions: false },
          { id: 'q_shifts', sectionId: 'sec_2', type: 'checkboxes', title: 'Available shifts', description: 'Pick at least one.', required: true, shuffleOptions: false, options: [{ id: 's1', label: 'Setup (08:00–10:30)' }, { id: 's2', label: 'Registration Desk (10:30–13:30)' }, { id: 's3', label: 'Session Host (13:30–16:30)' }, { id: 's4', label: 'Teardown (16:30–18:30)' }] },
          { id: 'q_shirt', sectionId: 'sec_2', type: 'dropdown', title: 'Volunteer t-shirt size', description: '', required: true, shuffleOptions: false, options: [{ id: 'xs', label: 'XS' }, { id: 's', label: 'S' }, { id: 'm', label: 'M' }, { id: 'l', label: 'L' }, { id: 'xl', label: 'XL' }] },
        ]
      );

    case 'form-order':
      return makeBase(
        docId,
        'Order team hoodies, mugs, and notebooks for the upcoming offsite.',
        '#C2591A',
        '#FEF3E8',
        'Order recorded! You will receive a confirmation before fulfillment closes.',
        [
          { id: 'sec_1', title: 'Item Selection', description: 'Choose your kit item and size.', goToSectionId: 'sec_2' },
          { id: 'sec_2', title: 'Delivery Details', description: 'Where should we ship?', goToSectionId: SUBMIT_SENTINEL },
        ],
        [
          { id: 'q_name', sectionId: 'sec_1', type: 'short_text', title: 'Recipient name', description: '', required: true, shuffleOptions: false },
          { id: 'q_item', sectionId: 'sec_1', type: 'dropdown', title: 'Item', description: '', required: true, shuffleOptions: false, options: [{ id: 'i1', label: 'Zip Hoodie (Slate)' }, { id: 'i2', label: 'Organic Crewneck Tee' }, { id: 'i3', label: 'Hardcover Dot Notebook' }, { id: 'i4', label: 'Insulated Camp Mug' }] },
          { id: 'q_size', sectionId: 'sec_1', type: 'dropdown', title: 'Size (if apparel)', description: '', required: false, shuffleOptions: false, options: [{ id: 's', label: 'S' }, { id: 'm', label: 'M' }, { id: 'l', label: 'L' }, { id: 'xl', label: 'XL' }, { id: 'na', label: 'N/A' }] },
          { id: 'q_qty', sectionId: 'sec_1', type: 'short_text', title: 'Quantity (1–10)', description: '', required: true, shuffleOptions: false, validation: { kind: 'integer', min: 1, max: 10 } },
          { id: 'q_addr', sectionId: 'sec_2', type: 'paragraph', title: 'Shipping address or office desk location', description: '', required: true, shuffleOptions: false },
        ]
      );

    case 'form-time-off':
      return makeBase(
        docId,
        'Submit planned PTO, sick leave, or personal days along with coverage handoff details.',
        '#0B57D0',
        '#E8F0FE',
        'Time-off request submitted for manager review.',
        [
          { id: 'sec_1', title: 'Leave Dates', description: 'Select leave type and dates.', goToSectionId: 'sec_2' },
          { id: 'sec_2', title: 'Coverage Plan', description: 'Ensure active projects stay unblocked.', goToSectionId: SUBMIT_SENTINEL },
        ],
        [
          { id: 'q_emp', sectionId: 'sec_1', type: 'short_text', title: 'Employee name', description: '', required: true, shuffleOptions: false },
          { id: 'q_type', sectionId: 'sec_1', type: 'multiple_choice', title: 'Leave type', description: '', required: true, shuffleOptions: false, options: [{ id: 't1', label: 'Vacation / PTO' }, { id: 't2', label: 'Sick / Medical' }, { id: 't3', label: 'Personal / Family' }, { id: 't4', label: 'Jury / Civic' }] },
          { id: 'q_start', sectionId: 'sec_1', type: 'date', title: 'First day out', description: '', required: true, shuffleOptions: false },
          { id: 'q_end', sectionId: 'sec_1', type: 'date', title: 'Last day out', description: '', required: true, shuffleOptions: false },
          { id: 'q_backup', sectionId: 'sec_2', type: 'short_text', title: 'Backup teammate covering urgent items', description: '', required: true, shuffleOptions: false },
          { id: 'q_notes', sectionId: 'sec_2', type: 'paragraph', title: 'Handoff notes or doc links', description: '', required: false, shuffleOptions: false },
        ]
      );

    case 'form-travel-req':
      return makeBase(
        docId,
        'Pre-approval form for client visits, conferences, and team offsites.',
        '#0288D1',
        '#E1F5FE',
        'Travel request received! Finance will confirm budget approval within 2 business days.',
        [
          { id: 'sec_1', title: 'Trip Itinerary', description: 'Destination and dates.', goToSectionId: 'sec_2' },
          { id: 'sec_2', title: 'Estimated Budget', description: 'Include flights, lodging, and ground transport.', goToSectionId: SUBMIT_SENTINEL },
        ],
        [
          { id: 'q_name', sectionId: 'sec_1', type: 'short_text', title: 'Traveler name', description: '', required: true, shuffleOptions: false },
          { id: 'q_dest', sectionId: 'sec_1', type: 'short_text', title: 'Destination city', description: '', required: true, shuffleOptions: false },
          { id: 'q_dep', sectionId: 'sec_1', type: 'date', title: 'Departure date', description: '', required: true, shuffleOptions: false },
          { id: 'q_ret', sectionId: 'sec_1', type: 'date', title: 'Return date', description: '', required: true, shuffleOptions: false },
          { id: 'q_cost', sectionId: 'sec_2', type: 'short_text', title: 'Estimated total cost (USD)', description: 'Whole dollars only', required: true, shuffleOptions: false, validation: { kind: 'integer', min: 50, max: 25000 } },
          { id: 'q_just', sectionId: 'sec_2', type: 'paragraph', title: 'Business purpose / expected outcome', description: '', required: true, shuffleOptions: false },
        ]
      );

    case 'form-it-access':
      return makeBase(
        docId,
        'Request hardware replacements or software license access with automatic routing.',
        '#37474F',
        '#ECEFF1',
        'IT request submitted! Check your email for ticket updates.',
        [
          {
            id: 'sec_1', title: 'Request Type', description: 'Choose hardware or software.', goToSectionId: 'sec_sw',
            branchRules: [{ id: 'br_hw', match: 'all', conditions: [{ questionId: 'q_kind', operator: 'equals', value: 'Hardware / Gear' }], goToSectionId: 'sec_hw' }],
          },
          { id: 'sec_hw', title: 'Hardware Specification', description: 'Shipping and equipment details.', goToSectionId: SUBMIT_SENTINEL },
          { id: 'sec_sw', title: 'Software & Permissions', description: 'App name and role justification.', goToSectionId: SUBMIT_SENTINEL },
        ],
        [
          { id: 'q_user', sectionId: 'sec_1', type: 'short_text', title: 'Your name', description: '', required: true, shuffleOptions: false },
          { id: 'q_mgr', sectionId: 'sec_1', type: 'short_text', title: 'Approving manager email', description: '', required: true, shuffleOptions: false, validation: { kind: 'email' } },
          { id: 'q_kind', sectionId: 'sec_1', type: 'multiple_choice', title: 'What do you need?', description: '', required: true, shuffleOptions: false, options: [{ id: 'h', label: 'Hardware / Gear', goToSectionId: 'sec_hw' }, { id: 's', label: 'Software License / Access', goToSectionId: 'sec_sw' }] },
          { id: 'q_hw_item', sectionId: 'sec_hw', type: 'dropdown', title: 'Equipment type', description: '', required: true, shuffleOptions: false, options: [{ id: '1', label: 'Laptop' }, { id: '2', label: 'External Monitor' }, { id: '3', label: 'Keyboard / Mouse' }, { id: '4', label: 'Headset' }] },
          { id: 'q_hw_addr', sectionId: 'sec_hw', type: 'paragraph', title: 'Shipping address & reason', description: '', required: true, shuffleOptions: false },
          { id: 'q_sw_name', sectionId: 'sec_sw', type: 'short_text', title: 'Application or repository name', description: '', required: true, shuffleOptions: false },
          { id: 'q_sw_role', sectionId: 'sec_sw', type: 'dropdown', title: 'Access level', description: '', required: true, shuffleOptions: false, options: [{ id: 'v', label: 'Viewer (Read-only)' }, { id: 'e', label: 'Editor' }, { id: 'a', label: 'Admin (Requires justification)' }] },
        ]
      );

    case 'form-meeting-poll':
      return makeBase(
        docId,
        'Pick your open time slots and suggest topics for next week’s cross-team sync.',
        '#7E57C2',
        '#F3E5F5',
        'Vote recorded! Calendar invite will lock once everyone responds.',
        [{ id: 'sec_1', title: 'Availability & Agenda', description: 'Takes under 30 seconds.', goToSectionId: SUBMIT_SENTINEL }],
        [
          { id: 'q_name', sectionId: 'sec_1', type: 'short_text', title: 'Your name', description: '', required: true, shuffleOptions: false },
          { id: 'q_slots', sectionId: 'sec_1', type: 'checkboxes', title: 'Select all slots that work for you', description: '', required: true, shuffleOptions: false, options: [{ id: 't1', label: 'Tue 14:00 UTC' }, { id: 't2', label: 'Wed 15:00 UTC' }, { id: 't3', label: 'Thu 16:00 UTC' }, { id: 't4', label: 'Fri 14:30 UTC' }] },
          { id: 'q_len', sectionId: 'sec_1', type: 'multiple_choice', title: 'Preferred duration', description: '', required: true, shuffleOptions: false, options: [{ id: 'd1', label: '30 minutes' }, { id: 'd2', label: '45 minutes' }, { id: 'd3', label: '60 minutes' }] },
          { id: 'q_topic', sectionId: 'sec_1', type: 'paragraph', title: 'Agenda topic you want on the list', description: '', required: false, shuffleOptions: false },
        ]
      );

    case 'form-security-quiz':
      return makeBase(
        docId,
        'Mandatory security awareness check (40 points). Immediate grading and feedback enabled.',
        '#4527A0',
        '#EDE7F6',
        'Security quiz complete! Review your score and explanations below.',
        [
          { id: 'sec_1', title: 'Part 1: Phishing & Access', description: '20 points.', goToSectionId: 'sec_2' },
          { id: 'sec_2', title: 'Part 2: Data & Export Safety', description: '20 points.', goToSectionId: SUBMIT_SENTINEL },
        ],
        [
          {
            id: 'q_sec_1', sectionId: 'sec_1', type: 'multiple_choice', title: 'Which email cue is the strongest indicator of a phishing attempt?',
            description: '', required: true, shuffleOptions: true,
            options: [{ id: 'a', label: 'An urgent link to a misspelled look-alike domain asking for your password' }, { id: 'b', label: 'A scheduled calendar invite from your manager' }, { id: 'c', label: 'A weekly release note sent from the internal workspace domain' }],
            quiz: { points: 10, correctAnswers: ['An urgent link to a misspelled look-alike domain asking for your password'], feedbackCorrect: 'Correct — always inspect the actual sender and destination URL before entering credentials.', feedbackIncorrect: 'Look-alike domains paired with urgent credential requests are classic phishing signs.' },
          },
          {
            id: 'q_sec_2', sectionId: 'sec_1', type: 'checkboxes', title: 'Which practices follow least-privilege RBAC?',
            description: 'Partial credit enabled.', required: true, shuffleOptions: false,
            options: [{ id: 'a', label: 'Grant Viewer role when someone only needs to read a report' }, { id: 'b', label: 'Revoke access when a contractor finishes a project' }, { id: 'c', label: 'Share one Owner password in team chat' }],
            quiz: { points: 10, correctAnswers: ['Grant Viewer role when someone only needs to read a report', 'Revoke access when a contractor finishes a project'], partialCredit: true, feedbackCorrect: 'Great job enforcing least privilege!', feedbackIncorrect: 'Never share credentials; scope every collaborator to the lowest role needed.' },
          },
          {
            id: 'q_sec_3', sectionId: 'sec_2', type: 'short_text', title: 'Which two-word authentication layer requires a second factor after a password?',
            description: 'Example: two-factor authentication (or acronym MFA)', required: true, shuffleOptions: false,
            quiz: { points: 10, correctAnswers: ['MFA', '2FA', 'two-factor authentication', 'multi-factor authentication'], caseSensitive: false, feedbackCorrect: 'Correct! MFA/2FA blocks most stolen-password takeovers.', feedbackIncorrect: 'Expected: MFA or 2FA (multi-factor authentication).' },
          },
          {
            id: 'q_sec_4', sectionId: 'sec_2', type: 'multiple_choice', title: 'Why does the server strip quiz answer keys from /public form responses?',
            description: '', required: true, shuffleOptions: true,
            options: [{ id: 'a', label: 'So respondents cannot inspect browser network traffic to cheat before submitting' }, { id: 'b', label: 'To disable grading on multiple-choice questions' }, { id: 'c', label: 'To slow down form rendering' }],
            quiz: { points: 10, correctAnswers: ['So respondents cannot inspect browser network traffic to cheat before submitting'], feedbackCorrect: 'Spot on — server-side stripping keeps private grading data secure.', feedbackIncorrect: 'Answer keys must stay server-side until authorized grading occurs.' },
          },
        ],
        { isQuiz: true, releaseMode: 'immediate', defaultQuestionPoints: 10 }
      );

    case 'form-onboarding-quiz':
      return makeBase(
        docId,
        'Quick new-hire knowledge check across Docs, Sheets, Slides, and Forms (40 points).',
        '#673AB7',
        '#F0EBF8',
        'Quiz submitted! Review your results across all four apps below.',
        [
          { id: 'sec_1', title: 'Docs & Sheets', description: '20 points.', goToSectionId: 'sec_2' },
          { id: 'sec_2', title: 'Slides & Forms', description: '20 points.', goToSectionId: SUBMIT_SENTINEL },
        ],
        [
          {
            id: 'q_ob_1', sectionId: 'sec_1', type: 'multiple_choice', title: 'Which page sizes are supported in Workdesk Docs paged mode?',
            description: '', required: true, shuffleOptions: true,
            options: [{ id: 'a', label: 'US Letter and A4' }, { id: 'b', label: 'Tabloid only' }, { id: 'c', label: 'Fixed endless scroll only' }],
            quiz: { points: 10, correctAnswers: ['US Letter and A4'], feedbackCorrect: 'Correct! Toggle between US Letter, A4, and Pageless from the View menu.', feedbackIncorrect: 'Docs supports fixed US Letter, A4, and Pageless views.' },
          },
          {
            id: 'q_ob_2', sectionId: 'sec_1', type: 'short_text', title: 'Which Sheets function sums cells that match a specific condition?',
            description: 'One uppercase function name', required: true, shuffleOptions: false,
            quiz: { points: 10, correctAnswers: ['SUMIF', 'SUMIFS'], caseSensitive: false, feedbackCorrect: 'Yes! SUMIF aggregates values conditionally across ranges.', feedbackIncorrect: 'Expected answer: SUMIF.' },
          },
          {
            id: 'q_ob_3', sectionId: 'sec_2', type: 'multiple_choice', title: 'What aspect ratio is used on every Workdesk Slides canvas?',
            description: '', required: true, shuffleOptions: true,
            options: [{ id: 'a', label: '16:9 widescreen (960×540)' }, { id: 'b', label: '1:1 square' }, { id: 'c', label: '21:9 cinema' }],
            quiz: { points: 10, correctAnswers: ['16:9 widescreen (960×540)'], feedbackCorrect: 'Correct! Slides exports cleanly from the 16:9 canvas to PPTX, SVG, and PDF.', feedbackIncorrect: 'Workdesk Slides uses a crisp 16:9 canvas.' },
          },
          {
            id: 'q_ob_4', sectionId: 'sec_2', type: 'checkboxes', title: 'Which destinations support live or exported Forms responses?',
            description: 'Partial credit enabled.', required: true, shuffleOptions: false,
            options: [{ id: 'a', label: 'Live-linked workspace Sheet' }, { id: 'b', label: 'Formula-safe CSV export' }, { id: 'c', label: 'Public answer-key leak endpoint' }],
            quiz: { points: 10, correctAnswers: ['Live-linked workspace Sheet', 'Formula-safe CSV export'], partialCredit: true, feedbackCorrect: 'Exactly — Forms connects cleanly to Sheets and safe CSV exports.', feedbackIncorrect: 'Select Live-linked workspace Sheet and Formula-safe CSV export.' },
          },
        ],
        { isQuiz: true, releaseMode: 'immediate', defaultQuestionPoints: 10 }
      );

    case 'form-exit-interview':
      return makeBase(
        docId,
        'Thank you for your contributions! Your honest feedback helps us build a stronger workplace.',
        '#455A64',
        '#ECEFF1',
        'Thank you for sharing your reflections. Wishing you all the best in your next chapter.',
        [
          { id: 'sec_1', title: 'Your Experience', description: 'Reflect on your time here.', goToSectionId: 'sec_2' },
          { id: 'sec_2', title: 'Reflections & Handover', description: 'Final thoughts for leadership.', goToSectionId: SUBMIT_SENTINEL },
        ],
        [
          { id: 'q_grid', sectionId: 'sec_1', type: 'mc_grid', title: 'Rate your experience across each area', description: '', required: true, shuffleOptions: false, gridRows: ['Role clarity', 'Growth opportunities', 'Team collaboration', 'Leadership transparency'], gridColumns: ['Dissatisfied', 'Neutral', 'Satisfied', 'Very satisfied'] },
          { id: 'q_reason', sectionId: 'sec_1', type: 'checkboxes', title: 'Primary factors behind your decision', description: '', required: false, shuffleOptions: false, options: [{ id: 'r1', label: 'Career growth' }, { id: 'r2', label: 'Compensation' }, { id: 'r3', label: 'Role scope change' }, { id: 'r4', label: 'Work-life balance' }, { id: 'r5', label: 'Relocation / personal' }] },
          { id: 'q_keep', sectionId: 'sec_2', type: 'paragraph', title: 'What should the team definitely keep doing?', description: '', required: false, shuffleOptions: false },
          { id: 'q_improve', sectionId: 'sec_2', type: 'paragraph', title: 'What should leadership improve over the next 12 months?', description: '', required: false, shuffleOptions: false },
        ]
      );

    default:
      return null;
  }
}
