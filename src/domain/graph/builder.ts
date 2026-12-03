/**
 * Build dependency graph from workbook
 */
import type { Workbook } from '../workbook/types.js';
import type { Graph, GraphCell, Edge, UnsupportedReason } from './types.js';
import type { ASTNode } from '../formula/ast.js';
import { parse } from '../formula/parser.js';
import { canonicalizeSheets, sheetNameIndex } from '../formula/sheets.js';
import { SUPPORTED_FUNCTIONS_SET } from '../supported-functions.js';

function extractDependencies(ast: ASTNode, sheetContext: string): string[] {
  const deps: string[] = [];

  function walk(node: ASTNode): void {
    switch (node.kind) {
      case 'cell':
        {
          const sheet = node.ref.sheet || sheetContext;
          const addr = `${sheet}!${node.ref.col}${node.ref.row}`;
          deps.push(addr);
        }
        break;
      case 'range':
        {
          // Expand range to all cells within it
          const sheet = node.start.sheet || sheetContext;
          const startCol = columnToNumber(node.start.col);
          const endCol = columnToNumber(node.end.col);
          const startRow = node.start.row;
          const endRow = node.end.row;

          // Guard against huge ranges (>100k cells)
          const rangeSize = (endCol - startCol + 1) * (endRow - startRow + 1);
          if (rangeSize > 100000) {
            // Cap to corners only for huge ranges
            const startAddr = `${sheet}!${node.start.col}${node.start.row}`;
            const endAddr = `${sheet}!${node.end.col}${node.end.row}`;
            deps.push(startAddr);
            deps.push(endAddr);
          } else {
            // Expand all cells in range
            for (let col = startCol; col <= endCol; col++) {
              for (let row = startRow; row <= endRow; row++) {
                const colStr = numberToColumn(col);
                const addr = `${sheet}!${colStr}${row}`;
                deps.push(addr);
              }
            }
          }
        }
        break;
      case 'unary':
        walk(node.operand);
        break;
      case 'binary':
        walk(node.left);
        walk(node.right);
        break;
      case 'function':
        for (const arg of node.args) {
          walk(arg);
        }
        break;
      // literals don't have dependencies
    }
  }

  walk(ast);
  return Array.from(new Set(deps));
}

function columnToNumber(col: string): number {
  let num = 0;
  for (let i = 0; i < col.length; i++) {
    num = num * 26 + (col.charCodeAt(i) - 65 + 1);
  }
  return num;
}

function numberToColumn(num: number): string {
  let col = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    num = Math.floor((num - 1) / 26);
  }
  return col;
}

function checkSupported(ast: ASTNode): UnsupportedReason | null {
  let unsupported: UnsupportedReason | null = null;

  function walk(node: ASTNode): void {
    if (unsupported) return;

    if (node.kind === 'function') {
      if (!SUPPORTED_FUNCTIONS_SET.has(node.name)) {
        unsupported = {
          code: 'UNSUPPORTED_FUNCTION',
          function: node.name,
          message: `uses ${node.name}, which isn't supported yet`,
        };
        return;
      }

      // Special checks for XLOOKUP
      if (node.name === 'XLOOKUP') {
        // XLOOKUP(lookup_value, lookup_array, return_array, [if_not_found], [match_mode], [search_mode])
        // Args: 0=lookup_value, 1=lookup_array, 2=return_array, 3=if_not_found, 4=match_mode, 5=search_mode

        // Check return_array (arg 2) for spill
        // XLOOKUP only spills when:
        // - lookup_value is a multi-cell range (returns multiple results)
        // - return_array has multiple columns (each result spans columns)
        // A scalar lookup with multi-row return_array (like F2:F6) returns ONE value from that column
        if (node.args.length >= 3) {
          const lookupValue = node.args[0];
          const returnArray = node.args[2];

          // Check if lookup_value is a multi-cell range (would cause vertical spill)
          const lookupIsMultiCell =
            lookupValue &&
            lookupValue.kind === 'range' &&
            (lookupValue.start.row !== lookupValue.end.row ||
              lookupValue.start.col !== lookupValue.end.col);

          if (returnArray && returnArray.kind === 'range') {
            const startCol = columnToNumber(returnArray.start.col);
            const endCol = columnToNumber(returnArray.end.col);
            const width = endCol - startCol + 1;

            // Reject if return_array has multiple columns (horizontal spill per result)
            // OR if lookup is multi-cell AND return_array is not 1x1
            if (width > 1) {
              unsupported = {
                code: 'UNSUPPORTED_XLOOKUP_SPILL',
                message:
                  'XLOOKUP with multi-column return_array (horizontal spilling) is not supported',
              };
              return;
            }

            if (lookupIsMultiCell) {
              unsupported = {
                code: 'UNSUPPORTED_XLOOKUP_SPILL',
                message:
                  'XLOOKUP with multi-cell lookup_value (vertical spilling) is not supported',
              };
              return;
            }
          }
        }

        // Check search_mode (arg 5) - must be a literal 1, -1, or omitted
        if (node.args.length >= 6) {
          const searchMode = node.args[5];
          if (searchMode) {
            if (searchMode.kind === 'number') {
              const val = searchMode.value;
              if (val === 2 || val === -2) {
                unsupported = {
                  code: 'UNSUPPORTED_XLOOKUP_BINARY_SEARCH',
                  message: 'XLOOKUP with binary search (search_mode 2 or -2) is not supported',
                };
                return;
              }
            } else {
              // Non-literal search_mode (cell reference or expression)
              unsupported = {
                code: 'UNSUPPORTED_XLOOKUP_NON_LITERAL_SEARCH_MODE',
                message: 'XLOOKUP with non-literal search_mode is not supported',
              };
              return;
            }
          }
        }
      }

      for (const arg of node.args) {
        walk(arg);
      }
    } else if (node.kind === 'cell' || node.kind === 'range') {
      // Check for external references (would have [Book.xlsx] syntax)
      // Simplified: assume no external refs for now
    } else if (node.kind === 'unary') {
      walk(node.operand);
    } else if (node.kind === 'binary') {
      walk(node.left);
      walk(node.right);
    }
  }

  walk(ast);
  return unsupported;
}

