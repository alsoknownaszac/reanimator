/**
 * TC-CG-PLAIN: compute() returns plain values (not RuntimeValue)
 * Step 06, Task 1 - strengthened to assert exact cached values
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../../../src/domain/graph/builder.js';
import { analyze } from '../../../src/domain/graph/analyze.js';
import { compileWorkbook } from '../../../src/domain/codegen/compiler.js';
import { emit } from '../../../src/domain/codegen/emitter.js';
import { loadGenerated } from '../../../src/domain/prove/load.js';
import { compareValues } from '../../../src/domain/prove/compare.js';

describe('TC-CG-PLAIN: Plain output values', () => {
  it('GOLD-01: compute() returns exact cached values', () => {
    const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');
    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, 'GOLD-01-pricing.xlsx', bytes);
    const source = emit(ir);

    const compute = loadGenerated(source);

    // Build inputs from workbook
    const inputs: Record<string, unknown> = {};
    for (const input of ir.inputs) {
      const [sheetName, cellRef] = input.ref.split('!');
      const sheet = workbook.sheets.get(sheetName);
      if (!sheet) continue;
      const cell = sheet.cells.get(cellRef);
      inputs[input.id] = cell?.value ?? null;
    }

    const outputs = compute(inputs);

    // Assert plain types
    for (const output of ir.outputs) {
      expect(typeof outputs[output.id]).toBe('number');
    }

    // Assert exact cached values with tolerance
    for (const output of ir.outputs) {
      const [sheetName, cellRef] = output.ref.split('!');
      const sheet = workbook.sheets.get(sheetName);
      const cell = sheet?.cells.get(cellRef);
      const cached = cell?.value;

      const result = compareValues(cached, outputs[output.id]);
      expect(result.match).toBe('MATCH');
    }
  });

  it('GOLD-02: compute() returns exact cached values', () => {
    const bytes = readFileSync('demo/GOLD-02-loan.xlsx');
    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, 'GOLD-02-loan.xlsx', bytes);
    const source = emit(ir);

    const compute = loadGenerated(source);

    const inputs: Record<string, unknown> = {};
    for (const input of ir.inputs) {
      const [sheetName, cellRef] = input.ref.split('!');
      const sheet = workbook.sheets.get(sheetName);
      if (!sheet) continue;
      const cell = sheet.cells.get(cellRef);
      inputs[input.id] = cell?.value ?? null;
    }

    const outputs = compute(inputs);

    // Assert exact cached values with tolerance
    for (const output of ir.outputs) {
      const [sheetName, cellRef] = output.ref.split('!');
      const sheet = workbook.sheets.get(sheetName);
      const cell = sheet?.cells.get(cellRef);
      const cached = cell?.value;

      const result = compareValues(cached, outputs[output.id]);
      expect(result.match).toBe('MATCH');
    }
  });

  it('GOLD-03: compute() returns exact cached values', () => {
    const bytes = readFileSync('demo/GOLD-03-payroll.xlsx');
    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, 'GOLD-03-payroll.xlsx', bytes);
    const source = emit(ir);

    const compute = loadGenerated(source);

    const inputs: Record<string, unknown> = {};
    for (const input of ir.inputs) {
      const [sheetName, cellRef] = input.ref.split('!');
      const sheet = workbook.sheets.get(sheetName);
      if (!sheet) continue;
      const cell = sheet.cells.get(cellRef);
      inputs[input.id] = cell?.value ?? null;
    }

    const outputs = compute(inputs);

    for (const output of ir.outputs) {
      const [sheetName, cellRef] = output.ref.split('!');
      const sheet = workbook.sheets.get(sheetName);
      const cell = sheet?.cells.get(cellRef);
      const cached = cell?.value;

      const result = compareValues(cached, outputs[output.id]);
      expect(result.match).toBe('MATCH');
    }
  });

  it('GOLD-04: compute() returns exact cached values', () => {
    const bytes = readFileSync('demo/GOLD-04-errors.xlsx');
    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, 'GOLD-04-errors.xlsx', bytes);
    const source = emit(ir);

    const compute = loadGenerated(source);

    const inputs: Record<string, unknown> = {};
    for (const input of ir.inputs) {
      const [sheetName, cellRef] = input.ref.split('!');
      const sheet = workbook.sheets.get(sheetName);
      if (!sheet) continue;
      const cell = sheet.cells.get(cellRef);
      inputs[input.id] = cell?.value ?? null;
    }

    const outputs = compute(inputs);

    for (const output of ir.outputs) {
      const [sheetName, cellRef] = output.ref.split('!');
      const sheet = workbook.sheets.get(sheetName);
      const cell = sheet?.cells.get(cellRef);
      const cached = cell?.value;

      const result = compareValues(cached, outputs[output.id]);
      expect(result.match).toBe('MATCH');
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
