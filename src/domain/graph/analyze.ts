import { isDateFormat } from '../workbook/format.js';
/**
 * Graph analysis: inputs, outputs, topological order
 */
import type { Workbook } from '../workbook/types.js';
import type { Analysis, Graph, Input, Output } from './types.js';
import { buildGraph } from './builder.js';

function inferInputDomain(
  value: any,
  numberFormat?: string,
): 'number' | 'text' | 'boolean' | 'date' {
  if (typeof value === 'number') {
    // The workbook's own format decides when there is one
    if (numberFormat) return isDateFormat(numberFormat) ? 'date' : 'number';
    // Unformatted whole numbers in this range are most likely date serials (2009–2036)
    if (Number.isInteger(value) && value > 40000 && value < 50000) {
      return 'date';
    }
    return 'number';
  }
  if (typeof value === 'string') return 'text';
  if (typeof value === 'boolean') return 'boolean';
  return 'text';
}

function topologicalSort(
  cells: Map<string, any>,
  edges: Array<{ from: string; to: string }>,
  supported: Set<string>,
): string[] {
  // Kahn's algorithm
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();

  // Initialize
  for (const addr of supported) {
    inDegree.set(addr, 0);
    adj.set(addr, []);
  }

  // Build graph (only supported cells)
  for (const edge of edges) {
    if (supported.has(edge.from) && supported.has(edge.to)) {
      adj.get(edge.from)!.push(edge.to);
      inDegree.set(edge.to, (inDegree.get(edge.to) || 0) + 1);
    }
  }

  // Start with nodes that have no dependencies
  const queue: string[] = [];
  for (const [addr, deg] of inDegree) {
    if (deg === 0) {
      queue.push(addr);
    }
  }

  const order: string[] = [];
  while (queue.length > 0) {
    const node = queue.shift()!;
    order.push(node);

    for (const neighbor of adj.get(node) || []) {
      const deg = inDegree.get(neighbor)! - 1;
      inDegree.set(neighbor, deg);
      if (deg === 0) {
        queue.push(neighbor);
      }
    }
  }

  return order;
}

function numberFormatOf(workbook: Workbook, address: string): string | undefined {
  const bang = address.lastIndexOf('!');
  return workbook.sheets.get(address.slice(0, bang))?.cells.get(address.slice(bang + 1))
    ?.numberFormat;
}

/** Pass the graph if you already built one, so it isn't built twice */
export function analyze(workbook: Workbook, prebuilt?: Graph): Analysis {
  const graph = prebuilt ?? buildGraph(workbook);

  // Find referenced cells
  const referenced = new Set<string>();
  for (const edge of graph.edges) {
    if (!graph.unsupported.has(edge.to)) {
      referenced.add(edge.from);
    }
  }

  // Inputs: value cells referenced by supported formulas
  const inputs: Input[] = [];
  for (const [addr, cell] of graph.cells) {
    if (cell.type === 'value' && referenced.has(addr)) {
      inputs.push({
        address: addr,
        domain: inferInputDomain(cell.value, numberFormatOf(workbook, addr)),
        observedValue: cell.value,
      });
    }
  }

  // Outputs: formula cells not referenced by any other formula
  const outputs: Output[] = [];
  const supportedFormulas: Array<{ address: string; formula: string }> = [];

  for (const [addr, cell] of graph.cells) {
    if (cell.type === 'formula' && !graph.unsupported.has(addr)) {
      supportedFormulas.push({ address: addr, formula: 'TODO' });

      if (!referenced.has(addr)) {
        outputs.push({ address: addr, formula: 'TODO' });
      }
    }
  }

  // Unsupported formulas
  const unsupportedFormulas: Array<{ address: string; reason: any }> = [];
  for (const [addr, reason] of graph.unsupported) {
    unsupportedFormulas.push({ address: addr, reason });
  }

  // Topological sort
  const supportedSet = new Set(supportedFormulas.map((f) => f.address));
  const topoOrder = topologicalSort(graph.cells, graph.edges, supportedSet);

  return {
    inputs,
    outputs,
    supportedFormulas,
    unsupportedFormulas,
    topoOrder,
  };
}
