/**
 * Inspect top mismatch signatures to find root causes
 *
 * Top signatures from corpus proof:
 * 1. +:number→object (12 occurrences)
 * 2. SUM:number→object (1 occurrence)
 */
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { parseWorkbook } from '../src/adapters/sheetjs/parser.js';
import { buildGraph } from '../src/domain/graph/builder.js';
import { analyze } from '../src/domain/graph/analyze.js';
import { compileWorkbook } from '../src/domain/codegen/compiler.js';
import { emit } from '../src/domain/codegen/emitter.js';
import { prove } from '../src/domain/prove/index.js';

const CORPUS_DIR = 'spike/data/nuix';
const SEED = 20261130;
const SAMPLE_SIZE = 50;

// Seeded random (same as corpus proof script)
function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(array: T[], seed: number): T[] {
  const result = [...array];
  const random = mulberry32(seed);
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]!] = [result[j]!, result[i]!];
  }
  return result;
}

// Get same sample
const allFiles = readdirSync(CORPUS_DIR)
  .filter((f) => f.endsWith('.xls'))
  .map((f) => join(CORPUS_DIR, f));
const shuffled = shuffle(allFiles, SEED);
const sample = shuffled.slice(0, SAMPLE_SIZE);

let foundPlusSignature = false;
let foundSumSignature = false;

console.log('Inspecting corpus files for mismatch signatures...\n');

for (const file of sample) {
  if (foundPlusSignature && foundSumSignature) break;

  try {
    const bytes = readFileSync(file);
    const workbook = parseWorkbook(bytes);
    if (workbook.formulaCellCount === 0) continue;

    const graph = buildGraph(workbook);
    const analysis = analyze(workbook);
    const ir = compileWorkbook(workbook, graph, analysis, file, bytes);
    const source = emit(ir);
    const result = prove(workbook, analysis, ir, source);

    if (result.mismatches.length === 0) continue;

    for (const mismatch of result.mismatches) {
      const cached = typeof mismatch.cached;
      const ours = typeof mismatch.ours;

      // Check for +:number→object
      if (
        !foundPlusSignature &&
        mismatch.formula.includes('+') &&
        cached === 'number' &&
        ours === 'object'
      ) {
        console.log('=== Example 1: +:number→object ===');
        console.log(`Cell: ${mismatch.cell}`);
        console.log(`Formula: ${mismatch.formula}`);
        console.log(`Cached (Excel): ${mismatch.cached} (${cached})`);
        console.log(`Ours (computed): ${JSON.stringify(mismatch.ours)} (${ours})`);
        console.log(
          '\nDiagnosis: Generated code returned a RuntimeValue object instead of unwrapping to primitive.',
        );
        console.log(
          'Root cause: op_add helper likely returning { t, v } object instead of the value itself.\n',
        );
        foundPlusSignature = true;
      }

      // Check for SUM:number→object
      if (
        !foundSumSignature &&
        mismatch.formula.startsWith('SUM') &&
        cached === 'number' &&
        ours === 'object'
      ) {
        console.log('=== Example 2: SUM:number→object ===');
        console.log(`Cell: ${mismatch.cell}`);
        console.log(`Formula: ${mismatch.formula}`);
        console.log(`Cached (Excel): ${mismatch.cached} (${cached})`);
        console.log(`Ours (computed): ${JSON.stringify(mismatch.ours)} (${ours})`);
        console.log(
          '\nDiagnosis: fn_SUM returned RuntimeValue object instead of unwrapping to primitive.',
        );
        console.log(
          'Root cause: Functions returning RuntimeValue instead of raw value in computeAll.\n',
        );
        foundSumSignature = true;
      }
    }
  } catch (err) {
    // Skip errors
  }
}

if (!foundPlusSignature) {
  console.log('Note: +:number→object signature not found in this sample run');
}
if (!foundSumSignature) {
  console.log('Note: SUM:number→object signature not found in this sample run');
}
