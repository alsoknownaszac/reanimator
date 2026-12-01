import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

/**
 * PROP-EQUIV-01 (P0): Value comparison properties
 * Requirement: R3 - Comparison must handle numeric tolerance, NaN, Infinity, errors, dates correctly
 */
describe('PROP-EQUIV-01 (P0): Value comparison properties', () => {
  it('should match values within relative tolerance 1e-9', { timeout: 120_000 }, async () => {
    const { compareValues } = await import('../../spike/lib/compare.js');

    // Test explicit cases that should match (relative diff < 1e-9)
    expect(compareValues(1.0, 1.0 + 0.5e-9, 'n')).toBe('match'); // 5e-10 relative
    expect(compareValues(1000.0, 1000.0 + 0.5e-6, 'n')).toBe('match'); // 5e-10 relative
    expect(compareValues(1e6, 1e6 + 0.5e-3, 'n')).toBe('match'); // 5e-10 relative
    expect(compareValues(3.14159, 3.14159 + 1e-9, 'n')).toBe('match'); // ~3e-10 relative
  });

  it('should mismatch values outside relative tolerance', { timeout: 120_000 }, async () => {
    const { compareValues } = await import('../../spike/lib/compare.js');

    // Test explicit cases that should mismatch
    // Relative difference > 1e-9
    expect(compareValues(1.0, 1.0 + 2e-9, 'n')).toBe('mismatch');
    expect(compareValues(1000.0, 1000.0 + 0.002, 'n')).toBe('mismatch'); // 2e-6 relative
    expect(compareValues(1e6, 1e6 + 2, 'n')).toBe('mismatch'); // 2e-6 relative
  });

  it('should match near-zero values within absolute tolerance', { timeout: 120_000 }, async () => {
    const { compareValues } = await import('../../spike/lib/compare.js');

    // Values near zero should use absolute tolerance
    expect(compareValues(0, 0.5e-12, 'n')).toBe('match');
    expect(compareValues(1e-13, 1e-13 + 0.3e-12, 'n')).toBe('match');
    expect(compareValues(-1e-13, -1e-13 - 0.3e-12, 'n')).toBe('match');

    // Just outside absolute tolerance should mismatch
    expect(compareValues(0, 2e-12, 'n')).toBe('mismatch');
  });

  it('should handle NaN correctly', { timeout: 120_000 }, async () => {
    const { compareValues } = await import('../../spike/lib/compare.js');

    // NaN === NaN should match
    expect(compareValues(NaN, NaN, 'e')).toBe('match');

    // NaN vs number should mismatch
    expect(compareValues(NaN, 5, 'e')).toBe('mismatch');
    expect(compareValues(5, NaN, 'e')).toBe('mismatch');
  });

  it('should handle Infinity correctly', { timeout: 120_000 }, async () => {
    const { compareValues } = await import('../../spike/lib/compare.js');

    // Infinity === Infinity should match
    expect(compareValues(Infinity, Infinity, 'n')).toBe('match');
    expect(compareValues(-Infinity, -Infinity, 'n')).toBe('match');

    // Different infinities should mismatch
    expect(compareValues(Infinity, -Infinity, 'n')).toBe('mismatch');

    // Infinity vs number should mismatch
    expect(compareValues(Infinity, 1e308, 'n')).toBe('mismatch');
  });

  it('should handle Excel error values correctly', { timeout: 120_000 }, async () => {
    const { compareValues } = await import('../../spike/lib/compare.js');

    // Same error should match
    expect(compareValues('#DIV/0!', '#DIV/0!', 'e')).toBe('match');
    expect(compareValues('#VALUE!', '#VALUE!', 'e')).toBe('match');
    expect(compareValues('#N/A', '#N/A', 'e')).toBe('match');

    // Different errors should mismatch
    expect(compareValues('#DIV/0!', '#VALUE!', 'e')).toBe('mismatch');

    // Error vs number should mismatch
    expect(compareValues('#DIV/0!', 5, 'e')).toBe('mismatch');
  });

  it('should handle dates correctly', { timeout: 120_000 }, async () => {
    const { compareValues } = await import('../../spike/lib/compare.js');

    // Excel stores dates as numbers (days since 1900-01-01)
    const date1 = 44562; // 2022-01-01
    const date2 = 44562.0; // Same date

    expect(compareValues(date1, date2, 'n')).toBe('match');
  });
});
