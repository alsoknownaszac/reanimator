/**
 * Analyze counterexamples for fixtures with <100% agreement
 */
import { readFileSync } from 'fs';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../src/domain/graph/builder.js';
import { analyze } from '../src/domain/graph/analyze.js';
import { compileWorkbook } from '../src/domain/codegen/compiler.js';
import { emit } from '../src/domain/codegen/emitter.js';
import { prove } from '../src/domain/prove/index.js';

const FIXTURES_TO_CHECK = ['GOLD-02-loan.xlsx', 'GOLD-03-payroll.xlsx', 'GOLD-04-errors.xlsx'];

for (const file of FIXTURES_TO_CHECK) {
  console.log(`\n=== ${file} ===\n`);

  try {
    const bytes = readFileSync(`demo/${file}`);
    const workbook = parseWorkbook(bytes);
    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, file, bytes);
    const source = emit(ir);

    const result = prove(workbook, analysis, ir, source, { scenarios: 500, seed: 20261130 });

    const agreement =
      result.scenario && result.scenario.cellsChecked > 0
        ? (result.scenario.cellsAgreed / result.scenario.cellsChecked) * 100
        : 0;

    console.log(`Agreement: ${agreement.toFixed(2)}%`);
    console.log(
      `Scenarios: ${result.scenario?.cellsAgreed}/${result.scenario?.cellsChecked}\n`,
    );

    if (result.scenario && result.scenario.counterexamples.length > 0) {
      console.log(`First counterexample:\n`);
      const ce = result.scenario.counterexamples[0]!;

      console.log('Inputs:');
      for (const [key, value] of Object.entries(ce.inputs)) {
        const displayValue =
          typeof value === 'number' && Math.abs(value) > 1e6
            ? value.toExponential(3)
            : JSON.stringify(value);
        console.log(`  ${key}: ${displayValue}`);
      }

      console.log('\nDisagreement:');
      console.log(`  Cell: ${ce.disagreement.cell}`);
      console.log(`  Ours: ${JSON.stringify(ce.disagreement.ours)}`);
      console.log(`  Oracle: ${JSON.stringify(ce.disagreement.oracle)}`);

      // Check the magnitude of inputs
      const inputValues = Object.values(ce.inputs).filter((v) => typeof v === 'number');
      const hasExtreme = inputValues.some((v) => {
        const n = v as number;
        return Math.abs(n) < 1e-9 && n !== 0;
      });
      const hasHuge = inputValues.some((v) => {
        const n = v as number;
        return Math.abs(n) > 1e12;
      });

      if (hasExtreme || hasHuge) {
        console.log(`\n⚠️  GENERATOR VIOLATION:`);
        if (hasExtreme) console.log('  - Contains values with |x| < 1e-9 (other than 0)');
        if (hasHuge) console.log('  - Contains values with |x| > 1e12');
      } else {
        console.log(`\n✓ Inputs within generator bounds`);
      }

      // Classify based on result types
      const { ours, oracle } = ce.disagreement;
      const oursType = ours === null ? 'null' : typeof ours;
      const oracleType = oracle === null ? 'null' : typeof oracle;

      console.log(`\nClassification:`);
      if (oursType !== oracleType) {
        console.log(`  Type mismatch: ours=${oursType}, oracle=${oracleType}`);
        console.log(`  → Likely HYPERFORMULA DIFFERENCE (type coercion)`);
      } else if (typeof ours === 'number' && typeof oracle === 'number') {
        const diff = Math.abs(ours - oracle);
        const relDiff = Math.abs(diff / oracle);
        if (relDiff < 1e-9) {
          console.log(`  Numeric difference within tolerance (${relDiff.toExponential(2)})`);
          console.log(`  → ACCEPTABLE (floating point rounding)`);
        } else {
          console.log(`  Numeric difference: ${diff} (relative: ${relDiff.toExponential(2)})`);
          console.log(`  → Needs investigation (OUR-CODE BUG or HYPERFORMULA DIFFERENCE)`);
        }
      } else {
        console.log(`  Value mismatch (same type)`);
        console.log(`  → Needs investigation (OUR-CODE BUG or HYPERFORMULA DIFFERENCE)`);
      }
    } else {
      console.log('No counterexamples (100% agreement)');
    }
  } catch (err) {
    console.error(`Error processing ${file}:`, err instanceof Error ? err.message : String(err));
  }
}
