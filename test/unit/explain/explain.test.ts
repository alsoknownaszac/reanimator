/**
 * Tests for plain-English explanation generator
 */
import { describe, it, expect } from 'vitest';
import {
  explainNode,
  buildExplanationContext,
  formatValue,
  generateExplanationReport,
} from '../../../src/domain/explain/index.js';
import type { ASTNode } from '../../../src/domain/formula/ast.js';
import type { Workbook, Sheet } from '../../../src/domain/workbook/types.js';
import type { Graph, Analysis } from '../../../src/domain/graph/types.js';

// Helper to create minimal workbook
function createWorkbook(
  cells: Array<{ addr: string; value: any; type: string; formula?: string }>,
): Workbook {
  const sheet: Sheet = {
    name: 'Sheet1',
    usedRange: { startRow: 1, startCol: 1, endRow: 10, endCol: 10 },
    cells: new Map(),
  };

  for (const cell of cells) {
    const col = cell.addr.match(/^[A-Z]+/)?.[0] ?? 'A';
    const row = parseInt(cell.addr.match(/\d+$/)?.[0] ?? '1', 10);
    sheet.cells.set(cell.addr, {
      address: {
        sheet: 'Sheet1',
        col: col.charCodeAt(0) - 64,
        row,
        address: `Sheet1!${cell.addr}`,
      },
      valueType: cell.type as any,
      value: cell.value,
      formula: cell.formula,
    });
  }

  return {
    sheets: new Map([['Sheet1', sheet]]),
    definedNames: [],
    dateSystem: '1900',
    formulaCellCount: cells.filter((c) => c.formula).length,
  };
}

describe('formatValue', () => {
  it('formats currency', () => {
    expect(formatValue(1234.56, '$#,##0.00')).toBe('$1,234.56');
    expect(formatValue(1000, '$#,##0')).toBe('$1,000');
  });

  it('formats percentages', () => {
    expect(formatValue(0.15, '0%')).toBe('15%');
    expect(formatValue(0.1575, '0.00%')).toBe('15.75%');
  });

  it('formats with thousands separator', () => {
    expect(formatValue(1234567.89, '#,##0.00')).toBe('1,234,567.89');
  });

  it('handles blanks and booleans', () => {
    expect(formatValue(null, undefined)).toBe('(blank)');
    expect(formatValue(true, undefined)).toBe('TRUE');
    expect(formatValue(false, undefined)).toBe('FALSE');
  });

  it('handles errors', () => {
    expect(formatValue({ error: '#DIV/0!' }, undefined)).toBe('#DIV/0!');
  });

  it('defaults to 2 decimal places for floats', () => {
    expect(formatValue(3.14159, undefined)).toBe('3.14');
    expect(formatValue(42, undefined)).toBe('42');
  });
});

describe('explainNode', () => {
  const emptyCtx = {
    workbook: createWorkbook([]),
    labels: new Map<string, string>(),
    numberFormats: new Map<string, string>(),
    columnLabels: new Map<string, string>(),
    rowLabels: new Map<string, string>(),
  };

  it('explains literals', () => {
    expect(explainNode({ kind: 'number', value: 42 }, emptyCtx)).toBe('42');
    expect(explainNode({ kind: 'string', value: 'hello' }, emptyCtx)).toBe('"hello"');
    expect(explainNode({ kind: 'boolean', value: true }, emptyCtx)).toBe('TRUE');
    expect(explainNode({ kind: 'error', value: '#N/A' }, emptyCtx)).toBe('#N/A');
  });

  it('explains cell references with labels', () => {
    const ctx = {
      workbook: createWorkbook([]),
      labels: new Map([['Sheet1!B2', 'Price']]),
      numberFormats: new Map<string, string>(),
      columnLabels: new Map<string, string>(),
      rowLabels: new Map<string, string>(),
    };
    const node: ASTNode = {
      kind: 'cell',
      ref: { col: 'B', row: 2, absolute: { col: false, row: false } },
    };
    expect(explainNode(node, ctx, 'Sheet1')).toBe('Price');
  });

  it('falls back to cell address without label', () => {
    const node: ASTNode = {
      kind: 'cell',
      ref: { col: 'C', row: 3, absolute: { col: false, row: false } },
    };
    expect(explainNode(node, emptyCtx, 'Sheet1')).toBe('C3');
  });

  it('explains SUM function', () => {
    const node: ASTNode = {
      kind: 'function',
      name: 'SUM',
      args: [
        {
          kind: 'range',
          start: { col: 'A', row: 1, absolute: { col: false, row: false } },
          end: { col: 'A', row: 10, absolute: { col: false, row: false } },
        },
      ],
    };
    expect(explainNode(node, emptyCtx, 'Sheet1')).toBe(
      'add up cells A1 to A10' /* plain words, not a raw range (corpus sweep 2026-12-03) */,
    );
  });

  it('explains IF function', () => {
    const node: ASTNode = {
      kind: 'function',
      name: 'IF',
      args: [
        {
          kind: 'binary',
          op: '>',
          left: { kind: 'cell', ref: { col: 'A', row: 1, absolute: { col: false, row: false } } },
          right: { kind: 'number', value: 100 },
        },
        { kind: 'string', value: 'High' },
        { kind: 'string', value: 'Low' },
      ],
    };
    expect(explainNode(node, emptyCtx, 'Sheet1')).toBe('if A1 > 100, then "High", otherwise "Low"');
  });

  it('explains VLOOKUP function', () => {
    const node: ASTNode = {
      kind: 'function',
      name: 'VLOOKUP',
      args: [
        { kind: 'cell', ref: { col: 'A', row: 1, absolute: { col: false, row: false } } },
        {
          kind: 'range',
          start: { col: 'D', row: 1, absolute: { col: false, row: false } },
          end: { col: 'E', row: 10, absolute: { col: false, row: false } },
        },
        { kind: 'number', value: 2 },
        { kind: 'boolean', value: false },
      ],
    };
    expect(explainNode(node, emptyCtx, 'Sheet1')).toBe(
      'look up A1 in cells D1 to E10' /* plain words, not a raw range */,
    );
  });

  it('explains binary operations with symbols', () => {
    const node: ASTNode = {
      kind: 'binary',
      op: '+',
      left: { kind: 'number', value: 10 },
      right: { kind: 'number', value: 5 },
    };
    expect(explainNode(node, emptyCtx)).toBe('10 + 5');
  });

  it('explains multiplication with × symbol', () => {
    const node: ASTNode = {
      kind: 'binary',
      op: '*',
      left: { kind: 'number', value: 10 },
      right: { kind: 'number', value: 5 },
    };
    expect(explainNode(node, emptyCtx)).toBe('10 × 5');
  });

  it('explains ROUND function', () => {
    const node: ASTNode = {
      kind: 'function',
      name: 'ROUND',
      args: [
        { kind: 'cell', ref: { col: 'B', row: 2, absolute: { col: false, row: false } } },
        { kind: 'number', value: 2 },
      ],
    };
    expect(explainNode(node, emptyCtx, 'Sheet1')).toBe('B2, rounded to 2 decimal places');
  });

  it('explains PMT function', () => {
    const node: ASTNode = {
      kind: 'function',
      name: 'PMT',
      args: [
        { kind: 'number', value: 0.05 },
        { kind: 'number', value: 12 },
        { kind: 'number', value: 10000 },
      ],
    };
    expect(explainNode(node, emptyCtx)).toBe('payment at 0.05 rate for 12 periods on 10000');
  });
});

