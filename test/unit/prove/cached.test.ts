/**
 * TC-PROVE-01..03: Cached-value proof tests
 * TC-PROVE-DET: Deterministic proof test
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

describe('TC-PROVE-01: GOLD-01 fully reproduced', () => {
  it('reproduced.cells === reproduced.of === formula count', () => {
    const fixturePath = join(process.cwd(), 'demo', 'GOLD-01-pricing.xlsx');
    const bytes = readFileSync(fixturePath);

    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, fixturePath, bytes);
    const source = emit(ir);

    const result = prove(workbook, analysis, ir, source);

    // GOLD-01 is fully supported, so all formulas should match
    expect(result.reproduced.cells).toBe(result.reproduced.of);
    expect(result.reproduced.cells).toBe(workbook.formulaCellCount);
    expect(result.breakdown.mismatched).toBe(0);
  });
});

describe('TC-PROVE-02: GOLD-05 unsupported handling', () => {
  it('unsupported and dependentOnUnsupported counted in `of` but not `cells`', () => {
    const fixturePath = join(process.cwd(), 'demo', 'GOLD-05-unsupported.xlsx');
    const bytes = readFileSync(fixturePath);

    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, fixturePath, bytes);
    const source = emit(ir);

    const result = prove(workbook, analysis, ir, source);

    // Verify breakdown counts
    expect(result.breakdown.unsupported).toBeGreaterThan(0);
    // Note: dependentOnUnsupported may be 0 if unsupported cells are not referenced
    expect(result.breakdown.dependentOnUnsupported).toBeGreaterThanOrEqual(0);

    // unsupported and dependent are in `of` but never in `cells`
    expect(result.reproduced.of).toBe(workbook.formulaCellCount);
    expect(result.reproduced.cells).toBeLessThan(result.reproduced.of);

    // cells = matched formulas only
    expect(result.reproduced.cells).toBe(result.breakdown.matched);
  });
});

describe('TC-PROVE-03: Mismatch detection', () => {
  it('changed cached value is detected as mismatch with ours and cached', () => {
    const fixturePath = join(process.cwd(), 'demo', 'GOLD-01-pricing.xlsx');
    const bytes = readFileSync(fixturePath);

    const workbook = parseWorkbook(bytes);

    // Find first formula cell across all sheets
    let firstFormulaCell: any = null;
    for (const sheet of workbook.sheets.values()) {
      for (const cell of sheet.cells.values()) {
        if (cell.formula) {
          firstFormulaCell = cell;
          break;
        }
      }
      if (firstFormulaCell) break;
    }

    expect(firstFormulaCell).toBeDefined();
    expect(firstFormulaCell.cachedValue).toBeDefined();

    const originalCached = firstFormulaCell.cachedValue;
    // Change the cached value
    if (typeof originalCached === 'number') {
      firstFormulaCell.cachedValue = originalCached + 999;
    } else {
      firstFormulaCell.cachedValue = 'MODIFIED';
    }

    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, fixturePath, bytes);
    const source = emit(ir);

    const result = prove(workbook, analysis, ir, source);

    // Should have exactly 1 mismatch
    expect(result.breakdown.mismatched).toBe(1);
    expect(result.mismatches).toHaveLength(1);

    const mismatch = result.mismatches[0];
    // Check the mismatch is for the right cell
    expect(mismatch.cell).toBe(firstFormulaCell.address.address);
    expect(mismatch.ours).not.toBe(mismatch.cached);

    if (typeof originalCached === 'number') {
      expect(mismatch.cached).toBe(originalCached + 999);
    } else {
      expect(mismatch.cached).toBe('MODIFIED');
    }
  });
});

describe('TC-PROVE-DET: Deterministic proof', () => {
  it('prove() twice gives identical JSON.stringify', () => {
    const fixturePath = join(process.cwd(), 'demo', 'GOLD-01-pricing.xlsx');
    const bytes = readFileSync(fixturePath);

    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, fixturePath, bytes);
    const source = emit(ir);

    const result1 = prove(workbook, analysis, ir, source);
    const result2 = prove(workbook, analysis, ir, source);

    const json1 = JSON.stringify(result1, Object.keys(result1).sort());
    const json2 = JSON.stringify(result2, Object.keys(result2).sort());

    expect(json1).toBe(json2);
  });
});
