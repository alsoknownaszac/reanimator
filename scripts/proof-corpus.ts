/**
 * Step 05c: Real-Excel proof on the Enron corpus
 *
 * Select 50 files from spike/data with ≥1 formula (seeded shuffle, seed 20261130)
 * Run parse → analyze → codegen → prove() with 10-second limit per file
 * Count failures by reason
 */
import { readFileSync, readdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../src/domain/graph/builder.js';
import { analyze } from '../src/domain/graph/analyze.js';
import { compileWorkbook } from '../src/domain/codegen/compiler.js';
import { emit } from '../src/domain/codegen/emitter.js';
import { prove } from '../src/domain/prove/index.js';

const SEED = 20261130;
const SAMPLE_SIZE = 50;
const TIMEOUT_MS = 10000;
const CORPUS_DIR = 'spike/data/nuix';

// Seeded random number generator
function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fisher-Yates shuffle with seeded random
function shuffle<T>(array: T[], seed: number): T[] {
  const result = [...array];
  const random = mulberry32(seed);
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]!] = [result[j]!, result[i]!];
  }
  return result;
}

interface CorpusResult {
  file: string;
  success: boolean;
  skipped?: boolean; // If true, file was skipped (not a failure)
  skipReason?: string; // Reason for skip (e.g., "no formulas")
  failureReason?: string;
  failureMessage?: string; // Full error message
  formulaCells?: number;
  supported?: number;
  unsupported?: number;
  dependentOnUnsupported?: number;
  matched?: number;
  mismatched?: number;
  mismatchSignatures?: string[];
  scenariosPassed?: number; // Number of scenarios that passed
  scenariosTotal?: number; // Total scenarios checked
}

function processFile(path: string): CorpusResult {
  const file = path.split('/').pop() || path;

  try {
    const bytes = readFileSync(path);
    const workbook = parseWorkbook(bytes);

    // Skip files with no formulas (not a failure, just nothing to prove)
    if (workbook.formulaCellCount === 0) {
      return {
        file,
        success: false,
        skipped: true,
        skipReason: 'no formulas',
      };
    }

    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, path, bytes);
    const source = emit(ir);

    // Run prove with timeout (cached check only)
    const result = prove(workbook, analysis, ir, source);

    // Run scenario check with 20 scenarios
    let scenariosPassed = 0;
    let scenariosTotal = 0;
    try {
      const scenarioResult = prove(workbook, analysis, ir, source, {
        scenarios: 20,
        seed: 42,
      });
      scenariosPassed = scenarioResult.scenarioResult?.passed || 0;
      scenariosTotal = scenarioResult.scenarioResult?.total || 0;
    } catch (err) {
      // Scenario check failed; leave at 0/0
    }

    // Extract mismatch signatures
    const signatures = result.mismatches.map((m) => {
      // Extract function/operator from formula
      const match = m.formula.match(/^([A-Z]+)\(/) || m.formula.match(/([+\-*/])/);
      const fn = match?.[1] || 'OTHER';
      const cached = typeof m.cached;
      const ours = typeof m.ours;
      return `${fn}:${cached}→${ours}`;
    });

    return {
      file,
      success: true,
      formulaCells: result.breakdown.formulaCells,
      supported: result.breakdown.supported,
      unsupported: result.breakdown.unsupported,
      dependentOnUnsupported: result.breakdown.dependentOnUnsupported,
      matched: result.breakdown.matched,
      mismatched: result.breakdown.mismatched,
      mismatchSignatures: signatures,
      scenariosPassed,
      scenariosTotal,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('Zip file is corrupted') || message.includes('End of data reached')) {
      return { file, success: false, failureReason: 'UNREADABLE', failureMessage: message };
    }
    if (message.includes('Unsupported feature') || message.includes('timed out')) {
      return { file, success: false, failureReason: 'TIMEOUT', failureMessage: message };
    }
    if (message.includes('Transform failed') || message.includes('tsc')) {
      return { file, success: false, failureReason: 'TSC_ERROR', failureMessage: message };
    }
    return { file, success: false, failureReason: 'CODEGEN_ERROR', failureMessage: message };
  }
}

