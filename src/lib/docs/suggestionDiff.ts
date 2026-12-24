export interface DiffOp {
  type: 'equal' | 'insert' | 'delete';
  line: string;
}

export function normalizeDocLines(text: string): string[] {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\s+$/g, ''));
  while (lines.length > 0 && lines[0] === '') lines.shift();
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/**
 * Line diff via LCS dynamic programming (shortest edit script, equivalent to
 * the Myers result for line arrays). Common prefix/suffix are trimmed first
 * so the quadratic core only spans the changed region.
 */
export function diffLines(current: string[], target: string[]): DiffOp[] {
  let start = 0;
  while (start < current.length && start < target.length && current[start] === target[start]) {
    start++;
  }
  let endA = current.length;
  let endB = target.length;
  while (endA > start && endB > start && current[endA - 1] === target[endB - 1]) {
    endA--;
    endB--;
  }

  const ops: DiffOp[] = [];
  for (let i = 0; i < start; i++) ops.push({ type: 'equal', line: current[i] });

  const a = current.slice(start, endA);
  const b = target.slice(start, endB);
  const n = a.length;
  const m = b.length;

  if (n * m > 4_000_000) {
    // Very large changed region: fall back to delete-all / insert-all.
    for (const line of a) ops.push({ type: 'delete', line });
    for (const line of b) ops.push({ type: 'insert', line });
  } else if (n === 0) {
    for (const line of b) ops.push({ type: 'insert', line });
  } else if (m === 0) {
    for (const line of a) ops.push({ type: 'delete', line });
  } else {
    const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) {
        ops.push({ type: 'equal', line: a[i] });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ type: 'delete', line: a[i] });
        i++;
      } else {
        ops.push({ type: 'insert', line: b[j] });
        j++;
      }
    }
    while (i < n) ops.push({ type: 'delete', line: a[i++] });
    while (j < m) ops.push({ type: 'insert', line: b[j++] });
  }

  for (let i = endA; i < current.length; i++) ops.push({ type: 'equal', line: current[i] });
  return ops;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface CompareHtmlInput {
  currentTitle: string;
  targetTitle: string;
  ops: DiffOp[];
  createdAt?: number;
}

/**
 * Materialize a line diff as Suggesting-mode HTML: unchanged lines plain,
 * removed lines wrapped in `delete` suggestion spans, added lines in
 * `insert` suggestion spans. Parsed back into real suggestion marks by
 * SuggestionExtension's parseHTML rules when the new doc is opened.
 */
export function buildCompareHtml(input: CompareHtmlInput): string {
  const createdAt = input.createdAt ?? Date.now();
  const parts: string[] = [];
  parts.push(`<h1>Comparison: ${escapeHtml(input.currentTitle)} vs ${escapeHtml(input.targetTitle)}</h1>`);
  parts.push(
    `<p>Lines only in <strong>${escapeHtml(input.currentTitle)}</strong> are marked as deletions. Lines only in <strong>${escapeHtml(input.targetTitle)}</strong> are marked as insertions. Accept or reject each suggestion to apply the change.</p>`,
  );
  let delCount = 0;
  let insCount = 0;
  for (const op of input.ops) {
    const line = op.line === '' ? ' ' : op.line;
    if (op.type === 'equal') {
      parts.push(`<p>${escapeHtml(line)}</p>`);
    } else if (op.type === 'delete') {
      delCount++;
      parts.push(
        `<p><span data-suggestion-id="cmp-del-${delCount}" data-suggestion-type="delete" data-suggestion-author-id="compare" data-suggestion-author-name="Compare" data-suggestion-created-at="${createdAt}">${escapeHtml(line)}</span></p>`,
      );
    } else {
      insCount++;
      parts.push(
        `<p><span data-suggestion-id="cmp-ins-${insCount}" data-suggestion-type="insert" data-suggestion-author-id="compare" data-suggestion-author-name="Compare" data-suggestion-created-at="${createdAt}">${escapeHtml(line)}</span></p>`,
      );
    }
  }
  if (input.ops.length === 0) {
    parts.push('<p>(Both documents are empty.)</p>');
  }
  return parts.join('\n');
}
