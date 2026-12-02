import { readFileSync } from 'node:fs';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../src/domain/graph/builder.js';
import { analyze } from '../src/domain/graph/analyze.js';
import { compileWorkbook } from '../src/domain/codegen/compiler.js';
import { emit } from '../src/domain/codegen/emitter.js';
import { prove } from '../src/domain/prove/index.js';

function showCounterexamples(name: string) {
  const bytes = readFileSync(`./demo/${name}.xlsx`);
  const wb = parseWorkbook(bytes);
  const graph = buildGraph(wb);
  const analysis = analyze(wb);
  const ir = compileWorkbook(wb, graph, analysis, `${name}.xlsx`, bytes);
  const source = emit(ir);
  const proof = prove(wb, analysis, ir, source, { scenarios: 100, seed: 42 });

  console.log(`\n=== ${name} ===`);
  if (proof.scenario && proof.scenario.counterexamples.length > 0) {
    console.log(`Counterexamples (${proof.scenario.counterexamples.length}):`);
    for (const ce of proof.scenario.counterexamples) {
      console.log(`  Cell: ${ce.disagreement.cell}`);
      console.log(
        `    ours=${JSON.stringify(ce.disagreement.ours)}, oracle=${JSON.stringify(ce.disagreement.oracle)}`,
      );
      const relevantInputs = Object.entries(ce.inputs).slice(0, 3);
      console.log(`    inputs (sample): ${JSON.stringify(relevantInputs)}`);
    }
  } else {
    console.log('No counterexamples');
  }
}

showCounterexamples('GOLD-03-payroll');
showCounterexamples('GOLD-07-schedule');
