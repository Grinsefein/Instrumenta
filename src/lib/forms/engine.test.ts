import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SUBMIT_SENTINEL,
  buildFormCsv,
  buildPrefillUrl,
  buildSheetHeadersByColumn,
  buildSheetRowByColumn,
  computeFormSummary,
  createSchemaSnapshot,
  detectBranchingIssues,
  ensureSheetColumnMap,
  evaluateBranchRule,
  getActiveSectionPath,
  gradeFormSubmission,
  isSafeRegexPattern,
  parsePrefillParams,
  pruneStaleAnswers,
  rankFrequentlyMissedQuestions,
  resolveNextSectionId,
  sanitizePublicForm,
  stripPrivateGradingForRespondent,
  validateFormAnswer,
  validateFormSubmission,
} from './engine.ts';
import { buildSeedFormDefinition } from './templates.ts';
import type { FormAnswerValue, FormQuestion, FormResponse } from './types.ts';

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

test('public form strips private quiz answer keys, points, and feedback completely', () => {
  const quiz = buildSeedFormDefinition('quiz-1', 'form-quiz');
  const pub = sanitizePublicForm(quiz, 'Pop Quiz');
  const serialized = JSON.stringify(pub);
  for (const q of pub.questions) {
    assert.equal('quiz' in q, false);
    assert.equal(q.points, undefined);
  }
  // No feedback material anywhere in the public payload. (Correct answers
  // that are also visible option labels legitimately appear as options.)
  for (const q of quiz.questions) {
    if (q.quiz?.feedbackCorrect) assert.ok(!serialized.includes(q.quiz.feedbackCorrect));
    if (q.quiz?.feedbackIncorrect) assert.ok(!serialized.includes(q.quiz.feedbackIncorrect));
  }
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

test('branch change after Back prunes stale answers from orphaned sections', () => {
  const rsvp = buildSeedFormDefinition('form-rsvp-prune', 'form-rsvp');
  // Attend first: sec_details becomes active and gets an answer.
  const attending = {
    q_guest: 'Alex',
    q_attending: 'Yes, I will be there',
    q_guests_count: '3',
  };
  assert.deepEqual(getActiveSectionPath(rsvp, attending), ['sec_1', 'sec_details', 'sec_group']);
  // Go Back, decline instead: sec_details is orphaned and must be pruned.
  const declined = pruneStaleAnswers(rsvp, { ...attending, q_attending: 'Sorry, cannot make it', q_note: 'hi' });
  assert.equal(declined.q_guests_count, undefined);
  assert.equal(declined.q_note, 'hi');
  assert.deepEqual(getActiveSectionPath(rsvp, declined), ['sec_1', 'sec_decline']);
  // Pruned submission validates even though the orphaned section had required fields.
  assert.equal(validateFormSubmission(rsvp, declined).ok, true);
});

test('stable sheet column map survives question reorder and rename', () => {
  const form = buildSeedFormDefinition('sheet-stable', 'form-blank');
  form.questions.push({
    id: 'q_second', sectionId: form.sections[0].id, type: 'short_text', title: 'Second',
    description: '', required: false, shuffleOptions: false,
  });
  const colMap = ensureSheetColumnMap(form);
  const qIds = form.questions.filter((q) => q.type !== 'title_block').map((q) => q.id);
  assert.ok(qIds.length >= 2);
  const firstQ = qIds[0];
  const firstCol = colMap[firstQ];

  // Rename + move the first question to the end.
  const [moved] = form.questions.splice(form.questions.findIndex((q) => q.id === firstQ), 1);
  moved.title = 'Renamed question';
  form.questions.push(moved);
  form.questionSheetColumns = { ...colMap };

  const headers = buildSheetHeadersByColumn(form, ensureSheetColumnMap(form));
  assert.equal(headers[firstCol], 'Renamed question');

  // A brand-new question appends after every existing column.
  form.questions.push({
    id: 'q_brand_new', sectionId: form.sections[0].id, type: 'short_text', title: 'Brand new',
    description: '', required: false, shuffleOptions: false,
  });
  const remapped = ensureSheetColumnMap(form);
  assert.ok(remapped.q_brand_new > Math.max(...Object.values(colMap)));
  assert.equal(remapped[firstQ], firstCol);

  const resp: FormResponse = {
    id: 'r-sheet', formId: form.docId, submittedAt: 1700000000000, schemaVersion: 1,
    schemaSnapshot: createSchemaSnapshot(form),
    answers: { [firstQ]: 'still in my column', q_brand_new: 'appended' },
  };
  const row = buildSheetRowByColumn(form, resp, remapped);
  assert.equal(row[firstCol], 'still in my column');
  assert.equal(row[remapped.q_brand_new], 'appended');
});

test('frequently-missed ranking sorts quiz questions by miss rate', () => {
  const form = buildSeedFormDefinition('missed-rank', 'form-quiz');
  const mkResp = (id: string, overrides: Record<string, string>): FormResponse => {
    const answers: Record<string, FormAnswerValue> = {
      q_quiz_1: 'AVERAGE',
      q_quiz_2: ['GET', 'PATCH'],
      q_quiz_3: 'CSV',
      q_quiz_drop: "Leading apostrophe (')",
      q_quiz_5: 'To merge concurrent and offline edits deterministically without a central transform lock',
      q_quiz_6: 'Ctrl+Enter',
      q_quiz_4: 'Keyboard shortcuts',
      ...overrides,
    };
    return {
      id, formId: form.docId, submittedAt: 1700000000000, schemaVersion: 1,
      schemaSnapshot: createSchemaSnapshot(form),
      answers,
      grading: gradeFormSubmission(form, answers),
    };
  };
  const summary = computeFormSummary(form, [
    mkResp('a', { q_quiz_3: 'WRONG' }),
    mkResp('b', { q_quiz_3: 'WRONG' }),
    mkResp('c', {}),
  ]);
  const ranked = rankFrequentlyMissedQuestions(summary);
  assert.ok(ranked.length > 0);
  assert.equal(ranked[0].questionId, 'q_quiz_3');
  assert.ok(ranked[0].missRate >= ranked[ranked.length - 1].missRate);
});

test('respondent grading strips feedback when the breakdown is hidden', () => {
  const quiz = buildSeedFormDefinition('quiz-fb-strip', 'form-quiz');
  const grading = gradeFormSubmission(quiz, { q_quiz_1: 'WRONG' });
  quiz.settings.showMissedQuestions = false;
  quiz.settings.showCorrectAnswers = false;
  const respondent = stripPrivateGradingForRespondent(quiz, grading);
  assert.ok(respondent);
  for (const item of Object.values(respondent.items)) {
    assert.equal(item.feedback, undefined);
    assert.equal(item.feedbackUrl, undefined);
    assert.equal(item.correctAnswers, undefined);
    assert.equal(item.isCorrect, null);
  }
});

