import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildCompareHtml, diffLines, normalizeDocLines } from './suggestionDiff.ts';

describe('normalizeDocLines', () => {
  it('trims trailing whitespace and blank edge lines', () => {
    assert.deepEqual(normalizeDocLines('\n\na  \nb\r\n\n'), ['a', 'b']);
  });
});

describe('diffLines', () => {
  it('reports insertions, deletions, and equals', () => {
    const ops = diffLines(['a', 'b', 'c'], ['a', 'x', 'c', 'd']);
    assert.deepEqual(ops, [
      { type: 'equal', line: 'a' },
      { type: 'delete', line: 'b' },
      { type: 'insert', line: 'x' },
      { type: 'equal', line: 'c' },
      { type: 'insert', line: 'd' },
    ]);
  });

  it('handles empty sides', () => {
    assert.deepEqual(diffLines([], ['x']), [{ type: 'insert', line: 'x' }]);
    assert.deepEqual(diffLines(['x'], []), [{ type: 'delete', line: 'x' }]);
    assert.deepEqual(diffLines([], []), []);
  });
});

describe('buildCompareHtml', () => {
  it('materializes insert/delete suggestion spans and escapes text', () => {
    const html = buildCompareHtml({
      currentTitle: 'A <B>',
      targetTitle: 'C',
      ops: [
        { type: 'equal', line: 'same' },
        { type: 'delete', line: 'only <script>' },
        { type: 'insert', line: 'new & shiny' },
      ],
      createdAt: 42,
    });
    assert.ok(html.includes('data-suggestion-type="delete"'));
    assert.ok(html.includes('data-suggestion-type="insert"'));
    assert.ok(!html.includes('<script>'));
    assert.ok(html.includes('&lt;script&gt;'));
    assert.ok(html.includes('new &amp; shiny'));
  });
});
