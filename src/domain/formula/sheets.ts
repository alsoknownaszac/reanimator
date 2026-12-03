/**
 * Excel resolves sheet names in references case-insensitively (=may!A1 reads sheet "May").
 * Rewrite every sheet name in an AST to the workbook's own spelling so lookups by name work.
 */
import type { ASTNode, CellRef } from './ast.js';

export function sheetNameIndex(sheetNames: Iterable<string>): Map<string, string> {
  const index = new Map<string, string>();
  for (const name of sheetNames) index.set(name.toLowerCase(), name);
  return index;
}

export function canonicalizeSheets(node: ASTNode, index: Map<string, string>): ASTNode {
  const fix = (ref: CellRef): CellRef => {
    if (ref.sheet === undefined) return ref;
    const canonical = index.get(ref.sheet.toLowerCase());
    return canonical === undefined || canonical === ref.sheet ? ref : { ...ref, sheet: canonical };
  };
  switch (node.kind) {
    case 'cell':
      return { ...node, ref: fix(node.ref) };
    case 'range':
      return { ...node, start: fix(node.start), end: fix(node.end) };
    case 'unary':
      return { ...node, operand: canonicalizeSheets(node.operand, index) };
    case 'binary':
      return {
        ...node,
        left: canonicalizeSheets(node.left, index),
        right: canonicalizeSheets(node.right, index),
      };
    case 'function':
      return { ...node, args: node.args.map((a) => canonicalizeSheets(a, index)) };
    default:
      return node;
  }
}
