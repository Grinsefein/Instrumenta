export type DocOrientation = 'portrait' | 'landscape';
export type DocMarginPreset = 'normal' | 'narrow' | 'wide';
export type DocPageNumberPos = 'off' | 'bottom-right' | 'bottom-center' | 'top-right';
export type DocLineSpacing = '1' | '1.15' | '1.5' | '2';
export type DocColumns = 1 | 2 | 3;
export type DocPagelessWidth = 'narrow' | 'medium' | 'wide';

export const PAGELESS_WIDTHS: Record<DocPagelessWidth, number> = {
  narrow: 640,
  medium: 900,
  wide: 1200,
};

export interface DocCustomMargins {
  topPx: number;
  bottomPx: number;
  leftPx: number;
  rightPx: number;
}

export const MARGIN_PRESETS: Record<DocMarginPreset, { label: string; topPx: number; bottomPx: number; sidePx: number }> = {
  normal: { label: 'Normal', topPx: 64, bottomPx: 64, sidePx: 64 },
  narrow: { label: 'Narrow', topPx: 36, bottomPx: 36, sidePx: 36 },
  wide: { label: 'Wide', topPx: 88, bottomPx: 88, sidePx: 96 },
};

export const DOC_LANGUAGES: { code: string; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'de', label: 'Deutsch' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
  { code: 'it', label: 'Italiano' },
  { code: 'nl', label: 'Nederlands' },
  { code: 'pt', label: 'Português' },
  { code: 'pl', label: 'Polski' },
  { code: 'sv', label: 'Svenska' },
  { code: 'ja', label: '日本語' },
  { code: 'zh', label: '中文' },
];

export const SYMBOL_CATEGORIES: { label: string; items: string[] }[] = [
  { label: 'Punctuation', items: ['—', '–', '…', '“', '”', '‘', '’', '«', '»', '•', '·', '§', '¶', '†', '‡', '©', '®', '™'] },
  { label: 'Currency', items: ['$', '€', '£', '¥', 'CHF', '¢', '₹', '₩', '₺', '₽', '₿'] },
  { label: 'Math', items: ['±', '×', '÷', '≠', '≈', '≤', '≥', '∞', '√', '∑', '∏', '∫', 'Δ', '∂', '°', '′', '″', '½', '¼', '¾'] },
  { label: 'Arrows', items: ['→', '←', '↑', '↓', '↔', '↕', '⇒', '⇐', '⇔', '↗', '↘', '↩', '↪', '⟳'] },
  { label: 'Checks & Stars', items: ['✓', '✔', '✗', '✘', '★', '☆', '◆', '◇', '■', '□', '●', '○', '▲', '▼', '⚠', 'ℹ'] },
  { label: 'Greek', items: ['α', 'β', 'γ', 'δ', 'ε', 'θ', 'λ', 'μ', 'π', 'ρ', 'σ', 'τ', 'φ', 'ω', 'Ω', 'Σ'] },
];

export interface BuildingBlockDef {
  id: string;
  label: string;
  description: string;
  html: string;
}

