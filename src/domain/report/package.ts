/**
 * Package builder - full pipeline
 */
import { createHash } from 'node:crypto';
import { parseWorkbook } from '../../adapters/sheetjs/parser.js';
import { buildGraph } from '../graph/builder.js';
import { analyze } from '../graph/analyze.js';
import { compileWorkbook } from '../codegen/compiler.js';
import { emit } from '../codegen/emitter.js';
import { prove } from '../prove/index.js';
import { detectHardcodedConstants } from '../detect/hardcoded-constant.js';
import { buildProofJson } from './proof-json.js';
import { buildHealthJson } from './health-json.js';
import { buildReadme } from './readme.js';
import { buildModelTest } from './model-test.js';
import { buildServerTs } from './server-ts.js';
import { buildPackageJson } from './package-json.js';
import { buildZip } from './zip.js';
import { MIT_LICENSE } from './mit-licence.js';
import type { Analysis } from '../graph/types.js';
import type { ProofResult } from '../prove/types.js';
import type { Finding } from '../detect/types.js';

export interface BuildPackageOptions {
  scenarios?: number;
  seed?: number;
}

export interface BuildPackageResult {
  zip: Uint8Array;
  proof: ProofResult;
  health: { findings: Finding[] };
  analysis: Analysis;
}

export async function buildPackage(
  fileBytes: Buffer | Uint8Array,
  fileName: string,
  opts?: BuildPackageOptions,
): Promise<BuildPackageResult> {
  // Hash
  const hash = createHash('sha256').update(fileBytes).digest('hex');

  // Parse
  const workbook = parseWorkbook(Buffer.from(fileBytes));

  // Analyze
  const graph = buildGraph(workbook);
  const analysis = analyze(workbook);

  // Codegen
  const ir = compileWorkbook(workbook, graph, analysis, fileName, Buffer.from(fileBytes));
  const modelTs = emit(ir);

  // Prove
  const proveOpts: { scenarios: number; seed?: number } = {
    scenarios: opts?.scenarios ?? 500,
  };
  if (opts?.seed !== undefined) {
    proveOpts.seed = opts.seed;
  }
  const proof = prove(workbook, analysis, ir, modelTs, proveOpts);

  // Detect
  const findings = detectHardcodedConstants(workbook);
  const health = { findings };

  // Build unsupported list
  const unsupported: Array<{ cell: string; reason: string }> = [];
  for (const cell of analysis.unsupportedFormulas) {
    unsupported.push({
      cell: cell.address,
      reason: cell.reason.message || cell.reason.code,
    });
  }

  // Build reports
  const proofJson = buildProofJson(proof);
  const healthJson = buildHealthJson(findings);
  const readme = buildReadme({
    sourceHash: hash,
    fileName,
    reproduced: proof.reproduced,
    unsupported,
    proof,
    findings,
    ir,
    workbook,
  });

  const modelTestTs = buildModelTest({
    ir,
    workbook,
    scenarios: proof.scenario!,
  });

  const serverTs = buildServerTs(ir);
  const packageJson = buildPackageJson(fileName);

  // Build ZIP
  const zip = await buildZip({
    readme,
    packageJson,
    modelTs,
    serverTs,
    modelTestTs,
    proofJson,
    healthJson,
    license: MIT_LICENSE,
  });

  return {
    zip,
    proof,
    health,
    analysis,
  };
}
