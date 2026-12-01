/**
 * Run prove() on GOLD-01..05 fixtures and print summary table
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../src/domain/graph/builder.js';
import { analyze } from '../src/domain/graph/analyze.js';
import { compileWorkbook } from '../src/domain/codegen/compiler.js';
import { emit } from '../src/domain/codegen/emitter.js';
import { prove } from '../src/domain/prove/index.js';

const fixtures = [
  'GOLD-01-pricing',
  'GOLD-02-loan',
  'GOLD-03-payroll',
  'GOLD-04-errors',
  'GOLD-05-unsupported',
];

console.log('\n=== GOLD Fixtures Proof Results ===\n');
console.log('| Fixture | Reproduced | Of | Supported | Unsupported | Dependent | Mismatched |');
console.log('|---------|------------|-----|-----------|-------------|-----------|------------|');

for (const fixture of fixtures) {
  try {
    const fixturePath = join(process.cwd(), 'demo', `${fixture}.xlsx`);
    const bytes = readFileSync(fixturePath);

    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, fixturePath, bytes);
    const source = emit(ir);

    const result = prove(workbook, analysis, ir, source);

    console.log(
      `| ${fixture} | ${result.reproduced.cells} | ${result.reproduced.of} | ${result.breakdown.supported} | ${result.breakdown.unsupported} | ${result.breakdown.dependentOnUnsupported} | ${result.breakdown.mismatched} |`,
    );

    // Print full JSON for GOLD-01
    if (fixture === 'GOLD-01-pricing') {
      console.log('\n=== GOLD-01 ProofResult (full JSON) ===\n');
      console.log(JSON.stringify(result, null, 2));
      console.log('\n');
    }
  } catch (err) {
    console.log(`| ${fixture} | ERROR | - | - | - | - | - |`);
    console.error(`Error: ${err}`);
  }
}

console.log('\n');
