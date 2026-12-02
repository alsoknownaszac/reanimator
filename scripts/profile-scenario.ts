/**
 * Profile per-scenario timing for synthetic-10k
 */
import { readFileSync } from 'fs';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../src/domain/graph/builder.js';
import { analyze } from '../src/domain/graph/analyze.js';
import { compileWorkbook } from '../src/domain/codegen/compiler.js';
import { emit } from '../src/domain/codegen/emitter.js';
import { checkScenarios } from '../src/domain/prove/scenarios.js';

async function main() {
  const filename = 'synthetic-10k.xlsx';
  console.log(`\n=== Per-scenario timing for ${filename} ===\n`);

  const fileBytes = readFileSync(`tmp/large/${filename}`);

  console.log('Parsing workbook...');
  const workbook = parseWorkbook(fileBytes);
  console.log(`  Formula cells: ${workbook.formulaCellCount}`);

  console.log('Building graph and analysis...');
  const graph = buildGraph(workbook);
  const analysis = analyze(workbook);
  console.log(`  Supported formulas: ${analysis.supportedFormulas.length}`);

  console.log('Compiling and emitting code...');
  const ir = compileWorkbook(workbook, graph, analysis, filename, fileBytes);
  const source = emit(ir);
  console.log(`  Statements: ${ir.statements.length}`);
  console.log(`  Inputs: ${ir.inputs.length}`);

  console.log('\nRunning scenarios (100)...');
  const timings = { buildOracleMs: 0, loadCodeMs: 0, runMs: 0 };
  const startTime = Date.now();
  const result = checkScenarios(workbook, analysis, ir, source, 100, 20261130, timings);
  const totalTime = Date.now() - startTime;

  console.log(`\n=== Results ===`);
  console.log(`Total time: ${totalTime}ms`);
  console.log(`Build oracle: ${timings.buildOracleMs}ms`);
  console.log(`Load code: ${timings.loadCodeMs}ms`);
  console.log(`Run scenarios: ${timings.runMs}ms`);
  console.log(`Scenarios run: ${result.scenarios}`);
  console.log(`Per-scenario: ${(timings.runMs / result.scenarios).toFixed(2)}ms`);
  console.log(`Cells checked: ${result.cellsChecked}`);
  console.log(`Cells agreed: ${result.cellsAgreed}`);
  console.log(
    `Agreement: ${((result.cellsAgreed / (result.cellsChecked - result.oracleUnavailable)) * 100).toFixed(2)}%`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
