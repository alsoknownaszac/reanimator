/**
 * Plain-English explanation generator for Excel formulas
 *
 * Format: "<Result label> = <expression in labels>" using + − × ÷ symbols
 * Groups cells with same relative formula into one line.
 */
import type { ASTNode, BinaryOp } from '../formula/ast.js';
import type { Workbook } from '../workbook/types.js';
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

// Plain-English phrases for functions
const FUNCTION_PHRASES: Record<string, (args: string[], ctx: ExprContext) => string> = {
  SUM: (args, ctx) => {
    if (args.length === 1 && ctx.isColumnRange) {
      return `add up the ${ctx.rangeColumnLabel || args[0]} column`;
    }
    return `add up ${args.join(', ')}`;
  },
  AVERAGE: (args, ctx) => {
    if (args.length === 1 && ctx.isColumnRange) {
      return `average of the ${ctx.rangeColumnLabel || args[0]} column`;
    }
    return `average of ${args.join(', ')}`;
  },
  COUNT: (args) => `count of numbers in ${args.join(', ')}`,
  COUNTA: (args, ctx) => {
    if (ctx.isColumnRange) {
      return `count of ${ctx.rangeColumnLabel || args[0]}`;
    }
    return `count of non-empty cells in ${args.join(', ')}`;
  },
  COUNTBLANK: (args) => `count of blank cells in ${args.join(', ')}`,
  MIN: (args, ctx) => {
    if (ctx.isColumnRange) {
      return `smallest ${ctx.rangeColumnLabel || args[0]}`;
    }
    return `smallest of ${args.join(', ')}`;
  },
  MAX: (args, ctx) => {
    if (ctx.isColumnRange) {
      return `largest ${ctx.rangeColumnLabel || args[0]}`;
    }
    return `largest of ${args.join(', ')}`;
  },
  MEDIAN: (args) => `median of ${args.join(', ')}`,
  PRODUCT: (args) => args.join(' × '),

  // Conditional aggregation
  SUMIF: (args) => `sum where ${args[0]} matches ${args[1]}`,
  SUMIFS: (args, ctx) => {
    if (ctx.isColumnRange) {
      const conditions = [];
      for (let i = 1; i < args.length; i += 2) {
        if (args[i] && args[i + 1]) {
          conditions.push(`${args[i]} is ${args[i + 1]}`);
        }
      }
      return `sum of ${ctx.rangeColumnLabel || args[0]} where ${conditions.join(' and ')}`;
    }
    return `conditional sum of ${args[0]}`;
  },
  COUNTIF: (args) => `count where ${args[0]} matches ${args[1]}`,
  COUNTIFS: (args) => {
    const conditions = [];
    for (let i = 0; i < args.length; i += 2) {
      if (args[i] && args[i + 1]) {
        conditions.push(`${args[i]} is ${args[i + 1]}`);
      }
    }
    return `count where ${conditions.join(' and ')}`;
  },
  AVERAGEIF: (args) => `average where ${args[0]} matches ${args[1]}`,
  AVERAGEIFS: (args) => `conditional average of ${args[0]}`,
  MAXIFS: (args) => `largest where conditions match`,
  MINIFS: (args, ctx) => {
    if (ctx.isColumnRange) {
      return `earliest ${ctx.rangeColumnLabel || args[0]} matching conditions`;
    }
    return `smallest where conditions match`;
  },

  // Logic
  IF: (args) => `if ${args[0]} then ${args[1]} else ${args[2] || '0'}`,
  IFS: (args) => {
    const clauses = [];
    for (let i = 0; i < args.length; i += 2) {
      if (args[i] !== undefined) {
        clauses.push(`${args[i + 1] || '?'} when ${args[i]}`);
      }
    }
    return clauses.join('; ');
  },
  AND: (args) => args.join(' and '),
  OR: (args) => args.join(' or '),
  NOT: (args) => `not ${args[0]}`,
  IFERROR: (args) => `${args[0]}, or ${args[1]} if error`,
  IFNA: (args) => `${args[0]}, or ${args[1]} if not found`,

  // Lookup
  VLOOKUP: (args) => `look up ${args[0]} in ${args[1]}`,
  HLOOKUP: (args) => `look up ${args[0]} in ${args[1]}`,
  XLOOKUP: (args) => `find ${args[0]} in ${args[1]}`,
  INDEX: (args) =>
    args.length === 2
      ? `item ${args[1]} from ${args[0]}`
      : `item at row ${args[1]}, column ${args[2]} in ${args[0]}`,
  MATCH: (args) => `position of ${args[0]} in ${args[1]}`,

  // Math
  ROUND: (args) => `${args[0]} rounded to ${args[1] || '0'} decimals`,
  ROUNDUP: (args) => `${args[0]} rounded up`,
  ROUNDDOWN: (args) => `${args[0]} rounded down`,
  TRUNC: (args) => `${args[0]} truncated`,
  INT: (args) => `${args[0]} as integer`,
  ABS: (args) => `absolute value of ${args[0]}`,
  SIGN: (args) => `sign of ${args[0]}`,
  MOD: (args) => `${args[0]} mod ${args[1]}`,
  POWER: (args) => `${args[0]} ^ ${args[1]}`,
  SQRT: (args) => `√${args[0]}`,
  EXP: (args) => `e ^ ${args[0]}`,
  LN: (args) => `ln(${args[0]})`,
  LOG: (args) => `log(${args[0]})`,
  LOG10: (args) => `log₁₀(${args[0]})`,
  CEILING: (args) => `${args[0]} rounded up to nearest ${args[1] || '1'}`,
  FLOOR: (args) => `${args[0]} rounded down to nearest ${args[1] || '1'}`,

  // Text
  LEFT: (args) => `first ${args[1] || '1'} characters of ${args[0]}`,
  RIGHT: (args) => `last ${args[1] || '1'} characters of ${args[0]}`,
  MID: (args) => `${args[2]} characters from ${args[0]} starting at ${args[1]}`,
  LEN: (args) => `length of ${args[0]}`,
  TRIM: (args) => `${args[0]} trimmed`,
  UPPER: (args) => `${args[0]} uppercase`,
  LOWER: (args) => `${args[0]} lowercase`,
  PROPER: (args) => `${args[0]} proper case`,
  FIND: (args) => `position of "${args[0]}" in ${args[1]}`,
  SEARCH: (args) => `position of "${args[0]}" in ${args[1]}`,
  SUBSTITUTE: (args) => `${args[0]} with "${args[1]}" replaced by "${args[2]}"`,
  REPLACE: (args) => `${args[0]} with text replaced`,
  REPT: (args) => `${args[0]} repeated ${args[1]} times`,
  CONCAT: (args) => args.join(' & '),
  CONCATENATE: (args) => args.join(' & '),
  VALUE: (args) => `${args[0]} as number`,
  EXACT: (args) => `${args[0]} exactly equals ${args[1]}`,

  // Date
  DATE: (args) => `date(${args[0]}, ${args[1]}, ${args[2]})`,
  YEAR: (args) => `year of ${args[0]}`,
  MONTH: (args) => `month of ${args[0]}`,
  DAY: (args) => `day of ${args[0]}`,
  EDATE: (args) => `${args[0]} + ${args[1]} months`,
  EOMONTH: (args) => `end of month ${args[1]} months from ${args[0]}`,

  // Financial
  PMT: (args) => `payment at ${args[0]} rate for ${args[1]} periods on ${args[2]}`,
  PV: (args) => `present value at ${args[0]} rate`,
  NPV: (args) => `NPV at ${args[0]} rate`,
  IRR: (args) => `IRR of ${args[0]}`,

  // Type checking
  ISBLANK: (args) => `${args[0]} is blank`,
  ISERROR: (args) => `${args[0]} is error`,
  ISNA: (args) => `${args[0]} is N/A`,
  ISNUMBER: (args) => `${args[0]} is number`,
  ISTEXT: (args) => `${args[0]} is text`,
  ISLOGICAL: (args) => `${args[0]} is boolean`,
};

