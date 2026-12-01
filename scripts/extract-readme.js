#!/usr/bin/env node
/**
 * Extract README.md from a generated package
 */
import { readFileSync } from 'fs';
import { createHash } from 'node:crypto';
import { parseWorkbook } from '../dist/adapters/sheetjs/parser.js';
import { buildGraph } from '../dist/domain/graph/builder.js';
import { analyze } from '../dist/domain/graph/analyze.js';
import { compileWorkbook } from '../dist/domain/codegen/compiler.js';
import { emit } from '../dist/domain/codegen/emitter.js';
import { prove } from '../dist/domain/prove/index.js';
import { detectHardcodedConstants } from '../dist/domain/detect/hardcoded-constant.js';
import { buildReadme } from '../dist/domain/report/readme.js';

const filename = process.argv[2] || 'demo/GOLD-01-pricing.xlsx';
const bytes = readFileSync(filename);

// Hash
const hash = createHash('sha256').update(bytes).digest('hex');

// Parse
const workbook = parseWorkbook(Buffer.from(bytes));

// Analyze
const graph = buildGraph(workbook);
const analysis = analyze(workbook);

// Codegen
const ir = compileWorkbook(workbook, graph, analysis, filename, Buffer.from(bytes));
const modelTs = emit(ir);

// Prove
const proof = prove(workbook, analysis, ir, modelTs, { scenarios: 100, seed: 42 });

// Detect
const findings = detectHardcodedConstants(workbook);

// Build unsupported list
const unsupported = [];
for (const cell of analysis.unsupportedFormulas) {
  unsupported.push({
    cell: cell.address,
    reason: cell.reason.message || cell.reason.code,
  });
}

// Build README
const readme = buildReadme({
  sourceHash: hash,
  fileName: filename,
  reproduced: proof.reproduced,
  unsupported,
  proof,
  findings,
  ir,
  workbook,
});

console.log(readme);
