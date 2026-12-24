import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type http from 'node:http';
import { createApp } from '../src/app.ts';
import { WorkspaceStore } from '../src/store.ts';

function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'workdesk-forms-test-'));
  const store = new WorkspaceStore({
    dataDir: tmpDir,
    storePath: path.join(tmpDir, 'store.json'),
  });
  const instance = createApp({
    dbPath: path.join(tmpDir, 'test.sqlite'),
    store,
    jwtSecret: 'test-secret-forms-12345678901234567890',
    allowRegistration: true,
    tokenTtlDays: 7,
  });
  return new Promise<{
    baseUrl: string;
    close: () => Promise<void>;
    store: WorkspaceStore;
  }>((resolve) => {
    const server: http.Server = instance.app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        store,
        close: async () => {
          await new Promise<void>((r) => server.close(() => r()));
          instance.db.close();
          fs.rmSync(tmpDir, { recursive: true, force: true });
        },
      });
    });
  });
}

test('Forms end-to-end API: create, strip public keys, submit, limit-1, grade, CSV, and live Sheets sync', async () => {
  const srv = await startTestServer();
  try {
    const ownerEmail = 'form-owner@demo.local';
    const ownerQs = `?userEmail=${encodeURIComponent(ownerEmail)}`;

    // 1. Create a quiz form from template
    const createRes = await fetch(`${srv.baseUrl}/api/docs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'form',
        title: 'Unit Quiz',
        templateId: 'form-quiz',
        ownerEmail,
      }),
    });
    assert.equal(createRes.status, 201);
    const { doc } = await createRes.json();
    assert.equal(doc.kind, 'form');

    // 2. Public schema never leaks answer keys
    const pubRes = await fetch(`${srv.baseUrl}/api/forms/${doc.id}/public`);
    assert.equal(pubRes.status, 200);
    const { form: pubForm } = await pubRes.json();
    assert.equal(pubForm.title, 'Unit Quiz');
    for (const q of pubForm.questions) {
      assert.equal('quiz' in q, false);
    }

    // 3. Reject invalid/missing required answers
    const badSubmit = await fetch(`${srv.baseUrl}/api/forms/${doc.id}/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: { q_quiz_1: 'NOT_A_CHOICE' } }),
    });
    assert.equal(badSubmit.status, 400);
    const badBody = await badSubmit.json();
    assert.ok(badBody.fieldErrors.q_quiz_1);

    // 4. Submit valid response and receive auto-graded score
    const goodSubmit = await fetch(`${srv.baseUrl}/api/forms/${doc.id}/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Form-Respondent-Token': 'respondent_tok_001' },
      body: JSON.stringify({
        answers: {
          q_quiz_1: 'AVERAGE',
          q_quiz_2: ['GET', 'PATCH'],
          q_quiz_3: 'CSV',
          q_quiz_drop: "Leading apostrophe (')",
          q_quiz_5: 'To merge concurrent and offline edits deterministically without a central transform lock',
          q_quiz_6: 'Ctrl+Enter',
          q_quiz_4: '=1+1 formula text',
        },
      }),
    });
    assert.equal(goodSubmit.status, 201);
    const submitted = await goodSubmit.json();
    assert.equal(submitted.grading.totalEarned, 45);
    assert.equal(submitted.grading.totalPossible, 50);

    // 5. Link to a live workspace Sheet
    const linkRes = await fetch(`${srv.baseUrl}/api/forms/${doc.id}/link-sheet${ownerQs}`, {
      method: 'POST',
    });
    assert.equal(linkRes.status, 201);
    const { sheetId, created } = await linkRes.json();
    assert.equal(created, true);
    assert.ok(sheetId);

    // 6. Export formula-safe CSV
    const csvRes = await fetch(`${srv.baseUrl}/api/forms/${doc.id}/export/csv${ownerQs}`);
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type') ?? '', /text\/csv/);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes("'=1+1 formula text"));

    // 7. Manual grade update on paragraph question
    const gradeRes = await fetch(
      `${srv.baseUrl}/api/forms/${doc.id}/responses/${submitted.responseId}/grade${ownerQs}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId: 'q_quiz_4', earnedPoints: 5 }),
      },
    );
    assert.equal(gradeRes.status, 200);
    const graded = await gradeRes.json();
    assert.equal(graded.response.grading.totalEarned, 50);

    // 8. Delete response cleans up list
    const delRes = await fetch(
      `${srv.baseUrl}/api/forms/${doc.id}/responses/${submitted.responseId}${ownerQs}`,
      { method: 'DELETE' },
    );
    assert.equal(delRes.status, 200);
    const listRes = await fetch(`${srv.baseUrl}/api/forms/${doc.id}/responses${ownerQs}`);
    const listBody = await listRes.json();
    assert.equal(listBody.responses.length, 0);

    // 9. Enforce limitOneResponse
    const formGet = await fetch(`${srv.baseUrl}/api/forms/${doc.id}${ownerQs}`);
    const { form: fullForm } = await formGet.json();
    const putRes = await fetch(`${srv.baseUrl}/api/forms/${doc.id}${ownerQs}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...fullForm,
        settings: { ...fullForm.settings, limitOneResponse: true },
      }),
    });
    assert.equal(putRes.status, 200);

    const first = await fetch(`${srv.baseUrl}/api/forms/${doc.id}/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Form-Respondent-Token': 'unique_tok_999' },
      body: JSON.stringify({
        answers: {
          q_quiz_1: 'AVERAGE',
          q_quiz_2: ['GET', 'PATCH'],
          q_quiz_3: 'CSV',
          q_quiz_drop: "Leading apostrophe (')",
          q_quiz_5: 'To merge concurrent and offline edits deterministically without a central transform lock',
          q_quiz_6: 'Ctrl+Enter',
        },
      }),
    });
    assert.equal(first.status, 201);

    const second = await fetch(`${srv.baseUrl}/api/forms/${doc.id}/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Form-Respondent-Token': 'unique_tok_999' },
      body: JSON.stringify({
        answers: {
          q_quiz_1: 'AVERAGE',
          q_quiz_2: ['GET', 'PATCH'],
          q_quiz_3: 'CSV',
          q_quiz_drop: "Leading apostrophe (')",
          q_quiz_5: 'To merge concurrent and offline edits deterministically without a central transform lock',
          q_quiz_6: 'Ctrl+Enter',
        },
      }),
    });
    assert.equal(second.status, 409);
  } finally {
    await srv.close();
  }
});

test('Forms enterprise parity: dual-plane snapshot isolation, short slug, close limits, restricted responders, and importable list', async () => {
  const srv = await startTestServer();
  try {
    const ownerEmail = 'publisher@demo.local';
    const ownerQs = `?userEmail=${encodeURIComponent(ownerEmail)}`;

    // Create two forms
    const c1 = await fetch(`${srv.baseUrl}/api/docs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'form', title: 'Live Survey', templateId: 'form-blank', ownerEmail }),
    });
    const { doc: f1 } = await c1.json();

    const c2 = await fetch(`${srv.baseUrl}/api/docs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'form', title: 'Question Bank', templateId: 'form-blank', ownerEmail }),
    });
    const { doc: f2 } = await c2.json();

    // Publish f1 v1
    const pub1 = await fetch(`${srv.baseUrl}/api/forms/${f1.id}/publish${ownerQs}`, { method: 'POST' });
    assert.equal(pub1.status, 201);
    const pub1Data = await pub1.json();
    assert.equal(pub1Data.snapshot.version, 1);
    const slug = pub1Data.snapshot.shortSlug;
    assert.ok(slug);

    // Edit draft description without republishing — live respondents must still see v1!
    const get1 = await fetch(`${srv.baseUrl}/api/forms/${f1.id}${ownerQs}`);
    const { form: liveDraft } = await get1.json();
    const origDesc = liveDraft.description;
    await fetch(`${srv.baseUrl}/api/forms/${f1.id}${ownerQs}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...liveDraft, description: 'HALF TYPED DRAFT EDIT' }),
    });

    const slugRes = await fetch(`${srv.baseUrl}/api/forms/slug/${slug}/public`);
    assert.equal(slugRes.status, 200);
    const { form: servedV1 } = await slugRes.json();
    assert.equal(servedV1.description, origDesc);
    assert.equal(servedV1.publishedVersion, 1);

    // Publish v2 — now edit appears on /f/:slug
    const pub2 = await fetch(`${srv.baseUrl}/api/forms/${f1.id}/publish${ownerQs}`, { method: 'POST' });
    assert.equal(pub2.status, 201);
    const { form: servedV2 } = await (await fetch(`${srv.baseUrl}/api/forms/slug/${slug}/public`)).json();
    assert.equal(servedV2.description, 'HALF TYPED DRAFT EDIT');
    assert.equal(servedV2.publishedVersion, 2);

    // Editor GET must return the newest snapshot (v2), not v1
    const getAfterV2 = await (await fetch(`${srv.baseUrl}/api/forms/${f1.id}${ownerQs}`)).json();
    assert.equal(getAfterV2.latestSnapshot.version, 2);
    assert.equal(getAfterV2.versionsCount, 2);
    assert.equal(getAfterV2.hasUnpublishedChanges, false);

    // Unpublish blocks public submissions
    const unpub = await fetch(`${srv.baseUrl}/api/forms/${f1.id}/unpublish${ownerQs}`, { method: 'POST' });
    assert.equal(unpub.status, 200);
    const closedPub = await (await fetch(`${srv.baseUrl}/api/forms/slug/${slug}/public`)).json();
    assert.equal(closedPub.form.closedReason, 'unpublished');
    const rejectedSubmit = await fetch(`${srv.baseUrl}/api/forms/${f1.id}/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: {} }),
    });
    assert.equal(rejectedSubmit.status, 403);

    // Re-publish with maxResponses=1 and custom closedMessage
    await fetch(`${srv.baseUrl}/api/forms/${f1.id}/publish${ownerQs}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        settings: { ...liveDraft.settings, acceptingResponses: true, maxResponses: 1, closedMessage: 'All seats filled!' },
      }),
    });
    const okSub = await fetch(`${srv.baseUrl}/api/forms/${f1.id}/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: { q_initial: 'Option 1' } }),
    });
    assert.equal(okSub.status, 201);
    const cappedSub = await fetch(`${srv.baseUrl}/api/forms/${f1.id}/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: { q_initial: 'Option 1' } }),
    });
    assert.equal(cappedSub.status, 403);
    const cappedBody = await cappedSub.json();
    assert.equal(cappedBody.error, 'All seats filled!');

    // Restricted responder access denies non-listed anonymous callers
    const restrictRes = await fetch(`${srv.baseUrl}/api/forms/${f1.id}/responder-access${ownerQs}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ responderAccess: 'restricted', allowedResponders: ['vip@company.com'] }),
    });
    assert.equal(restrictRes.status, 200);
    const anonGet = await fetch(`${srv.baseUrl}/api/forms/${f1.id}/public?userEmail=stranger@evil.com`);
    assert.equal(anonGet.status, 403);

    // Importable forms lists Question Bank when excluding f1
    const impRes = await fetch(`${srv.baseUrl}/api/forms/importable${ownerQs}&exclude=${f1.id}`);
    assert.equal(impRes.status, 200);
    const impBody = await impRes.json();
    assert.ok(impBody.forms.some((item: { id: string }) => item.id === f2.id));
    assert.ok(!impBody.forms.some((item: { id: string }) => item.id === f1.id));
  } finally {
    await srv.close();
  }
});

test('Forms hardening: zero-leak public schema, manual release notification, and edit-after-submit upsert', async () => {
  const srv = await startTestServer();
  try {
    const ownerEmail = 'hardening-owner@demo.local';
    const ownerQs = `?userEmail=${encodeURIComponent(ownerEmail)}`;
    const createRes = await fetch(`${srv.baseUrl}/api/docs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'form', title: 'Hardened Quiz', templateId: 'form-quiz', ownerEmail }),
    });
    const { doc } = await createRes.json();

    const { form: full } = await (await fetch(`${srv.baseUrl}/api/forms/${doc.id}${ownerQs}`)).json();
    const putRes = await fetch(`${srv.baseUrl}/api/forms/${doc.id}${ownerQs}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...full,
        settings: {
          ...full.settings,
          releaseMode: 'manual',
          collectEmail: true,
          limitOneResponse: true,
          allowResponseEdit: true,
          disableAutosave: true,
        },
      }),
    });
    assert.equal(putRes.status, 200);
    const savedSettings = (await putRes.json()).form.settings;
    assert.equal(savedSettings.disableAutosave, true);

    // Public payload must contain no points, quiz keys, or feedback text.
    const pubRes = await fetch(`${srv.baseUrl}/api/forms/${doc.id}/public`);
    const pubText = await pubRes.text();
    const pubForm = JSON.parse(pubText).form;
    assert.equal(pubForm.settings.disableAutosave, true);
    for (const q of pubForm.questions) {
      assert.equal('quiz' in q, false);
      assert.equal(q.points, undefined);
    }
    assert.ok(!pubText.includes('feedbackCorrect'));
    assert.ok(!pubText.includes('feedbackIncorrect'));
    assert.ok(!pubText.includes('"correctAnswers"'));
    for (const q of full.questions) {
      if (q.quiz?.feedbackCorrect) assert.ok(!pubText.includes(q.quiz.feedbackCorrect));
      if (q.quiz?.feedbackIncorrect) assert.ok(!pubText.includes(q.quiz.feedbackIncorrect));
    }

    const answers = {
      q_quiz_1: 'AVERAGE',
      q_quiz_2: ['GET', 'PATCH'],
      q_quiz_3: 'CSV',
      q_quiz_drop: "Leading apostrophe (')",
      q_quiz_5: 'To merge concurrent and offline edits deterministically without a central transform lock',
      q_quiz_6: 'Ctrl+Enter',
      q_quiz_4: '=1+1 formula text',
    };
    const submit = (ans: Record<string, unknown>) =>
      fetch(`${srv.baseUrl}/api/forms/${doc.id}/responses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Form-Respondent-Token': 'hardened_tok_1' },
        body: JSON.stringify({ respondentEmail: 'student@demo.local', answers: ans }),
      });

    // Manual release mode: no grading breakdown returned to the respondent.
    const first = await submit(answers);
    assert.equal(first.status, 201);
    const firstBody = await first.json();
    assert.equal(firstBody.grading, null);

    // Edit-after-submit: repeat POST updates the same response in place.
    const second = await submit({ ...answers, q_quiz_3: 'JSON' });
    assert.equal(second.status, 200);
    const secondBody = await second.json();
    assert.equal(secondBody.edited, true);
    assert.equal(secondBody.responseId, firstBody.responseId);

    const list1 = await (await fetch(`${srv.baseUrl}/api/forms/${doc.id}/responses${ownerQs}`)).json();
    assert.equal(list1.responses.length, 1);
    assert.equal(srv.store.listNotifications('student@demo.local').notifications.length, 0);

    // Unauthenticated POST claiming victim's email without token cannot edit-takeover.
    const takeoverAttempt = await fetch(`${srv.baseUrl}/api/forms/${doc.id}/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ respondentEmail: 'student@demo.local', answers: { ...answers, q_quiz_3: 'HACKED' } }),
    });
    assert.equal(takeoverAttempt.status, 409);

    // Individual grade release notifies the respondent exactly once.
    const releaseRes = await fetch(
      `${srv.baseUrl}/api/forms/${doc.id}/responses/${firstBody.responseId}/release${ownerQs}`,
      { method: 'POST' },
    );
    assert.equal(releaseRes.status, 200);
    assert.equal((await releaseRes.json()).notified, true);
    const notifs = srv.store.listNotifications('student@demo.local').notifications;
    assert.equal(notifs.length, 1);
    assert.equal(notifs[0].type, 'grade_released');
    const releaseAgain = await fetch(
      `${srv.baseUrl}/api/forms/${doc.id}/responses/${firstBody.responseId}/release${ownerQs}`,
      { method: 'POST' },
    );
    assert.equal((await releaseAgain.json()).notified, false);
    assert.equal(srv.store.listNotifications('student@demo.local').notifications.length, 1);

    // Closing the form blocks PATCH edits too (not only POST).
    await fetch(`${srv.baseUrl}/api/forms/${doc.id}${ownerQs}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...full,
        settings: { ...savedSettings, acceptingResponses: false },
      }),
    });
    const closedPatch = await fetch(`${srv.baseUrl}/api/forms/${doc.id}/responses/${firstBody.responseId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Form-Respondent-Token': 'hardened_tok_1' },
      body: JSON.stringify({ answers }),
    });
    assert.equal(closedPatch.status, 403);
  } finally {
    await srv.close();
  }
});

test('Forms hardening: maxResponses is enforced atomically under concurrent submits', async () => {
  const srv = await startTestServer();
  try {
    const ownerEmail = 'capped-owner@demo.local';
    const ownerQs = `?userEmail=${encodeURIComponent(ownerEmail)}`;
    const createRes = await fetch(`${srv.baseUrl}/api/docs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'form', title: 'Capped', templateId: 'form-blank', ownerEmail }),
    });
    const { doc } = await createRes.json();
    const { form: full } = await (await fetch(`${srv.baseUrl}/api/forms/${doc.id}${ownerQs}`)).json();
    await fetch(`${srv.baseUrl}/api/forms/${doc.id}${ownerQs}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...full,
        settings: { ...full.settings, acceptingResponses: true, maxResponses: 3 },
      }),
    });

    const attempts = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        fetch(`${srv.baseUrl}/api/forms/${doc.id}/responses`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Form-Respondent-Token': `cap_tok_${i}` },
          body: JSON.stringify({ answers: { q_initial: 'Option 1' } }),
        }).then(async (r) => r.status),
      ),
    );
    assert.equal(attempts.filter((s) => s === 201).length, 3);
    assert.equal(attempts.filter((s) => s === 403).length, 7);
    const list = await (await fetch(`${srv.baseUrl}/api/forms/${doc.id}/responses${ownerQs}`)).json();
    assert.equal(list.responses.length, 3);
  } finally {
    await srv.close();
  }
});

test('Forms hardening: private uploads sniff magic bytes, bind to submissions, and download as attachment', async () => {
  const srv = await startTestServer();
  try {
    const ownerEmail = 'upload-owner@demo.local';
    const ownerQs = `?userEmail=${encodeURIComponent(ownerEmail)}`;
    const createRes = await fetch(`${srv.baseUrl}/api/docs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'form', title: 'Upload Form', templateId: 'form-blank', ownerEmail }),
    });
    const { doc } = await createRes.json();
    const { form: full } = await (await fetch(`${srv.baseUrl}/api/forms/${doc.id}${ownerQs}`)).json();
    full.questions.push({
      id: 'q_file', sectionId: full.sections[0].id, type: 'file_upload', title: 'Attach a file',
      description: '', required: true, shuffleOptions: false,
      fileUpload: { allowedTypes: ['pdf', 'image'], maxFiles: 1, maxSizeMb: 1 },
    });
    const putRes = await fetch(`${srv.baseUrl}/api/forms/${doc.id}${ownerQs}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(full),
    });
    assert.equal(putRes.status, 200);

    const upload = (token: string, name: string, bytes: Buffer, type = 'application/octet-stream') =>
      fetch(`${srv.baseUrl}/api/forms/${doc.id}/questions/q_file/files?name=${encodeURIComponent(name)}`, {
        method: 'PUT',
        headers: { 'X-Form-Respondent-Token': token, 'Content-Type': type },
        body: new Uint8Array(bytes),
      });

    // Executable payload disguised as a PDF is rejected by magic-byte sniffing.
    const exe = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);
    const exeRes = await upload('upl_tok_1', 'photo.pdf', exe, 'application/pdf');
    assert.equal(exeRes.status, 415);

    // Shell script, HTML document, and fake "7z..." text are rejected.
    assert.equal((await upload('upl_tok_1', 'run.txt', Buffer.from('#!/bin/sh\necho hi'), 'text/plain')).status, 415);
    assert.equal((await upload('upl_tok_1', 'page.txt', Buffer.from('<!doctype html><html><body>x</body></html>'), 'text/plain')).status, 415);
    assert.equal((await upload('upl_tok_1', 'fake.7z', Buffer.from('7zip plain text'), 'application/x-7z-compressed')).status, 415);

    // Real PNG bytes declared as PDF: accepted as image/* from the bytes.
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from('fake-png-payload'),
    ]);
    const pngRes = await upload('upl_tok_1', 'scan.png', png, 'application/pdf');
    assert.equal(pngRes.status, 201);
    const pngBody = await pngRes.json();
    assert.equal(pngBody.file.mime, 'image/png');

    // Oversize upload (over the 1 MB question limit) is rejected.
    const big = Buffer.alloc(1024 * 1024 + 16, 0x41);
    Buffer.from('%PDF-1.7').copy(big, 0);
    const bigRes = await upload('upl_tok_1', 'huge.pdf', big, 'application/pdf');
    assert.equal(bigRes.status, 413);

    // A submission claiming a file that was never uploaded is rejected...
    const fakeSubmit = await fetch(`${srv.baseUrl}/api/forms/${doc.id}/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Form-Respondent-Token': 'upl_tok_2' },
      body: JSON.stringify({ answers: { q_initial: 'Option 1', q_file: 'scan.png (1 KB)' } }),
    });
    assert.equal(fakeSubmit.status, 400);

    // ...while the real uploader's submission binds the private file.
    const realSubmit = await fetch(`${srv.baseUrl}/api/forms/${doc.id}/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Form-Respondent-Token': 'upl_tok_1' },
      body: JSON.stringify({ answers: { q_initial: 'Option 1', q_file: 'scan.png (1 KB)' } }),
    });
    assert.equal(realSubmit.status, 201);
    const list = await (await fetch(`${srv.baseUrl}/api/forms/${doc.id}/responses${ownerQs}`)).json();
    assert.equal(list.responses[0].uploads.q_file.length, 1);
    const fileId = list.responses[0].uploads.q_file[0];

    // Responses endpoint exposes uploadMeta so the editor renders real download links.
    assert.equal(list.uploadMeta[fileId].name, 'scan.png');
    assert.equal(list.uploadMeta[fileId].mime, 'image/png');

    // Pending upload deletion: stranger blocked (403), uploader allowed (200).
    const tempUp = await (await upload('upl_tok_3', 'temp.png', png, 'image/png')).json();
    const strangerDel = await fetch(`${srv.baseUrl}/api/forms/${doc.id}/files/${tempUp.file.id}`, {
      method: 'DELETE',
      headers: { 'X-Form-Respondent-Token': 'upl_tok_other' },
    });
    assert.equal(strangerDel.status, 403);
    const ownerDel = await fetch(`${srv.baseUrl}/api/forms/${doc.id}/files/${tempUp.file.id}`, {
      method: 'DELETE',
      headers: { 'X-Form-Respondent-Token': 'upl_tok_3' },
    });
    assert.equal(ownerDel.status, 200);

    // Anonymous download is forbidden; the editor gets an attachment.
    const anonDl = await fetch(`${srv.baseUrl}/api/forms/${doc.id}/files/${fileId}`);
    assert.equal(anonDl.status, 403);
    const ownerDl = await fetch(`${srv.baseUrl}/api/forms/${doc.id}/files/${fileId}${ownerQs}`);
    assert.equal(ownerDl.status, 200);
    assert.match(ownerDl.headers.get('content-disposition') ?? '', /attachment/);
    assert.equal(ownerDl.headers.get('x-content-type-options'), 'nosniff');
    const downloaded = Buffer.from(await ownerDl.arrayBuffer());
    assert.deepEqual([...downloaded.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  } finally {
    await srv.close();
  }
});

test('Forms hardening: linked Sheet columns stay stable across question reorder and rename', async () => {
  const srv = await startTestServer();
  try {
    const ownerEmail = 'sheet-owner@demo.local';
    const ownerQs = `?userEmail=${encodeURIComponent(ownerEmail)}`;
    const createRes = await fetch(`${srv.baseUrl}/api/docs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'form', title: 'SheetForm', templateId: 'form-blank', ownerEmail }),
    });
    const { doc } = await createRes.json();
    const { form: full } = await (await fetch(`${srv.baseUrl}/api/forms/${doc.id}${ownerQs}`)).json();
    full.questions.push({
      id: 'q_second', sectionId: full.sections[0].id, type: 'short_text', title: 'Second Q',
      description: '', required: false, shuffleOptions: false,
    });
    await fetch(`${srv.baseUrl}/api/forms/${doc.id}${ownerQs}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(full),
    });

    const linkRes = await fetch(`${srv.baseUrl}/api/forms/${doc.id}/link-sheet${ownerQs}`, { method: 'POST' });
    assert.equal(linkRes.status, 201);
    const { sheetId } = await linkRes.json();

    const submit = (answers: Record<string, string>, token: string) =>
      fetch(`${srv.baseUrl}/api/forms/${doc.id}/responses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Form-Respondent-Token': token },
        body: JSON.stringify({ answers }),
      });
    assert.equal((await submit({ q_initial: 'Option 1', q_second: 'first-run' }, 'sheet_tok_1')).status, 201);

    // Reorder questions and rename q_initial; its column must not move.
    const { form: current } = await (await fetch(`${srv.baseUrl}/api/forms/${doc.id}${ownerQs}`)).json();
    const second = current.questions.find((q: { id: string }) => q.id === 'q_second');
    const initial = current.questions.find((q: { id: string }) => q.id === 'q_initial');
    initial.title = 'Renamed Initial';
    current.questions = [second, initial];
    await fetch(`${srv.baseUrl}/api/forms/${doc.id}${ownerQs}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(current),
    });
    assert.equal((await submit({ q_initial: 'Option 1', q_second: 'second-run' }, 'sheet_tok_2')).status, 201);

    const sheetDoc = srv.store.getYDoc(sheetId);
    const sheets = sheetDoc.getArray<{ id: string; name: string }>('sheets').toArray();
    const tab = sheets.find((s) => s.name === 'Form Responses') ?? sheets[0];
    const cellsRoot = sheetDoc.getMap('cells') as unknown as Map<string, { get(key: string): { value?: unknown } | undefined }>;
    const cells = cellsRoot.get(tab.id);
    assert.ok(cells);
    const cellValue = (key: string) =>
      (cells!.get(key) as { value?: unknown } | undefined)?.value;
    // Prefix is [Timestamp]; q_initial was linked at column 1, q_second at 2.
    assert.equal(cellValue('0:1'), 'Renamed Initial');
    assert.equal(cellValue('0:2'), 'Second Q');
    assert.equal(cellValue('1:1'), 'Option 1');
    assert.equal(cellValue('2:2'), 'second-run');
  } finally {
    await srv.close();
  }
});

