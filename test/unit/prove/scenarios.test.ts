/**
 * TC-PROVE-05: Scenario check on GOLD-01 (all scenarios agree)
 * TC-PROVE-06: Mutation detection (counterexample found and recorded)
 * TC-PROVE-DET: Determinism with scenarios (same seed → identical JSON)
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../../../src/domain/graph/builder.js';
import { analyze } from '../../../src/domain/graph/analyze.js';
import { compileWorkbook } from '../../../src/domain/codegen/compiler.js';
import { emit } from '../../../src/domain/codegen/emitter.js';
import { prove } from '../../../src/domain/prove/index.js';
import { mutateInvoiceC2Operator } from '../../support/mutation.js';

describe('TC-PROVE-05: Scenario agreement on GOLD-01', () => {
  it('runs 500 scenarios on GOLD-01, all agree', () => {
    const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');
    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, 'GOLD-01-pricing.xlsx', bytes);
    const source = emit(ir);

    // Run proof with 500 scenarios
    const result = prove(workbook, analysis, ir, source, { scenarios: 500, seed: 20261130 });

    // Verify scenario ran
    expect(result.scenario).not.toBeNull();
    expect(result.scenario!.seed).toBe(20261130);
    expect(result.scenario!.scenarios).toBe(500);

    // Verify all scenarios agreed (cellsChecked === cellsAgreed)
    // GOLD-01 at origin/master (ddbdca1) achieves 6000/6000 (100%)
    // Set exact threshold to match
    expect(result.scenario!.cellsAgreed).toBe(result.scenario!.cellsChecked);
    expect(result.scenario!.cellsAgreed).toBe(6000);
    expect(result.scenario!.cellsChecked).toBe(6000);

    // Log any counterexamples for analysis
    if (result.scenario!.counterexamples.length > 0) {
      console.log(
        '\nTC-PROVE-05: Found',
        result.scenario!.counterexamples.length,
        'counterexamples',
      );
      const first = result.scenario!.counterexamples[0]!;
      console.log('First counterexample:');
      console.log('  Inputs:', JSON.stringify(first.inputs));
      console.log('  Cell:', first.disagreement.cell);
      console.log('  HF value:', JSON.stringify(first.disagreement.oracle));
      console.log('  Our value:', JSON.stringify(first.disagreement.ours));
    }
  }, 60000);
});

describe('TC-PROVE-06: Mutation detection', () => {
  it('finds counterexample when generated code is mutated', () => {
    const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');
    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, 'GOLD-01-pricing.xlsx', bytes);
    const source = emit(ir);

    // Mutate Invoice!C2 operator (op_multiply → op_add)
    const mutatedSource = mutateInvoiceC2Operator(source);

    // Verify mutation actually happened
    expect(mutatedSource).not.toBe(source);

    // Run proof with scenarios
    const result = prove(workbook, analysis, ir, mutatedSource, { scenarios: 500, seed: 20261130 });

    // Should find at least one counterexample
    expect(result.scenario).not.toBeNull();
    expect(result.scenario!.counterexamples.length).toBeGreaterThan(0);

    // Verify counterexample structure (has inputs and disagreement)
    const ce = result.scenario!.counterexamples[0]!;
    expect(ce.inputs).toBeDefined();
    expect(typeof ce.inputs).toBe('object');
    expect(ce.disagreement).toBeDefined();
    expect(ce.disagreement.cell).toBeDefined();
    expect(ce.disagreement.ours).toBeDefined();
    expect(ce.disagreement.oracle).toBeDefined();

    // Log for manual inspection
    console.log('\nTC-PROVE-06 Counterexample:', JSON.stringify(ce, null, 2));
  }, 60000);
});

describe('TC-PROVE-DET: Deterministic scenario results', () => {
  it('produces identical JSON for same seed (twice)', () => {
    const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');
    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, 'GOLD-01-pricing.xlsx', bytes);
    const source = emit(ir);

    // Run proof twice with same seed
    const result1 = prove(workbook, analysis, ir, source, { scenarios: 100, seed: 42 });
    const result2 = prove(workbook, analysis, ir, source, { scenarios: 100, seed: 42 });

    // Convert to JSON and compare
    const json1 = JSON.stringify(result1, null, 2);
    const json2 = JSON.stringify(result2, null, 2);

    expect(json1).toBe(json2);
  });
});
