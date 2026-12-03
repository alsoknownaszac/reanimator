/**
 * AST → IR compiler
 */
import { createHash } from 'node:crypto';
import type { Workbook } from '../workbook/types.js';
import type { Graph, Analysis } from '../graph/types.js';
import type { ASTNode, CellRef } from '../formula/ast.js';
import type {
  CodegenIR,
  IRInput,
  IROutput,
  IRStatement,
  IRExpr,
  BinaryOp,
  UnaryOp,
  RuntimeValue,
} from './types.js';
import { canonicalizeSheets, sheetNameIndex } from '../formula/sheets.js';
import { parse } from '../formula/parser.js';

const TYPESCRIPT_RESERVED = new Set([
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'function',
  'if',
  'import',
  'in',
  'instanceof',
  'new',
  'null',
  'return',
  'super',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'typeof',
  'var',
  'void',
  'while',
  'with',
  'yield',
  'let',
  'static',
  'implements',
  'interface',
  'package',
  'private',
  'protected',
  'public',
  'any',
  'boolean',
  'number',
  'string',
  'symbol',
  'never',
  'unknown',
]);

/**
 * Sanitize a label string into a valid TypeScript identifier
 * - Convert to lowercase
 * - Replace spaces with underscores
 * - Replace non-alphanumeric characters with underscores
 * - Collapse multiple underscores
 * - Prefix with underscore if starts with digit
 */
function sanitizeLabel(label: string): string {
  let sanitized = label
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, ''); // Trim leading/trailing underscores

  // Prefix if starts with digit
  if (/^\d/.test(sanitized)) {
    sanitized = '_' + sanitized;
  }

  // Ensure not empty
  if (!sanitized) {
    return 'cell';
  }

  return sanitized;
}

export function compileWorkbook(
  workbook: Workbook,
  graph: Graph,
  analysis: Analysis,
  sourceFileName: string,
  sourceBytes: Buffer,
): CodegenIR {
  const ctx = new CompilerContext(workbook, graph, analysis);

  // Generate metadata
  const hash = createHash('sha256').update(sourceBytes).digest('hex');
  const metadata = {
    source: sourceFileName,
    hash,
    version: '0.1.0',
  };

  // Compile inputs
  const inputs: IRInput[] = analysis.inputs.map((input) => {
    const cell = getCellByAddress(workbook, input.address);
    const id = ctx.getIdentifier(input.address);
    const label = extractLabel(workbook, input.address);
    const type = inferInputType(cell?.valueType, cell?.value);

    const result: IRInput = { id, ref: input.address, type };
    if (label) result.label = label;
    return result;
  });

  // Compile outputs
  const outputs: IROutput[] = analysis.outputs.map((output) => {
    const cell = getCellByAddress(workbook, output.address);
    const id = ctx.getIdentifier(output.address);
    const label = extractLabel(workbook, output.address);
    const type = inferOutputType(cell?.valueType, cell?.value);

    const result: IROutput = { id, ref: output.address, type };
    if (label) result.label = label;
    return result;
  });

  // Compile statements in topological order
  const statements: IRStatement[] = [];
  for (const address of analysis.topoOrder) {
    const graphCell = graph.cells.get(address);
    if (!graphCell || graphCell.type !== 'formula' || !graphCell.ast) continue;

    const id = ctx.getIdentifier(address);
    const label = extractLabel(workbook, address);

    // Set current sheet context from address (Sheet!A1)
    const [sheet] = address.split('!');
    if (sheet) ctx.setCurrentSheet(sheet);

    const expr = ctx.compileExpr(graphCell.ast);

    const stmt: IRStatement = { id, ref: address, expr };
    if (label) stmt.label = label;
    statements.push(stmt);
  }

  // Fix 3: Emit blank constants for referenced cells that are not in statements or inputs
  // This ensures empty cells and constant cells are declared before use
  const declaredCells = new Set([...inputs.map((i) => i.ref), ...statements.map((s) => s.ref)]);

  const referencedCells = ctx.getReferencedCells();
  const blankCells: IRStatement[] = [];

  for (const address of referencedCells) {
    if (declaredCells.has(address)) continue;

    const cell = getCellByAddress(workbook, address);
    const id = ctx.getIdentifier(address);

    // Emit as a literal: null for empty, or the cached value
    let value: RuntimeValue = null;
    if (cell) {
      value = cell.value ?? null;
    }

    const stmt: IRStatement = {
      id,
      ref: address,
      expr: { kind: 'literal', value },
      constant: true,
    };
    blankCells.push(stmt);
  }

  // Prepend blank cells to statements (must come before formulas that reference them)
  const allStatements = [...blankCells, ...statements];

  return { metadata, inputs, outputs, statements: allStatements };
}