interface ExprContext {
  isColumnRange?: boolean;
  rangeColumnLabel?: string;
}

export interface ExplanationContext {
  workbook: Workbook;
  labels: Map<string, string>; // address → label
  columnLabels: Map<string, string>; // "Sheet!A" → header label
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
  isSettings: boolean; // true = single cell reference, false = part of range/table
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
  const numberFormats = new Map<string, string>();

  for (const [sheetName, sheet] of workbook.sheets) {
    for (const [cellAddr, cell] of sheet.cells) {
      const fullAddr = `${sheetName}!${cellAddr}`;
      const col = cellAddr.match(/^[A-Z]+/)?.[0] ?? 'A';
      const row = parseInt(cellAddr.match(/\d+$/)?.[0] ?? '1', 10);

      // Check cells to the left (search leftward until we find a non-empty label)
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
            labels.set(fullAddr, leftCell.value);
            break;
          }
        }
      }

      // Check cell above (row 1 is usually header)
      if (!labels.has(fullAddr) && row > 1) {
        const aboveAddr = `${col}${row - 1}`;
        const aboveCell = sheet.cells.get(aboveAddr);
        if (
          aboveCell &&
          aboveCell.valueType === 'string' &&
          typeof aboveCell.value === 'string' &&
          aboveCell.value.trim() !== ''
        ) {
          labels.set(fullAddr, aboveCell.value);
        }
      }

      // Store column headers (row 1)
      if (row === 1 && cell.valueType === 'string' && typeof cell.value === 'string') {
        columnLabels.set(`${sheetName}!${col}`, cell.value);
      }

      // Store number format
      const rawCell = cell as any;
      if (rawCell.z) {
        numberFormats.set(fullAddr, rawCell.z);
      }
    }
  }

  return { workbook, labels, columnLabels, numberFormats };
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
 * Explain a single AST node in plain English with expression format
 */
