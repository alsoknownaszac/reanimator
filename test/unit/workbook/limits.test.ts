/**
 * TC-LIM-01: Formula length > 8,192 → 422 WORKBOOK_TOO_COMPLEX
 * TC-LIM-02: Nesting depth > 64 → 422 WORKBOOK_TOO_COMPLEX
 * TC-LIM-03: Formula cells > MAX_FORMULA_CELLS → 422 WORKBOOK_TOO_COMPLEX
 * TC-LIM-04: Sheets > MAX_SHEETS → 422 WORKBOOK_TOO_COMPLEX
 */
import { describe, it, expect } from 'vitest';
import { checkWorkbookLimits } from '../../../src/domain/workbook/limits.js';
import type { Workbook, Cell } from '../../../src/domain/workbook/types.js';

describe('TC-LIM: Workbook complexity limits', () => {
  it('TC-LIM-01: Accepts formula length = 8,192 (at limit)', () => {
    const formula = '=' + 'A'.repeat(8191); // 8,192 total (including '=')
    const workbook: Workbook = {
      sheets: new Map([
        [
          'Sheet1',
          {
            name: 'Sheet1',
            cells: new Map<string, Cell>([
              [
                'A1',
                {
                  address: 'A1',
                  value: 1,
                  formula,
                  formulaR1C1: null,
                },
              ],
            ]),
          },
        ],
      ]),
    };

    const violation = checkWorkbookLimits(workbook, {
      maxFormulaLength: 8192,
      maxNestingDepth: 64,
      maxFormulaCells: 20000,
      maxSheets: 100,
    });

    expect(violation).toBeNull();
  });

  it('TC-LIM-01: Rejects formula length > 8,192', () => {
    const formula = '=' + 'A'.repeat(8192); // 8,193 total
    const workbook: Workbook = {
      sheets: new Map([
        [
          'Sheet1',
          {
            name: 'Sheet1',
            cells: new Map<string, Cell>([
              [
                'A1',
                {
                  address: 'A1',
                  value: 1,
                  formula,
                  formulaR1C1: null,
                },
              ],
            ]),
          },
        ],
      ]),
    };

    const violation = checkWorkbookLimits(workbook, {
      maxFormulaLength: 8192,
      maxNestingDepth: 64,
      maxFormulaCells: 20000,
      maxSheets: 100,
    });

    expect(violation).not.toBeNull();
    expect(violation?.limit).toBe('FORMULA_LENGTH');
    expect(violation?.message).toContain('8,193');
    expect(violation?.message).toContain('8,192');
  });

  it('TC-LIM-02: Accepts nesting depth = 64 (at limit)', () => {
    const formula = '=' + '('.repeat(64) + '1' + ')'.repeat(64);
    const workbook: Workbook = {
      sheets: new Map([
        [
          'Sheet1',
          {
            name: 'Sheet1',
            cells: new Map<string, Cell>([
              [
                'A1',
                {
                  address: 'A1',
                  value: 1,
                  formula,
                  formulaR1C1: null,
                },
              ],
            ]),
          },
        ],
      ]),
    };

    const violation = checkWorkbookLimits(workbook, {
      maxFormulaLength: 8192,
      maxNestingDepth: 64,
      maxFormulaCells: 20000,
      maxSheets: 100,
    });

    expect(violation).toBeNull();
  });

  it('TC-LIM-02: Rejects nesting depth > 64', () => {
    const formula = '=' + '('.repeat(65) + '1' + ')'.repeat(65);
    const workbook: Workbook = {
      sheets: new Map([
        [
          'Sheet1',
          {
            name: 'Sheet1',
            cells: new Map<string, Cell>([
              [
                'A1',
                {
                  address: 'A1',
                  value: 1,
                  formula,
                  formulaR1C1: null,
                },
              ],
            ]),
          },
        ],
      ]),
    };

    const violation = checkWorkbookLimits(workbook, {
      maxFormulaLength: 8192,
      maxNestingDepth: 64,
      maxFormulaCells: 20000,
      maxSheets: 100,
    });

    expect(violation).not.toBeNull();
    expect(violation?.limit).toBe('NESTING_DEPTH');
    expect(violation?.message).toContain('65');
    expect(violation?.message).toContain('64');
  });

  it('TC-LIM-03: Accepts formula cells = 20,000 (at limit)', () => {
    const cells = new Map<string, Cell>();
    for (let i = 1; i <= 20000; i++) {
      cells.set(`A${i}`, {
        address: `A${i}`,
        value: 1,
        formula: '=1+1',
        formulaR1C1: null,
      });
    }

    const workbook: Workbook = {
      sheets: new Map([
        [
          'Sheet1',
          {
            name: 'Sheet1',
            cells,
          },
        ],
      ]),
    };

    const violation = checkWorkbookLimits(workbook, {
      maxFormulaLength: 8192,
      maxNestingDepth: 64,
      maxFormulaCells: 20000,
      maxSheets: 100,
    });

    expect(violation).toBeNull();
  });

  it('TC-LIM-03: Rejects formula cells > 20,000', () => {
    const cells = new Map<string, Cell>();
    for (let i = 1; i <= 20001; i++) {
      cells.set(`A${i}`, {
        address: `A${i}`,
        value: 1,
        formula: '=1+1',
        formulaR1C1: null,
      });
    }

    const workbook: Workbook = {
      sheets: new Map([
        [
          'Sheet1',
          {
            name: 'Sheet1',
            cells,
          },
        ],
      ]),
    };

    const violation = checkWorkbookLimits(workbook, {
      maxFormulaLength: 8192,
      maxNestingDepth: 64,
      maxFormulaCells: 20000,
      maxSheets: 100,
    });

    expect(violation).not.toBeNull();
    expect(violation?.limit).toBe('FORMULA_CELLS');
    expect(violation?.message).toContain('20,001');
    expect(violation?.message).toContain('20,000');
  });

  it('TC-LIM-04: Accepts sheets = 100 (at limit)', () => {
    const sheets = new Map();
    for (let i = 1; i <= 100; i++) {
      sheets.set(`Sheet${i}`, {
        name: `Sheet${i}`,
        cells: new Map(),
      });
    }

    const workbook: Workbook = {
      sheets,
    };

    const violation = checkWorkbookLimits(workbook, {
      maxFormulaLength: 8192,
      maxNestingDepth: 64,
      maxFormulaCells: 20000,
      maxSheets: 100,
    });

    expect(violation).toBeNull();
  });

  it('TC-LIM-04: Rejects sheets > 100', () => {
    const sheets = new Map();
    for (let i = 1; i <= 101; i++) {
      sheets.set(`Sheet${i}`, {
        name: `Sheet${i}`,
        cells: new Map(),
      });
    }

    const workbook: Workbook = {
      sheets,
    };

    const violation = checkWorkbookLimits(workbook, {
      maxFormulaLength: 8192,
      maxNestingDepth: 64,
      maxFormulaCells: 20000,
      maxSheets: 100,
    });

    expect(violation).not.toBeNull();
    expect(violation?.limit).toBe('SHEETS');
    expect(violation?.message).toContain('101');
    expect(violation?.message).toContain('100');
  });
});
