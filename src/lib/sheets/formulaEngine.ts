import type { NumberFormatKind } from '../types';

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
    (match, sheetPrefix: string | undefined, absCol: string, colStr: string, absRow: string, rowStr: string) => {
      // Avoid touching function names or identifiers followed by "(" — handled separately
      const col = letterToCol(colStr);
      const row = parseInt(rowStr, 10) - 1;
      const newCol = absCol ? col : Math.max(0, col + dCol);
      const newRow = absRow ? row : Math.max(0, row + dRow);
      return `${sheetPrefix ?? ''}${absCol}${colToLetter(newCol)}${absRow}${newRow + 1}`;
    }
  );
}

// --- Tokenizer ---
type TokenType = 'number' | 'string' | 'boolean' | 'error' | 'ident' | 'ref' | 'op' | 'lparen' | 'rparen' | 'comma' | 'colon' | 'eof';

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
      if (i < n) s += expr[i++]; // closing '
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
    if (ch === '(') {
      tokens.push({ type: 'lparen', value: ch });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ch });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma', value: ch });
      i++;
      continue;
    }
    if (ch === ':') {
      tokens.push({ type: 'colon', value: ch });
      i++;
      continue;
    }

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
        const end = this.consume();
        void end;
      }
      return { kind: 'error', code: tok.value as CellError['code'] };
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

// --- Value Coercion Helpers ---
export function toNumber(val: CellValue): number {
  if (val === null || val === '') return 0;
  if (typeof val === 'number') return val;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'string') {
    const cleaned = val.trim().replace(/[$,\s]/g, '');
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
  'SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT', 'COUNTA', 'ROUND', 'ABS', 'MOD', 'POWER', 'SQRT', 'INT', 'FLOOR', 'CEILING',
  'IF', 'IFS', 'AND', 'OR', 'NOT', 'IFERROR', 'ISBLANK', 'ISNUMBER',
  'COUNTIF', 'COUNTIFS', 'SUMIF', 'SUMIFS', 'AVERAGEIF', 'AVERAGEIFS',
  'VLOOKUP', 'HLOOKUP', 'XLOOKUP', 'INDEX', 'MATCH',
  'CONCAT', 'CONCATENATE', 'LEFT', 'RIGHT', 'MID', 'LEN', 'TRIM', 'UPPER', 'LOWER', 'PROPER', 'SUBSTITUTE', 'FIND', 'TEXT',
  'TODAY', 'NOW', 'DATE', 'YEAR', 'MONTH', 'DAY',
  'UNIQUE', 'SORT',
];

export const FUNCTION_HINTS: Record<string, string> = {
  SUM: 'SUM(value1, [value2, ...]) — Adds numbers in values or ranges',
  AVERAGE: 'AVERAGE(range) — Returns the arithmetic mean',
  MIN: 'MIN(range) — Returns the smallest value',
  MAX: 'MAX(range) — Returns the largest value',
  COUNT: 'COUNT(range) — Counts numeric cells',
  COUNTA: 'COUNTA(range) — Counts non-empty cells',
  IF: 'IF(condition, value_if_true, value_if_false)',
  IFS: 'IFS(cond1, val1, [cond2, val2, ...])',
  IFERROR: 'IFERROR(value, value_if_error)',
  SUMIF: 'SUMIF(range, criteria, [sum_range])',
  SUMIFS: 'SUMIFS(sum_range, range1, crit1, ...)',
  COUNTIF: 'COUNTIF(range, criteria)',
  COUNTIFS: 'COUNTIFS(range1, crit1, ...)',
  AVERAGEIF: 'AVERAGEIF(range, criteria, [avg_range])',
  VLOOKUP: 'VLOOKUP(key, range, col_index, [is_sorted])',
  HLOOKUP: 'HLOOKUP(key, range, row_index, [is_sorted])',
  XLOOKUP: 'XLOOKUP(key, lookup_range, result_range, [not_found])',
  INDEX: 'INDEX(range, row, [col])',
  MATCH: 'MATCH(key, range, [match_type])',
  ROUND: 'ROUND(number, places)',
  CONCAT: 'CONCAT(val1, val2, ...)',
  LEFT: 'LEFT(text, count)',
  RIGHT: 'RIGHT(text, count)',
  MID: 'MID(text, start, count)',
  TEXT: 'TEXT(value, format)',
  TODAY: 'TODAY() — Current date',
  DATE: 'DATE(year, month, day)',
  UNIQUE: 'UNIQUE(range) — Unique values',
};

