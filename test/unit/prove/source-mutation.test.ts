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

    // Baseline: run compute() with unmutated source
    const baselineOutput = runCompute(source, {
      pricelist_B2: 10.5,
      pricelist_C2: 0.1,
      pricelist_B3: 7.5,
      pricelist_C3: 0.08,
      pricelist_B4: 15,
      pricelist_C4: 0.12,
      invoice_B2: 3,
      invoice_B3: 0,
      invoice_B4: 2,
    });
    const baselineC6 = baselineOutput.invoice_C6;

    // Find and mutate Invoice!C2 assignment IN COMPUTEALL
    // Formula: IF(B2>0,PriceList!B2*B2,0)
    // Generated: fn_IF(op_gt(invoice_B2, 0), op_multiply(pricelist_B2, invoice_B2), 0)
    // Change: op_multiply → op_add
    // NOTE: There are TWO copies of this line - one in compute(), one in computeAll()
    // We need to mutate the one in computeAll() since that's what prove() calls
    const lines = source.split('\n');

    // Find computeAll function start
    const computeAllStart = lines.findIndex((l) => l.includes('export function computeAll('));
    expect(computeAllStart).toBeGreaterThan(-1); // computeAll must exist

    // Find invoice_C2 assignment AFTER computeAll starts
    const invoiceC2LineIdx = lines.findIndex(
      (l, idx) => idx > computeAllStart && l.includes('const invoice_C2: RuntimeValue ='),
    );
    expect(invoiceC2LineIdx).toBeGreaterThan(-1); // Line must exist

    const originalLine = lines[invoiceC2LineIdx]!;
    expect(originalLine).toContain('op_multiply'); // Must contain multiply

    // Replace ONLY the first op_multiply on this line (the one in Invoice!C2 formula)
    const mutatedLine = originalLine.replace('op_multiply', 'op_add');
    expect(mutatedLine).not.toBe(originalLine); // Source must change
    expect(mutatedLine).toContain('op_add');
    expect(mutatedLine).not.toContain('op_multiply');

    lines[invoiceC2LineIdx] = mutatedLine;
    const mutatedSource = lines.join('\n');

    // Run prove() with mutated source
    const result = prove(workbook, analysis, ir, mutatedSource);

    // MUST detect mismatch on Invoice!C2 (and downstream cells)
    expect(result.breakdown.mismatched).toBeGreaterThan(0);

    // Invoice!C2 itself must be in mismatches
    const invoice_C2_mismatch = result.mismatches.find((m) => m.cell === 'Invoice!C2');
    expect(invoice_C2_mismatch).toBeDefined();

    // Run compute() with mutated source
    const mutatedOutput = runCompute(mutatedSource, {
      pricelist_B2: 10.5,
      pricelist_C2: 0.1,
      pricelist_B3: 7.5,
      pricelist_C3: 0.08,
      pricelist_B4: 15,
      pricelist_C4: 0.12,
      invoice_B2: 3,
      invoice_B3: 0,
      invoice_B4: 2,
    });
    const mutatedC6 = mutatedOutput.invoice_C6;

    // compute() output MUST change because it derives from computeAll
    expect(mutatedC6).not.toEqual(baselineC6);

    console.log('\nTC-PROVE-04: Mutation detected in both proof and compute()');
    console.log(`  Mutated: op_multiply → op_add in Invoice!C2`);
    console.log(`  Proof mismatches: ${result.breakdown.mismatched}`);
    console.log(`  compute() baseline C6: ${JSON.stringify(baselineC6)}`);
    console.log(`  compute() mutated C6:  ${JSON.stringify(mutatedC6)}`);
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
