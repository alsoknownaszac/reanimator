/**
 * TC-GRAPH-06: "depends on unsupported" spreads through any number of steps, in any order.
 * Found by the corpus sweep: a SUM over cells that depended (two steps away) on an
 * unsupported function was generated anyway, and the generated code crashed at run time.
 */
import { describe, it, expect } from 'vitest';
import { buildGraph } from '../../../src/domain/graph/builder.js';
import { buildPackage } from '../../../src/domain/report/package.js';
import * as XLSX from 'xlsx';
import type { Workbook, Sheet, Cell } from '../../../src/domain/workbook/types.js';

function makeWorkbook(cellsSpec: Record<string, string | number>): Workbook {
  const cells = new Map<string, Cell>();
  for (const [addr, v] of Object.entries(cellsSpec)) {
    const col = addr.match(/^[A-Z]+/)![0];
    const row = Number(addr.slice(col.length));
    const isFormula = typeof v === 'string';
    cells.set(addr, {
      address: { sheet: 'S', col: col.charCodeAt(0) - 64, row, address: `S!${addr}` },
      valueType: 'number',
      value: isFormula ? 0 : v,
      ...(isFormula ? { formula: v, cachedValue: 0 } : {}),
    } as Cell);
  }
  const sheet: Sheet = {
    name: 'S',
    usedRange: { startRow: 1, startCol: 1, endRow: 9, endCol: 3 },
    cells,
  };
  return {
    sheets: new Map([['S', sheet]]),
    definedNames: [],
    dateSystem: '1900',
    formulaCellCount: 4,
  };
}

describe('TC-GRAPH-06: unsupported status propagates transitively', () => {
  // Listed so that the dependent cells come before the cells they depend on
  const spec = { A5: 'SUM(A2:A4)', A4: 'A3+1', A3: 'A2+1', A2: 'WEEKDAY(B1)', B1: 45000 };

  it('every cell downstream of an unsupported one is marked, however far', () => {
    const g = buildGraph(makeWorkbook(spec));
    expect(g.unsupported.get('S!A2')?.code).toBe('UNSUPPORTED_FUNCTION');
    for (const a of ['S!A3', 'S!A4', 'S!A5']) {
      expect(g.unsupported.get(a)?.code, a).toBe('DEPENDS_ON_UNSUPPORTED');
    }
  });

  it('the package builds and its code runs (no reference to a missing cell)', async () => {
    const ws: XLSX.WorkSheet = { '!ref': 'A1:B6' };
    ws.B1 = { t: 'n', v: 45000 };
    ws.A2 = { t: 'n', v: 3, f: 'WEEKDAY(B1)' };
    ws.A3 = { t: 'n', v: 4, f: 'A2+1' };
    ws.A4 = { t: 'n', v: 5, f: 'A3+1' };
    ws.A5 = { t: 'n', v: 12, f: 'SUM(A2:A4)' };
    ws.A6 = { t: 'n', v: 2, f: 'B1/22500' };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'S');
    const bytes = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const result = await buildPackage(bytes, 'chain.xlsx', { scenarios: 5, seed: 1 });
    expect(result.proof.breakdown.supported).toBe(1);
    expect(result.proof.reproduced.cells).toBe(1);
  });
});

describe('TC-GRAPH-07: a reference to a sheet that is not in the file is an external link', () => {
  it('is reported as not converted (EXTERNAL_REFERENCE), and so are its dependents', () => {
    const w = makeWorkbook({ A1: 'May!H43*2', A2: 'A1+1', A3: 'B1*3', B1: 4 });
    const g = buildGraph(w);
    expect(g.unsupported.get('S!A1')?.code).toBe('EXTERNAL_REFERENCE');
    expect(g.unsupported.get('S!A1')?.message).toContain('May');
    expect(g.unsupported.get('S!A2')?.code).toBe('DEPENDS_ON_UNSUPPORTED');
    expect(g.unsupported.has('S!A3')).toBe(false);
  });
});

describe('TC-GRAPH-08: sheet names in references are case-insensitive, as in Excel', () => {
  it('=MAY!A1*2 reads the sheet named "May"', async () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      { '!ref': 'A1:A1', A1: { t: 'n', v: 21 } } as XLSX.WorkSheet,
      'May',
    );
    XLSX.utils.book_append_sheet(
      wb,
      {
        '!ref': 'A1:A2',
        A1: { t: 'n', v: 42, f: 'MAY!A1*2' },
        A2: { t: 'n', v: 63, f: 'SUM(may!A1,Calc!A1)' },
      } as XLSX.WorkSheet,
      'Calc',
    );
    const bytes = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const result = await buildPackage(bytes, 'case.xlsx', { scenarios: 0 });
    expect(result.proof.mismatches).toEqual([]);
    expect(result.proof.reproduced).toEqual({ cells: 2, of: 2 });
  });
});