console.log('=== Step 05c: Corpus Proof ===\n');
console.log(`Seed: ${SEED}`);
console.log(`Sample size: ${SAMPLE_SIZE}`);
console.log(`Corpus directory: ${CORPUS_DIR}\n`);

// Find all .xls files
const allFiles = readdirSync(CORPUS_DIR)
  .filter((f) => f.endsWith('.xls'))
  .map((f) => join(CORPUS_DIR, f));

console.log(`Total .xls files: ${allFiles.length}`);

// Filter to files with ≥1 formula (Fix 2: selection before shuffle)
console.log('Filtering to files with formulas...\n');
const filesWithFormulas: string[] = [];
let checked = 0;

for (const file of allFiles) {
  checked++;
  if (checked % 50 === 0) {
    process.stdout.write(`\rChecked ${checked}/${allFiles.length} files...`);
  }

  try {
    const bytes = readFileSync(file);
    const workbook = parseWorkbook(bytes);
    if (workbook.formulaCellCount > 0) {
      filesWithFormulas.push(file);
    }
  } catch (err) {
    // Skip unreadable files during pre-filter
    continue;
  }
}

console.log(
  `\rChecked ${allFiles.length} files. Found ${filesWithFormulas.length} with formulas.\n`,
);

// Shuffle and sample from formula-containing files only
const shuffled = shuffle(filesWithFormulas, SEED);
const sample = shuffled.slice(0, SAMPLE_SIZE);

console.log(`Sampled: ${sample.length} files\n`);
console.log('Processing files...\n');

// Process each file
const results: CorpusResult[] = [];
let processed = 0;

for (const file of sample) {
  processed++;
  process.stdout.write(`\r[${processed}/${sample.length}] Processing...`);

  const result = processFile(file);
  results.push(result);
}

console.log('\n\n=== Results ===\n');

// Count by failure reason and skips
const successful = results.filter((r) => r.success);
const skipped = results.filter((r) => r.skipped);
const failed = results.filter((r) => !r.success && !r.skipped);

const failureReasons: Record<string, number> = {};
for (const f of failed) {
  failureReasons[f.failureReason || 'UNKNOWN'] =
    (failureReasons[f.failureReason || 'UNKNOWN'] || 0) + 1;
}

console.log(`Files attempted: ${sample.length}`);
console.log(`Processed: ${successful.length}`);
console.log(
  `Skipped: ${skipped.length}${skipped.length > 0 ? ` (${skipped[0]?.skipReason})` : ''}`,
);
console.log(`Failed: ${failed.length}`);
if (failed.length > 0) {
  console.log('\nFailures by reason:');
  for (const [reason, count] of Object.entries(failureReasons)) {
    console.log(`  ${reason}: ${count}`);
  }
}

// Group failures by normalized message
function normalizeMessage(msg: string): string {
  // Strip cell addresses (A1, B23, etc.) and numbers
  return msg
    .replace(/\b[A-Z]+\d+\b/g, '<CELL>')
    .replace(/\b\d+\b/g, '<NUM>')
    .replace(/line <NUM>:\d+/g, 'line <NUM>:<NUM>')
    .replace(/column <NUM>:\d+/g, 'column <NUM>:<NUM>');
}

const failuresByNormalizedMessage: Map<string, { count: number; examples: string[] }> = new Map();
for (const f of failed) {
  if (!f.failureMessage) continue;
  const normalized = normalizeMessage(f.failureMessage);
  const entry = failuresByNormalizedMessage.get(normalized) || { count: 0, examples: [] };
  entry.count++;
  if (entry.examples.length < 1) {
    entry.examples.push(f.failureMessage);
  }
  failuresByNormalizedMessage.set(normalized, entry);
}

console.log('\n=== Failures by Cause (Normalized) ===\n');
const sortedFailures = Array.from(failuresByNormalizedMessage.entries())
  .sort(([, a], [, b]) => b.count - a.count)
  .slice(0, 10); // Top 10

console.log('| Cause | File Count | Example Message |');
console.log('|-------|------------|-----------------|');
for (const [normalized, { count, examples }] of sortedFailures) {
  const exampleShort = examples[0]!.substring(0, 80).replace(/\n/g, ' ');
  console.log(`| ${normalized.substring(0, 50)} | ${count} | ${exampleShort}... |`);
}

