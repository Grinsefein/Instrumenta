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
  }>((resolve) => {
    const server: http.Server = instance.app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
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
