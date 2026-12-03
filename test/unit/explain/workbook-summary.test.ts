/**
 * TC-SUM-01..03: the plain-English summary behind the Review screen and the Calculator.
 * One source for settings, data tables and result counts, so the Review, the Explanation
 * overview and the Calculator can never disagree.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../../../src/domain/graph/builder.js';
import { analyze } from '../../../src/domain/graph/analyze.js';
import { summarizeWorkbook } from '../../../src/domain/explain/summary.js';

function summaryFor(file: string) {
  const workbook = parseWorkbook(readFileSync(join(process.cwd(), 'demo', file)));
  const graph = buildGraph(workbook);
  const analysis = analyze(workbook);
  return summarizeWorkbook(workbook, graph, analysis);
}

describe('TC-SUM-01: Federal leases summary', () => {
  const s = summaryFor('wa-federal-leases.xlsx');

  it('lists the 4 settings with friendly labels, formatted values and input kinds', () => {
    expect(s.settings.map((x) => [x.label, x.display, x.kind])).toEqual([
      ['Report date', 'Dec 1, 2026', 'date'],
      ['Expiring within (months)', '12', 'number'],
      ['Assumed rent per sq ft (per year)', '$32.50', 'number'],
      ['Focus city', 'SEATTLE', 'text'],
    ]);
    expect(s.settings[0]?.cell).toBe('Settings!B2');
  });

  it('describes the Leases table by counted rows and real column headers', () => {
    expect(s.tables).toHaveLength(1);
    const t = s.tables[0]!;
    expect(t.sheet).toBe('Leases');
    expect(t.entity).toBe('lease');
    expect(t.rows).toBe(186);
    expect(t.columns).toEqual([
      'Lease number',
      'City',
      'Rentable sq ft',
      'Available sq ft',
      'Lease end',
    ]);
    expect(t.preview.rows).toHaveLength(10);
    expect(t.preview.rows[0]).toEqual(t.preview.rows[0]!.map(String));
    // dates in the preview are dates, never serials
    for (const row of t.preview.rows) expect(row.join(' ')).not.toMatch(/\b4\d{4}\b/);
  });

  it('counts top-level results and per-row calculations consistently with the explanation', () => {
    expect(s.results.count).toBe(11);
    expect(s.results.sheets).toEqual(['Summary']);
    expect(s.results.formats['Summary!B8']).toBe('0.0%');
    expect(s.results.formats['Summary!B9']).toBe('\\$#,##0');
    expect(s.results.perRow).toEqual([
      {
        sheet: 'Leases',
        entity: 'lease',
        rows: 186,
        columns: ['Months remaining', 'Expiring soon', 'Estimated annual rent', 'Occupied sq ft'],
      },
    ]);
  });
});

describe('TC-SUM-02: Pricing summary', () => {
  const s = summaryFor('GOLD-01-pricing.xlsx');

  it('treats a small workbook without a settings sheet as settings plus results', () => {
    expect(s.settings).toHaveLength(9);
    expect(s.tables).toHaveLength(0);
    expect(s.results.count).toBe(3);
    expect(s.results.perRow).toEqual([
      // Invoice!A1 is "Item": the row kind is read from the data
      { sheet: 'Invoice', entity: 'item', rows: 3, columns: ['Subtotal', 'Tax', 'Total'] },
    ]);
  });
});

describe('TC-SUM-03: every sample produces a summary without snake_case labels', () => {
  for (const f of [
    'GOLD-01-pricing.xlsx',
    'GOLD-02-loan.xlsx',
    'GOLD-03-payroll.xlsx',
    'GOLD-04-errors.xlsx',
    'GOLD-06-modern.xlsx',
    'GOLD-07-schedule.xlsx',
    'wa-federal-leases.xlsx',
  ]) {
    it(f, () => {
      const s = summaryFor(f);
      for (const x of s.settings) expect(x.label).not.toMatch(/_/);
      expect(s.results.count).toBeGreaterThan(0);
    });
  }
});

describe('TC-SUM-04: GOLD-02 Loan start date is a date setting even without a date format', () => {
  it('formats it as a date', () => {
    const s = summaryFor('GOLD-02-loan.xlsx');
    const date = s.settings.find((x) => x.cell === 'Loan!B9');
    expect(date).toMatchObject({ label: 'Date', kind: 'date', display: 'Jan 1, 2024' });
  });
});

describe('TC-SUM-06: without a settings sheet, repeated rows are a table, not hundreds of settings', () => {
  it('a rate above a table of 8 rows → 1 setting and an 8-row table', async () => {
    const XLSX = await import('xlsx');
    const ws: Record<string, unknown> = { '!ref': 'A1:D12' };
    ws.A1 = { t: 's', v: 'Rate' };
    ws.B1 = { t: 'n', v: 0.1 };
    ws.A3 = { t: 's', v: 'Product' };
    ws.B3 = { t: 's', v: 'Price' };
    ws.C3 = { t: 's', v: 'Units' };
    ws.D3 = { t: 's', v: 'Revenue' };
    for (let r = 4; r <= 11; r++) {
      ws[`A${r}`] = { t: 's', v: `P${r}` };
      ws[`B${r}`] = { t: 'n', v: r * 2 };
      ws[`C${r}`] = { t: 'n', v: r };
      ws[`D${r}`] = { t: 'n', v: 0, f: `B${r}*C${r}*(1+$B$1)` };
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws as never, 'Sales');
    const w = parseWorkbook(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer);
    const s = summarizeWorkbook(w, buildGraph(w), analyze(w));
    expect(s.settings.map((x) => x.label)).toEqual(['Rate']);
    expect(s.tables).toHaveLength(1);
    expect(s.tables[0]).toMatchObject({
      sheet: 'Sales',
      rows: 8,
      columns: ['Price', 'Units'],
      entity: 'product',
    });
  });
});
