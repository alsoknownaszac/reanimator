import { readFileSync } from 'fs';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../src/domain/graph/builder.js';

const fileBytes = readFileSync('demo/GOLD-06-modern.xlsx');
const wb = parseWorkbook(fileBytes);
const graph = buildGraph(wb);

console.log('GOLD-06 Analysis:');
console.log(`  Total cells: ${graph.cells.size}`);
console.log(
  `  Formula cells: ${Array.from(graph.cells.values()).filter((c) => c.type === 'formula').length}`,
);
console.log(`  Unsupported: ${graph.unsupported.size}`);

// Check for _xlfn formulas
let foundXlfn = false;
for (const [addr, cell] of graph.cells) {
  if (cell.type === 'formula' && cell.ast) {
    const sheet = wb.sheets.get(addr.split('!')[0]!);
    if (sheet) {
      const cellAddr = addr.split('!')[1]!;
      const sheetCell = sheet.cells.get(cellAddr);
      if (sheetCell?.formula && sheetCell.formula.includes('_xlfn')) {
        console.log(`\n  Found _xlfn formula in ${addr}:`);
        console.log(`    Stored: ${sheetCell.formula}`);
        console.log(`    Parsed function: ${cell.ast.kind === 'function' ? cell.ast.name : 'N/A'}`);
        foundXlfn = true;
      }
    }
  }
}

if (!foundXlfn) {
  console.log('\n  WARNING: No _xlfn formulas found in parsed cells');
}
