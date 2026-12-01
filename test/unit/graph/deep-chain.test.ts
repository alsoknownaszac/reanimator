/**
 * TC-GRAPH-09: Deep formula chain handling
 *
 * Tests that the graph can handle very deep dependency chains without stack overflow.
 * Also verifies that real 3-cell cycles are still detected as CIRCULAR_REFERENCE.
 */
import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../../../src/domain/graph/builder.js';
import { analyze } from '../../../src/domain/graph/analyze.js';
import { compileWorkbook } from '../../../src/domain/codegen/compiler.js';
import { emit } from '../../../src/domain/codegen/emitter.js';

describe('TC-GRAPH-09: Deep chain robustness', () => {
  it('handles chain of 50,000 formulas without stack overflow', () => {
    // Create workbook: A1=1, A2=A1+1, A3=A2+1, ..., A50000=A49999+1
    const CHAIN_LENGTH = 50000;
    const rows: any[][] = [[1]]; // A1=1

    for (let i = 2; i <= CHAIN_LENGTH; i++) {
      const prevCell = `A${i - 1}`;
      rows.push([{ f: `${prevCell}+1`, v: i }]);
    }

    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    const bytes = Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));

    // Should not throw stack overflow
    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    
    // Verify no circular references detected
    expect(graph.unsupported.size).toBe(0);

    // Analyze should work
    const analysis = analyze(workbook);
    expect(analysis.topoOrder.length).toBeGreaterThan(0);

    // Code generation should work
    const ir = compileWorkbook(workbook, graph, analysis, 'test.xlsx', bytes);
    const source = emit(ir);

    // Should generate code
    expect(source).toContain('export function compute');
  }, 30000); // 30 second timeout for this test

  it('still detects real 3-cell circular reference', () => {
    // Create workbook with cycle: A1=A2+1, A2=A3+1, A3=A1+1
    const ws = XLSX.utils.aoa_to_sheet([
      [{ f: 'A2+1', v: 0 }],
      [{ f: 'A3+1', v: 0 }],
      [{ f: 'A1+1', v: 0 }],
    ]);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    const bytes = Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));

    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);

    // All 3 cells should be marked as unsupported due to circular reference
    expect(graph.unsupported.size).toBeGreaterThanOrEqual(3);
    expect(graph.unsupported.get('Sheet1!A1')?.code).toBe('CIRCULAR_REFERENCE');
    expect(graph.unsupported.get('Sheet1!A2')?.code).toBe('CIRCULAR_REFERENCE');
    expect(graph.unsupported.get('Sheet1!A3')?.code).toBe('CIRCULAR_REFERENCE');
  });
});