export function explainNode(node: ASTNode, ctx: ExplanationContext, currentSheet?: string): string {
  const exprCtx: ExprContext = {};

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
      const addr = `${node.ref.col}${node.ref.row}`;
      const fullAddr = sheet ? `${sheet}!${addr}` : addr;
      const label = ctx.labels.get(fullAddr);
      return label ?? addr;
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
      const operand = explainNode(node.operand, ctx, currentSheet);
      if (node.op === '-') return `−${operand}`;
      if (node.op === '%') return `${operand}%`;
      return operand;
    }

    case 'binary': {
      const left = explainNode(node.left, ctx, currentSheet);
      const right = explainNode(node.right, ctx, currentSheet);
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
            exprCtx.isColumnRange = true;
            exprCtx.rangeColumnLabel = colLabel;
          }
        }
      }

      const args = node.args.map((arg) => explainNode(arg, ctx, currentSheet));
      const phraseBuilder = FUNCTION_PHRASES[fnName];
      if (phraseBuilder) {
        return phraseBuilder(args, exprCtx);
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

  // Find all formula references to see which inputs are referenced as single cells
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
      // Don't visit individual cells in ranges
      break;
  }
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
      // Count table inputs by sheet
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

    let explanation = explainNode(graphCell.ast, ctx, sheetName);
    const label = ctx.labels.get(address);
    const format = ctx.numberFormats.get(address);
    const formattedValue = formatValue(graphCell.value, format);

    // Format as "Label = expression"
    const displayLabel = label ?? cellAddr;
    let finalExplanation: string;

    if (isGrouped) {
      // "For each row: Label = expression"
      const rowEntity = detectRowEntity(sheetName, workbook);
      finalExplanation = `For each ${rowEntity}: ${displayLabel} = ${explanation}`;
      processedPatterns.add(pattern);
    } else {
      finalExplanation = `${displayLabel} = ${explanation}`;
    }

    const result: ExplanationResult = {
      cell: address,
      formula: `=${formula}`,
      explanation: finalExplanation,
      value: formattedValue,
      isOutput: outputSet.has(address),
    };
    if (label) result.label = label;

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

/**
 * Detect what entity each row represents (e.g., "lease", "employee", "row")
 */
function detectRowEntity(sheetName: string, workbook: Workbook): string {
  const name = sheetName.toLowerCase();
  if (name.includes('lease')) return 'lease';
  if (name.includes('employee') || name.includes('payroll')) return 'employee';
  if (name.includes('invoice') || name.includes('order')) return 'line';
  if (name.includes('product')) return 'product';
  if (name.includes('loan') || name.includes('schedule')) return 'period';
  return 'row';
}
