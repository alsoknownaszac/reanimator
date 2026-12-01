import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';

/**
 * PROP-CENSUS-01 (P0): Cumulative percentage properties
 * Requirement: R2 - Cumulative % must be monotonic and never exceed 100%
 */
describe('PROP-CENSUS-01 (P0): Cumulative % properties', () => {
  it('cumulative % should be monotonic and <= 100%', { timeout: 120_000 }, async () => {
    // Import the cumulative % computation logic
    const { computeCumulativePercent } = await import('../../spike/lib/census-lib.js');

    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            name: fc.string({ minLength: 1, maxLength: 20 }),
            cells: fc.integer({ min: 1, max: 10000 }),
          }),
          { minLength: 1, maxLength: 50 },
        ),
        (functionsInput) => {
          const result = computeCumulativePercent(functionsInput);

          // Property 1: Cumulative % is monotonically increasing
          for (let i = 1; i < result.functions.length; i++) {
            const curr = result.functions[i];
            const prev = result.functions[i - 1];
            if (!curr || !prev) continue; // Should never happen
            expect(curr.cumulativePct).toBeGreaterThanOrEqual(prev.cumulativePct);
          }

          // Property 2: All cumulative % values are <= 100
          for (const entry of result.functions) {
            if (!entry) continue;
            expect(entry.cumulativePct).toBeLessThanOrEqual(100.0);
          }

          // Property 3: Last entry should be exactly 100% (or very close due to float)
          if (result.functions.length > 0) {
            const last = result.functions[result.functions.length - 1];
            if (last) {
              expect(last.cumulativePct).toBeCloseTo(100.0, 5);
            }
          }
        },
      ),
      {
        numRuns: 500,
        ...(process.env.FC_SEED ? { seed: parseInt(process.env.FC_SEED) } : {}),
      },
    );
  });
});
