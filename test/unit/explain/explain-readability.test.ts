/**
 * TC-EXPL-10..16: explanation readability on the real Federal leases sample and small fixtures.
 * Covers handoff items: bracket rendering from the AST, consistent counts, number formats,
 * INDEX/MATCH wording, setting values shown on first mention, generic-header fallback.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../../../src/domain/graph/builder.js';
import { analyze } from '../../../src/domain/graph/analyze.js';
import {
  explainNode,
  buildExplanationContext,
  generateExplanationReport,
} from '../../../src/domain/explain/index.js';
import { parse as parseFormula } from '../../../src/domain/formula/parser.js';
import type { Workbook, Sheet, Cell } from '../../../src/domain/workbook/types.js';

type Report = ReturnType<typeof generateExplanationReport>;

function reportFor(file: string): Report {
  const workbook = parseWorkbook(readFileSync(join(process.cwd(), 'demo', file)));
  const graph = buildGraph(workbook);
  const analysis = analyze(workbook);
  return generateExplanationReport(
    workbook,
    graph,
    analysis,
    analysis.outputs.map((o) => o.address),
  );
}

function find(report: Report, label: string) {
  const all = [...report.results, ...report.steps];
  const hit = all.find((r) => r.label === label);
  if (!hit)
    throw new Error(
      `no explanation labelled "${label}"; have: ${all.map((r) => r.label).join(' | ')}`,
    );
  return hit;
}

/** Build a small in-memory workbook: { Sheet: { A1: value | '=formula' } } */
function wb(spec: Record<string, Record<string, string | number>>): Workbook {
  const sheets = new Map<string, Sheet>();
  let formulaCellCount = 0;
  for (const [name, cells] of Object.entries(spec)) {
    const map = new Map<string, Cell>();
    for (const [addr, raw] of Object.entries(cells)) {
      const col = addr.match(/^[A-Z]+/)![0];
      const row = Number(addr.match(/\d+$/)![0]);
      const isFormula = typeof raw === 'string' && raw.startsWith('=');
      if (isFormula) formulaCellCount++;
      map.set(addr, {
        address: { sheet: name, col: col.charCodeAt(0) - 64, row, address: `${name}!${addr}` },
        valueType: isFormula ? 'number' : typeof raw === 'number' ? 'number' : 'string',
        value: isFormula ? 0 : raw,
        ...(isFormula ? { formula: (raw as string).slice(1), cachedValue: 0 } : {}),
      });
    }
    sheets.set(name, {
      name,
      usedRange: { startRow: 1, startCol: 1, endRow: 20, endCol: 10 },
      cells: map,
    });
  }
  return { sheets, definedNames: [], dateSystem: '1900', formulaCellCount };
}

describe('TC-EXPL-10: brackets follow operator precedence (rendered from the AST)', () => {
  const ctx = buildExplanationContext(wb({ S: { A1: 1 } }));
  const say = (f: string) => explainNode(parseFormula(f), ctx, 'S');

  it('adds brackets where precedence needs them', () => {
    expect(say('(1+2)*3')).toBe('(1 + 2) × 3');
    expect(say('(10-4)/2')).toBe('(10 − 4) ÷ 2');
    expect(say('10-(2-1)')).toBe('10 − (2 − 1)');
    expect(say('8/(4/2)')).toBe('8 ÷ (4 ÷ 2)');
  });

  it('adds no brackets where none are needed', () => {
    expect(say('1+2*3')).toBe('1 + 2 × 3');
    expect(say('1-4/2')).toBe('1 − 4 ÷ 2');
    expect(say('(1+2)+3')).toBe('1 + 2 + 3');
  });

  it('Federal leases: Months remaining keeps its brackets', () => {
    const r = reportFor('wa-federal-leases.xlsx');
    expect(find(r, 'Months remaining').explanation).toContain(
      '(Lease end − Report date) ÷ 30.4375',
    );
  });
});

describe('TC-EXPL-11..14: Federal leases explanation', () => {
  let r: Report;
  beforeAll(() => {
    r = reportFor('wa-federal-leases.xlsx');
  });

  it('TC-EXPL-11: overview counts match what is listed, with a counted (not estimated) row count', () => {
    expect(r.results).toHaveLength(11);
    expect(r.overview).toBe(
      'It uses 4 settings and a table of 186 leases, and works out 11 results. It also calculates 4 values for each lease.',
    );
  });

  it("TC-EXPL-12: values use the cell's number format", () => {
    expect(find(r, 'Share of space expiring soon').value).toBe('4.5%');
    expect(find(r, 'Occupancy rate').value).toBe('98.0%');
    expect(find(r, 'Estimated annual rent').value).toBe('$174,560,100');
    expect(find(r, 'Average lease size (sq ft)').value).toBe('28,877');
    expect(find(r, 'Next lease end date').value).toBe('Dec 1, 2026');
  });

  it('TC-EXPL-13: INDEX/MATCH reads as a lookup sentence', () => {
    expect(find(r, 'Next lease to end').explanation).toBe(
      'Next lease to end = the Lease number where Lease end is Next lease end date, or "None" if error',
    );
  });

  it('TC-EXPL-14: a setting shows its value the first time it is mentioned in a line', () => {
    expect(find(r, 'Leases in focus city').explanation).toBe(
      'Leases in focus city = count where City is Focus city ("SEATTLE")',
    );
  });

  it('TC-EXPL-17: conditional functions read their criteria in words', () => {
    expect(find(r, 'Next lease end date').explanation).toBe(
      'Next lease end date = earliest Lease end where Lease end is at least Report date (Dec 1, 2026)',
    );
    expect(find(r, 'Leases expiring soon').explanation).toBe(
      'Leases expiring soon = count where Expiring soon is "Yes"',
    );
  });

  it('TC-EXPL-15: no raw date serials in any explanation text', () => {
    for (const e of [...r.results, ...r.steps]) {
      expect(e.explanation).not.toMatch(/\b4\d{4}\b/);
      expect(e.value).not.toMatch(/^4\d{4}$/);
    }
  });
});

