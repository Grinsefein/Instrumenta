import type { NumberFormatKind } from '../types';

export interface LocaleConfig {
  code: string;
  intlLocale: string;
  decimalSep: '.' | ',';
  thousandsSep: ',' | '.' | ' ';
  argSep: ',' | ';';
  currencySymbol: string;
  currencyCode: string;
  dateOrder: 'MDY' | 'DMY' | 'YMD';
}

const LOCALE_CONFIGS: Record<string, LocaleConfig> = {
  'en-US': {
    code: 'en-US',
    intlLocale: 'en-US',
    decimalSep: '.',
    thousandsSep: ',',
    argSep: ',',
    currencySymbol: '$',
    currencyCode: 'USD',
    dateOrder: 'MDY',
  },
  'en-GB': {
    code: 'en-GB',
    intlLocale: 'en-GB',
    decimalSep: '.',
    thousandsSep: ',',
    argSep: ',',
    currencySymbol: '£',
    currencyCode: 'GBP',
    dateOrder: 'DMY',
  },
  'de-DE': {
    code: 'de-DE',
    intlLocale: 'de-DE',
    decimalSep: ',',
    thousandsSep: '.',
    argSep: ';',
    currencySymbol: '€',
    currencyCode: 'EUR',
    dateOrder: 'DMY',
  },
  'fr-FR': {
    code: 'fr-FR',
    intlLocale: 'fr-FR',
    decimalSep: ',',
    thousandsSep: ' ',
    argSep: ';',
    currencySymbol: '€',
    currencyCode: 'EUR',
    dateOrder: 'DMY',
  },
  'es-ES': {
    code: 'es-ES',
    intlLocale: 'es-ES',
    decimalSep: ',',
    thousandsSep: '.',
    argSep: ';',
    currencySymbol: '€',
    currencyCode: 'EUR',
    dateOrder: 'DMY',
  },
};

export function extractLocaleCode(labelOrCode?: string): string {
  if (!labelOrCode) return 'en-US';
  const m = /\(([a-z]{2}-[A-Z]{2})\)/.exec(labelOrCode);
  if (m && LOCALE_CONFIGS[m[1]]) return m[1];
  if (LOCALE_CONFIGS[labelOrCode]) return labelOrCode;
  if (labelOrCode.toLowerCase().startsWith('de')) return 'de-DE';
  if (labelOrCode.toLowerCase().startsWith('fr')) return 'fr-FR';
  if (labelOrCode.toLowerCase().startsWith('es')) return 'es-ES';
  if (labelOrCode.toLowerCase().includes('gb') || labelOrCode.toLowerCase().includes('uk')) return 'en-GB';
  return 'en-US';
}

export function getLocaleConfig(labelOrCode?: string): LocaleConfig {
  return LOCALE_CONFIGS[extractLocaleCode(labelOrCode)] ?? LOCALE_CONFIGS['en-US'];
}

/**
 * Decimal-safe rounding to 15 significant digits to eliminate IEEE-754 noise
 * such as 0.1 + 0.2 === 0.30000000000000004.
 */
export function roundSig15(n: number): number {
  if (!Number.isFinite(n) || n === 0) return n === 0 ? 0 : n;
  const rounded = Number(n.toPrecision(15));
  if (Math.abs(rounded) < 1e-14) return 0;
  return rounded;
}

/**
 * Exact decimal rounding for common places (0..10) using scaled integers when safe.
 */
export function roundToPlaces(n: number, places = 0): number {
  if (!Number.isFinite(n)) return n;
  const p = Math.trunc(places);
  if (p >= 0 && p <= 10) {
    const factor = 10 ** p;
    const scaled = Number((n * factor).toPrecision(15));
    return roundSig15(Math.round(scaled) / factor);
  }
  const factor = 10 ** p;
  return roundSig15(Math.round(n * factor) / factor);
}

export function roundUpToPlaces(n: number, places = 0): number {
  if (!Number.isFinite(n) || n === 0) return 0;
  const p = Math.trunc(places);
  const factor = 10 ** p;
  const scaled = Number((Math.abs(n) * factor).toPrecision(15));
  const up = Math.ceil(scaled - 1e-12) / factor;
  return roundSig15(n < 0 ? -up : up);
}

export function roundDownToPlaces(n: number, places = 0): number {
  if (!Number.isFinite(n) || n === 0) return 0;
  const p = Math.trunc(places);
  const factor = 10 ** p;
  const scaled = Number((Math.abs(n) * factor).toPrecision(15));
  const down = Math.floor(scaled + 1e-12) / factor;
  return roundSig15(n < 0 ? -down : down);
}

export function safeAdd(a: number, b: number): number {
  return roundSig15(a + b);
}

export function safeSub(a: number, b: number): number {
  return roundSig15(a - b);
}

export function safeMul(a: number, b: number): number {
  return roundSig15(a * b);
}

export function safeDiv(a: number, b: number): number {
  if (b === 0) return NaN;
  return roundSig15(a / b);
}

/**
 * Converts a canonical formula ("," arg separator, "." decimal) into a locale
 * display formula (e.g. ";" arg separator, "," decimal for de-DE) without touching strings.
 */