class CompilerContext {
  private workbook: Workbook;
  private graph: Graph;
  private analysis: Analysis;
  /** Input addresses, for O(1) lookups (a linear search here made big workbooks take minutes) */
  readonly inputAddresses: Set<string>;
  private identifiers = new Map<string, string>(); // address → identifier
  private identifierCounts = new Map<string, number>(); // base → count for collision handling
  private usedIds = new Set<string>(); // Track all used identifiers to prevent collisions
  private definedNameMap = new Map<string, string>(); // name → formula
  private referencedCells = new Set<string>(); // Track all cells referenced during compilation
  private labelCache = new Map<string, string | undefined>(); // address → label
  public currentSheet: string; // current sheet context for resolving relative refs

  constructor(workbook: Workbook, graph: Graph, analysis: Analysis) {
    this.inputAddresses = new Set(analysis.inputs.map((inp) => inp.address));
    this.workbook = workbook;
    this.graph = graph;
    this.analysis = analysis;
    this.currentSheet = workbook.sheets.keys().next().value || '';

    // Build defined name map
    for (const name of workbook.definedNames) {
      this.definedNameMap.set(name.name.toUpperCase(), name.formula);
    }

    // Pre-compute labels for all addresses
    this.precomputeLabels();
  }

  /**
   * Pre-compute labels for all cells to ensure deterministic naming
   */
  private precomputeLabels(): void {
    for (const [, sheet] of this.workbook.sheets) {
      for (const [cellRef] of sheet.cells) {
        const address = `${sheet.name}!${cellRef}`;
        this.labelCache.set(address, extractLabel(this.workbook, address));
      }
    }
  }

  /**
   * Get the label for a cell address
   */
  getLabel(address: string): string | undefined {
    return this.labelCache.get(address);
  }

  getIdentifier(address: string): string {
    if (this.identifiers.has(address)) {
      return this.identifiers.get(address)!;
    }

    const parsed = parseAddress(address);
    const label = this.labelCache.get(address);

    // Use label-based name if available, otherwise fall back to sheet_cell
    let base: string;
    if (label) {
      base = sanitizeLabel(label);
    } else {
      base = sanitizeIdentifier(parsed.sheet, parsed.col, parsed.row);
    }

    let id = base;

    // Handle collisions: prefix with sheet name for duplicates
    if (this.identifierCounts.has(base)) {
      const count = this.identifierCounts.get(base)! + 1;
      this.identifierCounts.set(base, count);
      // Use sheet prefix for disambiguation
      const sheetPrefix = sanitizeLabel(parsed.sheet);
      id = `${sheetPrefix}_${base}`;
      // If still colliding, add number
      if (this.identifiers.has(id) || this.usedIds.has(id)) {
        id = `${sheetPrefix}_${base}_${count}`;
      }
    } else {
      this.identifierCounts.set(base, 1);
    }

    // Handle reserved words
    if (TYPESCRIPT_RESERVED.has(id)) {
      id = `_${id}`;
    }

    this.identifiers.set(address, id);
    this.usedIds.add(id);
    return id;
  }

  getReferencedCells(): Set<string> {
    return this.referencedCells;
  }

  setCurrentSheet(sheet: string): void {
    this.currentSheet = sheet;
  }

  resolveCell(ref: CellRef): string {
    const address = `${ref.sheet || this.currentSheet}!${ref.col}${ref.row}`;
    // Track this cell reference
    this.referencedCells.add(address);
    return address;
  }

