import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SUBMIT_SENTINEL,
  buildFormCsv,
  buildPrefillUrl,
  computeFormSummary,
  createSchemaSnapshot,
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
    q_quiz_4: 'Keyboard shortcuts',
  });
  assert.equal(grading.totalEarned, 25);
  assert.equal(grading.totalPossible, 30);
  assert.equal(grading.items.q_quiz_1.isCorrect, true);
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
