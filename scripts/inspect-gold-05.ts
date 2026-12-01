/**
 * Inspect GOLD-05 unsupported handling
 */
import { readFileSync } from 'fs';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../src/domain/graph/builder.js';
import { analyze } from '../src/domain/graph/analyze.js';
import { compileWorkbook } from '../src/domain/codegen/compiler.js';
import { prove } from '../src/domain/prove/index.js';
import { emit } from '../src/domain/codegen/emitter.js';

const bytes = readFileSync('demo/GOLD-05-unsupported.xlsx');
const workbook = parseWorkbook(bytes);
const graph = buildGraph(workbook);
const analysis = analyze(workbook);

console.log('Formula cells:', workbook.formulaCellCount);
console.log('Supported formulas:', analysis.supportedFormulas.length);
console.log('Unsupported formulas:', analysis.unsupportedFormulas.length);

console.log('\nSupported formulas:');
analysis.supportedFormulas.forEach((f) => {
  const cell = workbook.sheets.get('Unsupported')?.cells.get(f.address.split('!')[1] || '');
  console.log('  ', f.address, ':', cell?.formula || f.formula);
});

console.log('\nUnsupported formulas:');
analysis.unsupportedFormulas.forEach((f) => {
  const cell = workbook.sheets.get('Unsupported')?.cells.get(f.address.split('!')[1] || '');
  console.log('  ', f.address, ':', cell?.formula, '- reason:', f.reason.code);
});

// Check dependencies
console.log('\nDependency check:');
for (const supported of analysis.supportedFormulas) {
  const cell = graph.cells.get(supported.address);
  if (!cell || !cell.ast) continue;

  // Check if formula references any unsupported cells
  const dependsOnUnsupported = graph.edges
    .filter((e) => e.to === supported.address)
    .some((e) => analysis.unsupportedFormulas.some((u) => u.address === e.from));

  if (dependsOnUnsupported) {
    const deps = graph.edges.filter((e) => e.to === supported.address).map((e) => e.from);
    console.log('  ', supported.address, 'depends on:', deps.join(', '));
  }
}

// Run prove
const ir = compileWorkbook(workbook, graph, analysis, 'demo/GOLD-05-unsupported.xlsx', bytes);
const source = emit(ir);
const result = prove(workbook, analysis, ir, source);

console.log('\nProve result breakdown:');
console.log('  formulaCells:', result.breakdown.formulaCells);
console.log('  supported:', result.breakdown.supported);
console.log('  unsupported:', result.breakdown.unsupported);
console.log('  dependentOnUnsupported:', result.breakdown.dependentOnUnsupported);
console.log('  matched:', result.breakdown.matched);
console.log('  mismatched:', result.breakdown.mismatched);
