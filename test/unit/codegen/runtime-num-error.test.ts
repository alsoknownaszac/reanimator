/**
 * TC-CG-FN-19: #NUM! error for non-finite results (PMT, PV, ^)
 * Owner classification 2026-12-01: Excel returns #NUM! when result is NaN or ±Infinity
 */
import { describe, it, expect } from 'vitest';
import { loadGenerated } from '../../../src/domain/prove/load.js';
import { TYPE_DEFINITIONS, HELPER_FUNCTIONS } from '../../../src/domain/codegen/runtime.js';

describe('TC-CG-FN-19: Non-finite results return #NUM!', () => {
  it('PMT with nper=0 returns #NUM!', () => {
    const source = `
      export interface Inputs { rate: number; nper: number; pv: number; }
      export interface Outputs { result: any; }
      
      ${TYPE_DEFINITIONS}
      ${HELPER_FUNCTIONS}
      
      export function compute(inputs: Inputs): Outputs {
        const result = fn_PMT(inputs.rate, inputs.nper, inputs.pv, 0, 0);
        return { result };
      }
    `;

    const compute = loadGenerated(source);
    const outputs = compute({ rate: 0.05, nper: 0, pv: 1000 });

    expect(outputs.result).toEqual({ error: '#NUM!' });
  });

  it('PV with nper=0 and rate=0 returns finite result', () => {
    const source = `
      export interface Inputs { rate: number; nper: number; pmt: number; }
      export interface Outputs { result: any; }
      
      ${TYPE_DEFINITIONS}
      ${HELPER_FUNCTIONS}
      
      export function compute(inputs: Inputs): Outputs {
        const result = fn_PV(inputs.rate, inputs.nper, inputs.pmt, 0, 0);
        return { result };
      }
    `;

    const compute = loadGenerated(source);
    const outputs = compute({ rate: 0, nper: 0, pmt: -100 });

    // With rate=0 and nper=0, PV = -(pmt * nper + fv) = -(−100 * 0 + 0) = 0
    expect(outputs.result).toBe(0);
  });

  it('PV with nper=0 and rate>0 returns #NUM!', () => {
    const source = `
      export interface Inputs { rate: number; nper: number; pmt: number; }
      export interface Outputs { result: any; }
      
      ${TYPE_DEFINITIONS}
      ${HELPER_FUNCTIONS}
      
      export function compute(inputs: Inputs): Outputs {
        const result = fn_PV(inputs.rate, inputs.nper, inputs.pmt, 0, 0);
        return { result };
      }
    `;

    const compute = loadGenerated(source);
    const outputs = compute({ rate: 0.05, nper: 0, pmt: -100 });

    expect(outputs.result).toEqual({ error: '#NUM!' });
  });

  it('10^400 returns #NUM!', () => {
    const source = `
      export interface Inputs { base: number; exp: number; }
      export interface Outputs { result: any; }
      
      ${TYPE_DEFINITIONS}
      ${HELPER_FUNCTIONS}
      
      export function compute(inputs: Inputs): Outputs {
        const result = op_power(inputs.base, inputs.exp);
        return { result };
      }
    `;

    const compute = loadGenerated(source);
    const outputs = compute({ base: 10, exp: 400 });

    expect(outputs.result).toEqual({ error: '#NUM!' });
  });

  it('1/0 returns #DIV/0! not #NUM!', () => {
    const source = `
      export interface Inputs { a: number; b: number; }
      export interface Outputs { result: any; }
      
      ${TYPE_DEFINITIONS}
      ${HELPER_FUNCTIONS}
      
      export function compute(inputs: Inputs): Outputs {
        const result = op_divide(inputs.a, inputs.b);
        return { result };
      }
    `;

    const compute = loadGenerated(source);
    const outputs = compute({ a: 1, b: 0 });

    // Division by zero is a special case: #DIV/0!
    expect(outputs.result).toEqual({ error: '#DIV/0!' });
  });
});