export const BUILDING_BLOCKS: BuildingBlockDef[] = [
  {
    id: 'meeting-notes',
    label: 'Meeting notes',
    description: 'Attendees, agenda, notes & action items',
    html: `<h2>Meeting Notes</h2><p><strong>Date:</strong> ${new Date().toLocaleDateString()} &nbsp;·&nbsp; <strong>Attendees:</strong> @Team</p><h3>Agenda</h3><ul><li>Review open milestones</li><li>Unblock priority items</li></ul><h3>Notes</h3><p>Capture key decisions and discussion points here.</p><h3>Action Items</h3><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Follow up with stakeholders</p></li></ul>`,
  },
  {
    id: 'product-roadmap',
    label: 'Product roadmap',
    description: 'Quarter, initiative, owner & status table',
    html: `<h2>Product Roadmap</h2><table><thead><tr><th>Initiative</th><th>Owner</th><th>Target</th><th>Status</th></tr></thead><tbody><tr><td>Core Pagination Polish</td><td>Product</td><td>Q1</td><td>Complete</td></tr><tr><td>Collaboration Sync</td><td>Platform</td><td>Q2</td><td>In progress</td></tr><tr><td>Mobile Reading Mode</td><td>Design</td><td>Q2</td><td>Planned</td></tr></tbody></table>`,
  },
  {
    id: 'review-tracker',
    label: 'Review tracker',
    description: 'Reviewer, decision & notes matrix',
    html: `<h2>Review Tracker</h2><table><thead><tr><th>Reviewer</th><th>Area</th><th>Decision</th><th>Notes</th></tr></thead><tbody><tr><td>Reviewer A</td><td>Technical</td><td>Pending</td><td>Verify edge cases</td></tr><tr><td>Reviewer B</td><td>Design</td><td>Pending</td><td>Check spacing &amp; hierarchy</td></tr></tbody></table>`,
  },
  {
    id: 'email-draft',
    label: 'Email draft',
    description: 'To, Subject & message structure',
    html: `<table><tbody><tr><th>To</th><td>team@example.com</td></tr><tr><th>Subject</th><td>Project status update</td></tr></tbody></table><p>Hi team,</p><p>Sharing a brief update on this week's milestones, blockers, and next steps.</p><p>Best regards,</p>`,
  },
  {
    id: 'pros-cons',
    label: 'Pros & Cons',
    description: 'Two-column decision comparison table',
    html: `<h2>Decision Comparison</h2><table><thead><tr><th>Option / Aspect</th><th>Pros</th><th>Cons</th></tr></thead><tbody><tr><td>Approach A</td><td>Fast delivery, low risk</td><td>Limited extensibility</td></tr><tr><td>Approach B</td><td>Scalable long-term architecture</td><td>Higher upfront effort</td></tr></tbody></table>`,
  },
  {
    id: 'rfc-header',
    label: 'Technical spec header',
    description: 'Author, status, summary & goals block',
    html: `<h2>Specification Overview</h2><table><tbody><tr><th>Author</th><td>Engineering Team</td></tr><tr><th>Status</th><td>Draft</td></tr><tr><th>Summary</th><td>Concise statement of the problem and proposed solution.</td></tr></tbody></table>`,
  },
];

export const CODE_BLOCK_LANGUAGES: { label: string; sample: string }[] = [
  { label: 'Plain text', sample: '// Add snippet here' },
  { label: 'TypeScript / JS', sample: 'export function greet(name: string): string {\n  return `Hello, ${name}`;\n}' },
  { label: 'Python', sample: 'def greet(name: str) -> str:\n    return f"Hello, {name}"' },
  { label: 'SQL', sample: 'SELECT id, title, updated_at\nFROM documents\nORDER BY updated_at DESC\nLIMIT 10;' },
  { label: 'HTML', sample: '<section class="card">\n  <h2>Title</h2>\n  <p>Content</p>\n</section>' },
  { label: 'CSS', sample: '.paper {\n  background: #ffffff;\n  box-shadow: 0 1px 3px rgba(60, 64, 67, 0.12);\n}' },
  { label: 'JSON', sample: '{\n  "status": "ok",\n  "version": 1\n}' },
  { label: 'Bash', sample: '#!/usr/bin/env bash\nnpm run build && npm test' },
];

export function transformCase(text: string, mode: 'lower' | 'upper' | 'title'): string {
  if (mode === 'lower') return text.toLocaleLowerCase();
  if (mode === 'upper') return text.toLocaleUpperCase();
  return text.replace(/\S+/g, (word) => word.charAt(0).toLocaleUpperCase() + word.slice(1).toLocaleLowerCase());
}

export interface SpellIssue {
  id: string;
  kind: 'spelling' | 'grammar' | 'spacing';
  word: string;
  suggestion: string;
  message: string;
  context: string;
}

const COMMON_TYPOS: Record<string, string> = {
  teh: 'the',
  recieve: 'receive',
  seperate: 'separate',
  occured: 'occurred',
  definately: 'definitely',
  accomodate: 'accommodate',
  untill: 'until',
  wich: 'which',
  beleive: 'believe',
  enviroment: 'environment',
  langauge: 'language',
  goverment: 'government',
  calender: 'calendar',
  necesary: 'necessary',
  adress: 'address',
  beggining: 'beginning',
  commited: 'committed',
  existance: 'existence',
  foriegn: 'foreign',
  occassion: 'occasion',
  tommorow: 'tomorrow',
  wiht: 'with',
  thier: 'their',
  becuase: 'because',
};

