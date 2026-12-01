/**
 * Run prove() with scenarios on GOLD-01..05 and print table
 */
import { readFileSync } from 'fs';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../src/domain/graph/builder.js';
import { analyze } from '../src/domain/graph/analyze.js';
import { compileWorkbook } from '../src/domain/codegen/compiler.js';
import { emit } from '../src/domain/codegen/emitter.js';
import { prove } from '../src/domain/prove/index.js';

const GOLD_FILES = [
  'GOLD-01-pricing.xlsx',
  'GOLD-02-loan.xlsx',
  'GOLD-03-payroll.xlsx',
  'GOLD-04-errors.xlsx',
  'GOLD-05-unsupported.xlsx',
];

console.log('| Fixture | Reproduced | Scenarios Agreed/Checked | Time (ms) |');
console.log('|---------|------------|--------------------------|-----------|');

for (const file of GOLD_FILES) {
  const start = Date.now();

  try {
    const bytes = readFileSync(`demo/${file}`);
    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, file, bytes);
    const source = emit(ir);

    const result = prove(workbook, analysis, ir, source, { scenarios: 500, seed: 20261130 });

    const elapsed = Date.now() - start;
    const reproduced = `${result.reproduced.cells}/${result.reproduced.of}`;
    const scenarios = result.scenario
      ? `${result.scenario.cellsAgreed}/${result.scenario.cellsChecked}`
      : 'N/A';

    console.log(`| ${file.replace('.xlsx', '')} | ${reproduced} | ${scenarios} | ${elapsed} |`);
  } catch (err) {
    const elapsed = Date.now() - start;
    console.log(`| ${file.replace('.xlsx', '')} | ERROR | ERROR | ${elapsed} |`);
    console.error(`Error processing ${file}:`, err instanceof Error ? err.message : String(err));
  }
}
