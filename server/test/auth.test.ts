import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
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
    jwtSecret: 'instrumenta-test-secret',
    tokenTtlDays: 30,
    allowRegistration: true,
    publicUrl: '',
  };
}

async function withServer(
  fn: (ctx: {
    baseUrl: string;
    instance: ReturnType<typeof createApp>;
    tmpDir: string;
  }) => Promise<void>,
) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'instrumenta-test-'));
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
    await fn({ baseUrl: `http://127.0.0.1:${port}`, instance, tmpDir });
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

async function request(baseUrl: string, method: string, urlPath: string, token: string | null, body?: unknown) {
  const res = await fetch(baseUrl + urlPath, {
    method,
    headers: {
      Connection: 'close',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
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

test('health exposes canonical and legacy fields', async () => {
  await withServer(async ({ baseUrl }) => {
    for (const p of ['/api/health', '/api/v1/health']) {
      const res = await request(baseUrl, 'GET', p, null);
      assert.equal(res.status, 200);
      assert.equal(res.json.ok, true);
      assert.equal(res.json.status, 'ok');
      assert.equal(res.json.app, 'instrumenta');
      assert.equal(res.json.service, 'workdesk-server');
      assert.equal(res.json.sso.enabled, false);
      assert.equal(res.json.auth.allowRegistration, true);
    }
  });
});

test('canonical auth: register, login, me, status and error codes', async () => {
  await withServer(async ({ baseUrl }) => {
    const status = await request(baseUrl, 'GET', '/api/v1/auth/status', null);
    assert.equal(status.status, 200);
    assert.equal(status.json.allowRegistration, true);
    assert.deepEqual(status.json.sso, { enabled: false, providers: [] });

    const reg = await request(baseUrl, 'POST', '/api/v1/auth/register', null, {
      email: '  Alice@Example.COM ',
      password: 'password123',
      name: 'Alice',
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.json.token);
    assert.equal(reg.json.user.email, 'alice@example.com');
    assert.equal(reg.json.user.role, 'user');

    const dup = await request(baseUrl, 'POST', '/api/v1/auth/register', null, {
      email: 'alice@example.com',
      password: 'password123',
    });
    assert.equal(dup.status, 409);
    assert.equal(dup.json.code, 'EMAIL_TAKEN');

    const short = await request(baseUrl, 'POST', '/api/v1/auth/register', null, {
      email: 'short@example.com',
      password: 'short',
    });
    assert.equal(short.status, 400);
    assert.equal(short.json.code, 'INVALID_INPUT');

    const badLogin = await request(baseUrl, 'POST', '/api/v1/auth/login', null, {
      email: 'alice@example.com',
      password: 'wrong-password',
    });
    assert.equal(badLogin.status, 401);
    assert.equal(badLogin.json.code, 'INVALID_CREDENTIALS');

    const login = await request(baseUrl, 'POST', '/api/v1/auth/login', null, {
      identifier: 'ALICE@example.com',
      password: 'password123',
    });
    assert.equal(login.status, 200);
    const token = login.json.token;

    const me = await request(baseUrl, 'GET', '/api/v1/auth/me', token);
    assert.equal(me.status, 200);
    assert.equal(me.json.user.email, 'alice@example.com');

    const noToken = await request(baseUrl, 'GET', '/api/v1/auth/me', null);
    assert.equal(noToken.status, 401);
    assert.equal(noToken.json.code, 'UNAUTHORIZED');

    const invalidToken = await request(baseUrl, 'GET', '/api/docs', 'not-a-token');
    assert.equal(invalidToken.status, 401);
    assert.equal(invalidToken.json.code, 'UNAUTHORIZED');
  });
});

test('username-only accounts work with email-or-username login', async () => {
  await withServer(async ({ baseUrl }) => {
    const reg = await request(baseUrl, 'POST', '/api/v1/auth/register', null, {
      username: 'Bob.User',
      password: 'password123',
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.json.user.username, 'bob.user');
    assert.equal(reg.json.user.email, null);

    const login = await request(baseUrl, 'POST', '/api/v1/auth/login', null, {
      username: 'BOB.USER',
      password: 'password123',
    });
    assert.equal(login.status, 200);
    assert.equal(login.json.user.username, 'bob.user');
  });
});

test('demo identity is isolated from registered users', async () => {
  await withServer(async ({ baseUrl }) => {
    // Seeded demo doc owned by paul@workdesk.app (not registered yet)
    const demoGet = await request(
      baseUrl,
      'GET',
      '/api/docs/q4-architecture-brief?userEmail=paul@workdesk.app',
      null,
    );
    assert.equal(demoGet.status, 200);
    assert.equal(demoGet.json.role, 'owner');

    const demoPatch = await request(
      baseUrl,
      'PATCH',
      '/api/docs/q4-architecture-brief?userEmail=paul@workdesk.app',
      null,
      { title: 'Demo renamed' },
    );
    assert.equal(demoPatch.status, 200);

    // Register paul@workdesk.app; demo spoofing that email must lose owner rights.
    const reg = await request(baseUrl, 'POST', '/api/v1/auth/register', null, {
      email: 'paul@workdesk.app',
      password: 'password123',
      name: 'Real Paul',
    });
    assert.equal(reg.status, 201);
    const token = reg.json.token;

    const spoofGet = await request(
      baseUrl,
      'GET',
      '/api/docs/q4-architecture-brief?userEmail=paul@workdesk.app',
      null,
    );
    assert.equal(spoofGet.status, 403);

    const spoofPatch = await request(
      baseUrl,
      'PATCH',
      '/api/docs/q4-architecture-brief?userEmail=paul@workdesk.app',
      null,
      { title: 'Spoofed' },
    );
    assert.equal(spoofPatch.status, 403);

    const realGet = await request(baseUrl, 'GET', '/api/docs/q4-architecture-brief', token);
    assert.equal(realGet.status, 200);
    assert.equal(realGet.json.role, 'owner');

    const realPatch = await request(baseUrl, 'PATCH', '/api/docs/q4-architecture-brief', token, {
      title: 'Authenticated rename',
    });
    assert.equal(realPatch.status, 200);
    assert.equal(realPatch.json.doc.title, 'Authenticated rename');

    // New docs created with a token use the authenticated identity, ignoring spoofed ownerEmail.
    const created = await request(baseUrl, 'POST', '/api/docs', token, {
      kind: 'doc',
      title: 'Auth owned',
      ownerEmail: 'spoof@example.com',
      ownerName: 'Spoof',
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.doc.ownerEmail, 'paul@workdesk.app');
    assert.equal(created.json.doc.ownerName, 'Real Paul');

    // Comments use the authenticated author rather than client-supplied fields.
    const comment = await request(
      baseUrl,
      'POST',
      `/api/docs/${created.json.doc.id}/comments`,
      token,
      { body: 'Hello', authorEmail: 'spoof@example.com', authorName: 'Spoof' },
    );
    assert.equal(comment.status, 201);
    assert.equal(comment.json.thread.createdByEmail, 'paul@workdesk.app');
    assert.equal(comment.json.thread.createdBy, 'Real Paul');
  });
});

test('websocket rejects invalid tokens and accepts demo or valid tokens', async () => {
  await withServer(async ({ baseUrl, instance }) => {
    const reg = await request(baseUrl, 'POST', '/api/v1/auth/register', null, {
      email: 'ws@example.com',
      password: 'password123',
      name: 'WS User',
    });
    assert.equal(reg.status, 201);
    const token = reg.json.token;

    const { WebSocket } = await import('ws');
    const wsUrl = baseUrl.replace('http://', 'ws://') + '/ws/docs/q4-architecture-brief';
    const sockets: InstanceType<typeof WebSocket>[] = [];

    const openSocket = (url: string, headers?: Record<string, string>) =>
      new Promise<{ ws?: InstanceType<typeof WebSocket>; status?: number }>((resolve) => {
        const ws = new WebSocket(url, headers ? { headers } : undefined);
        sockets.push(ws);
        ws.once('open', () => resolve({ ws }));
        ws.once('unexpected-response', (_req, res) => {
          res.resume();
          res.socket?.destroy();
          ws.terminate();
          resolve({ status: res.statusCode });
        });
        ws.once('error', () => resolve({ status: 0 }));
      });

    const prevDemoPublic = process.env.WORKDESK_DEMO_SEED_PUBLIC;
    process.env.WORKDESK_DEMO_SEED_PUBLIC = 'true';
    try {
      const invalid = await openSocket(`${wsUrl}?token=bad-token`);
      assert.equal(invalid.status, 401);

      const demo = await openSocket(`${wsUrl}?userEmail=demo@example.com&userName=Demo`);
      assert.ok(demo.ws);

      const authed = await openSocket(`${wsUrl}?token=${encodeURIComponent(token)}`);
      assert.ok(authed.ws);

      // A token in the Authorization header also works for non-browser clients.
      const headerSocket = await openSocket(wsUrl, { Authorization: `Bearer ${token}` });
      assert.ok(headerSocket.ws);
      assert.ok(instance.authService);
    } finally {
      if (prevDemoPublic === undefined) delete process.env.WORKDESK_DEMO_SEED_PUBLIC;
      else process.env.WORKDESK_DEMO_SEED_PUBLIC = prevDemoPublic;
      for (const ws of sockets) {
        if (ws.readyState === WebSocket.OPEN) ws.close();
        else ws.terminate();
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  });
});
