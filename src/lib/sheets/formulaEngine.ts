import type { NamedFunction, NumberFormatKind } from '../types';
import {
  FormulaDependencyGraph,
  nodeId,
  parseNodeId,
  type RangeDep,
} from './formulaGraph';
import { runQuerySql, type QueryCell } from './formulaQuery';
import {
  canonicalizeFormula,
  formatByKindAndLocale,
  formatWithPattern,
  getLocaleConfig,
  roundDownToPlaces,
  roundSig15,
  roundToPlaces,
  roundUpToPlaces,
  safeAdd,
  safeDiv,
  safeMul,
  safeSub,
} from './numberFormat';

export type CellValue =
  | number
  | string
  | boolean
  | null
  | CellError
  | CellValue[][];

export interface CellError {
  __error: true;
  code: '#DIV/0!' | '#VALUE!' | '#NAME?' | '#REF!' | '#N/A' | '#CIRC!' | '#NUM!' | '#ERROR!';
  message?: string;
}

export interface SparklineSpec {
  values: number[];
  chartType: 'line' | 'bar' | 'column' | 'winloss';
  color?: string;
  negColor?: string;
  min?: number;
  max?: number;
}

export const SPARKLINE_PREFIX = '__SPARKLINE__:';

export function parseSparklineValue(val: unknown): SparklineSpec | null {
  if (typeof val !== 'string' || !val.startsWith(SPARKLINE_PREFIX)) return null;
  try {
    const parsed = JSON.parse(val.slice(SPARKLINE_PREFIX.length)) as SparklineSpec;
    if (Array.isArray(parsed.values)) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function makeError(code: CellError['code'], message?: string): CellError {
  return { __error: true, code, message };
}

export function isError(val: unknown): val is CellError {
  return typeof val === 'object' && val !== null && '__error' in val && (val as CellError).__error === true;
}

export function colToLetter(col: number): string {
  let result = '';
  let c = col;
  while (c >= 0) {
    result = String.fromCharCode((c % 26) + 65) + result;
    c = Math.floor(c / 26) - 1;
  }
  return result;
}

export function letterToCol(letters: string): number {
  let col = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    col = col * 26 + (upper.charCodeAt(i) - 64);
  }
  return col - 1;
}

export function cellKey(row: number, col: number): string {
  return `${row}:${col}`;
}

export function addressFromRowCol(row: number, col: number): string {
  return `${colToLetter(col)}${row + 1}`;
}

export function parseCellAddress(raw: string): {
  sheetName?: string;
  col: number;
  row: number;
  absCol: boolean;
  absRow: boolean;
} | null {
  let s = raw.trim();
  let sheetName: string | undefined;
  const bangIdx = s.lastIndexOf('!');
  if (bangIdx !== -1) {
    sheetName = s.slice(0, bangIdx).replace(/^'|'$/g, '').replace(/''/g, "'");
    s = s.slice(bangIdx + 1);
  }
  const m = /^(\$?)([A-Za-z]+)(\$?)(\d+)$/.exec(s);
  if (!m) return null;
  const absCol = m[1] === '$';
  const col = letterToCol(m[2]);
  const absRow = m[3] === '$';
  const row = parseInt(m[4], 10) - 1;
  if (row < 0 || col < 0 || col > 16383) return null;
  return { sheetName, col, row, absCol, absRow };
}

export function parseRange(raw: string): {
  sheetName?: string;
  r1: number;
  c1: number;
  r2: number;
  c2: number;
} | null {
  const parts = raw.split(':');
  if (parts.length !== 2) return null;
  const start = parseCellAddress(parts[0]);
  const end = parseCellAddress(parts[1]);
  if (!start || !end) return null;
  return {
    sheetName: start.sheetName ?? end.sheetName,
    r1: Math.min(start.row, end.row),
    c1: Math.min(start.col, end.col),
    r2: Math.max(start.row, end.row),
    c2: Math.max(start.col, end.col),
  };
}

export function shiftFormulaRefs(formula: string, dRow: number, dCol: number): string {
  if (!formula.startsWith('=')) return formula;
  return formula.replace(
    /('[^']+'!|[A-Za-z0-9_]+!)?(\$?)([A-Za-z]+)(\$?)(\d+)(?![A-Za-z0-9_])/g,
    (_match, sheetPrefix: string | undefined, absCol: string, colStr: string, absRow: string, rowStr: string) => {
      const col = letterToCol(colStr);
      const row = parseInt(rowStr, 10) - 1;
      const newCol = absCol ? col : Math.max(0, col + dCol);
      const newRow = absRow ? row : Math.max(0, row + dRow);
      return `${sheetPrefix ?? ''}${absCol}${colToLetter(newCol)}${absRow}${newRow + 1}`;
    },
  );
}

// --- Tokenizer ---
type TokenType =
  | 'number'
  | 'string'
  | 'boolean'
  | 'error'
  | 'ident'
  | 'ref'
  | 'op'
  | 'lparen'
  | 'rparen'
  | 'lbrace'
  | 'rbrace'
  | 'comma'
  | 'semi'
  | 'colon'
  | 'eof';

interface Token {
  type: TokenType;
  value: string;
}

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const n = expr.length;

  while (i < n) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // String literal
    if (ch === '"') {
      let s = '';
      i++;
      while (i < n) {
        if (expr[i] === '"') {
          if (expr[i + 1] === '"') {
            s += '"';
            i += 2;
          } else {
            i++;
            break;
          }
        } else {
          s += expr[i++];
        }
      }
      tokens.push({ type: 'string', value: s });
      continue;
    }

    // Quoted sheet ref e.g. 'Q1 Sales'!A1
    if (ch === "'") {
      let s = "'";
      i++;
      while (i < n && expr[i] !== "'") {
        s += expr[i++];
      }
      if (i < n) s += expr[i++];
      if (expr[i] === '!') {
        s += expr[i++];
        while (i < n && /[$A-Za-z0-9]/.test(expr[i])) {
          s += expr[i++];
        }
        tokens.push({ type: 'ref', value: s });
        continue;
      }
      tokens.push({ type: 'string', value: s.slice(1, -1) });
      continue;
    }

    // Number literal
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(expr[i + 1] ?? ''))) {
      let num = '';
      while (i < n && /[0-9.]/.test(expr[i])) num += expr[i++];
      if (expr[i] === 'e' || expr[i] === 'E') {
        num += expr[i++];
        if (expr[i] === '+' || expr[i] === '-') num += expr[i++];
        while (i < n && /[0-9]/.test(expr[i])) num += expr[i++];
      }
      tokens.push({ type: 'number', value: num });
      continue;
    }

    // Multi-char operators
    const two = expr.slice(i, i + 2);
    if (two === '<>' || two === '<=' || two === '>=') {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }

    if ('+-*/^&=<>%'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') { tokens.push({ type: 'lparen', value: ch }); i++; continue; }
    if (ch === ')') { tokens.push({ type: 'rparen', value: ch }); i++; continue; }
    if (ch === '{') { tokens.push({ type: 'lbrace', value: ch }); i++; continue; }
    if (ch === '}') { tokens.push({ type: 'rbrace', value: ch }); i++; continue; }
    if (ch === ',') { tokens.push({ type: 'comma', value: ch }); i++; continue; }
    if (ch === ';') { tokens.push({ type: 'semi', value: ch }); i++; continue; }
    if (ch === ':') { tokens.push({ type: 'colon', value: ch }); i++; continue; }

    // Identifier, boolean, cell ref, or Sheet!A1
    if (/[$A-Za-z_]/.test(ch)) {
      let id = '';
      while (i < n && /[$A-Za-z0-9_.]/.test(expr[i])) id += expr[i++];
      if (expr[i] === '!') {
        id += expr[i++];
        while (i < n && /[$A-Za-z0-9]/.test(expr[i])) id += expr[i++];
        tokens.push({ type: 'ref', value: id });
        continue;
      }
      const upper = id.toUpperCase();
      if (upper === 'TRUE' || upper === 'FALSE') {
        tokens.push({ type: 'boolean', value: upper });
      } else if (parseCellAddress(id) && expr[i] !== '(') {
        tokens.push({ type: 'ref', value: id });
      } else {
        tokens.push({ type: 'ident', value: upper });
      }
      continue;
    }

    // Error literal e.g. #REF!, #DIV/0!, #VALUE!, #NAME?, #N/A, #NUM!, #CIRC!, #ERROR!
    if (ch === '#') {
      const rest = expr.slice(i);
      const errMatch = /^(#DIV\/0!|#VALUE!|#NAME\?|#REF!|#N\/A|#NUM!|#CIRC!|#ERROR!)/i.exec(rest);
      if (errMatch) {
        tokens.push({ type: 'error', value: errMatch[1].toUpperCase() });
        i += errMatch[1].length;
        continue;
      }
    }

    throw new Error(`Unexpected character: ${ch}`);
  }

  tokens.push({ type: 'eof', value: '' });
  return tokens;
}

// --- AST ---
type AstNode =
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'error'; code: CellError['code'] }
  | { kind: 'ref'; raw: string }
  | { kind: 'range'; start: string; end: string }
  | { kind: 'array'; rows: AstNode[][] }
  | { kind: 'unary'; op: string; arg: AstNode }
  | { kind: 'percent'; arg: AstNode }
  | { kind: 'binary'; op: string; left: AstNode; right: AstNode }
  | { kind: 'call'; name: string; args: AstNode[] };

class Parser {
  private pos = 0;
  constructor(private tokens: Token[]) {}

  private peek(): Token {
    return this.tokens[this.pos] ?? { type: 'eof', value: '' };
  }

  private consume(): Token {
    return this.tokens[this.pos++];
  }

  parse(): AstNode {
    const node = this.parseComparison();
    if (this.peek().type !== 'eof') {
      throw new Error(`Unexpected token: ${this.peek().value}`);
    }
    return node;
  }

  private parseComparison(): AstNode {
    let left = this.parseConcat();
    while (this.peek().type === 'op' && ['=', '<>', '<', '<=', '>', '>='].includes(this.peek().value)) {
      const op = this.consume().value;
      const right = this.parseConcat();
      left = { kind: 'binary', op, left, right };
    }
    return left;
  }

