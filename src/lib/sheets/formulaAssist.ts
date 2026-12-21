import { FUNCTION_HINTS, SUPPORTED_FUNCTIONS } from './formulaEngine';

export interface FormulaParamDoc {
  name: string;
  description: string;
  optional?: boolean;
  variadic?: boolean;
}

export interface FormulaFunctionDoc {
  name: string;
  category: 'Math' | 'Stats' | 'Logic' | 'Lookup' | 'Text' | 'Date' | 'Array';
  summary: string;
  syntax: string;
  example: string;
  params: FormulaParamDoc[];
}

export interface FormulaAutocompleteResult {
  token: string;
  start: number;
  end: number;
  matches: FormulaFunctionDoc[];
}

export interface ActiveFunctionCall {
  name: string;
  doc: FormulaFunctionDoc;
  argIndex: number;
  highlightedParamIndex: number;
}

const CORE_PRIORITY = ['SUM', 'AVERAGE', 'COUNT', 'IF'] as const;

export const FUNCTION_DOCS: Record<string, FormulaFunctionDoc> = {
  SUM: {
    name: 'SUM',
    category: 'Math',
    summary: 'Adds all numeric values across numbers, cells, or ranges.',
    syntax: 'SUM(value1, [value2, ...])',
    example: '=SUM(B2:B10)',
    params: [
      { name: 'value1', description: 'First number, cell reference, or range to add.' },
      { name: 'value2', description: 'Additional numbers or ranges to include in the total.', optional: true, variadic: true },
    ],
  },
  AVERAGE: {
    name: 'AVERAGE',
    category: 'Stats',
    summary: 'Returns the arithmetic mean of numeric values in the arguments.',
    syntax: 'AVERAGE(value1, [value2, ...])',
    example: '=AVERAGE(C2:C10)',
    params: [
      { name: 'value1', description: 'First number, cell reference, or range to average.' },
      { name: 'value2', description: 'Additional values or ranges to include in the mean.', optional: true, variadic: true },
    ],
  },
  COUNT: {
    name: 'COUNT',
    category: 'Stats',
    summary: 'Counts how many values or cells in a range contain numbers.',
    syntax: 'COUNT(value1, [value2, ...])',
    example: '=COUNT(A2:A20)',
    params: [
      { name: 'value1', description: 'First value, cell reference, or range to check for numbers.' },
      { name: 'value2', description: 'Additional values or ranges to count numeric entries from.', optional: true, variadic: true },
    ],
  },
  IF: {
    name: 'IF',
    category: 'Logic',
    summary: 'Returns one value when a condition is TRUE and another when FALSE.',
    syntax: 'IF(logical_test, value_if_true, [value_if_false])',
    example: '=IF(B2>=100, "On Track", "Review")',
    params: [
      { name: 'logical_test', description: 'Expression or condition that evaluates to TRUE or FALSE.' },
      { name: 'value_if_true', description: 'Value returned when the logical test is TRUE.' },
      { name: 'value_if_false', description: 'Value returned when the logical test is FALSE (defaults to FALSE).', optional: true },
    ],
  },
  COUNTA: {
    name: 'COUNTA',
    category: 'Stats',
    summary: 'Counts the number of non-empty cells in a dataset.',
    syntax: 'COUNTA(value1, [value2, ...])',
    example: '=COUNTA(A2:A20)',
    params: [
      { name: 'value1', description: 'First value or range to count non-empty entries from.' },
      { name: 'value2', description: 'Additional values or ranges.', optional: true, variadic: true },
    ],
  },
  MIN: {
    name: 'MIN',
    category: 'Stats',
    summary: 'Returns the smallest numeric value in the arguments.',
    syntax: 'MIN(value1, [value2, ...])',
    example: '=MIN(B2:B10)',
    params: [
      { name: 'value1', description: 'First number or range to compare.' },
      { name: 'value2', description: 'Additional numbers or ranges.', optional: true, variadic: true },
    ],
  },
  MAX: {
    name: 'MAX',
    category: 'Stats',
    summary: 'Returns the largest numeric value in the arguments.',
    syntax: 'MAX(value1, [value2, ...])',
    example: '=MAX(B2:B10)',
    params: [
      { name: 'value1', description: 'First number or range to compare.' },
      { name: 'value2', description: 'Additional numbers or ranges.', optional: true, variadic: true },
    ],
  },
  SUMIF: {
    name: 'SUMIF',
    category: 'Math',
    summary: 'Sums cells that meet a single condition.',
    syntax: 'SUMIF(range, criteria, [sum_range])',
    example: '=SUMIF(A2:A10, "Cloud", C2:C10)',
    params: [
      { name: 'range', description: 'Range tested against criteria.' },
      { name: 'criteria', description: 'Condition or pattern to match (e.g., ">100").' },
      { name: 'sum_range', description: 'Range to sum if different from range.', optional: true },
    ],
  },
  COUNTIF: {
    name: 'COUNTIF',
    category: 'Stats',
    summary: 'Counts cells that satisfy a condition.',
    syntax: 'COUNTIF(range, criteria)',
    example: '=COUNTIF(B2:B10, ">50")',
    params: [
      { name: 'range', description: 'Range tested against criteria.' },
      { name: 'criteria', description: 'Condition or pattern to match.' },
    ],
  },
  AVERAGEIF: {
    name: 'AVERAGEIF',
    category: 'Stats',
    summary: 'Averages values that meet a condition.',
    syntax: 'AVERAGEIF(range, criteria, [average_range])',
    example: '=AVERAGEIF(A2:A10, "West", C2:C10)',
    params: [
      { name: 'range', description: 'Range evaluated against criteria.' },
      { name: 'criteria', description: 'Condition or pattern to match.' },
      { name: 'average_range', description: 'Range to average if different from range.', optional: true },
    ],
  },
  IFERROR: {
    name: 'IFERROR',
    category: 'Logic',
    summary: 'Returns a fallback value if a formula evaluates to an error.',
    syntax: 'IFERROR(value, value_if_error)',
    example: '=IFERROR(A2/B2, 0)',
    params: [
      { name: 'value', description: 'Expression to evaluate.' },
      { name: 'value_if_error', description: 'Value returned if the expression errors.' },
    ],
  },
  IFS: {
    name: 'IFS',
    category: 'Logic',
    summary: 'Checks multiple conditions and returns the first matching result.',
    syntax: 'IFS(cond1, val1, [cond2, val2, ...])',
    example: '=IFS(A2>=90, "A", A2>=80, "B")',
    params: [
      { name: 'cond1', description: 'First condition to test.' },
      { name: 'val1', description: 'Result when cond1 is TRUE.' },
      { name: 'cond2, val2', description: 'Additional condition/value pairs.', optional: true, variadic: true },
    ],
  },
  VLOOKUP: {
    name: 'VLOOKUP',
    category: 'Lookup',
    summary: 'Looks up a value in the first column and returns a cell in the same row.',
    syntax: 'VLOOKUP(key, range, col_index, [is_sorted])',
    example: '=VLOOKUP("Q4", A2:D10, 3, FALSE)',
    params: [
      { name: 'key', description: 'Value to search for in the first column.' },
      { name: 'range', description: 'Table range containing keys and return values.' },
      { name: 'col_index', description: '1-based column number to return.' },
      { name: 'is_sorted', description: 'FALSE for exact match, TRUE for sorted lookup.', optional: true },
    ],
  },
  XLOOKUP: {
    name: 'XLOOKUP',
    category: 'Lookup',
    summary: 'Searches a lookup range and returns the matching item from a result range.',
    syntax: 'XLOOKUP(key, lookup_range, result_range, [not_found])',
    example: '=XLOOKUP(A2, D2:D10, E2:E10, "—")',
    params: [
      { name: 'key', description: 'Value to search for.' },
      { name: 'lookup_range', description: 'Range to search.' },
      { name: 'result_range', description: 'Range to return values from.' },
      { name: 'not_found', description: 'Fallback value when no match is found.', optional: true },
    ],
  },
  ROUND: {
    name: 'ROUND',
    category: 'Math',
    summary: 'Rounds a number to a specified number of decimal places.',
    syntax: 'ROUND(number, [places])',
    example: '=ROUND(B2, 2)',
    params: [
      { name: 'number', description: 'Number to round.' },
      { name: 'places', description: 'Decimal places (default 0).', optional: true },
    ],
  },
  CONCAT: {
    name: 'CONCAT',
    category: 'Text',
    summary: 'Joins multiple text strings or cell values together.',
    syntax: 'CONCAT(val1, [val2, ...])',
    example: '=CONCAT(A2, " ", B2)',
    params: [
      { name: 'val1', description: 'First text or cell value.' },
      { name: 'val2', description: 'Additional values to append.', optional: true, variadic: true },
    ],
  },
  TODAY: {
    name: 'TODAY',
    category: 'Date',
    summary: 'Returns the current date in ISO format (YYYY-MM-DD).',
    syntax: 'TODAY()',
    example: '=TODAY()',
    params: [],
  },
  UNIQUE: {
    name: 'UNIQUE',
    category: 'Array',
    summary: 'Returns unique non-empty values from a range.',
    syntax: 'UNIQUE(range)',
    example: '=UNIQUE(A2:A20)',
    params: [{ name: 'range', description: 'Range to deduplicate.' }],
  },
  SORT: {
    name: 'SORT',
    category: 'Array',
    summary: 'Sorts non-empty values in ascending order.',
    syntax: 'SORT(range)',
    example: '=SORT(A2:A20)',
    params: [{ name: 'range', description: 'Range of values to sort.' }],
  },
};