export function localizeFormula(formula: string, locale?: string): string {
  const cfg = getLocaleConfig(locale);
  if (!formula.startsWith('=') || (cfg.argSep === ',' && cfg.decimalSep === '.')) return formula;
  let out = '';
  let inStr = false;
  for (let i = 0; i < formula.length; i++) {
    const ch = formula[i];
    if (ch === '"') {
      out += ch;
      if (inStr && formula[i + 1] === '"') {
        out += '"';
        i++;
      } else {
        inStr = !inStr;
      }
      continue;
    }
    if (inStr) {
      out += ch;
      continue;
    }
    if (ch === ',') {
      out += cfg.argSep;
    } else if (ch === '.' && /[0-9]/.test(formula[i - 1] ?? '') && /[0-9]/.test(formula[i + 1] ?? '')) {
      out += cfg.decimalSep;
    } else {
      out += ch;
    }
  }
  return out;
}

/**
 * Converts a locale-formatted user formula (e.g. "=SUMME(A1;B1)" or "=SUM(A1;1,5)")
 * into canonical parser form ("," arg sep, "." decimal sep) without touching strings.
 */
export function canonicalizeFormula(formula: string, locale?: string): string {
  const cfg = getLocaleConfig(locale);
  if (!formula.startsWith('=') || (cfg.argSep === ',' && cfg.decimalSep === '.')) return formula;
  let out = '';
  let inStr = false;
  for (let i = 0; i < formula.length; i++) {
    const ch = formula[i];
    if (ch === '"') {
      out += ch;
      if (inStr && formula[i + 1] === '"') {
        out += '"';
        i++;
      } else {
        inStr = !inStr;
      }
      continue;
    }
    if (inStr) {
      out += ch;
      continue;
    }
    if (ch === cfg.argSep) {
      out += ',';
    } else if (ch === cfg.decimalSep && /[0-9]/.test(formula[i - 1] ?? '') && /[0-9]/.test(formula[i + 1] ?? '')) {
      out += '.';
    } else {
      out += ch;
    }
  }
  return out;
}

const EXCEL_NAMED_COLORS: Record<string, string> = {
  red: '#C5221F',
  green: '#137333',
  blue: '#1967D2',
  yellow: '#B06000',
  magenta: '#9334E6',
  cyan: '#007B83',
  black: '#1F1F1F',
  white: '#FFFFFF',
  gray: '#5F6368',
  grey: '#5F6368',
};

export interface FormattedPatternResult {
  text: string;
  color?: string;
}

function splitPatternSections(pattern: string): string[] {
  const sections: string[] = [];
  let cur = '';
  let inQuote = false;
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '"') {
      inQuote = !inQuote;
      cur += ch;
    } else if (ch === ';' && !inQuote) {
      sections.push(cur);
      cur = '';
    } else if (ch === '\\' && i + 1 < pattern.length) {
      cur += ch + pattern[++i];
    } else {
      cur += ch;
    }
  }
  sections.push(cur);
  return sections;
}

function extractColorAndClean(section: string): { clean: string; color?: string } {
  let color: string | undefined;
  const clean = section.replace(/\[([^\]]+)\]/g, (_m, tag: string) => {
    const lower = tag.trim().toLowerCase();
    if (EXCEL_NAMED_COLORS[lower]) {
      color = EXCEL_NAMED_COLORS[lower];
      return '';
    }
    if (/^#[0-9a-f]{3,6}$/i.test(lower)) {
      color = tag.trim();
      return '';
    }
    return '';
  });
  return { clean, color };
}

function formatDateByPattern(d: Date, pattern: string): string {
  const yyyy = String(d.getFullYear());
  const yy = yyyy.slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const m = String(d.getMonth() + 1);
  const dd = String(d.getDate()).padStart(2, '0');
  const day = String(d.getDate());
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fullMonthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  return pattern.replace(
    /yyyy|yy|mmmm|mmm|mm|m|dd|d|hh|HH|ss|SS/g,
    (tok) => {
      switch (tok.toLowerCase()) {
        case 'yyyy': return yyyy;
        case 'yy': return yy;
        case 'mmmm': return fullMonthNames[d.getMonth()];
        case 'mmm': return monthNames[d.getMonth()];
        case 'mm': return mm;
        case 'm': return m;
        case 'dd': return dd;
        case 'd': return day;
        case 'hh': return hh;
        case 'ss': return ss;
        default: return tok;
      }
    },
  ).replace(/:m(?![a-z])/gi, `:${min}`);
}

/**
 * Full Excel-style number/date format pattern renderer.
 * Supports multi-section formats (positive;negative;zero;text), color tokens like [Red],
 * currency symbols (€, $, £), thousands separators, decimal precision, percent scaling,
 * quoted literals, and date patterns (yyyy-mm-dd, dd.mm.yyyy, mmm d, yyyy).
 */
