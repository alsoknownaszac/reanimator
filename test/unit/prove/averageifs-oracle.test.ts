/**
 * TC-PROVE-AVERAGEIFS: Verify AVERAGEIFS is marked as "not independently checked"
 * since HyperFormula doesn't support it
 */
import { describe, it, expect } from 'vitest';
import { checkScenarios } from '../../../src/domain/prove/scenarios.js';
import type { Workbook } from '../../../src/domain/workbook/types.js';
import type { Analysis } from '../../../src/domain/graph/types.js';
import type { CodegenIR } from '../../../src/domain/codegen/types.js';

describe('TC-PROVE-AVERAGEIFS: Oracle unavailable handling', () => {
  it('marks AVERAGEIFS cells as not independently checked (oracle unavailable)', () => {
    // Simple workbook with one AVERAGEIFS formula
    const workbook: Workbook = {
      sheets: new Map([
        [
          'Sheet1',
          {
            cells: new Map([
              ['A1', { ref: 'A1', value: 10 }],
              ['A2', { ref: 'A2', value: 20 }],
              ['A3', { ref: 'A3', value: 30 }],
              ['B1', { ref: 'B1', value: 'A' }],
              ['B2', { ref: 'B2', value: 'B' }],
              ['B3', { ref: 'B3', value: 'A' }],
              ['C1', { ref: 'C1', formula: 'AVERAGEIFS($A$1:$A$3,$B$1:$B$3,"A")', value: 20 }],
            ]),
          },
        ],
      ]),
      metadata: { creator: 'test' },
      date1904: false,
    };

    const analysis: Analysis = {
      inputs: [
        { ref: 'Sheet1!A1', id: 'input_A1' },
        { ref: 'Sheet1!A2', id: 'input_A2' },
        { ref: 'Sheet1!A3', id: 'input_A3' },
        { ref: 'Sheet1!B1', id: 'input_B1' },
        { ref: 'Sheet1!B2', id: 'input_B2' },
        { ref: 'Sheet1!B3', id: 'input_B3' },
      ],
      outputs: [{ ref: 'Sheet1!C1', id: 'formula_C1' }],
      supported: [
        {
          ref: 'Sheet1!C1',
          id: 'formula_C1',
          ast: { type: 'FUNCTION', name: 'AVERAGEIFS' } as any,
        },
      ],
      unsupported: [],
      errors: [],
    };

    const ir: CodegenIR = {
      inputs: analysis.inputs,
      outputs: analysis.outputs,
      statements: [
        {
          id: 'formula_C1',
          ref: 'Sheet1!C1',
          expr: 'fn_AVERAGEIFS([[input_A1],[input_A2],[input_A3]], [[input_B1],[input_B2],[input_B3]], "A")',
        },
      ],
    };

    // Generated code that implements AVERAGEIFS correctly
    const source = `
      function fn_AVERAGEIFS(avgRange, criteriaRange, criteria) {
        let sum = 0;
        let count = 0;
        for (let i = 0; i < avgRange.length; i++) {
          if (criteriaRange[i][0] === criteria) {
            sum += avgRange[i][0];
            count++;
          }
        }
        return count > 0 ? sum / count : { error: '#DIV/0!' };
      }

      export function computeAll(inputs) {
        const formula_C1 = fn_AVERAGEIFS(
          [[inputs.input_A1],[inputs.input_A2],[inputs.input_A3]],
          [[inputs.input_B1],[inputs.input_B2],[inputs.input_B3]],
          "A"
        );
        return { formula_C1 };
      }
    `;

    // Run scenarios (HyperFormula will return #NAME? for AVERAGEIFS)
    const result = checkScenarios(workbook, analysis, ir, source, 10, 123456);

    // Verify that oracle marked these as unavailable
    expect(result.oracleUnavailable).toBeGreaterThan(0);
    expect(result.oracleUnavailable).toBe(result.cellsChecked); // ALL checks should be marked unavailable

    // Should not have counterexamples (since we're not comparing)
    expect(result.counterexamples.length).toBe(0);
  });
});
