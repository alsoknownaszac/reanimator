/**
 * TC-GRAPH-06, TC-GRAPH-07: Range expansion tests
 */
import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../../../src/domain/graph/builder.js';
import { analyze } from '../../../src/domain/graph/analyze.js';

describe('Range Expansion', () => {
  it('TC-GRAPH-06: formula cell in middle of SUM(A1:A10) is ordered before the SUM', () => {
    // Build workbook: A1-A10 have values, A5 has formula, A11 has SUM(A1:A10)
    const ws = XLSX.utils.aoa_to_sheet([
      [1], // A1
      [2], // A2
      [3], // A3
      [4], // A4
      [null], // A5 - will add formula
      [6], // A6
      [7], // A7
      [8], // A8
      [9], // A9
      [10], // A10
      [null], // A11 - will add SUM formula
    ]);

    // A5 = A1 + A2
    ws['A5'] = { f: 'A1+A2', v: 3, t: 'n' };
    // A11 = SUM(A1:A10)
    ws['A11'] = { f: 'SUM(A1:A10)', v: 55, t: 'n' };
    ws['!ref'] = 'A1:A11';

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    const bytes = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const workbook = parseWorkbook(bytes);
    const analysis = analyze(workbook);

    // A5 should come before A11 in topological order
    const a5Index = analysis.topoOrder.indexOf('Sheet1!A5');
    const a11Index = analysis.topoOrder.indexOf('Sheet1!A11');

    expect(a5Index).toBeGreaterThanOrEqual(0);
    expect(a11Index).toBeGreaterThanOrEqual(0);
    expect(a5Index).toBeLessThan(a11Index);
  });

  it('TC-GRAPH-07: all non-empty value cells A2..A9 appear as inputs', () => {
    // Build workbook with values in A1-A10, formula in A11
    const ws = XLSX.utils.aoa_to_sheet([
      [1], // A1
      [2], // A2
      [3], // A3
      [4], // A4
      [5], // A5
      [6], // A6
      [7], // A7
      [8], // A8
      [9], // A9
      [10], // A10
      [null], // A11 - will add formula
    ]);

    // A11 = SUM(A1:A10)
    ws['A11'] = { f: 'SUM(A1:A10)', v: 55, t: 'n' };
    ws['!ref'] = 'A1:A11';

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    const bytes = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const workbook = parseWorkbook(bytes);
    const analysis = analyze(workbook);

    // All A1-A10 should be inputs
    const inputAddresses = new Set(analysis.inputs.map((i) => i.address));
    for (let i = 1; i <= 10; i++) {
      expect(inputAddresses.has(`Sheet1!A${i}`)).toBe(true);
    }

    expect(analysis.inputs.length).toBeGreaterThanOrEqual(10);
  });

  it('TC-GRAPH-08: huge range (>100k cells) is capped to corners', () => {
    // Build workbook with formula referencing A1:ZZZ9999 (way over 100k)
    const ws = XLSX.utils.aoa_to_sheet([[1]]);
    // Add formula that references huge range
    ws['A2'] = { f: 'SUM(A1:ZZZ9999)', v: 1, t: 'n' };
    ws['!ref'] = 'A1:A2';

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    const bytes = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);

    // Should have edges, but not 100k+ of them
    const edgesFromA2 = graph.edges.filter((e) => e.to === 'Sheet1!A2');
    // Should be capped to just corners (2 cells)
    expect(edgesFromA2.length).toBeLessThan(10);
  });
});
