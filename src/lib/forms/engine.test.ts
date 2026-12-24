import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SUBMIT_SENTINEL,
  buildFormCsv,
  buildPrefillUrl,
  computeFormSummary,
  createSchemaSnapshot,
  detectBranchingIssues,
  evaluateBranchRule,
  gradeFormSubmission,
  isSafeRegexPattern,
  parsePrefillParams,
  resolveNextSectionId,
  sanitizePublicForm,
  stripPrivateGradingForRespondent,
  validateFormAnswer,
  validateFormSubmission,
} from './engine.ts';
import { buildSeedFormDefinition } from './templates.ts';
import type { FormQuestion, FormResponse } from './types.ts';

test('isSafeRegexPattern allows safe patterns and rejects ReDoS risks', () => {
  assert.equal(isSafeRegexPattern('^[A-Z]{2}-\\d{4}$').safe, true);
  assert.equal(isSafeRegexPattern('(a+)+$').safe, false);
  assert.equal(isSafeRegexPattern('(\\w+)*').safe, false);
  assert.equal(isSafeRegexPattern('(a)\\1').safe, false);
  assert.equal(isSafeRegexPattern('a'.repeat(125)).safe, false);
  assert.equal(isSafeRegexPattern('[unclosed').safe, false);
});

test('validateFormAnswer validates email, url, integer bounds, regex, and checkbox counts', () => {
  const emailQ: FormQuestion = {
    id: 'e', sectionId: 's1', type: 'short_text', title: 'Email', description: '', required: true, shuffleOptions: false,
    validation: { kind: 'email' },
  };
  assert.equal(validateFormAnswer(emailQ, 'not-an-email').ok, false);
  assert.equal(validateFormAnswer(emailQ, 'maya@workdesk.app').ok, true);

  const urlQ: FormQuestion = {
    id: 'u', sectionId: 's1', type: 'short_text', title: 'Site', description: '', required: false, shuffleOptions: false,
    validation: { kind: 'url' },
  };
  assert.equal(validateFormAnswer(urlQ, 'javascript:alert(1)').ok, false);
  assert.equal(validateFormAnswer(urlQ, 'https://example.com').ok, true);

  const intQ: FormQuestion = {
    id: 'n', sectionId: 's1', type: 'short_text', title: 'Guests', description: '', required: true, shuffleOptions: false,
    validation: { kind: 'integer', min: 1, max: 5 },
  };
  assert.equal(validateFormAnswer(intQ, '3.5').ok, false);
  assert.equal(validateFormAnswer(intQ, '8').ok, false);
  assert.equal(validateFormAnswer(intQ, '4').ok, true);

  const cbQ: FormQuestion = {
    id: 'c', sectionId: 's1', type: 'checkboxes', title: 'Pick', description: '', required: true, shuffleOptions: false,
    options: [{ id: '1', label: 'A' }, { id: '2', label: 'B' }, { id: '3', label: 'C' }],
    validation: { kind: 'checkbox_count', min: 2, max: 2 },
  };
  assert.equal(validateFormAnswer(cbQ, ['A']).ok, false);
  assert.equal(validateFormAnswer(cbQ, ['A', 'B']).ok, true);
  assert.equal(validateFormAnswer(cbQ, ['A', 'B', 'C']).ok, false);
  assert.equal(validateFormAnswer(cbQ, ['INVALID']).ok, false);
});

test('branching resolution skips unvisited required sections cleanly', () => {
  const rsvp = buildSeedFormDefinition('form-rsvp-1', 'form-rsvp');
  const nextYes = resolveNextSectionId(rsvp, 'sec_1', { q_attending: 'Yes, I will be there' });
  const nextNo = resolveNextSectionId(rsvp, 'sec_1', { q_attending: 'Sorry, cannot make it' });
  assert.equal(nextYes, 'sec_details');
  assert.equal(nextNo, 'sec_decline');

  // Declining should NOT fail required q_guests_count inside sec_details
  const declSubmit = validateFormSubmission(rsvp, {
    q_guest: 'Alex',
    q_attending: 'Sorry, cannot make it',
    q_note: 'Send slides please',
  });
  assert.equal(declSubmit.ok, true);

  // Attending SHOULD fail when required q_guests_count is missing
  const yesMissing = validateFormSubmission(rsvp, {
    q_guest: 'Alex',
    q_attending: 'Yes, I will be there',
  });
  assert.equal(yesMissing.ok, false);
  assert.ok(yesMissing.errors.q_guests_count);

  const endAfterDecline = resolveNextSectionId(rsvp, 'sec_decline', {});
  assert.equal(endAfterDecline, SUBMIT_SENTINEL);
});