export function getFunctionDoc(name: string): FormulaFunctionDoc {
  const upper = name.toUpperCase();
  if (FUNCTION_DOCS[upper]) return FUNCTION_DOCS[upper];
  const fallbackHint = FUNCTION_HINTS[upper] ?? `${upper}(...)`;
  const [sigPart, descPart] = fallbackHint.split('—').map((s) => s.trim());
  const paramMatch = /\(([^)]*)\)/.exec(sigPart);
  const rawParams = paramMatch?.[1]?.trim()
    ? paramMatch[1].split(',').map((p) => p.trim()).filter(Boolean)
    : [];
  const params: FormulaParamDoc[] = rawParams
    .filter((p) => p !== '...')
    .map((p) => {
      const optional = p.startsWith('[') || p.endsWith(']');
      const clean = p.replace(/^\[|\]$/g, '').replace(/\.\.\.$/, '').trim();
      return {
        name: clean || 'arg',
        description: `Argument ${clean || 'value'} for ${upper}.`,
        optional,
        variadic: p.includes('...'),
      };
    });

  return {
    name: upper,
    category: inferCategory(upper),
    summary: descPart || `Evaluates the ${upper} spreadsheet function.`,
    syntax: sigPart || `${upper}(...)`,
    example: `=${upper}(A1)`,
    params,
  };
}

