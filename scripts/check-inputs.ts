import { readFileSync } from 'fs';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../src/domain/graph/builder.js';
import { analyze } from '../src/domain/graph/analyze.js';
import { compileWorkbook } from '../src/domain/codegen/compiler.js';

const fileBytes = readFileSync('tmp/large/synthetic-10k.xlsx');
const workbook = parseWorkbook(fileBytes);
const graph = buildGraph(workbook);
const analysis = analyze(workbook);
const ir = compileWorkbook(workbook, graph, analysis, 'test.xlsx', fileBytes);

console.log('Total inputs:', ir.inputs.length);
console.log('Total statements:', ir.statements.length);

// Check first 5 inputs
for (let i = 0; i < Math.min(5, ir.inputs.length); i++) {
  const input = ir.inputs[i]!;
  const parts = input.ref.split('!');
  const sheetName = parts[0]!;
  const cellRef = parts[1]!;
  const sheet = workbook.sheets.get(sheetName);
  const cell = sheet?.cells.get(cellRef);
  console.log(`Input ${i}: ${input.ref}, value=${cell?.value}, formula=${cell?.formula}`);
}
