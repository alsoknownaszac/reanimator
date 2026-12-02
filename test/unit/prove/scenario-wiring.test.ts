/**
 * TC-PROVE-07: Scenario inputs reach generated code (GOLD-03 fix)
 * Ensures that when scenario changes input values, the output changes accordingly
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../../../src/domain/graph/builder.js';
import { analyze } from '../../../src/domain/graph/analyze.js';
import { compileWorkbook } from '../../../src/domain/codegen/compiler.js';
import { emit } from '../../../src/domain/codegen/emitter.js';
import { loadGenerated } from '../../../src/domain/prove/load.js';

describe('TC-PROVE-07: Scenario input wiring', () => {
  it('changing input values in GOLD-03 changes output', () => {
    const bytes = readFileSync('demo/GOLD-03-payroll.xlsx');
    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, 'GOLD-03-payroll.xlsx', bytes);
    const source = emit(ir);

    const compute = loadGenerated(source);

    // Build baseline inputs from workbook
    const baseInputs: Record<string, unknown> = {};
    for (const input of ir.inputs) {
      const [sheetName, cellRef] = input.ref.split('!');
      const sheet = workbook.sheets.get(sheetName!);
      if (!sheet) continue;
      const cell = sheet.cells.get(cellRef!);
      baseInputs[input.id] = cell?.value ?? null;
    }

    // Execute with baseline inputs
    const baseOutputs = compute(baseInputs);

    // Find B10 output
    const b10Output = ir.outputs.find((o) => o.ref === 'Payroll!B10');
    expect(b10Output).toBeDefined();
    const b10Id = b10Output!.id;

    // Baseline B10 value (should be 85: sum of hours for Engineering)
    expect(baseOutputs[b10Id]).toBe(85);

    // Now modify the department values (B2:B6) so they don't match "Engineering"
    const modifiedInputs = { ...baseInputs };

    // Find department inputs by their cell reference (Payroll!B2 through Payroll!B6)
    const departmentInputs = ir.inputs.filter((inp) => /^Payroll!B[2-6]$/.test(inp.ref));
    for (const deptInput of departmentInputs) {
      modifiedInputs[deptInput.id] = 'Marketing';
    }

    // Execute with modified inputs
    const modifiedOutputs = compute(modifiedInputs);

    // B10 should now be 0 (no departments match "Engineering")
    expect(modifiedOutputs[b10Id]).toBe(0);
  });

  it('GOLD-03 B9 is constant when inputs are unchanged', () => {
    const bytes = readFileSync('demo/GOLD-03-payroll.xlsx');
    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, 'GOLD-03-payroll.xlsx', bytes);
    const source = emit(ir);

    const compute = loadGenerated(source);

    // Build baseline inputs
    const inputs: Record<string, unknown> = {};
    for (const input of ir.inputs) {
      const [sheetName, cellRef] = input.ref.split('!');
      const sheet = workbook.sheets.get(sheetName!);
      if (!sheet) continue;
      const cell = sheet.cells.get(cellRef!);
      inputs[input.id] = cell?.value ?? null;
    }

    // Execute twice with same inputs
    const outputs1 = compute(inputs);
    const outputs2 = compute(inputs);

    // All outputs should be identical
    for (const output of ir.outputs) {
      expect(outputs1[output.id]).toBe(outputs2[output.id]);
    }
  });
});