export interface WorkbookContext {
  sheets: Record<string, Record<string, string>>; // sheetName -> ("row:col" -> raw value/formula)
  defaultSheetName: string;
}

export class FormulaEngine {
  private cache = new Map<string, CellValue>();
  private visiting = new Set<string>();
  private sheetNameLookup = new Map<string, string>();
  private ctx: WorkbookContext;

  constructor(ctx: WorkbookContext) {
    this.ctx = ctx;
    for (const name of Object.keys(ctx.sheets)) {
      this.sheetNameLookup.set(name.toLowerCase(), name);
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
    let result: CellValue;
    try {
      const tokens = tokenize(raw.slice(1));
      const ast = new Parser(tokens).parse();
      result = this.evalNode(ast, resolved);
    } catch (err) {
      result = makeError('#ERROR!', err instanceof Error ? err.message : 'Formula syntax error');
    } finally {
      this.visiting.delete(id);
    }

    this.cache.set(id, result);
    return result;
  }

  private parseLiteral(raw: string): CellValue {
    const trimmed = raw.trim();
    if (trimmed === '') return '';
    if (trimmed.toUpperCase() === 'TRUE') return true;
    if (trimmed.toUpperCase() === 'FALSE') return false;
    // Strict numeric literal parsing (avoid mangling strings like "2026-01-01")
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      return Number(trimmed);
    }
    if (/^-?\d+(\.\d+)?%$/.test(trimmed)) {
      return Number(trimmed.slice(0, -1)) / 100;
    }
    if (/^-?\$[\d,]+(\.\d+)?$/.test(trimmed)) {
      return Number(trimmed.replace(/[$,]/g, ''));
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

    // Safety cap on single range expansion (prevent huge browser lockups)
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
      case 'ref': {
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
        const num = toNumber(val);
        if (Number.isNaN(num)) return makeError('#VALUE!');
        return node.op === '-' ? -num : num;
      }
      case 'percent': {
        const val = this.evalNode(node.arg, activeSheet);
        if (isError(val)) return val;
        const num = toNumber(val);
        if (Number.isNaN(num)) return makeError('#VALUE!');
        return num / 100;
      }
      case 'binary': {
        const l = this.evalNode(node.left, activeSheet);
        if (isError(l)) return l;
        const r = this.evalNode(node.right, activeSheet);
        if (isError(r)) return r;

        if (node.op === '&') {
          return toStringVal(l) + toStringVal(r);
        }

        if (['=', '<>', '<', '<=', '>', '>='].includes(node.op)) {
          const ln = typeof l === 'number' ? l : (typeof l === 'string' && l !== '' && !Number.isNaN(Number(l)) ? Number(l) : NaN);
          const rn = typeof r === 'number' ? r : (typeof r === 'string' && r !== '' && !Number.isNaN(Number(r)) ? Number(r) : NaN);
          if (!Number.isNaN(ln) && !Number.isNaN(rn)) {
            if (node.op === '=') return ln === rn;
            if (node.op === '<>') return ln !== rn;
            if (node.op === '<') return ln < rn;
            if (node.op === '<=') return ln <= rn;
            if (node.op === '>') return ln > rn;
            if (node.op === '>=') return ln >= rn;
          }
          const ls = toStringVal(l).toLowerCase();
          const rs = toStringVal(r).toLowerCase();
          if (node.op === '=') return ls === rs;
          if (node.op === '<>') return ls !== rs;
          if (node.op === '<') return ls < rs;
          if (node.op === '<=') return ls <= rs;
          if (node.op === '>') return ls > rs;
          if (node.op === '>=') return ls >= rs;
        }

        const ln = toNumber(l);
        const rn = toNumber(r);
        if (Number.isNaN(ln) || Number.isNaN(rn)) return makeError('#VALUE!');
        if (node.op === '+') return ln + rn;
        if (node.op === '-') return ln - rn;
        if (node.op === '*') return ln * rn;
        if (node.op === '/') {
          if (rn === 0) return makeError('#DIV/0!');
          return ln / rn;
        }
        if (node.op === '^') return Math.pow(ln, rn);
        return makeError('#ERROR!');
      }
      case 'call':
        return this.evalCall(node.name, node.args, activeSheet);
    }
  }

