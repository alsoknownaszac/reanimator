/**
 * Tests for oracle-compare.ts strict comparison rules.
 *
 * Verifies the comparison REJECTS values that should not match,
 * and ACCEPTS values within floating-point tolerance.
 */
import { describe, it, expect } from 'vitest';
import { compareValues } from '../support/oracle-compare.js';

describe('oracle-compare: rejection tests', () => {
  it('rejects 5 vs 12 (integers differ by more than tolerance)', () => {
    expect(compareValues(5, 12)).toBe('mismatch');
  });

  it('rejects 3 vs 4 (small integers must be exact)', () => {
    expect(compareValues(3, 4)).toBe('mismatch');
  });

  it('rejects #DIV/0! vs #N/A (different error codes)', () => {
    expect(compareValues({ value: '#DIV/0!' }, { value: '#N/A' })).toBe('mismatch');
  });

  it('rejects error vs number (error vs 5)', () => {
    expect(compareValues({ value: '#DIV/0!' }, 5)).toBe('mismatch');
  });

  it('rejects number vs error (5 vs error)', () => {
    expect(compareValues(5, { value: '#N/A' })).toBe('mismatch');
  });

  it('rejects null vs number (null vs 5)', () => {
    expect(compareValues(null, 5)).toBe('mismatch');
  });

  it('rejects different case strings ("a" vs "A")', () => {
    // Strings are case-sensitive
    expect(compareValues('a', 'A')).toBe('mismatch');
  });

  it('rejects boolean vs number (TRUE vs 1)', () => {
    // Booleans and numbers are different types
    expect(compareValues(true, 1)).toBe('mismatch');
  });
});

describe('oracle-compare: acceptance tests', () => {
  it('accepts 0.1+0.2 vs 0.3 (floating-point tolerance)', () => {
    // Classic floating-point: 0.1 + 0.2 = 0.30000000000000004
    expect(compareValues(0.1 + 0.2, 0.3)).toBe('MATCH');
  });

  it('accepts exact number match', () => {
    expect(compareValues(42, 42)).toBe('MATCH');
  });

  it('accepts exact string match', () => {
    expect(compareValues('hello', 'hello')).toBe('MATCH');
  });

  it('accepts exact boolean match', () => {
    expect(compareValues(true, true)).toBe('MATCH');
    expect(compareValues(false, false)).toBe('MATCH');
  });

  it('accepts same error codes', () => {
    expect(compareValues({ value: '#DIV/0!' }, { value: '#DIV/0!' })).toBe('MATCH');
    expect(compareValues({ value: '#N/A' }, { value: '#N/A' })).toBe('MATCH');
  });

  it('accepts null vs null (blank equals blank)', () => {
    expect(compareValues(null, null)).toBe('MATCH');
    expect(compareValues(undefined, undefined)).toBe('MATCH');
    expect(compareValues(null, undefined)).toBe('MATCH');
  });

  it('accepts numbers within relative tolerance 1e-9', () => {
    const big = 1_000_000_000;
    const tolerance = big * 1e-9 * 0.5; // half the tolerance
    expect(compareValues(big, big + tolerance)).toBe('MATCH');
  });

  it('rejects numbers outside relative tolerance 1e-9', () => {
    const big = 1_000_000_000;
    const tolerance = big * 1e-9 * 2; // double the tolerance
    expect(compareValues(big, big + tolerance)).toBe('mismatch');
  });

  it('accepts very small numbers within absolute tolerance 1e-12', () => {
    expect(compareValues(1e-13, 2e-13)).toBe('MATCH');
  });
});
