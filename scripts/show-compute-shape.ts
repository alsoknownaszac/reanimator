/**
 * Show the shape of compute() function for GOLD-01
 */
import { readFileSync } from 'fs';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../src/domain/graph/builder.js';
import { analyze } from '../src/domain/graph/analyze.js';
import { compileWorkbook } from '../src/domain/codegen/compiler.js';
import { emit } from '../src/domain/codegen/emitter.js';

const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');
const workbook = parseWorkbook(bytes);
const graph = buildGraph(workbook);
const analysis = analyze(workbook);
const ir = compileWorkbook(workbook, graph, analysis, 'demo/GOLD-01-pricing.xlsx', bytes);
const source = emit(ir);

// Find compute function
const lines = source.split('\n');
const computeStart = lines.findIndex(
  (l) => l === 'export function compute(inputs: Inputs): Outputs {',
);
const computeEnd = lines.findIndex((l, i) => i > computeStart && l === '}');

console.log('=== Generated compute() for GOLD-01 ===\n');
for (let i = computeStart; i <= computeEnd; i++) {
  console.log(lines[i]);
}