  private evalCall(name: string, argNodes: AstNode[], activeSheet: string): CellValue {
    // Lazy-evaluation functions first
    if (name === 'IF') {
      const cond = argNodes[0] ? this.evalNode(argNodes[0], activeSheet) : false;
      if (isError(cond)) return cond;
      const truthy = Boolean(typeof cond === 'number' ? cond !== 0 : typeof cond === 'string' ? cond.toUpperCase() !== 'FALSE' && cond !== '' : cond);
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

    if (name === 'IFERROR') {
      const v = argNodes[0] ? this.evalNode(argNodes[0], activeSheet) : null;
      if (isError(v)) {
        return argNodes[1] ? this.evalNode(argNodes[1], activeSheet) : '';
      }
      return v;
    }

    const args = argNodes.map((n) => this.evalNode(n, activeSheet));
    // Propagate errors for non-guard functions
    const errorBypass = name === 'ISBLANK' || name === 'ISNUMBER';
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
    const nums = flat
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

    switch (name) {
      case 'SUM':
        return nums.reduce((acc, n) => acc + n, 0);
      case 'AVERAGE': {
        if (nums.length === 0) return makeError('#DIV/0!');
        return nums.reduce((acc, n) => acc + n, 0) / nums.length;
      }
      case 'MIN':
        return nums.length === 0 ? 0 : Math.min(...nums);
      case 'MAX':
        return nums.length === 0 ? 0 : Math.max(...nums);
      case 'COUNT':
        return nums.length;
      case 'COUNTA':
        return flat.filter((v) => v !== null && v !== '').length;
      case 'ROUND': {
        const n = toNumber(args[0] ?? 0);
        const places = Math.trunc(toNumber(args[1] ?? 0));
        if (Number.isNaN(n) || Number.isNaN(places)) return makeError('#VALUE!');
        const factor = Math.pow(10, places);
        return Math.round(n * factor) / factor;
      }
      case 'ABS': {
        const n = toNumber(args[0] ?? 0);
        return Number.isNaN(n) ? makeError('#VALUE!') : Math.abs(n);
      }
      case 'MOD': {
        const n = toNumber(args[0] ?? 0);
        const d = toNumber(args[1] ?? 1);
        if (d === 0) return makeError('#DIV/0!');
        return n % d;
      }
      case 'POWER':
        return Math.pow(toNumber(args[0] ?? 0), toNumber(args[1] ?? 1));
      case 'SQRT': {
        const n = toNumber(args[0] ?? 0);
        return n < 0 ? makeError('#NUM!') : Math.sqrt(n);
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
      case 'NOT':
        return !Boolean(args[0]);
      case 'ISBLANK':
        return args[0] === null || args[0] === '';
      case 'ISNUMBER':
        return typeof args[0] === 'number' && Number.isFinite(args[0]);
      case 'COUNTIF': {
        const range = Array.isArray(args[0]) ? args[0].flat() : [args[0] ?? null];
        const crit = args[1] ?? '';
        return range.filter((v) => matchCriteria(v, crit)).length;
      }
      case 'COUNTIFS': {
        if (args.length < 2 || args.length % 2 !== 0) return makeError('#VALUE!');
        const ranges: { r: CellValue[]; crit: CellValue }[] = [];
        for (let i = 0; i < args.length; i += 2) {
          const v = args[i];
          const r = Array.isArray(v) ? v.flat() : [v ?? null];
          ranges.push({ r, crit: args[i + 1] ?? '' });
        }
        let count = 0;
        const len = ranges[0].r.length;
        for (let idx = 0; idx < len; idx++) {
          if (ranges.every(({ r, crit }) => matchCriteria(r[idx] ?? null, crit))) {
            count++;
          }
        }
        return count;
      }
      case 'SUMIF': {
        const range = Array.isArray(args[0]) ? args[0].flat() : [args[0] ?? null];
        const crit = args[1] ?? '';
        const sumRange = args[2] ? (Array.isArray(args[2]) ? args[2].flat() : [args[2]]) : range;
        let total = 0;
        for (let i = 0; i < range.length; i++) {
          if (matchCriteria(range[i], crit)) {
            const val = sumRange[i];
            if (typeof val === 'number') total += val;
          }
        }
        return total;
      }
      case 'SUMIFS': {
        if (args.length < 3) return makeError('#VALUE!');
        const sumRange = Array.isArray(args[0]) ? args[0].flat() : [args[0] ?? null];
        const pairs: { r: CellValue[]; crit: CellValue }[] = [];
        for (let i = 1; i + 1 < args.length; i += 2) {
          const v = args[i];
          pairs.push({
            r: Array.isArray(v) ? v.flat() : [v ?? null],
            crit: args[i + 1] ?? '',
          });
        }
        let total = 0;
        for (let i = 0; i < sumRange.length; i++) {
          if (pairs.every(({ r, crit }) => matchCriteria(r[i] ?? null, crit))) {
            const val = sumRange[i];
            if (typeof val === 'number') total += val;
          }
        }
        return total;
      }
      case 'AVERAGEIF': {
        const range = Array.isArray(args[0]) ? args[0].flat() : [args[0] ?? null];
        const crit = args[1] ?? '';
        const avgRange = args[2] ? (Array.isArray(args[2]) ? args[2].flat() : [args[2]]) : range;
        let total = 0;
        let count = 0;
        for (let i = 0; i < range.length; i++) {
          if (matchCriteria(range[i], crit)) {
            const val = avgRange[i];
            if (typeof val === 'number') {
              total += val;
              count++;
            }
          }
        }
        return count === 0 ? makeError('#DIV/0!') : total / count;
      }
      case 'AVERAGEIFS': {
        if (args.length < 3) return makeError('#VALUE!');
        const avgRange = Array.isArray(args[0]) ? args[0].flat() : [args[0] ?? null];
        const pairs: { r: CellValue[]; crit: CellValue }[] = [];
        for (let i = 1; i + 1 < args.length; i += 2) {
          const v = args[i];
          pairs.push({
            r: Array.isArray(v) ? v.flat() : [v ?? null],
            crit: args[i + 1] ?? '',
          });
        }
        let total = 0;
        let count = 0;
        for (let i = 0; i < avgRange.length; i++) {
          if (pairs.every(({ r, crit }) => matchCriteria(r[i] ?? null, crit))) {
            const val = avgRange[i];
            if (typeof val === 'number') {
              total += val;
              count++;
            }
          }
        }
        return count === 0 ? makeError('#DIV/0!') : total / count;
      }
      case 'VLOOKUP': {
        const key = args[0];
        const table = args[1];
        const colIdx = Math.trunc(toNumber(args[2] ?? 1)) - 1;
        if (!Array.isArray(table)) return makeError('#VALUE!');
        if (colIdx < 0 || colIdx >= (table[0]?.length ?? 0)) return makeError('#REF!');
        const keyStr = toStringVal(key).toLowerCase();
        for (const row of table) {
          if (toStringVal(row[0]).toLowerCase() === keyStr) {
            return row[colIdx] ?? '';
          }
        }
        return makeError('#N/A');
      }
      case 'HLOOKUP': {
        const key = args[0];
        const table = args[1];
        const rowIdx = Math.trunc(toNumber(args[2] ?? 1)) - 1;
        if (!Array.isArray(table) || table.length === 0) return makeError('#VALUE!');
        if (rowIdx < 0 || rowIdx >= table.length) return makeError('#REF!');
        const keyStr = toStringVal(key).toLowerCase();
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
      case 'CONCAT':
      case 'CONCATENATE':
        return flat.map((v) => toStringVal(v)).join('');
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
      case 'FIND': {
        const needle = toStringVal(args[0] ?? '');
        const hay = toStringVal(args[1] ?? '');
        const pos = hay.indexOf(needle);
        return pos === -1 ? makeError('#VALUE!') : pos + 1;
      }
      case 'TEXT': {
        const v = args[0] ?? '';
        const fmt = toStringVal(args[1] ?? '');
        if (fmt.includes('%')) return formatCellValue(v, 'percent');
        if (fmt.includes('$')) return formatCellValue(v, 'currency');
        if (fmt.includes('0.00')) return formatCellValue(v, 'number');
        return toStringVal(v);
      }
      case 'TODAY': {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      }
      case 'NOW':
        return new Date().toISOString().slice(0, 16).replace('T', ' ');
      case 'DATE': {
        const y = Math.trunc(toNumber(args[0] ?? 2026));
        const m = Math.trunc(toNumber(args[1] ?? 1));
        const d = Math.trunc(toNumber(args[2] ?? 1));
        return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
      case 'YEAR': {
        const d = new Date(toStringVal(args[0] ?? ''));
        return Number.isNaN(d.getTime()) ? makeError('#VALUE!') : d.getFullYear();
      }
      case 'MONTH': {
        const d = new Date(toStringVal(args[0] ?? ''));
        return Number.isNaN(d.getTime()) ? makeError('#VALUE!') : d.getMonth() + 1;
      }
      case 'DAY': {
        const d = new Date(toStringVal(args[0] ?? ''));
        return Number.isNaN(d.getTime()) ? makeError('#VALUE!') : d.getDate();
      }
      case 'UNIQUE':
        return Array.from(new Set(flat.map((v) => toStringVal(v)))).filter(Boolean).join(', ');
      case 'SORT':
        return [...flat]
          .filter((v) => v !== null && v !== '')
          .sort((a, b) => {
            if (typeof a === 'number' && typeof b === 'number') return a - b;
            return toStringVal(a).localeCompare(toStringVal(b));
          })
          .map((v) => toStringVal(v))
          .join(', ');
      default:
        return makeError('#NAME?', `Unknown function: ${name}`);
    }
  }
}

export function formatCellValue(value: CellValue, format: NumberFormatKind = 'general'): string {
  if (value === null || value === undefined) return '';
  if (isError(value)) return value.code;
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (Array.isArray(value)) return value.flat().map((v) => formatCellValue(v, format)).join(', ');

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '#NUM!';
    switch (format) {
      case 'currency':
        return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
      case 'percent':
        return `${(value * 100).toFixed(1)}%`;
      case 'integer':
        return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value);
      case 'number':
        return new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
      case 'date': {
        const d = new Date(value);
        return Number.isNaN(d.getTime()) ? String(value) : d.toISOString().slice(0, 10);
      }
      case 'general':
      default: {
        // Keep clean display precision for floating-point math results
        if (Number.isInteger(value)) return String(value);
        return String(Number(value.toFixed(6)));
      }
    }
  }

  return String(value);
}
