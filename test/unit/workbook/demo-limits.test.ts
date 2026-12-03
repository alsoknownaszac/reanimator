/**
 * TC-LIM-01..03: the demo server's limits (what a small free machine can handle) are
 * production defaults, are checked before any heavy work, and say exactly what was exceeded.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { checkWorkbookLimits } from '../../../src/domain/workbook/limits.js';
import { loadEnv } from '../../../src/config/env.js';
import type { Workbook, Sheet, Cell } from '../../../src/domain/workbook/types.js';

function bookWith(filled: number, formulas: number): Workbook {
  const cells = new Map<string, Cell>();
  for (let i = 1; i <= filled; i++) {
    const addr = `A${i}`;
    cells.set(addr, {
      address: { sheet: 'S', col: 1, row: i, address: `S!${addr}` },
      valueType: 'number',
      value: i,
      ...(i <= formulas ? { formula: '1+1' } : {}),
    });
  }
  const sheet: Sheet = {
    name: 'S',
    usedRange: { startRow: 1, startCol: 1, endRow: filled, endCol: 1 },
    cells,
  };
  return {
    sheets: new Map([['S', sheet]]),
    definedNames: [],
    dateSystem: '1900',
    formulaCellCount: formulas,
  };
}

const limits = {
  maxFormulaLength: 8192,
  maxNestingDepth: 64,
  maxFormulaCells: 1000,
  maxSheets: 20,
  maxFilledCells: 10000,
};

describe('TC-LIM: demo server limits', () => {
  const saved = process.env.NODE_ENV;
  afterEach(() => {
    process.env.NODE_ENV = saved;
  });

  it('TC-LIM-01: more filled cells than allowed is refused with the numbers', () => {
    const v = checkWorkbookLimits(bookWith(12000, 10), limits);
    expect(v).toMatchObject({ limit: 'FILLED_CELLS', value: 12000, max: 10000 });
    expect(v?.message).toBe(
      'This workbook has 12,000 filled cells; this server handles up to 10,000.',
    );
    expect(checkWorkbookLimits(bookWith(9000, 10), limits)).toBeNull();
  });

  it('TC-LIM-02: production defaults fit a 512 MB server', () => {
    process.env.NODE_ENV = 'production';
    const env = loadEnv();
    expect({
      upload: env.MAX_UPLOAD_MB,
      formulas: env.MAX_FORMULA_CELLS,
      filled: env.MAX_FILLED_CELLS,
      sheets: env.MAX_SHEETS,
      scenarios: env.SCENARIOS_CAP,
    }).toEqual({ upload: 2, formulas: 1000, filled: 10000, sheets: 20, scenarios: 10 });
  });

  it('TC-LIM-03: elsewhere (self-hosted, tests) the limits stay generous', () => {
    process.env.NODE_ENV = 'development';
    const env = loadEnv();
    expect(env.MAX_UPLOAD_MB).toBe(10);
    expect(env.MAX_FILLED_CELLS).toBeGreaterThanOrEqual(500000);
  });
});
