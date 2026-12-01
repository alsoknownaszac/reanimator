/**
 * TC-PROVE-04: Proof must check the exact source it is given
 *
 * Verifies that prove() actually uses the source argument by mutating
 * a specific call site and confirming the mismatch is detected.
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

describe('TC-PROVE-04: Source mutation detection', () => {
  it('detects mismatch when Invoice!C2 operator is mutated', () => {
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

    console.log('\nTC-PROVE-04: Mutation detected');
    console.log(`  Mutated: op_multiply → op_add in Invoice!C2`);
    console.log(`  Mismatches detected: ${result.breakdown.mismatched}`);
    console.log(`  Invoice!C2 mismatch:`, invoice_C2_mismatch);
  });
});