function inferCategory(name: string): FormulaFunctionDoc['category'] {
  if (['IF', 'IFS', 'AND', 'OR', 'NOT', 'IFERROR', 'ISBLANK', 'ISNUMBER'].includes(name)) return 'Logic';
  if (['VLOOKUP', 'HLOOKUP', 'XLOOKUP', 'INDEX', 'MATCH'].includes(name)) return 'Lookup';
  if (['COUNT', 'COUNTA', 'COUNTIF', 'COUNTIFS', 'AVERAGE', 'AVERAGEIF', 'AVERAGEIFS', 'MIN', 'MAX'].includes(name)) return 'Stats';
  if (['TODAY', 'NOW', 'DATE', 'YEAR', 'MONTH', 'DAY'].includes(name)) return 'Date';
  if (['CONCAT', 'CONCATENATE', 'LEFT', 'RIGHT', 'MID', 'LEN', 'TRIM', 'UPPER', 'LOWER', 'PROPER', 'SUBSTITUTE', 'FIND', 'TEXT'].includes(name)) return 'Text';
  if (['UNIQUE', 'SORT'].includes(name)) return 'Array';
  return 'Math';
}

function isInsideStringLiteral(text: string): boolean {
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') {
      if (inQuotes && text[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    }
  }
  return inQuotes;
}

