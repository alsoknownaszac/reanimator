/**
 * Plain-English explanation generator for Excel formulas
 *
 * Format: "<Result label> = <expression in labels>" using + − × ÷ symbols
 * Groups cells with same relative formula into one line.
 *
 * Label rules:
 * - Result labels: row label + column header (remove duplicates, lowercase except first word)
 * - Grouped steps: use column headers for terms, list row labels in "For each X (Y, Z): ..."
 * - Cross-sheet references: use that cell's column header
 * - SUMIFS/COUNTIFS: name ranges by column header, criteria by label/literal
 */
import type { ASTNode, BinaryOp } from '../formula/ast.js';
import type { Workbook, Sheet } from '../workbook/types.js';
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

interface ExprContext {
  isColumnRange?: boolean;
  rangeColumnLabel?: string;
  currentSheet?: string;
  /** When true, cell references use column headers instead of row labels */
  useColumnHeaders?: boolean;
  /** Current row for same-row references */
  currentRow?: number;
}

export interface ExplanationContext {
  workbook: Workbook;
  labels: Map<string, string>; // address → row label (from cell to the left)
  columnLabels: Map<string, string>; // "Sheet!A" → header label
  rowLabels: Map<string, string>; // "Sheet!2" → row label (from column A)
  numberFormats: Map<string, string>;
}

export interface ExplanationResult {
  cell: string;
  label?: string;
  formula: string;
  explanation: string;
  value: string;
  isOutput: boolean;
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
    tableInputs: { tableName: string; count: number }[];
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

  for (const [sheetName, sheet] of workbook.sheets) {
    for (const [cellAddr, cell] of sheet.cells) {
      const fullAddr = `${sheetName}!${cellAddr}`;
      const col = cellAddr.match(/^[A-Z]+/)?.[0] ?? 'A';
      const row = parseInt(cellAddr.match(/\d+$/)?.[0] ?? '1', 10);

      // Store row labels from column A (or leftmost string column)
      if (col === 'A' && cell.valueType === 'string' && typeof cell.value === 'string') {
        const trimmed = cell.value.trim();
        if (trimmed) {
          rowLabels.set(`${sheetName}!${row}`, trimmed);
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

      // Store column headers (row 1)
      if (row === 1 && cell.valueType === 'string' && typeof cell.value === 'string') {
        const trimmed = cell.value.trim();
        if (trimmed) {
          columnLabels.set(`${sheetName}!${col}`, trimmed);
        }
      }

      // Store number format
      const rawCell = cell as any;
      if (rawCell.z) {
        numberFormats.set(fullAddr, rawCell.z);
      }
    }
  }

  return { workbook, labels, columnLabels, rowLabels, numberFormats };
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
    return `${col}${row}`;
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

  if (Number.isInteger(value)) return String(value);
  return value.toFixed(defaultDecimals);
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

  // For cross-sheet references or when useColumnHeaders is true, prefer column header
  if (exprCtx.useColumnHeaders || (exprCtx.currentSheet && sheet !== exprCtx.currentSheet)) {
    const colHeader = ctx.columnLabels.get(`${sheet}!${col}`);
    if (colHeader) {
      return colHeader;
    }
  }

  // Check if this is the same row as the formula - use column header
  if (exprCtx.currentRow !== undefined && row === exprCtx.currentRow) {
    const colHeader = ctx.columnLabels.get(`${sheet}!${col}`);
    if (colHeader) {
      return colHeader;
    }
  }

  // Otherwise use the standard label
  const label = ctx.labels.get(fullAddr);
  if (label) return label;

  // Fallback to column header
  const colHeader = ctx.columnLabels.get(`${sheet}!${col}`);
  if (colHeader) return colHeader;

  return `${col}${row}`;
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
      return `largest where conditions match`;

    case 'MINIFS':
      if (exprCtx.isColumnRange) {
        return `earliest ${exprCtx.rangeColumnLabel || args[0]} matching conditions`;
      }
      return `smallest where conditions match`;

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

      const rangeStr = `${startCol}${startRow}:${endCol}${endRow}`;
      return startSheet ? `${startSheet}!${rangeStr}` : rangeStr;
    }

    case 'name':
      return node.name;

    case 'unary': {
      const operand = explainNode(node.operand, ctx, currentSheet, ectx);
      if (node.op === '-') return `−${operand}`;
      if (node.op === '%') return `${operand}%`;
      return operand;
    }

    case 'binary': {
      const left = explainNode(node.left, ctx, currentSheet, ectx);
      const right = explainNode(node.right, ctx, currentSheet, ectx);
      const opSymbol = OP_SYMBOLS[node.op] || node.op;
      return `${left} ${opSymbol} ${right}`;
    }

    case 'function': {
      const fnName = node.name.toUpperCase();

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
        }
      }

