/**
 * TC-CG-PLAIN: compute() returns plain values (not RuntimeValue)
 * Step 06, Task 1
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../../../src/domain/graph/builder.js';
import { analyze } from '../../../src/domain/graph/analyze.js';
import { compileWorkbook } from '../../../src/domain/codegen/compiler.js';
import { emit } from '../../../src/domain/codegen/emitter.js';
import { loadGenerated } from '../../../src/domain/prove/load.js';

describe('TC-CG-PLAIN: Plain output values', () => {
  it('compute() returns plain values, not RuntimeValue', () => {
    const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');
    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, 'GOLD-01-pricing.xlsx', bytes);
    const source = emit(ir);

    // Load and execute
    const compute = loadGenerated(source);

    // Build inputs
    const inputs: Record<string, unknown> = {};
    for (const input of ir.inputs) {
      const [sheetName, cellRef] = input.ref.split('!');
      const sheet = workbook.sheets.get(sheetName);
      if (!sheet) continue;
      const cell = sheet.cells.get(cellRef);
      inputs[input.id] = cell?.value ?? null;
    }

    // Execute
    const outputs = compute(inputs);

    // Check that outputs are plain values
    for (const [key, value] of Object.entries(outputs)) {
      // Must be one of: number, string, boolean, null, or { error: string }
      const isPlain =
        typeof value === 'number' ||
        typeof value === 'string' ||
        typeof value === 'boolean' ||
        value === null ||
        (typeof value === 'object' &&
          value !== null &&
          'error' in value &&
          typeof (value as any).error === 'string');

      expect(isPlain).toBe(true);

      // Should NOT have any other properties if it's an object
      if (typeof value === 'object' && value !== null) {
        expect(Object.keys(value)).toEqual(['error']);
      }
    }

    // GOLD-01 outputs should all be numbers
    for (const output of ir.outputs) {
      expect(typeof outputs[output.id]).toBe('number');
    }
  });

  it('Outputs interface uses plain types', () => {
    const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');
    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, 'GOLD-01-pricing.xlsx', bytes);
    const source = emit(ir);

    // Check that Outputs interface uses plain types
    expect(source).toContain('export interface Outputs');
    expect(source).toContain('number | string | boolean | null | { error: ExcelError }');

    // Should NOT contain RuntimeValue in Outputs interface
    const outputsMatch = source.match(/export interface Outputs \{([^}]+)\}/s);
    expect(outputsMatch).toBeTruthy();
    const outputsBody = outputsMatch![1];
    expect(outputsBody).not.toContain('RuntimeValue');
  });
});