export function getFormulaAutocomplete(
  formula: string,
  caretIndex = formula.length,
  maxResults = 8
): FormulaAutocompleteResult | null {
  if (!formula.startsWith('=')) return null;
  const clampedCaret = Math.max(0, Math.min(formula.length, caretIndex));
  const before = formula.slice(0, clampedCaret);

  if (isInsideStringLiteral(before)) return null;

  // Don't pop autocomplete if right after a sheet reference bang, e.g. Sheet1!A
  const match = /(^|[=+\-*/^(,;<>&\s])([A-Za-z]+)$/.exec(before);
  if (!match) {
    // When user has typed just "=" offer the core starter functions (SUM, AVERAGE, COUNT, IF)
    if (before.trim() === '=') {
      return {
        token: '',
        start: clampedCaret,
        end: clampedCaret,
        matches: CORE_PRIORITY.map((fn) => getFunctionDoc(fn)),
      };
    }
    return null;
  }

  const token = match[2];
  const prefix = token.toUpperCase();
  const start = clampedCaret - token.length;

  // Ignore if followed by digits or exclamation (likely cell/sheet reference like A1 or Sheet1!)
  const after = formula.slice(clampedCaret);
  if (/^[0-9!]/.test(after)) return null;

  const matchingNames = SUPPORTED_FUNCTIONS.filter((fn) => fn.startsWith(prefix));
  if (matchingNames.length === 0) return null;

  // Hide exact match only when user already opened paren (not applicable since regex ends with letters)
  matchingNames.sort((a, b) => {
    const aCore = CORE_PRIORITY.indexOf(a as (typeof CORE_PRIORITY)[number]);
    const bCore = CORE_PRIORITY.indexOf(b as (typeof CORE_PRIORITY)[number]);
    if (aCore !== -1 && bCore !== -1) return aCore - bCore;
    if (aCore !== -1) return -1;
    if (bCore !== -1) return 1;
    return a.localeCompare(b);
  });

  return {
    token,
    start,
    end: clampedCaret,
    matches: matchingNames.slice(0, maxResults).map((fn) => getFunctionDoc(fn)),
  };
}

export function getActiveFunctionCall(
  formula: string,
  caretIndex = formula.length
): ActiveFunctionCall | null {
  if (!formula.startsWith('=')) return null;
  const clampedCaret = Math.max(0, Math.min(formula.length, caretIndex));
  const before = formula.slice(0, clampedCaret);

  // Build quote-aware token scan to match innermost unclosed '('
  const stack: { name: string; argIndex: number }[] = [];
  let inQuotes = false;

  for (let i = 0; i < before.length; i++) {
    const ch = before[i];
    if (ch === '"') {
      if (inQuotes && before[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (inQuotes) continue;

    if (ch === '(') {
      const nameMatch = /([A-Za-z][A-Za-z0-9_]*)$/.exec(before.slice(0, i));
      stack.push({ name: nameMatch ? nameMatch[1].toUpperCase() : '', argIndex: 0 });
    } else if (ch === ')') {
      if (stack.length > 0) stack.pop();
    } else if (ch === ',' && stack.length > 0) {
      stack[stack.length - 1].argIndex += 1;
    }
  }

  for (let s = stack.length - 1; s >= 0; s--) {
    const frame = stack[s];
    if (!frame.name) continue;
    if (!SUPPORTED_FUNCTIONS.includes(frame.name)) continue;
    const doc = getFunctionDoc(frame.name);
    if (doc.params.length === 0) {
      return { name: frame.name, doc, argIndex: frame.argIndex, highlightedParamIndex: -1 };
    }
    const lastIdx = doc.params.length - 1;
    const highlightedParamIndex =
      frame.argIndex <= lastIdx
        ? frame.argIndex
        : doc.params[lastIdx].variadic
          ? lastIdx
          : lastIdx;
    return { name: frame.name, doc, argIndex: frame.argIndex, highlightedParamIndex };
  }

  return null;
}

export function applyFunctionCompletion(
  formula: string,
  tokenStart: number,
  tokenEnd: number,
  fnName: string
): { nextFormula: string; nextCaret: number } {
  const inserted = `${fnName}(`;
  const nextFormula = formula.slice(0, tokenStart) + inserted + formula.slice(tokenEnd);
  return {
    nextFormula,
    nextCaret: tokenStart + inserted.length,
  };
}
