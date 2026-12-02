/**
 * TC-PROVE-04: Proof must check the exact source it is given
 *
 * Verifies that prove() actually uses the source argument by mutating
 * a specific call site and confirming the mismatch is detected.
 * Also verifies that compute() derives from computeAll(), so mutations
 * to computeAll affect both proof and compute output.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../../../src/domain/graph/builder.js';
import { analyze } from '../../../src/domain/graph/analyze.js';
import { compileWorkbook } from '../../../src/domain/codegen/compiler.js';
import { emit } from '../../../src/domain/codegen/emitter.js';
import { prove } from '../../../src/domain/prove/index.js';
import { transformSync } from 'esbuild';

describe('TC-PROVE-04: Source mutation detection', () => {
  it('detects mismatch when Invoice!C2 operator is mutated, and compute() output changes', () => {
    const fixturePath = join(process.cwd(), 'demo', 'GOLD-01-pricing.xlsx');
    const bytes = readFileSync(fixturePath);

    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, fixturePath, bytes);
    const source = emit(ir);

    // Baseline: unmutated source should have 0 mismatches
    const baselineResult = prove(workbook, analysis, ir, source);
    expect(baselineResult.breakdown.mismatched).toBe(0);

    // Build inputs dynamically from the IR
    const inputs: Record<string, unknown> = {};
    for (const input of ir.inputs) {
      const [sheetName, cellRef] = input.ref.split('!');
      const sheet = workbook.sheets.get(sheetName!);
      if (sheet) {
        const cell = sheet.cells.get(cellRef!);
        inputs[input.id] = cell?.value ?? null;
      }
    }

    // Baseline: run compute() with unmutated source
    const baselineOutput = runCompute(source, inputs);

    // Find the first output ID (Invoice!C6 → subtotal or similar)
    const firstOutputId = ir.outputs[0]!.id;
    const baselineVal = baselineOutput[firstOutputId];

    // Find and mutate an op_multiply IN COMPUTEALL
    const lines = source.split('\n');

    // Find computeAll function start
    const computeAllStart = lines.findIndex((l) => l.includes('export function computeAll('));
    expect(computeAllStart).toBeGreaterThan(-1); // computeAll must exist

    // Find the first assignment with op_multiply AFTER computeAll starts
    const multiplyLineIdx = lines.findIndex(
      (l, idx) =>
        idx > computeAllStart &&
        l.includes('const ') &&
        l.includes(': RuntimeValue =') &&
        l.includes('op_multiply'),
    );
    expect(multiplyLineIdx).toBeGreaterThan(-1); // Line must exist

    const originalLine = lines[multiplyLineIdx]!;
    expect(originalLine).toContain('op_multiply'); // Must contain multiply

    // Replace ONLY the first op_multiply on this line
    const mutatedLine = originalLine.replace('op_multiply', 'op_add');
    expect(mutatedLine).not.toBe(originalLine); // Source must change
    expect(mutatedLine).toContain('op_add');
    expect(mutatedLine).not.toContain('op_multiply');

    lines[multiplyLineIdx] = mutatedLine;
    const mutatedSource = lines.join('\n');

    // Run prove() with mutated source
    const result = prove(workbook, analysis, ir, mutatedSource);

    // MUST detect mismatch on Invoice!C2 (and downstream cells)
    expect(result.breakdown.mismatched).toBeGreaterThan(0);

    // Invoice!C2 itself must be in mismatches
    const invoice_C2_mismatch = result.mismatches.find((m) => m.cell === 'Invoice!C2');
    expect(invoice_C2_mismatch).toBeDefined();

    // Run compute() with mutated source
    const mutatedOutput = runCompute(mutatedSource, inputs);
    const mutatedVal = mutatedOutput[firstOutputId];

    // compute() output MUST change because it derives from computeAll
    expect(mutatedVal).not.toEqual(baselineVal);

    console.log('\nTC-PROVE-04: Mutation detected in both proof and compute()');
    console.log(`  Mutated: op_multiply → op_add in an intermediate cell`);
    console.log(`  Proof mismatches: ${result.breakdown.mismatched}`);
    console.log(`  compute() baseline ${firstOutputId}: ${JSON.stringify(baselineVal)}`);
    console.log(`  compute() mutated ${firstOutputId}:  ${JSON.stringify(mutatedVal)}`);
  }, 30000);
});

/**
 * Run generated compute() function
 */
function runCompute(source: string, inputs: Record<string, unknown>): Record<string, unknown> {
  const result = transformSync(source, {
    loader: 'ts',
    format: 'cjs',
    target: 'es2022',
  });

  const js = result.code;
  const mod: { exports: Record<string, unknown> } = { exports: {} };

  const fn = new Function('module', 'exports', js);
  fn(mod, mod.exports);

  if (typeof mod.exports.compute !== 'function') {
    throw new Error('Generated module must export compute function');
  }

  return (mod.exports.compute as (i: Record<string, unknown>) => Record<string, unknown>)(inputs);
}
