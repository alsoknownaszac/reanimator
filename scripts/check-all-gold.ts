import { readFileSync } from 'node:fs';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../src/domain/graph/builder.js';
import { analyze } from '../src/domain/graph/analyze.js';
import { compileWorkbook } from '../src/domain/codegen/compiler.js';
import { emit } from '../src/domain/codegen/emitter.js';
import { prove } from '../src/domain/prove/index.js';

function checkFile(name: string, scenarioCount: number) {
  const bytes = readFileSync(`./demo/${name}.xlsx`);
  const wb = parseWorkbook(bytes);
  const graph = buildGraph(wb);
  const analysis = analyze(wb);
  const ir = compileWorkbook(wb, graph, analysis, `${name}.xlsx`, bytes);
  const source = emit(ir);
  const proof = prove(wb, analysis, ir, source, { scenarios: scenarioCount });

  const scenario = proof.scenario;
  if (scenario) {
    const pct =
      scenario.cellsChecked > 0
        ? (
            (scenario.cellsAgreed / (scenario.cellsChecked - scenario.oracleUnavailable)) *
            100
          ).toFixed(1)
        : 'N/A';
    console.log(
      `${name}: ${scenario.cellsAgreed}/${scenario.cellsChecked - scenario.oracleUnavailable} agreed (${pct}%), ` +
        `${scenario.oracleUnavailable} oracle unavailable, ${scenario.counterexamples.length} counterexamples`,
    );
  } else {
    console.log(`${name}: no scenario data`);
  }
}

console.log('\n=== Scenario Agreement for All GOLD Files ===\n');
checkFile('GOLD-01-pricing', 100);
checkFile('GOLD-02-loan', 100);
checkFile('GOLD-03-payroll', 100);
checkFile('GOLD-04-errors', 100);
// GOLD-05 is unsupported functions
checkFile('GOLD-06-modern', 100);
checkFile('GOLD-07-schedule', 100);