test('public form strips private quiz answer keys and feedback', () => {
  const quiz = buildSeedFormDefinition('quiz-1', 'form-quiz');
  const pub = sanitizePublicForm(quiz, 'Pop Quiz');
  for (const q of pub.questions) {
    assert.equal('quiz' in q, false);
  }
  assert.equal(pub.questions[0].points, 10);
});

test('quiz auto-grading scores objective answers and keeps paragraph manual', () => {
  const quiz = buildSeedFormDefinition('quiz-2', 'form-quiz');
  const grading = gradeFormSubmission(quiz, {
    q_quiz_1: 'AVERAGE',
    q_quiz_2: ['GET', 'PATCH'],
    q_quiz_3: 'csv',
    q_quiz_drop: "Leading apostrophe (')",
    q_quiz_5: 'To merge concurrent and offline edits deterministically without a central transform lock',
    q_quiz_6: 'ctrl+enter',
    q_quiz_4: 'Keyboard shortcuts',
  });
  assert.equal(grading.totalEarned, 45);
  assert.equal(grading.totalPossible, 50);
  assert.equal(grading.items.q_quiz_1.isCorrect, true);
  assert.equal(grading.items.q_quiz_drop.isCorrect, true);
  assert.equal(grading.items.q_quiz_5.isCorrect, true);
  assert.equal(grading.items.q_quiz_6.isCorrect, true);
  assert.equal(grading.items.q_quiz_4.isCorrect, null);

  // Hide correct answers when disabled
  quiz.settings.showCorrectAnswers = false;
  const respondent = stripPrivateGradingForRespondent(quiz, grading);
  assert.ok(respondent);
  assert.equal(respondent.items.q_quiz_1.correctAnswers, undefined);
});

test('summary retains archived snapshot questions and CSV neutralizes formula injection', () => {
  const form = buildSeedFormDefinition('f-sum', 'form-blank');
  const oldResp: FormResponse = {
    id: 'r1',
    formId: form.docId,
    submittedAt: 1700000000000,
    schemaVersion: 1,
    schemaSnapshot: [
      ...createSchemaSnapshot(form),
      { id: 'q_old', title: 'Legacy field', type: 'short_text' },
    ],
    answers: { q_initial: 'Option 1', q_old: '=SUM(1,2)' },
  };
  const summary = computeFormSummary(form, [oldResp]);
  assert.equal(summary.responseCount, 1);
  assert.ok(summary.questions.some((q) => q.questionId === 'q_old' && q.title.includes('(archived)')));

  form.questions.push({
    id: 'q_txt', sectionId: 'sec_1', type: 'short_text', title: 'Formula test', description: '', required: false, shuffleOptions: false,
  });
  const csv = buildFormCsv(form, [
    { ...oldResp, answers: { q_initial: 'Option 1', q_txt: '=HYPERLINK("bad")' } },
  ]);
  assert.ok(csv.includes(`"'=HYPERLINK(""bad"")"`));
});

test('prefill URL round-trips string, array, and grid values', () => {
  const url = buildPrefillUrl('https://workdesk.app', 'form-1', {
    name: 'Sam',
    tags: ['A', 'B'],
    grid: { Docs: 'Great' },
  });
  const qs = url.split('?')[1] ?? '';
  const parsed = parsePrefillParams(`?${qs}`);
  assert.equal(parsed.name, 'Sam');
  assert.deepEqual(parsed.tags, ['A', 'B']);
  assert.deepEqual(parsed.grid, { Docs: 'Great' });
});

