/**
 * PROP-MUT-01 (P1): Mutation test - demonstrates property tests catch bugs
 *
 * Verifies that property-based tests actually catch bugs by introducing
 * a deliberate mutation (fn_SUM returns sum + 1) and confirming it fails.
 */
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { loadRuntime, mutate } from '../support/runtime-loader.js';
import { HELPER_FUNCTIONS } from '../../src/domain/codegen/runtime.js';

const range2D = fc.array(
  fc.array(fc.integer({ min: 1, max: 100 }), { minLength: 1, maxLength: 3 }),
  { minLength: 1, maxLength: 3 },
);

describe('PROP-MUT-01: Mutation test - fn_SUM returns wrong value', () => {
  it('should FAIL when fn_SUM returns sum + 1', () => {
    // Mutate: fn_SUM returns result + 1
    const mutatedSource = mutate(HELPER_FUNCTIONS, 'return sum;', 'return sum + 1;');

    // Load mutated runtime
    const mutatedRuntime = loadRuntime(mutatedSource);

    // Try a simple case that should fail
    const result = mutatedRuntime.fn_SUM([[1, 2, 3]]);

    // Mutated version returns 7 (should be 6)
    expect(result).toBe(7); // RuntimeValue is just a number for simple cases

    // Property test would catch this
    let foundMismatch = false;
    try {
      fc.assert(
        fc.property(range2D, (range) => {
          const expected = range.flat().reduce((sum, n) => sum + n, 0);
          const actual = mutatedRuntime.fn_SUM(range);
          expect(actual).toBe(expected);
        }),
        { numRuns: 100, seed: 3000000001 },
      );
    } catch (error) {
      foundMismatch = true;
      console.log('  ✓ Mutation caught by property test');
    }

    expect(foundMismatch).toBe(true);
  });
});