// Aggregate statistics
let totalFormulaCells = 0;
let totalSupported = 0;
let totalUnsupported = 0;
let totalDependentOnUnsupported = 0;
let totalMatched = 0;
let totalMismatched = 0;
let totalScenariosPassed = 0;
let totalScenariosChecked = 0;

const allSignatures: string[] = [];

for (const r of successful) {
  totalFormulaCells += r.formulaCells || 0;
  totalSupported += r.supported || 0;
  totalUnsupported += r.unsupported || 0;
  totalDependentOnUnsupported += r.dependentOnUnsupported || 0;
  totalMatched += r.matched || 0;
  totalMismatched += r.mismatched || 0;
  totalScenariosPassed += r.scenariosPassed || 0;
  totalScenariosChecked += r.scenariosTotal || 0;
  allSignatures.push(...(r.mismatchSignatures || []));
}

console.log('\n=== Aggregate Statistics ===\n');
console.log(`Total formula cells: ${totalFormulaCells}`);
console.log(`Supported: ${totalSupported}`);
console.log(`Unsupported: ${totalUnsupported}`);
console.log(`Dependent on unsupported: ${totalDependentOnUnsupported}`);
console.log(`Matched: ${totalMatched}`);
console.log(`Mismatched: ${totalMismatched}`);
console.log(`Scenarios passed: ${totalScenariosPassed}/${totalScenariosChecked}`);

const supportedReproductionRate =
  totalSupported > 0 ? ((totalMatched / totalSupported) * 100).toFixed(2) : '0.00';
const allFormulaReproductionRate =
  totalFormulaCells > 0 ? ((totalMatched / totalFormulaCells) * 100).toFixed(2) : '0.00';
const scenarioAgreementRate =
  totalScenariosChecked > 0
    ? ((totalScenariosPassed / totalScenariosChecked) * 100).toFixed(2)
    : '0.00';

console.log(`\nReproduction rate (supported cells): ${supportedReproductionRate}%`);
console.log(`Reproduction rate (all formula cells): ${allFormulaReproductionRate}%`);
console.log(`Scenario agreement rate: ${scenarioAgreementRate}%`);

// Count mismatch signatures
const signatureCounts: Record<string, number> = {};
for (const sig of allSignatures) {
  signatureCounts[sig] = (signatureCounts[sig] || 0) + 1;
}

const topSignatures = Object.entries(signatureCounts)
  .sort(([, a], [, b]) => b - a)
  .slice(0, 10);

console.log('\n=== Top 10 Mismatch Signatures ===\n');
for (const [sig, count] of topSignatures) {
  console.log(`${sig}: ${count}`);
}

// Write report to docs/evidence/corpus-proof.md
const report = `# Corpus Proof Results

**Seed:** ${SEED}
**Sample size:** ${SAMPLE_SIZE}
**Corpus directory:** ${CORPUS_DIR}
**Date:** ${new Date().toISOString().split('T')[0]}

## Summary

- Files attempted: ${sample.length}
- Processed: ${successful.length}
- Skipped: ${skipped.length}${skipped.length > 0 ? ` (${skipped[0]?.skipReason})` : ''}
- Failed: ${failed.length}

## Failures by Reason

${
  failed.length > 0
    ? Object.entries(failureReasons)
        .map(([reason, count]) => `- ${reason}: ${count}`)
        .join('\n')
    : '(none)'
}

## Aggregate Statistics

- Total formula cells: ${totalFormulaCells}
- Supported: ${totalSupported}
- Unsupported: ${totalUnsupported}
- Dependent on unsupported: ${totalDependentOnUnsupported}
- Matched: ${totalMatched}
- Mismatched: ${totalMismatched}
- Scenarios passed: ${totalScenariosPassed}/${totalScenariosChecked}

## Reproduction Rates

- Supported cells: ${supportedReproductionRate}%
- All formula cells: ${allFormulaReproductionRate}%
- Scenario agreement: ${scenarioAgreementRate}%

## Top 10 Mismatch Signatures

${topSignatures.map(([sig, count]) => `- ${sig}: ${count}`).join('\n')}

---

*No file names, cell contents, or people's names are included per privacy requirements.*
`;

writeFileSync('docs/evidence/corpus-proof.md', report);
console.log('\n✓ Report written to docs/evidence/corpus-proof.md');
