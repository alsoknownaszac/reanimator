/**
 * Plain-English explanation generator for Excel formulas
 *
 * Format: "<Result label> = <expression in labels>" using + − × ÷ symbols
 * Groups cells with same relative formula into one line.
 *
 * Label rules:
 * - Result labels: row label + column header (remove duplicates, lowercase except first word)
 * - Grouped steps: use column headers for terms, show count not all IDs
 * - Cross-sheet references: use that cell's column header or the setting name
 * - SUMIFS/COUNTIFS: name ranges by column header, criteria by label/literal
 * - Settings references: use the setting name (e.g., "Report date") not "Value"
 * - Dates: format as dates not serial numbers
 */
import type { ASTNode, BinaryOp } from '../formula/ast.js';
import type { Workbook } from '../workbook/types.js';
import { isDateFormat } from '../workbook/format.js';

export { isDateFormat };
import type { Analysis, Graph } from '../graph/types.js';

// Operator symbols for plain English
const OP_SYMBOLS: Record<BinaryOp, string> = {
  '+': '+',
  '-': '−',
  '*': '×',
  '/': '÷',
  '^': '^',
  '&': '&',
  '=': '=',
  '<>': '≠',
  '<': '<',
  '>': '>',
  '<=': '≤',
  '>=': '≥',
};

// Excel operator precedence (higher binds tighter); used to add brackets only where needed
const OP_PRECEDENCE: Record<BinaryOp, number> = {
  '=': 1,
  '<>': 1,
  '<': 1,
  '>': 1,
  '<=': 1,
  '>=': 1,
  '&': 2,
  '+': 3,
  '-': 3,
  '*': 4,
  '/': 4,
  '^': 5,
};

/** Words that make a poor label on their own; fall back to the row label instead */
const GENERIC_HEADERS = new Set([
  'value',
  'values',
  'amount',
  'input',
  'inputs',
  'number',
  'data',
  'figure',
  'setting',
]);

/** Sheets whose single values are the workbook's settings */
const SETTINGS_SHEET = /setting|config|input|assumption|parameter|variable|driver/i;
function isSettingsSheetName(name: string): boolean {
  return SETTINGS_SHEET.test(name);
}

function isGenericHeader(label: string | undefined): boolean {
  return label !== undefined && GENERIC_HEADERS.has(label.trim().toLowerCase());
}

interface ExprContext {
  isColumnRange?: boolean;
  rangeColumnLabel?: string;
  currentSheet?: string;
  /** When true, cell references use column headers instead of row labels */
  useColumnHeaders?: boolean;
  /** Current row for same-row references */
  currentRow?: number;
  /** The first argument is a column of dates (for "earliest"/"latest") */
  isDateRange?: boolean;
  /** Settings already mentioned in this line (their value is shown only the first time) */
  mentioned?: Set<string>;
}

export interface ExplanationContext {
  workbook: Workbook;
  labels: Map<string, string>; // address → row label (from cell to the left)
  columnLabels: Map<string, string>; // "Sheet!A" → header label
  rowLabels: Map<string, string>; // "Sheet!2" → row label (from column A)
  numberFormats: Map<string, string>;
  /** Map of settings cell addresses to their friendly names (without _Value) */
  settingsNames: Map<string, string>;
}

export interface ExplanationResult {
  cell: string;
  label?: string;
  formula: string;
  explanation: string;
  value: string;
  isOutput: boolean;
  /** Set on a "For each …" line: the row entity and how many rows it covers */
  perRow?: { entity: string; count: number };
}

export interface InputInfo {
  id: string;
  cell: string;
  label?: string;
  value: unknown;
  isSettings: boolean;
}

export interface ExplanationReport {
  overview: string;
  inputs: {
    settings: InputInfo[];
    tableInputs: { tableName: string; count: number; rows: number; columns: number }[];
  };
  results: ExplanationResult[];
  steps: ExplanationResult[];
}

/**
 * Build explanation context from workbook
 */
