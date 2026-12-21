import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidDocId,
  sanitizeUrl,
  sanitizeHtmlString,
  escapeCsvCell,
  isRoleAtLeast,
} from './sanitize';

test('isValidDocId blocks path traversal and unsafe characters', () => {
  assert.equal(isValidDocId('q4-architecture-brief'), true);
  assert.equal(isValidDocId('doc_12345'), true);
  assert.equal(isValidDocId('../secret'), false);
  assert.equal(isValidDocId('a/b'), false);
  assert.equal(isValidDocId(''), false);
});

test('sanitizeUrl allows safe protocols and blocks javascript/data HTML', () => {
  assert.equal(sanitizeUrl('https://example.com/path'), 'https://example.com/path');
  assert.equal(sanitizeUrl('/src/assets/images/test.jpg'), '/src/assets/images/test.jpg');
  assert.equal(sanitizeUrl('javascript:alert(1)'), '#');
  assert.equal(sanitizeUrl('data:text/html,<script>alert(1)</script>'), '#');
  assert.equal(sanitizeUrl('//evil.com/x'), '#');
});

test('sanitizeHtmlString strips scripts, handlers, and dangerous URLs', () => {
  const dirty = '<p onclick="evil()">Hello <script>alert(1)</script><a href="javascript:bad()">link</a><a href="https://example.com">ok</a></p>';
  const clean = sanitizeHtmlString(dirty);
  assert.ok(!clean.includes('<script'));
  assert.ok(!clean.includes('onclick'));
  assert.ok(!clean.includes('javascript:'));
  assert.ok(clean.includes('Hello'));
  assert.ok(clean.includes('href="https://example.com/"'));
});

test('escapeCsvCell neutralizes spreadsheet formula prefixes', () => {
  assert.equal(escapeCsvCell('=1+1'), "'=1+1");
  assert.equal(escapeCsvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(escapeCsvCell('normal text'), 'normal text');
});

test('isRoleAtLeast enforces permission hierarchy', () => {
  assert.equal(isRoleAtLeast('owner', 'editor'), true);
  assert.equal(isRoleAtLeast('editor', 'editor'), true);
  assert.equal(isRoleAtLeast('commenter', 'editor'), false);
  assert.equal(isRoleAtLeast('viewer', 'commenter'), false);
});
