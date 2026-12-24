import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import * as syncProtocol from 'y-protocols/sync';
import { unzipSync } from 'fflate';
import { createApp } from '../src/app.ts';
import type { AppConfig } from '../src/config.ts';
import { createWsHub } from '../src/ws/ws-server.ts';
import { clearAndroidBundleCache } from '../src/controllers/bundles.controller.ts';

function makeConfig(tmpDir: string): AppConfig {
  return {
    port: 0,
    host: '127.0.0.1',
    dataDir: tmpDir,
    dbPath: path.join(tmpDir, 'db', 'workdesk.sqlite'),
    storePath: path.join(tmpDir, 'workspace-store.json'),
    jwtSecret: 'instrumenta-permissions-test-secret-5678',
    tokenTtlDays: 7,
    allowRegistration: true,
    publicUrl: '',
  };
}

async function withServer(
  options: { authRateLimitMax?: number; authRateLimitWindowMs?: number } = {},
  fn: (ctx: {
    baseUrl: string;
    port: number;
    instance: ReturnType<typeof createApp>;
  }) => Promise<void>,
) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'instrumenta-perm-test-'));
  const instance = createApp({
    config: makeConfig(tmpDir),
    authRateLimitMax: options.authRateLimitMax,
    authRateLimitWindowMs: options.authRateLimitWindowMs,
  });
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

async function api(
  baseUrl: string,
  method: string,
  urlPath: string,
  token: string | null,
  body?: unknown,
) {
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
    // non-JSON
  }
  return { status: res.status, headers: res.headers, json, text };
}

async function registerUser(baseUrl: string, email: string, name: string): Promise<string> {
  const res = await api(baseUrl, 'POST', '/api/v1/auth/register', null, {
    email,
    password: 'password123',
    name,
  });
  assert.equal(res.status, 201, res.text);
  return res.json.token;
}

async function probeWsUpgrade(port: number, urlPath: string, token?: string): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1',
      port,
      path: urlPath,
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    req.on('upgrade', (_res, socket) => {
      socket.destroy();
      resolve(101);
    });
    req.on('response', (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('error', reject);
    req.end();
  });
}

