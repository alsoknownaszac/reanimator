/**
 * TC-PARSER-XLFN: _xlfn prefix handling
 * Tests that Excel's _xlfn and _xlws prefixes are correctly stripped
 */
import { describe, it, expect } from 'vitest';
import { parse } from '../../../src/domain/formula/parser.js';

describe('TC-PARSER-XLFN: _xlfn prefix handling', () => {
  it('strips _xlfn. prefix from XLOOKUP', () => {
    const ast = parse('_xlfn.XLOOKUP(A2,B2:B10,C2:C10)');
    expect(ast.kind).toBe('function');
    if (ast.kind === 'function') {
      expect(ast.name).toBe('XLOOKUP'); // Not _XLFN.XLOOKUP
    }
  });

  it('strips _xlfn._xlws. prefix from SORT', () => {
    const ast = parse('_xlfn._xlws.SORT(A1:A5)');
    expect(ast.kind).toBe('function');
    if (ast.kind === 'function') {
      expect(ast.name).toBe('SORT'); // Not _XLFN._XLWS.SORT
    }
  });

  it('strips _xlws. prefix', () => {
    const ast = parse('_xlws.FILTER(A1:A5,B1:B5>10)');
    expect(ast.kind).toBe('function');
    if (ast.kind === 'function') {
      expect(ast.name).toBe('FILTER');
    }
  });

  it('handles _xlfn.XLOOKUP in nested expression', () => {
    const ast = parse('IF(_xlfn.XLOOKUP(A1,B1:B10,C1:C10)>10,TRUE,FALSE)');
    expect(ast.kind).toBe('function');
    if (ast.kind === 'function') {
      expect(ast.name).toBe('IF');
      expect(ast.args.length).toBe(3);
      const condition = ast.args[0];
      expect(condition?.kind).toBe('binary');
      if (condition?.kind === 'binary') {
        expect(condition.left.kind).toBe('function');
        if (condition.left.kind === 'function') {
          expect(condition.left.name).toBe('XLOOKUP');
        }
      }
    }
  });

  it('case-insensitive stripping', () => {
    const ast = parse('_XLFN.xlookup(A1,B1:B10,C1:C10)');
    expect(ast.kind).toBe('function');
    if (ast.kind === 'function') {
      expect(ast.name).toBe('XLOOKUP'); // Normalized to uppercase
    }
  });
});
