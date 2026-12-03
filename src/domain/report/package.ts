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
import { generateExplanationReport } from '../explain/index.js';
import type { ExplanationReport } from '../explain/index.js';
import type { Analysis } from '../graph/types.js';
import type { ProofResult } from '../prove/types.js';
import type { Finding } from '../detect/types.js';

export interface BuildPackageOptions {
  scenarios?: number;
  seed?: number;
  scenarioBudgetMs?: number;
}

export interface BuildPackageResult {
  zip: Uint8Array;
  proof: ProofResult;
  health: { findings: Finding[] };
  analysis: Analysis;
  generatedSource: string;
  inputsWithValues: Array<{ id: string; value: unknown }>;
  outputIds: string[];
  explanation: ExplanationReport;
  profiling?: {
    stages: Array<{
      stage: string;
      durationMs: number;
      heapUsedMB: number;
      rssMB: number;
    }>;
    totalMs: number;
    peakHeapMB: number;
    peakRssMB: number;
  };
}

export async function buildPackage(
  fileBytes: Buffer | Uint8Array,
  fileName: string,
  opts?: BuildPackageOptions,
): Promise<BuildPackageResult> {
  const enableProfiling = process.env.NODE_ENV === 'development';
  const stages: Array<{ stage: string; durationMs: number; heapUsedMB: number; rssMB: number }> =
    [];
  let peakHeapMB = 0;
  let peakRssMB = 0;
  const startTime = Date.now();

  function recordStage(stage: string, start: number) {
    if (!enableProfiling) return;
    const duration = Date.now() - start;
    const mem = process.memoryUsage();
    const heapMB = mem.heapUsed / 1024 / 1024;
    const rssMB = mem.rss / 1024 / 1024;
    peakHeapMB = Math.max(peakHeapMB, heapMB);
    peakRssMB = Math.max(peakRssMB, rssMB);
    stages.push({ stage, durationMs: duration, heapUsedMB: heapMB, rssMB });
  }

  // Hash
  let stageStart = Date.now();
  const hash = createHash('sha256').update(fileBytes).digest('hex');
  recordStage('hash', stageStart);

  // Parse
  stageStart = Date.now();
  const workbook = parseWorkbook(Buffer.from(fileBytes));
  recordStage('parse', stageStart);

  // Analyze (graph + analysis)
  stageStart = Date.now();
  const graph = buildGraph(workbook);
  const analysis = analyze(workbook, graph);
  recordStage('graph', stageStart);

  // Codegen (compile + emit)
  stageStart = Date.now();
  const ir = compileWorkbook(workbook, graph, analysis, fileName, Buffer.from(fileBytes));
  const modelTs = emit(ir);
  recordStage('codegen', stageStart);

  // Prove
  const proveOpts: { scenarios: number; seed?: number; scenarioBudgetMs?: number } = {
    scenarios: opts?.scenarios ?? 500,
  };
  if (opts?.seed !== undefined) {
    proveOpts.seed = opts.seed;
  }
  if (opts?.scenarioBudgetMs !== undefined) {
    proveOpts.scenarioBudgetMs = opts.scenarioBudgetMs;
  }
  stageStart = Date.now();
  const proof = prove(workbook, analysis, ir, modelTs, proveOpts);
  recordStage('prove', stageStart);

  // Detect
  stageStart = Date.now();
  const findings = detectHardcodedConstants(workbook);
  const health = { findings };
  recordStage('detect', stageStart);

  // Generate explanation
  stageStart = Date.now();
  const outputAddresses = ir.outputs.map((o) => o.ref);
  const inputsInfo = ir.inputs.map((i) => {
    const info: { id: string; ref: string; label?: string } = { id: i.id, ref: i.ref };
    if (i.label !== undefined) {
      info.label = i.label;
    }
    return info;
  });
  const explanation = generateExplanationReport(
    workbook,
    graph,
    analysis,
    outputAddresses,
    inputsInfo,
  );
  recordStage('explain', stageStart);

  // Build unsupported list
  const unsupported: Array<{ cell: string; reason: string }> = [];
  for (const cell of analysis.unsupportedFormulas) {
    unsupported.push({
      cell: cell.address,
      reason: cell.reason.message || cell.reason.code,
    });
  }

  // Build reports
  stageStart = Date.now();
  const proofJson = buildProofJson(proof);
  const healthJson = buildHealthJson(findings, proof, unsupported.length);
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
    scenarios: proof.scenario,
  });

  const serverTs = buildServerTs(
    ir,
    Object.fromEntries(
      ir.inputs.map((input) => {
        const [sheetName = '', cellRef = ''] = input.ref.split('!');
        return [input.id, workbook.sheets.get(sheetName)?.cells.get(cellRef)?.value ?? null];
      }),
    ),
  );
  const packageJson = buildPackageJson(fileName);
  recordStage('reports', stageStart);

  // Build ZIP
  stageStart = Date.now();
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
  recordStage('zip', stageStart);

  const totalMs = Date.now() - startTime;

  // Build inputs with their workbook values
  const inputsWithValues = ir.inputs.map((input) => {
    const parts = input.ref.split('!');
    const sheetName = parts[0] ?? '';
    const cellRef = parts[1] ?? '';
    const sheet = workbook.sheets.get(sheetName);
    const cell = sheet?.cells.get(cellRef);
    return {
      id: input.id,
      value: cell?.value ?? null,
    };
  });

  // Extract output IDs
  const outputIds = ir.outputs.map((output) => output.id);

  return {
    zip,
    proof,
    health,
    analysis,
    generatedSource: modelTs,
    inputsWithValues,
    outputIds,
    explanation,
    ...(enableProfiling
      ? {
          profiling: {
            stages,
            totalMs,
            peakHeapMB,
            peakRssMB,
          },
        }
      : {}),
  };
}