      const args = node.args.map((arg) => explainNode(arg, ctx, currentSheet, ectx));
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
 * Detect if a formula references settings cells (single cells) vs table ranges
 */
function detectSettingsCells(workbook: Workbook, graph: Graph, analysis: Analysis): Set<string> {
  const settingsCells = new Set<string>();

  for (const addr of analysis.topoOrder) {
    const graphCell = graph.cells.get(addr);
    if (!graphCell?.ast) continue;

    visitAST(graphCell.ast, (node) => {
      if (node.kind === 'cell') {
        const sheet = node.ref.sheet ?? addr.split('!')[0] ?? '';
        const cellAddr = `${sheet}!${node.ref.col}${node.ref.row}`;
        settingsCells.add(cellAddr);
      }
    });
  }

  return settingsCells;
}

function visitAST(node: ASTNode, visitor: (n: ASTNode) => void): void {
  visitor(node);
  switch (node.kind) {
    case 'unary':
      visitAST(node.operand, visitor);
      break;
    case 'binary':
      visitAST(node.left, visitor);
      visitAST(node.right, visitor);
      break;
    case 'function':
      for (const arg of node.args) {
        visitAST(arg, visitor);
      }
      break;
    case 'range':
      break;
  }
}

/**
 * Get row labels for a group of addresses
 */
function getRowLabels(addresses: string[], ctx: ExplanationContext): string[] {
  const labels: string[] = [];
  for (const addr of addresses) {
    const [sheet, cellAddr] = addr.split('!');
    const row = parseInt(cellAddr?.match(/\d+$/)?.[0] ?? '0', 10);
    const rowLabel = ctx.rowLabels.get(`${sheet}!${row}`);
    if (rowLabel && !labels.includes(rowLabel)) {
      labels.push(rowLabel);
    }
  }
  return labels;
}

/**
 * Detect what entity each row represents
 */
function detectRowEntity(sheetName: string, rowLabels: string[]): string {
  const name = sheetName.toLowerCase();
  if (name.includes('lease')) return 'lease';
  if (name.includes('employee') || name.includes('payroll')) return 'employee';
  if (name.includes('invoice') || name.includes('order')) return 'product';
  if (name.includes('product')) return 'product';
  if (name.includes('loan') || name.includes('schedule')) return 'period';

  // Try to infer from row labels
  const firstLabel = rowLabels[0];
  if (firstLabel !== undefined) {
    const first = firstLabel.toLowerCase();
    if (first.includes('widget') || first.includes('gadget') || first.includes('product')) {
      return 'product';
    }
  }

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
  const outputSet = new Set(outputAddresses);

  // Detect which inputs are "settings" (single cell refs) vs "table data"
  const settingsCells = detectSettingsCells(workbook, graph, analysis);

  // Build input info
  const settings: InputInfo[] = [];
  const tableInputCounts = new Map<string, number>();

  for (const input of analysis.inputs) {
    const isSettings = settingsCells.has(input.address);
    const sheetName = input.address.split('!')[0] ?? '';
    const cellAddr = input.address.split('!')[1] ?? '';
    const sheet = workbook.sheets.get(sheetName);
    const cell = sheet?.cells.get(cellAddr);
    const label = ctx.labels.get(input.address);

    const inputInfo = inputsInfo?.find((i) => i.ref === input.address);

    if (isSettings) {
      const inputLabel = inputInfo?.label ?? label;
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
    }
  }

  const tableInputs = Array.from(tableInputCounts.entries()).map(([tableName, count]) => ({
    tableName,
    count,
  }));

  // Group formulas by pattern
  const patternGroups = new Map<string, string[]>();
  const results: ExplanationResult[] = [];
  const steps: ExplanationResult[] = [];

  for (const address of analysis.topoOrder) {
    const graphCell = graph.cells.get(address);
    if (!graphCell || graphCell.type !== 'formula' || !graphCell.ast) continue;
    if (graph.unsupported.has(address)) continue;

    const sheetName = address.split('!')[0] ?? '';
    const cellAddr = address.split('!')[1] ?? '';
    const sheet = workbook.sheets.get(sheetName);
    const cell = sheet?.cells.get(cellAddr);
    const formula = cell?.formula ?? '';
    const pattern = getFormulaPattern(formula);

    const group = patternGroups.get(pattern) ?? [];
    group.push(address);
    patternGroups.set(pattern, group);
  }

  // Process each unique pattern once (for grouped display)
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

    // Skip if we already processed this pattern (unless it's an output)
    if (processedPatterns.has(pattern) && !outputSet.has(address)) {
      continue;
    }

    const group = patternGroups.get(pattern) ?? [address];
    const isGrouped = group.length > 1 && !outputSet.has(address);

    // For grouped rows, use column headers for terms
    const exprCtx: ExprContext = {
      currentSheet: sheetName,
      useColumnHeaders: isGrouped,
      currentRow: row,
    };

    const explanation = explainNode(graphCell.ast, ctx, sheetName, exprCtx);
    const format = ctx.numberFormats.get(address);
    const formattedValue = formatValue(graphCell.value, format);

    // Build the label
    let displayLabel: string;
    let finalExplanation: string;

    if (outputSet.has(address)) {
      // For outputs: use combined row label + column header
      displayLabel = getCombinedLabel(ctx, sheetName, col, row);
      finalExplanation = `${displayLabel} = ${explanation}`;
    } else if (isGrouped) {
      // For grouped steps: "For each X (Y, Z): ColumnHeader = expression"
      const rowLabels = getRowLabels(group, ctx);
      const entity = detectRowEntity(sheetName, rowLabels);
      const colHeader = ctx.columnLabels.get(`${sheetName}!${col}`) ?? cellAddr;

      if (rowLabels.length > 0) {
        finalExplanation = `For each ${entity} (${rowLabels.join(', ')}): ${colHeader} = ${explanation}`;
      } else {
        finalExplanation = `For each ${entity}: ${colHeader} = ${explanation}`;
      }
      displayLabel = colHeader;
      processedPatterns.add(pattern);
    } else {
      // Single formula
      displayLabel = ctx.labels.get(address) ?? cellAddr;
      finalExplanation = `${displayLabel} = ${explanation}`;
    }

    const result: ExplanationResult = {
      cell: address,
      formula: `=${formula}`,
      explanation: finalExplanation,
      value: formattedValue,
      isOutput: outputSet.has(address),
    };
    if (displayLabel !== cellAddr) {
      result.label = displayLabel;
    }

    if (outputSet.has(address)) {
      results.push(result);
    } else {
      steps.push(result);
    }
  }

  // Build overview
  const inputCount = settings.length + tableInputs.reduce((sum, t) => sum + t.count, 0);
  const overview = `It takes ${inputCount} thing${inputCount === 1 ? '' : 's'} you type in and works out ${results.length} result${results.length === 1 ? '' : 's'}.`;

  return {
    overview,
    inputs: { settings, tableInputs },
    results,
    steps,
  };
}
