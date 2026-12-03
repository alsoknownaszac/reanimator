/**
 * TC-COMPUTE-CACHE-01: /compute reuses the compiled model instead of re-transpiling it per call.
 */
import { describe, it, expect } from 'vitest';
import { loadGeneratedCached } from '../../../src/domain/prove/load.js';

const src = (k: number) =>
  `export function compute(i: { x: number }) { return { y: i.x * ${k} }; }`;

describe('TC-COMPUTE-CACHE-01: compiled model cache', () => {
  it('returns the same compiled function for the same source', () => {
    const a = loadGeneratedCached(src(2));
    const b = loadGeneratedCached(src(2));
    expect(a).toBe(b);
    expect(a({ x: 21 })).toEqual({ y: 42 });
  });

  it('compiles a different source separately', () => {
    const a = loadGeneratedCached(src(2));
    const c = loadGeneratedCached(src(3));
    expect(c).not.toBe(a);
    expect(c({ x: 2 })).toEqual({ y: 6 });
  });
});
