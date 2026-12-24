import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { WebSocket } from 'ws';
import { createApp } from '../src/app.ts';
import { WorkspaceStore } from '../src/store.ts';
import { createWsHub } from '../src/ws/ws-server.ts';

async function startPresentTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'workdesk-present-test-'));
  const store = new WorkspaceStore({
    dataDir: tmpDir,
    storePath: path.join(tmpDir, 'store.json'),
  });
  const instance = createApp({
    dbPath: path.join(tmpDir, 'test.sqlite'),
    store,
    jwtSecret: 'test-secret-present-12345678901234567890',
    allowRegistration: true,
    tokenTtlDays: 7,
  });
  const server = http.createServer(instance.app);
  const hub = createWsHub({
    server,
    store,
    authService: instance.authService,
    users: instance.users,
  });
  instance.setRoomCloser((docId) => hub.closeRoom(docId));
  instance.setPresentBroadcaster((docId, event) => hub.broadcastPresentEvent(docId, event));

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    wsUrl: `ws://127.0.0.1:${port}`,
    store,
    close: async () => {
      hub.close();
      await new Promise<void>((r) => server.close(() => r()));
      instance.db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

test('Audience Q&A lifecycle: submit, validate, upvote toggle, presenter auth, focus, and WS broadcast', async () => {
  const srv = await startPresentTestServer();
  try {
    // Register owner user
    const regRes = await fetch(`${srv.baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'speaker1', password: 'StrongPassword123!', name: 'Speaker' }),
    });
    assert.equal(regRes.status, 201);
    const { token } = (await regRes.json()) as { token: string };

    // Create a slide deck owned by speaker1
    const docRes = await fetch(`${srv.baseUrl}/api/docs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ kind: 'slide', title: 'Keynote Deck' }),
    });
    assert.equal(docRes.status, 201);
    const { doc } = (await docRes.json()) as { doc: { id: string } };

    // Connect WS audience listener
    const received: unknown[] = [];
    const ws = new WebSocket(`${srv.wsUrl}/ws/present/${doc.id}`);
    await new Promise<void>((resolve, reject) => {
      ws.on('open', () => resolve());
      ws.on('error', reject);
    });
    ws.on('message', (data) => {
      received.push(JSON.parse(data.toString('utf8')));
    });

    // Reject empty / oversized question
    const badRes = await fetch(`${srv.baseUrl}/api/present/${doc.id}/qa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '   ' }),
    });
    assert.equal(badRes.status, 400);

    // Audience submits valid question
    const submitRes = await fetch(`${srv.baseUrl}/api/present/${doc.id}/qa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Client-Id': 'aud_client_1' },
      body: JSON.stringify({ author: 'Alice', text: 'When is v2 launching?' }),
    });
    assert.equal(submitRes.status, 201);
    const { question } = (await submitRes.json()) as { question: { id: string; votes: number } };
    assert.equal(question.votes, 1);

    // Second audience member upvotes
    const voteRes = await fetch(`${srv.baseUrl}/api/present/${doc.id}/qa/${question.id}/vote`, {
      method: 'POST',
      headers: { 'X-Client-Id': 'aud_client_2' },
    });
    assert.equal(voteRes.status, 200);
    const voted = (await voteRes.json()) as { votes: number; votedByMe: boolean };
    assert.equal(voted.votes, 2);
    assert.equal(voted.votedByMe, true);

    // Toggle off vote
    const unvoteRes = await fetch(`${srv.baseUrl}/api/present/${doc.id}/qa/${question.id}/vote`, {
      method: 'POST',
      headers: { 'X-Client-Id': 'aud_client_2' },
    });
    assert.equal(((await unvoteRes.json()) as { votes: number }).votes, 1);

    // Anonymous viewer cannot delete or moderate
    const forbidDel = await fetch(`${srv.baseUrl}/api/present/${doc.id}/qa/${question.id}`, {
      method: 'DELETE',
    });
    assert.equal(forbidDel.status, 403);

    // Authenticated owner can focus and mark answered
    const focusRes = await fetch(`${srv.baseUrl}/api/present/${doc.id}/qa/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ focusedQuestionId: question.id }),
    });
    assert.equal(focusRes.status, 200);

    const patchRes = await fetch(`${srv.baseUrl}/api/present/${doc.id}/qa/${question.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ answered: true, pinned: true }),
    });
    assert.equal(patchRes.status, 200);

    // Verify WS received real-time events
    await new Promise((r) => setTimeout(r, 50));
    const types = received.map((m) => (m as { type?: string }).type);
    assert.ok(types.includes('qa:updated'));
    assert.ok(types.includes('qa:focus'));

    ws.close();
  } finally {
    await srv.close();
  }
});
