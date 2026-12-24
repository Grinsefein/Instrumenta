import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import * as Y from 'yjs';
import { createApp } from '../src/app.ts';
import type { AppConfig } from '../src/config.ts';
import { createWsHub } from '../src/ws/ws-server.ts';

function makeConfig(tmpDir: string): AppConfig {
  return {
    port: 0,
    host: '127.0.0.1',
    dataDir: tmpDir,
    dbPath: path.join(tmpDir, 'db', 'workdesk.sqlite'),
    storePath: path.join(tmpDir, 'workspace-store.json'),
    jwtSecret: 'instrumenta-security-test-secret-1234',
    tokenTtlDays: 7,
    allowRegistration: true,
    publicUrl: '',
  };
}

async function withServer(
  fn: (ctx: {
    baseUrl: string;
    port: number;
    instance: ReturnType<typeof createApp>;
  }) => Promise<void>,
) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'instrumenta-sec-test-'));
  const instance = createApp({ config: makeConfig(tmpDir) });
  const server = http.createServer(instance.app);
  const hub = createWsHub({
    server,
    store: instance.store,
    authService: instance.authService,
    users: instance.users,
  });
  instance.setRoomCloser((docId) => hub.closeRoom(docId));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  try {
    await fn({ baseUrl: `http://127.0.0.1:${port}`, port, instance });
  } finally {
    hub.close();
    const closed = new Promise<void>((resolve) => server.close(() => resolve()));
    server.closeAllConnections?.();
    await closed;
    instance.store.flushToDisk();
    instance.db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function request(
  baseUrl: string,
  method: string,
  urlPath: string,
  token: string | null,
  body?: unknown,
  extraHeaders?: Record<string, string>,
) {
  const res = await fetch(baseUrl + urlPath, {
    method,
    headers: {
      Connection: 'close',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...extraHeaders,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-JSON response
  }
  return { status: res.status, json, text };
}

test('cross-account isolation, owner-only ACL/delete, and private read guards', async () => {
  await withServer(async ({ baseUrl }) => {
    const aliceReg = await request(baseUrl, 'POST', '/api/v1/auth/register', null, {
      email: 'alice@example.com',
      password: 'password123',
      name: 'Alice',
    });
    const bobReg = await request(baseUrl, 'POST', '/api/v1/auth/register', null, {
      email: 'bob@example.com',
      password: 'password123',
      name: 'Bob',
    });
    const aliceToken = aliceReg.json.token;
    const bobToken = bobReg.json.token;

    // Alice creates a private document, adds a comment, saves a snapshot, shares with Carol
    const docRes = await request(baseUrl, 'POST', '/api/docs', aliceToken, {
      kind: 'doc',
      title: 'Alice Private Plan',
    });
    assert.equal(docRes.status, 201);
    const docId = docRes.json.doc.id;

    const aclRes = await request(baseUrl, 'PUT', `/api/docs/${docId}/permissions`, aliceToken, {
      sharedWith: [
        { email: 'carol@example.com', name: 'Carol', role: 'viewer' },
        { email: 'bob@example.com', name: 'Bob', role: 'owner' }, // owner role must be stripped
      ],
    });
    assert.equal(aclRes.status, 200);
    assert.equal(aclRes.json.doc.sharedWith.length, 1);
    assert.equal(aclRes.json.doc.sharedWith[0].email, 'carol@example.com');

    const commentRes = await request(baseUrl, 'POST', `/api/docs/${docId}/comments`, aliceToken, {
      body: 'Confidential review note',
    });
    assert.equal(commentRes.status, 201);

    const snapRes = await request(baseUrl, 'POST', `/api/docs/${docId}/versions`, aliceToken, {
      name: 'Secret Draft',
    });
    assert.equal(snapRes.status, 201);
    const snapId = snapRes.json.version.id;

    // Bob cannot see Alice's doc in list
    const bobList = await request(baseUrl, 'GET', '/api/docs', bobToken);
    assert.equal(bobList.status, 200);
    assert.equal(bobList.json.docs.some((d: any) => d.id === docId), false);

    // Bob has no grant or link on Alice's private doc -> 403 Forbidden
    const bobGet = await request(baseUrl, 'GET', `/api/docs/${docId}`, bobToken);
    assert.equal(bobGet.status, 403);

    // Bob cannot edit, delete, change ACL, or read comments/versions/previews
    assert.equal(
      (await request(baseUrl, 'PATCH', `/api/docs/${docId}`, bobToken, { title: 'Hacked' })).status,
      403,
    );
    assert.equal((await request(baseUrl, 'DELETE', `/api/docs/${docId}`, bobToken)).status, 403);
    assert.equal(
      (await request(baseUrl, 'PUT', `/api/docs/${docId}/permissions`, bobToken, { sharedWith: [] })).status,
      403,
    );
    assert.equal((await request(baseUrl, 'GET', `/api/docs/${docId}/comments`, bobToken)).status, 403);
    assert.equal((await request(baseUrl, 'GET', `/api/docs/${docId}/versions`, bobToken)).status, 403);
    assert.equal(
      (await request(baseUrl, 'GET', `/api/docs/${docId}/versions/${snapId}/preview`, bobToken)).status,
      403,
    );

    // Even when Bob is granted editor, delete and ACL remain owner-only
    const shareEditor = await request(baseUrl, 'PUT', `/api/docs/${docId}/permissions`, aliceToken, {
      sharedWith: [{ email: 'bob@example.com', name: 'Bob', role: 'editor' }],
    });
    assert.equal(shareEditor.status, 200);
    assert.equal(
      (await request(baseUrl, 'PATCH', `/api/docs/${docId}`, bobToken, { title: 'Collab Edit' })).status,
      200,
    );
    assert.equal((await request(baseUrl, 'DELETE', `/api/docs/${docId}`, bobToken)).status, 403);
    assert.equal(
      (await request(baseUrl, 'PUT', `/api/docs/${docId}/permissions`, bobToken, { sharedWith: [] })).status,
      403,
    );
  });
});

test('cross-document comment thread reply and status changes are blocked', async () => {
  await withServer(async ({ baseUrl }) => {
    const ownerEmail = 'crossdoc@demo.local';
    const docA = (await request(baseUrl, 'POST', '/api/docs', null, { kind: 'doc', title: 'Doc A', ownerEmail })).json.doc;
    const docB = (await request(baseUrl, 'POST', '/api/docs', null, { kind: 'doc', title: 'Doc B', ownerEmail })).json.doc;

    const thread = (
      await request(baseUrl, 'POST', `/api/docs/${docA.id}/comments`, null, { body: 'On Doc A', authorEmail: ownerEmail })
    ).json.thread;

    const replyCross = await request(
      baseUrl,
      'POST',
      `/api/docs/${docB.id}/comments/${thread.id}/replies`,
      null,
      { body: 'Cross-doc reply', authorEmail: ownerEmail },
    );
    assert.equal(replyCross.status, 404);

    const statusCross = await request(
      baseUrl,
      'PATCH',
      `/api/docs/${docB.id}/comments/${thread.id}`,
      null,
      { status: 'resolved', userEmail: ownerEmail },
    );
    assert.equal(statusCross.status, 404);
  });
});

test('form response edit requires matching token/user and neutralizes formula prefixes in linked sheet', async () => {
  await withServer(async ({ baseUrl, instance }) => {
    const ownerEmail = 'form-owner@demo.local';
    const q = `?userEmail=${encodeURIComponent(ownerEmail)}`;
    const createRes = await request(baseUrl, 'POST', '/api/docs', null, {
      kind: 'form',
      title: 'Feedback Form',
      templateId: 'form-blank',
      ownerEmail,
    });
    assert.equal(createRes.status, 201);
    const formId = createRes.json.doc.id;

    // Configure form with editable responses, email collection, and a linked sheet
    const defRes = await request(baseUrl, 'GET', `/api/forms/${formId}${q}`, null);
    assert.equal(defRes.status, 200);
    const def = defRes.json.form;
    const qId = def.questions[0].id;
    const saveDef = await request(baseUrl, 'PUT', `/api/forms/${formId}`, null, {
      ...def,
      userEmail: ownerEmail,
      settings: {
        ...def.settings,
        collectEmail: true,
        allowResponseEdit: true,
        isQuiz: true,
      },
      questions: [
        {
          ...def.questions[0],
          type: 'short_answer',
          options: [],
          quiz: { points: Number.NaN, correctValues: [], feedbackCorrect: '', feedbackIncorrect: '' },
        },
      ],
    });
    assert.equal(saveDef.status, 200);
    assert.equal(saveDef.json.form.questions[0].quiz.points, 0);

    const submitRes = await request(
      baseUrl,
      'POST',
      `/api/forms/${formId}/responses`,
      null,
      {
        respondentEmail: 'victim@example.com',
        answers: { [qId]: '=HYPERLINK("http://evil.example","click")' },
      },
      { 'X-Form-Respondent-Token': 'tok_owner_1234567890' },
    );
    assert.equal(submitRes.status, 201, submitRes.text);
    const responseId = submitRes.json.responseId;

    // Another caller who only guesses the email MUST be rejected with 403
    const hijackEdit = await request(
      baseUrl,
      'PATCH',
      `/api/forms/${formId}/responses/${responseId}`,
      null,
      {
        respondentEmail: 'victim@example.com',
        answers: { [qId]: 'Hijacked' },
      },
      { 'X-Form-Respondent-Token': 'tok_attacker_999999' },
    );
    assert.equal(hijackEdit.status, 403);
    assert.match(hijackEdit.json.error, /You cannot edit this response/i);

    // Matching token succeeds
    const validEdit = await request(
      baseUrl,
      'PATCH',
      `/api/forms/${formId}/responses/${responseId}`,
      null,
      {
        answers: { [qId]: '+1+1' },
      },
      { 'X-Form-Respondent-Token': 'tok_owner_1234567890' },
    );
    assert.equal(validEdit.status, 200);

    // Link a sheet and confirm formula prefixes are neutralized with a leading apostrophe
    const linkRes = await request(baseUrl, 'POST', `/api/forms/${formId}/link-sheet`, null, {
      userEmail: ownerEmail,
    });
    assert.equal(linkRes.status, 201);
    const sheetId = linkRes.json.sheetId;
    const sheetDoc = instance.store.getYDoc(sheetId);
    const cellsRoot = sheetDoc.getMap<Y.Map<{ value?: unknown }>>('cells');
    const serializedValues: string[] = [];
    cellsRoot.forEach((tabCells) => {
      tabCells.forEach((cell) => {
        serializedValues.push(String(cell?.value ?? ''));
      });
    });
    assert.ok(
      serializedValues.some((v) => v === "'+1+1"),
      `expected neutralized value, got ${JSON.stringify(serializedValues)}`,
    );
  });
});

test('doc snapshot restore restores XML content instead of no-op', async () => {
  await withServer(async ({ instance }) => {
    const meta = instance.store.createDoc({
      kind: 'doc',
      title: 'Restore Test',
      ownerName: 'Demo',
      ownerEmail: 'demo@example.com',
    });
    const ydoc = instance.store.getYDoc(meta.id);
    const frag = ydoc.getXmlFragment('default');

    // Clear existing template content and write v1
    ydoc.transact(() => {
      frag.delete(0, frag.length);
      const p = new Y.XmlElement('paragraph');
      p.insert(0, [new Y.XmlText('Version One Text')]);
      frag.insert(0, [p]);
    });
    const snap = instance.store.saveSnapshot(meta.id, 'v1', 'Demo');
    assert.ok(snap);

    // Mutate live document to v2
    ydoc.transact(() => {
      frag.delete(0, frag.length);
      const p = new Y.XmlElement('paragraph');
      p.insert(0, [new Y.XmlText('Version Two Text')]);
      frag.insert(0, [p]);
    });
    assert.ok(frag.toString().includes('Version Two Text'));

    // Restore v1 and confirm live XML matches v1
    const restored = instance.store.restoreSnapshot(meta.id, snap.id, 'Demo');
    assert.equal(restored.ok, true);
    assert.ok(frag.toString().includes('Version One Text'));
    assert.equal(frag.toString().includes('Version Two Text'), false);
  });
});

test('malformed WebSocket upgrade URL returns 400 without crashing server', async () => {
  await withServer(async ({ baseUrl, port }) => {
    const statusLine = await new Promise<string>((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1',
        port,
        path: '/ws/docs/%E0%A4%A',
        headers: {
          Connection: 'Upgrade',
          Upgrade: 'websocket',
          'Sec-WebSocket-Version': '13',
          'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
        },
      });
      req.on('response', (res) => {
        res.resume();
        resolve(`HTTP ${res.statusCode}`);
      });
      req.on('error', reject);
      req.end();
    });
    assert.equal(statusLine, 'HTTP 400');

    // Server remains healthy after malformed upgrade request
    const health = await request(baseUrl, 'GET', '/api/health', null);
    assert.equal(health.status, 200);
  });
});

test('folders CRUD, cycle prevention, and safe delete reparenting', async () => {
  await withServer(async ({ baseUrl }) => {
    const ownerEmail = 'folders@demo.local';
    const rootFolder = (
      await request(baseUrl, 'POST', '/api/folders', null, { name: 'Engineering', userEmail: ownerEmail })
    ).json.folder;
    assert.ok(rootFolder?.id);

    const childFolder = (
      await request(baseUrl, 'POST', '/api/folders', null, {
        name: 'Specs',
        parentId: rootFolder.id,
        userEmail: ownerEmail,
      })
    ).json.folder;
    assert.equal(childFolder.parentId, rootFolder.id);

    // Cycle check: setting Engineering.parentId = Specs.id must fail with 400
    const cycleRes = await request(baseUrl, 'PATCH', `/api/folders/${rootFolder.id}`, null, {
      parentId: childFolder.id,
      userEmail: ownerEmail,
    });
    assert.equal(cycleRes.status, 400);

    // Create a doc inside Specs
    const docRes = await request(baseUrl, 'POST', '/api/docs', null, {
      kind: 'doc',
      title: 'RFC 001',
      folderId: childFolder.id,
      ownerEmail,
    });
    assert.equal(docRes.status, 201);
    assert.equal(docRes.json.doc.folderId, childFolder.id);

    // Delete Specs -> RFC 001 must reparent to Engineering (not be deleted)
    const delChild = await request(
      baseUrl,
      'DELETE',
      `/api/folders/${childFolder.id}?userEmail=${encodeURIComponent(ownerEmail)}`,
      null,
    );
    assert.equal(delChild.status, 200);

    const docAfter = await request(
      baseUrl,
      'GET',
      `/api/docs/${docRes.json.doc.id}?userEmail=${encodeURIComponent(ownerEmail)}`,
      null,
    );
    assert.equal(docAfter.status, 200);
    assert.equal(docAfter.json.doc.folderId, rootFolder.id);
  });
});

test('server search operators, pagination, expiring link sharing, and activity log', async () => {
  await withServer(async ({ baseUrl, instance }) => {
    const aliceToken = (
      await request(baseUrl, 'POST', '/api/v1/auth/register', null, {
        email: 'alice@example.com',
        password: 'password123',
        name: 'Alice',
      })
    ).json.token;

    const bobToken = (
      await request(baseUrl, 'POST', '/api/v1/auth/register', null, {
        email: 'bob@example.com',
        password: 'password123',
        name: 'Bob',
      })
    ).json.token;

    const d1 = (
      await request(baseUrl, 'POST', '/api/docs', aliceToken, {
        kind: 'doc',
        title: 'Quarterly Roadmap',
      })
    ).json.doc;
    const d2 = (
      await request(baseUrl, 'POST', '/api/docs', aliceToken, {
        kind: 'sheet',
        title: 'Budget 2026',
      })
    ).json.doc;

    await request(baseUrl, 'PATCH', `/api/docs/${d1.id}`, aliceToken, { starred: true });

    // Inject unique text inside Yjs body to verify content search
    const ydoc = instance.store.getYDoc(d1.id);
    const frag = ydoc.getXmlFragment('default');
    ydoc.transact(() => {
      const p = new Y.XmlElement('paragraph');
      p.insert(0, [new Y.XmlText('zebra-milestone-42')]);
      frag.insert(frag.length, [p]);
    });

    const byType = await request(baseUrl, 'GET', '/api/docs?q=type:sheet', aliceToken);
    assert.equal(byType.status, 200);
    assert.equal(byType.json.docs.some((d: any) => d.id === d2.id), true);
    assert.equal(byType.json.docs.some((d: any) => d.id === d1.id), false);

    const byStar = await request(baseUrl, 'GET', '/api/docs?q=is:starred', aliceToken);
    assert.equal(byStar.json.docs.every((d: any) => d.starred), true);
    assert.equal(byStar.json.docs.some((d: any) => d.id === d1.id), true);
    assert.equal(byStar.json.docs.some((d: any) => d.id === d2.id), false);

    const byContent = await request(baseUrl, 'GET', '/api/docs?q=zebra-milestone-42', aliceToken);
    assert.equal(byContent.json.docs.length, 1);
    assert.equal(byContent.json.docs[0].id, d1.id);

    const byOwner = await request(baseUrl, 'GET', '/api/docs?q=owner:alice', aliceToken);
    assert.equal(byOwner.json.docs.length >= 2, true);

    // Pagination
    const page1 = await request(baseUrl, 'GET', '/api/docs?limit=1&offset=0', aliceToken);
    assert.equal(page1.json.docs.length, 1);
    assert.equal(page1.json.hasMore, true);
    assert.ok(page1.json.total >= 2);

    // Link sharing with active future expiry grants Bob commenter role
    await request(baseUrl, 'PUT', `/api/docs/${d1.id}/permissions`, aliceToken, {
      linkAccess: 'anyone',
      linkRole: 'commenter',
      linkExpiresAt: Date.now() + 60_000,
      disableDownloadCopyPrint: true,
    });
    const bobActive = await request(baseUrl, 'GET', `/api/docs/${d1.id}`, bobToken);
    assert.equal(bobActive.json.role, 'commenter');
    assert.equal(bobActive.json.doc.disableDownloadCopyPrint, true);

    // Expired link falls back to private-by-default 'none' -> 403 Forbidden
    await request(baseUrl, 'PUT', `/api/docs/${d1.id}/permissions`, aliceToken, {
      linkAccess: 'anyone',
      linkRole: 'editor',
      linkExpiresAt: Date.now() - 1000,
    });
    const bobExpired = await request(baseUrl, 'GET', `/api/docs/${d1.id}`, bobToken);
    assert.equal(bobExpired.status, 403);

    // Activity log records creation and share updates
    const actRes = await request(baseUrl, 'GET', `/api/docs/${d1.id}/activity`, aliceToken);
    assert.equal(actRes.status, 200);
    assert.ok(actRes.json.activity.length >= 2);
  });
});

