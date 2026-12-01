/**
 * model.test.ts emitter
 * Generates Vitest tests for the model
 */
import type { CodegenIR } from '../codegen/types.js';
import type { Workbook } from '../workbook/types.js';
import type { ScenarioResult } from '../prove/types.js';

interface ModelTestOptions {
  ir: CodegenIR;
  workbook: Workbook;
  scenarios: ScenarioResult;
}

export function buildModelTest(opts: ModelTestOptions): string {
  const lines: string[] = [];

  // Header
  lines.push("import { describe, it, expect } from 'vitest';");
  lines.push("import { compute } from './model.js';");
  lines.push('');

  // Cached value test
  lines.push("describe('Cached value test', () => {");
  lines.push("  it('compute() with workbook inputs matches cached outputs', () => {");
  lines.push('    const inputs = {');

  // Build inputs from workbook
  for (const input of opts.ir.inputs) {
    const parts = input.ref.split('!');
    const sheetName = parts[0] ?? '';
    const cellRef = parts[1] ?? '';
    const sheet = opts.workbook.sheets.get(sheetName);
    const cell = sheet?.cells.get(cellRef);
    const value = cell?.value ?? null;
    const jsonValue = JSON.stringify(value);
    lines.push(`      ${input.id}: ${jsonValue},`);
  }

  lines.push('    };');
  lines.push('');
  lines.push('    const outputs = compute(inputs);');
  lines.push('');

  // Expected outputs
  for (const output of opts.ir.outputs) {
    const parts = output.ref.split('!');
    const sheetName = parts[0] ?? '';
    const cellRef = parts[1] ?? '';
    const sheet = opts.workbook.sheets.get(sheetName);
    const cell = sheet?.cells.get(cellRef);
    const cached = cell?.value ?? null;

    if (typeof cached === 'number') {
      // Use tolerance for numbers
      const tolerance = Math.max(Math.abs(cached), 1) * 1e-9;
      lines.push(
        `    expect(Math.abs((outputs.${output.id} as number) - ${cached})).toBeLessThan(${tolerance});`,
      );
    } else {
      lines.push(`    expect(outputs.${output.id}).toEqual(${JSON.stringify(cached)});`);
    }
  }

  lines.push('  });');
  lines.push('});');
  lines.push('');

  // Scenario tests (first 20 agreeing)
  if (opts.scenarios.counterexamples.length < opts.scenarios.scenarios) {
    // We have some agreeing scenarios
    // For simplicity, we'll generate tests for scenarios that would agree
    // Since we don't have the actual agreeing scenario inputs stored, we'll note this limitation
    lines.push('// Scenario tests would go here');
    lines.push('// (Requires storing agreeing scenario inputs in proof result)');
  }

  return lines.join('\n');
}
