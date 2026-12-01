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
  lines.push("import { compute } from './model.ts';");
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
  if (opts.scenarios.agreeingScenarios && opts.scenarios.agreeingScenarios.length > 0) {
    lines.push("describe('Scenario tests', () => {");

    for (let i = 0; i < opts.scenarios.agreeingScenarios.length; i++) {
      const scenario = opts.scenarios.agreeingScenarios[i]!;

      lines.push(`  it('scenario ${i + 1}', () => {`);
      lines.push('    const inputs = {');

      for (const [key, value] of Object.entries(scenario.inputs)) {
        lines.push(`      ${key}: ${JSON.stringify(value)},`);
      }

      lines.push('    };');
      lines.push('');
      lines.push('    const outputs = compute(inputs);');
      lines.push('');

      // Expected outputs
      for (const [key, expected] of Object.entries(scenario.outputs)) {
        if (typeof expected === 'number') {
          // Use tolerance for numbers
          const tolerance = Math.max(Math.abs(expected), 1) * 1e-9;
          lines.push(
            `    expect(Math.abs((outputs.${key} as number) - ${expected})).toBeLessThan(${tolerance});`,
          );
        } else {
          lines.push(`    expect(outputs.${key}).toEqual(${JSON.stringify(expected)});`);
        }
      }

      lines.push('  });');
      lines.push('');
    }

    lines.push('});');
  }

  return lines.join('\n');
}
