import { readFileSync } from 'node:fs';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../src/domain/graph/builder.js';
import { analyze } from '../src/domain/graph/analyze.js';
import { compileWorkbook } from '../src/domain/codegen/compiler.js';

const bytes = readFileSync('./demo/GOLD-01-pricing.xlsx');
const wb = parseWorkbook(bytes);

console.log('=== GOLD-01 Sheets ===');
for (const [name, sheet] of wb.sheets) {
  console.log(`\nSheet: ${name}`);
  for (const [cellRef, cell] of sheet.cells) {
    if (cell.value !== null && cell.value !== undefined) {
      console.log(
        `  ${cellRef}: type=${cell.valueType}, value="${cell.value}", formula=${cell.formula ? cell.formula.substring(0, 40) : '-'}`,
      );
    }
  }
}

const graph = buildGraph(wb);
const analysis = analyze(wb);
const ir = compileWorkbook(wb, graph, analysis, 'GOLD-01-pricing.xlsx', bytes);

console.log('\n=== Inputs ===');
for (const inp of ir.inputs) {
  console.log(`  ${inp.ref} → id="${inp.id}", label="${inp.label || '-'}"`);
}

console.log('\n=== Outputs ===');
for (const out of ir.outputs) {
  console.log(`  ${out.ref} → id="${out.id}", label="${out.label || '-'}"`);
}