  private parseConcat(): AstNode {
    let left = this.parseAdditive();
    while (this.peek().type === 'op' && this.peek().value === '&') {
      const op = this.consume().value;
      const right = this.parseAdditive();
      left = { kind: 'binary', op, left, right };
    }
    return left;
  }

  private parseAdditive(): AstNode {
    let left = this.parseMultiplicative();
    while (this.peek().type === 'op' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.consume().value;
      const right = this.parseMultiplicative();
      left = { kind: 'binary', op, left, right };
    }
    return left;
  }

  private parseMultiplicative(): AstNode {
    let left = this.parsePower();
    while (this.peek().type === 'op' && (this.peek().value === '*' || this.peek().value === '/')) {
      const op = this.consume().value;
      const right = this.parsePower();
      left = { kind: 'binary', op, left, right };
    }
    return left;
  }

  private parsePower(): AstNode {
    let left = this.parseUnary();
    if (this.peek().type === 'op' && this.peek().value === '^') {
      const op = this.consume().value;
      const right = this.parsePower();
      left = { kind: 'binary', op, left, right };
    }
    return left;
  }

  private parseUnary(): AstNode {
    if (this.peek().type === 'op' && (this.peek().value === '-' || this.peek().value === '+')) {
      const op = this.consume().value;
      return { kind: 'unary', op, arg: this.parseUnary() };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): AstNode {
    let node = this.parsePrimary();
    while (this.peek().type === 'op' && this.peek().value === '%') {
      this.consume();
      node = { kind: 'percent', arg: node };
    }
    return node;
  }

  private parsePrimary(): AstNode {
    const tok = this.peek();
    if (tok.type === 'number') {
      this.consume();
      return { kind: 'number', value: parseFloat(tok.value) };
    }
    if (tok.type === 'string') {
      this.consume();
      return { kind: 'string', value: tok.value };
    }
    if (tok.type === 'boolean') {
      this.consume();
      return { kind: 'boolean', value: tok.value === 'TRUE' };
    }
    if (tok.type === 'error') {
      this.consume();
      if (this.peek().type === 'colon') {
        this.consume();
        this.consume();
      }
      return { kind: 'error', code: tok.value as CellError['code'] };
    }
    if (tok.type === 'lbrace') {
      this.consume();
      const rows: AstNode[][] = [];
      let curRow: AstNode[] = [];
      if (this.peek().type !== 'rbrace') {
        curRow.push(this.parseComparison());
        while (this.peek().type === 'comma' || this.peek().type === 'semi') {
          const sep = this.consume();
          if (sep.type === 'semi') {
            rows.push(curRow);
            curRow = [];
          }
          curRow.push(this.parseComparison());
        }
        rows.push(curRow);
      }
      if (this.peek().type !== 'rbrace') {
        throw new Error('Missing closing brace');
      }
      this.consume();
      return { kind: 'array', rows };
    }
    if (tok.type === 'ref') {
      this.consume();
      if (this.peek().type === 'colon') {
        this.consume();
        const end = this.consume();
        if (end.type === 'error') {
          return { kind: 'error', code: end.value as CellError['code'] };
        }
        if (end.type !== 'ref') {
          throw new Error('Expected end cell in range');
        }
        return { kind: 'range', start: tok.value, end: end.value };
      }
      return { kind: 'ref', raw: tok.value };
    }
    if (tok.type === 'ident') {
      this.consume();
      if (this.peek().type === 'lparen') {
        this.consume();
        const args: AstNode[] = [];
        if (this.peek().type !== 'rparen') {
          args.push(this.parseComparison());
          while (this.peek().type === 'comma') {
            this.consume();
            args.push(this.parseComparison());
          }
        }
        if (this.peek().type !== 'rparen') {
          throw new Error(`Missing closing parenthesis in ${tok.value}`);
        }
        this.consume();
        return { kind: 'call', name: tok.value, args };
      }
      return { kind: 'ref', raw: tok.value };
    }
    if (tok.type === 'lparen') {
      this.consume();
      const inner = this.parseComparison();
      if (this.peek().type !== 'rparen') {
        throw new Error('Missing closing parenthesis');
      }
      this.consume();
      return inner;
    }
    throw new Error(`Unexpected token: ${tok.value || 'end of formula'}`);
  }
}

export function extractFormulaDependencies(formula: string): string[] {
  if (!formula.startsWith('=')) return [];
  try {
    const tokens = tokenize(formula.slice(1));
    const deps: string[] = [];
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i].type === 'ref') {
        if (tokens[i + 1]?.type === 'colon' && tokens[i + 2]?.type === 'ref') {
          deps.push(`${tokens[i].value}:${tokens[i + 2].value}`);
          i += 2;
        } else {
          deps.push(tokens[i].value);
        }
      }
    }
    return deps;
  } catch {
    return [];
  }
}

function collectAstDependencies(
  node: AstNode,
  activeSheet: string,
  resolveSheet: (name?: string) => string,
  namedRanges: Record<string, { sheetName?: string; range: string }>,
  directCells: string[],
  ranges: RangeDep[],
): void {
  switch (node.kind) {
    case 'ref': {
      const named = namedRanges[node.raw.toLowerCase()];
      if (named) {
        const target = parseRange(named.range);
        if (target) {
          ranges.push({
            sheetName: resolveSheet(target.sheetName ?? named.sheetName ?? activeSheet),
            r1: target.r1,
            c1: target.c1,
            r2: target.r2,
            c2: target.c2,
          });
          return;
        }
        const single = parseCellAddress(named.range);
        if (single) {
          directCells.push(nodeId(resolveSheet(single.sheetName ?? named.sheetName ?? activeSheet), single.row, single.col));
          return;
        }
      }
      const addr = parseCellAddress(node.raw);
      if (addr) {
        directCells.push(nodeId(resolveSheet(addr.sheetName ?? activeSheet), addr.row, addr.col));
      }
      return;
    }
    case 'range': {
      const s = parseCellAddress(node.start);
      const e = parseCellAddress(node.end);
      if (s && e) {
        ranges.push({
          sheetName: resolveSheet(s.sheetName ?? e.sheetName ?? activeSheet),
          r1: Math.min(s.row, e.row),
          c1: Math.min(s.col, e.col),
          r2: Math.max(s.row, e.row),
          c2: Math.max(s.col, e.col),
        });
      }
      return;
    }
    case 'unary':
    case 'percent':
      collectAstDependencies(node.arg, activeSheet, resolveSheet, namedRanges, directCells, ranges);
      return;
    case 'binary':
      collectAstDependencies(node.left, activeSheet, resolveSheet, namedRanges, directCells, ranges);
      collectAstDependencies(node.right, activeSheet, resolveSheet, namedRanges, directCells, ranges);
      return;
    case 'call':
      for (const a of node.args) {
        collectAstDependencies(a, activeSheet, resolveSheet, namedRanges, directCells, ranges);
      }
      return;
    case 'array':
      for (const row of node.rows) {
        for (const cell of row) {
          collectAstDependencies(cell, activeSheet, resolveSheet, namedRanges, directCells, ranges);
        }
      }
      return;
    default:
      return;
  }
}

// --- Value Coercion Helpers ---
export function toNumber(val: CellValue): number {
  if (val === null || val === '') return 0;
  if (typeof val === 'number') return val;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'string') {
    const cleaned = val.trim().replace(/[$,€£\s]/g, '');
    if (cleaned.endsWith('%')) {
      const p = parseFloat(cleaned.slice(0, -1));
      return Number.isFinite(p) ? p / 100 : NaN;
    }
    if (cleaned === '') return 0;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : NaN;
  }
  return NaN;
}

export function toStringVal(val: CellValue): string {
  if (val === null) return '';
  if (isError(val)) return val.code;
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (Array.isArray(val)) return val.flat().map((v) => toStringVal(v)).join(', ');
  return String(val);
}

function toMatrix(v: CellValue): CellValue[][] {
  if (Array.isArray(v)) {
    return v.map((r) => (Array.isArray(r) ? r : [r]));
  }
  return [[v]];
}

function flattenValues(vals: CellValue[]): CellValue[] {
  const out: CellValue[] = [];
  for (const v of vals) {
    if (Array.isArray(v)) {
      for (const row of v) {
        if (Array.isArray(row)) out.push(...row);
        else out.push(row);
      }
    } else {
      out.push(v);
    }
  }
  return out;
}

