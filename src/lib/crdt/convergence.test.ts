import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';

test('three offline Y.Doc clients converge to identical state after sync', () => {
  const a = new Y.Doc();
  const b = new Y.Doc();
  const c = new Y.Doc();

  // Seed shared sheet + text
  a.getText('doc').insert(0, 'Project Brief');
  a.getMap('cells').set('0:0', { value: '100' });

  // Sync initial state A -> B, C
  const init = Y.encodeStateAsUpdate(a);
  Y.applyUpdate(b, init);
  Y.applyUpdate(c, init);

  // Offline concurrent edits
  a.getText('doc').insert(13, ' — v1');
  a.getMap('cells').set('0:1', { value: '200' });

  b.getText('doc').insert(0, 'Draft: ');
  b.getMap('cells').set('1:0', { value: '300' });

  c.getMap('cells').set('1:1', { value: '=SUM(A1:B1)' });
  c.getArray('slides').push([{ id: 's1', notes: 'Opening' }]);

  // Reconnect full mesh exchange
  const ua = Y.encodeStateAsUpdate(a);
  const ub = Y.encodeStateAsUpdate(b);
  const uc = Y.encodeStateAsUpdate(c);

  Y.applyUpdate(a, ub);
  Y.applyUpdate(a, uc);
  Y.applyUpdate(b, ua);
  Y.applyUpdate(b, uc);
  Y.applyUpdate(c, ua);
  Y.applyUpdate(c, ub);

  assert.equal(a.getText('doc').toString(), b.getText('doc').toString());
  assert.equal(b.getText('doc').toString(), c.getText('doc').toString());
  assert.deepEqual(a.getMap('cells').toJSON(), b.getMap('cells').toJSON());
  assert.deepEqual(b.getMap('cells').toJSON(), c.getMap('cells').toJSON());
  assert.deepEqual(a.getArray('slides').toJSON(), c.getArray('slides').toJSON());
  assert.deepEqual(Y.encodeStateAsUpdate(a), Y.encodeStateAsUpdate(b));
  assert.deepEqual(Y.encodeStateAsUpdate(b), Y.encodeStateAsUpdate(c));
});