test('advanced AND/OR branching rules override option routes and detect cycles/unreachable sections', () => {
  const form = buildSeedFormDefinition('branch-adv', 'form-blank');
  form.sections = [
    {
      id: 's1',
      title: 'Start',
      description: '',
      branchRules: [
        {
          id: 'r_vip',
          match: 'all',
          conditions: [
            { questionId: 'q_role', operator: 'equals', value: 'Enterprise' },
            { questionId: 'q_score', operator: 'greater_than', value: '7' },
          ],
          goToSectionId: 's_vip',
        },
        {
          id: 'r_any',
          match: 'any',
          conditions: [
            { questionId: 'q_tags', operator: 'includes_all', values: ['Security', 'SSO'] },
            { questionId: 'q_note', operator: 'contains', value: 'urgent' },
          ],
          goToSectionId: SUBMIT_SENTINEL,
        },
      ],
    },
    { id: 's_std', title: 'Standard', description: '', goToSectionId: SUBMIT_SENTINEL },
    { id: 's_vip', title: 'VIP', description: '', goToSectionId: SUBMIT_SENTINEL },
    { id: 's_orphan', title: 'Orphan', description: '' },
  ];
  form.questions = [
    { id: 'q_role', sectionId: 's1', type: 'multiple_choice', title: 'Role', description: '', required: false, shuffleOptions: false, options: [{ id: 'o1', label: 'Enterprise' }, { id: 'o2', label: 'Personal' }] },
    { id: 'q_score', sectionId: 's1', type: 'linear_scale', title: 'Score', description: '', required: false, shuffleOptions: false, scaleMin: 1, scaleMax: 10 },
    { id: 'q_tags', sectionId: 's1', type: 'checkboxes', title: 'Tags', description: '', required: false, shuffleOptions: false, options: [{ id: 't1', label: 'Security' }, { id: 't2', label: 'SSO' }] },
    { id: 'q_note', sectionId: 's1', type: 'short_text', title: 'Note', description: '', required: false, shuffleOptions: false },
  ];

  // AND rule matches
  assert.equal(resolveNextSectionId(form, 's1', { q_role: 'Enterprise', q_score: '9' }), 's_vip');
  // AND rule fails on score, falls through to next sequential section
  assert.equal(resolveNextSectionId(form, 's1', { q_role: 'Enterprise', q_score: '5' }), 's_std');
  // OR rule matches via contains
  assert.equal(resolveNextSectionId(form, 's1', { q_note: 'Need URGENT help' }), SUBMIT_SENTINEL);
  // OR rule matches via includes_all
  assert.equal(
    evaluateBranchRule(form.sections[0].branchRules![1], { q_tags: ['Security', 'SSO'] }),
    true,
  );
  assert.equal(
    evaluateBranchRule(form.sections[0].branchRules![1], { q_tags: ['Security'] }),
    false,
  );

  // Detect orphan unreachable section
  const issues = detectBranchingIssues(form);
  assert.ok(issues.some((i) => i.kind === 'unreachable' && i.sectionId === 's_orphan'));

  // Detect cycle when s_vip jumps back to s1
  form.sections[2].goToSectionId = 's1';
  const cycleIssues = detectBranchingIssues(form);
  assert.ok(cycleIssues.some((i) => i.kind === 'cycle'));
});

test('branch-aware quiz grading supports partial credit, case sensitivity, and showPointValues=false', () => {
  const form = buildSeedFormDefinition('quiz-adv', 'form-blank');
  form.settings.isQuiz = true;
  form.settings.releaseMode = 'immediate';
  form.settings.showPointValues = true;
  form.sections = [
    { id: 's1', title: 'Core', description: '' },
    { id: 's2', title: 'Skipped Bonus', description: '' },
  ];
  form.sections[0].goToSectionId = SUBMIT_SENTINEL;
  form.questions = [
    {
      id: 'q_cb',
      sectionId: 's1',
      type: 'checkboxes',
      title: 'Pick A and B',
      description: '',
      required: false,
      shuffleOptions: false,
      options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }],
      quiz: { points: 10, correctAnswers: ['A', 'B'], partialCredit: true, feedbackIncorrect: 'Review A and B' },
    },
    {
      id: 'q_cs',
      sectionId: 's1',
      type: 'short_text',
      title: 'Exact code',
      description: '',
      required: false,
      shuffleOptions: false,
      quiz: { points: 5, correctAnswers: ['AbC'], caseSensitive: true },
    },
    {
      id: 'q_skip',
      sectionId: 's2',
      type: 'short_text',
      title: 'Unvisited bonus',
      description: '',
      required: false,
      shuffleOptions: false,
      quiz: { points: 20, correctAnswers: ['yes'] },
    },
  ];

  const grading = gradeFormSubmission(form, { q_cb: ['A'], q_cs: 'abc' });
  // Only reachable s1 counted (10 + 5 = 15, NOT 35!)
  assert.equal(grading.totalPossible, 15);
  assert.equal(grading.items.q_skip, undefined);
  // Partial credit: 1 hit / 2 expected = 5 pts
  assert.equal(grading.items.q_cb.earnedPoints, 5);
  assert.equal(grading.items.q_cb.feedback, 'Review A and B');
  // Case sensitive mismatch = 0 pts
  assert.equal(grading.items.q_cs.isCorrect, false);
  assert.equal(grading.totalEarned, 5);

  // Hiding point values strips totals too
  form.settings.showPointValues = false;
  const hidden = stripPrivateGradingForRespondent(form, grading);
  assert.ok(hidden);
  assert.equal(hidden.totalEarned, 0);
  assert.equal(hidden.totalPossible, 0);
  assert.equal(hidden.showPointValues, false);
});

import {
  buildEmbedIframeHtml,
  deriveBackgroundTints,
  sanitizeMediaSrc,
  toSafeVideoEmbedUrl,
} from './themeUtils.ts';
import { computeClosedReason } from './engine.ts';