describe('buildExplanationContext', () => {
  it('extracts labels from cells to the left', () => {
    const workbook = createWorkbook([
      { addr: 'A1', value: 'Price', type: 'string' },
      { addr: 'B1', value: 100, type: 'number' },
    ]);

    const ctx = buildExplanationContext(workbook);
    expect(ctx.labels.get('Sheet1!B1')).toBe('Price');
  });

  it('extracts labels from cells above', () => {
    const workbook = createWorkbook([
      { addr: 'A1', value: 'Total', type: 'string' },
      { addr: 'A2', value: 500, type: 'number' },
    ]);

    const ctx = buildExplanationContext(workbook);
    expect(ctx.labels.get('Sheet1!A2')).toBe('Total');
  });

  it('provides columnLabels map', () => {
    const workbook = createWorkbook([
      { addr: 'A1', value: 'Amount', type: 'string' },
      { addr: 'A2', value: 100, type: 'number' },
    ]);

    const ctx = buildExplanationContext(workbook);
    expect(ctx.columnLabels).toBeInstanceOf(Map);
  });
});

describe('generateExplanationReport', () => {
  it('generates overview for single output', () => {
    const workbook = createWorkbook([
      { addr: 'A1', value: 'Quantity', type: 'string' },
      { addr: 'B1', value: 10, type: 'number' },
      { addr: 'A2', value: 'Price', type: 'string' },
      { addr: 'B2', value: 25, type: 'number' },
      { addr: 'A3', value: 'Total', type: 'string' },
      { addr: 'B3', value: 250, type: 'number', formula: 'B1*B2' },
    ]);

    const graph: Graph = {
      cells: new Map([
        [
          'Sheet1!B3',
          {
            address: 'Sheet1!B3',
            type: 'formula',
            ast: {
              kind: 'binary',
              op: '*',
              left: {
                kind: 'cell',
                ref: { col: 'B', row: 1, absolute: { col: false, row: false } },
              },
              right: {
                kind: 'cell',
                ref: { col: 'B', row: 2, absolute: { col: false, row: false } },
              },
            },
            value: 250,
          },
        ],
      ]),
      edges: [],
      unsupported: new Map(),
    };

    const analysis: Analysis = {
      inputs: [{ address: 'Sheet1!B1', domain: 'number', observedValue: 10 }],
      outputs: [{ address: 'Sheet1!B3', formula: 'B1*B2' }],
      supportedFormulas: [{ address: 'Sheet1!B3', formula: 'B1*B2' }],
      unsupportedFormulas: [],
      topoOrder: ['Sheet1!B3'],
    };

    const report = generateExplanationReport(workbook, graph, analysis, ['Sheet1!B3']);

    // Overview should mention settings or inputs and results
    expect(report.overview).toMatch(/setting|input|thing/i);
    expect(report.overview).toContain('result');
    expect(report.results).toHaveLength(1);
    expect(report.results[0].explanation).toBe('Total = Quantity × Price');
    expect(report.results[0].isOutput).toBe(true);
  });
});