export function formatWithPattern(
  value: number | string | boolean | null,
  pattern: string,
  locale?: string,
): FormattedPatternResult {
  const cfg = getLocaleConfig(locale);
  if (value === null || value === undefined || value === '') return { text: '' };
  if (typeof value === 'boolean') return { text: value ? 'TRUE' : 'FALSE' };

  const sections = splitPatternSections(pattern);

  // Text value handling
  if (typeof value === 'string') {
    const asDate = /^\d{4}-\d{2}-\d{2}/.test(value) ? new Date(value) : null;
    if (asDate && !Number.isNaN(asDate.getTime()) && /[ydm]/i.test(pattern) && !/[#0]/.test(pattern)) {
      const { clean, color } = extractColorAndClean(sections[0]);
      return { text: formatDateByPattern(asDate, clean.replace(/"/g, '')), color };
    }
    if (sections.length >= 4) {
      const { clean, color } = extractColorAndClean(sections[3]);
      return { text: clean.replace(/@/g, value).replace(/"/g, ''), color };
    }
    return { text: value };
  }

  if (!Number.isFinite(value)) return { text: '#NUM!' };

  // Date pattern on numeric timestamp
  if (/[yd]/i.test(pattern) && !/[#0]/.test(pattern)) {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) {
      const { clean, color } = extractColorAndClean(sections[0]);
      return { text: formatDateByPattern(d, clean.replace(/"/g, '')), color };
    }
  }

  let selectedSection = sections[0];
  let absNum = Math.abs(value);
  let implicitMinus = false;

  if (value < 0) {
    if (sections.length >= 2) {
      selectedSection = sections[1];
    } else {
      selectedSection = sections[0];
      implicitMinus = true;
    }
  } else if (value === 0 && sections.length >= 3) {
    selectedSection = sections[2];
  }

  const { clean, color } = extractColorAndClean(selectedSection);

  // Check for quoted or literal text-only zero section (e.g. "-" or "Zero")
  if (!/[#0?]/.test(clean)) {
    return { text: clean.replace(/"([^"]*)"/g, '$1').replace(/\\(.)/g, '$1'), color };
  }

  const isPercent = /%(?![^"]*")/.test(clean);
  const scaled = isPercent ? roundSig15(absNum * 100) : absNum;

  // Separate prefix, numeric mask, and suffix
  const maskMatch = /^((?:[^#0?."\\]|"[^"]*"|\\.)*)([#0?.,]+)((?:[^#0?."\\]|"[^"]*"|\\.)*)$/.exec(clean);
  if (!maskMatch) {
    return { text: String(roundSig15(value)), color };
  }

  const prefixRaw = maskMatch[1];
  const mask = maskMatch[2];
  const suffixRaw = maskMatch[3];

  const prefix = prefixRaw.replace(/"([^"]*)"/g, '$1').replace(/\\(.)/g, '$1');
  const suffix = suffixRaw.replace(/"([^"]*)"/g, '$1').replace(/\\(.)/g, '$1');

  const hasGrouping = mask.includes(',');
  const dotIdx = mask.indexOf('.');
  const fracMask = dotIdx !== -1 ? mask.slice(dotIdx + 1) : '';
  const intMask = dotIdx !== -1 ? mask.slice(0, dotIdx) : mask;

  const minFrac = (fracMask.match(/0/g) ?? []).length;
  const maxFrac = fracMask.length;
  const minInt = Math.max(1, (intMask.match(/0/g) ?? []).length);

  const formattedNumber = new Intl.NumberFormat(cfg.intlLocale, {
    useGrouping: hasGrouping,
    minimumIntegerDigits: Math.min(21, minInt),
    minimumFractionDigits: minFrac,
    maximumFractionDigits: Math.max(minFrac, maxFrac),
  }).format(scaled);

  const sign = implicitMinus && !prefix.includes('-') ? '-' : '';
  return {
    text: `${sign}${prefix}${formattedNumber}${suffix}`,
    color,
  };
}

export function formatByKindAndLocale(
  value: number,
  format: NumberFormatKind,
  locale?: string,
  customPattern?: string,
): FormattedPatternResult {
  if (customPattern && customPattern.trim()) {
    return formatWithPattern(value, customPattern.trim(), locale);
  }
  const cfg = getLocaleConfig(locale);
  switch (format) {
    case 'currency':
      return {
        text: new Intl.NumberFormat(cfg.intlLocale, {
          style: 'currency',
          currency: cfg.currencyCode,
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(value),
      };
    case 'percent':
      return {
        text: new Intl.NumberFormat(cfg.intlLocale, {
          style: 'percent',
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }).format(value),
      };
    case 'integer':
      return {
        text: new Intl.NumberFormat(cfg.intlLocale, {
          maximumFractionDigits: 0,
        }).format(value),
      };
    case 'number':
      return {
        text: new Intl.NumberFormat(cfg.intlLocale, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(value),
      };
    case 'date': {
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return { text: String(value) };
      return { text: d.toISOString().slice(0, 10) };
    }
    case 'general':
    default: {
      const clean = roundSig15(value);
      if (Number.isInteger(clean)) return { text: String(clean) };
      const str = String(Number(clean.toFixed(10)));
      return { text: cfg.decimalSep === ',' ? str.replace('.', ',') : str };
    }
  }
}