export function buildExplanationContext(workbook: Workbook): ExplanationContext {
  const labels = new Map<string, string>();
  const columnLabels = new Map<string, string>();
  const rowLabels = new Map<string, string>();
  const numberFormats = new Map<string, string>();
  const settingsNames = new Map<string, string>();

  // Header rows: two or more text cells and no numbers or formulas (not only row 1)
  const headerRowsBySheet = new Map<string, number[]>();
  for (const [sheetName, sheet] of workbook.sheets) {
    const byRow = new Map<number, { text: number; other: number }>();
    for (const [cellAddr, cell] of sheet.cells) {
      const r = parseInt(cellAddr.match(/\d+$/)?.[0] ?? '0', 10);
      const tally = byRow.get(r) ?? { text: 0, other: 0 };
      if (cell.formula) tally.other++;
      else if (typeof cell.value === 'string') {
        if (cell.value.trim() !== '') tally.text++;
      } else if (cell.value !== null && cell.value !== undefined) tally.other++;
      byRow.set(r, tally);
    }
    const headerRows = [...byRow.entries()]
      .filter(([, t]) => t.text >= 2 && t.other === 0)
      .map(([r]) => r)
      .sort((a, b) => a - b);
    headerRowsBySheet.set(sheetName, headerRows);
    for (const r of headerRows) {
      for (const [cellAddr, cell] of sheet.cells) {
        if (parseInt(cellAddr.match(/\d+$/)?.[0] ?? '0', 10) !== r) continue;
        const col = cellAddr.match(/^[A-Z]+/)?.[0] ?? '';
        const key = `${sheetName}!${col}`;
        if (typeof cell.value === 'string' && cell.value.trim() && !columnLabels.has(key)) {
          columnLabels.set(key, cell.value.trim());
        }
      }
    }
  }

  for (const [sheetName, sheet] of workbook.sheets) {
    // Check if this is a settings sheet
    const isSettingsSheet = isSettingsSheetName(sheetName);

    for (const [cellAddr, cell] of sheet.cells) {
      const fullAddr = `${sheetName}!${cellAddr}`;
      const col = cellAddr.match(/^[A-Z]+/)?.[0] ?? 'A';
      const row = parseInt(cellAddr.match(/\d+$/)?.[0] ?? '1', 10);

      // Store row labels from column A (or leftmost string column)
      if (col === 'A' && cell.valueType === 'string' && typeof cell.value === 'string') {
        const trimmed = cell.value.trim();
        if (trimmed) {
          rowLabels.set(`${sheetName}!${row}`, trimmed);

          // For settings sheets, map B column values to friendly names
          if (isSettingsSheet) {
            const valueAddr = `${sheetName}!B${row}`;
            settingsNames.set(valueAddr, trimmed);
          }
        }
      }

      // Check cells to the left for labels
      if (col > 'A') {
        for (let leftColCode = col.charCodeAt(0) - 1; leftColCode >= 65; leftColCode--) {
          const leftCol = String.fromCharCode(leftColCode);
          const leftAddr = `${leftCol}${row}`;
          const leftCell = sheet.cells.get(leftAddr);
          if (
            leftCell &&
            leftCell.valueType === 'string' &&
            typeof leftCell.value === 'string' &&
            leftCell.value.trim() !== ''
          ) {
            labels.set(fullAddr, leftCell.value.trim());
            break;
          }
        }
      }

      // Check cell above for labels (for data columns)
      if (!labels.has(fullAddr) && row > 1) {
        const aboveAddr = `${col}${row - 1}`;
        const aboveCell = sheet.cells.get(aboveAddr);
        if (
          aboveCell &&
          aboveCell.valueType === 'string' &&
          typeof aboveCell.value === 'string' &&
          aboveCell.value.trim() !== ''
        ) {
          labels.set(fullAddr, aboveCell.value.trim());
        }
      }

      // Row 1 text fills in any column without a detected header row
      if (row === 1 && cell.valueType === 'string' && typeof cell.value === 'string') {
        const trimmed = cell.value.trim();
        const key = `${sheetName}!${col}`;
        if (trimmed && !columnLabels.has(key)) {
          columnLabels.set(key, trimmed);
        }
      }

      // Store number format
      if (cell.numberFormat) {
        numberFormats.set(fullAddr, cell.numberFormat);
      }
    }
  }

  // Rows numbered in column A under a header ("Payment #": 1, 2, 3…) get "Payment # 2" as their label
  for (const [sheetName, sheet] of workbook.sheets) {
    const headerA = columnLabels.get(`${sheetName}!A`);
    const headerRows = headerRowsBySheet.get(sheetName) ?? [];
    if (!headerA || headerRows.length === 0) continue;
    for (const [cellAddr, cell] of sheet.cells) {
      if (!cellAddr.startsWith('A') || /^A[A-Z]/.test(cellAddr)) continue;
      const row = parseInt(cellAddr.slice(1), 10);
      if (!headerRows.some((h) => h < row)) continue;
      if (
        typeof cell.value === 'number' &&
        !cell.formula &&
        !rowLabels.has(`${sheetName}!${row}`)
      ) {
        rowLabels.set(`${sheetName}!${row}`, `${headerA} ${cell.value}`);
      }
    }
  }

  return { workbook, labels, columnLabels, rowLabels, numberFormats, settingsNames };
}

const DATE_RESULT_FUNCTIONS = new Set(['EDATE', 'EOMONTH', 'DATE']);
const DEFAULT_DATE_FORMAT = 'mmm d, yyyy';

/**
 * Cells with no number format that clearly hold dates: results of EDATE/EOMONTH/DATE,
 * and the start-date argument of EDATE/EOMONTH. They are shown as dates.
 */
export function inferDateFormats(ctx: ExplanationContext, graph: Graph): void {
  const mark = (address: string) => {
    if (!ctx.numberFormats.has(address)) ctx.numberFormats.set(address, DEFAULT_DATE_FORMAT);
  };
  for (const [address, cell] of graph.cells) {
    const ast = cell.ast;
    if (cell.type !== 'formula' || !ast || ast.kind !== 'function') continue;
    const fn = ast.name.toUpperCase();
    if (!DATE_RESULT_FUNCTIONS.has(fn)) continue;
    mark(address);
    const start = ast.args[0];
    if ((fn === 'EDATE' || fn === 'EOMONTH') && start?.kind === 'cell') {
      const sheet = start.ref.sheet ?? address.split('!')[0] ?? '';
      mark(`${sheet}!${start.ref.col}${start.ref.row}`);
    }
  }
}

/**
 * Get a combined label from row label + column header, removing duplicates
 * Result is sentence case (first word capitalized, rest lowercase)
 */
function getCombinedLabel(
  ctx: ExplanationContext,
  sheetName: string,
  col: string,
  row: number,
): string {
  const rowLabel = ctx.rowLabels.get(`${sheetName}!${row}`) ?? '';
  const colHeader = ctx.columnLabels.get(`${sheetName}!${col}`) ?? '';

  if (!rowLabel && !colHeader) {
    return `Cell ${col}${row}`;
  }
  if (!rowLabel) {
    return colHeader;
  }
  if (!colHeader) {
    return rowLabel;
  }

  // Remove duplicate words (case-insensitive)
  const colLower = colHeader.toLowerCase();
  const rowLower = rowLabel.toLowerCase();

  // Check if column header is a subset or matches row label
  if (rowLower.includes(colLower) || colLower === rowLower.split(/\s+/).pop()) {
    // Column header is redundant - just use row label in sentence case
    return toSentenceCase(rowLabel);
  }

  // Combine: row label + column header (all lowercase except first word)
  const combined = `${rowLabel} ${colHeader}`;
  return toSentenceCase(combined);
}

/**
 * Convert to sentence case (first letter uppercase, rest lowercase)
 */
