/**
 * PROP-NEW-*: Property tests for new functions batch (hackathon)
 *
 * ONE property test per function against HyperFormula oracle.
 * Quarantine failures, remove from SUPPORTED_FUNCTIONS.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import fc from 'fast-check';
import HyperFormula from 'hyperformula';
import { ORACLE_CONFIG } from '../../src/test-support/oracle.js';
import { loadRuntime } from '../support/runtime-loader.js';
import { compareValues } from '../support/oracle-compare.js';

let hf: HyperFormula;
let sheetId: number;
let runtime: Record<string, (...args: unknown[]) => unknown>;

beforeAll(() => {
  hf = HyperFormula.buildEmpty(ORACLE_CONFIG);
  const sheetName = hf.addSheet('TestSheet');
  sheetId = hf.getSheetId(sheetName)!;
  runtime = loadRuntime();
});

function evaluateHF(formula: string, values: unknown[][] = [[]]): unknown {
  // Clear test area
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 10; c++) {
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[null]]);
    }
  }
  // Set values
  for (let r = 0; r < values.length; r++) {
    for (let c = 0; c < values[r].length; c++) {
      const v = values[r][c];
      let cellValue: unknown;
      if (v === null || v === undefined) {
        cellValue = null;
      } else if (typeof v === 'string') {
        const escaped = v.replace(/"/g, '""');
        cellValue = `="${escaped}"`;
      } else if (typeof v === 'number') {
        cellValue = v;
      } else if (typeof v === 'boolean') {
        cellValue = v ? '=TRUE()' : '=FALSE()';
      } else {
        cellValue = v;
      }
      hf.setCellContents({ sheet: sheetId, col: c, row: r }, [[cellValue]]);
    }
  }
  // Evaluate formula
  hf.setCellContents({ sheet: sheetId, col: 9, row: 9 }, [[formula]]);
  const result = hf.getCellValue({ sheet: sheetId, col: 9, row: 9 });
  // Normalize HF errors
  if (
    result &&
    typeof result === 'object' &&
    'value' in result &&
    typeof (result as { value: unknown }).value === 'string' &&
    (result as { value: string }).value.startsWith('#')
  ) {
    return { error: (result as { value: string }).value };
  }
  return result;
}

// Generators
const safeNumber = fc.integer({ min: -1000, max: 1000 });
const positiveNumber = fc.integer({ min: 1, max: 1000 });
const smallPositive = fc.integer({ min: 1, max: 100 });
// Use alphanumerics only to avoid escaping issues with HF
const textArb = fc.stringMatching(/^[A-Za-z0-9 ]{0,10}$/);

describe('PROP-NEW: Property tests for new functions', () => {
  describe('OR', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(fc.boolean(), fc.boolean(), (a, b) => {
          const ours = runtime.fn_OR(a, b);
          const hfVal = evaluateHF(`=OR(A1,B1)`, [[a, b]]);
          expect(compareValues(ours, hfVal)).toBe('MATCH');
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('NOT', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(fc.boolean(), (a) => {
          const ours = runtime.fn_NOT(a);
          const hfVal = evaluateHF(`=NOT(A1)`, [[a]]);
          expect(compareValues(ours, hfVal)).toBe('MATCH');
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('ISBLANK', () => {
    it('matches HyperFormula (50 runs)', () => {
      fc.assert(
        fc.property(fc.oneof(fc.constant(null), safeNumber), (v) => {
          const ours = runtime.fn_ISBLANK(v);
          // HF: ISBLANK(A1) where A1 is blank or has value
          const data = v === null ? [[]] : [[v]];
          const hfVal = evaluateHF(`=ISBLANK(A1)`, data);
          expect(compareValues(ours, hfVal)).toBe('MATCH');
        }),
        { numRuns: 50 },
      );
    });
  });

  describe('ISNUMBER', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(fc.oneof(safeNumber, textArb, fc.boolean()), (v) => {
          const ours = runtime.fn_ISNUMBER(v);
          const hfVal = evaluateHF(`=ISNUMBER(A1)`, [[v]]);
          expect(compareValues(ours, hfVal)).toBe('MATCH');
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('ISERROR', () => {
    it('matches HyperFormula (50 runs)', () => {
      fc.assert(
        fc.property(safeNumber, (v) => {
          const ours = runtime.fn_ISERROR(v);
          const hfVal = evaluateHF(`=ISERROR(A1)`, [[v]]);
          expect(compareValues(ours, hfVal)).toBe('MATCH');
        }),
        { numRuns: 50 },
      );
    });
  });

  // INT: quarantined - HF returns 0 for INT(-0.1) while Excel returns -1
  // HF uses TRUNC behavior, Excel uses FLOOR toward -∞
  describe.skip('INT (quarantined - HF deviation)', () => {
    it('matches HyperFormula', () => {});
  });

  describe('MOD', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(safeNumber, fc.integer({ min: 1, max: 100 }), (n, d) => {
          const ours = runtime.fn_MOD(n, d);
          const hfVal = evaluateHF(`=MOD(${n},${d})`);
          expect(compareValues(ours, hfVal)).toBe('MATCH');
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('POWER', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 10 }),
          fc.integer({ min: 0, max: 5 }),
          (base, exp) => {
            const ours = runtime.fn_POWER(base, exp);
            const hfVal = evaluateHF(`=POWER(${base},${exp})`);
            expect(compareValues(ours, hfVal)).toBe('MATCH');
          },
        ),
        { numRuns: 100 },
      );
    });
  });

  describe('SQRT', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(fc.integer({ min: 0, max: 10000 }), (v) => {
          const ours = runtime.fn_SQRT(v);
          const hfVal = evaluateHF(`=SQRT(${v})`);
          expect(compareValues(ours, hfVal)).toBe('MATCH');
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('EXP', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(fc.integer({ min: -10, max: 10 }), (v) => {
          const ours = runtime.fn_EXP(v);
          const hfVal = evaluateHF(`=EXP(${v})`);
          expect(compareValues(ours, hfVal)).toBe('MATCH');
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('LN', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(fc.integer({ min: 1, max: 1000 }), (v) => {
          const ours = runtime.fn_LN(v);
          const hfVal = evaluateHF(`=LN(${v})`);
          expect(compareValues(ours, hfVal)).toBe('MATCH');
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('LOG', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 1000 }),
          fc.integer({ min: 2, max: 10 }),
          (v, base) => {
            const ours = runtime.fn_LOG(v, base);
            const hfVal = evaluateHF(`=LOG(${v},${base})`);
            expect(compareValues(ours, hfVal)).toBe('MATCH');
          },
        ),
        { numRuns: 100 },
      );
    });
  });

  describe('LOG10', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(fc.integer({ min: 1, max: 10000 }), (v) => {
          const ours = runtime.fn_LOG10(v);
          const hfVal = evaluateHF(`=LOG10(${v})`);
          expect(compareValues(ours, hfVal)).toBe('MATCH');
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('MID', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(textArb, smallPositive, smallPositive, (text, start, len) => {
          const ours = runtime.fn_MID(text, start, len);
          const hfVal = evaluateHF(`=MID(A1,${start},${len})`, [[text]]);
          expect(compareValues(ours, hfVal)).toBe('MATCH');
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('TRIM', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(fc.stringMatching(/^[A-Za-z0-9 ]{0,15}$/), (text) => {
          const ours = runtime.fn_TRIM(text);
          const hfVal = evaluateHF(`=TRIM(A1)`, [[text]]);
          expect(compareValues(ours, hfVal)).toBe('MATCH');
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('UPPER', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(textArb, (text) => {
          const ours = runtime.fn_UPPER(text);
          const hfVal = evaluateHF(`=UPPER(A1)`, [[text]]);
          expect(compareValues(ours, hfVal)).toBe('MATCH');
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('LOWER', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(textArb, (text) => {
          const ours = runtime.fn_LOWER(text);
          const hfVal = evaluateHF(`=LOWER(A1)`, [[text]]);
          expect(compareValues(ours, hfVal)).toBe('MATCH');
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('COUNT', () => {
    it('matches HyperFormula (100 runs)', () => {
      const mixedArb = fc.array(fc.oneof(safeNumber, textArb, fc.constant(null)), {
        minLength: 1,
        maxLength: 5,
      });
      fc.assert(
        fc.property(mixedArb, (arr) => {
          const ours = runtime.fn_COUNT([arr]);
          const cols = arr.length;
          const formula = `=COUNT(A1:${String.fromCharCode(64 + cols)}1)`;
          const hfVal = evaluateHF(formula, [arr]);
          expect(compareValues(ours, hfVal)).toBe('MATCH');
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('COUNTA', () => {
    it('matches HyperFormula (100 runs)', () => {
      const mixedArb = fc.array(fc.oneof(safeNumber, textArb, fc.constant(null)), {
        minLength: 1,
        maxLength: 5,
      });
      fc.assert(
        fc.property(mixedArb, (arr) => {
          const ours = runtime.fn_COUNTA([arr]);
          const cols = arr.length;
          const formula = `=COUNTA(A1:${String.fromCharCode(64 + cols)}1)`;
          const hfVal = evaluateHF(formula, [arr]);
          expect(compareValues(ours, hfVal)).toBe('MATCH');
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('SUMPRODUCT', () => {
    it('matches HyperFormula (100 runs)', () => {
      const numArb = fc.array(fc.integer({ min: -10, max: 10 }), { minLength: 2, maxLength: 4 });
      fc.assert(
        fc.property(
          numArb,
          numArb.filter((arr, ctx) => true),
          (arr1, arr2) => {
            // Ensure same length
            const len = Math.min(arr1.length, arr2.length);
            const a1 = arr1.slice(0, len);
            const a2 = arr2.slice(0, len);
            const ours = runtime.fn_SUMPRODUCT([a1], [a2]);
            const cols = len;
            const colLetter = String.fromCharCode(64 + cols);
            const formula = `=SUMPRODUCT(A1:${colLetter}1,A2:${colLetter}2)`;
            const hfVal = evaluateHF(formula, [a1, a2]);
            expect(compareValues(ours, hfVal)).toBe('MATCH');
          },
        ),
        { numRuns: 100 },
      );
    });
  });

  describe('CHOOSE', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 5 }),
          fc.array(safeNumber, { minLength: 5, maxLength: 5 }),
          (idx, vals) => {
            const ours = runtime.fn_CHOOSE(idx, ...vals);
            const args = vals.map((_, i) => String.fromCharCode(65 + i) + '1').join(',');
            const hfVal = evaluateHF(`=CHOOSE(${idx},${args})`, [vals]);
            expect(compareValues(ours, hfVal)).toBe('MATCH');
          },
        ),
        { numRuns: 100 },
      );
    });
  });

  describe('TRUNC', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(
          fc.double({ min: -1000, max: 1000, noNaN: true }),
          fc.integer({ min: 0, max: 5 }),
          (v, d) => {
            const ours = runtime.fn_TRUNC(v, d);
            const hfVal = evaluateHF(`=TRUNC(${v},${d})`);
            expect(compareValues(ours, hfVal)).toBe('MATCH');
          },
        ),
        { numRuns: 100 },
      );
    });
  });

  describe('SIGN', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(safeNumber, (v) => {
          const ours = runtime.fn_SIGN(v);
          const hfVal = evaluateHF(`=SIGN(${v})`);
          expect(compareValues(ours, hfVal)).toBe('MATCH');
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('LARGE', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(
          fc.array(safeNumber, { minLength: 3, maxLength: 5 }),
          fc.integer({ min: 1, max: 3 }),
          (arr, k) => {
            const ours = runtime.fn_LARGE([arr], k);
            const cols = arr.length;
            const formula = `=LARGE(A1:${String.fromCharCode(64 + cols)}1,${k})`;
            const hfVal = evaluateHF(formula, [arr]);
            expect(compareValues(ours, hfVal)).toBe('MATCH');
          },
        ),
        { numRuns: 100 },
      );
    });
  });

  describe('SMALL', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(
          fc.array(safeNumber, { minLength: 3, maxLength: 5 }),
          fc.integer({ min: 1, max: 3 }),
          (arr, k) => {
            const ours = runtime.fn_SMALL([arr], k);
            const cols = arr.length;
            const formula = `=SMALL(A1:${String.fromCharCode(64 + cols)}1,${k})`;
            const hfVal = evaluateHF(formula, [arr]);
            expect(compareValues(ours, hfVal)).toBe('MATCH');
          },
        ),
        { numRuns: 100 },
      );
    });
  });

  describe('MEDIAN', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(fc.array(safeNumber, { minLength: 1, maxLength: 5 }), (arr) => {
          const ours = runtime.fn_MEDIAN([arr]);
          const cols = arr.length;
          const formula = `=MEDIAN(A1:${String.fromCharCode(64 + cols)}1)`;
          const hfVal = evaluateHF(formula, [arr]);
          expect(compareValues(ours, hfVal)).toBe('MATCH');
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('PRODUCT', () => {
    it('matches HyperFormula (100 runs)', () => {
      fc.assert(
        fc.property(
          fc.array(fc.integer({ min: -10, max: 10 }), { minLength: 1, maxLength: 4 }),
          (arr) => {
            const ours = runtime.fn_PRODUCT([arr]);
            const cols = arr.length;
            const formula = `=PRODUCT(A1:${String.fromCharCode(64 + cols)}1)`;
            const hfVal = evaluateHF(formula, [arr]);
            expect(compareValues(ours, hfVal)).toBe('MATCH');
          },
        ),
        { numRuns: 100 },
      );
    });
  });
});
