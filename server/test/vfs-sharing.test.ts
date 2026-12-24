import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.ts';
import type { AppConfig } from '../src/config.ts';

function makeConfig(tmpDir: string): AppConfig {
  return {
    port: 0,
    host: '127.0.0.1',
    dataDir: tmpDir,
    dbPath: path.join(tmpDir, 'db', 'workdesk.sqlite'),
    storePath: path.join(tmpDir, 'workspace-store.json'),
    jwtSecret: 'instrumenta-vfs-sharing-test-secret-9999',
    tokenTtlDays: 7,
    allowRegistration: true,
    publicUrl: '',
  };
}

async function withServer(fn: (ctx: { baseUrl: string; instance: ReturnType<typeof createApp> }) => Promise<void>) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'instrumenta-vfs-test-'));
  const instance = createApp({ config: makeConfig(tmpDir) });
  const server = http.createServer(instance.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  try {
    await fn({ baseUrl: `http://127.0.0.1:${port}`, instance });
  } finally {
    const closed = new Promise<void>((resolve) => server.close(() => resolve()));
    server.closeAllConnections?.();
    await closed;
    instance.store.flushToDisk();
    instance.db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function api(baseUrl: string, method: string, urlPath: string, token: string | null, body?: unknown) {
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
  return { status: res.status, json, text };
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

test('VFS folders, move cycle prevention, workspace search operators, per-user stars, and trash guard', async () => {
  await withServer(async ({ baseUrl, instance }) => {
    const alice = await registerUser(baseUrl, 'alice@vfs.test', 'Alice');
    const bob = await registerUser(baseUrl, 'bob@vfs.test', 'Bob');

    // Create nested folder tree: Root -> Child -> Grandchild
    const fRoot = (await api(baseUrl, 'POST', '/api/folders', alice, { name: 'Projects' })).json.folder;
    const fChild = (await api(baseUrl, 'POST', '/api/folders', alice, { name: 'Q4', parentId: fRoot.id })).json.folder;
    const fGrand = (await api(baseUrl, 'POST', '/api/folders', alice, { name: 'Drafts', parentId: fChild.id })).json.folder;
    assert.ok(fRoot?.id && fChild?.id && fGrand?.id);

    // Atomic descendant-cycle prevention
    const selfMove = await api(baseUrl, 'POST', `/api/folders/${fRoot.id}/move`, alice, { parentId: fRoot.id });
    assert.equal(selfMove.status, 400);
    const cycleMove = await api(baseUrl, 'POST', `/api/folders/${fRoot.id}/move`, alice, { parentId: fGrand.id });
    assert.equal(cycleMove.status, 400);

    // Valid move of doc into fChild
    const doc = (await api(baseUrl, 'POST', '/api/docs', alice, { kind: 'doc', title: 'Roadmap 2027' })).json.doc;
    const movedDoc = await api(baseUrl, 'POST', `/api/docs/${doc.id}/move`, alice, { folderId: fChild.id });
    assert.equal(movedDoc.status, 200);
    assert.equal(movedDoc.json.doc.folderId, fChild.id);

    // Share doc with Bob, then verify per-user stars isolation
    await api(baseUrl, 'PUT', `/api/docs/${doc.id}/permissions`, alice, {
      sharedWith: [{ email: 'bob@vfs.test', name: 'Bob', role: 'editor' }],
    });
    const aliceStar = await api(baseUrl, 'PATCH', `/api/docs/${doc.id}`, alice, { starred: true });
    assert.equal(aliceStar.status, 200);
    assert.equal(aliceStar.json.doc.starred, true);
    const bobView = await api(baseUrl, 'GET', `/api/docs/${doc.id}`, bob);
    assert.equal(bobView.status, 200);
    assert.equal(bobView.json.doc.starred, false, 'star must be per-user');

    // Index plain text preview on snapshot save and search it via GET /api/workspace/items
    const ydoc = instance.store.getYDoc(doc.id);
    const frag = ydoc.getXmlFragment('default');
    const YMod = await import('yjs');
    ydoc.transact(() => {
      frag.delete(0, frag.length);
      const p = new YMod.XmlElement('paragraph');
      p.insert(0, [new YMod.XmlText('Quantum horizon launch plan')]);
      frag.insert(0, [p]);
    });
    await api(baseUrl, 'POST', `/api/docs/${doc.id}/versions`, alice, { name: 'indexed' });
    const previewSearch = await api(baseUrl, 'GET', `/api/workspace/items?q=${encodeURIComponent('Quantum horizon')}`, alice);
    assert.equal(previewSearch.status, 200);
    assert.ok(previewSearch.json.docs.some((i: any) => i.id === doc.id), 'should match indexed plain-text preview');

    const byFolder = await api(baseUrl, 'GET', `/api/workspace/items?folderId=${fChild.id}`, alice);
    assert.equal(byFolder.status, 200);
    assert.ok(byFolder.json.breadcrumbs.length >= 2);
    assert.ok(byFolder.json.docs.some((i: any) => i.id === doc.id));
    assert.ok(byFolder.json.folders.some((i: any) => i.id === fGrand.id));

    const starredOnly = await api(baseUrl, 'GET', '/api/workspace/items?q=is:starred', alice);
    assert.equal(starredOnly.status, 200);
    assert.ok(starredOnly.json.docs.some((i: any) => i.id === doc.id));
    const bobStarred = await api(baseUrl, 'GET', '/api/workspace/items?q=is:starred', bob);
    assert.equal(bobStarred.json.docs.some((i: any) => i.id === doc.id), false);

    const foldersOnly = await api(baseUrl, 'GET', '/api/workspace/items?q=type:folder', alice);
    assert.equal(foldersOnly.json.docs.length, 0);
    assert.ok(foldersOnly.json.folders.length >= 1);

    const ownerSearch = await api(baseUrl, 'GET', `/api/workspace/items?q=${encodeURIComponent('owner:alice@vfs.test type:docs Roadmap')}`, bob);
    assert.ok(ownerSearch.json.docs.some((i: any) => i.id === doc.id));

    // Pagination check
    const paged1 = await api(baseUrl, 'GET', '/api/workspace/items?limit=1', alice);
    assert.equal(paged1.status, 200);
    assert.ok(paged1.json.docs.length + paged1.json.folders.length <= 1);
    if (paged1.json.nextCursor) {
      const paged2 = await api(baseUrl, 'GET', `/api/workspace/items?limit=1&cursor=${encodeURIComponent(paged1.json.nextCursor)}`, alice);
      assert.equal(paged2.status, 200);
    }

    // Trash doc prevents editing (409), appears under in:trash, and restores cleanly
    const trashed = await api(baseUrl, 'PATCH', `/api/docs/${doc.id}`, alice, { trashed: true });
    assert.equal(trashed.status, 200);
    const editTrashed = await api(baseUrl, 'PATCH', `/api/docs/${doc.id}`, alice, { title: 'Blocked Edit' });
    assert.equal(editTrashed.status, 409);

    const trashList = await api(baseUrl, 'GET', '/api/workspace/items?q=in:trash', alice);
    assert.ok(trashList.json.docs.some((i: any) => i.id === doc.id));

    const restored = await api(baseUrl, 'PATCH', `/api/docs/${doc.id}`, alice, { trashed: false });
    assert.equal(restored.status, 200);
    const editRestored = await api(baseUrl, 'PATCH', `/api/docs/${doc.id}`, alice, { title: 'Restored Edit' });
    assert.equal(editRestored.status, 200);

    // Cascade delete folder removes descendant folder
    const trashFolder = await api(baseUrl, 'PATCH', `/api/folders/${fRoot.id}`, alice, { trashed: true });
    assert.equal(trashFolder.status, 200);
    const delFolder = await api(baseUrl, 'DELETE', `/api/folders/${fRoot.id}?cascade=1`, alice);
    assert.equal(delFolder.status, 200);
    assert.equal(instance.store.getFolder(fGrand.id), null);
  });
});

test('Enterprise sharing: structured linkAccess, pending invites auto-claim, ownership transfer, and activity log', async () => {
  await withServer(async ({ baseUrl }) => {
    const owner = await registerUser(baseUrl, 'lead@share.test', 'Lead');
    const collab = await registerUser(baseUrl, 'collab@share.test', 'Collab');

    const doc = (await api(baseUrl, 'POST', '/api/docs', owner, { kind: 'doc', title: 'Security Policy' })).json.doc;

    // Structured linkAccess update
    const futureExpiry = Date.now() + 86_400_000;
    const permRes = await api(baseUrl, 'PUT', `/api/docs/${doc.id}/permissions`, owner, {
      linkAccess: { scope: 'anyone_with_link', role: 'commenter', expiresAt: futureExpiry },
    });
    assert.equal(permRes.status, 200);
    assert.equal(permRes.json.doc.linkAccess, 'anyone');
    assert.equal(permRes.json.doc.linkRole, 'commenter');
    assert.equal(permRes.json.doc.linkExpiresAt, futureExpiry);
    assert.equal(permRes.json.doc.linkAccessConfig.scope, 'anyone_with_link');

    // Create pending invite for an unregistered email, then revoke check
    const inv1 = await api(baseUrl, 'POST', `/api/docs/${doc.id}/invites`, owner, {
      email: 'temp@share.test',
      role: 'viewer',
    });
    assert.equal(inv1.status, 201);
    const rev = await api(baseUrl, 'DELETE', `/api/docs/${doc.id}/invites/${inv1.json.invite.id}`, owner);
    assert.equal(rev.status, 200);

    // Create pending invite that will be auto-claimed on register
    const inv2 = await api(baseUrl, 'POST', `/api/docs/${doc.id}/invites`, owner, {
      email: 'newhire@share.test',
      role: 'editor',
    });
    assert.equal(inv2.status, 201);
    assert.equal(inv2.json.invite.email, 'newhire@share.test');

    // New hire registers -> invite automatically claimed as collaborator
    const newHire = await registerUser(baseUrl, 'newhire@share.test', 'New Hire');
    const newHireDoc = await api(baseUrl, 'GET', `/api/docs/${doc.id}`, newHire);
    assert.equal(newHireDoc.status, 200);
    assert.equal(newHireDoc.json.role, 'editor');

    // Add collab as viewer, then transfer ownership -> previous owner downgraded to editor
    await api(baseUrl, 'PUT', `/api/docs/${doc.id}/permissions`, owner, {
      sharedWith: [
        { email: 'collab@share.test', name: 'Collab', role: 'viewer' },
        { email: 'newhire@share.test', name: 'New Hire', role: 'editor' },
      ],
    });
    const transfer = await api(baseUrl, 'POST', `/api/docs/${doc.id}/transfer-ownership`, owner, {
      targetEmail: 'collab@share.test',
      targetName: 'Collab',
    });
    assert.equal(transfer.status, 200);
    assert.equal(transfer.json.doc.ownerEmail, 'collab@share.test');

    const prevOwnerCheck = await api(baseUrl, 'GET', `/api/docs/${doc.id}`, owner);
    assert.equal(prevOwnerCheck.json.role, 'editor');
    const newOwnerCheck = await api(baseUrl, 'GET', `/api/docs/${doc.id}`, collab);
    assert.equal(newOwnerCheck.json.role, 'owner');

    // Non-owner cannot transfer ownership back
    const badTransfer = await api(baseUrl, 'POST', `/api/docs/${doc.id}/transfer-ownership`, owner, {
      targetEmail: 'lead@share.test',
    });
    assert.equal(badTransfer.status, 403);

    // Activity feed recorded all actions chronologically
    const actRes = await api(baseUrl, 'GET', `/api/docs/${doc.id}/activity`, collab);
    assert.equal(actRes.status, 200);
    assert.ok(Array.isArray(actRes.json.activity));
    assert.ok(actRes.json.activity.length >= 3);
    assert.ok(actRes.json.activity.some((a: any) => a.action === 'ownership_transferred'));
  });
});

test('Duplicate document honors custom title and optional copyComments flag', async () => {
  await withServer(async ({ baseUrl }) => {
    const owner = await registerUser(baseUrl, 'copy@share.test', 'Copy Owner');
    const doc = (await api(baseUrl, 'POST', '/api/docs', owner, { kind: 'doc', title: 'Original Spec' })).json.doc;

    const commentRes = await api(baseUrl, 'POST', `/api/docs/${doc.id}/comments`, owner, {
      body: 'Keep this review note',
      anchorText: 'Original',
      authorName: 'Copy Owner',
      authorEmail: 'copy@share.test',
    });
    assert.equal(commentRes.status, 201);

    const copyWithout = await api(baseUrl, 'POST', `/api/docs/${doc.id}/duplicate`, owner, {
      title: 'Clean Copy',
      copyComments: false,
    });
    assert.equal(copyWithout.status, 201);
    assert.equal(copyWithout.json.doc.title, 'Clean Copy');
    const commentsWithout = await api(baseUrl, 'GET', `/api/docs/${copyWithout.json.doc.id}/comments`, owner);
    assert.equal(commentsWithout.json.threads.length, 0);

    const copyWith = await api(baseUrl, 'POST', `/api/docs/${doc.id}/duplicate`, owner, {
      title: 'Annotated Copy',
      copyComments: true,
    });
    assert.equal(copyWith.status, 201);
    assert.equal(copyWith.json.doc.title, 'Annotated Copy');
    const commentsWith = await api(baseUrl, 'GET', `/api/docs/${copyWith.json.doc.id}/comments`, owner);
    assert.equal(commentsWith.json.threads.length, 1);
    assert.equal(commentsWith.json.threads[0].comments[0].body, 'Keep this review note');
  });
});

test('Structured comment anchors, user mention search, and notifications lifecycle', async () => {
  await withServer(async ({ baseUrl }) => {
    const alice = await registerUser(baseUrl, 'alice@mentions.test', 'Alice Writer');
    const bob = await registerUser(baseUrl, 'bob@mentions.test', 'Bob Reviewer');

    const doc = (await api(baseUrl, 'POST', '/api/docs', alice, { kind: 'sheet', title: 'Q4 Forecast' })).json.doc;
    await api(baseUrl, 'PUT', `/api/docs/${doc.id}/permissions`, alice, {
      sharedWith: [{ email: 'bob@mentions.test', name: 'Bob Reviewer', role: 'commenter' }],
    });

    // Mention autocomplete user search
    const searchRes = await api(baseUrl, 'GET', '/api/users/search?q=bob&limit=5', alice);
    assert.equal(searchRes.status, 200);
    assert.ok(searchRes.json.users.some((u: any) => u.email === 'bob@mentions.test'));

    // Create comment with structured sheet anchor and @mention
    const commentRes = await api(baseUrl, 'POST', `/api/docs/${doc.id}/comments`, alice, {
      body: 'Hey @bob@mentions.test please verify this total',
      anchorText: '42000',
      anchorRef: 'Sheet1!C4',
      anchor: {
        kind: 'sheet',
        sheetId: 's1',
        rowId: 'row:3',
        colId: 'col:2',
        fallbackCell: 'C4',
      },
      mentions: ['bob@mentions.test'],
      authorName: 'Alice Writer',
      authorEmail: 'alice@mentions.test',
    });
    assert.equal(commentRes.status, 201);
    assert.equal(commentRes.json.thread.anchor.kind, 'sheet');
    assert.equal(commentRes.json.thread.anchor.sheetId, 's1');
    assert.equal(commentRes.json.thread.anchor.rowId, 'row:3');
    assert.equal(commentRes.json.thread.anchor.colId, 'col:2');

    // Bob receives mention notification
    const bobNotifs = await api(baseUrl, 'GET', '/api/notifications', bob);
    assert.equal(bobNotifs.status, 200);
    assert.ok(bobNotifs.json.unreadCount >= 1);
    const mentionNotif = bobNotifs.json.notifications.find((n: any) => n.type === 'mention' && n.docId === doc.id);
    assert.ok(mentionNotif);
    assert.equal(mentionNotif.read, false);

    // Mark single notification read
    const readOne = await api(baseUrl, 'POST', `/api/notifications/${mentionNotif.id}/read`, bob);
    assert.equal(readOne.status, 200);
    const afterReadOne = await api(baseUrl, 'GET', '/api/notifications', bob);
    assert.equal(afterReadOne.json.unreadCount, 0);

    // Bob replies -> Alice receives reply notification
    const replyRes = await api(baseUrl, 'POST', `/api/docs/${doc.id}/comments/${commentRes.json.thread.id}/replies`, bob, {
      body: 'Looks accurate @alice@mentions.test!',
      mentions: ['alice@mentions.test'],
      authorName: 'Bob Reviewer',
      authorEmail: 'bob@mentions.test',
    });
    assert.equal(replyRes.status, 201);

    const aliceNotifs = await api(baseUrl, 'GET', '/api/notifications', alice);
    assert.equal(aliceNotifs.status, 200);
    assert.ok(aliceNotifs.json.unreadCount >= 1);

    // Mark all read
    const readAll = await api(baseUrl, 'POST', '/api/notifications/read-all', alice);
    assert.equal(readAll.status, 200);
    const aliceAfter = await api(baseUrl, 'GET', '/api/notifications', alice);
    assert.equal(aliceAfter.json.unreadCount, 0);
  });
});
