/**
 * TC-PARSE-01..10: Formula parser tests
 */
import { describe, it, expect } from 'vitest';
import { parse } from '../../../src/domain/formula/parser.js';
import { print } from '../../../src/domain/formula/print.js';

describe('Formula Parser', () => {
  it('TC-PARSE-01: should parse numbers', () => {
    const ast = parse('42');
    expect(ast).toEqual({ kind: 'number', value: 42 });
  });

  it('TC-PARSE-02: should parse strings', () => {
    const ast = parse('"hello"');
    expect(ast).toEqual({ kind: 'string', value: 'hello' });
  });

  it('TC-PARSE-03: should parse booleans', () => {
    const ast = parse('TRUE');
    expect(ast).toEqual({ kind: 'boolean', value: true });
  });

  it('TC-PARSE-04: should parse cell references', () => {
    const ast = parse('A1');
    expect(ast).toEqual({
      kind: 'cell',
      ref: { col: 'A', row: 1, absolute: { col: false, row: false } },
    });
  });

  it('TC-PARSE-05: should parse absolute cell references', () => {
    const ast = parse('$A$1');
    expect(ast).toEqual({
      kind: 'cell',
      ref: { col: 'A', row: 1, absolute: { col: true, row: true } },
    });
  });

  it('TC-PARSE-06: should parse sheet references', () => {
    const ast = parse('Sheet1!A1');
    expect(ast).toEqual({
      kind: 'cell',
      ref: { sheet: 'Sheet1', col: 'A', row: 1, absolute: { col: false, row: false } },
    });
  });

  it('TC-PARSE-07: should parse ranges', () => {
    const ast = parse('A1:B10');
    expect(ast.kind).toBe('range');
  });

  it('TC-PARSE-08: should parse binary operators', () => {
    const ast = parse('1+2');
    expect(ast.kind).toBe('binary');
    expect((ast as any).op).toBe('+');
  });

  it('TC-PARSE-09: should parse function calls', () => {
    const ast = parse('SUM(A1,B1)');
    expect(ast).toEqual({
      kind: 'function',
      name: 'SUM',
      args: [
        {
          kind: 'cell',
          ref: { col: 'A', row: 1, absolute: { col: false, row: false } },
        },
        {
          kind: 'cell',
          ref: { col: 'B', row: 1, absolute: { col: false, row: false } },
        },
      ],
    });
  });

  it('TC-PARSE-10: should parse nested expressions', () => {
    const ast = parse('IF(A1>0,SUM(B1:B10),0)');
    expect(ast.kind).toBe('function');
    expect((ast as any).name).toBe('IF');
    expect((ast as any).args.length).toBe(3);
  });
});

describe('Round-trip (PROP-PARSE-01)', () => {
  const cases = ['42', 'A1', '$A$1', 'SUM(A1,B1)', 'A1+B1', 'A1:B10'];

  for (const formula of cases) {
    it(`should round-trip: ${formula}`, () => {
      const ast = parse(formula);
      const printed = print(ast);
      const ast2 = parse(printed);
      expect(ast2).toEqual(ast);
    });
  }
});
