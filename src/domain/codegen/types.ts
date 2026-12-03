/**
 * Code generator types
 */

// ============================================================================
// Runtime value types (emitted into generated code)
// ============================================================================

export type ExcelError = '#DIV/0!' | '#N/A' | '#NAME?' | '#NULL!' | '#NUM!' | '#REF!' | '#VALUE!';

export type RuntimeValue = number | string | boolean | null | { error: ExcelError };

// ============================================================================
// IR types (compile-time only)
// ============================================================================

export interface CodegenIR {
  metadata: {
    source: string; // filename
    hash: string; // sha256 of file bytes
    version: string; // "0.1.0"
  };
  inputs: IRInput[];
  outputs: IROutput[];
  statements: IRStatement[];
}

export interface IRInput {
  id: string; // sanitized identifier
  ref: string; // Sheet!A1
  label?: string; // from adjacent cell
  type: 'number' | 'string' | 'boolean' | 'null'; // inferred from cached value
}

export interface IROutput {
  id: string; // sanitized identifier
  ref: string; // Sheet!A1
  label?: string;
  type: 'number' | 'string' | 'boolean' | 'null' | 'error'; // inferred or 'error' if unknown
}

export interface IRStatement {
  id: string; // calc_Sheet1_A1
  ref: string; // Sheet1!A1
  label?: string;
  expr: IRExpr;
  /** A referenced value or empty cell (not a formula): emitted as-is, may be blank */
  constant?: true;
}

export type IRExpr =
  | { kind: 'input'; id: string } // reference to an input
  | { kind: 'literal'; value: RuntimeValue }
  | { kind: 'binary'; op: BinaryOp; left: IRExpr; right: IRExpr }
  | { kind: 'unary'; op: UnaryOp; operand: IRExpr }
  | { kind: 'call'; fn: string; args: IRExpr[] }
  | { kind: 'ref'; id: string } // reference to another calculated cell
  | { kind: 'range'; cells: IRExpr[][]; isDirect: boolean }; // 2D array, row-major; isDirect = from cell ref vs literal

export type BinaryOp = '+' | '-' | '*' | '/' | '^' | '&' | '=' | '<>' | '<' | '>' | '<=' | '>=';
export type UnaryOp = '+' | '-' | '%';