async function sendWsWriteAndCheck(
  port: number,
  docId: string,
  token: string,
  markerText: string,
  getDocText: () => string,
): Promise<boolean> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/docs/${docId}?token=${encodeURIComponent(token)}`);
  await new Promise<void>((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });

  // Build a valid Yjs update that inserts markerText
  const clientDoc = new Y.Doc();
  const frag = clientDoc.getXmlFragment('default');
  clientDoc.transact(() => {
    const p = new Y.XmlElement('paragraph');
    p.insert(0, [new Y.XmlText(markerText)]);
    frag.insert(0, [p]);
  });
  const update = Y.encodeStateAsUpdate(clientDoc);
  const enc = encoding.createEncoder();
  encoding.writeVarUint(enc, 0); // MSG_SYNC
  syncProtocol.writeUpdate(enc, update);
  ws.send(encoding.toUint8Array(enc));

  await new Promise((r) => setTimeout(r, 120));
  ws.close();
  await new Promise<void>((resolve) => ws.once('close', () => resolve()));
  return getDocText().includes(markerText);
}

test('full permission matrix across none, viewer, commenter, editor, owner, and securityRestrictions', async () => {
  const prevDemo = process.env.WORKDESK_DEMO_SEED_PUBLIC;
  delete process.env.WORKDESK_DEMO_SEED_PUBLIC;

  try {
    await withServer({}, async ({ baseUrl, port, instance }) => {
      const ownerTok = await registerUser(baseUrl, 'owner@matrix.test', 'Owner');
      const editorTok = await registerUser(baseUrl, 'editor@matrix.test', 'Editor');
      const commenterTok = await registerUser(baseUrl, 'commenter@matrix.test', 'Commenter');
      const viewerTok = await registerUser(baseUrl, 'viewer@matrix.test', 'Viewer');
      const strangerTok = await registerUser(baseUrl, 'stranger@matrix.test', 'Stranger');

      // Store defaults non-owners without grant to 'none'
      const created = await api(baseUrl, 'POST', '/api/docs', ownerTok, {
        kind: 'doc',
        title: 'Matrix Private Doc',
      });
      assert.equal(created.status, 201);
      const docId = created.json.doc.id;
      assert.equal(instance.store.getRoleForUser(docId, 'stranger@matrix.test'), 'none');
      assert.equal(instance.store.getRoleForUser(docId, ''), 'none');

      // Grant explicit roles
      const acl = await api(baseUrl, 'PUT', `/api/docs/${docId}/permissions`, ownerTok, {
        sharedWith: [
          { email: 'editor@matrix.test', name: 'Editor', role: 'editor' },
          { email: 'commenter@matrix.test', name: 'Commenter', role: 'commenter' },
          { email: 'viewer@matrix.test', name: 'Viewer', role: 'viewer' },
        ],
      });
      assert.equal(acl.status, 200);

      // Owner seeds a comment and a snapshot
      const thread = (
        await api(baseUrl, 'POST', `/api/docs/${docId}/comments`, ownerTok, { body: 'Seed note' })
      ).json.thread;
      const snapId = (
        await api(baseUrl, 'POST', `/api/docs/${docId}/versions`, ownerTok, { name: 'v1' })
      ).json.version.id;

      // 1) STRANGER (role: none) blocked on every endpoint + WS upgrade
      assert.equal((await api(baseUrl, 'GET', '/api/docs', strangerTok)).json.docs.some((d: any) => d.id === docId), false);
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${docId}`, strangerTok)).status, 403);
      assert.equal((await api(baseUrl, 'PATCH', `/api/docs/${docId}`, strangerTok, { title: 'x' })).status, 403);
      assert.equal((await api(baseUrl, 'DELETE', `/api/docs/${docId}`, strangerTok)).status, 403);
      assert.equal((await api(baseUrl, 'POST', `/api/docs/${docId}/duplicate`, strangerTok, {})).status, 403);
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${docId}/export`, strangerTok)).status, 403);
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${docId}/versions`, strangerTok)).status, 403);
      assert.equal((await api(baseUrl, 'POST', `/api/docs/${docId}/versions`, strangerTok, { name: 'x' })).status, 403);
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${docId}/versions/${snapId}/preview`, strangerTok)).status, 403);
      assert.equal((await api(baseUrl, 'POST', `/api/docs/${docId}/versions/${snapId}/restore`, strangerTok, {})).status, 403);
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${docId}/comments`, strangerTok)).status, 403);
      assert.equal((await api(baseUrl, 'POST', `/api/docs/${docId}/comments`, strangerTok, { body: 'x' })).status, 403);
      assert.equal((await api(baseUrl, 'PATCH', `/api/docs/${docId}/comments/${thread.id}`, strangerTok, { status: 'resolved' })).status, 403);
      assert.equal((await api(baseUrl, 'PUT', `/api/docs/${docId}/permissions`, strangerTok, { securityRestrictions: { disableViewerDownloadPrintCopy: true } })).status, 403);
      assert.equal(await probeWsUpgrade(port, `/ws/docs/${docId}`, strangerTok), 403);

      // 2) VIEWER: can read doc/versions/preview/comments/export/copy (when unrestricted), cannot comment/edit/restore/delete/manage ACL
      assert.equal((await api(baseUrl, 'GET', '/api/docs', viewerTok)).json.docs.some((d: any) => d.id === docId), true);
      const viewerGet = await api(baseUrl, 'GET', `/api/docs/${docId}`, viewerTok);
      assert.equal(viewerGet.status, 200);
      assert.equal(viewerGet.json.role, 'viewer');
      assert.deepEqual(viewerGet.json.doc.sharedWith, []);
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${docId}/versions`, viewerTok)).status, 200);
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${docId}/versions/${snapId}/preview`, viewerTok)).status, 200);
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${docId}/comments`, viewerTok)).status, 200);
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${docId}/export`, viewerTok)).status, 200);
      assert.equal((await api(baseUrl, 'POST', `/api/docs/${docId}/duplicate`, viewerTok, {})).status, 201);
      assert.equal((await api(baseUrl, 'POST', `/api/docs/${docId}/comments`, viewerTok, { body: 'nope' })).status, 403);
      assert.equal((await api(baseUrl, 'PATCH', `/api/docs/${docId}/comments/${thread.id}`, viewerTok, { status: 'resolved' })).status, 403);
      assert.equal((await api(baseUrl, 'PATCH', `/api/docs/${docId}`, viewerTok, { title: 'nope' })).status, 403);
      assert.equal((await api(baseUrl, 'POST', `/api/docs/${docId}/versions`, viewerTok, { name: 'nope' })).status, 403);
      assert.equal((await api(baseUrl, 'POST', `/api/docs/${docId}/versions/${snapId}/restore`, viewerTok, {})).status, 403);
      assert.equal((await api(baseUrl, 'DELETE', `/api/docs/${docId}`, viewerTok)).status, 403);
      assert.equal(await probeWsUpgrade(port, `/ws/docs/${docId}`, viewerTok), 101);

      // 3) COMMENTER: can read + create/reply/resolve comments, cannot edit/version/restore/delete/change ACL
      assert.equal((await api(baseUrl, 'POST', `/api/docs/${docId}/comments`, commenterTok, { body: 'commenter ok' })).status, 201);
      assert.equal((await api(baseUrl, 'POST', `/api/docs/${docId}/comments/${thread.id}/replies`, commenterTok, { body: 'reply ok' })).status, 201);
      assert.equal((await api(baseUrl, 'PATCH', `/api/docs/${docId}/comments/${thread.id}`, commenterTok, { status: 'resolved' })).status, 200);
      assert.equal((await api(baseUrl, 'PATCH', `/api/docs/${docId}`, commenterTok, { title: 'nope' })).status, 403);
      assert.equal((await api(baseUrl, 'POST', `/api/docs/${docId}/versions`, commenterTok, { name: 'nope' })).status, 403);
      assert.equal((await api(baseUrl, 'DELETE', `/api/docs/${docId}`, commenterTok)).status, 403);
      assert.equal(await probeWsUpgrade(port, `/ws/docs/${docId}`, commenterTok), 101);

      // 4) EDITOR: can edit, version, restore, toggle securityRestrictions, CANNOT change ACL/link or delete
      assert.equal((await api(baseUrl, 'PATCH', `/api/docs/${docId}`, editorTok, { title: 'Editor Updated' })).status, 200);
      assert.equal((await api(baseUrl, 'POST', `/api/docs/${docId}/versions`, editorTok, { name: 'editor-snap' })).status, 201);
      assert.equal((await api(baseUrl, 'POST', `/api/docs/${docId}/versions/${snapId}/restore`, editorTok, {})).status, 200);
      assert.equal((await api(baseUrl, 'PUT', `/api/docs/${docId}/permissions`, editorTok, { sharedWith: [] })).status, 403);
      assert.equal((await api(baseUrl, 'PUT', `/api/docs/${docId}/permissions`, editorTok, { linkAccess: 'anyone' })).status, 403);
      assert.equal((await api(baseUrl, 'DELETE', `/api/docs/${docId}`, editorTok)).status, 403);

      // Editor enables securityRestrictions.disableViewerDownloadPrintCopy
      const restrictRes = await api(baseUrl, 'PUT', `/api/docs/${docId}/permissions`, editorTok, {
        securityRestrictions: { disableViewerDownloadPrintCopy: true },
      });
      assert.equal(restrictRes.status, 200);
      assert.equal(restrictRes.json.doc.securityRestrictions.disableViewerDownloadPrintCopy, true);
      assert.equal(restrictRes.json.doc.disableDownloadCopyPrint, true);

      // Viewer and commenter now blocked on export + duplicate; editor + owner still allowed
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${docId}/export`, viewerTok)).status, 403);
      assert.equal((await api(baseUrl, 'POST', `/api/docs/${docId}/duplicate`, viewerTok, {})).status, 403);
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${docId}/export`, commenterTok)).status, 403);
      assert.equal((await api(baseUrl, 'POST', `/api/docs/${docId}/duplicate`, commenterTok, {})).status, 403);
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${docId}/export`, editorTok)).status, 200);
      assert.equal((await api(baseUrl, 'POST', `/api/docs/${docId}/duplicate`, editorTok, {})).status, 201);
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${docId}/export`, ownerTok)).status, 200);

      // 5) WS write gates: viewer/commenter dropped, editor/owner persisted
      const getText = () => instance.store.getYDoc(docId).getXmlFragment('default').toString();
      assert.equal(await sendWsWriteAndCheck(port, docId, viewerTok, 'VIEWER_FORBIDDEN_WRITE', getText), false);
      assert.equal(await sendWsWriteAndCheck(port, docId, commenterTok, 'COMMENTER_FORBIDDEN_WRITE', getText), false);
      assert.equal(await sendWsWriteAndCheck(port, docId, editorTok, 'EDITOR_ALLOWED_WRITE', getText), true);
      assert.equal(await sendWsWriteAndCheck(port, docId, ownerTok, 'OWNER_ALLOWED_WRITE', getText), true);

      // 6) OWNER can delete
      assert.equal((await api(baseUrl, 'DELETE', `/api/docs/${docId}`, ownerTok)).status, 200);
    });
  } finally {
    if (prevDemo === undefined) delete process.env.WORKDESK_DEMO_SEED_PUBLIC;
    else process.env.WORKDESK_DEMO_SEED_PUBLIC = prevDemo;
  }
});

