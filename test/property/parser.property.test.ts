/**
 * PROP-PARSE-01: Round-trip property test with fast-check
 */
import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { parse } from '../../src/domain/formula/parser.js';
import { print } from '../../src/domain/formula/print.js';
import type { ASTNode, BinaryOp, UnaryOp, CellRef } from '../../src/domain/formula/ast.js';

// Supported functions (18 total)
const SUPPORTED_FUNCTIONS = [
  'SUM',
  'IF',
  'ROUND',
  'AVERAGE',
  'SUMIF',
  'COUNTIF',
  'ABS',
  'MIN',
  'MAX',
  'AND',
  'PMT',
  'PV',
  'LEFT',
  'RIGHT',
  'LEN',
  'FIND',
  'VLOOKUP',
  'EDATE',
];

// Arbitrary generators
const arbNumber = (): fc.Arbitrary<ASTNode> =>
  fc.oneof(
    fc.integer({ min: 0, max: 1000 }).map((n) => ({ kind: 'number' as const, value: n })),
    fc
      .double({ min: 0, max: 1000, noNaN: true })
      .map((n) => ({ kind: 'number' as const, value: n })),
  );

const arbString = (): fc.Arbitrary<ASTNode> =>
  fc.string({ minLength: 0, maxLength: 20 }).map((s) => ({ kind: 'string' as const, value: s }));

const arbBoolean = (): fc.Arbitrary<ASTNode> =>
  fc.boolean().map((b) => ({ kind: 'boolean' as const, value: b }));

const arbError = (): fc.Arbitrary<ASTNode> =>
  fc.constantFrom('#DIV/0!', '#REF!', '#NAME?', '#VALUE!', '#N/A', '#NUM!').map((e) => ({
    kind: 'error' as const,
    value: e,
  }));

const arbColumn = (): fc.Arbitrary<string> =>
  fc.oneof(
    fc.constantFrom('A', 'B', 'C', 'D', 'E', 'Z', 'AA', 'AB', 'BA', 'ZZ'),
    fc.integer({ min: 1, max: 26 }).map((n) => String.fromCharCode(64 + n)),
  );

const arbRow = (): fc.Arbitrary<number> => fc.integer({ min: 1, max: 100 });

const arbSheet = (): fc.Arbitrary<string | undefined> =>
  fc.option(fc.constantFrom('Sheet1', 'Sheet2', 'Data', 'Inputs', 'Sheet With Spaces'), {
    nil: undefined,
  });

const arbCellRef = (): fc.Arbitrary<CellRef> =>
  fc
    .tuple(arbColumn(), arbRow(), fc.boolean(), fc.boolean(), arbSheet())
    .map(([col, row, absCol, absRow, sheet]) => {
      const ref: CellRef = {
        col,
        row,
        absolute: { col: absCol, row: absRow },
      };
      if (sheet !== undefined) {
        ref.sheet = sheet;
      }
      return ref;
    });

const arbCell = (): fc.Arbitrary<ASTNode> =>
  arbCellRef().map((ref) => ({ kind: 'cell' as const, ref }));

const arbRange = (): fc.Arbitrary<ASTNode> =>
  fc
    .tuple(
      arbColumn(),
      arbRow(),
      arbColumn(),
      arbRow(),
      fc.boolean(),
      fc.boolean(),
      fc.boolean(),
      fc.boolean(),
      arbSheet(),
    )
    .map(([col1, row1, col2, row2, abs1col, abs1row, abs2col, abs2row, sheet]) => {
      const start: CellRef = {
        col: col1,
        row: row1,
        absolute: { col: abs1col, row: abs1row },
      };
      const end: CellRef = {
        col: col2,
        row: row2,
        absolute: { col: abs2col, row: abs2row },
      };
      if (sheet !== undefined) {
        start.sheet = sheet;
        end.sheet = sheet;
      }
      return { kind: 'range' as const, start, end };
    });

const arbName = (): fc.Arbitrary<ASTNode> =>
  fc.constantFrom('TAXRATE', 'PRICE', 'DISCOUNT', 'MYRANGE').map((name) => ({
    kind: 'name' as const,
    name,
  }));

const arbUnaryOp = (): fc.Arbitrary<UnaryOp> => fc.constantFrom('+', '-', '%');

const arbBinaryOp = (): fc.Arbitrary<BinaryOp> =>
  fc.constantFrom('+', '-', '*', '/', '^', '&', '=', '<>', '<', '>', '<=', '>=');

function arbAST(depth = 0): fc.Arbitrary<ASTNode> {
  const maxDepth = 3;

  const literals = [
    arbNumber(),
    arbString(),
    arbBoolean(),
    arbError(),
    arbCell(),
    arbRange(),
    arbName(),
  ];

  if (depth >= maxDepth) {
    return fc.oneof(...literals);
  }

  // Unary operands cannot be ranges or binary expressions (Excel syntax constraint)
  const unaryLiterals = [arbNumber(), arbString(), arbBoolean(), arbError(), arbCell(), arbName()];

  const func = fc
    .tuple(
      fc.constantFrom(...SUPPORTED_FUNCTIONS),
      fc.array(arbAST(depth + 1), { minLength: 0, maxLength: 3 }),
    )
    .map(([name, args]) => ({ kind: 'function' as const, name, args }));

  const unary = fc
    .tuple(arbUnaryOp(), fc.oneof(...unaryLiterals, func))
    .map(([op, operand]) => ({ kind: 'unary' as const, op, operand }));

  const binary = fc
    .tuple(arbBinaryOp(), arbAST(depth + 1), arbAST(depth + 1))
    .map(([op, left, right]) => ({ kind: 'binary' as const, op, left, right }));

  return fc.oneof(...literals, unary, binary, func);
}

describe('PROP-PARSE-01: Round-trip property (fast-check)', () => {
  it(
    'should round-trip: parse(print(ast)) === ast for 1000 random ASTs',
    { timeout: 120_000 },
    () => {
      const property = fc.property(arbAST(), (ast) => {
        try {
          const printed = print(ast);
          const reparsed = parse(printed);
          return JSON.stringify(reparsed) === JSON.stringify(ast);
        } catch (e) {
          // If print or parse fails, record the failure
          console.log('Round-trip failed for AST:', JSON.stringify(ast, null, 2));
          console.log('Error:', e instanceof Error ? e.message : e);
          return false;
        }
      });

      fc.assert(property, { numRuns: 1000, seed: 42 });
    },
  );
});