  compileExpr(ast: ASTNode): IRExpr {
    switch (ast.kind) {
      case 'number':
        return { kind: 'literal', value: ast.value };
      case 'string':
        return { kind: 'literal', value: ast.value };
      case 'boolean':
        return { kind: 'literal', value: ast.value };
      case 'error':
        return { kind: 'literal', value: { error: ast.value as any } };
      case 'cell': {
        const address = this.resolveCell(ast.ref);
        // Check if this is an input or a calculated cell
        const isInput = this.inputAddresses.has(address);
        if (isInput) {
          return { kind: 'input', id: this.getIdentifier(address) };
        } else {
          return { kind: 'ref', id: this.getIdentifier(address) };
        }
      }
      case 'range': {
        const cells = expandRange(ast.start, ast.end, this.workbook, this.analysis, this);
        return { kind: 'range', cells, isDirect: true };
      }
      case 'name': {
        // Resolve defined name to its target
        const formula = this.definedNameMap.get(ast.name.toUpperCase());
        if (!formula) {
          return { kind: 'literal', value: { error: '#NAME?' } };
        }
        // Parse and compile the target
        try {
          const targetAst = canonicalizeSheets(
            parse(formula),
            sheetNameIndex(this.workbook.sheets.keys()),
          );
          return this.compileExpr(targetAst);
        } catch {
          return { kind: 'literal', value: { error: '#REF!' } };
        }
      }
      case 'unary':
        return {
          kind: 'unary',
          op: ast.op,
          operand: this.compileExpr(ast.operand),
        };
      case 'binary':
        return {
          kind: 'binary',
          op: ast.op as BinaryOp,
          left: this.compileExpr(ast.left),
          right: this.compileExpr(ast.right),
        };
      case 'function':
        return {
          kind: 'call',
          fn: ast.name,
          args: ast.args.map((arg) => this.compileExpr(arg)),
        };
    }
  }
}

function sanitizeIdentifier(sheet: string, col: string, row: number): string {
  // Lowercase sheet name, replace non-alphanumeric with _, prefix s_ if starts with digit
  let sanitized = sheet
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .replace(/^(\d)/, 's_$1');

  return `${sanitized}_${col}${row}`;
}

function parseAddress(address: string): { sheet: string; col: string; row: number } {
  const match = address.match(/^(.+?)!([A-Z]+)(\d+)$/);
  if (!match) throw new Error(`Invalid address: ${address}`);
  return { sheet: match[1]!, col: match[2]!, row: parseInt(match[3]!, 10) };
}

function expandRange(
  start: CellRef,
  end: CellRef,
  workbook: Workbook,
  analysis: Analysis,
  ctx: CompilerContext,
): IRExpr[][] {
  const sheet = start.sheet || ctx.currentSheet || workbook.sheets.keys().next().value;

  const startCol = columnToNumber(start.col);
  const endCol = columnToNumber(end.col);
  const startRow = start.row;
  const endRow = end.row;

  const cells: IRExpr[][] = [];

  for (let row = startRow; row <= endRow; row++) {
    const rowCells: IRExpr[] = [];
    for (let col = startCol; col <= endCol; col++) {
      const colStr = numberToColumn(col);
      const address = `${sheet}!${colStr}${row}`;
      const cell = getCellByAddress(workbook, address);

      if (cell && cell.formula) {
        // It's a calculated cell
        rowCells.push({ kind: 'ref', id: ctx.getIdentifier(address) });
      } else {
        // Check if it's an input (non-formula cell referenced by formulas)
        const isInput = ctx.inputAddresses.has(address);
        if (isInput) {
          // It's an input cell - emit as reference
          rowCells.push({ kind: 'ref', id: ctx.getIdentifier(address) });
        } else if (cell) {
          // It's a value cell or blank (not an input)
          const value: RuntimeValue =
            cell.valueType === 'blank' || cell.value === null
              ? null
              : cell.valueType === 'error'
                ? { error: cell.value as string as any }
                : (cell.value as RuntimeValue);
          rowCells.push({ kind: 'literal', value });
        } else {
          // Empty cell
          rowCells.push({ kind: 'literal', value: null });
        }
      }
    }
    cells.push(rowCells);
  }

  return cells;
}

function columnToNumber(col: string): number {
  let result = 0;
  for (let i = 0; i < col.length; i++) {
    result = result * 26 + (col.charCodeAt(i) - 64);
  }
  return result;
}