test('WORKDESK_DEMO_SEED_PUBLIC only exposes isPublicDemo docs, never user-created private docs', async () => {
  const prevDemo = process.env.WORKDESK_DEMO_SEED_PUBLIC;
  try {
    await withServer({}, async ({ baseUrl, instance }) => {
      const ownerTok = await registerUser(baseUrl, 'alice@demo-gate.test', 'Alice');
      const strangerTok = await registerUser(baseUrl, 'bob@demo-gate.test', 'Bob');
      const privateDocId = (
        await api(baseUrl, 'POST', '/api/docs', ownerTok, { kind: 'doc', title: 'Private User Doc' })
      ).json.doc.id;
      const demoDoc = instance.store.listDocs().find((d) => d.isPublicDemo === true);
      assert.ok(demoDoc, 'expected at least one seeded isPublicDemo doc');

      // When WORKDESK_DEMO_SEED_PUBLIC is unset/false, even demo docs are private-by-default
      delete process.env.WORKDESK_DEMO_SEED_PUBLIC;
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${demoDoc.id}`, strangerTok)).status, 403);
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${privateDocId}`, strangerTok)).status, 403);

      // When WORKDESK_DEMO_SEED_PUBLIC=true, ONLY isPublicDemo docs open up
      process.env.WORKDESK_DEMO_SEED_PUBLIC = 'true';
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${demoDoc.id}`, strangerTok)).status, 200);
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${demoDoc.id}`, null)).status, 200);
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${privateDocId}`, strangerTok)).status, 403);
      assert.equal((await api(baseUrl, 'GET', `/api/docs/${privateDocId}`, null)).status, 403);
    });
  } finally {
    if (prevDemo === undefined) delete process.env.WORKDESK_DEMO_SEED_PUBLIC;
    else process.env.WORKDESK_DEMO_SEED_PUBLIC = prevDemo;
  }
});

test('security headers, auth rate limiting, and ENABLE_ANDROID_BUNDLES gate/cache/exclusions', async () => {
  const prevBundles = process.env.ENABLE_ANDROID_BUNDLES;
  clearAndroidBundleCache();
  try {
    await withServer({ authRateLimitMax: 3, authRateLimitWindowMs: 60_000 }, async ({ baseUrl }) => {
      // Security headers present
      const health = await api(baseUrl, 'GET', '/api/health', null);
      assert.equal(health.status, 200);
      assert.ok(health.headers.get('content-security-policy')?.includes("default-src 'self'"));
      assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(health.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      assert.equal(health.headers.get('x-frame-options'), 'SAMEORIGIN');

      // Auth endpoint rate limiting returns 429 on 4th POST
      for (let i = 0; i < 3; i++) {
        const res = await api(baseUrl, 'POST', '/api/v1/auth/login', null, {
          email: 'nobody@example.com',
          password: 'wrong-password',
        });
        assert.notEqual(res.status, 429);
      }
      const limited = await api(baseUrl, 'POST', '/api/v1/auth/login', null, {
        email: 'nobody@example.com',
        password: 'wrong-password',
      });
      assert.equal(limited.status, 429);
      assert.ok(Number(limited.headers.get('retry-after')) >= 1);

      // Android bundles disabled by default
      delete process.env.ENABLE_ANDROID_BUNDLES;
      assert.equal((await api(baseUrl, 'GET', '/api/android-bundles', null)).status, 404);
      assert.equal((await api(baseUrl, 'GET', '/api/android-bundles/scripta', null)).status, 404);

      // Enabled with ENABLE_ANDROID_BUNDLES=1, cached, and excludes build/ and .gradle/
      process.env.ENABLE_ANDROID_BUNDLES = '1';
      const listRes = await api(baseUrl, 'GET', '/api/android-bundles', null);
      assert.equal(listRes.status, 200);
      const firstAvailable = listRes.json.apps.find((a: any) => a.available);
      if (firstAvailable) {
        const zipRes1 = await fetch(`${baseUrl}/api/android-bundles/${firstAvailable.id}`, {
          headers: { Connection: 'close' },
        });
        assert.equal(zipRes1.status, 200);
        const bytes1 = new Uint8Array(await zipRes1.arrayBuffer());
        const entries = unzipSync(bytes1);
        for (const name of Object.keys(entries)) {
          assert.equal(/(^|\/)(build|\.gradle)\//.test(name), false, `bundle should exclude ${name}`);
        }
        const zipRes2 = await fetch(`${baseUrl}/api/android-bundles/${firstAvailable.id}`, {
          headers: { Connection: 'close' },
        });
        assert.equal(zipRes2.status, 200);
        const bytes2 = new Uint8Array(await zipRes2.arrayBuffer());
        assert.equal(bytes2.byteLength, bytes1.byteLength);
      }
    });
  } finally {
    clearAndroidBundleCache();
    if (prevBundles === undefined) delete process.env.ENABLE_ANDROID_BUNDLES;
    else process.env.ENABLE_ANDROID_BUNDLES = prevBundles;
  }
});
