/**
 * TC-PROVE-TIMEOUT, TC-PROVE-NOGLOBALS, TC-PROVE-INJECT
 * Sandbox safety tests for runGenerated
 */
import { describe, it, expect } from 'vitest';
import { runGenerated } from '../../../src/domain/prove/load.js';

describe('TC-PROVE-TIMEOUT', () => {
  it('a module with infinite loop throws PROOF_TIMEOUT within 1.5s', () => {
    const source = `
      export interface Inputs {
        x: number;
      }
      export interface Outputs {
        y: number;
      }
      export function compute(inputs: Inputs): Outputs {
        while (true) {} // infinite loop
        return { y: inputs.x };
      }
    `;

    const start = Date.now();

    expect(() => {
      runGenerated(source, { x: 1 }, { timeoutMs: 200 });
    }).toThrow(/PROOF_TIMEOUT/);

    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(1500); // within 1.5s
  });
});

describe('TC-PROVE-NOGLOBALS', () => {
  it('compute() cannot access process, require, or globalThis.process', () => {
    const source = `
      export interface Inputs {
        x: number;
      }
      export interface Outputs {
        processType: string;
        requireType: string;
        globalProcessType: string;
      }
      export function compute(inputs: Inputs): Outputs {
        return {
          processType: typeof process,
          requireType: typeof require,
          globalProcessType: typeof (globalThis as any).process,
        };
      }
    `;

    const result = runGenerated(source, { x: 1 });

    expect(result.processType).toBe('undefined');
    expect(result.requireType).toBe('undefined');
    expect(result.globalProcessType).toBe('undefined');
  });
});

/**
 * TC-PROVE-INJECT: injection attempts in generated code are safe
 */
describe('TC-PROVE-INJECT', () => {
  it('string literals with dangerous characters are properly escaped', () => {
    // Simulate generated code that includes dangerous string literals
    // The emitter should JSON.stringify all string literals to escape special chars
    const dangerousStrings = [
      '${process.exit(1)}', // Template literal syntax
      '*/ throw new Error("x"); /*', // Comment-break attempt
      'a`b', // Backtick
      '"; process.exit(1); //', // String escape + injection
    ];

    for (const dangerous of dangerousStrings) {
      // Simulate what the emitter should produce: JSON.stringify for string literals
      const escaped = JSON.stringify(dangerous);

      // Build a compute function that returns this string literal
      const source = `
        export function compute() {
          return { result: ${escaped} };
        }
      `;

      // Should execute safely without throwing or exiting
      const outputs = runGenerated(source, {});

      expect(outputs.result).toBe(dangerous);
    }

    // Test that generated code can reference these values safely
    const source = `
      export function compute() {
        const val1 = ${JSON.stringify(dangerousStrings[0])};
        const val2 = ${JSON.stringify(dangerousStrings[1])};
        const val3 = ${JSON.stringify(dangerousStrings[2])};
        const val4 = ${JSON.stringify(dangerousStrings[3])};
        return { val1, val2, val3, val4 };
      }
    `;

    const outputs = runGenerated(source, {});
    expect(outputs.val1).toBe(dangerousStrings[0]);
    expect(outputs.val2).toBe(dangerousStrings[1]);
    expect(outputs.val3).toBe(dangerousStrings[2]);
    expect(outputs.val4).toBe(dangerousStrings[3]);

    // If we got here: no injection executed, strings were properly escaped
  });
});