function detectCycles(cells: Map<string, GraphCell>, edges: Edge[]): Set<string> {
  // Build adjacency list
  const adj = new Map<string, string[]>();
  for (const edge of edges) {
    if (!adj.has(edge.to)) adj.set(edge.to, []);
    adj.get(edge.to)!.push(edge.from);
  }

  const visited = new Set<string>();
  const cycles = new Set<string>();

  // Iterative DFS with explicit stack
  for (const startNode of cells.keys()) {
    if (visited.has(startNode)) continue;

    // Stack: [node, neighbors, neighborIndex, inPath]
    type StackFrame = { node: string; neighbors: string[]; index: number; inPath: Set<string> };
    const stack: StackFrame[] = [
      {
        node: startNode,
        neighbors: adj.get(startNode) || [],
        index: 0,
        inPath: new Set([startNode]),
      },
    ];

    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;

      if (frame.index === 0) {
        visited.add(frame.node);
      }

      if (frame.index >= frame.neighbors.length) {
        // Done with this node
        stack.pop();
        continue;
      }

      const neighbor = frame.neighbors[frame.index]!;
      frame.index++;

      if (frame.inPath.has(neighbor)) {
        // Back edge - cycle detected
        cycles.add(frame.node);
        cycles.add(neighbor);
        // Mark all nodes in the cycle
        for (const n of frame.inPath) {
          cycles.add(n);
        }
      } else if (!visited.has(neighbor)) {
        // Forward edge - explore neighbor
        const newPath = new Set(frame.inPath);
        newPath.add(neighbor);
        stack.push({
          node: neighbor,
          neighbors: adj.get(neighbor) || [],
          index: 0,
          inPath: newPath,
        });
      }
    }
  }

  return cycles;
}

export function buildGraph(workbook: Workbook): Graph {
  const cells = new Map<string, GraphCell>();
  const edges: Edge[] = [];
  const unsupported = new Map<string, UnsupportedReason>();

  // Phase 1: Create cells
  const sheetIndex = sheetNameIndex(workbook.sheets.keys());
  for (const [sheetName, sheet] of workbook.sheets) {
    for (const [ref, cell] of sheet.cells) {
      const addr = `${sheetName}!${ref}`;
      if (cell.formula) {
        try {
          const ast = canonicalizeSheets(parse(cell.formula), sheetIndex);
          cells.set(addr, { address: addr, type: 'formula', ast, value: cell.cachedValue });
        } catch (e) {
          unsupported.set(addr, {
            code: 'PARSE_ERROR',
            message: e instanceof Error ? e.message : String(e),
          });
          cells.set(addr, { address: addr, type: 'formula', value: cell.cachedValue });
        }
      } else {
        cells.set(addr, { address: addr, type: 'value', value: cell.value });
      }
    }
  }

  // Phase 2: Extract dependencies + check supported
  const sheetNames = new Set([...workbook.sheets.keys()].map((n) => n.toLowerCase()));
  for (const [addr, gcell] of cells) {
    if (gcell.type === 'formula' && gcell.ast) {
      const sheetName = addr.split('!')[0]!;
      const deps = extractDependencies(gcell.ast, sheetName);
      // A sheet that isn't in this file means a link to another workbook (.xls stores
      // external references without the file name). External links are never followed.
      const missingSheet = deps
        .map((d) => d.slice(0, d.lastIndexOf('!')))
        .find((s) => !sheetNames.has(s.toLowerCase()));
      const reason: UnsupportedReason | null =
        missingSheet !== undefined
          ? {
              code: 'EXTERNAL_REFERENCE',
              message: `Refers to sheet "${missingSheet}", which isn't in this file (probably another workbook)`,
            }
          : checkSupported(gcell.ast);

      if (reason) {
        unsupported.set(addr, reason);
      } else {
        for (const dep of deps) {
          edges.push({ from: dep, to: addr });
        }
      }
    }
  }

  // Phase 3: Detect cycles
  const cycleNodes = detectCycles(cells, edges);
  for (const addr of cycleNodes) {
    unsupported.set(addr, { code: 'CIRCULAR_REFERENCE' });
  }

  // Phase 4: Propagate unsupported to every cell downstream, however many steps away
  const dependents = new Map<string, string[]>();
  for (const edge of edges) {
    const list = dependents.get(edge.from);
    if (list) list.push(edge.to);
    else dependents.set(edge.from, [edge.to]);
  }
  const queue = [...unsupported.keys()];
  for (let i = 0; i < queue.length; i++) {
    const from = queue[i]!;
    for (const to of dependents.get(from) ?? []) {
      if (unsupported.has(to)) continue;
      unsupported.set(to, { code: 'DEPENDS_ON_UNSUPPORTED', message: `Depends on ${from}` });
      queue.push(to);
    }
  }

  return { cells, edges, unsupported };
}