describe('TC-EXPL-16: generic column headers fall back to the row label', () => {
  it('cross-sheet references to a "Value" column use the row label', () => {
    const w = wb({
      Model: { A1: 'Item', B1: 'Value', A2: 'Price', B2: 10, A3: 'Quantity', B3: 2 },
      Calc: { A1: 'Total', B1: '=Model!B2*Model!B3' },
    });
    const graph = buildGraph(w);
    const analysis = analyze(w);
    const report = generateExplanationReport(w, graph, analysis, ['Calc!B1']);
    expect(report.results[0]?.explanation).toBe('Total = Price × Quantity');
  });
});

describe('TC-EXPL-18: a table whose header row is not row 1, with unformatted dates (GOLD-02 Loan)', () => {
  const r = reportFor('GOLD-02-loan.xlsx');

  it('labels results from the header row and the row number column, never a cell address', () => {
    for (const e of [...r.results, ...r.steps]) {
      expect(e.explanation, e.explanation).not.toMatch(/^[A-Z]{1,2}\d+ = /);
    }
    expect(find(r, 'Payment # 2 date').explanation).toBe('Payment # 2 date = Date + 1 months');
  });

  it('shows dates produced by EDATE as dates even without a date format', () => {
    expect(find(r, 'Payment # 2 date').value).toBe('Feb 1, 2024');
  });
});

describe('TC-EXPL-19: what each row is comes from the data, not from sample-specific words', () => {
  const grouped = (w: Workbook) => {
    const g = buildGraph(w);
    const a = analyze(w);
    const r = generateExplanationReport(
      w,
      g,
      a,
      a.outputs.map((o) => o.address),
    );
    return [...r.results, ...r.steps].find((x) => x.explanation.startsWith('For each'))
      ?.explanation;
  };
  const rows = (header: string) => ({
    A1: header,
    B1: 'Amount',
    C1: 'Doubled',
    A2: 'x1',
    B2: 1,
    C2: '=B2*2',
    A3: 'x2',
    B3: 2,
    C3: '=B3*2',
    A4: 'x3',
    B4: 3,
    C4: '=B4*2',
  });

  it('uses the label column header ("Order ID" → order)', () => {
    expect(grouped(wb({ Data: rows('Order ID') }))).toBe('For each order: Doubled = Amount × 2');
  });
  it('singularises a plural header ("Customers" → customer)', () => {
    expect(grouped(wb({ Data: rows('Customers') }))).toMatch(/^For each customer: /);
  });
  it('falls back to a plural sheet name, then to "row"', () => {
    expect(grouped(wb({ Shipments: rows('Description') }))).toMatch(/^For each shipment: /);
    expect(grouped(wb({ Data: rows('Description') }))).toMatch(/^For each row: /);
  });
  it('does not call invoice rows "products" unless the data says so', () => {
    expect(grouped(wb({ Invoice: rows('Description') }))).toMatch(/^For each row: /);
  });
});

describe('TC-EXPL-20: common names for a settings sheet are recognised', () => {
  for (const name of ['Settings', 'Inputs', 'Assumptions', 'Parameters']) {
    it(name, () => {
      const w = wb({
        [name]: { A1: 'Tax rate', B1: 0.2 },
        Data: {
          A1: 'Item',
          B1: 'Price',
          C1: 'Tax',
          A2: 'a',
          B2: 10,
          C2: `=B2*${name}!B1`,
          A3: 'b',
          B3: 20,
          C3: `=B3*${name}!B1`,
          A4: 'c',
          B4: 30,
          C4: `=B4*${name}!B1`,
        },
      });
      const g = buildGraph(w);
      const a = analyze(w);
      const r = generateExplanationReport(
        w,
        g,
        a,
        a.outputs.map((o) => o.address),
      );
      expect(r.inputs.settings.map((s) => s.label)).toEqual(['Tax rate']);
    });
  }
});

describe('TC-EXPL-21: wording found on real (corpus) files', () => {
  const lines = (w: Workbook) => {
    const g = buildGraph(w);
    const a = analyze(w);
    const r = generateExplanationReport(
      w,
      g,
      a,
      a.outputs.map((o) => o.address),
    );
    return [...r.results, ...r.steps].map((x) => x.explanation);
  };

  it('an unlabelled result says "Cell C1", not a bare address', () => {
    expect(lines(wb({ S: { A1: 1, B1: 2, C1: '=A1+B1' } }))).toEqual(['Cell C1 = A1 + B1']);
  });

  it('a range along a labelled row reads as that row', () => {
    const out = lines(wb({ S: { A1: 'Revenue', B1: 1, C1: 2, D1: 3, E1: '=SUM(B1:D1)' } }));
    expect(out[0]).toBe('Revenue = add up the Revenue row');
  });

  it('an unlabelled block reads as "cells X to Y"', () => {
    const out = lines(wb({ S: { B2: 1, C2: 2, B3: 3, C3: 4, E5: '=SUM(B2:C3)' } }));
    expect(out[0]).toBe('Cell E5 = add up cells B2 to C3');
  });

  it('an Excel named range reads as words', () => {
    const out = lines(wb({ S: { A1: 'Price', B1: 10, A2: 'Total', B2: '=B1*tax_rate' } }));
    expect(out[0]).toBe('Total = Price × tax rate');
  });
});
