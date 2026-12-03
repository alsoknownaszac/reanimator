/**
 * TC-CG-EMPTY-01: Empty cell reference handling
 *
 * Tests that formulas referencing empty cells generate correct code:
 * - Empty cells emit blank constants before first use
 * - Generated code type-checks and runs correctly
 * - Computed VALUES are correct (not just declarations)
 * - Both single-cell and range references work
 */
import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../../../src/domain/graph/builder.js';
import { analyze } from '../../../src/domain/graph/analyze.js';
import { compileWorkbook } from '../../../src/domain/codegen/compiler.js';
import { emit } from '../../../src/domain/codegen/emitter.js';
import { transformSync } from 'esbuild';
import vm from 'node:vm';

describe('TC-CG-EMPTY-01: Empty cell handling', () => {
  it('generates code for formula referencing empty cells (A1+B1 with A1 empty)', () => {
    // Create workbook: A1 empty, B1=5, C1=A1+B1
    // Expected: A1 treated as 0, so C1 = 0+5 = 5
    const ws = XLSX.utils.aoa_to_sheet([[undefined, 5, { f: 'A1+B1', v: 5 }]]);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    const bytes = Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));

    // Parse and generate
    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, 'test.xlsx', bytes);
    const source = emit(ir);

    // Should declare all cells (empty A1, input B1, formula C1)
    expect(source).toContain('const sheet1_A1'); // Empty cell should be declared
    expect(source).toContain('sheet1_B1'); // Input parameter
    expect(source).toContain('sheet1_C1'); // Formula result
    expect(source).toContain('op_add(sheet1_A1, sheet1_B1)'); // Formula expression

    // Empty cell should be null
    expect(source).toMatch(/const sheet1_A1[^=]*=\s*null/);

    // Execute the generated code and verify the computed value
    const result = transformSync(source, { loader: 'ts', format: 'cjs', target: 'es2022' });
    const context = vm.createContext({ module: { exports: {} }, exports: {} });
    vm.runInContext(result.code, context);
    const compute = context.module.exports.compute || context.exports.compute;

    // Execute with B1=5
    const output = compute({ sheet1_B1: 5 });

    // Verify: A1 (empty/null) + B1 (5) should give 5
    // (empty cell treated as 0 in arithmetic)
    expect(output.sheet1_C1).toBe(5);
  });

  it('generates code for SUM with empty cells in range', () => {
    // Create workbook: A1=1, A2 empty, A3 empty, A4=2, A5=SUM(A1:A4)
    // Expected: A5 = 1 + 0 + 0 + 2 = 3
    const ws = XLSX.utils.aoa_to_sheet([
      [1],
      [undefined],
      [undefined],
      [2],
      [{ f: 'SUM(A1:A4)', v: 3 }],
    ]);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    const bytes = Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));

    // Parse and generate
    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, 'test.xlsx', bytes);
    const source = emit(ir);

    // All referenced cells should be declared (A1 and A4 are inputs in this case)
    expect(source).toContain('sheet1_A1'); // Input or constant
    expect(source).toContain('sheet1_A4'); // Input or constant
    expect(source).toContain('sheet1_A5'); // Formula result
    expect(source).toContain('fn_SUM'); // Function call

    // Execute the generated code and verify the computed value
    const result = transformSync(source, { loader: 'ts', format: 'cjs', target: 'es2022' });
    const context = vm.createContext({ module: { exports: {} }, exports: {} });
    vm.runInContext(result.code, context);
    const compute = context.module.exports.compute || context.exports.compute;

    // Execute with A1=1, A4=2 (A2, A3 are empty/null constants)
    const output = compute({ sheet1_A1: 1, sheet1_A4: 2 });

    // Verify: SUM(1, null, null, 2) should give 3
    // (empty cells treated as 0 in SUM)
    expect(output.sheet1_A5).toBe(3);
  });
});

describe('TC-CG-BLANK-01: a formula never returns blank (Excel shows 0)', () => {
  it('=D87 with D87 empty is 0, and so is a chain through it', async () => {
    const XLSX = await import('xlsx');
    const { buildPackage } = await import('../../../src/domain/report/package.js');
    const ws = {
      '!ref': 'A1:A3',
      A1: { t: 'n', v: 0, f: 'D$87' },
      A2: { t: 'n', v: 5, f: 'A1+5' },
      A3: { t: 's', v: '0x', f: 'A1&"x"' },
    };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws as never, 'S');
    const bytes = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const result = await buildPackage(bytes, 'blank.xlsx', { scenarios: 0 });
    expect(result.proof.mismatches).toEqual([]);
    expect(result.proof.reproduced).toEqual({ cells: 3, of: 3 });
  });
});
