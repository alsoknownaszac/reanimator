/**
 * Worker for reanimate (codegen + proof + package; runs off the request thread)
 */
import { buildPackage } from '../domain/report/package.js';
import type { BuildPackageResult } from '../domain/report/package.js';

export interface ReanimateWorkerInput {
  fileBytes: Uint8Array;
  fileName: string;
  scenarios: number;
  seed?: number;
  scenarioBudgetMs?: number;
  formulaCellCount?: number;
  timeoutMs?: number;
}

export interface ReanimateWorkerOutput {
  result: BuildPackageResult;
}

export default async function reanimateWorker(
  input: ReanimateWorkerInput,
): Promise<ReanimateWorkerOutput> {
  const { fileBytes, fileName, scenarios, seed, scenarioBudgetMs } = input;

  const opts: { scenarios: number; seed?: number; scenarioBudgetMs?: number } = { scenarios };
  if (seed !== undefined) {
    opts.seed = seed;
  }
  if (scenarioBudgetMs !== undefined) {
    opts.scenarioBudgetMs = scenarioBudgetMs;
  }

  const result = await buildPackage(Buffer.from(fileBytes), fileName, opts);

  // Log profiling data in development
  if (process.env.NODE_ENV === 'development' && result.profiling) {
    console.log('\n=== Reanimate Profiling ===');
    console.table(
      result.profiling.stages.map((s) => ({
        Stage: s.stage,
        'Duration (ms)': s.durationMs,
        'Heap (MB)': s.heapUsedMB.toFixed(1),
        'RSS (MB)': s.rssMB.toFixed(1),
      })),
    );
    console.log(`Total: ${result.profiling.totalMs}ms`);
    console.log(`Peak Heap: ${result.profiling.peakHeapMB.toFixed(1)} MB`);
    console.log(`Peak RSS: ${result.profiling.peakRssMB.toFixed(1)} MB`);

    if (result.proof.profiling) {
      console.log('\n=== Proof Stage Breakdown ===');
      console.log(`Cached check: ${result.proof.profiling.cachedMs}ms`);
      if (result.proof.profiling.scenarioMs) {
        console.log(`Scenario total: ${result.proof.profiling.scenarioMs}ms`);
        console.log(`  - Build oracle: ${result.proof.profiling.scenarioBuildOracleMs}ms`);
        console.log(`  - Load code: ${result.proof.profiling.scenarioLoadCodeMs}ms`);
        console.log(`  - Run scenarios: ${result.proof.profiling.scenarioRunMs}ms`);
      }
    }
    console.log('===========================\n');
  }

  return { result };
}
