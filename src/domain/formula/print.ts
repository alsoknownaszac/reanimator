/**
 * AST → formula string (for round-trip testing)
 */
import type { ASTNode, CellRef } from './ast.js';

function printCellRef(ref: CellRef): string {
  const col = ref.absolute.col ? `$${ref.col}` : ref.col;
  const row = ref.absolute.row ? `$${ref.row}` : String(ref.row);
  if (ref.sheet) {
    const sheetPart = ref.sheet.includes(' ') ? `'${ref.sheet}'` : ref.sheet;
    return `${sheetPart}!${col}${row}`;
  }
  return `${col}${row}`;
}

export function print(node: ASTNode): string {
  switch (node.kind) {
    case 'number':
      return String(node.value);
    case 'string':
      // Escape quotes
      return `"${node.value.replace(/"/g, '""')}"`;
    case 'boolean':
      return node.value ? 'TRUE' : 'FALSE';
    case 'error':
      return node.value;
    case 'cell':
      return printCellRef(node.ref);
    case 'range':
      return `${printCellRef(node.start)}:${printCellRef(node.end)}`;
    case 'name':
      return node.name.toUpperCase();
    case 'unary':
      if (node.op === '%') {
        return `${print(node.operand)}%`;
      }
      return `${node.op}${print(node.operand)}`;
    case 'binary': {
      const left = print(node.left);
      const right = print(node.right);
      // Add parens if needed (simplified - always add for safety)
      return `(${left}${node.op}${right})`;
    }
    case 'function':
      return `${node.name.toUpperCase()}(${node.args.map(print).join(',')})`;
  }
}
