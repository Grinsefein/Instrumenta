import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { summarizeMarkSets } from './selectionStyle.ts';
import { findMatches } from './findReplace.ts';
import { bibtexEntryToCsl, formatBibliographyEntry, formatCitation, parseBibtex } from './bibtex.ts';
import { DEFAULT_SUBSTITUTIONS, computeSubstitutionEdit, transformTypedText } from './smartQuotes.ts';

describe('summarizeMarkSets (mixed-selection display)', () => {
  const bold = { type: 'bold' };
  const plain: { type: string }[] = [];
  const ts = (fontSize?: string, fontFamily?: string) => ({
    type: 'textStyle',
    attrs: { ...(fontSize ? { fontSize } : {}), ...(fontFamily ? { fontFamily } : {}) },
  });

  it('reports mixed when only part of the selection is bold', () => {
    const s = summarizeMarkSets([[bold], plain]);
    assert.equal(s.bold, 'mixed');
    assert.equal(s.italic, false);
  });

  it('reports uniform states and blank (null) font size when mixed or partially unset', () => {
    const uniform = summarizeMarkSets([[bold, ts('14px')], [bold, ts('14px')]]);
    assert.equal(uniform.bold, true);
    assert.equal(uniform.fontSize, '14px');
    const mixed = summarizeMarkSets([[ts('14px')], [ts('16px')]]);
    assert.equal(mixed.fontSize, null);
    assert.deepEqual(mixed.fontSizes, ['14px', '16px']);
    const partial = summarizeMarkSets([[ts('18px', 'Lora')], plain]);
    assert.equal(partial.fontSize, null);
    assert.equal(partial.fontFamily, null);
    assert.deepEqual(partial.fontSizes, ['18px']);
  });
});

describe('findMatches', () => {
  const segments = [
    { text: 'Hello ', from: 0 },
    { text: 'world', from: 6 },
    { text: ' hello Café', from: 11 },
  ];

  it('finds case-insensitive matches across segments with doc positions', () => {
    const { matches } = findMatches(segments, { query: 'hello', matchCase: false, useRegex: false, matchDiacritics: false });
    assert.equal(matches.length, 2);
    assert.deepEqual(matches[0], { from: 0, to: 5, text: 'Hello' });
    assert.equal(matches[1].from, 12);
  });

  it('matches accents insensitively when matchDiacritics is false and strictly when true', () => {
    const insensitive = findMatches(segments, { query: 'cafe', matchCase: false, useRegex: false, matchDiacritics: false });
    assert.equal(insensitive.matches.length, 1);
    assert.equal(insensitive.matches[0].text, 'Café');

    const strictMiss = findMatches(segments, { query: 'cafe', matchCase: false, useRegex: false, matchDiacritics: true });
    assert.equal(strictMiss.matches.length, 0);

    const strictHit = findMatches(segments, { query: 'café', matchCase: false, useRegex: false, matchDiacritics: true });
    assert.equal(strictHit.matches.length, 1);
    assert.equal(strictHit.matches[0].text, 'Café');
  });

  it('supports regex with whole-word boundaries and reports bad patterns', () => {
    const r = findMatches(segments, { query: '\\d+', matchCase: true, useRegex: true, matchDiacritics: false });
    assert.equal(r.matches.length, 0);
    const bad = findMatches(segments, { query: '([', matchCase: true, useRegex: true, matchDiacritics: false });
    assert.ok(bad.error);
    const whole = findMatches([{ text: 'cat scatter cat', from: 0 }], { query: 'cat', matchCase: true, useRegex: false, matchDiacritics: false, wholeWord: true });
    assert.equal(whole.matches.length, 2);
  });
});

describe('bibtex', () => {
  it('parses entries, authors, and renders citations + bibliography', () => {
    const entries = parseBibtex(`
      @article{doe2020,
        author = {Doe, Jane and Smith, John and Lee, Kim},
        title = {On Widgets},
        journal = {Journal of Widgets},
        year = {2020}
      }
    `);
    assert.equal(entries.length, 1);
    const csl = bibtexEntryToCsl(entries[0]);
    assert.equal(csl.type, 'article-journal');
    assert.equal(formatCitation(csl), '(Doe et al., 2020)');
    assert.ok(formatBibliographyEntry(csl).startsWith('Doe, J.,'));
    assert.ok(formatBibliographyEntry(csl).includes('(2020). On Widgets.'));
  });
});

describe('smartQuotes + substitutions', () => {
  const prefs = { smartQuotes: true, substitutions: DEFAULT_SUBSTITUTIONS };

  it('curls quotes based on preceding character', () => {
    assert.equal(transformTypedText('', '"Hi"', prefs), '\u201cHi\u201d');
    assert.equal(transformTypedText('say ', '"hi"', prefs), '\u201chi\u201d');
    assert.equal(transformTypedText('', "it's", prefs), 'it\u2019s');
  });

  it('computes deleteBack so multi-keystroke substitutions replace the full trigger', () => {
    assert.deepEqual(computeSubstitutionEdit('a', '-', prefs), { deleteBack: 0, text: '-' });
    assert.deepEqual(computeSubstitutionEdit('a-', '-', prefs), { deleteBack: 1, text: '\u2013' });
    assert.deepEqual(computeSubstitutionEdit('..', '.', prefs), { deleteBack: 2, text: '\u2026' });
    assert.deepEqual(computeSubstitutionEdit('(c', ')', prefs), { deleteBack: 2, text: '\u00a9' });
    assert.equal(transformTypedText('', '...', prefs), '\u2026');
    assert.equal(transformTypedText('', '(c)', prefs), '\u00a9');
  });
});
