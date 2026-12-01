import { readFileSync } from 'fs';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../src/domain/graph/builder.js';
import { analyze } from '../src/domain/graph/analyze.js';

const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');
const wb = parseWorkbook(bytes);
const graph = buildGraph(wb);
const analysis = analyze(wb);

console.log(
  'Inputs:',
  analysis.inputs.length,
  analysis.inputs.map((i) => i.address),
);
console.log(
  'Outputs:',
  analysis.outputs.length,
  analysis.outputs.map((o) => o.address),
);
console.log('Formula cells:', analysis.formulaCells);

// Check Invoice sheet
const invoice = wb.sheets.get('Invoice');
if (invoice) {
  console.log('\nInvoice sheet formula cells:');
  for (const [addr, cell] of invoice.cells) {
    if (cell.formula) {
      console.log(`  ${addr}: ${cell.formula} = ${cell.value}`);
    }
  }
}
