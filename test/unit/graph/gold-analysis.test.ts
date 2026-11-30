/**
 * GOLD fixture analysis
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseWorkbook } from '../../../src/adapters/sheetjs/parser.js';
import { analyze } from '../../../src/domain/graph/analyze.js';

describe('GOLD Analysis', () => {
  const fixtures = [
    'GOLD-01-pricing',
    'GOLD-02-loan',
    'GOLD-03-payroll',
    'GOLD-04-errors',
    'GOLD-05-unsupported',
  ];

  for (const name of fixtures) {
    it(`should analyze ${name}`, () => {
      const path = join(process.cwd(), 'demo', `${name}.xlsx`);
      const bytes = readFileSync(path);
      const workbook = parseWorkbook(bytes);
      const analysis = analyze(workbook);

      console.log(`\n=== ${name} ===`);
      console.log(`Formula cells: ${workbook.formulaCellCount}`);
      console.log(`Supported: ${analysis.supportedFormulas.length}`);
      console.log(`Unsupported: ${analysis.unsupportedFormulas.length}`);
      console.log(`Inputs: ${analysis.inputs.length}`);
      console.log(`Outputs: ${analysis.outputs.length}`);
      console.log(`Topo order length: ${analysis.topoOrder.length}`);

      if (analysis.unsupportedFormulas.length > 0) {
        console.log('\nUnsupported reasons:');
        const reasons = new Map<string, number>();
        for (const { reason } of analysis.unsupportedFormulas) {
          const key = reason.code;
          reasons.set(key, (reasons.get(key) || 0) + 1);
        }
        for (const [code, count] of reasons) {
          console.log(`  ${code}: ${count}`);
        }
      }

      // Basic sanity checks
      expect(workbook.formulaCellCount).toBeGreaterThan(0);
      expect(analysis.supportedFormulas.length + analysis.unsupportedFormulas.length).toBe(
        workbook.formulaCellCount,
      );
    });
  }
});
