export type DocChartType = 'bar' | 'line' | 'area' | 'pie';

export interface DocChartDataset {
  series: string[];
  data: Record<string, string | number>[];
}

export interface DocStats {
  words: number;
  chars: number;
  charsNoSpaces: number;
  paragraphs: number;
  headings: number;
  charts: number;
  readingMinutes: number;
  readingTimeLabel: string;
}

export const WORDS_PER_MINUTE = 200;

export const DEFAULT_CHART_CSV = `Quarter, Revenue, Target
Q1, 142, 120
Q2, 186, 165
Q3, 224, 210
Q4, 278, 250`;

export const CHART_PRESETS: { id: string; label: string; title: string; type: DocChartType; csv: string; caption: string }[] = [
  {
    id: 'revenue',
    label: 'Quarterly Revenue',
    title: 'Quarterly Revenue vs Target ($k)',
    type: 'bar',
    csv: DEFAULT_CHART_CSV,
    caption: 'FY 2026 forecast compared against board operating plan.',
  },
  {
    id: 'budget',
    label: 'Department Budget',
    title: 'Operating Spend by Department ($k)',
    type: 'pie',
    csv: `Department, Spend
Engineering, 185
Design, 58
Cloud Infra, 46
Security, 30
Operations, 34`,
    caption: 'Share of Q4 actual spend across core product functions.',
  },
  {
    id: 'adoption',
    label: 'Monthly Growth',
    title: 'Active Collaborative Teams',
    type: 'area',
    csv: `Month, Web, Android
Jul, 420, 145
Aug, 510, 210
Sep, 645, 290
Oct, 790, 385
Nov, 940, 490
Dec, 1120, 615`,
    caption: 'Monthly active teams synced across Web and Android editors.',
  },
];

export function computeDocStats(text: string, headings = 0, charts = 0): DocStats {
  const normalized = text.replace(/\r\n/g, '\n');
  const trimmed = normalized.trim();
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const chars = normalized.length;
  const charsNoSpaces = normalized.replace(/\s+/g, '').length;
  const paragraphs = trimmed
    ? normalized.split(/\n+/).map((p) => p.trim()).filter(Boolean).length
    : 0;

  let readingMinutes = 0;
  let readingTimeLabel = '0 min read';
  if (words > 0) {
    const exact = words / WORDS_PER_MINUTE;
    if (exact < 0.75) {
      readingMinutes = 1;
      readingTimeLabel = '< 1 min read';
    } else {
      readingMinutes = Math.max(1, Math.round(exact));
      readingTimeLabel = `${readingMinutes} min read`;
    }
  }

  return {
    words,
    chars,
    charsNoSpaces,
    paragraphs,
    headings,
    charts,
    readingMinutes,
    readingTimeLabel,
  };
}

function splitCsvLine(line: string): string[] {
  const delimiter = line.includes('\t') ? '\t' : ',';
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseNumeric(raw: string): number | null {
  const cleaned = raw.replace(/[$,%\s]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function parseChartCsv(raw: string): DocChartDataset {
  const lines = raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { series: [], data: [] };
  }

  const rows = lines.map(splitCsvLine);
  const first = rows[0];
  if (first.length < 2) {
    return { series: [], data: [] };
  }

  const firstLooksLikeHeader = first.slice(1).every((cell) => parseNumeric(cell) === null);
  const seriesCount = Math.max(...rows.map((r) => Math.max(1, r.length - 1)));
  const series: string[] = [];

  if (firstLooksLikeHeader) {
    for (let i = 0; i < seriesCount; i++) {
      series.push(first[i + 1]?.trim() || `Series ${i + 1}`);
    }
  } else {
    for (let i = 0; i < seriesCount; i++) {
      series.push(seriesCount === 1 ? 'Value' : `Series ${i + 1}`);
    }
  }

  const startIdx = firstLooksLikeHeader ? 1 : 0;
  const data: Record<string, string | number>[] = [];

  for (let r = startIdx; r < rows.length; r++) {
    const cells = rows[r];
    const label = cells[0]?.trim();
    if (!label) continue;
    const entry: Record<string, string | number> = { label };
    let hasNumeric = false;
    for (let s = 0; s < series.length; s++) {
      const val = parseNumeric(cells[s + 1] ?? '');
      if (val !== null) {
        entry[series[s]] = val;
        hasNumeric = true;
      } else {
        entry[series[s]] = 0;
      }
    }
    if (hasNumeric) {
      data.push(entry);
    }
  }

  return { series, data };
}

export function normalizeChartType(raw?: string | null): DocChartType {
  const lower = (raw ?? '').trim().toLowerCase();
  if (lower === 'line' || lower === 'area' || lower === 'pie' || lower === 'bar') {
    return lower;
  }
  return 'bar';
}

export function buildSeriesPalette(accent: string): string[] {
  const normalized = /^#[0-9a-fA-F]{6}$/.test(accent) ? accent.toUpperCase() : '#0B57D0';
  const base = [normalized, '#137333', '#C2591A', '#7C3AED', '#0F766E', '#B3261E'];
  return Array.from(new Set(base));
}