export function runSpellAndGrammarScan(fullText: string, ignoredWords: Set<string>): SpellIssue[] {
  const issues: SpellIssue[] = [];
  const seen = new Set<string>();

  const snippetAround = (idx: number, len: number) => {
    const start = Math.max(0, idx - 22);
    const end = Math.min(fullText.length, idx + len + 22);
    return fullText.slice(start, end).replace(/\s+/g, ' ').trim();
  };

  // Common misspellings
  const wordRegex = /\b[A-Za-z]+\b/g;
  let m: RegExpExecArray | null;
  while ((m = wordRegex.exec(fullText)) !== null) {
    const raw = m[0];
    const lower = raw.toLowerCase();
    if (ignoredWords.has(lower)) continue;
    const fix = COMMON_TYPOS[lower];
    if (fix) {
      const replacement = raw[0] === raw[0].toUpperCase() ? fix[0].toUpperCase() + fix.slice(1) : fix;
      const key = `typo:${lower}:${m.index}`;
      if (!seen.has(key)) {
        seen.add(key);
        issues.push({
          id: key,
          kind: 'spelling',
          word: raw,
          suggestion: replacement,
          message: `Possible spelling mistake: "${raw}"`,
          context: snippetAround(m.index, raw.length),
        });
      }
    }
  }

  // Doubled consecutive words ("the the")
  const dupRegex = /\b([A-Za-z]+)\s+\1\b/gi;
  while ((m = dupRegex.exec(fullText)) !== null) {
    const lower = m[1].toLowerCase();
    if (ignoredWords.has(lower)) continue;
    const key = `dup:${m.index}`;
    issues.push({
      id: key,
      kind: 'grammar',
      word: m[0],
      suggestion: m[1],
      message: `Repeated word: "${m[0]}"`,
      context: snippetAround(m.index, m[0].length),
    });
  }

  // Double spaces inside sentences
  const spaceRegex = /[^\s]\s{2,}[^\s]/g;
  while ((m = spaceRegex.exec(fullText)) !== null) {
    const key = `sp:${m.index}`;
    issues.push({
      id: key,
      kind: 'spacing',
      word: m[0],
      suggestion: m[0].replace(/\s{2,}/g, ' '),
      message: 'Multiple consecutive spaces',
      context: snippetAround(m.index, m[0].length),
    });
    if (issues.length >= 40) break;
  }

  return issues.slice(0, 40);
}

export const SHORTCUT_GROUPS: { title: string; items: { label: string; keys: string }[] }[] = [
  {
    title: 'File & Navigation',
    items: [
      { label: 'Search the menus', keys: 'Alt+/' },
      { label: 'Open file picker', keys: 'Ctrl+O' },
      { label: 'Print / Save PDF', keys: 'Ctrl+P' },
      { label: 'Version history', keys: 'Ctrl+Alt+Shift+H' },
      { label: 'Keyboard shortcuts', keys: 'Ctrl+/' },
    ],
  },
  {
    title: 'Editing',
    items: [
      { label: 'Undo', keys: 'Ctrl+Z' },
      { label: 'Redo', keys: 'Ctrl+Y' },
      { label: 'Cut / Copy / Paste', keys: 'Ctrl+X / C / V' },
      { label: 'Paste without formatting', keys: 'Ctrl+Shift+V' },
      { label: 'Select all', keys: 'Ctrl+A' },
      { label: 'Find and replace', keys: 'Ctrl+H' },
    ],
  },
  {
    title: 'Text Formatting',
    items: [
      { label: 'Bold / Italic / Underline', keys: 'Ctrl+B / I / U' },
      { label: 'Strikethrough', keys: 'Alt+Shift+5' },
      { label: 'Clear formatting', keys: 'Ctrl+\\' },
      { label: 'Insert link', keys: 'Ctrl+K' },
      { label: 'Insert page break', keys: 'Ctrl+Enter' },
    ],
  },
  {
    title: 'View & Tools',
    items: [
      { label: 'Toggle outline sidebar', keys: 'Ctrl+Alt+A' },
      { label: 'Non-printing characters', keys: 'Ctrl+Shift+P' },
      { label: 'Word count', keys: 'Ctrl+Shift+C' },
      { label: 'Add comment', keys: 'Ctrl+Alt+M' },
    ],
  },
];