function toSentenceCase(str: string): string {
  if (!str) return str;
  const lower = str.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/**
 * Format a value using its Excel number format
 */
export function formatValue(
  value: unknown,
  format: string | undefined,
  defaultDecimals = 2,
): string {
  if (value === null || value === undefined) return '(blank)';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && 'error' in value) return String((value as any).error);

  if (typeof value !== 'number') return String(value);

  if (isDateFormat(format)) {
    return formatDateSerial(value);
  }

  if (format) {
    if (format.includes('$')) {
      const decimals = (format.match(/\.0+/) || [''])[0].length - 1;
      return (
        '$' +
        value.toLocaleString('en-US', {
          minimumFractionDigits: Math.max(0, decimals),
          maximumFractionDigits: Math.max(0, decimals),
        })
      );
    }
    if (format.includes('%')) {
      const decimals = (format.match(/\.0+/) || [''])[0].length - 1;
      return (value * 100).toFixed(Math.max(0, decimals)) + '%';
    }
    if (format.includes(',')) {
      const decimals = (format.match(/\.0+/) || [''])[0].length - 1;
      return value.toLocaleString('en-US', {
        minimumFractionDigits: Math.max(0, decimals),
        maximumFractionDigits: Math.max(0, decimals),
      });
    }
    const decimalMatch = format.match(/\.0+/);
    if (decimalMatch) {
      return value.toFixed(decimalMatch[0].length - 1);
    }
  }

  if (Number.isInteger(value)) {
    return Math.abs(value) >= 10000 ? value.toLocaleString('en-US') : String(value);
  }
  return value.toFixed(defaultDecimals);
}

