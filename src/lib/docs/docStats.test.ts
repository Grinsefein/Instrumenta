import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildSeriesPalette,
  computeDocStats,
  DEFAULT_CHART_CSV,
  normalizeChartType,
  parseChartCsv,
} from './docStats';

describe('docStats', () => {
  it('computes zero stats for empty or whitespace text', () => {
    const empty = computeDocStats('   \n\t  ', 0, 0);
    assert.equal(empty.words, 0);
    assert.equal(empty.paragraphs, 0);
    assert.equal(empty.readingMinutes, 0);
    assert.equal(empty.readingTimeLabel, '0 min read');
  });

  it('computes words, chars, paragraphs, and reading time at 200 WPM', () => {
    const short = computeDocStats('Hello collaborative workspace\n\nSecond paragraph here.', 2, 1);
    assert.equal(short.words, 6);
    assert.equal(short.paragraphs, 2);
    assert.equal(short.headings, 2);
    assert.equal(short.charts, 1);
    assert.equal(short.readingMinutes, 1);
    assert.equal(short.readingTimeLabel, '< 1 min read');

    const longText = Array.from({ length: 620 }, () => 'word').join(' ');
    const longStats = computeDocStats(longText);
    assert.equal(longStats.words, 620);
    assert.equal(longStats.readingMinutes, 3);
    assert.equal(longStats.readingTimeLabel, '3 min read');
  });

  it('parses multi-series CSV with headers and currency formatting', () => {
    const parsed = parseChartCsv(DEFAULT_CHART_CSV);
    assert.deepEqual(parsed.series, ['Revenue', 'Target']);
    assert.equal(parsed.data.length, 4);
    assert.deepEqual(parsed.data[0], { label: 'Q1', Revenue: 142, Target: 120 });

    const headerless = parseChartCsv('Alpha, $1200\nBeta, 950');
    assert.deepEqual(headerless.series, ['Value']);
    assert.equal(headerless.data.length, 2);
    // Quoted comma handles currency cleanly
    const quoted = parseChartCsv('Item, Cost\n"Plan A", "$1,250"\n"Plan B", "$850"');
    assert.deepEqual(quoted.data[0], { label: 'Plan A', Cost: 1250 });
  });

  it('handles TSV data and invalid inputs gracefully', () => {
    const tsv = parseChartCsv('Month\tUsers\nJan\t100\nFeb\t180');
    assert.deepEqual(tsv.series, ['Users']);
    assert.deepEqual(tsv.data[1], { label: 'Feb', Users: 180 });
    assert.deepEqual(parseChartCsv(''), { series: [], data: [] });
    assert.equal(normalizeChartType('PIE'), 'pie');
    assert.equal(normalizeChartType('unknown'), 'bar');
    assert.equal(buildSeriesPalette('#137333')[0], '#137333');
  });
});
