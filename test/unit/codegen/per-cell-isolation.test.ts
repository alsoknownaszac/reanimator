/**
 * TC-CG-ISOLATE-01: Per-cell error isolation
 *
 * Tests that one cell's problem (unsupported function, parse error) doesn't prevent
 * code generation for other supported cells in the same workbook.
 */
import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../../../src/domain/graph/builder.js';
import { analyze } from '../../../src/domain/graph/analyze.js';
import { compileWorkbook } from '../../../src/domain/codegen/compiler.js';
import { emit } from '../../../src/domain/codegen/emitter.js';

describe('TC-CG-ISOLATE-01: Per-cell isolation', () => {
  it('generates code for supported cells even when file has unsupported cells', () => {
    // Create workbook with mix of supported and unsupported:
    // A1=1, B1=2, C1=A1+B1 (supported), D1=UNSUPPORTED_FUNC(A1) (unsupported)
    const ws: XLSX.WorkSheet = {
      '!ref': 'A1:D1',
      A1: { t: 'n', v: 1 },
      B1: { t: 'n', v: 2 },
      C1: { t: 'n', v: 3, f: 'A1+B1' },
      D1: { t: 'e', v: '#NAME?', f: 'UNSUPPORTED_FUNC(A1)' }, // Will be marked unsupported
    };

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    const bytes = Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));

    // Should not throw during parse/analyze/compile/emit
    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);

    // Analysis should mark D1 as unsupported but keep C1 as supported
    expect(analysis.topoOrder).toContain('Sheet1!C1'); // C1 is supported
    // D1 may or may not be in topoOrder depending on how unsupported cells are handled

    const ir = compileWorkbook(workbook, graph, analysis, 'test.xlsx', bytes);
    const source = emit(ir);

    // C1 should be generated
    expect(source).toContain('sheet1_C1');
    expect(source).toContain('op_add');

    // Should generate valid TypeScript
    expect(source).toContain('export function compute');
    expect(source).toContain('export function computeAll');
  });

  it('marks unsupported cells clearly without breaking compilation', () => {
    // This test verifies that unsupported cells get a clear error value or are excluded
    // and that compilation succeeds for the rest
    const ws: XLSX.WorkSheet = {
      '!ref': 'A1:C1',
      A1: { t: 'n', v: 10 },
      B1: { t: 'n', v: 10, f: 'VLOOKUP(A1, $A$1:$A$10, 1, FALSE)' }, // VLOOKUP unsupported
      C1: { t: 'n', v: 20, f: 'A1 * 2' }, // Simple math, supported
    };

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    const bytes = Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));

    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, 'test.xlsx', bytes);
    const source = emit(ir);

    // C1 (the supported cell) should still be generated
    expect(source).toContain('sheet1_C1');
    expect(source).toContain('op_multiply');

    // Compilation should succeed
    expect(source.length).toBeGreaterThan(100);
  });
});
