import { readFileSync } from 'fs';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../src/domain/graph/builder.js';
import { analyze } from '../src/domain/graph/analyze.js';
import { compileWorkbook } from '../src/domain/codegen/compiler.js';
import { emit } from '../src/domain/codegen/emitter.js';

const bytes = readFileSync('./demo/GOLD-01-pricing.xlsx');
const workbook = parseWorkbook(bytes);
const analysis = analyze(workbook);
const graph = buildGraph(workbook);
const ir = compileWorkbook(workbook, graph, analysis, 'GOLD-01-pricing.xlsx', bytes);
const code = emit(ir);

console.log('=== Looking for compute function ===');
const lines = code.split('\n');
let inCompute = false;
let count = 0;
lines.forEach((line, i) => {
  if (line.includes('function compute(') || line.includes('export function compute(')) {
    inCompute = true;
  }
  if (inCompute && count < 50) {
    console.log(`Line ${i + 1}: ${line}`);
    count++;
  }
});
