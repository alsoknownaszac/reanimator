/**
 * Excel formula AST
 */

export type BinaryOp = '+' | '-' | '*' | '/' | '^' | '&' | '=' | '<>' | '<' | '>' | '<=' | '>=';
export type UnaryOp = '+' | '-' | '%';

export interface CellRef {
  sheet?: string;
  col: string;
  row: number;
  absolute: { col: boolean; row: boolean };
}

export type ASTNode =
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'error'; value: string }
  | { kind: 'cell'; ref: CellRef }
  | { kind: 'range'; start: CellRef; end: CellRef }
  | { kind: 'name'; name: string }
  | { kind: 'unary'; op: UnaryOp; operand: ASTNode }
  | { kind: 'binary'; op: BinaryOp; left: ASTNode; right: ASTNode }
  | { kind: 'function'; name: string; args: ASTNode[] };
