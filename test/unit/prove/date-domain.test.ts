/**
 * TC-SCEN-DATE-01..03: numbers are only treated as dates when the workbook says so.
 * Found by the corpus sweep: money values between 40,000 and 50,000 crashed the scenario
 * generator (fractional "dates"), and would have been shown as dates in the review.
 */
import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { buildPackage } from '../../../src/domain/report/package.js';
import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../../../src/domain/graph/builder.js';
import { analyze } from '../../../src/domain/graph/analyze.js';
import { summarizeWorkbook } from '../../../src/domain/explain/summary.js';

function book(value: number, format?: string): Buffer {
  const ws: XLSX.WorkSheet = {
    '!ref': 'A1:B2',
    A1: { t: 's', v: 'Salary' },
    B1: format ? { t: 'n', v: value, z: format } : { t: 'n', v: value },
    A2: { t: 's', v: 'Doubled' },
    B2: { t: 'n', v: value * 2, f: 'B1*2' },
  };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Pay');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', cellStyles: true }) as Buffer;
}

describe('TC-SCEN-DATE: date handling', () => {
  it('TC-SCEN-DATE-01: an unformatted 45,000.50 does not crash the scenario check', async () => {
    const result = await buildPackage(book(45000.5), 'pay.xlsx', { scenarios: 10, seed: 1 });
    expect(result.proof.reproduced.cells).toBe(1);
    expect(result.proof.scenario?.scenarios).toBeGreaterThan(0);
  });

  it('TC-SCEN-DATE-02: a money-formatted 45,000.50 is a number in the review, not a date', () => {
    const w = parseWorkbook(book(45000.5, '#,##0.00'));
    const s = summarizeWorkbook(w, buildGraph(w), analyze(w));
    expect(s.settings[0]).toMatchObject({ kind: 'number', display: '45,000.50' });
  });

  it('TC-SCEN-DATE-03: a date with a time of day converts and checks without crashing', async () => {
    const result = await buildPackage(book(45292.5, 'm/d/yyyy h:mm'), 'd.xlsx', {
      scenarios: 10,
      seed: 1,
    });
    expect(result.proof.reproduced.cells).toBe(1);
    expect(result.proof.scenario?.scenarios).toBeGreaterThan(0);
  });
});
