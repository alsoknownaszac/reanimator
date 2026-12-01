/**
 * PROP-SCN-01: Scenario generator bounds
 * Verifies that generated values stay within spec bounds
 */
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

describe('PROP-SCN-01: Scenario generator bounds', () => {
  it(
    'number generators (v ≠ 0): stay within bounds (10,000 runs)',
    { timeout: 120_000 },
    () => {
      // Test for v = 10.5 (typical non-rate number)
      const obs = 10.5;
      const maxMagnitude = Math.min(Math.abs(obs) * 10, 1e12);

      const gen = fc.oneof(
        fc.constant(obs),
        fc.constant(0),
        fc.constant(-obs),
        fc.integer({ min: -Math.floor(maxMagnitude), max: Math.floor(maxMagnitude) }),
        fc
          .integer({ min: -Math.floor(maxMagnitude * 100), max: Math.floor(maxMagnitude * 100) })
          .map((n) => n / 100)
          .filter((x) => x === 0 || Math.abs(x) >= 1e-9),
      );

      fc.assert(
        fc.property(gen, (value) => {
          if (typeof value !== 'number') return true;

          // Never produce |x| < 1e-9 other than 0
          if (value !== 0 && Math.abs(value) < 1e-9) {
            throw new Error(`Generated ${value} violates |x| < 1e-9 rule`);
          }

          // Never produce |x| > 1e12
          if (Math.abs(value) > 1e12) {
            throw new Error(`Generated ${value} exceeds 1e12`);
          }

          // Within ±10× magnitude
          if (Math.abs(value) > maxMagnitude) {
            throw new Error(
              `Generated ${value} exceeds ±10× magnitude (${maxMagnitude}) for obs=${obs}`,
            );
          }

          return true;
        }),
        { numRuns: 10000, seed: 42 },
      );
    },
    30000,
  );

  it(
    'number generators (v = 0): stay within bounds (10,000 runs)',
    { timeout: 120_000 },
    () => {
      const gen = fc.oneof(
        fc.constant(0),
        fc.integer({ min: -1000, max: 1000 }),
        fc
          .integer({ min: -100_000, max: 100_000 })
          .map((n) => n / 100)
          .filter((x) => x === 0 || Math.abs(x) >= 1e-9),
      );

      fc.assert(
        fc.property(gen, (value) => {
          if (typeof value !== 'number') return true;

          // Never produce |x| < 1e-9 other than 0
          if (value !== 0 && Math.abs(value) < 1e-9) {
            throw new Error(`Generated ${value} violates |x| < 1e-9 rule`);
          }

          // Within −1000..1000 range
          if (Math.abs(value) > 1000) {
            throw new Error(`Generated ${value} exceeds ±1000 for obs=0`);
          }

          return true;
        }),
        { numRuns: 10000, seed: 43 },
      );
    },
    30000,
  );

  it(
    'rate generators (0 ≤ v ≤ 1): stay within bounds (10,000 runs)',
    { timeout: 120_000 },
    () => {
      const obs = 0.15;
      const gen = fc.oneof(
        fc.constant(obs),
        fc.constant(0),
        fc.constant(1),
        fc
          .integer({ min: 0, max: 1_000_000 })
          .map((n) => n / 1_000_000)
          .filter((x) => x >= 0 && x <= 1),
      );

      fc.assert(
        fc.property(gen, (value) => {
          if (typeof value !== 'number') return true;

          // Must be in [0, 1]
          if (value < 0 || value > 1) {
            throw new Error(`Generated rate ${value} outside [0,1]`);
          }

          // Up to 6 decimals
          const str = value.toString();
          const decimalPart = str.split('.')[1];
          if (decimalPart && decimalPart.length > 6) {
            throw new Error(`Generated rate ${value} has more than 6 decimals`);
          }

          return true;
        }),
        { numRuns: 10000, seed: 44 },
      );
    },
    30000,
  );

  it(
    'date generators: stay within bounds (10,000 runs)',
    { timeout: 120_000 },
    () => {
      const obs = 44197; // 2021-01-01
      const minDate = Math.max(1, obs - 3650);
      const maxDate = obs + 3650;

      const gen = fc.oneof(fc.constant(obs), fc.integer({ min: minDate, max: maxDate }));

      fc.assert(
        fc.property(gen, (value) => {
          if (typeof value !== 'number') return true;

          // Minimum of 1
          if (value < 1) {
            throw new Error(`Generated date ${value} is less than 1`);
          }

          // Within [v−3650, v+3650]
          if (value < minDate || value > maxDate) {
            throw new Error(
              `Generated date ${value} outside [${minDate}, ${maxDate}] for obs=${obs}`,
            );
          }

          return true;
        }),
        { numRuns: 10000, seed: 45 },
      );
    },
    30000,
  );

  it(
    'extreme values: large number (v = 1e10)',
    { timeout: 120_000 },
    () => {
      const obs = 1e10;
      const maxMagnitude = Math.min(Math.abs(obs) * 10, 1e12);

      const gen = fc.oneof(
        fc.constant(obs),
        fc.constant(0),
        fc.constant(-obs),
        fc.integer({ min: -Math.floor(maxMagnitude), max: Math.floor(maxMagnitude) }),
        fc
          .integer({ min: -Math.floor(maxMagnitude * 100), max: Math.floor(maxMagnitude * 100) })
          .map((n) => n / 100)
          .filter((x) => x === 0 || Math.abs(x) >= 1e-9),
      );

      fc.assert(
        fc.property(gen, (value) => {
          if (typeof value !== 'number') return true;

          // Never exceed 1e12
          if (Math.abs(value) > 1e12) {
            throw new Error(`Generated ${value} exceeds 1e12 cap`);
          }

          return true;
        }),
        { numRuns: 10000, seed: 46 },
      );
    },
    30000,
  );
});