function numberToColumn(num: number): string {
  let result = '';
  while (num > 0) {
    const remainder = (num - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    num = Math.floor((num - 1) / 26);
  }
  return result;
}

function getCellByAddress(workbook: Workbook, address: string) {
  const parsed = parseAddress(address);
  const sheet = workbook.sheets.get(parsed.sheet);
  if (!sheet) return null;
  return sheet.cells.get(`${parsed.col}${parsed.row}`) || null;
}

/**
 * Check if a string is a valid label candidate:
 * - Must be a non-empty string
 * - Must not be a number (or look like one)
 * - Must not be a formula
 * - Must be <= 40 characters
 */
function isValidLabel(value: unknown, cell: { formula?: string } | null): boolean {
  if (typeof value !== 'string' || !value.trim()) return false;
  if (value.length > 40) return false;
  if (cell?.formula) return false;
  // Check if it looks like a number
  const trimmed = value.trim();
  if (!isNaN(Number(trimmed))) return false;
  return true;
}

/**
 * Extract label for a cell by combining row label (left) and column header (top).
 * Requirements:
 * - Row label: text in leftmost column of same row (column A), but NOT if we're in row 1
 * - Column header: text in row 1 of same column, but NOT if we're in row 1 or column A
 * - Combine as: rowLabel_columnHeader (e.g., "widget_price")
 * - Skip labels that are numbers, formulas, or longer than 40 chars
 * - If only one is available, use just that one
 */
function extractLabel(workbook: Workbook, address: string): string | undefined {
  const parsed = parseAddress(address);
  const sheet = workbook.sheets.get(parsed.sheet);
  if (!sheet) return undefined;

  const col = columnToNumber(parsed.col);
  const row = parsed.row;

  let rowLabel: string | undefined;
  let colHeader: string | undefined;

  // Get row label from column A (leftmost) of the same row
  // Only if we're not in column A and not in row 1 (header row)
  if (col > 1 && row > 1) {
    const rowLabelCell = sheet.cells.get(`A${row}`);
    if (rowLabelCell && isValidLabel(rowLabelCell.value, rowLabelCell)) {
      rowLabel = rowLabelCell.value as string;
    }
  }

  // Get column header from row 1 of the same column
  // Only if we're not in row 1 and not in column A
  if (row > 1 && col > 1) {
    const colHeaderCell = sheet.cells.get(`${parsed.col}1`);
    if (colHeaderCell && isValidLabel(colHeaderCell.value, colHeaderCell)) {
      colHeader = colHeaderCell.value as string;
    }
  }

  // Combine: if both exist, combine them; otherwise use whichever is available
  if (rowLabel && colHeader) {
    // Sanitize both for comparison
    const sanitizedRow = sanitizeLabel(rowLabel);
    const sanitizedCol = sanitizeLabel(colHeader);

    // Avoid redundancy: if the column header is already part of the row label, skip it
    // e.g., "Grand Total" + "Total" → "grand_total" (not "grand_total_total")
    if (sanitizedRow.endsWith(`_${sanitizedCol}`) || sanitizedRow === sanitizedCol) {
      return rowLabel;
    }
    // Also check if row label ends with the column header word
    // e.g., "Total Sales" + "Sales" → "total_sales" (not "total_sales_sales")
    if (sanitizedCol.length > 2 && sanitizedRow.includes(sanitizedCol)) {
      return rowLabel;
    }

    return `${rowLabel}_${colHeader}`;
  } else if (rowLabel) {
    return rowLabel;
  } else if (colHeader) {
    return colHeader;
  }

  return undefined;
}

function inferInputType(
  valueType: string | undefined,
  value: any,
): 'number' | 'string' | 'boolean' | 'null' {
  if (value === null || value === undefined || valueType === 'blank') return 'null';
  if (valueType === 'number') return 'number';
  if (valueType === 'string') return 'string';
  if (valueType === 'boolean') return 'boolean';
  return 'null';
}

function inferOutputType(
  valueType: string | undefined,
  value: any,
): 'number' | 'string' | 'boolean' | 'null' | 'error' {
  if (valueType === 'error') return 'error';
  if (value === null || value === undefined || valueType === 'blank') return 'null';
  if (valueType === 'number') return 'number';
  if (valueType === 'string') return 'string';
  if (valueType === 'boolean') return 'boolean';
  return 'error'; // unknown
}