/** Excel 1900-system serial → "Dec 1, 2026" (UTC, so the day never shifts) */
function formatDateSerial(serial: number): string {
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  return new Date(ms).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Get the label for a cell reference, optionally using column headers
 */
function getCellLabel(
  ctx: ExplanationContext,
  sheet: string,
  col: string,
  row: number,
  exprCtx: ExprContext,
): string {
  const fullAddr = `${sheet}!${col}${row}`;

  // First check if this is a settings cell with a friendly name
  const settingsName = ctx.settingsNames?.get(fullAddr);
  if (settingsName) {
    return withFirstMentionValue(ctx, fullAddr, settingsName, exprCtx);
  }

  // A generic header ("Value", "Amount") is a poor label for a single cell elsewhere,
  // so prefer its row label; within a "For each row" line the header is what we want.
  const colHeaderRaw = ctx.columnLabels.get(`${sheet}!${col}`);
  const perRowContext =
    exprCtx.useColumnHeaders || (exprCtx.currentRow !== undefined && row === exprCtx.currentRow);
  const colHeader = isGenericHeader(colHeaderRaw) && !perRowContext ? undefined : colHeaderRaw;

  // For cross-sheet references or when useColumnHeaders is true, prefer column header
  if (exprCtx.useColumnHeaders || (exprCtx.currentSheet && sheet !== exprCtx.currentSheet)) {
    if (colHeader) {
      return colHeader;
    }
  }

  // Check if this is the same row as the formula - use column header
  if (exprCtx.currentRow !== undefined && row === exprCtx.currentRow) {
    if (colHeader) {
      return colHeader;
    }
  }

  // Otherwise use the standard label
  const label = ctx.labels.get(fullAddr);
  if (label && !isGenericHeader(label)) return label;

  const rowLabel = ctx.rowLabels.get(`${sheet}!${row}`);
  if (rowLabel && isGenericHeader(label ?? colHeaderRaw)) return rowLabel;

  // Fallback to column header
  if (colHeaderRaw) return colHeaderRaw;
  if (label) return label;

  return `${col}${row}`;
}

/**
 * Text and date settings show their value the first time they appear in a line:
 * `Focus city ("SEATTLE")`, `Report date (Dec 1, 2026)`.
 */
function withFirstMentionValue(
  ctx: ExplanationContext,
  fullAddr: string,
  name: string,
  exprCtx: ExprContext,
): string {
  if (!exprCtx.mentioned) return name;
  if (exprCtx.mentioned.has(fullAddr)) return name;
  exprCtx.mentioned.add(fullAddr);

  const [sheetName, cellAddr] = fullAddr.split('!');
  const cell = ctx.workbook.sheets.get(sheetName ?? '')?.cells.get(cellAddr ?? '');
  if (!cell) return name;
  const format = ctx.numberFormats.get(fullAddr);
  if (typeof cell.value === 'string' && cell.value !== '') {
    return `${name} ("${cell.value}")`;
  }
  if (typeof cell.value === 'number' && isDateFormat(format)) {
    return `${name} (${formatValue(cell.value, format)})`;
  }
  return name;
}

// Plain-English phrases for functions
function getFunctionPhrase(fnName: string, args: string[], exprCtx: ExprContext): string | null {
  switch (fnName) {
    case 'SUM':
      if (args.length === 1 && exprCtx.isColumnRange) {
        return `add up the ${exprCtx.rangeColumnLabel || args[0]} column`;
      }
      return `add up ${args.join(', ')}`;

    case 'AVERAGE':
      if (args.length === 1 && exprCtx.isColumnRange) {
        return `average of the ${exprCtx.rangeColumnLabel || args[0]} column`;
      }
      return `average of ${args.join(', ')}`;

    case 'COUNT':
      return `count of numbers in ${args.join(', ')}`;

    case 'COUNTA':
      if (exprCtx.isColumnRange) {
        return `count of ${exprCtx.rangeColumnLabel || args[0]}`;
      }
      return `count of non-empty cells in ${args.join(', ')}`;

    case 'COUNTBLANK':
      return `count of blank cells in ${args.join(', ')}`;

    case 'MIN':
      if (exprCtx.isColumnRange) {
        return `smallest ${exprCtx.rangeColumnLabel || args[0]}`;
      }
      return `smallest of ${args.join(', ')}`;

    case 'MAX':
      if (exprCtx.isColumnRange) {
        return `largest ${exprCtx.rangeColumnLabel || args[0]}`;
      }
      return `largest of ${args.join(', ')}`;

    case 'MEDIAN':
      return `median of ${args.join(', ')}`;

    case 'PRODUCT':
      return args.join(' × ');

    case 'SUMIF':
      return `add up ${args[2] || args[0]} where ${args[0]} is ${args[1]}`;

    case 'SUMIFS': {
      const sumRange = args[0];
      const conditions: string[] = [];
      for (let i = 1; i < args.length; i += 2) {
        if (args[i] && args[i + 1]) {
          conditions.push(`${args[i]} is ${args[i + 1]}`);
        }
      }
      return `add up ${sumRange} where ${conditions.join(' and ')}`;
    }

    case 'COUNTIF':
      return `count where ${args[0]} is ${args[1]}`;

    case 'COUNTIFS': {
      const conditions: string[] = [];
      for (let i = 0; i < args.length; i += 2) {
        if (args[i] && args[i + 1]) {
          conditions.push(`${args[i]} is ${args[i + 1]}`);
        }
      }
      return `count where ${conditions.join(' and ')}`;
    }

    case 'AVERAGEIF':
      return `average where ${args[0]} is ${args[1]}`;

    case 'AVERAGEIFS':
      return `conditional average of ${args[0]}`;

    case 'MAXIFS':
    case 'MINIFS': {
      const conditions: string[] = [];
      for (let i = 1; i < args.length; i += 2) {
        if (args[i] && args[i + 1]) conditions.push(`${args[i]} is ${args[i + 1]}`);
      }
      const what = exprCtx.rangeColumnLabel || args[0];
      const word =
        fnName === 'MINIFS'
          ? exprCtx.isDateRange
            ? 'earliest'
            : 'smallest'
          : exprCtx.isDateRange
            ? 'latest'
            : 'largest';
      return `${word} ${what} where ${conditions.join(' and ')}`;
    }

    case 'IF':
      return `if ${args[0]}, then ${args[1]}, otherwise ${args[2] || '0'}`;

    case 'IFS': {
      const clauses: string[] = [];
      for (let i = 0; i < args.length; i += 2) {
        if (args[i] !== undefined) {
          clauses.push(`${args[i + 1] || '?'} when ${args[i]}`);
        }
      }
      return clauses.join('; ');
    }

    case 'AND':
      return args.join(' and ');

    case 'OR':
      return args.join(' or ');

    case 'NOT':
      return `not ${args[0]}`;

    case 'IFERROR':
      return `${args[0]}, or ${args[1]} if error`;

    case 'IFNA':
      return `${args[0]}, or ${args[1]} if not found`;

    case 'VLOOKUP':
      return `look up ${args[0]} in ${args[1]}`;

    case 'HLOOKUP':
      return `look up ${args[0]} in ${args[1]}`;

    case 'XLOOKUP':
      return `find ${args[0]} in ${args[1]}`;

    case 'INDEX':
      return args.length === 2
        ? `item ${args[1]} from ${args[0]}`
        : `item at row ${args[1]}, column ${args[2]} in ${args[0]}`;

    case 'MATCH':
      return `position of ${args[0]} in ${args[1]}`;

    case 'ROUND':
      return `${args[0]}, rounded to ${args[1] || '0'} decimal places`;

    case 'ROUNDUP':
      return `${args[0]} rounded up`;

    case 'ROUNDDOWN':
      return `${args[0]} rounded down`;

    case 'TRUNC':
      return `${args[0]} truncated`;

    case 'INT':
      return `${args[0]} as integer`;

    case 'ABS':
      return `absolute value of ${args[0]}`;

    case 'SIGN':
      return `sign of ${args[0]}`;

    case 'MOD':
      return `${args[0]} mod ${args[1]}`;

    case 'POWER':
      return `${args[0]} ^ ${args[1]}`;

    case 'SQRT':
      return `√${args[0]}`;

    case 'EXP':
      return `e ^ ${args[0]}`;

    case 'LN':
      return `ln(${args[0]})`;

    case 'LOG':
      return `log(${args[0]})`;

    case 'LOG10':
      return `log₁₀(${args[0]})`;

    case 'CEILING':
      return `${args[0]} rounded up to nearest ${args[1] || '1'}`;

    case 'FLOOR':
      return `${args[0]} rounded down to nearest ${args[1] || '1'}`;

    case 'LEFT':
      return `first ${args[1] || '1'} characters of ${args[0]}`;

    case 'RIGHT':
      return `last ${args[1] || '1'} characters of ${args[0]}`;

    case 'MID':
      return `${args[2]} characters from ${args[0]} starting at ${args[1]}`;

    case 'LEN':
      return `length of ${args[0]}`;

    case 'TRIM':
      return `${args[0]} trimmed`;

    case 'UPPER':
      return `${args[0]} uppercase`;

    case 'LOWER':
      return `${args[0]} lowercase`;

    case 'PROPER':
      return `${args[0]} proper case`;

    case 'FIND':
      return `position of "${args[0]}" in ${args[1]}`;

    case 'SEARCH':
      return `position of "${args[0]}" in ${args[1]}`;

    case 'SUBSTITUTE':
      return `${args[0]} with "${args[1]}" replaced by "${args[2]}"`;

    case 'REPLACE':
      return `${args[0]} with text replaced`;

    case 'REPT':
      return `${args[0]} repeated ${args[1]} times`;

    case 'CONCAT':
    case 'CONCATENATE':
      return args.join(' & ');

    case 'VALUE':
      return `${args[0]} as number`;

    case 'EXACT':
      return `${args[0]} exactly equals ${args[1]}`;

    case 'DATE':
      return `date(${args[0]}, ${args[1]}, ${args[2]})`;

    case 'YEAR':
      return `year of ${args[0]}`;

    case 'MONTH':
      return `month of ${args[0]}`;

    case 'DAY':
      return `day of ${args[0]}`;

    case 'EDATE':
      return `${args[0]} + ${args[1]} months`;

    case 'EOMONTH':
      return `end of month ${args[1]} months from ${args[0]}`;

    case 'PMT':
      return `payment at ${args[0]} rate for ${args[1]} periods on ${args[2]}`;

    case 'PV':
      return `present value at ${args[0]} rate`;

    case 'NPV':
      return `NPV at ${args[0]} rate`;

    case 'IRR':
      return `IRR of ${args[0]}`;

    case 'ISBLANK':
      return `${args[0]} is blank`;

    case 'ISERROR':
      return `${args[0]} is error`;

    case 'ISNA':
      return `${args[0]} is N/A`;

    case 'ISNUMBER':
      return `${args[0]} is number`;

    case 'ISTEXT':
      return `${args[0]} is text`;

    case 'ISLOGICAL':
      return `${args[0]} is boolean`;

    default:
      return null;
  }
}

// Positions of the criteria arguments in conditional functions
const CRITERIA_POSITIONS: Record<string, (argCount: number) => number[]> = {
  SUMIF: () => [1],
  COUNTIF: () => [1],
  AVERAGEIF: () => [1],
  SUMIFS: (n) => range(2, n, 2),
  AVERAGEIFS: (n) => range(2, n, 2),
  MINIFS: (n) => range(2, n, 2),
  MAXIFS: (n) => range(2, n, 2),
  COUNTIFS: (n) => range(1, n, 2),
};

function range(start: number, end: number, step: number): number[] {
  const out: number[] = [];
  for (let i = start; i < end; i += step) out.push(i);
  return out;
}

const CRITERION_WORDS: Array<[string, string]> = [
  ['>=', 'at least '],
  ['<=', 'at most '],
  ['<>', 'not '],
  ['>', 'more than '],
  ['<', 'less than '],
  ['=', ''],
];

/**
 * A criterion such as ">="&Settings!B2 or ">100" read in words: `at least Report date`.
 * Plain values keep their usual explanation (`"Yes"`, `Focus city`).
 */
function explainCriterion(
  node: ASTNode,
  ctx: ExplanationContext,
  currentSheet: string | undefined,
  ectx: ExprContext,
): string {
  let prefix: string | undefined;
  let rest: string | undefined;
  if (node.kind === 'string') {
    const match = CRITERION_WORDS.find(([op]) => node.value.startsWith(op));
    if (match) {
      prefix = match[1];
      rest = node.value.slice(match[0].length);
      rest = /^-?\d+(\.\d+)?$/.test(rest) ? rest : `"${rest}"`;
    }
  } else if (node.kind === 'binary' && node.op === '&' && node.left.kind === 'string') {
    const leftValue = node.left.value;
    const match = CRITERION_WORDS.find(([op]) => leftValue === op);
    if (match) {
      prefix = match[1];
      rest = explainNode(node.right, ctx, currentSheet, ectx);
    }
  }
  if (prefix !== undefined && rest !== undefined) return `${prefix}${rest}`;
  return explainNode(node, ctx, currentSheet, ectx);
}

/**
 * Explain a single AST node in plain English
 */
export function explainNode(
  node: ASTNode,
  ctx: ExplanationContext,
  currentSheet?: string,
  exprCtx?: ExprContext,
): string {
  const ectx: ExprContext = exprCtx ?? {};
  if (currentSheet !== undefined && ectx.currentSheet === undefined) {
    ectx.currentSheet = currentSheet;
  }

  switch (node.kind) {
    case 'number':
      return String(node.value);

    case 'string':
      return `"${node.value}"`;

    case 'boolean':
      return node.value ? 'TRUE' : 'FALSE';

    case 'error':
      return node.value;

    case 'cell': {
      const sheet = node.ref.sheet ?? currentSheet ?? '';
      const col = node.ref.col;
      const row = node.ref.row;
      return getCellLabel(ctx, sheet, col, row, ectx);
    }

    case 'range': {
      const startSheet = node.start.sheet ?? currentSheet ?? '';
      const startCol = node.start.col;
      const endCol = node.end.col;
      const startRow = node.start.row;
      const endRow = node.end.row;

      // Check if this is a column range (same column, multiple rows)
      if (startCol === endCol && endRow > startRow) {
        const colLabel = ctx.columnLabels.get(`${startSheet}!${startCol}`);
        if (colLabel) {
          return colLabel;
        }
      }

      // A range along one labelled row reads as that row
      if (startRow === endRow && startCol !== endCol) {
        const rowLabel = ctx.rowLabels.get(`${startSheet}!${startRow}`);
        if (rowLabel) return `the ${rowLabel} row`;
      }
      const otherSheet = startSheet && startSheet !== currentSheet ? ` on ${startSheet}` : '';
      return `cells ${startCol}${startRow} to ${endCol}${endRow}${otherSheet}`;
    }

    case 'name':
      // Excel named ranges ("TAX_RATE") read as words
      return node.name.toLowerCase().replace(/_+/g, ' ').trim();

    case 'unary': {
      let operand = explainNode(node.operand, ctx, currentSheet, ectx);
      if (node.operand.kind === 'binary') operand = `(${operand})`;
      if (node.op === '-') return `−${operand}`;
      if (node.op === '%') return `${operand}%`;
      return operand;
    }

    case 'binary': {
      const prec = OP_PRECEDENCE[node.op];
      let left = explainNode(node.left, ctx, currentSheet, ectx);
      let right = explainNode(node.right, ctx, currentSheet, ectx);
      // Brackets come from the AST: a lower-precedence child needs them, and so does a
      // same-precedence right child of a non-associative operator (a − (b − c), a ÷ (b ÷ c)).
      if (node.left.kind === 'binary' && OP_PRECEDENCE[node.left.op] < prec) {
        left = `(${left})`;
      }
      if (node.right.kind === 'binary') {
        const rightPrec = OP_PRECEDENCE[node.right.op];
        const nonAssociative = node.op === '-' || node.op === '/' || node.op === '^';
        if (rightPrec < prec || (rightPrec === prec && nonAssociative)) {
          right = `(${right})`;
        }
      }
      const opSymbol = OP_SYMBOLS[node.op] || node.op;
      return `${left} ${opSymbol} ${right}`;
    }

    case 'function': {
      const fnName = node.name.toUpperCase();

      // INDEX(result_range, MATCH(value, lookup_range, 0)) reads as a lookup sentence
      const matchArg = node.args[1];
      if (
        fnName === 'INDEX' &&
        node.args.length === 2 &&
        matchArg !== undefined &&
        matchArg.kind === 'function' &&
        matchArg.name.toUpperCase() === 'MATCH' &&
        matchArg.args.length >= 2 &&
        node.args[0] !== undefined &&
        matchArg.args[0] !== undefined &&
        matchArg.args[1] !== undefined
      ) {
        const resultLabel = explainNode(node.args[0], ctx, currentSheet, ectx);
        const lookupLabel = explainNode(matchArg.args[1], ctx, currentSheet, ectx);
        const value = explainNode(matchArg.args[0], ctx, currentSheet, ectx);
        return `the ${resultLabel} where ${lookupLabel} is ${value}`;
      }

      // Check if first arg is a column range
      const firstArg = node.args[0];
      if (firstArg !== undefined && firstArg.kind === 'range') {
        const range = firstArg;
        const startSheet = range.start.sheet ?? currentSheet ?? '';
        if (range.start.col === range.end.col && range.end.row > range.start.row) {
          const colLabel = ctx.columnLabels.get(`${startSheet}!${range.start.col}`);
          if (colLabel) {
            ectx.isColumnRange = true;
            ectx.rangeColumnLabel = colLabel;
          }
          ectx.isDateRange = isDateFormat(
            ctx.numberFormats.get(`${startSheet}!${range.start.col}${range.start.row}`),
          );
        }
      }

      const criteriaAt = new Set(CRITERIA_POSITIONS[fnName]?.(node.args.length) ?? []);
      const args = node.args.map((arg, i) =>
        criteriaAt.has(i)
          ? explainCriterion(arg, ctx, currentSheet, ectx)
          : explainNode(arg, ctx, currentSheet, ectx),
      );
      const phrase = getFunctionPhrase(fnName, args, ectx);
      if (phrase) {
        return phrase;
      }
      return `${fnName}(${args.join(', ')})`;
    }
  }
}

/**
 * Get a canonical formula pattern (for grouping same-structure formulas)
 */
function getFormulaPattern(formula: string): string {
  // Replace row numbers with # to get pattern
  return formula.replace(/\$?([A-Z]+)\$?(\d+)/g, '$1#');
}

/**
 * Detect what entity each row represents
 */
const ENTITY_SUFFIX = /\s*(?:number|no\.?|#|id|code|ref(?:erence)?|name)\s*$/i;
const NOT_AN_ENTITY = new Set(['description', 'value', 'values', 'label', 'notes', 'note', '']);

function singular(word: string): string {
  if (/ies$/.test(word)) return word.slice(0, -3) + 'y';
  if (/(ses|xes|ches|shes)$/.test(word)) return word.slice(0, -2);
  if (/[^s]s$/.test(word)) return word.slice(0, -1);
  return word;
}

/**
 * What each row of a table is, read from the data: the header of its label column
 * ("Lease number" → lease, "Customers" → customer), else a plural sheet name
 * ("Shipments" → shipment), else "row".
 */
export function detectRowEntity(sheetName: string, labelHeader?: string): string {
  if (labelHeader) {
    const base = labelHeader.replace(ENTITY_SUFFIX, '').trim().toLowerCase();
    if (
      !NOT_AN_ENTITY.has(base) &&
      /^[a-z][a-z ]{1,30}$/.test(base) &&
      base.split(' ').length <= 2
    ) {
      return singular(base);
    }
  }
  const name = sheetName.trim().toLowerCase();
  if (/^[a-z]+s$/.test(name) && !/ss$/.test(name) && name.length > 3) return singular(name);
  return 'row';
}

/**
 * Generate a full explanation report for a workbook
 */
export function generateExplanationReport(
  workbook: Workbook,
  graph: Graph,
  analysis: Analysis,
  outputAddresses: string[],
  inputsInfo?: Array<{ id: string; ref: string; label?: string }>,
): ExplanationReport {
  const ctx = buildExplanationContext(workbook);
  inferDateFormats(ctx, graph);
  const outputSet = new Set(outputAddresses);

  // Build input info - separate "settings" (from Settings/Config sheets or single values)
  // from "table data" (repeated rows of data)
  const settings: InputInfo[] = [];
  const tableInputCounts = new Map<string, number>();
  const tableShapes = new Map<string, { rows: Set<number>; cols: Set<string> }>();

  // Check if there's a dedicated Settings/Config sheet
  const hasSettingsSheet = [...workbook.sheets.keys()].some((name) => isSettingsSheetName(name));

  // Track which sheets are "result sheets" (like Summary) vs "data sheets" (like Leases)
  // Result sheets contain summary formulas; data sheets contain repeated row formulas
  const sheetFormulaInfo = new Map<
    string,
    { formulaCount: number; rowsWithFormulas: Set<number>; colsWithFormulas: Set<string> }
  >();

  // First pass: build pattern groups and sheet info
  const patternGroups = new Map<string, string[]>();

  for (const address of analysis.topoOrder) {
    const graphCell = graph.cells.get(address);
    if (!graphCell || graphCell.type !== 'formula') continue;

    const sheetName = address.split('!')[0] ?? '';
    const cellAddr = address.split('!')[1] ?? '';
    const col = cellAddr.match(/^[A-Z]+/)?.[0] ?? '';
    const row = parseInt(cellAddr.match(/\d+$/)?.[0] ?? '0', 10);

    // Track sheet formula info
    let info = sheetFormulaInfo.get(sheetName);
    if (!info) {
      info = { formulaCount: 0, rowsWithFormulas: new Set(), colsWithFormulas: new Set() };
      sheetFormulaInfo.set(sheetName, info);
    }
    info.formulaCount++;
    info.rowsWithFormulas.add(row);
    info.colsWithFormulas.add(col);

    // Build pattern groups (need AST for this)
    if (!graphCell.ast || graph.unsupported.has(address)) continue;
    const sheet = workbook.sheets.get(sheetName);
    const cell = sheet?.cells.get(cellAddr);
    const formula = cell?.formula ?? '';
    const pattern = getFormulaPattern(formula);

    const group = patternGroups.get(pattern) ?? [];
    group.push(address);
    patternGroups.set(pattern, group);
  }

  // Identify result sheets (few rows with formulas) vs data sheets (many rows with formulas)
  // A data sheet has formula patterns that repeat across many rows
  const resultSheets = new Set<string>();
  const dataSheets = new Set<string>();
  for (const [sheetName] of sheetFormulaInfo) {
    // Check if any formula pattern repeats significantly
    // A sheet is a "data sheet" if it has patterns that repeat across rows
    const patternsOnSheet = new Map<string, number>();
    for (const [pattern, addresses] of patternGroups) {
      for (const addr of addresses) {
        if (addr.startsWith(sheetName + '!')) {
          patternsOnSheet.set(pattern, (patternsOnSheet.get(pattern) ?? 0) + 1);
        }
      }
    }

    // Find the max repetition count for any pattern on this sheet
    let maxRepeat = 1;
    for (const count of patternsOnSheet.values()) {
      if (count > maxRepeat) maxRepeat = count;
    }

    // If any pattern repeats 3+ times, it's a data sheet
    if (maxRepeat >= 3) {
      dataSheets.add(sheetName);
    } else {
      resultSheets.add(sheetName);
    }
  }

  // Table data vs settings (when there is no settings sheet). A cell is table data when
  // its row has inputs in 2+ "long" columns (5+ inputs each), or it sits in a run of 5+
  // consecutive rows within a column of 20+ inputs. Everything else is a setting.
  const rowsByColumn = new Map<string, Set<number>>();
  for (const input of analysis.inputs) {
    const [sheetName = '', cellAddr = ''] = input.address.split('!');
    const key = `${sheetName}!${cellAddr.match(/^[A-Z]+/)?.[0] ?? ''}`;
    const rows = rowsByColumn.get(key) ?? new Set<number>();
    rows.add(parseInt(cellAddr.match(/\d+$/)?.[0] ?? '0', 10));
    rowsByColumn.set(key, rows);
  }
  const longColumnsByRow = new Map<string, number>(); // "sheet!row" → long columns with an input
  for (const [key, rows] of rowsByColumn) {
    if (rows.size < 5) continue;
    const sheetName = key.slice(0, key.lastIndexOf('!'));
    for (const r of rows) {
      const k = `${sheetName}!${r}`;
      longColumnsByRow.set(k, (longColumnsByRow.get(k) ?? 0) + 1);
    }
  }
  const runLength = (rows: Set<number>, row: number) => {
    let up = row;
    while (rows.has(up - 1)) up--;
    let down = row;
    while (rows.has(down + 1)) down++;
    return down - up + 1;
  };
  const isTableCell = (sheetName: string, cellAddr: string) => {
    const col = cellAddr.match(/^[A-Z]+/)?.[0] ?? '';
    const row = parseInt(cellAddr.match(/\d+$/)?.[0] ?? '0', 10);
    if ((longColumnsByRow.get(`${sheetName}!${row}`) ?? 0) >= 2) return true;
    const rows = rowsByColumn.get(`${sheetName}!${col}`);
    return !!rows && rows.size >= 20 && runLength(rows, row) >= 5;
  };
  const inputsInfoByRef = new Map((inputsInfo ?? []).map((i) => [i.ref, i]));

  for (const input of analysis.inputs) {
    const sheetName = input.address.split('!')[0] ?? '';
    const cellAddr = input.address.split('!')[1] ?? '';
    const sheet = workbook.sheets.get(sheetName);
    const cell = sheet?.cells.get(cellAddr);
    const label = ctx.labels.get(input.address);

    const inputInfo = inputsInfoByRef.get(input.address);

    // A settings sheet holds the settings. Without one, single values are settings
    // and repeated rows are table data.
    const isSettingsSheet = isSettingsSheetName(sheetName);
    const isSettings = hasSettingsSheet ? isSettingsSheet : !isTableCell(sheetName, cellAddr);

    if (isSettings) {
      // Get the friendly label without _Value suffix
      let inputLabel = inputInfo?.label ?? label ?? ctx.settingsNames?.get(input.address);
      if (inputLabel) {
        inputLabel = inputLabel.replace(/_Value$/i, '').replace(/_/g, ' ');
      }

      const settingsItem: InputInfo = {
        id: inputInfo?.id ?? input.address.replace('!', '_'),
        cell: input.address,
        value: cell?.value ?? null,
        isSettings: true,
      };
      if (inputLabel !== undefined) {
        settingsItem.label = inputLabel;
      }
      settings.push(settingsItem);
    } else {
      const count = tableInputCounts.get(sheetName) ?? 0;
      tableInputCounts.set(sheetName, count + 1);
      const shape = tableShapes.get(sheetName) ?? {
        rows: new Set<number>(),
        cols: new Set<string>(),
      };
      shape.rows.add(parseInt(cellAddr.match(/\d+$/)?.[0] ?? '0', 10));
      shape.cols.add(cellAddr.match(/^[A-Z]+/)?.[0] ?? '');
      tableShapes.set(sheetName, shape);
    }
  }

  const tableInputs = Array.from(tableInputCounts.entries()).map(([tableName, count]) => ({
    tableName,
    count,
    rows: tableShapes.get(tableName)?.rows.size ?? 0,
    columns: tableShapes.get(tableName)?.cols.size ?? 0,
  }));

  // Second pass: process formulas and generate explanations
  const results: ExplanationResult[] = [];
  const steps: ExplanationResult[] = [];
  const processedPatterns = new Set<string>();

  for (const address of analysis.topoOrder) {
    const graphCell = graph.cells.get(address);
    if (!graphCell || graphCell.type !== 'formula' || !graphCell.ast) continue;
    if (graph.unsupported.has(address)) continue;

    const sheetName = address.split('!')[0] ?? '';
    const cellAddr = address.split('!')[1] ?? '';
    const col = cellAddr.match(/^[A-Z]+/)?.[0] ?? '';
    const row = parseInt(cellAddr.match(/\d+$/)?.[0] ?? '0', 10);
    const sheet = workbook.sheets.get(sheetName);
    const cell = sheet?.cells.get(cellAddr);
    const formula = cell?.formula ?? '';
    const pattern = getFormulaPattern(formula);

    const group = patternGroups.get(pattern) ?? [address];

    // Determine if this formula should be grouped (shown as "For each X:")
    // Group if: pattern repeats AND it's on a data sheet (many rows with formulas)
    const isOnDataSheet = dataSheets.has(sheetName);
    const isRepeatedPattern = group.length > 1;
    const isGrouped = isRepeatedPattern && isOnDataSheet;

    // Skip if we already processed this grouped pattern
    if (isGrouped && processedPatterns.has(pattern)) {
      continue;
    }

    // For grouped rows, use column headers for terms
    const exprCtx: ExprContext = {
      currentSheet: sheetName,
      useColumnHeaders: isGrouped,
      currentRow: row,
      mentioned: new Set(),
    };

    const explanation = explainNode(graphCell.ast, ctx, sheetName, exprCtx);
    const format = ctx.numberFormats.get(address);
    const formattedValue = formatValue(graphCell.value, format);

    // Build the label
    let displayLabel: string;
    let finalExplanation: string;
    let perRowInfo: { entity: string; count: number } | undefined;

    if (isGrouped) {
      // For grouped steps: "For each X: ColumnHeader = expression"
      // Don't list all row labels - just show count
      const entity = detectRowEntity(sheetName, ctx.columnLabels.get(`${sheetName}!A`));
      const colHeader = ctx.columnLabels.get(`${sheetName}!${col}`) ?? cellAddr;

      finalExplanation = `For each ${entity}: ${colHeader} = ${explanation}`;
      displayLabel = colHeader;
      processedPatterns.add(pattern);
      perRowInfo = { entity, count: group.length };
    } else if (outputSet.has(address)) {
      // For top-level outputs: use combined row label + column header
      displayLabel = getCombinedLabel(ctx, sheetName, col, row);
      finalExplanation = `${displayLabel} = ${explanation}`;
    } else {
      // Single formula (intermediate step)
      displayLabel = ctx.labels.get(address) ?? `Cell ${cellAddr}`;
      finalExplanation = `${displayLabel} = ${explanation}`;
    }

    const result: ExplanationResult = {
      cell: address,
      formula: `=${formula}`,
      explanation: finalExplanation,
      value: formattedValue,
      isOutput: outputSet.has(address) && !isGrouped,
    };
    if (displayLabel !== cellAddr) {
      result.label = displayLabel;
    }
    if (perRowInfo) {
      result.perRow = perRowInfo;
    }

    // Put in results only if it's a top-level output (not grouped)
    // Grouped formulas go to steps even if they're technically outputs
    if (outputSet.has(address) && !isGrouped) {
      results.push(result);
    } else {
      steps.push(result);
    }
  }

  // Build overview - user-friendly description
  // Count results on "result sheets" (like Summary) separately from per-row calcs on "data sheets"

  // Top-level results are exactly the ones listed under results, so the counts always agree
  const topLevelResultCount = results.length;

  // Count per-row calculations: distinct formula columns on data sheets
  let perRowCalcCount = 0;
  let primaryDataSheet = '';
  for (const sheetName of dataSheets) {
    const info = sheetFormulaInfo.get(sheetName);
    if (info) {
      perRowCalcCount += info.colsWithFormulas.size;
      if (!primaryDataSheet) primaryDataSheet = sheetName;
    }
  }

  // Build a natural overview
  let overview: string;

  if (settings.length > 0 && tableInputs.length > 0) {
    // Has both settings and table data
    const tableDesc = tableInputs
      .map((t) => {
        // Use singular/plural correctly
        const entity = detectRowEntity(t.tableName, ctx.columnLabels.get(`${t.tableName}!A`));
        const rowCount = t.rows;
        return `a table of ${rowCount} ${entity}${rowCount === 1 ? '' : 's'}`;
      })
      .join(' and ');

    overview = `It uses ${settings.length} setting${settings.length === 1 ? '' : 's'} and ${tableDesc}, and works out ${topLevelResultCount} result${topLevelResultCount === 1 ? '' : 's'}.`;

    if (perRowCalcCount > 0) {
      const entitySheet = primaryDataSheet || (tableInputs[0]?.tableName ?? '');
      const entity = detectRowEntity(entitySheet, ctx.columnLabels.get(`${entitySheet}!A`));
      overview += ` It also calculates ${perRowCalcCount} value${perRowCalcCount === 1 ? '' : 's'} for each ${entity}.`;
    }
  } else if (tableInputs.length > 0) {
    // Just table data
    const tableDesc = tableInputs
      .map((t) => {
        const rowCount = t.rows;
        return `${rowCount} ${t.tableName.toLowerCase()}`;
      })
      .join(' and ');
    overview = `It takes ${tableDesc} and works out ${topLevelResultCount} result${topLevelResultCount === 1 ? '' : 's'}.`;
  } else {
    // Just settings
    overview = `It takes ${settings.length} setting${settings.length === 1 ? '' : 's'} and works out ${topLevelResultCount} result${topLevelResultCount === 1 ? '' : 's'}.`;
  }

  return {
    overview,
    inputs: { settings, tableInputs },
    results,
    steps,
  };
}