test('themeUtils sanitizes media URLs, video embeds, embed HTML, and computes 4 background tints', () => {
  assert.equal(sanitizeMediaSrc('javascript:alert(1)'), null);
  assert.equal(sanitizeMediaSrc('data:image/svg+xml;base64,PHN2Zz4='), null);
  assert.ok(sanitizeMediaSrc('data:image/png;base64,iVBORw0KGgo='));
  assert.equal(sanitizeMediaSrc('https://cdn.example.com/banner.jpg'), 'https://cdn.example.com/banner.jpg');

  assert.equal(toSafeVideoEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'https://www.youtube.com/embed/dQw4w9WgXcQ');
  assert.equal(toSafeVideoEmbedUrl('https://vimeo.com/12345678'), 'https://player.vimeo.com/video/12345678');
  assert.equal(toSafeVideoEmbedUrl('https://evil.example.com/embed/abc'), null);

  const iframe = buildEmbedIframeHtml('https://app.test/f/abc', 700, 900, 'My "Form" <script>');
  assert.ok(iframe.includes('src="https://app.test/f/abc"'));
  assert.ok(iframe.includes('width="700" height="900"'));
  assert.ok(!iframe.includes('<script>'));
  assert.ok(iframe.includes('&quot;Form&quot; &lt;script&gt;'));

  const tints = deriveBackgroundTints('#673AB7');
  assert.equal(tints.length, 4);
  for (const t of tints) assert.match(t.value, /^#[0-9A-F]{6}$/);
});

test('rating, file_upload, allowOther, grid limitOnePerColumn, text_contains, and computeClosedReason', () => {
  const ratingQ: FormQuestion = {
    id: 'r', sectionId: 's1', type: 'rating', title: 'Rate', description: '', required: true, shuffleOptions: false,
    ratingIcon: 'star', ratingMax: 5,
  };
  assert.equal(validateFormAnswer(ratingQ, '6').ok, false);
  assert.equal(validateFormAnswer(ratingQ, '4').ok, true);

  const otherQ: FormQuestion = {
    id: 'o', sectionId: 's1', type: 'multiple_choice', title: 'Choice', description: '', required: true, shuffleOptions: false,
    options: [{ id: '1', label: 'Red' }], allowOther: true,
  };
  assert.equal(validateFormAnswer(otherQ, 'Violet').ok, true);

  const fileQ: FormQuestion = {
    id: 'f', sectionId: 's1', type: 'file_upload', title: 'Upload', description: '', required: true, shuffleOptions: false,
    fileUpload: { allowedTypes: ['pdf'], maxFiles: 1, maxSizeMb: 10 },
  };
  assert.equal(validateFormAnswer(fileQ, '').ok, false);
  assert.equal(validateFormAnswer(fileQ, 'proposal.pdf (240 KB)').ok, true);

  const gridQ: FormQuestion = {
    id: 'g', sectionId: 's1', type: 'mc_grid', title: 'Rank', description: '', required: true, shuffleOptions: false,
    gridRows: ['R1', 'R2'], gridColumns: ['C1', 'C2'], limitOnePerColumn: true, requireResponsePerRow: true,
  };
  assert.equal(validateFormAnswer(gridQ, { R1: 'C1', R2: 'C1' }).ok, false);
  assert.equal(validateFormAnswer(gridQ, { R1: 'C1', R2: 'C2' }).ok, true);

  const txtQ: FormQuestion = {
    id: 't', sectionId: 's1', type: 'short_text', title: 'Code', description: '', required: true, shuffleOptions: false,
    validation: { kind: 'text_contains', pattern: 'INV-' },
  };
  assert.equal(validateFormAnswer(txtQ, 'ABC-123').ok, false);
  assert.equal(validateFormAnswer(txtQ, 'INV-123').ok, true);

  const form = buildSeedFormDefinition('close-test', 'form-blank');
  assert.equal(computeClosedReason(form, 0).closedReason, null);
  form.settings.maxResponses = 2;
  assert.equal(computeClosedReason(form, 2).closedReason, 'max_responses');
  form.settings.maxResponses = null;
  form.settings.closeAt = Date.now() - 1000;
  assert.equal(computeClosedReason(form, 0).closedReason, 'deadline');
  form.settings.closeAt = null;
  form.settings.acceptingResponses = false;
  assert.equal(computeClosedReason(form, 0).closedReason, 'manual');

  const prefill = buildPrefillUrl('https://workdesk.app', 'f1', { q1: 'Hello' }, 'my-slug');
  assert.ok(prefill.includes('/f/my-slug?'));
  assert.ok(prefill.includes('entry.q1=Hello'));
  assert.deepEqual(parsePrefillParams(`?${prefill.split('?')[1]}`), { q1: 'Hello' });
});