function parseDateSafe(val: CellValue): Date | null {
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val;
  const s = toStringVal(val).trim();
  if (!s) return null;
  // Support German dd.mm.yyyy
  const deM = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s);
  if (deM) {
    const d = new Date(Number(deM[3]), Number(deM[2]) - 1, Number(deM[1]));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const isoM = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (isoM) {
    const d = new Date(Number(isoM[1]), Number(isoM[2]) - 1, Number(isoM[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function matchCriteria(cellVal: CellValue, criteria: CellValue): boolean {
  if (typeof criteria === 'number') {
    return toNumber(cellVal) === criteria;
  }
  const cStr = toStringVal(criteria);
  const opMatch = /^(>=|<=|<>|>|<|=)(.*)$/.exec(cStr);
  if (opMatch) {
    const op = opMatch[1];
    const targetRaw = opMatch[2];
    const targetNum = parseFloat(targetRaw);
    const cellNum = toNumber(cellVal);
    if (!Number.isNaN(targetNum) && !Number.isNaN(cellNum) && cellVal !== null && cellVal !== '') {
      if (op === '>') return cellNum > targetNum;
      if (op === '>=') return cellNum >= targetNum;
      if (op === '<') return cellNum < targetNum;
      if (op === '<=') return cellNum <= targetNum;
      if (op === '=') return cellNum === targetNum;
      if (op === '<>') return cellNum !== targetNum;
    }
    const lhs = toStringVal(cellVal).toLowerCase();
    const rhs = targetRaw.toLowerCase();
    if (op === '=') return lhs === rhs;
    if (op === '<>') return lhs !== rhs;
    if (op === '>') return lhs > rhs;
    if (op === '>=') return lhs >= rhs;
    if (op === '<') return lhs < rhs;
    if (op === '<=') return lhs <= rhs;
  }
  if (cStr.includes('*') || cStr.includes('?')) {
    const regexStr = '^' + cStr.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$';
    return new RegExp(regexStr, 'i').test(toStringVal(cellVal));
  }
  return toStringVal(cellVal).toLowerCase() === cStr.toLowerCase();
}

export const SUPPORTED_FUNCTIONS = [
  'SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT', 'COUNTA', 'COUNTBLANK', 'MEDIAN',
  'ROUND', 'ROUNDUP', 'ROUNDDOWN', 'MROUND', 'ABS', 'MOD', 'POWER', 'SQRT', 'INT', 'FLOOR', 'CEILING',
  'SUBTOTAL', 'SUMPRODUCT', 'RAND', 'RANDBETWEEN', 'LOG', 'EXP', 'SIGN', 'PI',
  'IF', 'IFS', 'SWITCH', 'AND', 'OR', 'NOT', 'XOR', 'IFERROR', 'IFNA', 'ISBLANK', 'ISNUMBER', 'ISTEXT', 'ISERROR', 'ISLOGICAL',
  'COUNTIF', 'COUNTIFS', 'SUMIF', 'SUMIFS', 'AVERAGEIF', 'AVERAGEIFS', 'MAXIFS', 'MINIFS',
  'VLOOKUP', 'HLOOKUP', 'XLOOKUP', 'INDEX', 'MATCH', 'ROW', 'COLUMN', 'ROWS', 'COLUMNS',
  'CONCAT', 'CONCATENATE', 'TEXTJOIN', 'LEFT', 'RIGHT', 'MID', 'LEN', 'TRIM', 'UPPER', 'LOWER', 'PROPER',
  'SUBSTITUTE', 'REPLACE', 'FIND', 'SEARCH', 'SPLIT', 'REPT', 'TEXT', 'VALUE',
  'REGEXMATCH', 'REGEXEXTRACT', 'REGEXREPLACE',
  'TODAY', 'NOW', 'DATE', 'YEAR', 'MONTH', 'DAY', 'HOUR', 'MINUTE', 'WEEKDAY',
  'EDATE', 'EOMONTH', 'DATEDIF', 'NETWORKDAYS',
  'UNIQUE', 'SORT', 'FILTER', 'ARRAYFORMULA', 'TRANSPOSE', 'FLATTEN', 'SEQUENCE', 'SPARKLINE', 'QUERY',
];

export const FUNCTION_HINTS: Record<string, string> = {
  SUM: 'SUM(value1, [value2, ...]) — Adds numbers in values or ranges',
  AVERAGE: 'AVERAGE(range) — Returns the arithmetic mean',
  MIN: 'MIN(range) — Returns the smallest value',
  MAX: 'MAX(range) — Returns the largest value',
  COUNT: 'COUNT(range) — Counts numeric cells',
  COUNTA: 'COUNTA(range) — Counts non-empty cells',
  COUNTBLANK: 'COUNTBLANK(range) — Counts empty cells',
  MEDIAN: 'MEDIAN(range) — Returns the median value',
  ROUND: 'ROUND(number, places)',
  ROUNDUP: 'ROUNDUP(number, places)',
  ROUNDDOWN: 'ROUNDDOWN(number, places)',
  MROUND: 'MROUND(value, factor)',
  SUBTOTAL: 'SUBTOTAL(function_code, range1, ...)',
  SUMPRODUCT: 'SUMPRODUCT(array1, [array2, ...])',
  IF: 'IF(condition, value_if_true, value_if_false)',
  IFS: 'IFS(cond1, val1, [cond2, val2, ...])',
  SWITCH: 'SWITCH(expr, case1, val1, ..., [default])',
  IFERROR: 'IFERROR(value, value_if_error)',
  IFNA: 'IFNA(value, value_if_na)',
  SUMIF: 'SUMIF(range, criteria, [sum_range])',
  SUMIFS: 'SUMIFS(sum_range, range1, crit1, ...)',
  COUNTIF: 'COUNTIF(range, criteria)',
  COUNTIFS: 'COUNTIFS(range1, crit1, ...)',
  AVERAGEIF: 'AVERAGEIF(range, criteria, [avg_range])',
  MAXIFS: 'MAXIFS(range, crit_range1, crit1, ...)',
  MINIFS: 'MINIFS(range, crit_range1, crit1, ...)',
  VLOOKUP: 'VLOOKUP(key, range, col_index, [is_sorted])',
  HLOOKUP: 'HLOOKUP(key, range, row_index, [is_sorted])',
  XLOOKUP: 'XLOOKUP(key, lookup_range, result_range, [not_found])',
  INDEX: 'INDEX(range, row, [col])',
  MATCH: 'MATCH(key, range, [match_type])',
  CONCAT: 'CONCAT(val1, val2, ...)',
  TEXTJOIN: 'TEXTJOIN(delimiter, ignore_empty, text1, ...)',
  LEFT: 'LEFT(text, count)',
  RIGHT: 'RIGHT(text, count)',
  MID: 'MID(text, start, count)',
  TEXT: 'TEXT(value, format_pattern)',
  REGEXMATCH: 'REGEXMATCH(text, regex)',
  REGEXEXTRACT: 'REGEXEXTRACT(text, regex)',
  REGEXREPLACE: 'REGEXREPLACE(text, regex, replacement)',
  TODAY: 'TODAY() — Current date',
  NOW: 'NOW() — Current date & time',
  DATE: 'DATE(year, month, day)',
  EDATE: 'EDATE(start_date, months)',
  EOMONTH: 'EOMONTH(start_date, months)',
  DATEDIF: 'DATEDIF(start_date, end_date, unit)',
  NETWORKDAYS: 'NETWORKDAYS(start_date, end_date, [holidays])',
  UNIQUE: 'UNIQUE(range) — Returns unique rows/values (dynamic array)',
  SORT: 'SORT(range, [sort_col], [is_asc]) — Sorts dynamic array',
  FILTER: 'FILTER(range, condition1, [condition2, ...])',
  ARRAYFORMULA: 'ARRAYFORMULA(expr) — Element-wise array calculation',
  SPARKLINE: 'SPARKLINE(data, [charttype]) — Inline mini chart',
  QUERY: 'QUERY(range, "SELECT ... WHERE ... GROUP BY ... ORDER BY ... LIMIT ...")',
};

export interface NamedRangeDef {
  name: string;
  range: string;
  sheetName?: string;
}

export interface FormulaEngineOptions {
  locale?: string;
  timezone?: string;
  iterativeCalc?: boolean;
  maxIterations?: number;
  convergenceThreshold?: number;
  namedRanges?: NamedRangeDef[];
  namedFunctions?: NamedFunction[];
  nowMs?: number;
}

export interface WorkbookContext {
  sheets: Record<string, Record<string, string>>; // sheetName -> ("row:col" -> raw value/formula)
  defaultSheetName: string;
  options?: FormulaEngineOptions;
}

export interface SpillRangeInfo {
  anchorKey: string; // "sheetName!row:col"
  sheetName: string;
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export interface GraphEvaluationResult {
  values: Record<string, CellValue>; // "sheetName!row:col" -> evaluated value (top-left anchor for arrays)
  spillValues: Record<string, { value: CellValue; anchorKey: string }>; // spilled target cells
  spillRanges: SpillRangeInfo[];
  cycles: string[][];
  evalCounts: Record<string, number>;
  sparklines: Record<string, SparklineSpec>;
}

/**
 * Helper to apply element-wise arithmetic for ARRAYFORMULA.
 */
function applyBinaryOp(op: string, l: CellValue, r: CellValue): CellValue {
  if (isError(l)) return l;
  if (isError(r)) return r;
  if (op === '&') return toStringVal(l) + toStringVal(r);

  if (['=', '<>', '<', '<=', '>', '>='].includes(op)) {
    const ln = typeof l === 'number' ? l : (typeof l === 'string' && l !== '' && !Number.isNaN(Number(l)) ? Number(l) : NaN);
    const rn = typeof r === 'number' ? r : (typeof r === 'string' && r !== '' && !Number.isNaN(Number(r)) ? Number(r) : NaN);
    if (!Number.isNaN(ln) && !Number.isNaN(rn)) {
      if (op === '=') return ln === rn;
      if (op === '<>') return ln !== rn;
      if (op === '<') return ln < rn;
      if (op === '<=') return ln <= rn;
      if (op === '>') return ln > rn;
      if (op === '>=') return ln >= rn;
    }
    const ls = toStringVal(l).toLowerCase();
    const rs = toStringVal(r).toLowerCase();
    if (op === '=') return ls === rs;
    if (op === '<>') return ls !== rs;
    if (op === '<') return ls < rs;
    if (op === '<=') return ls <= rs;
    if (op === '>') return ls > rs;
    if (op === '>=') return ls >= rs;
  }

  const ln = toNumber(l);
  const rn = toNumber(r);
  if (Number.isNaN(ln) || Number.isNaN(rn)) return makeError('#VALUE!');
  if (op === '+') return safeAdd(ln, rn);
  if (op === '-') return safeSub(ln, rn);
  if (op === '*') return safeMul(ln, rn);
  if (op === '/') return rn === 0 ? makeError('#DIV/0!') : safeDiv(ln, rn);
  if (op === '^') return roundSig15(Math.pow(ln, rn));
  return makeError('#ERROR!');
}

export class FormulaEngine {
  private cache = new Map<string, CellValue>();
  private visiting = new Set<string>();
  private sheetNameLookup = new Map<string, string>();
  private namedRangesMap: Record<string, { sheetName?: string; range: string }> = {};
  private namedFunctionsMap = new Map<string, NamedFunction>();
  private ctx: WorkbookContext;
  private options: FormulaEngineOptions;
  private activeEvalRow = 0;
  private activeEvalCol = 0;
  private arrayMode = false;
  private evalCounts = new Map<string, number>();

  constructor(ctx: WorkbookContext) {
    this.ctx = ctx;
    this.options = ctx.options ?? {};
    for (const name of Object.keys(ctx.sheets)) {
      this.sheetNameLookup.set(name.toLowerCase(), name);
    }
    for (const nr of this.options.namedRanges ?? []) {
      if (nr.name && nr.range) {
        this.namedRangesMap[nr.name.trim().toLowerCase()] = {
          sheetName: nr.sheetName,
          range: nr.range,
        };
      }
    }
    for (const nf of this.options.namedFunctions ?? []) {
      if (nf.name && nf.body) {
        this.namedFunctionsMap.set(nf.name.trim().toUpperCase(), nf);
      }
    }
  }

  private resolveSheetName(name?: string): string {
    if (!name) return this.ctx.defaultSheetName;
    return this.sheetNameLookup.get(name.toLowerCase()) ?? name;
  }

  getRaw(sheetName: string, row: number, col: number): string {
    const resolved = this.resolveSheetName(sheetName);
    return this.ctx.sheets[resolved]?.[cellKey(row, col)] ?? '';
  }

  private normalizeRawFormula(raw: string): string {
    if (!raw.startsWith('=')) return raw;
    return canonicalizeFormula(raw, this.options.locale);
  }

  private parseFormulaAst(raw: string): AstNode {
    const canonical = this.normalizeRawFormula(raw);
    const tokens = tokenize(canonical.slice(1));
    return new Parser(tokens).parse();
  }

  /**
   * Builds the full Interval-Tree dependency graph, detects cycles via Tarjan's SCC,
   * evaluates nodes once in Kahn topological order (with optional iterative convergence),
   * and computes dynamic array spills with #REF! collision detection.
   */
  evaluateWorkbookWithGraph(dirtySeeds?: string[]): GraphEvaluationResult {
    const graph = new FormulaDependencyGraph();
    const astCache = new Map<string, AstNode | null>();

    for (const [sheetName, cellMap] of Object.entries(this.ctx.sheets)) {
      for (const [k, raw] of Object.entries(cellMap)) {
        if (typeof raw !== 'string' || !raw.startsWith('=')) continue;
        const parts = k.split(':');
        if (parts.length !== 2) continue;
        const row = parseInt(parts[0], 10);
        const col = parseInt(parts[1], 10);
        if (Number.isNaN(row) || Number.isNaN(col)) continue;

        const id = nodeId(sheetName, row, col);
        try {
          const ast = this.parseFormulaAst(raw);
          astCache.set(id, ast);
          const directCells: string[] = [];
          const ranges: RangeDep[] = [];
          collectAstDependencies(
            ast,
            sheetName,
            (n) => this.resolveSheetName(n),
            this.namedRangesMap,
            directCells,
            ranges,
          );
          graph.setDependencies(id, directCells, ranges);
        } catch {
          astCache.set(id, null);
          graph.setDependencies(id, [], []);
        }
      }
    }

    const plan = graph.planEvaluation(dirtySeeds);
    const cycleSet = plan.cycleNodes;

    // Seed cache with literals & handle cycles
    this.cache.clear();
    this.evalCounts.clear();

    if (!this.options.iterativeCalc) {
      for (const cid of cycleSet) {
        this.cache.set(cid, makeError('#CIRC!', 'Circular reference detected'));
      }
    } else {
      // Initialize cyclic nodes to 0 for iterative convergence
      for (const cid of cycleSet) {
        this.cache.set(cid, 0);
      }
    }

    // Evaluate acyclic nodes in Kahn topological order — each diamond node evaluates ONCE!
    for (const id of plan.topoOrder) {
      if (cycleSet.has(id)) continue;
      const coord = parseNodeId(id);
      if (!coord) continue;
      const ast = astCache.get(id);
      if (!ast) {
        this.cache.set(id, makeError('#ERROR!', 'Formula syntax error'));
        continue;
      }
      this.activeEvalRow = coord.row;
      this.activeEvalCol = coord.col;
      this.evalCounts.set(id, (this.evalCounts.get(id) ?? 0) + 1);
      try {
        const val = this.evalNode(ast, coord.sheetName);
        this.cache.set(id, val);
      } catch (err) {
        this.cache.set(id, makeError('#ERROR!', err instanceof Error ? err.message : 'Formula error'));
      }
    }

    // Iterative calculation for cyclic SCCs when enabled
    if (this.options.iterativeCalc && plan.cycles.length > 0) {
      const maxIter = Math.max(1, Math.min(500, this.options.maxIterations ?? 50));
      const eps = Math.max(1e-12, this.options.convergenceThreshold ?? 0.001);
      for (const scc of plan.cycles) {
        for (let iter = 0; iter < maxIter; iter++) {
          let maxDelta = 0;
          for (const id of scc) {
            const coord = parseNodeId(id);
            const ast = astCache.get(id);
            if (!coord || !ast) continue;
            const prev = this.cache.get(id);
            this.activeEvalRow = coord.row;
            this.activeEvalCol = coord.col;
            this.evalCounts.set(id, (this.evalCounts.get(id) ?? 0) + 1);
            let next: CellValue;
            try {
              next = this.evalNode(ast, coord.sheetName);
            } catch (err) {
              next = makeError('#ERROR!', err instanceof Error ? err.message : 'Formula error');
            }
            this.cache.set(id, next);
            if (typeof prev === 'number' && typeof next === 'number') {
              maxDelta = Math.max(maxDelta, Math.abs(next - prev));
            } else if (prev !== next) {
              maxDelta = Infinity;
            }
          }
          if (maxDelta < eps) break;
        }
      }
    }

    // Collect results & resolve dynamic array spills with #REF! collision detection
    const values: Record<string, CellValue> = {};
    const spillValues: Record<string, { value: CellValue; anchorKey: string }> = {};
    const spillRanges: SpillRangeInfo[] = [];
    const sparklines: Record<string, SparklineSpec> = {};
    const occupiedSpillTargets = new Set<string>();

    for (const [id, val] of this.cache.entries()) {
      if (Array.isArray(val) && val.length > 0) {
        const coord = parseNodeId(id);
        if (!coord) {
          values[id] = val;
          continue;
        }
        const matrix = toMatrix(val);
        const h = matrix.length;
        const w = matrix[0]?.length ?? 1;
        if (h === 1 && w === 1) {
          values[id] = matrix[0][0] ?? null;
          continue;
        }
        // Check spill collision against non-empty raw cells OR previously claimed spill cells
        let collided = false;
        const sheetRaw = this.ctx.sheets[coord.sheetName] ?? {};
        for (let dr = 0; dr < h && !collided; dr++) {
          for (let dc = 0; dc < w && !collided; dc++) {
            if (dr === 0 && dc === 0) continue;
            const tr = coord.row + dr;
            const tc = coord.col + dc;
            const targetRaw = sheetRaw[cellKey(tr, tc)];
            const targetId = nodeId(coord.sheetName, tr, tc);
            if ((targetRaw !== undefined && targetRaw !== '') || occupiedSpillTargets.has(targetId)) {
              collided = true;
            }
          }
        }
        if (collided) {
          values[id] = makeError('#REF!', 'Array result was not expanded because it would overwrite data.');
        } else {
          values[id] = matrix[0][0] ?? null;
          spillRanges.push({
            anchorKey: id,
            sheetName: coord.sheetName,
            r1: coord.row,
            c1: coord.col,
            r2: coord.row + h - 1,
            c2: coord.col + w - 1,
          });
          for (let dr = 0; dr < h; dr++) {
            for (let dc = 0; dc < w; dc++) {
              const targetId = nodeId(coord.sheetName, coord.row + dr, coord.col + dc);
              occupiedSpillTargets.add(targetId);
              if (dr === 0 && dc === 0) continue;
              const cellVal = matrix[dr]?.[dc] ?? null;
              spillValues[targetId] = { value: cellVal, anchorKey: id };
              const sl = parseSparklineValue(cellVal);
              if (sl) sparklines[targetId] = sl;
            }
          }
        }
      } else {
        values[id] = val;
        const sl = parseSparklineValue(val);
        if (sl) sparklines[id] = sl;
      }
    }

    const evalCountsObj: Record<string, number> = {};
    for (const [k, v] of this.evalCounts.entries()) evalCountsObj[k] = v;

    return {
      values,
      spillValues,
      spillRanges,
      cycles: plan.cycles,
      evalCounts: evalCountsObj,
      sparklines,
    };
  }

  evaluateCell(sheetName: string, row: number, col: number): CellValue {
    const resolved = this.resolveSheetName(sheetName);
    const id = `${resolved}!${row}:${col}`;
    if (this.cache.has(id)) {
      return this.cache.get(id)!;
    }
    if (this.visiting.has(id)) {
      return makeError('#CIRC!', 'Circular reference detected');
    }

    const raw = this.getRaw(resolved, row, col);
    if (raw === '' || raw === undefined) {
      this.cache.set(id, null);
      return null;
    }

    if (!raw.startsWith('=')) {
      const literal = this.parseLiteral(raw);
      this.cache.set(id, literal);
      return literal;
    }

    this.visiting.add(id);
    this.evalCounts.set(id, (this.evalCounts.get(id) ?? 0) + 1);
    const prevR = this.activeEvalRow;
    const prevC = this.activeEvalCol;
    this.activeEvalRow = row;
    this.activeEvalCol = col;
    let result: CellValue;
    try {
      const ast = this.parseFormulaAst(raw);
      result = this.evalNode(ast, resolved);
    } catch (err) {
      result = makeError('#ERROR!', err instanceof Error ? err.message : 'Formula syntax error');
    } finally {
      this.visiting.delete(id);
      this.activeEvalRow = prevR;
      this.activeEvalCol = prevC;
    }

    this.cache.set(id, result);
    return result;
  }

  private parseLiteral(raw: string): CellValue {
    const trimmed = raw.trim();
    if (trimmed === '') return '';
    if (trimmed.toUpperCase() === 'TRUE') return true;
    if (trimmed.toUpperCase() === 'FALSE') return false;
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      return Number(trimmed);
    }
    // Locale decimal literal (e.g. "12,5" in de-DE)
    const cfg = getLocaleConfig(this.options.locale);
    if (cfg.decimalSep === ',' && /^-?\d+,\d+$/.test(trimmed)) {
      return Number(trimmed.replace(',', '.'));
    }
    if (/^-?\d+([.,]\d+)?%$/.test(trimmed)) {
      return roundSig15(Number(trimmed.slice(0, -1).replace(',', '.')) / 100);
    }
    if (/^-?[$€£][\d,.\s]+$/.test(trimmed)) {
      let clean = trimmed.replace(/[$€£\s]/g, '');
      if (cfg.decimalSep === ',') clean = clean.replace(/\./g, '').replace(',', '.');
      else clean = clean.replace(/,/g, '');
      const num = Number(clean);
      if (Number.isFinite(num)) return num;
    }
    return raw;
  }

  private evalRange(startRaw: string, endRaw: string, activeSheet: string): CellValue[][] | CellError {
    const start = parseCellAddress(startRaw);
    const end = parseCellAddress(endRaw);
    if (!start || !end) return makeError('#REF!', 'Invalid range');
    const sheet = this.resolveSheetName(start.sheetName ?? end.sheetName ?? activeSheet);
    if (!this.ctx.sheets[sheet]) return makeError('#REF!', `Unknown sheet: ${sheet}`);

    const r1 = Math.min(start.row, end.row);
    const c1 = Math.min(start.col, end.col);
    const r2 = Math.max(start.row, end.row);
    const c2 = Math.max(start.col, end.col);

    if ((r2 - r1 + 1) * (c2 - c1 + 1) > 100000) {
      return makeError('#NUM!', 'Range too large');
    }

    const matrix: CellValue[][] = [];
    for (let r = r1; r <= r2; r++) {
      const rowArr: CellValue[] = [];
      for (let c = c1; c <= c2; c++) {
        rowArr.push(this.evaluateCell(sheet, r, c));
      }
      matrix.push(rowArr);
    }
    return matrix;
  }

  private evalNode(node: AstNode, activeSheet: string): CellValue {
    switch (node.kind) {
      case 'number':
        return node.value;
      case 'string':
        return node.value;
      case 'boolean':
        return node.value;
      case 'error':
        return makeError(node.code);
      case 'array':
        return node.rows.map((row) => row.map((cell) => this.evalNode(cell, activeSheet)));
      case 'ref': {
        const named = this.namedRangesMap[node.raw.toLowerCase()];
        if (named) {
          const rng = parseRange(named.range);
          if (rng) {
            const s = this.resolveSheetName(rng.sheetName ?? named.sheetName ?? activeSheet);
            return this.evalRange(
              addressFromRowCol(rng.r1, rng.c1),
              addressFromRowCol(rng.r2, rng.c2),
              s,
            );
          }
          const single = parseCellAddress(named.range);
          if (single) {
            const s = this.resolveSheetName(single.sheetName ?? named.sheetName ?? activeSheet);
            return this.evaluateCell(s, single.row, single.col);
          }
        }
        const addr = parseCellAddress(node.raw);
        if (!addr) return makeError('#NAME?', `Unknown reference: ${node.raw}`);
        const sheet = this.resolveSheetName(addr.sheetName ?? activeSheet);
        if (!this.ctx.sheets[sheet]) return makeError('#REF!', `Unknown sheet: ${sheet}`);
        return this.evaluateCell(sheet, addr.row, addr.col);
      }
      case 'range':
        return this.evalRange(node.start, node.end, activeSheet);
      case 'unary': {
        const val = this.evalNode(node.arg, activeSheet);
        if (isError(val)) return val;
        if (this.arrayMode && Array.isArray(val)) {
          return toMatrix(val).map((row) =>
            row.map((c) => {
              if (isError(c)) return c;
              const n = toNumber(c);
              return Number.isNaN(n) ? makeError('#VALUE!') : node.op === '-' ? -n : n;
            }),
          );
        }
        const num = toNumber(val);
        if (Number.isNaN(num)) return makeError('#VALUE!');
        return node.op === '-' ? -num : num;
      }
      case 'percent': {
        const val = this.evalNode(node.arg, activeSheet);
        if (isError(val)) return val;
        const num = toNumber(val);
        if (Number.isNaN(num)) return makeError('#VALUE!');
        return safeDiv(num, 100);
      }
      case 'binary': {
        const l = this.evalNode(node.left, activeSheet);
        if (isError(l)) return l;
        const r = this.evalNode(node.right, activeSheet);
        if (isError(r)) return r;

        if (this.arrayMode && (Array.isArray(l) || Array.isArray(r))) {
          const lm = toMatrix(l);
          const rm = toMatrix(r);
          const rows = Math.max(lm.length, rm.length);
          const cols = Math.max(lm[0]?.length ?? 1, rm[0]?.length ?? 1);
          const out: CellValue[][] = [];
          for (let ri = 0; ri < rows; ri++) {
            const rowOut: CellValue[] = [];
            for (let ci = 0; ci < cols; ci++) {
              const lv = lm[lm.length === 1 ? 0 : ri]?.[lm[0].length === 1 ? 0 : ci] ?? null;
              const rv = rm[rm.length === 1 ? 0 : ri]?.[rm[0].length === 1 ? 0 : ci] ?? null;
              rowOut.push(applyBinaryOp(node.op, lv, rv));
            }
            out.push(rowOut);
          }
          return out;
        }
        return applyBinaryOp(node.op, l, r);
      }
      case 'call':
        return this.evalCall(node.name, node.args, activeSheet);
    }
  }

  private evalCall(name: string, argNodes: AstNode[], activeSheet: string): CellValue {
    // Check user-defined Named Functions first!
    const customFn = this.namedFunctionsMap.get(name);
    if (customFn) {
      const argVals = argNodes.map((n) => this.evalNode(n, activeSheet));
      let expr = customFn.body.startsWith('=') ? customFn.body.slice(1) : customFn.body;
      customFn.params.forEach((param, idx) => {
        const pVal = argVals[idx] ?? 0;
        const literal = isError(pVal)
          ? pVal.code
          : typeof pVal === 'string'
            ? `"${pVal.replace(/"/g, '""')}"`
            : typeof pVal === 'boolean'
              ? (pVal ? 'TRUE' : 'FALSE')
              : String(pVal ?? 0);
        expr = expr.replace(new RegExp(`\\b${param.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'), literal);
      });
      try {
        return this.evalNode(this.parseFormulaAst(`=${expr}`), activeSheet);
      } catch {
        return makeError('#ERROR!', `Error in named function ${name}`);
      }
    }

    // Lazy-evaluation / special-syntax functions
    if (name === 'IF') {
      const cond = argNodes[0] ? this.evalNode(argNodes[0], activeSheet) : false;
      if (isError(cond)) return cond;
      const truthy = Boolean(
        typeof cond === 'number'
          ? cond !== 0
          : typeof cond === 'string'
            ? cond.toUpperCase() !== 'FALSE' && cond !== ''
            : cond,
      );
      if (truthy) return argNodes[1] ? this.evalNode(argNodes[1], activeSheet) : true;
      return argNodes[2] ? this.evalNode(argNodes[2], activeSheet) : false;
    }

    if (name === 'IFS') {
      for (let i = 0; i + 1 < argNodes.length; i += 2) {
        const c = this.evalNode(argNodes[i], activeSheet);
        if (isError(c)) return c;
        if (c) return this.evalNode(argNodes[i + 1], activeSheet);
      }
      return makeError('#N/A');
    }

    if (name === 'SWITCH') {
      if (argNodes.length < 3) return makeError('#VALUE!');
      const target = this.evalNode(argNodes[0], activeSheet);
      if (isError(target)) return target;
      const tStr = toStringVal(target).toLowerCase();
      let i = 1;
      for (; i + 1 < argNodes.length; i += 2) {
        const matchVal = this.evalNode(argNodes[i], activeSheet);
        if (toStringVal(matchVal).toLowerCase() === tStr) {
          return this.evalNode(argNodes[i + 1], activeSheet);
        }
      }
      if (i < argNodes.length) return this.evalNode(argNodes[i], activeSheet);
      return makeError('#N/A');
    }

    if (name === 'IFERROR') {
      const v = argNodes[0] ? this.evalNode(argNodes[0], activeSheet) : null;
      if (isError(v)) return argNodes[1] ? this.evalNode(argNodes[1], activeSheet) : '';
      return v;
    }

    if (name === 'IFNA') {
      const v = argNodes[0] ? this.evalNode(argNodes[0], activeSheet) : null;
      if (isError(v) && v.code === '#N/A') return argNodes[1] ? this.evalNode(argNodes[1], activeSheet) : '';
      return v;
    }

    if (name === 'ARRAYFORMULA') {
      if (!argNodes[0]) return makeError('#VALUE!');
      const prev = this.arrayMode;
      this.arrayMode = true;
      try {
        return this.evalNode(argNodes[0], activeSheet);
      } finally {
        this.arrayMode = prev;
      }
    }

    if (name === 'FILTER') {
      if (argNodes.length < 2) return makeError('#VALUE!');
      const matVal = this.evalNode(argNodes[0], activeSheet);
      if (isError(matVal)) return matVal;
      const mat = toMatrix(matVal);
      const prev = this.arrayMode;
      this.arrayMode = true;
      let condLists: CellValue[][];
      try {
        condLists = argNodes.slice(1).map((node) => {
          const cv = this.evalNode(node, activeSheet);
          if (isError(cv)) return [cv];
          return Array.isArray(cv) ? cv.flat() : [cv];
        });
      } finally {
        this.arrayMode = prev;
      }
      const errCond = condLists.find((cl) => cl.length === 1 && isError(cl[0]));
      if (errCond) return errCond[0];
      const out: CellValue[][] = [];
      for (let i = 0; i < mat.length; i++) {
        const ok = condLists.every((cl) => {
          const v = cl[i];
          return typeof v === 'number' ? v !== 0 : Boolean(v);
        });
        if (ok) out.push([...mat[i]]);
      }
      return out.length === 0 ? makeError('#N/A', 'No matches found in FILTER') : out;
    }

    if (name === 'ROW') {
      if (!argNodes[0]) return this.activeEvalRow + 1;
      const n = argNodes[0];
      if (n.kind === 'ref') {
        const addr = parseCellAddress(n.raw);
        return addr ? addr.row + 1 : makeError('#REF!');
      }
      if (n.kind === 'range') {
        const addr = parseCellAddress(n.start);
        return addr ? addr.row + 1 : makeError('#REF!');
      }
      return this.activeEvalRow + 1;
    }

    if (name === 'COLUMN') {
      if (!argNodes[0]) return this.activeEvalCol + 1;
      const n = argNodes[0];
      if (n.kind === 'ref') {
        const addr = parseCellAddress(n.raw);
        return addr ? addr.col + 1 : makeError('#REF!');
      }
      if (n.kind === 'range') {
        const addr = parseCellAddress(n.start);
        return addr ? addr.col + 1 : makeError('#REF!');
      }
      return this.activeEvalCol + 1;
    }

    const args = argNodes.map((n) => this.evalNode(n, activeSheet));

    // Propagate errors for non-guard functions
    const errorBypass = name === 'ISBLANK' || name === 'ISNUMBER' || name === 'ISTEXT' || name === 'ISERROR' || name === 'ISLOGICAL';
    if (!errorBypass) {
      for (const a of args) {
        if (isError(a)) return a;
        if (Array.isArray(a)) {
          for (const row of a) {
            for (const cell of row) {
              if (isError(cell)) return cell;
            }
          }
        }
      }
    }

    const flat = flattenValues(args);
    const nums = flat.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

    switch (name) {
      case 'SUM':
        return roundSig15(nums.reduce((acc, n) => acc + n, 0));
      case 'AVERAGE':
        return nums.length === 0 ? makeError('#DIV/0!') : roundSig15(nums.reduce((acc, n) => acc + n, 0) / nums.length);
      case 'MEDIAN': {
        if (nums.length === 0) return makeError('#NUM!');
        const sorted = [...nums].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        return sorted.length % 2 === 1 ? sorted[mid] : roundSig15((sorted[mid - 1] + sorted[mid]) / 2);
      }
      case 'MIN':
        return nums.length === 0 ? 0 : Math.min(...nums);
      case 'MAX':
        return nums.length === 0 ? 0 : Math.max(...nums);
      case 'COUNT':
        return nums.length;
      case 'COUNTA':
        return flat.filter((v) => v !== null && v !== '').length;
      case 'COUNTBLANK':
        return flat.filter((v) => v === null || v === '').length;
      case 'SUBTOTAL': {
        const code = Math.trunc(toNumber(args[0] ?? 0));
        const subFlat = flattenValues(args.slice(1));
        const subNums = subFlat.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
        const normCode = code >= 100 ? code - 100 : code;
        switch (normCode) {
          case 1: return subNums.length ? roundSig15(subNums.reduce((a, b) => a + b, 0) / subNums.length) : makeError('#DIV/0!');
          case 2: return subNums.length;
          case 3: return subFlat.filter((v) => v !== null && v !== '').length;
          case 4: return subNums.length ? Math.max(...subNums) : 0;
          case 5: return subNums.length ? Math.min(...subNums) : 0;
          case 6: return subNums.length ? roundSig15(subNums.reduce((a, b) => a * b, 1)) : 0;
          case 9: return roundSig15(subNums.reduce((a, b) => a + b, 0));
          default: return makeError('#VALUE!', `Unsupported SUBTOTAL code: ${code}`);
        }
      }
      case 'SUMPRODUCT': {
        if (args.length === 0) return makeError('#VALUE!');
        const arrays = args.map((a) => (Array.isArray(a) ? a.flat() : [a]));
        const len = arrays[0].length;
        if (arrays.some((a) => a.length !== len)) return makeError('#VALUE!');
        let total = 0;
        for (let i = 0; i < len; i++) {
          let prod = 1;
          for (const arr of arrays) {
            const v = arr[i];
            const n = typeof v === 'number' ? v : 0;
            prod *= n;
          }
          total += prod;
        }
        return roundSig15(total);
      }
      case 'ROUND': {
        const n = toNumber(args[0] ?? 0);
        const p = toNumber(args[1] ?? 0);
        return Number.isNaN(n) || Number.isNaN(p) ? makeError('#VALUE!') : roundToPlaces(n, p);
      }
      case 'ROUNDUP': {
        const n = toNumber(args[0] ?? 0);
        const p = toNumber(args[1] ?? 0);
        return Number.isNaN(n) || Number.isNaN(p) ? makeError('#VALUE!') : roundUpToPlaces(n, p);
      }
      case 'ROUNDDOWN': {
        const n = toNumber(args[0] ?? 0);
        const p = toNumber(args[1] ?? 0);
        return Number.isNaN(n) || Number.isNaN(p) ? makeError('#VALUE!') : roundDownToPlaces(n, p);
      }
      case 'MROUND': {
        const n = toNumber(args[0] ?? 0);
        const f = toNumber(args[1] ?? 1);
        if (f === 0) return 0;
        return roundSig15(Math.round(n / f) * f);
      }
      case 'ABS': {
        const n = toNumber(args[0] ?? 0);
        return Number.isNaN(n) ? makeError('#VALUE!') : Math.abs(n);
      }
      case 'MOD': {
        const n = toNumber(args[0] ?? 0);
        const d = toNumber(args[1] ?? 1);
        return d === 0 ? makeError('#DIV/0!') : roundSig15(n % d);
      }
      case 'POWER':
        return roundSig15(Math.pow(toNumber(args[0] ?? 0), toNumber(args[1] ?? 1)));
      case 'SQRT': {
        const n = toNumber(args[0] ?? 0);
        return n < 0 ? makeError('#NUM!') : roundSig15(Math.sqrt(n));
      }
      case 'LOG': {
        const n = toNumber(args[0] ?? 0);
        const base = toNumber(args[1] ?? 10);
        if (n <= 0 || base <= 0 || base === 1) return makeError('#NUM!');
        return roundSig15(Math.log(n) / Math.log(base));
      }
      case 'EXP':
        return roundSig15(Math.exp(toNumber(args[0] ?? 0)));
      case 'SIGN': {
        const n = toNumber(args[0] ?? 0);
        return n > 0 ? 1 : n < 0 ? -1 : 0;
      }
      case 'PI':
        return Math.PI;
      case 'RAND':
        return roundSig15(Math.random());
      case 'RANDBETWEEN': {
        const lo = Math.ceil(toNumber(args[0] ?? 0));
        const hi = Math.floor(toNumber(args[1] ?? 1));
        if (lo > hi) return makeError('#NUM!');
        return lo + Math.floor(Math.random() * (hi - lo + 1));
      }
      case 'INT':
      case 'FLOOR':
        return Math.floor(toNumber(args[0] ?? 0));
      case 'CEILING':
        return Math.ceil(toNumber(args[0] ?? 0));
      case 'AND':
        return flat.every((v) => Boolean(v));
      case 'OR':
        return flat.some((v) => Boolean(v));
      case 'XOR':
        return flat.filter((v) => Boolean(v)).length % 2 === 1;
      case 'NOT':
        return !Boolean(args[0]);
      case 'ISBLANK':
        return args[0] === null || args[0] === '';
      case 'ISNUMBER':
        return typeof args[0] === 'number' && Number.isFinite(args[0]);
      case 'ISTEXT':
        return typeof args[0] === 'string';
      case 'ISERROR':
        return isError(args[0]);
      case 'ISLOGICAL':
        return typeof args[0] === 'boolean';
      case 'COUNTIF': {
        const range = Array.isArray(args[0]) ? args[0].flat() : [args[0] ?? null];
        return range.filter((v) => matchCriteria(v, args[1] ?? '')).length;
      }
      case 'COUNTIFS': {
        if (args.length < 2 || args.length % 2 !== 0) return makeError('#VALUE!');
        const ranges: { r: CellValue[]; crit: CellValue }[] = [];
        for (let i = 0; i < args.length; i += 2) {
          ranges.push({ r: Array.isArray(args[i]) ? (args[i] as CellValue[][]).flat() : [args[i] ?? null], crit: args[i + 1] ?? '' });
        }
        let count = 0;
        for (let idx = 0; idx < ranges[0].r.length; idx++) {
          if (ranges.every(({ r, crit }) => matchCriteria(r[idx] ?? null, crit))) count++;
        }
        return count;
      }
      case 'SUMIF': {
        const range = Array.isArray(args[0]) ? args[0].flat() : [args[0] ?? null];
        const crit = args[1] ?? '';
        const sumRange = args[2] ? (Array.isArray(args[2]) ? args[2].flat() : [args[2]]) : range;
        let total = 0;
        for (let i = 0; i < range.length; i++) {
          if (matchCriteria(range[i], crit) && typeof sumRange[i] === 'number') total += sumRange[i] as number;
        }
        return roundSig15(total);
      }
      case 'SUMIFS': {
        if (args.length < 3) return makeError('#VALUE!');
        const sumRange = Array.isArray(args[0]) ? args[0].flat() : [args[0] ?? null];
        const pairs: { r: CellValue[]; crit: CellValue }[] = [];
        for (let i = 1; i + 1 < args.length; i += 2) {
          pairs.push({ r: Array.isArray(args[i]) ? (args[i] as CellValue[][]).flat() : [args[i] ?? null], crit: args[i + 1] ?? '' });
        }
        let total = 0;
        for (let i = 0; i < sumRange.length; i++) {
          if (pairs.every(({ r, crit }) => matchCriteria(r[i] ?? null, crit)) && typeof sumRange[i] === 'number') {
            total += sumRange[i] as number;
          }
        }
        return roundSig15(total);
      }
      case 'AVERAGEIF': {
        const range = Array.isArray(args[0]) ? args[0].flat() : [args[0] ?? null];
        const crit = args[1] ?? '';
        const avgRange = args[2] ? (Array.isArray(args[2]) ? args[2].flat() : [args[2]]) : range;
        let total = 0;
        let count = 0;
        for (let i = 0; i < range.length; i++) {
          if (matchCriteria(range[i], crit) && typeof avgRange[i] === 'number') {
            total += avgRange[i] as number;
            count++;
          }
        }
        return count === 0 ? makeError('#DIV/0!') : roundSig15(total / count);
      }
      case 'AVERAGEIFS': {
        if (args.length < 3) return makeError('#VALUE!');
        const avgRange = Array.isArray(args[0]) ? args[0].flat() : [args[0] ?? null];
        const pairs: { r: CellValue[]; crit: CellValue }[] = [];
        for (let i = 1; i + 1 < args.length; i += 2) {
          pairs.push({ r: Array.isArray(args[i]) ? (args[i] as CellValue[][]).flat() : [args[i] ?? null], crit: args[i + 1] ?? '' });
        }
        let total = 0;
        let count = 0;
        for (let i = 0; i < avgRange.length; i++) {
          if (pairs.every(({ r, crit }) => matchCriteria(r[i] ?? null, crit)) && typeof avgRange[i] === 'number') {
            total += avgRange[i] as number;
            count++;
          }
        }
        return count === 0 ? makeError('#DIV/0!') : roundSig15(total / count);
      }
      case 'MAXIFS':
      case 'MINIFS': {
        if (args.length < 3) return makeError('#VALUE!');
        const targetRange = Array.isArray(args[0]) ? args[0].flat() : [args[0] ?? null];
        const pairs: { r: CellValue[]; crit: CellValue }[] = [];
        for (let i = 1; i + 1 < args.length; i += 2) {
          pairs.push({ r: Array.isArray(args[i]) ? (args[i] as CellValue[][]).flat() : [args[i] ?? null], crit: args[i + 1] ?? '' });
        }
        const matched: number[] = [];
        for (let i = 0; i < targetRange.length; i++) {
          if (pairs.every(({ r, crit }) => matchCriteria(r[i] ?? null, crit)) && typeof targetRange[i] === 'number') {
            matched.push(targetRange[i] as number);
          }
        }
        if (matched.length === 0) return 0;
        return name === 'MAXIFS' ? Math.max(...matched) : Math.min(...matched);
      }
      case 'VLOOKUP': {
        const table = args[1];
        const colIdx = Math.trunc(toNumber(args[2] ?? 1)) - 1;
        if (!Array.isArray(table)) return makeError('#VALUE!');
        if (colIdx < 0 || colIdx >= (table[0]?.length ?? 0)) return makeError('#REF!');
        const keyStr = toStringVal(args[0]).toLowerCase();
        for (const row of table) {
          if (toStringVal(row[0]).toLowerCase() === keyStr) return row[colIdx] ?? '';
        }
        return makeError('#N/A');
      }
      case 'HLOOKUP': {
        const table = args[1];
        const rowIdx = Math.trunc(toNumber(args[2] ?? 1)) - 1;
        if (!Array.isArray(table) || table.length === 0) return makeError('#VALUE!');
        if (rowIdx < 0 || rowIdx >= table.length) return makeError('#REF!');
        const keyStr = toStringVal(args[0]).toLowerCase();
        const colIdx = table[0].findIndex((v) => toStringVal(v).toLowerCase() === keyStr);
        return colIdx === -1 ? makeError('#N/A') : (table[rowIdx]?.[colIdx] ?? '');
      }
      case 'XLOOKUP': {
        const key = toStringVal(args[0] ?? '').toLowerCase();
        const lookup = Array.isArray(args[1]) ? args[1].flat() : [args[1] ?? null];
        const result = Array.isArray(args[2]) ? args[2].flat() : [args[2] ?? null];
        const fallback = args[3] !== undefined ? args[3] : makeError('#N/A');
        const idx = lookup.findIndex((v) => toStringVal(v).toLowerCase() === key);
        return idx === -1 ? fallback : (result[idx] ?? '');
      }
      case 'INDEX': {
        const table = args[0];
        const rowIdx = Math.trunc(toNumber(args[1] ?? 1)) - 1;
        const colIdx = args[2] !== undefined ? Math.trunc(toNumber(args[2])) - 1 : 0;
        if (!Array.isArray(table)) return rowIdx === 0 ? table : makeError('#REF!');
        return table[rowIdx]?.[colIdx] ?? makeError('#REF!');
      }
      case 'MATCH': {
        const key = toStringVal(args[0] ?? '').toLowerCase();
        const list = Array.isArray(args[1]) ? args[1].flat() : [args[1] ?? null];
        const idx = list.findIndex((v) => toStringVal(v).toLowerCase() === key);
        return idx === -1 ? makeError('#N/A') : idx + 1;
      }
      case 'ROWS':
        return Array.isArray(args[0]) ? args[0].length : 1;
      case 'COLUMNS':
        return Array.isArray(args[0]) ? (args[0][0]?.length ?? 1) : 1;
      case 'CONCAT':
      case 'CONCATENATE':
        return flat.map((v) => toStringVal(v)).join('');
      case 'TEXTJOIN': {
        const delim = toStringVal(args[0] ?? '');
        const ignoreEmpty = Boolean(args[1]);
        const rest = flattenValues(args.slice(2)).map((v) => toStringVal(v));
        return (ignoreEmpty ? rest.filter((s) => s !== '') : rest).join(delim);
      }
      case 'LEFT':
        return toStringVal(args[0] ?? '').slice(0, Math.max(0, Math.trunc(toNumber(args[1] ?? 1))));
      case 'RIGHT': {
        const s = toStringVal(args[0] ?? '');
        const c = Math.max(0, Math.trunc(toNumber(args[1] ?? 1)));
        return c === 0 ? '' : s.slice(-c);
      }
      case 'MID': {
        const s = toStringVal(args[0] ?? '');
        const start = Math.max(0, Math.trunc(toNumber(args[1] ?? 1)) - 1);
        const len = Math.max(0, Math.trunc(toNumber(args[2] ?? s.length)));
        return s.slice(start, start + len);
      }
      case 'LEN':
        return toStringVal(args[0] ?? '').length;
      case 'TRIM':
        return toStringVal(args[0] ?? '').trim().replace(/\s+/g, ' ');
      case 'UPPER':
        return toStringVal(args[0] ?? '').toUpperCase();
      case 'LOWER':
        return toStringVal(args[0] ?? '').toLowerCase();
      case 'PROPER':
        return toStringVal(args[0] ?? '').replace(/\b\w+/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
      case 'SUBSTITUTE': {
        const s = toStringVal(args[0] ?? '');
        const oldText = toStringVal(args[1] ?? '');
        const newText = toStringVal(args[2] ?? '');
        return oldText === '' ? s : s.replaceAll(oldText, newText);
      }
      case 'REPLACE': {
        const s = toStringVal(args[0] ?? '');
        const pos = Math.max(0, Math.trunc(toNumber(args[1] ?? 1)) - 1);
        const len = Math.max(0, Math.trunc(toNumber(args[2] ?? 0)));
        const ins = toStringVal(args[3] ?? '');
        return s.slice(0, pos) + ins + s.slice(pos + len);
      }
      case 'FIND': {
        const pos = toStringVal(args[1] ?? '').indexOf(toStringVal(args[0] ?? ''));
        return pos === -1 ? makeError('#VALUE!') : pos + 1;
      }
      case 'SEARCH': {
        const pos = toStringVal(args[1] ?? '').toLowerCase().indexOf(toStringVal(args[0] ?? '').toLowerCase());
        return pos === -1 ? makeError('#VALUE!') : pos + 1;
      }
      case 'SPLIT': {
        const parts = toStringVal(args[0] ?? '').split(toStringVal(args[1] ?? ','));
        return [parts];
      }
      case 'REPT':
        return toStringVal(args[0] ?? '').repeat(Math.max(0, Math.min(1000, Math.trunc(toNumber(args[1] ?? 1)))));
      case 'VALUE': {
        const n = toNumber(args[0] ?? '');
        return Number.isNaN(n) ? makeError('#VALUE!') : n;
      }
      case 'TEXT': {
        const v = args[0] ?? '';
        const fmt = toStringVal(args[1] ?? '');
        return formatWithPattern(Array.isArray(v) || isError(v) ? toStringVal(v) : v, fmt, this.options.locale).text;
      }
      case 'REGEXMATCH': {
        try {
          return new RegExp(toStringVal(args[1] ?? '')).test(toStringVal(args[0] ?? ''));
        } catch {
          return makeError('#VALUE!', 'Invalid regular expression');
        }
      }
      case 'REGEXEXTRACT': {
        try {
          const m = new RegExp(toStringVal(args[1] ?? '')).exec(toStringVal(args[0] ?? ''));
          if (!m) return makeError('#N/A');
          return m[1] !== undefined ? m[1] : m[0];
        } catch {
          return makeError('#VALUE!', 'Invalid regular expression');
        }
      }
      case 'REGEXREPLACE': {
        try {
          return toStringVal(args[0] ?? '').replace(
            new RegExp(toStringVal(args[1] ?? ''), 'g'),
            toStringVal(args[2] ?? ''),
          );
        } catch {
          return makeError('#VALUE!', 'Invalid regular expression');
        }
      }
      case 'TODAY': {
        const d = this.options.nowMs !== undefined ? new Date(this.options.nowMs) : new Date();
        return formatIsoDate(d);
      }
      case 'NOW': {
        const d = this.options.nowMs !== undefined ? new Date(this.options.nowMs) : new Date();
        return d.toISOString().slice(0, 16).replace('T', ' ');
      }
      case 'DATE': {
        const y = Math.trunc(toNumber(args[0] ?? 2026));
        const m = Math.trunc(toNumber(args[1] ?? 1)) - 1;
        const day = Math.trunc(toNumber(args[2] ?? 1));
        return formatIsoDate(new Date(y, m, day));
      }
      case 'YEAR': {
        const d = parseDateSafe(args[0] ?? '');
        return d ? d.getFullYear() : makeError('#VALUE!');
      }
      case 'MONTH': {
        const d = parseDateSafe(args[0] ?? '');
        return d ? d.getMonth() + 1 : makeError('#VALUE!');
      }
      case 'DAY': {
        const d = parseDateSafe(args[0] ?? '');
        return d ? d.getDate() : makeError('#VALUE!');
      }
      case 'HOUR': {
        const d = parseDateSafe(args[0] ?? '');
        return d ? d.getHours() : makeError('#VALUE!');
      }
      case 'MINUTE': {
        const d = parseDateSafe(args[0] ?? '');
        return d ? d.getMinutes() : makeError('#VALUE!');
      }
      case 'WEEKDAY': {
        const d = parseDateSafe(args[0] ?? '');
        if (!d) return makeError('#VALUE!');
        const mode = Math.trunc(toNumber(args[1] ?? 1));
        if (mode === 2) return ((d.getDay() + 6) % 7) + 1; // Mon=1..Sun=7
        return d.getDay() + 1; // Sun=1..Sat=7
      }
      case 'EDATE': {
        const d = parseDateSafe(args[0] ?? '');
        if (!d) return makeError('#VALUE!');
        const months = Math.trunc(toNumber(args[1] ?? 0));
        const out = new Date(d.getFullYear(), d.getMonth() + months, d.getDate());
        return formatIsoDate(out);
      }
      case 'EOMONTH': {
        const d = parseDateSafe(args[0] ?? '');
        if (!d) return makeError('#VALUE!');
        const months = Math.trunc(toNumber(args[1] ?? 0));
        const out = new Date(d.getFullYear(), d.getMonth() + months + 1, 0);
        return formatIsoDate(out);
      }
      case 'DATEDIF': {
        const start = parseDateSafe(args[0] ?? '');
        const end = parseDateSafe(args[1] ?? '');
        if (!start || !end) return makeError('#VALUE!');
        if (start > end) return makeError('#NUM!');
        const unit = toStringVal(args[2] ?? 'D').toUpperCase();
        const msDay = 86400000;
        const diffDays = Math.round((end.getTime() - start.getTime()) / msDay);
        if (unit === 'D') return diffDays;
        if (unit === 'M') {
          let months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
          if (end.getDate() < start.getDate()) months--;
          return Math.max(0, months);
        }
        if (unit === 'Y') {
          let years = end.getFullYear() - start.getFullYear();
          if (end.getMonth() < start.getMonth() || (end.getMonth() === start.getMonth() && end.getDate() < start.getDate())) years--;
          return Math.max(0, years);
        }
        if (unit === 'YM') {
          let months = (end.getMonth() - start.getMonth() + 12) % 12;
          if (end.getDate() < start.getDate()) months = (months + 11) % 12;
          return months;
        }
        if (unit === 'MD') {
          if (end.getDate() >= start.getDate()) return end.getDate() - start.getDate();
          const prevMonthEnd = new Date(end.getFullYear(), end.getMonth(), 0).getDate();
          return prevMonthEnd - start.getDate() + end.getDate();
        }
        return diffDays;
      }
      case 'NETWORKDAYS': {
        const start = parseDateSafe(args[0] ?? '');
        const end = parseDateSafe(args[1] ?? '');
        if (!start || !end) return makeError('#VALUE!');
        const holidaySet = new Set<string>();
        if (args[2] !== undefined) {
          const hols = flattenValues([args[2]]);
          for (const h of hols) {
            const hd = parseDateSafe(h);
            if (hd) holidaySet.add(formatIsoDate(hd));
          }
        }
        const sign = start <= end ? 1 : -1;
        const a = sign === 1 ? new Date(start) : new Date(end);
        const b = sign === 1 ? new Date(end) : new Date(start);
        let days = 0;
        while (a <= b) {
          const dow = a.getDay();
          if (dow !== 0 && dow !== 6 && !holidaySet.has(formatIsoDate(a))) days++;
          a.setDate(a.getDate() + 1);
        }
        return sign * days;
      }
      case 'UNIQUE': {
        const mat = toMatrix(args[0] ?? []);
        const seen = new Set<string>();
        const out: CellValue[][] = [];
        for (const row of mat) {
          const key = row.map((v) => toStringVal(v)).join('\u0000');
          if (key === '' || seen.has(key)) continue;
          seen.add(key);
          out.push([...row]);
        }
        return out.length === 0 ? '' : out;
      }
      case 'SORT': {
        const mat = toMatrix(args[0] ?? []).map((r) => [...r]);
        const sortCol = Math.max(0, Math.trunc(toNumber(args[1] ?? 1)) - 1);
        const isAsc = args[2] === undefined ? true : Boolean(args[2]);
        const filtered = mat.filter((r) => r.some((c) => c !== null && c !== ''));
        filtered.sort((a, b) => {
          const av = a[sortCol] ?? null;
          const bv = b[sortCol] ?? null;
          let cmp = 0;
          if (typeof av === 'number' && typeof bv === 'number') cmp = av - bv;
          else cmp = toStringVal(av).localeCompare(toStringVal(bv));
          return isAsc ? cmp : -cmp;
        });
        return filtered.length === 0 ? '' : filtered;
      }
      case 'FILTER': {
        if (args.length < 2) return makeError('#VALUE!');
        const mat = toMatrix(args[0] ?? []);
        const condLists = args.slice(1).map((c) => (Array.isArray(c) ? c.flat() : [c]));
        const out: CellValue[][] = [];
        for (let i = 0; i < mat.length; i++) {
          const ok = condLists.every((cl) => {
            const v = cl[i];
            return typeof v === 'number' ? v !== 0 : Boolean(v);
          });
          if (ok) out.push([...mat[i]]);
        }
        return out.length === 0 ? makeError('#N/A', 'No matches found in FILTER') : out;
      }
      case 'TRANSPOSE': {
        const mat = toMatrix(args[0] ?? []);
        if (mat.length === 0) return '';
        const cols = Math.max(...mat.map((r) => r.length));
        const out: CellValue[][] = [];
        for (let c = 0; c < cols; c++) {
          out.push(mat.map((r) => r[c] ?? null));
        }
        return out;
      }
      case 'FLATTEN':
        return flat.map((v) => [v]);
      case 'SEQUENCE': {
        const rows = Math.max(1, Math.min(200, Math.trunc(toNumber(args[0] ?? 1))));
        const cols = Math.max(1, Math.min(50, Math.trunc(toNumber(args[1] ?? 1))));
        const start = toNumber(args[2] ?? 1);
        const step = toNumber(args[3] ?? 1);
        const out: CellValue[][] = [];
        let cur = start;
        for (let r = 0; r < rows; r++) {
          const rowOut: CellValue[] = [];
          for (let c = 0; c < cols; c++) {
            rowOut.push(roundSig15(cur));
            cur += step;
          }
          out.push(rowOut);
        }
        return out;
      }
      case 'SPARKLINE': {
        const rawVals = flattenValues([args[0] ?? []]);
        const vals = rawVals.map((v) => toNumber(v)).filter((n) => Number.isFinite(n));
        let chartType: SparklineSpec['chartType'] = 'line';
        let color = '#137333';
        let negColor = '#C5221F';
        if (args[1]) {
          const opts = args[1];
          if (Array.isArray(opts)) {
            for (const row of opts) {
              const k = toStringVal(row[0] ?? '').toLowerCase();
              const v = toStringVal(row[1] ?? '');
              if (k === 'charttype' && ['line', 'bar', 'column', 'winloss'].includes(v.toLowerCase())) {
                chartType = v.toLowerCase() as SparklineSpec['chartType'];
              } else if (k === 'color' && v) color = v;
              else if (k === 'negcolor' && v) negColor = v;
            }
          } else {
            const s = toStringVal(opts).toLowerCase();
            if (['line', 'bar', 'column', 'winloss'].includes(s)) {
              chartType = s as SparklineSpec['chartType'];
            }
          }
        }
        const spec: SparklineSpec = { values: vals, chartType, color, negColor };
        return `${SPARKLINE_PREFIX}${JSON.stringify(spec)}`;
      }
      case 'QUERY': {
        const mat = toMatrix(args[0] ?? []).map((row) =>
          row.map((c): QueryCell => (isError(c) || Array.isArray(c) ? null : c)),
        );
        const sql = toStringVal(args[1] ?? 'SELECT *');
        const headerRows = args[2] !== undefined ? Math.max(0, Math.trunc(toNumber(args[2]))) : 1;
        let colOffset = 0;
        if (argNodes[0]?.kind === 'range') {
          const s = parseCellAddress(argNodes[0].start);
          if (s) colOffset = s.col;
        }
        const res = runQuerySql(mat, sql, headerRows, colOffset);
        if (!Array.isArray(res)) return makeError('#VALUE!', res.error);
        return res.length === 0 ? '' : res;
      }
      default:
        return makeError('#NAME?', `Unknown function: ${name}`);
    }
  }
}

export function formatCellValue(
  value: CellValue,
  format: NumberFormatKind = 'general',
  locale?: string,
  customPattern?: string,
): string {
  if (value === null || value === undefined) return '';
  if (isError(value)) return value.code;
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (parseSparklineValue(value)) return ''; // rendered visually on canvas
  if (Array.isArray(value)) return value.flat().map((v) => formatCellValue(v, format, locale, customPattern)).join(', ');

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '#NUM!';
    return formatByKindAndLocale(value, format, locale, customPattern).text;
  }

  if (customPattern && customPattern.trim()) {
    return formatWithPattern(value, customPattern.trim(), locale).text;
  }

  return String(value);
}

export function formatCellValueWithColor(
  value: CellValue,
  format: NumberFormatKind = 'general',
  locale?: string,
  customPattern?: string,
): { text: string; color?: string } {
  if (value === null || value === undefined) return { text: '' };
  if (isError(value)) return { text: value.code, color: '#C5221F' };
  if (typeof value === 'boolean') return { text: value ? 'TRUE' : 'FALSE' };
  if (parseSparklineValue(value)) return { text: '' };
  if (Array.isArray(value)) {
    return { text: value.flat().map((v) => formatCellValue(v, format, locale, customPattern)).join(', ') };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { text: '#NUM!', color: '#C5221F' };
    return formatByKindAndLocale(value, format, locale, customPattern);
  }
  if (customPattern && customPattern.trim()) {
    return formatWithPattern(value, customPattern.trim(), locale);
  }
  return { text: String(value) };
}
