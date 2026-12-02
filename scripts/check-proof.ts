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

  console.log(`\n=== ${name} ===`);
  console.log(JSON.stringify(proof, null, 2));
}

checkFile('GOLD-04-errors', 20);
checkFile('GOLD-07-schedule', 20);
