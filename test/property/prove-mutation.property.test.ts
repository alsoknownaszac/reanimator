/**
 * PROP-PROVE-01: Mutation detection
 * Verifies that cached-value check catches mutations in generated code
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import * as fc from 'fast-check';
import { parseWorkbook } from '../../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../../src/domain/graph/builder.js';
import { analyze } from '../../src/domain/graph/analyze.js';
import { compileWorkbook } from '../../src/domain/codegen/compiler.js';
import { emit } from '../../src/domain/codegen/emitter.js';
import { prove } from '../../src/domain/prove/index.js';

/**
 * Find all assignment lines in computeAll that use operators or functions
 */
function findMutatableLines(source: string): number[] {
  const lines = source.split('\n');
  const computeAllStart = lines.findIndex((l) => l.includes('export function computeAll('));
  if (computeAllStart === -1) return [];

  const mutatableLines: number[] = [];
  for (let i = computeAllStart + 1; i < lines.length; i++) {
    const line = lines[i]!;
    // Stop at the return statement (end of computeAll body)
    if (line.includes('return {')) break;

    // Find assignment lines with operators (not just input assignments)
    if (
      line.includes('const ') &&
      line.includes(': RuntimeValue =') &&
      (line.includes('op_') || line.includes('fn_'))
    ) {
      mutatableLines.push(i);
    }
  }
  return mutatableLines;
}

/**
 * Mutate an operator or function call on a specific line
 */
function mutateLineOperator(source: string, lineIdx: number): string | null {
  const lines = source.split('\n');
  const line = lines[lineIdx];
  if (!line) return null;

  // Try to mutate first operator found
  const mutations = [
    { from: 'op_multiply(', to: 'op_add(' },
    { from: 'op_add(', to: 'op_multiply(' },
    { from: 'op_subtract(', to: 'op_add(' },
    { from: 'op_divide(', to: 'op_multiply(' },
    { from: 'op_gt(', to: 'op_lt(' },
    { from: 'op_lt(', to: 'op_gt(' },
  ];

  for (const { from, to } of mutations) {
    if (line.includes(from)) {
      const mutatedLine = line.replace(from, to);
      lines[lineIdx] = mutatedLine;
      return lines.join('\n');
    }
  }

  return null; // No suitable mutation found
}

describe('PROP-PROVE-01: Mutation detection', () => {
  it('detects mismatch when operators are mutated (50 runs)', { timeout: 180_000 }, () => {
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

    // Find all mutatable lines
    const mutatableLines = findMutatableLines(source);
    expect(mutatableLines.length).toBeGreaterThan(0); // Must have operators to mutate

    // Property: mutating any operator/function call should be detected
    fc.assert(
      fc.property(fc.constantFrom(...mutatableLines), (lineIdx) => {
        const mutatedSource = mutateLineOperator(source, lineIdx);

        // Skip if no mutation was possible on this line
        if (!mutatedSource || mutatedSource === source) {
          return true; // Not a failure, just no applicable mutation
        }

        // Run prove() with mutated source
        const result = prove(workbook, analysis, ir, mutatedSource);

        // MUST detect at least one mismatch
        return result.breakdown.mismatched > 0;
      }),
      { numRuns: 50 },
    );

    console.log('\nPROP-PROVE-01: Tested', mutatableLines.length, 'mutatable lines (50 runs)');
  });
});
