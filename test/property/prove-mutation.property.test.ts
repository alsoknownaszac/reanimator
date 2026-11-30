/**
 * PROP-PROVE-01: Mutation detection
 * Verifies that cached-value check catches mutations in generated code
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { parseWorkbook } from '../../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../../src/domain/graph/builder.js';
import { analyze } from '../../src/domain/graph/analyze.js';
import { compileWorkbook } from '../../src/domain/codegen/compiler.js';
import { emit } from '../../src/domain/codegen/emitter.js';
import { prove } from '../../src/domain/prove/index.js';

/**
 * Mutate generated code: change the first multiplication to addition
 * This should affect calculated results
 */
function mutateMultiplyToAdd(source: string): { mutated: string; description: string } {
  // Find compute function
  const computeStart = source.indexOf('export function compute(');
  if (computeStart === -1) {
    throw new Error('No compute function found');
  }

  // Find first op_multiply after compute starts
  const multiplyIndex = source.indexOf('op_multiply(', computeStart);
  if (multiplyIndex === -1) {
    throw new Error('No op_multiply found in compute function');
  }

  // Replace just this one occurrence
  const mutated =
    source.substring(0, multiplyIndex) +
    'op_add(' +
    source.substring(multiplyIndex + 'op_multiply('.length);

  return { mutated, description: 'first op_multiply → op_add' };
}

describe('PROP-PROVE-01: Mutation detection', () => {
  it.skip('detects mismatch when operator is changed', () => {
    const fixturePath = join(process.cwd(), 'demo', 'GOLD-01-pricing.xlsx');
    const bytes = readFileSync(fixturePath);

    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, fixturePath, bytes);
    const source = emit(ir);

    // Baseline: unmutated code should have 0 mismatches
    const baselineResult = prove(workbook, analysis, ir, source);
    expect(baselineResult.breakdown.mismatched).toBe(0);

    // Mutate: change multiply to add
    const { mutated, description } = mutateMultiplyToAdd(source);

    // Run proof on mutated code
    const result = prove(workbook, analysis, ir, mutated);

    // Should detect at least 1 mismatch
    expect(result.breakdown.mismatched).toBeGreaterThan(0);

    // Log for report
    console.log(`\nPROP-PROVE-01 caught mutation:`);
    console.log(`  Mutation: ${description}`);
    console.log(`  Mismatches: ${result.breakdown.mismatched}`);
    if (result.mismatches.length > 0) {
      console.log(`  Example mismatch: ${result.mismatches[0].cell}`);
      console.log(`    Cached: ${result.mismatches[0].cached}`);
      console.log(`    Ours:   ${result.mismatches[0].ours}`);
    }
  });
});
