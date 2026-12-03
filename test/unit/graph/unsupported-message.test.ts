/**
 * TC-UNSUPPORTED-MSG: Unsupported function message format
 */
import { describe, it, expect } from 'vitest';
import { buildGraph } from '../../../src/domain/graph/builder.js';
import type { Workbook, Sheet, Cell } from '../../../src/domain/workbook/types.js';

function makeWorkbook(formulas: Record<string, string>): Workbook {
  const cells = new Map<string, Cell>();
  for (const [addr, formula] of Object.entries(formulas)) {
    cells.set(addr, { formula, cachedValue: 0 });
  }
  const sheet: Sheet = { name: 'Sheet1', cells };
  return {
    sheets: new Map([['Sheet1', sheet]]),
    formulaCellCount: cells.size,
    namedRanges: new Map(),
  };
}

describe('TC-UNSUPPORTED-MSG: Unsupported function message format', () => {
  it('unsupported function message names the function without listing supported ones', () => {
    // Formula uses both SUM (supported) and WEEKDAY (not supported)
    // But message should only mention WEEKDAY
    const wb = makeWorkbook({
      A1: 'SUM(B1:B5)',
      A2: 'WEEKDAY(B1)',
      A3: 'SUM(A1:A2)+FAKEFUNCTION(D1)',
    });

    const graph = buildGraph(wb);

    // A1 uses SUM which is supported - should NOT be in unsupported
    expect(graph.unsupported.has('Sheet1!A1')).toBe(false);

    // A2 uses WEEKDAY which is not supported
    const a2Reason = graph.unsupported.get('Sheet1!A2');
    expect(a2Reason).toBeDefined();
    expect(a2Reason!.code).toBe('UNSUPPORTED_FUNCTION');
    expect(a2Reason!.message).toContain('WEEKDAY');
    expect(a2Reason!.message).not.toContain('SUM('); // Should not mention SUM
    expect(a2Reason!.message).toMatch(/uses WEEKDAY, which isn't supported yet/);

    // A3 uses SUM (supported) and FAKEFUNCTION (not supported)
    // Should only mention FAKEFUNCTION
    const a3Reason = graph.unsupported.get('Sheet1!A3');
    expect(a3Reason).toBeDefined();
    expect(a3Reason!.message).toContain('FAKEFUNCTION');
    expect(a3Reason!.message).not.toContain('SUM');
  });
});
